/**
 * Hopvägning av 13 vädermodeller.
 *
 * Metodiken följer mickes66/himla-weather (LGPL-3.0), app/lib/data/blend.dart
 * och open_meteo.dart: medel för temperatur och vind, median för nederbörd
 * och moln, 10:e–90:e percentilen som spann, och SMHI-kalibrerade tabeller
 * för regnsannolikhet. Moln är median (inte medel) eftersom modellerna ofta
 * är oense mellan mulet och halvklart — ett medel av 100 % och 50 % blir
 * "mest moln" fast de flesta säger mulet.
 */

export const MODELS = [
  "ecmwf_ifs025",
  "ecmwf_aifs025_single",
  "icon_global",
  "icon_eu",
  "gfs_global",
  "meteofrance_arpege_europe",
  "ukmo_global_deterministic_10km",
  "metno_nordic",
  "dmi_harmonie_arome_europe",
  "knmi_harmonie_arome_europe",
  "gem_global",
  "jma_gsm",
  "cma_grapes_global",
];

export const VARIABLES = [
  "temperature_2m",
  "precipitation",
  "snowfall",
  "wind_speed_10m",
  "wind_gusts_10m",
  "wind_direction_10m",
  "cloud_cover",
];

export const OPTIONAL = ["weather_code", "relative_humidity_2m", "dew_point_2m"];

/** Open-Meteo märker summa/max med slutet av timmen. Timme 14 ska vara 14–15. */
export const PRECEDING = new Set(["precipitation", "snowfall", "wind_gusts_10m"]);

export const WEATHER_CODE_HOUR = "weather_code_hour";

export const RAIN_HOUR = 0.1;
export const RAIN_DAY = 1.0;
export const WAKE_FROM = 6;
export const WAKE_TO = 20;

/** Andel modeller med regn → hur ofta det faktiskt regnade (SMHI 2024-09..2026-10). */
export const HOUR_CHANCES = [
  [0.0, 0.003],
  [0.085, 0.02],
  [0.156, 0.043],
  [0.249, 0.081],
  [0.352, 0.114],
  [0.467, 0.186],
  [0.565, 0.248],
  [0.663, 0.314],
  [0.771, 0.413],
  [0.864, 0.513],
  [0.977, 0.774],
];

export const DAY_CHANCES = [
  [0.0, 0.011],
  [0.088, 0.057],
  [0.151, 0.093],
  [0.265, 0.16],
  [0.356, 0.186],
  [0.461, 0.296],
  [0.573, 0.368],
  [0.666, 0.481],
  [0.759, 0.545],
  [0.87, 0.638],
  [0.989, 0.858],
];

export function coarse(degrees) {
  return Math.round(degrees * 100) / 100;
}

export function startOfHour(xs) {
  if (!xs.length) return xs;
  return [...xs.slice(1), xs[xs.length - 1]];
}

export function mean(xs) {
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}

/** Linjär percentil, p i 0…1. */
export function percentile(xs, p) {
  const sorted = [...xs].sort((a, b) => a - b);
  const pos = (sorted.length - 1) * p;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

export function median(xs) {
  return percentile(xs, 0.5);
}

export function meanDirection(degrees) {
  if (!degrees.length) return null;
  const rad = Math.PI / 180;
  const x = mean(degrees.map((d) => Math.cos(d * rad)));
  const y = mean(degrees.map((d) => Math.sin(d * rad)));
  if (Math.abs(x) < 1e-9 && Math.abs(y) < 1e-9) return null;
  return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
}

export function interpolate(table, x) {
  if (x <= table[0][0]) return table[0][1];
  for (let i = 1; i < table.length; i++) {
    const [x1, y1] = table[i];
    if (x <= x1) {
      const [x0, y0] = table[i - 1];
      if (x >= x1 || x1 === x0) return y1;
      return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
    }
  }
  return table[table.length - 1][1];
}

export function hourChance(share) {
  return interpolate(HOUR_CHANCES, share);
}

export function dayChance(share) {
  return interpolate(DAY_CHANCES, share);
}

/** Visas i tiotal procent — tabellen är inte exaktare än så. */
export function rainPercent(chance) {
  return Math.round(chance * 10) * 10;
}

export function isWaking(hour) {
  return hour >= WAKE_FROM && hour < WAKE_TO;
}

/**
 * Vindavkylning (SMHI:s effektiva temperatur) under 10 °C och blåst,
 * värmeindex från 27 °C och fukt, annars temperaturen själv.
 */
export function feelsLike(temp, windMs, humidity) {
  const kmh = windMs * 3.6;
  if (temp <= 10 && kmh >= 4.8) {
    const v = kmh ** 0.16;
    const chill = 13.12 + 0.6215 * temp - 11.37 * v + 0.3965 * temp * v;
    return Math.min(temp, chill);
  }
  if (temp >= 27 && humidity != null && humidity >= 40) {
    const t = temp * 9 / 5 + 32;
    const r = humidity;
    const hi =
      -42.379 +
      2.04901523 * t +
      10.14333127 * r -
      0.22475541 * t * r -
      0.00683783 * t * t -
      0.05481717 * r * r +
      0.00122874 * t * t * r +
      0.00085282 * t * r * r -
      0.00000199 * t * t * r * r;
    return Math.max(temp, (hi - 32) * 5 / 9);
  }
  return temp;
}

export function forecastUrl(lat, lon) {
  const params = new URLSearchParams({
    latitude: String(coarse(lat)),
    longitude: String(coarse(lon)),
    hourly: [...VARIABLES, ...OPTIONAL].join(","),
    models: MODELS.join(","),
    forecast_days: "10",
    past_days: "1",
    timezone: "Europe/Stockholm",
    timeformat: "unixtime",
    wind_speed_unit: "ms",
  });
  return `https://api.open-meteo.com/v1/forecast?${params}`;
}

function asNumber(value) {
  if (value == null) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/** Råsvar från Open-Meteo → tidsserier med föregående-timmes-variabler flyttade. */
export function fromOpenMeteo(json) {
  const hourly = json?.hourly;
  if (!hourly?.time) throw new Error("Ogiltigt prognossvar");
  const times = hourly.time.map((t) =>
    new Date((typeof t === "number" ? t : Date.parse(`${t}Z`)) * (typeof t === "number" ? 1000 : 1)),
  );
  const series = {};
  for (const variable of [...VARIABLES, ...OPTIONAL]) {
    const perModel = {};
    for (const model of MODELS) {
      const values = hourly[`${variable}_${model}`];
      if (!values) continue;
      const xs = values.map(asNumber);
      perModel[model] = PRECEDING.has(variable) ? startOfHour(xs) : xs;
    }
    series[variable] = perModel;
  }
  series[WEATHER_CODE_HOUR] = {};
  for (const [model, xs] of Object.entries(series.weather_code ?? {})) {
    series[WEATHER_CODE_HOUR][model] = startOfHour(xs);
  }
  return { times, series };
}

function valuesAt(forecast, index) {
  const out = [];
  for (const model of MODELS) {
    const row = {};
    let complete = true;
    for (const variable of VARIABLES) {
      const value = forecast.series[variable]?.[model]?.[index];
      if (value == null) {
        complete = false;
        break;
      }
      row[variable] = value;
    }
    if (complete) out.push(row);
  }
  return out;
}

function codesAt(forecast, variable, index) {
  const xs = [];
  for (const model of MODELS) {
    const value = forecast.series[variable]?.[model]?.[index];
    if (value != null) xs.push(value);
  }
  return xs;
}

function optionalMean(forecast, variable, index) {
  const xs = codesAt(forecast, variable, index);
  return xs.length ? mean(xs) : null;
}

function share(xs, test) {
  if (!xs.length) return 0;
  return xs.filter(test).length / xs.length;
}

/**
 * @param {ReturnType<typeof fromOpenMeteo>} forecast
 * @param {(date: Date) => {year:number,month:number,day:number,hour:number,minute:number}} partsOf
 */
export function blendHours(forecast, partsOf) {
  const hours = [];
  for (let i = 0; i < forecast.times.length; i++) {
    const rows = valuesAt(forecast, i);
    if (rows.length < 2) continue;
    const col = (name) => rows.map((row) => row[name]);
    const temps = col("temperature_2m");
    const precip = col("precipitation");
    const raining = rows.filter((row) => row.precipitation >= RAIN_HOUR);
    const snowShare = raining.length
      ? raining.filter((row) => row.snowfall > 0).length / raining.length
      : 0;
    const codes = codesAt(forecast, "weather_code", i);
    const hourCodes = codesAt(forecast, WEATHER_CODE_HOUR, i);
    const time = forecast.times[i];
    const parts = partsOf(time);
    hours.push({
      time,
      ...parts,
      models: rows.length,
      temperature: mean(temps),
      tempLow: percentile(temps, 0.1),
      tempHigh: percentile(temps, 0.9),
      precipitation: median(precip),
      rainChance: hourChance(raining.length / rows.length),
      wind: mean(col("wind_speed_10m")),
      gusts: mean(col("wind_gusts_10m")),
      windFrom: meanDirection(col("wind_direction_10m")),
      cloud: median(col("cloud_cover")),
      snowShare,
      thunderShare: share(hourCodes, (code) => code >= 95),
      fogShare: share(codes, (code) => code === 45 || code === 48),
      humidity: optionalMean(forecast, "relative_humidity_2m", i),
      dewPoint: optionalMean(forecast, "dew_point_2m", i),
    });
  }
  return hours;
}

/**
 * (mm, chans) för modellernas vakna timmar från och med start.
 * perModel: { time: Date, mm: number }[][]
 */
export function rainFrom(perModel, start) {
  if (!perModel.length) return [0, 0];
  const startMs = start.getTime();
  if (!perModel.some((hours) => hours.some((hour) => hour.time.getTime() >= startMs))) {
    return [0, 0];
  }
  const sums = perModel.map((hours) => {
    const sum = hours
      .filter((hour) => hour.time.getTime() >= startMs)
      .reduce((acc, hour) => acc + hour.mm, 0);
    return Math.round(sum * 100) / 100;
  });
  return [median(sums), dayChance(sums.filter((sum) => sum >= RAIN_DAY).length / sums.length)];
}

function maxOf(rows, key) {
  return rows.reduce((best, row) => Math.max(best, row[key]), -Infinity);
}

function minOf(rows, key) {
  return rows.reduce((best, row) => Math.min(best, row[key]), Infinity);
}

export function blendDays(forecast, hours, partsOf) {
  const byDate = new Map();
  for (let i = 0; i < forecast.times.length; i++) {
    const parts = partsOf(forecast.times[i]);
    const key = `${parts.year}-${parts.month}-${parts.day}`;
    if (!byDate.has(key)) byDate.set(key, { parts, indexes: [] });
    byDate.get(key).indexes.push(i);
  }

  const days = [];
  for (const { parts, indexes } of byDate.values()) {
    if (indexes.length < 23) continue;
    const perModel = new Map();
    const times = indexes.map((index) => forecast.times[index]);
    for (const index of indexes) {
      const rows = [];
      for (const model of MODELS) {
        const row = {};
        let complete = true;
        for (const variable of VARIABLES) {
          const value = forecast.series[variable]?.[model]?.[index];
          if (value == null) {
            complete = false;
            break;
          }
          row[variable] = value;
        }
        if (!complete) continue;
        if (!perModel.has(model)) perModel.set(model, []);
        perModel.get(model).push(row);
      }
      void rows;
    }
    const complete = [...perModel.values()].filter((rows) => rows.length === indexes.length);
    if (complete.length < 2) continue;

    const each = (fn) => complete.map(fn);
    const highs = each((rows) => maxOf(rows, "temperature_2m"));
    const localTimes = times.map((time) => ({ time, parts: partsOf(time) }));
    const modelRain = complete.map((rows) => {
      const series = [];
      for (let k = 0; k < localTimes.length; k++) {
        if (isWaking(localTimes[k].parts.hour)) {
          series.push({ time: localTimes[k].time, mm: rows[k].precipitation });
        }
      }
      return series;
    });
    const dayStart = modelRain[0]?.[0]?.time ?? times[0];
    const [rainMm, chance] = rainFrom(modelRain, dayStart);
    const dayHours = hours.filter(
      (hour) => hour.year === parts.year && hour.month === parts.month && hour.day === parts.day,
    );
    const daytime = dayHours.filter((hour) => hour.hour >= 6 && hour.hour < 18);
    const wet = daytime.filter((hour) => hour.precipitation >= RAIN_HOUR);
    days.push({
      year: parts.year,
      month: parts.month,
      day: parts.day,
      models: complete.length,
      high: mean(highs),
      highLow: percentile(highs, 0.1),
      highHigh: percentile(highs, 0.9),
      low: mean(each((rows) => minOf(rows, "temperature_2m"))),
      precipitation: rainMm,
      rainChance: chance,
      wind: mean(each((rows) => maxOf(rows, "wind_speed_10m"))),
      gusts: mean(each((rows) => maxOf(rows, "wind_gusts_10m"))),
      cloud: daytime.length ? mean(daytime.map((hour) => hour.cloud)) : 0,
      snowShare: wet.length ? mean(wet.map((hour) => hour.snowShare)) : 0,
      thunderShare: dayHours.length
        ? dayHours.reduce((best, hour) => Math.max(best, hour.thunderShare), 0)
        : 0,
      fogShare: daytime.length
        ? daytime.reduce((best, hour) => Math.max(best, hour.fogShare), 0)
        : 0,
      modelRain,
    });
  }
  return days;
}

/** Idag: regn bara för vaken tid som är kvar. */
export function restOfDay(day, hourStart) {
  if (!day.modelRain?.length || !hourStart) return day;
  const [precipitation, rainChance] = rainFrom(day.modelRain, hourStart);
  return { ...day, precipitation, rainChance };
}
