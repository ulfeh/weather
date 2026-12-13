import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { loadEnv } from "./lib/env.js";
import { DEFAULT_PLACE, loadWeather } from "./lib/aggregate.js";
import { fetchGeocode } from "./lib/sources.js";

loadEnv();

const clientRoot = fileURLToPath(new URL("../client/", import.meta.url));
const rootPrefix = clientRoot.endsWith(sep) ? clientRoot : clientRoot + sep;
const port = Number(process.env.PORT) || 8787;
const host = process.env.HOST || "127.0.0.1";

const types = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".json": "application/json; charset=utf-8",
  ".ico": "image/x-icon",
};

function send(res, status, body, headers = {}) {
  const payload = typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body);
  res.writeHead(status, {
    "Access-Control-Allow-Origin": "*",
    "Cache-Control": "no-store",
    ...headers,
  });
  res.end(payload);
}

function sendJson(res, status, body) {
  send(res, status, body, { "Content-Type": "application/json; charset=utf-8" });
}

function clientFile(urlPath) {
  let pathname = "/";
  try {
    pathname = decodeURIComponent(new URL(urlPath, "http://localhost").pathname);
  } catch {
    return null;
  }
  const rel = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
  if (!rel || rel.includes("\0")) return null;
  const full = normalize(join(clientRoot, rel));
  if (full !== clientRoot.replace(/\/$/, "") && !full.startsWith(rootPrefix)) return null;
  return full;
}

function numberIn(value, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < min || n > max) return null;
  return n;
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url || "/", "http://localhost");
  try {
    if (req.method === "GET" && url.pathname === "/api/health") {
      sendJson(res, 200, { ok: true });
      return;
    }
    if (req.method === "GET" && url.pathname === "/api/geocode") {
      const q = (url.searchParams.get("q") || "").trim().slice(0, 80);
      if (q.length < 2) {
        sendJson(res, 200, { results: [] });
        return;
      }
      const results = await fetchGeocode(q);
      sendJson(res, 200, { results });
      return;
    }
    if (req.method === "GET" && url.pathname === "/api/weather") {
      const lat = numberIn(url.searchParams.get("lat") ?? DEFAULT_PLACE.lat, -90, 90);
      const lon = numberIn(url.searchParams.get("lon") ?? DEFAULT_PLACE.lon, -180, 180);
      if (lat == null || lon == null) {
        sendJson(res, 400, { ok: false, error: "Ogiltig plats" });
        return;
      }
      const name = (url.searchParams.get("name") || DEFAULT_PLACE.name).trim().slice(0, 80) || DEFAULT_PLACE.name;
      const admin = (url.searchParams.get("admin") || "").trim().slice(0, 80);
      const weather = await loadWeather({ lat, lon, name, admin });
      sendJson(res, 200, weather);
      return;
    }
    if (req.method !== "GET" && req.method !== "HEAD") {
      sendJson(res, 405, { error: "Metoden stöds inte" });
      return;
    }
    const file = clientFile(url.pathname);
    if (!file) {
      send(res, 404, "Saknas", { "Content-Type": "text/plain; charset=utf-8" });
      return;
    }
    const body = await readFile(file);
    const type = types[extname(file)] || "application/octet-stream";
    send(res, 200, req.method === "HEAD" ? "" : body, { "Content-Type": type });
  } catch (error) {
    const missing = error && error.code === "ENOENT";
    if (missing) {
      send(res, 404, "Saknas", { "Content-Type": "text/plain; charset=utf-8" });
      return;
    }
    console.error(error);
    sendJson(res, 500, { ok: false, error: "Internt fel" });
  }
});

server.listen(port, host, () => {
  console.log(`Väderpanel: http://${host}:${port}/`);
});
