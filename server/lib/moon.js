const SYNODIC = 29.530588853;
const NEW_MOON = Date.UTC(2000, 0, 6, 18, 14, 0);

export function moonPhase(date) {
  const days = (date.getTime() - NEW_MOON) / 86400000;
  const age = ((days % SYNODIC) + SYNODIC) % SYNODIC;
  const phase = age / SYNODIC;
  const illumination = (1 - Math.cos(2 * Math.PI * phase)) / 2;
  return { phase, ageDays: age, illumination, name: moonName(phase) };
}

export function moonName(phase) {
  const p = ((phase % 1) + 1) % 1;
  if (p < 0.03 || p >= 0.97) return "Nymåne";
  if (p < 0.22) return "Tilltagande skära";
  if (p < 0.28) return "Första kvarteret";
  if (p < 0.47) return "Tilltagande måne";
  if (p < 0.53) return "Fullmåne";
  if (p < 0.72) return "Avtagande måne";
  if (p < 0.78) return "Sista kvarteret";
  return "Avtagande skära";
}
