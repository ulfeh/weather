/** Ungefär det Kp som krävs för norrsken norrut på himlen i Sverige. */
export function kpNeeded(lat) {
  if (lat >= 67) return 2;
  if (lat >= 64) return 3;
  if (lat >= 61) return 4;
  if (lat >= 58) return 5;
  return 6;
}

export function parseAurora(raw) {
  const rows = typeof raw === "string" ? JSON.parse(raw) : raw;
  const steps = [];
  if (!Array.isArray(rows)) return steps;
  for (const row of rows) {
    if (!row || typeof row.time_tag !== "string" || typeof row.kp !== "number") continue;
    const tag = row.time_tag.endsWith("Z") ? row.time_tag : `${row.time_tag}Z`;
    const time = new Date(tag);
    if (Number.isNaN(time.getTime())) continue;
    steps.push({ time, kp: row.kp, observed: row.observed === "observed" });
  }
  return steps;
}

export function kpAt(steps, instant) {
  const t = instant.getTime();
  let found = null;
  for (const step of steps) {
    const end = step.time.getTime() + 3 * 3600 * 1000;
    if (step.time.getTime() <= t && t < end) found = step.kp;
  }
  return found;
}

export function maxBetween(steps, from, to) {
  let most = null;
  for (const step of steps) {
    const end = step.time.getTime() + 3 * 3600 * 1000;
    if (end > from.getTime() && step.time.getTime() < to.getTime()) {
      most = most == null ? step.kp : Math.max(most, step.kp);
    }
  }
  return most;
}

export function auroraOutlook(lat, kp) {
  const needed = kpNeeded(lat);
  if (kp == null) {
    return { needed, kp: null, level: "unknown", text: "Okänt" };
  }
  if (kp >= needed + 2) return { needed, kp, level: "high", text: "God chans" };
  if (kp >= needed) return { needed, kp, level: "possible", text: "Möjligt" };
  if (kp >= needed - 1) return { needed, kp, level: "low", text: "Svag chans" };
  return { needed, kp, level: "unlikely", text: "Osannolikt" };
}
