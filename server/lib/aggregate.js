import { fromOpenMeteo, blendHours, blendDays, feelsLike, restOfDay, rainPercent } from "./blend.js";
import { stockholmParts, dateKey, weekdayShort, addDays, formatClock } from "./time.js";
import { sunTimes, daylightMs } from "./sun.js";
import { moonPhase } from "./moon.js";
import { parseAurora, kpAt, maxBetween, auroraOutlook } from "./aurora.js";
import { summarizeNowcast } from "./nowcast.js";
import {
  aqiLabel,
  cardinal,
  describePollen,
  describeWeather,
  formatDuration,
  round1,
  round2,
  uvLabel,
} from "./present.js";
import { LEVEL_NAME } from "./warnings.js";
import {
  fetchAir,
  fetchAurora,
  fetchForecast,
  fetchNowcast,
  fetchObservation,
  fetchRoads,
  fetchWarnings,
} from "./sources.js";

export const DEFAULT_PLACE = {
  name: "Lycksele",
  lat: 64.5958,
  lon: 18.6735,
  admin: "Västerbotten",
};

function settle(result) {
  return result.status === "fulfilled" ? result.value : null;
}

function publicHour(hour, night) {
  const described = describeWeather({ ...hour, night });
  return {
    time: hour.time.toISOString(),
    year: hour.year,
    month: hour.month,
    day: hour.day,
    hour: hour.hour,
    models: hour.models,
    temperature: round1(hour.temperature),
    tempLow: round1(hour.tempLow),
    tempHigh: round1(hour.tempHigh),
    precipitation: round2(hour.precipitation),
    rainChance: hour.rainChance,
    rainPercent: rainPercent(hour.rainChance),
    wind: round1(hour.wind),
    gusts: round1(hour.gusts),
    windFrom: hour.windFrom == null ? null : Math.round(hour.windFrom),
    windText: cardinal(hour.windFrom),
    cloud: Math.round(hour.cloud),
    snowShare: round2(hour.snowShare),
    thunderShare: round2(hour.thunderShare),
    fogShare: round2(hour.fogShare),
    humidity: hour.humidity == null ? null : Math.round(hour.humidity),
    dewPoint: round1(hour.dewPoint),
    icon: described.icon,
    condition: described.text,
  };
}

function publicDay(day, todayKey, tomorrowKey) {
  const described = describeWeather({ ...day, daily: true });
  const key = dateKey(day);
  let label = weekdayShort(day.year, day.month, day.day);
  if (key === todayKey) label = "Idag";
  else if (key === tomorrowKey) label = "Imorgon";
  return {
    date: key,
    label,
    weekday: weekdayShort(day.year, day.month, day.day),
    day: day.day,
    month: day.month,
    models: day.models,
    high: round1(day.high),
    low: round1(day.low),
    highLow: round1(day.highLow),
    highHigh: round1(day.highHigh),
    precipitation: round2(day.precipitation),
    rainChance: day.rainChance,
    rainPercent: rainPercent(day.rainChance),
    wind: round1(day.wind),
    gusts: round1(day.gusts),
    cloud: Math.round(day.cloud),
    snowShare: round2(day.snowShare),
    icon: described.icon,
    condition: described.text,
  };
}

function isNight(sun, date) {
  if (!sun) return false;
  if (sun.polarNight) return true;
  if (sun.midnightSun || !sun.rise || !sun.set) return false;
  const t = date.getTime();
  return t < sun.rise.getTime() || t >= sun.set.getTime();
}

function sunPayload(parts, lat, lon) {
  const sun = sunTimes(parts.year, parts.month, parts.day, lat, lon);
  const tomorrow = addDays(parts.year, parts.month, parts.day, 1);
  const next = sunTimes(tomorrow.year, tomorrow.month, tomorrow.day, lat, lon);
  return {
    rise: sun.rise ? formatClock(sun.rise) : null,
    set: sun.set ? formatClock(sun.set) : null,
    daylight: formatDuration(daylightMs(sun)),
    polarNight: sun.polarNight,
    midnightSun: sun.midnightSun,
    nextRise: next.rise ? formatClock(next.rise) : null,
    _sun: sun,
    _next: next,
  };
}

function airPayload(json, now) {
  if (!json?.hourly?.time) return null;
  const hourly = json.hourly;
  const nowParts = stockholmParts(now);
  const today = dateKey(nowParts);
  let uvNow = null;
  let uvMax = null;
  let aqiNow = null;
  const pollenMax = {};
  for (let i = 0; i < hourly.time.length; i++) {
    const stamp = hourly.time[i];
    const instant = new Date(typeof stamp === "number" ? stamp * 1000 : stamp);
    const parts = stockholmParts(instant);
    const key = dateKey(parts);
    if (key === today) {
      const uv = hourly.uv_index?.[i];
      if (typeof uv === "number") uvMax = uvMax == null ? uv : Math.max(uvMax, uv);
    }
    const sameHour =
      parts.year === nowParts.year &&
      parts.month === nowParts.month &&
      parts.day === nowParts.day &&
      parts.hour === nowParts.hour;
    if (sameHour) {
      if (typeof hourly.uv_index?.[i] === "number") uvNow = hourly.uv_index[i];
      if (typeof hourly.european_aqi?.[i] === "number") aqiNow = hourly.european_aqi[i];
    }
    if (key === today) {
      for (const type of ["alder_pollen", "birch_pollen", "grass_pollen", "mugwort_pollen"]) {
        const value = hourly[type]?.[i];
        if (typeof value === "number") {
          pollenMax[type] = Math.max(pollenMax[type] ?? 0, value);
        }
      }
    }
  }
  const uv = uvMax ?? uvNow;
  return {
    uvNow: round1(uvNow),
    uvMax: round1(uv),
    uvLabel: uvLabel(uv),
    aqi: aqiNow == null ? null : Math.round(aqiNow),
    aqiLabel: aqiLabel(aqiNow),
    pollen: describePollen(pollenMax),
  };
}

function auroraPayload(raw, lat, now, sun) {
  if (!raw) return null;
  const steps = parseAurora(raw);
  if (!steps.length) return null;
  const current = kpAt(steps, now);
  let from = now;
  let to = new Date(now.getTime() + 12 * 3600 * 1000);
  if (sun?._sun?.set && sun?._next?.rise) {
    from = now.getTime() > sun._sun.set.getTime() ? now : sun._sun.set;
    to = sun._next.rise;
  }
  const tonight = maxBetween(steps, from, to);
  const outlook = auroraOutlook(lat, tonight ?? current);
  return {
    kp: current == null ? null : round1(current),
    tonight: tonight == null ? null : round1(tonight),
    needed: outlook.needed,
    level: outlook.level,
    text: outlook.text,
  };
}

function observationCurrent(observation) {
  if (!observation?.temperature) return null;
  const wind = observation.windSpeed?.value ?? null;
  const humidity = observation.humidity?.value ?? null;
  const described = describeWeather({
    cloud: observation.cloud?.value ?? 50,
    precipitation: 0,
  });
  return {
    temperature: observation.temperature.value,
    feelsLike: wind == null ? null : feelsLike(observation.temperature.value, wind, humidity),
    wind,
    windFrom: observation.windDir?.value ?? null,
    windText: cardinal(observation.windDir?.value),
    gusts: null,
    cloud: observation.cloud?.value ?? null,
    humidity: humidity == null ? null : Math.round(humidity),
    dewPoint: null,
    icon: described.icon,
    condition: described.text,
    models: null,
    tempLow: null,
    tempHigh: null,
    source: "smhi",
  };
}

export async function loadWeather({ lat, lon, name, admin }) {
  const now = new Date();
  const parts = stockholmParts(now);
  const todayKey = dateKey(parts);
  const tomorrow = addDays(parts.year, parts.month, parts.day, 1);
  const tomorrowKey = dateKey(tomorrow);

  const settled = await Promise.allSettled([
    fetchForecast(lat, lon),
    fetchObservation(lat, lon),
    fetchNowcast(lat, lon),
    fetchWarnings(lat, lon),
    fetchAir(lat, lon),
    fetchAurora(),
    fetchRoads(lat, lon),
  ]);
  const [forecastR, observationR, nowcastR, warningsR, airR, auroraR, roadsR] = settled;

  const errors = [];
  const note = (source, result, message) => {
    if (result.status === "rejected") errors.push({ source, message });
  };
  note("prognos", forecastR, "Prognosen kunde inte hämtas");
  note("smhi", observationR, "SMHI:s mätning kunde inte hämtas");
  note("nowcast", nowcastR, "Nederbördsprognosen kunde inte hämtas");
  note("varningar", warningsR, "Varningarna kunde inte hämtas");
  note("luft", airR, "UV och pollen kunde inte hämtas");
  note("norrsken", auroraR, "Norrskensprognosen kunde inte hämtas");

  const messages = {
    prognos: "Prognosen kunde inte hämtas",
    smhi: "SMHI:s mätning kunde inte hämtas",
    nowcast: "Nederbördsprognosen kunde inte hämtas",
    varningar: "Varningarna kunde inte hämtas",
    luft: "UV och pollen kunde inte hämtas",
    norrsken: "Norrskensprognosen kunde inte hämtas",
  };
  for (const error of errors) error.message = messages[error.source] ?? error.message;

  const sun = sunPayload(parts, lat, lon);
  const moon = moonPhase(now);
  let hours = [];
  let days = [];
  let current = null;

  if (forecastR.status === "fulfilled") {
    try {
      const forecast = fromOpenMeteo(forecastR.value);
      const blended = blendHours(forecast, stockholmParts);
      let blendedDays = blendDays(forecast, blended, stockholmParts);
      const currentHour = [...blended].reverse().find((hour) => hour.time.getTime() <= now.getTime());
      blendedDays = blendedDays.map((day) =>
        dateKey(day) === todayKey ? restOfDay(day, currentHour?.time ?? now) : day,
      );
      const from = currentHour ? blended.indexOf(currentHour) : 0;
      hours = blended.slice(from, from + 48).map((hour) => {
        const hourSun = sunTimes(hour.year, hour.month, hour.day, lat, lon);
        const stamp = hour.time;
        return publicHour(hour, isNight(hourSun, stamp));
      });
      days = blendedDays
        .filter((day) => dateKey(day) >= todayKey)
        .slice(0, 10)
        .map((day) => publicDay(day, todayKey, tomorrowKey));
      if (currentHour) {
        const night = isNight(sun._sun, now);
        const view = publicHour(currentHour, night);
        const humidity = observationR.status === "fulfilled"
          ? observationR.value.humidity?.value ?? view.humidity
          : view.humidity;
        current = {
          ...view,
          feelsLike: round1(feelsLike(currentHour.temperature, currentHour.wind, humidity)),
          source: "modell",
        };
      }
    } catch {
      errors.push({ source: "prognos", message: messages.prognos });
    }
  }

  const observation = settle(observationR);
  if (observation?.temperature && freshEnough(observation.temperature.time)) {
    const model = current;
    const wind = observation.windSpeed?.value ?? model?.wind ?? 0;
    const windFrom = observation.windDir?.value ?? model?.windFrom ?? null;
    const humidity = observation.humidity?.value ?? model?.humidity ?? null;
    const cloud = observation.cloud?.value ?? model?.cloud ?? 50;
    const described = model
      ? { icon: model.icon, condition: model.condition, cloud: model.cloud }
      : describeWeather({ cloud, night: isNight(sun._sun, now) });
    current = {
      ...(model ?? {}),
      temperature: round1(observation.temperature.value),
      feelsLike: round1(feelsLike(observation.temperature.value, wind, humidity)),
      wind: round1(wind),
      windFrom: windFrom == null ? null : Math.round(windFrom),
      windText: cardinal(windFrom),
      cloud: model ? model.cloud : Math.round(cloud),
      humidity: humidity == null ? null : Math.round(humidity),
      icon: described.icon,
      condition: model ? model.condition : described.text,
      source: "smhi",
    };
  } else if (!current && observation) {
    const fallback = observationCurrent(observation);
    if (fallback) {
      current = {
        ...fallback,
        temperature: round1(fallback.temperature),
        feelsLike: fallback.feelsLike == null ? null : round1(fallback.feelsLike),
        wind: fallback.wind == null ? null : round1(fallback.wind),
        windFrom: fallback.windFrom == null ? null : Math.round(fallback.windFrom),
        cloud: fallback.cloud == null ? null : Math.round(fallback.cloud),
      };
    }
  }

  let nowcast = null;
  if (nowcastR.status === "fulfilled") {
    nowcast = summarizeNowcast(nowcastR.value?.properties?.timeseries);
    if (nowcast && nowcast.kind !== "dry" && nowcast.minutes != null && nowcast.minutes <= 2 && current) {
      current = {
        ...current,
        icon: nowcast.kind === "snow" ? "snow" : nowcast.kind === "sleet" ? "sleet" : "rain",
        condition: nowcast.kind === "snow" ? "Snöfall" : nowcast.kind === "sleet" ? "Snöblandat" : "Regn",
      };
    }
  }

  const warnings = (settle(warningsR) ?? []).map((warning) => ({
    ...warning,
    levelName: LEVEL_NAME[warning.level] ?? "Varning",
  }));

  const roads = roadsR.status === "fulfilled" ? roadsR.value : { enabled: false };
  const { _sun, _next, ...sunPublic } = sun;

  return {
    ok: Boolean(current || hours.length),
    place: { name, lat, lon, admin: admin || "" },
    updated: now.toISOString(),
    timezone: "Europe/Stockholm",
    current,
    observation: observation
      ? {
          temperature: observation.temperature,
          wind: observation.windSpeed
            ? { ...observation.windSpeed, direction: observation.windDir?.value ?? null }
            : null,
          cloud: observation.cloud,
          humidity: observation.humidity,
        }
      : null,
    nowcast,
    warnings,
    hours,
    days,
    sun: sunPublic,
    moon: {
      name: moon.name,
      phase: round2(moon.phase),
      illumination: round2(moon.illumination),
    },
    aurora: auroraPayload(settle(auroraR), lat, now, sun),
    air: airPayload(settle(airR), now),
    roads,
    errors,
  };
}

function freshEnough(iso) {
  return Date.now() - Date.parse(iso) <= 3 * 60 * 60 * 1000;
}
