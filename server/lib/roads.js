/** Väglag från Trafikverkets öppna data. Nyckeln lämnar aldrig servern. */

const MILD_SURFACE = 3;

function haversine(lat1, lon1, lat2, lon2) {
  const r = 6371;
  const p = Math.PI / 180;
  const dLat = (lat2 - lat1) * p;
  const dLon = (lon2 - lon1) * p;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * p) * Math.cos(lat2 * p) * Math.sin(dLon / 2) ** 2;
  return 2 * r * Math.asin(Math.sqrt(a));
}

function textOf(value) {
  if (typeof value === "string" && value.trim()) return value.trim();
  if (Array.isArray(value) && value.length) return value.map((item) => String(item)).join(", ");
  return null;
}

function numAt(root, path) {
  let at = root;
  for (const key of path) {
    at = at && typeof at === "object" ? at[key] : null;
  }
  return typeof at === "number" ? at : null;
}

export function parseRoads(raw, lat, lon) {
  const json = typeof raw === "string" ? JSON.parse(raw) : raw;
  const results = json?.RESPONSE?.RESULT ?? [];
  const stretches = [];
  const stations = [];
  for (const result of results) {
    for (const row of result.RoadCondition ?? []) {
      const code = Number(row.ConditionCode ?? 1);
      if (code < 2) continue;
      let place = String(row.LocationText ?? "");
      const prefix = String(row.RoadNumber ?? "");
      if (prefix && place.startsWith(prefix)) place = place.slice(prefix.length).trim();
      stretches.push({
        road: prefix.replace(/^E /, "E"),
        place: place.replaceAll(" - ", " – "),
        code,
        text: String(row.ConditionText ?? ""),
        warning: textOf(row.Warning),
        cause: textOf(row.Cause),
        since: row.StartTime ?? null,
      });
    }
    for (const point of result.WeatherMeasurepoint ?? []) {
      const obs = point.Observation ?? {};
      const wgs = point?.Geometry?.WGS84 ?? "";
      const match = /POINT \(([\d.]+) ([\d.]+)\)/.exec(wgs);
      const km = match ? haversine(lat, lon, Number(match[2]), Number(match[1])) : null;
      const precipitation = obs?.Weather?.Precipitation ?? "no";
      const aggregated = obs?.Aggregated30minutes?.Precipitation ?? {};
      const surface = numAt(obs, ["Surface", "Temperature", "Value"]);
      const dewpoint = numAt(obs, ["Air", "Dewpoint", "Value"]);
      const wet = precipitation !== "no" || aggregated.Rain === true || aggregated.Snow === true;
      stations.push({
        name: point.Name ?? "Station",
        km,
        air: numAt(obs, ["Air", "Temperature", "Value"]),
        surface,
        dewpoint,
        wet,
        snow: String(precipitation).includes("snow") || aggregated.Snow === true,
        slippery: surface != null && surface <= 0.5 && (wet || (dewpoint != null && surface <= dewpoint)),
      });
    }
  }
  stations.sort((a, b) => (a.km ?? 99) - (b.km ?? 99));
  const measured = stations.filter((station) => station.surface != null).slice(0, 3);
  const kept =
    measured.length && measured.every((station) => station.surface >= MILD_SURFACE && !station.wet)
      ? stretches.filter((stretch) => stretch.code > 2)
      : stretches;
  kept.sort((a, b) => b.code - a.code);
  return { stretches: kept, stations, source: "Trafikverket" };
}

export function roadHeadline(report) {
  if (!report) return null;
  if (report.stretches.some((stretch) => stretch.code >= 3)) return "Mycket besvärligt väglag";
  if (report.stretches.length) return "Besvärligt väglag";
  const slippery = report.stations.slice(0, 3).find((station) => station.slippery);
  if (slippery) {
    const rounded = Math.round(slippery.surface);
    const shown = rounded < 0 ? `−${Math.abs(rounded)}°` : `${rounded}°`;
    return `Halkrisk, vägbanan ${shown}`;
  }
  return "Inget besvärligt väglag i närheten";
}

export function roadsWarn(report) {
  if (!report) return false;
  return report.stretches.length > 0 || report.stations.slice(0, 3).some((station) => station.slippery);
}

export function trafikverketXml(apiKey, lat, lon) {
  const at = `${Number(lon)} ${Number(lat)}`;
  const key = String(apiKey).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
  const roadFields = ["RoadNumber", "LocationText", "ConditionCode", "ConditionText", "Warning", "Cause", "StartTime"];
  const stationFields = [
    "Name",
    "Geometry.WGS84",
    "Observation.Air.Temperature.Value",
    "Observation.Air.Dewpoint.Value",
    "Observation.Surface.Temperature.Value",
    "Observation.Weather.Precipitation",
    "Observation.Aggregated30minutes.Precipitation.Rain",
    "Observation.Aggregated30minutes.Precipitation.Snow",
  ];
  const include = (fields) => fields.map((field) => `<INCLUDE>${field}</INCLUDE>`).join("");
  return (
    `<REQUEST><LOGIN authenticationkey="${key}"/>` +
    `<QUERY objecttype="RoadCondition" schemaversion="1.2">` +
    `<FILTER><AND><WITHIN name="Geometry.WGS84" shape="center" value="${at}" radius="30000m"/>` +
    `<GT name="ConditionCode" value="1"/></AND></FILTER>` +
    include(roadFields) +
    `</QUERY>` +
    `<QUERY objecttype="WeatherMeasurepoint" schemaversion="2.1">` +
    `<FILTER><WITHIN name="Geometry.WGS84" shape="center" value="${at}" radius="25000m"/></FILTER>` +
    include(stationFields) +
    `</QUERY></REQUEST>`
  );
}
