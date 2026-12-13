import assert from "node:assert/strict";
import test from "node:test";
import { parseWarnings, pointInGeometry, pointInRing } from "../server/lib/warnings.js";

const now = new Date("2026-12-13T12:00:00Z");

function ring(minLon, minLat, maxLon, maxLat) {
  return [
    [minLon, minLat],
    [maxLon, minLat],
    [maxLon, maxLat],
    [minLon, maxLat],
    [minLon, minLat],
  ];
}

function polygon(rings) {
  return { type: "Polygon", coordinates: rings };
}

function area({ id, level, geometry, event = "Snöfall", end = "2026-12-14T18:00:00Z", areaName = "Södra Lapplandsfjällen." }) {
  return {
    id,
    approximateStart: "2026-12-13T06:00:00Z",
    approximateEnd: end,
    warningLevel: { code: level },
    eventDescription: { sv: event },
    areaName: { sv: areaName },
    area: { geometry },
    descriptions: [
      { title: { code: "HAPPENS", sv: "Vad händer?" }, text: { sv: "Det snöar ihållande." } },
      { title: { code: "INCIDENT", sv: "Händelse" }, text: { sv: "5–10 cm snö." } },
    ],
  };
}

function warning(code, areas) {
  return { event: { code, sv: code }, warningAreas: areas };
}

const inland = polygon([ring(18, 64, 19, 65)]);
const lycksele = { lat: 64.5958, lon: 18.6735 };

test("punkt i polygon, hål och utanför", () => {
  assert.equal(pointInRing(ring(18, 64, 19, 65), lycksele.lat, lycksele.lon), true);
  assert.equal(pointInGeometry(inland, 59.33, 18.06), false);
  const withHole = polygon([
    ring(18, 64, 19, 65),
    ring(18.4, 64.4, 18.9, 64.8),
  ]);
  assert.equal(pointInGeometry(withHole, lycksele.lat, lycksele.lon), false);
  assert.equal(pointInGeometry(withHole, 64.2, 18.2), true);
  assert.equal(
    pointInGeometry({ type: "MultiPolygon", coordinates: [inland.coordinates] }, lycksele.lat, lycksele.lon),
    true,
  );
});

test("filtrerar nivå, hav, utgångna och område — röd före gul", () => {
  const raw = [
    warning("WATER_SHORTAGE", [area({ id: "msg", level: "MESSAGE", geometry: inland })]),
    warning("WIND_SEA", [area({ id: "sea", level: "YELLOW", geometry: inland, event: "Medelvind till havs" })]),
    warning("SNOW", [area({ id: "old", level: "ORANGE", geometry: inland, end: "2026-12-13T11:00:00Z" })]),
    warning("SNOW", [area({ id: "away", level: "RED", geometry: polygon([ring(12, 55, 13, 56)]) })]),
    warning("SNOW", [area({ id: "yellow", level: "YELLOW", geometry: inland })]),
    warning("WIND", [area({ id: "red", level: "RED", geometry: inland, event: "Vind" })]),
  ];
  const found = parseWarnings(raw, lycksele.lat, lycksele.lon, now);
  assert.deepEqual(found.map((item) => item.id), ["red", "yellow"]);
  assert.equal(found[0].level, "red");
  assert.equal(found[0].levelName === undefined, true);
  assert.equal(found[1].event, "Snöfall");
  assert.equal(found[1].area, "Södra Lapplandsfjällen");
  assert.equal(found[1].summary, "Det snöar ihållande.");
});

test("slår ihop överlappande varningar med samma händelse", () => {
  const raw = [
    warning("SNOW", [
      area({ id: "a", level: "YELLOW", geometry: inland, end: "2026-12-13T18:00:00Z" }),
      area({
        id: "b",
        level: "YELLOW",
        geometry: inland,
        end: "2026-12-14T06:00:00Z",
      }),
    ]),
  ];
  raw[0].warningAreas[1].approximateStart = "2026-12-13T18:00:00Z";
  const found = parseWarnings(raw, lycksele.lat, lycksele.lon, now);
  assert.equal(found.length, 1);
  assert.equal(found[0].id, "a+b");
  assert.equal(Date.parse(found[0].end), Date.parse("2026-12-14T06:00:00Z"));
});
