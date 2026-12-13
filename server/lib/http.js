export const USER_AGENT =
  "xeneon-vader/1.0 (local weather panel; +https://github.com/ulfeh/weather)";

export async function request(url, { headers = {}, timeout = 20000, method = "GET", body } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  try {
    return await fetch(url, { method, headers, body, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

export function parseHttpDate(value) {
  if (!value) return null;
  const t = Date.parse(value);
  return Number.isNaN(t) ? null : t;
}
