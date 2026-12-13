import assert from "node:assert/strict";
import test from "node:test";
import { summarizeNowcast } from "../server/lib/nowcast.js";
import { auroraOutlook, kpNeeded, parseAurora } from "../server/lib/aurora.js";
import { moonPhase } from "../server/lib/moon.js";
import { daylightMs, sunTimes } from "../server/lib/sun.js";
import { parseRoads, roadHeadline, roadsWarn, trafikverketXml } from "../server/lib/roads.js";

function step(minutes, rate, symbol = "", temp = 1) {
  return {
    time: new Date(Date.UTC(2026, 11, 13, 12, minutes)).toISOString(),
    data: {
      instant: { details: { precipitation_rate: rate, air_temperature: temp } },
      next_1_hours: symbol ? { summary: { symbol_code: symbol } } : undefined,
    },
  };
}

test("nowcast: uppehåll, regn nu och snö om 15 min", () => {
  const dry = Array.from({ length: 24 }, (_, i) => step(i * 5, 0));
  assert.equal(summarizeNowcast(dry).text, "Uppehåll närmaste 2 timmarna");
  assert.equal(summarizeNowcast(dry).kind, "dry");

  const snow = Array.from({ length: 24 }, (_, i) => step(i * 5, i === 3 ? 1.2 : 0, "snow", -4));
  const snowText = summarizeNowcast(snow);
  assert.equal(snowText.text, "Snöfall om 15 min");
  assert.equal(snowText.kind, "snow");
  assert.equal(snowText.minutes, 15);

  const rain = [step(0, 2.2, "rain"), step(5, 0.2, "rain")];
  assert.equal(summarizeNowcast(rain).text, "Regn nu");

  const heavy = [step(0, 0, "cloudy", -3), step(5, 6, "heavyrain")];
  assert.equal(summarizeNowcast(heavy).text, "Kraftigt regn om 5 min");
});

test("norrsken, måne och sol", () => {
  assert.equal(kpNeeded(64.6), 3);
  assert.equal(kpNeeded(67.2), 2);
  assert.equal(kpNeeded(59), 5);
  assert.equal(auroraOutlook(64.6, 5).text, "God chans");
  assert.equal(auroraOutlook(64.6, 3).text, "Möjligt");
  assert.equal(auroraOutlook(64.6, 2).text, "Svag chans");
  assert.equal(auroraOutlook(64.6, 0.5).text, "Osannolikt");

  const steps = parseAurora([
    { time_tag: "2026-12-13T12:00:00", kp: 4, observed: "predicted" },
    { time_tag: "not-a-row" },
  ]);
  assert.equal(steps.length, 1);
  assert.equal(steps[0].kp, 4);

  const moon = moonPhase(new Date(Date.UTC(2000, 0, 6, 18, 14, 0)));
  assert.equal(moon.name, "Nymåne");
  const full = moonPhase(new Date(Date.UTC(2000, 0, 6, 18, 14, 0) + (29.530588853 / 2) * 86400000));
  assert.equal(full.name, "Fullmåne");
  assert.ok(full.illumination > 0.95);

  const winter = sunTimes(2026, 12, 13, 64.5958, 18.6735);
  const summer = sunTimes(2026, 6, 21, 64.5958, 18.6735);
  assert.ok(winter.rise && winter.set);
  assert.ok(daylightMs(winter) < 6 * 3600 * 1000);
  assert.ok(daylightMs(summer) > 18 * 3600 * 1000);
  const polar = sunTimes(2026, 12, 21, 78, 18);
  assert.equal(polar.polarNight, true);
  const midnight = sunTimes(2026, 6, 21, 78, 18);
  assert.equal(midnight.midnightSun, true);
});

test("väglag: halka syns, milt underlag döljer gammal risk, nyckel lämnar inte svaret", () => {
  const raw = {
    RESPONSE: {
      RESULT: [
        {
          RoadCondition: [
            {
              RoadNumber: "E12",
              LocationText: "E12 Lycksele - Storuman",
              ConditionCode: 2,
              ConditionText: "Besvärligt (risk för)",
              Warning: "Risk för halka",
              Cause: null,
              StartTime: "2026-12-13T05:00:00Z",
            },
          ],
          WeatherMeasurepoint: [
            {
              Name: "Lycksele",
              Geometry: { WGS84: "POINT (18.68 64.60)" },
              Observation: {
                Air: { Temperature: { Value: -8 }, Dewpoint: { Value: -9 } },
                Surface: { Temperature: { Value: -1.2 } },
                Weather: { Precipitation: "snow" },
                Aggregated30minutes: { Precipitation: { Snow: true, Rain: false } },
              },
            },
          ],
        },
      ],
    },
  };
  const report = parseRoads(raw, 64.5958, 18.6735);
  assert.equal(report.stretches.length, 1);
  assert.equal(report.stretches[0].place, "Lycksele – Storuman");
  assert.equal(report.stations[0].slippery, true);
  assert.equal(report.stations[0].snow, true);
  assert.equal(roadsWarn(report), true);
  assert.match(roadHeadline(report), /besvärligt/i);

  report.stations[0].surface = 4;
  report.stations[0].wet = false;
  report.stations[0].slippery = false;
  const mild = parseRoads(
    {
      RESPONSE: {
        RESULT: [
          {
            RoadCondition: raw.RESPONSE.RESULT[0].RoadCondition,
            WeatherMeasurepoint: [
              {
                Name: "Lycksele",
                Geometry: { WGS84: "POINT (18.68 64.60)" },
                Observation: {
                  Air: { Temperature: { Value: 2 } },
                  Surface: { Temperature: { Value: 4 } },
                  Weather: { Precipitation: "no" },
                },
              },
            ],
          },
        ],
      },
    },
    64.5958,
    18.6735,
  );
  assert.equal(mild.stretches.length, 0);
  assert.equal(roadHeadline(mild), "Inget besvärligt väglag i närheten");

  const xml = trafikverketXml('nyckel&"x"', 64.5, 18.6);
  assert.match(xml, /nyckel&amp;&quot;x&quot;/);
  assert.match(xml, /radius="30000m"/);
  assert.match(xml, /radius="25000m"/);
  assert.doesNotMatch(JSON.stringify(mild), /nyckel/);
});
