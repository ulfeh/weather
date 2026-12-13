export const TZ = "Europe/Stockholm";

const partsFormat = new Intl.DateTimeFormat("en-GB", {
  timeZone: TZ,
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});

/** Kalenderdelar i svensk normaltid/sommartid. */
export function stockholmParts(date) {
  const map = {};
  for (const part of partsFormat.formatToParts(date)) {
    if (part.type !== "literal") map[part.type] = part.value;
  }
  const hour = map.hour === "24" ? 0 : Number(map.hour);
  return {
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
    hour,
    minute: Number(map.minute),
  };
}

export function dateKey(parts) {
  const p = (n) => String(n).padStart(2, "0");
  return `${parts.year}-${p(parts.month)}-${p(parts.day)}`;
}

export function sameDay(a, b) {
  return a.year === b.year && a.month === b.month && a.day === b.day;
}

/** Vardag 0 = söndag för ett kalenderdatum (oberoende av tidszon). */
export function weekdayIndex(year, month, day) {
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

const WEEKDAYS = ["sön", "mån", "tis", "ons", "tors", "fre", "lör"];

export function weekdayShort(year, month, day) {
  return WEEKDAYS[weekdayIndex(year, month, day)];
}

export function formatClock(date) {
  const p = stockholmParts(date);
  const hh = String(p.hour).padStart(2, "0");
  const mm = String(p.minute).padStart(2, "0");
  return `${hh}:${mm}`;
}

export function addDays(year, month, day, n) {
  const t = new Date(Date.UTC(year, month - 1, day + n));
  return {
    year: t.getUTCFullYear(),
    month: t.getUTCMonth() + 1,
    day: t.getUTCDate(),
  };
}
