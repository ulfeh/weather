import { rainPercent } from "./blend.js";

const DIRS = ["N", "NO", "O", "SO", "S", "SV", "V", "NV"];

export function cardinal(degrees) {
  if (degrees == null || Number.isNaN(degrees)) return "";
  const index = Math.round((((degrees % 360) + 360) % 360) / 45) % 8;
  return DIRS[index];
}

export function describeWeather({
  cloud = 0,
  precipitation = 0,
  snowShare = 0,
  thunderShare = 0,
  fogShare = 0,
  rainChance = 0,
  daily = false,
  night = false,
}) {
  if (thunderShare >= 0.3) return { icon: "thunder", text: "Åska" };
  const wet = daily ? precipitation >= 1 || rainChance >= 0.4 : precipitation >= 0.1;
  if (wet) {
    if (snowShare >= 0.6) return { icon: "snow", text: daily ? "Snö" : "Snöfall" };
    if (snowShare >= 0.25) return { icon: "sleet", text: "Snöblandat" };
    const heavy = precipitation >= (daily ? 8 : 2);
    return { icon: "rain", text: heavy ? "Kraftigt regn" : "Regn" };
  }
  if (!daily && fogShare >= 0.45) return { icon: "fog", text: "Dimma" };
  if (cloud < 15) return { icon: night ? "clear-night" : "clear", text: night ? "Klar natt" : "Klart" };
  if (cloud < 45) {
    return { icon: night ? "partly-night" : "partly", text: "Lätt molnighet" };
  }
  if (cloud < 75) return { icon: "mostly", text: "Molnigt" };
  return { icon: "overcast", text: "Mulet" };
}

export function withPercents(item) {
  return { ...item, rainPercent: rainPercent(item.rainChance ?? 0) };
}

const POLLEN_NAMES = {
  alder_pollen: "Al",
  birch_pollen: "Björk",
  grass_pollen: "Gräs",
  mugwort_pollen: "Gråbo",
};

const LEVEL_SV = {
  none: "Ingen",
  low: "Låg",
  moderate: "Måttlig",
  high: "Hög",
  veryHigh: "Mycket hög",
};

export function pollenLevel(type, grains) {
  const tree = type === "alder_pollen" || type === "birch_pollen";
  const [low, moderate, high] = tree ? [10, 100, 1000] : [10, 30, 80];
  if (grains < 1) return "none";
  if (grains < low) return "low";
  if (grains < moderate) return "moderate";
  if (grains < high) return "high";
  return "veryHigh";
}

export function pollenLabel(level) {
  return LEVEL_SV[level] ?? "Ingen";
}

export function describePollen(maxByType) {
  return Object.entries(POLLEN_NAMES).map(([type, name]) => {
    const grains = maxByType?.[type] ?? 0;
    const level = pollenLevel(type, grains);
    return { type, name, grains, level, label: pollenLabel(level) };
  });
}

export function uvLabel(index) {
  if (index == null || Number.isNaN(index)) return "Okänt";
  if (index < 3) return "Lågt";
  if (index < 6) return "Måttligt";
  if (index < 8) return "Högt";
  if (index < 11) return "Mycket högt";
  return "Extremt";
}

export function aqiLabel(aqi) {
  if (aqi == null || Number.isNaN(aqi)) return "Okänt";
  if (aqi <= 20) return "Bra";
  if (aqi <= 40) return "Ganska bra";
  if (aqi <= 60) return "Måttlig";
  if (aqi <= 80) return "Dålig";
  if (aqi <= 100) return "Mycket dålig";
  return "Extremt dålig";
}

export function formatDuration(ms) {
  if (ms == null) return "";
  const minutes = Math.round(ms / 60000);
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours && rest) return `${hours} tim ${rest} min`;
  if (hours) return `${hours} tim`;
  return `${rest} min`;
}

export function round1(value) {
  if (value == null || Number.isNaN(value)) return null;
  return Math.round(value * 10) / 10;
}

export function round2(value) {
  if (value == null || Number.isNaN(value)) return null;
  return Math.round(value * 100) / 100;
}
