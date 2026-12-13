const RATE = 0.1;

function kindOf(step) {
  const symbol = step.symbol ?? "";
  if (symbol.includes("sleet")) return "sleet";
  if (symbol.includes("snow")) return "snow";
  if (symbol.includes("rain") || symbol.includes("drizzle")) return "rain";
  if (step.temp != null && step.temp <= 0) return "snow";
  return "rain";
}

function word(kind, heavy) {
  if (kind === "snow") return heavy ? "Kraftigt snöfall" : "Snöfall";
  if (kind === "sleet") return heavy ? "Kraftigt snöblandat regn" : "Snöblandat regn";
  return heavy ? "Kraftigt regn" : "Regn";
}

/**
 * MET Norway Nowcast 2.0 → en svensk rad.
 * timeseries: råa punkter med data.instant.details.precipitation_rate (mm/h).
 */
export function summarizeNowcast(timeseries) {
  if (!Array.isArray(timeseries) || timeseries.length === 0) return null;
  const steps = timeseries.map((entry) => {
    const details = entry?.data?.instant?.details ?? {};
    const symbol =
      entry?.data?.next_1_hours?.summary?.symbol_code ??
      entry?.data?.next_6_hours?.summary?.symbol_code ??
      "";
    const rate = Number(details.precipitation_rate);
    return {
      time: Date.parse(entry.time),
      rate: Number.isFinite(rate) ? rate : 0,
      symbol: String(symbol),
      temp: Number.isFinite(details.air_temperature) ? details.air_temperature : null,
    };
  }).filter((step) => Number.isFinite(step.time));
  if (!steps.length) return null;

  const spanMin = (steps[steps.length - 1].time - steps[0].time) / 60000;
  const first = steps.findIndex((step) => step.rate >= RATE);
  if (first < 0) {
    return {
      kind: "dry",
      text: spanMin >= 90 ? "Uppehåll närmaste 2 timmarna" : "Uppehåll den närmaste tiden",
      minutes: null,
      rate: 0,
    };
  }

  const step = steps[first];
  const minutes = Math.max(0, Math.round((step.time - steps[0].time) / 60000));
  const kind = kindOf(step);
  const heavy = step.rate >= 4;
  const label = word(kind, heavy);
  const text = minutes <= 2 ? `${label} nu` : `${label} om ${minutes} min`;
  return { kind, text, minutes, rate: step.rate };
}
