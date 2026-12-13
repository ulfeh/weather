import { cached, ttlCache } from "./cache.js";
import { parseHttpDate, request, USER_AGENT } from "./http.js";
import { forecastUrl } from "./blend.js";
import { parseWarnings } from "./warnings.js";
import { parseRoads, roadHeadline, roadsWarn, trafikverketXml } from "./roads.js";

const MINUTE = 60 * 1000;
const catalogCache = ttlCache();
const readingCache = ttlCache();
const forecastCache = ttlCache();
const airCache = ttlCache();
const auroraCache = ttlCache();
const geocodeCache = ttlCache();
const roadCache = ttlCache();

const nowcastCache = new Map();
let warningState = { body: null, etag: null, fetched: 0 };

const SMHI = "https://opendata-download-metobs.smhi.se/api/version/latest";
const MAX_STATION_KM = 80;

function placeKey(lat, lon) {
  return `${lat.toFixed(2)},${lon.toFixed(2)}`;
}

export function distanceKm(lat1, lon1, lat2, lon2) {
  const r = 6371;
  const p = Math.PI / 180;
  const dLat = (lat2 - lat1) * p;
  const dLon = (lon2 - lon1) * p;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * p) * Math.cos(lat2 * p) * Math.sin(dLon / 2) ** 2;
  return 2 * r * Math.asin(Math.sqrt(a));
}

export function nearestStations(stations, lat, lon, maxKm, count) {
  return stations
    .map((station) => ({ ...station, km: distanceKm(lat, lon, station.lat, station.lon) }))
    .filter((station) => station.km <= maxKm)
    .sort((a, b) => a.km - b.km)
    .slice(0, count);
}

async function readJson(url, headers, timeout = 20000) {
  const response = await request(url, { headers, timeout });
  return response;
}

export async function fetchForecast(lat, lon) {
  const key = placeKey(lat, lon);
  return cached(forecastCache, key, 20 * MINUTE, async () => {
    const response = await readJson(forecastUrl(lat, lon), { "User-Agent": USER_AGENT }, 25000);
    if (!response.ok) throw new Error(`Open-Meteo svarade ${response.status}`);
    const json = await response.json();
    if (!json?.hourly?.time) throw new Error(json?.reason || "Ogiltigt prognossvar");
    return json;
  });
}

async function stationCatalog(parameter) {
  return cached(catalogCache, `smhi-${parameter}`, 12 * 60 * MINUTE, async () => {
    const response = await readJson(`${SMHI}/parameter/${parameter}.json`, { "User-Agent": USER_AGENT });
    if (!response.ok) throw new Error(`SMHI stationer ${response.status}`);
    const json = await response.json();
    return (json.station ?? [])
      .filter((station) => station.active && station.latitude != null && station.longitude != null)
      .map((station) => ({
        id: station.id,
        name: station.name,
        lat: station.latitude,
        lon: station.longitude,
      }));
  });
}

async function latestReading(parameter, stationId) {
  const key = `smhi-${parameter}-${stationId}`;
  return cached(readingCache, key, 10 * MINUTE, async () => {
    const response = await readJson(
      `${SMHI}/parameter/${parameter}/station/${stationId}/period/latest-hour/data.json`,
      { "User-Agent": USER_AGENT },
    );
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`SMHI mätning ${response.status}`);
    const json = await response.json();
    const value = json.value?.[json.value.length - 1];
    if (!value) return null;
    if (value.quality && value.quality !== "G" && value.quality !== "Y") return null;
    const time = new Date(value.date);
    if (Number.isNaN(time.getTime())) return null;
    return { value: Number(value.value), time: time.toISOString() };
  });
}

function fresh(reading, maxAgeMs = 3 * 60 * MINUTE) {
  if (!reading || !Number.isFinite(reading.value)) return false;
  return Date.now() - Date.parse(reading.time) <= maxAgeMs;
}

async function readNearest(parameter, lat, lon) {
  const stations = await stationCatalog(parameter);
  const candidates = nearestStations(stations, lat, lon, MAX_STATION_KM, 4);
  for (const station of candidates) {
    try {
      const reading = await latestReading(parameter, station.id);
      if (fresh(reading)) {
        return {
          value: reading.value,
          time: reading.time,
          station: station.name,
          km: Math.round(station.km * 10) / 10,
        };
      }
    } catch {
      // prova nästa station
    }
  }
  return null;
}

export async function fetchObservation(lat, lon) {
  const settled = await Promise.allSettled([
    readNearest(1, lat, lon),
    readNearest(4, lat, lon),
    readNearest(3, lat, lon),
    readNearest(16, lat, lon),
    readNearest(6, lat, lon),
  ]);
  const [temperature, windSpeed, windDir, cloud, humidity] = settled.map((result) =>
    result.status === "fulfilled" ? result.value : null,
  );
  if (!temperature && !windSpeed && !cloud) {
    throw new Error("Ingen färsk SMHI-station");
  }
  return { temperature, windSpeed, windDir, cloud, humidity };
}

export async function fetchWarnings(lat, lon) {
  const stale = Date.now() - warningState.fetched > 15 * MINUTE;
  if (stale || !warningState.body) {
    try {
      const headers = { "User-Agent": USER_AGENT };
      if (warningState.etag && warningState.body) headers["If-None-Match"] = warningState.etag;
      const response = await readJson(
        "https://opendata-download-warnings.smhi.se/ibww/api/version/1/warning.json",
        headers,
      );
      if (response.status === 200) {
        warningState = {
          body: await response.text(),
          etag: response.headers.get("etag"),
          fetched: Date.now(),
        };
      } else if (response.status === 304 && warningState.body) {
        warningState.fetched = Date.now();
      } else if (!warningState.body) {
        throw new Error(`SMHI varningar ${response.status}`);
      }
    } catch (error) {
      if (!warningState.body) throw error;
    }
  }
  return parseWarnings(warningState.body, lat, lon, new Date());
}

export async function fetchNowcast(lat, lon) {
  const key = placeKey(lat, lon);
  const hit = nowcastCache.get(key);
  if (hit && hit.expiresAt > Date.now()) return hit.body;

  const url =
    `https://api.met.no/weatherapi/nowcast/2.0/complete?lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}`;
  const headers = { "User-Agent": USER_AGENT };
  if (hit?.lastModified) headers["If-Modified-Since"] = hit.lastModified;
  const response = await request(url, { headers });
  if (response.status === 304 && hit) {
    hit.expiresAt = parseHttpDate(response.headers.get("expires")) ?? Date.now() + 2 * MINUTE;
    return hit.body;
  }
  if (!response.ok) {
    if (hit) return hit.body;
    throw new Error(`MET Norway svarade ${response.status}`);
  }
  const body = await response.json();
  nowcastCache.set(key, {
    body,
    lastModified: response.headers.get("last-modified"),
    expiresAt: parseHttpDate(response.headers.get("expires")) ?? Date.now() + 2 * MINUTE,
  });
  return body;
}

export async function fetchAir(lat, lon) {
  const key = placeKey(lat, lon);
  return cached(airCache, key, 3 * 60 * MINUTE, async () => {
    const params = new URLSearchParams({
      latitude: lat.toFixed(2),
      longitude: lon.toFixed(2),
      hourly: "uv_index,alder_pollen,birch_pollen,grass_pollen,mugwort_pollen,european_aqi",
      forecast_days: "4",
      timezone: "Europe/Stockholm",
      timeformat: "unixtime",
    });
    const response = await readJson(
      `https://air-quality-api.open-meteo.com/v1/air-quality?${params}`,
      { "User-Agent": USER_AGENT },
    );
    if (!response.ok) throw new Error(`Luftkvalitet svarade ${response.status}`);
    const json = await response.json();
    if (!json?.hourly?.time) throw new Error("Ogiltigt luftsvar");
    return json;
  });
}

export async function fetchAurora() {
  return cached(auroraCache, "kp", 60 * MINUTE, async () => {
    const response = await readJson(
      "https://services.swpc.noaa.gov/products/noaa-planetary-k-index-forecast.json",
      { "User-Agent": USER_AGENT },
    );
    if (!response.ok) throw new Error(`NOAA svarade ${response.status}`);
    return response.json();
  });
}

export async function fetchRoads(lat, lon) {
  const apiKey = process.env.TRAFIKVERKET_API_KEY?.trim();
  if (!apiKey) return { enabled: false };
  const key = placeKey(lat, lon);
  try {
    return await cached(roadCache, key, 10 * MINUTE, async () => {
      const response = await request("https://api.trafikinfo.trafikverket.se/v2/data.json", {
        method: "POST",
        headers: { "Content-Type": "text/xml", "User-Agent": USER_AGENT },
        body: trafikverketXml(apiKey, lat, lon),
        timeout: 20000,
      });
      if (!response.ok) throw new Error(`Trafikverket svarade ${response.status}`);
      const report = parseRoads(await response.json(), lat, lon);
      return {
        enabled: true,
        headline: roadHeadline(report),
        warns: roadsWarn(report),
        stretches: report.stretches.slice(0, 4),
        stations: report.stations.slice(0, 3),
        source: report.source,
      };
    });
  } catch {
    return { enabled: true, error: "Väglaget kunde inte hämtas" };
  }
}

export async function fetchGeocode(query) {
  const q = query.trim();
  const key = q.toLocaleLowerCase("sv-SE");
  return cached(geocodeCache, key, 24 * 60 * MINUTE, async () => {
    const params = new URLSearchParams({
      name: q,
      count: "6",
      language: "sv",
      format: "json",
    });
    const response = await readJson(
      `https://geocoding-api.open-meteo.com/v1/search?${params}`,
      { "User-Agent": USER_AGENT },
    );
    if (!response.ok) throw new Error(`Ortssök svarade ${response.status}`);
    const json = await response.json();
    const results = (json.results ?? []).map((place) => ({
      name: place.name,
      admin: place.admin1 || "",
      country: place.country || "",
      countryCode: place.country_code || "",
      lat: place.latitude,
      lon: place.longitude,
    }));
    results.sort((a, b) => {
      const as = a.countryCode === "SE" ? 0 : 1;
      const bs = b.countryCode === "SE" ? 0 : 1;
      return as - bs;
    });
    return results;
  });
}
