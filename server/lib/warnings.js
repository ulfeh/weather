/**
 * SMHI:s konsekvensbaserade varningar (gul, orange, röd).
 * Meddelanden och varningar till sjöss tas bort. Punkt-i-polygon mot
 * varningsområdets GeoJSON (longitud först).
 */

const RANK = { yellow: 1, orange: 2, red: 3 };

function clean(value) {
  const text = String(value ?? "").trim();
  return text.endsWith(".") ? text.slice(0, -1) : text;
}

function pick(map) {
  if (map == null) return "";
  if (typeof map === "string") return map;
  return String(map.sv ?? map.en ?? "");
}

export function pointInRing(ring, lat, lon) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = Number(ring[i][0]);
    const yi = Number(ring[i][1]);
    const xj = Number(ring[j][0]);
    const yj = Number(ring[j][1]);
    if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

export function pointInGeometry(geometry, lat, lon) {
  if (!geometry || !Array.isArray(geometry.coordinates)) return false;
  const polygons =
    geometry.type === "Polygon"
      ? [geometry.coordinates]
      : geometry.type === "MultiPolygon"
        ? geometry.coordinates
        : [];
  for (const polygon of polygons) {
    if (!polygon?.length) continue;
    if (!pointInRing(polygon[0], lat, lon)) continue;
    const inHole = polygon.slice(1).some((ring) => pointInRing(ring, lat, lon));
    if (!inHole) return true;
  }
  return false;
}

/**
 * @param {string | unknown[]} raw
 * @param {Date} now
 */
export function parseWarnings(raw, lat, lon, now) {
  const list = typeof raw === "string" ? JSON.parse(raw) : raw;
  if (!Array.isArray(list)) return [];
  const nowMs = now.getTime();
  const found = [];
  for (const warning of list) {
    const code = String(warning?.event?.code ?? "");
    if (code.endsWith("_SEA")) continue;
    for (const area of warning.warningAreas ?? []) {
      const level = ({ YELLOW: "yellow", ORANGE: "orange", RED: "red" })[area?.warningLevel?.code];
      if (!level) continue;
      const end = area.approximateEnd ? new Date(area.approximateEnd) : null;
      if (end && !Number.isNaN(end.getTime()) && end.getTime() < nowMs) continue;
      if (!pointInGeometry(area?.area?.geometry, lat, lon)) continue;
      const start = area.approximateStart ? new Date(area.approximateStart) : now;
      const event = clean(
        area.eventDescription != null ? pick(area.eventDescription) : pick(warning.event),
      );
      const sections = [];
      for (const description of area.descriptions ?? []) {
        const text = pick(description.text).trim();
        if (!text) continue;
        sections.push({
          code: String(description.title?.code ?? ""),
          title: clean(pick(description.title)),
          text,
        });
      }
      found.push({
        id: String(area.id ?? ""),
        level,
        event,
        area: clean(pick(area.areaName)),
        start: Number.isNaN(start.getTime()) ? now.toISOString() : start.toISOString(),
        end: end && !Number.isNaN(end.getTime()) ? end.toISOString() : null,
        summary: summaryOf(sections),
        sections,
      });
    }
  }
  return sortWarnings(joinWarnings(found));
}

function summaryOf(sections) {
  for (const code of ["HAPPENS", "INCIDENT"]) {
    const hit = sections.find((section) => section.code === code);
    if (hit) return hit.text;
  }
  return sections[0]?.text ?? "";
}

export function joinWarnings(list) {
  const chains = [];
  const sorted = [...list].sort((a, b) => a.start.localeCompare(b.start));
  for (const warning of sorted) {
    const chain = chains.find(
      (items) =>
        items[0].level === warning.level &&
        items[0].event === warning.event &&
        items[0].area === warning.area,
    );
    if (chain) chain.push(warning);
    else chains.push([warning]);
  }
  return chains.map((items) => (items.length === 1 ? items[0] : mergeChain(items)));
}

function mergeChain(items) {
  const first = items[0];
  let end = first.end;
  for (const item of items.slice(1)) {
    if (end == null) break;
    if (item.start > end) break;
    if (item.end == null || item.end > end) end = item.end;
  }
  return {
    ...first,
    id: items.map((item) => item.id).join("+"),
    end,
    parts: items.length,
  };
}

export function sortWarnings(list) {
  return [...list].sort((a, b) => {
    const byLevel = (RANK[b.level] ?? 0) - (RANK[a.level] ?? 0);
    return byLevel !== 0 ? byLevel : a.start.localeCompare(b.start);
  });
}

export const LEVEL_NAME = {
  yellow: "Gul varning",
  orange: "Orange varning",
  red: "Röd varning",
};
