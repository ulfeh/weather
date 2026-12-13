import assert from "node:assert/strict";
import test from "node:test";
import {
  DAY_CHANCES,
  HOUR_CHANCES,
  MODELS,
  VARIABLES,
  blendDays,
  blendHours,
  dayChance,
  feelsLike,
  forecastUrl,
  fromOpenMeteo,
  hourChance,
  mean,
  median,
  percentile,
  rainFrom,
  rainPercent,
  restOfDay,
  startOfHour,
} from "../server/lib/blend.js";
import { stockholmParts } from "../server/lib/time.js";

const REQUIRED = [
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

test("tretton modeller och variabler", () => {
  assert.deepEqual(MODELS, REQUIRED);
  assert.equal(MODELS.length, 13);
  assert.ok(VARIABLES.includes("temperature_2m"));
  assert.ok(VARIABLES.includes("precipitation"));
  assert.ok(VARIABLES.includes("wind_gusts_10m"));
  const url = forecastUrl(64.5958, 18.6735);
  assert.match(url, /latitude=64\.6/);
  assert.match(url, /longitude=18\.67/);
  assert.match(url, /wind_speed_unit=ms/);
  for (const model of MODELS) assert.match(url, new RegExp(model));
});

test("föregående timme flyttas så att timme 14 är 14–15", () => {
  const raw = [0, 1, 2, 3, 4];
  assert.deepEqual(startOfHour(raw), [1, 2, 3, 4, 4]);
  assert.deepEqual(startOfHour([]), []);

  const hourly = { time: raw.map((_, i) => 1_700_000_000 + i * 3600) };
  for (const model of ["ecmwf_ifs025", "icon_global"]) {
    hourly[`precipitation_${model}`] = [0, 0, 9, 0, 0];
    hourly[`snowfall_${model}`] = [1, 2, 3, 4, 5];
    hourly[`wind_gusts_10m_${model}`] = [5, 6, 7, 8, 9];
    hourly[`temperature_2m_${model}`] = [0, 10, 20, 30, 40];
    hourly[`weather_code_${model}`] = [45, 0, 95, 0, 0];
  }
  const forecast = fromOpenMeteo({ hourly });
  assert.equal(forecast.series.precipitation.ecmwf_ifs025[1], 9);
  assert.equal(forecast.series.precipitation.ecmwf_ifs025[2], 0);
  assert.equal(forecast.series.temperature_2m.ecmwf_ifs025[2], 20);
  assert.equal(forecast.series.wind_gusts_10m.icon_global[2], 8);
  assert.equal(forecast.series.weather_code.ecmwf_ifs025[0], 45);
  assert.equal(forecast.series.weather_code_hour.ecmwf_ifs025[1], 95);
});

test("regnsannolikhet interpoleras och avrundas till tiotal", () => {
  for (const [share, chance] of HOUR_CHANCES) {
    assert.equal(hourChance(share), chance);
  }
  for (const [share, chance] of DAY_CHANCES) {
    assert.equal(dayChance(share), chance);
  }
  assert.equal(hourChance(-1), HOUR_CHANCES[0][1]);
  assert.equal(hourChance(2), HOUR_CHANCES.at(-1)[1]);
  const mid = hourChance((0.249 + 0.352) / 2);
  assert.ok(Math.abs(mid - (0.081 + 0.114) / 2) < 1e-12);

  assert.equal(rainPercent(0.003), 0);
  assert.equal(rainPercent(0.186), 20);
  assert.equal(rainPercent(0.248), 20);
  assert.equal(rainPercent(0.86), 90);
  assert.equal(rainPercent(0.774), 80);
});

test("percentil, median och vindavkylning", () => {
  assert.equal(mean([1, 2, 3]), 2);
  assert.equal(median([0, 10, 100]), 10);
  assert.equal(percentile([1, 2, 3], 0.1), 1.2);
  assert.equal(percentile([1, 2, 3], 0.9), 2.8);
  const chill = feelsLike(0, 5, 80);
  assert.ok(chill < -4 && chill > -6, `förväntade runt −5, fick ${chill}`);
  assert.equal(feelsLike(20, 5, 50), 20);
  const heat = feelsLike(30, 1, 60);
  assert.ok(heat > 30);
});

function hourTime(index) {
  return new Date(Date.UTC(2026, 0, 14, 23 + index));
}

function syntheticForecast() {
  const models = ["ecmwf_ifs025", "icon_global", "gfs_global"];
  const times = Array.from({ length: 24 }, (_, index) => hourTime(index));
  const series = {};
  for (const variable of VARIABLES) series[variable] = {};
  series.weather_code = {};
  series.weather_code_hour = {};
  series.relative_humidity_2m = {};
  series.dew_point_2m = {};

  const profiles = [
    { temp: 1, precip: 0.2, snow: 0.2, cloud: 0, wind: 2, dir: 350 },
    { temp: 2, precip: 0, snow: 0, cloud: 10, wind: 4, dir: 10 },
    { temp: 3, precip: 0.1, snow: 0, cloud: 100, wind: 6, dir: 0 },
  ];
  models.forEach((model, modelIndex) => {
    const profile = profiles[modelIndex];
    const length = 24;
    const fill = (value) => Array.from({ length }, () => value);
    series.temperature_2m[model] = fill(profile.temp);
    series.precipitation[model] = fill(0).map((_, hour) => (hour >= 6 && hour < 20 ? profile.precip : 0));
    series.snowfall[model] = fill(0).map((_, hour) => (hour >= 6 && hour < 20 ? profile.snow : 0));
    series.wind_speed_10m[model] = fill(profile.wind);
    series.wind_gusts_10m[model] = fill(profile.wind + 2);
    series.wind_direction_10m[model] = fill(profile.dir);
    series.cloud_cover[model] = fill(profile.cloud);
    series.weather_code[model] = fill(0);
    series.weather_code_hour[model] = fill(0);
    series.relative_humidity_2m[model] = fill(80);
    series.dew_point_2m[model] = fill(-2);
  });
  series.weather_code_hour.ecmwf_ifs025[14] = 95;
  series.weather_code.icon_global[14] = 45;
  series.weather_code.gfs_global[14] = 45;
  return { times, series };
}

test("hopväger tre modeller: medel, median, spann och dygnsregn", () => {
  const forecast = syntheticForecast();
  const hours = blendHours(forecast, stockholmParts);
  assert.equal(hours.length, 24);
  const at14 = hours.find((hour) => hour.hour === 14 && hour.day === 15);
  assert.ok(at14);
  assert.equal(at14.temperature, 2);
  assert.equal(at14.tempLow, 1.2);
  assert.equal(at14.tempHigh, 2.8);
  assert.equal(at14.cloud, 10);
  assert.equal(at14.wind, 4);
  assert.equal(at14.precipitation, 0.1);
  assert.equal(at14.models, 3);
  assert.ok(at14.snowShare > 0.3 && at14.snowShare < 0.7);
  assert.ok(Math.abs(at14.rainChance - hourChance(2 / 3)) < 1e-12);
  assert.equal(at14.thunderShare, 1 / 3);
  assert.equal(at14.fogShare, 2 / 3);
  assert.equal(at14.humidity, 80);
  assert.ok(at14.windFrom < 20 || at14.windFrom > 340);

  const quiet = hours.find((hour) => hour.hour === 2);
  assert.equal(quiet.precipitation, 0);
  assert.equal(quiet.rainChance, hourChance(0));

  const days = blendDays(forecast, hours, stockholmParts);
  assert.equal(days.length, 1);
  const day = days[0];
  assert.equal(day.high, 2);
  assert.equal(day.low, 2);
  assert.equal(day.precipitation, 1.4);
  assert.ok(Math.abs(day.rainChance - dayChance(2 / 3)) < 1e-9);
  assert.equal(rainPercent(day.rainChance), 50);

  const evening = hours.find((hour) => hour.hour === 18);
  const rest = restOfDay(day, evening.time);
  assert.ok(rest.precipitation < day.precipitation);
  assert.equal(rest.precipitation, 0.2);

  const after = restOfDay(day, hours.find((hour) => hour.hour === 20).time);
  assert.deepEqual(rainFrom(day.modelRain, after.modelRain ? hours.find((h) => h.hour === 20).time : hours.find((h) => h.hour === 20).time), [0, 0]);
  assert.equal(after.precipitation, 0);
  assert.equal(after.rainChance, 0);
});
