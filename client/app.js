import { icon } from "./icons.js";

const TZ = "Europe/Stockholm";
const STORAGE = "xeneon-vader-v1";
const REFRESH_MS = 12 * 60 * 1000;
const LYCKSELE = { name: "Lycksele", lat: 64.5958, lon: 18.6735, admin: "Västerbotten" };

const state = {
  place: LYCKSELE,
  saved: [LYCKSELE],
  data: null,
  tab: "overview",
  overlay: false,
  query: "",
  results: [],
  loading: true,
  failed: false,
  stale: false,
};

const app = document.querySelector("#app");
const clockFormat = new Intl.DateTimeFormat("sv-SE", {
  timeZone: TZ,
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
const dateFormat = new Intl.DateTimeFormat("sv-SE", {
  timeZone: TZ,
  weekday: "short",
  day: "numeric",
  month: "short",
});

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[ch]));
}

function temp(value) {
  if (value == null || Number.isNaN(Number(value))) return "–";
  const rounded = Math.round(Number(value));
  return rounded < 0 ? `−${Math.abs(rounded)}°` : `${rounded}°`;
}

function mm(value) {
  if (value == null) return "–";
  if (value < 0.05) return "0 mm";
  return `${(Math.round(value * 10) / 10).toFixed(1).replace(".", ",")} mm`;
}

function clockOf(iso) {
  const parts = clockFormat.formatToParts(new Date(iso));
  const get = (type) => parts.find((part) => part.type === type)?.value ?? "";
  const hour = get("hour") === "24" ? "00" : get("hour");
  return `${hour}:${get("minute")}`;
}

function dateLine(date = new Date()) {
  return dateFormat.format(date).replace(/\.$/, "");
}

function windLine(item) {
  if (!item || item.wind == null) return "Vind saknas";
  const dir = item.windText ? `${item.windText} ` : "";
  const gust = item.gusts != null && item.gusts >= item.wind + 2 ? `, byar ${Math.round(item.gusts)}` : "";
  return `${dir}${Math.round(item.wind)} m/s${gust}`;
}

function loadStore() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE) || "null");
    if (raw?.place?.lat != null) state.place = raw.place;
    if (Array.isArray(raw?.saved) && raw.saved.length) state.saved = raw.saved;
  } catch {
    /* behåll Lycksele */
  }
}

function saveStore() {
  localStorage.setItem(STORAGE, JSON.stringify({ place: state.place, saved: state.saved }));
}

function samePlace(a, b) {
  return Math.abs(a.lat - b.lat) < 0.01 && Math.abs(a.lon - b.lon) < 0.01;
}

function skyOf(data) {
  const iconName = data?.current?.icon || "";
  const night = iconName.includes("night");
  const aurora = data?.aurora && (data.aurora.level === "high" || data.aurora.level === "possible") && night;
  if (aurora) return "aurora";
  if (iconName === "snow" || iconName === "sleet") return "snow";
  if (iconName === "rain" || iconName === "thunder") return "rain";
  if (night) return "night";
  if (iconName === "clear" || iconName === "partly") return "clear";
  return "cloud";
}

function stationLine(data) {
  const obs = data.observation?.temperature;
  if (!obs) return data.current?.source === "modell" ? "Modellprognos" : "Ingen färsk mätning";
  const when = clockOf(obs.time);
  if (data.current?.source === "smhi") return `SMHI ${obs.station} · ${when}`;
  return `Modell · SMHI ${temp(obs.value)} kl ${when}`;
}

async function loadWeather() {
  const place = state.place;
  const params = new URLSearchParams({
    lat: String(place.lat),
    lon: String(place.lon),
    name: place.name,
    admin: place.admin || "",
  });
  try {
    const response = await fetch(`/api/weather?${params}`);
    if (!response.ok) throw new Error("status");
    const json = await response.json();
    state.data = json;
    state.failed = !json.ok && !json.current;
    state.stale = false;
    state.loading = false;
  } catch {
    state.loading = false;
    if (state.data) state.stale = true;
    else state.failed = true;
  }
  render();
}

function header() {
  const tabs = [
    ["overview", "Översikt"],
    ["hours", "Timmar"],
    ["days", "10 dygn"],
    ["details", "Detaljer"],
  ];
  const sub = state.stale && state.data?.updated
    ? `senast ${clockOf(state.data.updated)}`
    : dateLine();
  return `
    <header class="header">
      <button class="place" data-action="place" type="button">
        ${icon("pin")}
        <strong>${esc(state.place.name)}</strong>
      </button>
      <div class="clock">
        <strong data-clock>${esc(clockFormat.format(new Date()).replace("24:", "00:"))}</strong>
        <span>${esc(sub)}</span>
      </div>
      <div class="tabs" role="tablist">
        ${tabs.map(([id, label]) => `
          <button type="button" role="tab" data-tab="${id}" aria-selected="${state.tab === id ? "true" : "false"}">${label}</button>
        `).join("")}
      </div>
    </header>`;
}

function banner(data) {
  const top = data?.warnings?.[0];
  if (!top) return `<button class="banner" hidden type="button"></button>`;
  const extra = data.warnings.length > 1 ? ` · +${data.warnings.length - 1}` : "";
  const text = `${top.levelName} · ${top.event}${top.area ? ` · ${top.area}` : ""}${top.summary ? ` — ${top.summary}` : ""}${extra}`;
  return `<button class="banner" data-level="${esc(top.level)}" data-tab="details" type="button">${esc(text)}</button>`;
}

function issues(data) {
  if (!data?.errors?.length || state.failed) return `<p class="issue" hidden></p>`;
  return `<p class="issue">${esc(data.errors.map((error) => error.message).join(" · "))}</p>`;
}

function cells(items, mode) {
  return items.map((item) => {
    const on = item.rainPercent >= 10 ? "1" : "0";
    if (mode === "hour") {
      return `<div class="cell">
        <span class="t">${String(item.hour).padStart(2, "0")}</span>
        <b class="n">${temp(item.temperature)}</b>
        <span class="p" data-on="${on}">${item.rainPercent} %</span>
        <span class="bar"><i style="width:${item.rainPercent}%"></i></span>
      </div>`;
    }
    return `<div class="cell">
      <span class="t">${esc(item.label)}</span>
      <span class="tiny">${icon(item.icon)}</span>
      <b class="n">${temp(item.high)}</b>
      <span class="lo">${temp(item.low)}</span>
      <span class="p" data-on="${on}">${item.rainPercent} %</span>
    </div>`;
  }).join("");
}

function overview(data) {
  const current = data.current;
  if (!current) {
    return `<div class="empty-state">Vädret kunde inte hämtas.<button type="button" data-action="retry">Försök igen</button></div>`;
  }
  const hours = (data.hours || []).slice(0, 8);
  const days = (data.days || []).slice(0, 7);
  const nowcast = data.nowcast;
  const arrow = current.windFrom == null
    ? ""
    : `<span class="arrow" style="transform:rotate(${current.windFrom}deg)"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5M12 5l-4 4M12 5l4 4"/></svg></span>`;
  const sun = data.sun?.polarNight
    ? "Solen nere"
    : data.sun?.midnightSun
      ? "Midnattssol"
      : data.sun?.rise
        ? `${data.sun.rise}–${data.sun.set}`
        : "—";
  const kp = data.aurora?.tonight ?? data.aurora?.kp;
  const aurora = data.aurora
    ? `Kp ${String(kp ?? "–").replace(".", ",")} · ${data.aurora.text.toLowerCase()}`
    : "Norrsken saknas";
  return `
    <div class="overview" data-view="overview">
      <section class="now">
        <div class="hero">
          <div class="mark">${icon(current.icon)}</div>
          <div>
            <p class="temp">${temp(current.temperature)}</p>
            <p class="condition">${esc(current.condition || "")}</p>
          </div>
        </div>
        <div class="meta">
          <p>Känns som ${temp(current.feelsLike)}</p>
          <p class="windline">${arrow}<span>${esc(windLine(current.source === "smhi" ? { ...current, gusts: null } : current))}</span></p>
          <p class="faint">${esc(stationLine(data))}</p>
        </div>
        <div class="nowcast" data-kind="${esc(nowcast?.kind || "dry")}">
          ${icon(nowcast?.kind === "snow" ? "snow" : nowcast?.kind === "dry" ? "cloud" : "drop")}
          <span>${esc(nowcast?.text || "Nederbörd just nu saknas")}</span>
        </div>
      </section>
      <section class="side">
        <h2 class="label">Närmaste timmarna</h2>
        <div class="strip">${cells(hours, "hour")}</div>
        <h2 class="label">Sju dygn</h2>
        <div class="strip">${cells(days, "day")}</div>
        <div class="quick">
          <div class="sun">${icon("sun")}<span>Sol ${esc(sun)}${data.sun?.daylight ? ` · ${esc(data.sun.daylight)}` : ""}</span></div>
          <div class="kp">${icon("aurora")}<span>${esc(aurora)}</span></div>
        </div>
      </section>
    </div>`;
}

function chart(hours) {
  if (hours.length < 2) return "";
  const lows = hours.map((hour) => hour.tempLow ?? hour.temperature);
  const highs = hours.map((hour) => hour.tempHigh ?? hour.temperature);
  const min = Math.min(...lows) - 1;
  const max = Math.max(...highs) + 1;
  const span = Math.max(1, max - min);
  const width = 1000;
  const height = 280;
  const x = (index) => ((index + 0.5) / hours.length) * width;
  const y = (value) => 24 + (1 - (value - min) / span) * 180;
  const line = hours.map((hour, index) => `${x(index).toFixed(1)},${y(hour.temperature).toFixed(1)}`).join(" ");
  const band = [
    ...hours.map((hour, index) => `${x(index).toFixed(1)},${y(hour.tempHigh ?? hour.temperature).toFixed(1)}`),
    ...hours.slice().reverse().map((hour, index) => {
      const i = hours.length - 1 - index;
      return `${x(i).toFixed(1)},${y(hour.tempLow ?? hour.temperature).toFixed(1)}`;
    }),
  ].join(" ");
  const bars = hours.map((hour, index) => {
    const barHeight = Math.max(2, (hour.rainPercent / 100) * 42);
    const barWidth = width / hours.length * 0.55;
    return `<rect x="${(x(index) - barWidth / 2).toFixed(1)}" y="${(248 - barHeight).toFixed(1)}" width="${barWidth.toFixed(1)}" height="${barHeight.toFixed(1)}" rx="2" fill="#9fd4f5" opacity="${hour.rainPercent ? 0.85 : 0.18}"/>`;
  }).join("");
  const labels = hours.map((hour, index) => (
    index % 6 === 0
      ? `<text x="${x(index).toFixed(1)}" y="272" text-anchor="middle" fill="#93a3b3" font-size="18">${String(hour.hour).padStart(2, "0")}</text>`
      : ""
  )).join("");
  return `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Temperatur och regnrisk 48 timmar">
    <polygon points="${band}" fill="rgba(255,255,255,0.08)"/>
    ${bars}
    <polyline points="${line}" fill="none" stroke="#f4f7f8" stroke-width="3" stroke-linejoin="round"/>
    ${labels}
  </svg>`;
}

function hoursView(data) {
  const hours = data.hours || [];
  const rows = hours.map((hour) => `
    <div class="row">
      <span>${String(hour.hour).padStart(2, "0")}:00</span>
      ${icon(hour.icon)}
      <b>${temp(hour.temperature)}</b>
      <span class="span">${temp(hour.tempLow)}…${temp(hour.tempHigh)}</span>
      <span>${hour.rainPercent} %</span>
      <span>${esc(windLine(hour))}</span>
    </div>`).join("");
  return `<div class="chart-view" data-view="hours">
    <div class="chart-wrap">${chart(hours)}</div>
    <div class="hour-table scroll">${rows || `<p class="empty-state">Ingen timprognos.</p>`}</div>
  </div>`;
}

function daysView(data) {
  const rows = (data.days || []).map((day) => `
    <div class="day-row">
      <b>${esc(day.label)} ${day.day}/${day.month}</b>
      ${icon(day.icon)}
      <span>${temp(day.high)} <span class="span">${temp(day.low)}</span></span>
      <span class="span">${temp(day.highLow)}…${temp(day.highHigh)}</span>
      <span>${day.rainPercent} % · ${esc(mm(day.precipitation))}</span>
      <span>${esc(windLine(day))}</span>
    </div>`).join("");
  return `<div class="day-list scroll" data-view="days">${rows || `<p class="empty-state">Ingen dygnsprognos.</p>`}</div>`;
}

function tile(title, body, extra = "") {
  return `<article class="tile${extra ? ` ${extra}` : ""}"><h3>${esc(title)}</h3>${body}</article>`;
}

function detailsView(data) {
  const current = data.current || {};
  const air = data.air;
  const aurora = data.aurora;
  const pollen = (air?.pollen || []).filter((item) => item.level !== "none");
  const pollenBody = pollen.length
    ? `<ul>${pollen.map((item) => `<li><span>${esc(item.name)}</span><span>${esc(item.label)}</span></li>`).join("")}</ul>`
    : `<p>Ingen pollen just nu.</p>`;
  const roads = data.roads;
  const roadTile = !roads?.enabled
    ? ""
    : roads.error
      ? tile("Väglag", `<p>${esc(roads.error)}</p>`)
      : tile("Väglag", `
          <p class="big">${esc(roads.headline || "")}</p>
          ${(roads.stations || []).slice(0, 2).map((station) => `
            <p>${esc(station.name)}${station.surface == null ? "" : ` · vägbana ${temp(station.surface)}`}${station.air == null ? "" : `, luft ${temp(station.air)}`}</p>
          `).join("")}
          ${(roads.stretches || []).slice(0, 3).map((stretch) => `<p>${esc(stretch.road)} ${esc(stretch.place)} · ${esc(stretch.text)}</p>`).join("")}
          <p class="faint">Källa: Trafikverket</p>`);
  const cloudNote = current.cloud >= 70 ? " Mulet minskar chansen att se det." : "";
  return `<div class="detail-grid scroll" data-view="details">
    ${tile("Just nu", `
      <p class="big">${temp(current.temperature)} ${esc(current.condition || "")}</p>
      <p>Känns som ${temp(current.feelsLike)}</p>
      <p>Spann ${temp(current.tempLow)}…${temp(current.tempHigh)}${current.models ? ` · ${current.models} modeller` : ""}</p>`)}
    ${tile("Vind och fukt", `
      <p>${esc(windLine(current.source === "smhi" ? { ...current, gusts: null } : current))}</p>
      ${current.gusts == null ? "" : `<p>Byar i prognosen ${Math.round(current.gusts)} m/s</p>`}
      <p>Luftfuktighet ${current.humidity == null ? "–" : `${current.humidity} %`}</p>
      <p>Daggpunkt ${temp(current.dewPoint)}</p>
      <p>Moln ${current.cloud == null ? "–" : `${current.cloud} %`}</p>`)}
    ${tile("Nederbörd", `
      <p>${esc(data.nowcast?.text || "Ingen närprognos")}</p>
      <p>Idag ${data.days?.[0] ? `${data.days[0].rainPercent} % · ${mm(data.days[0].precipitation)}` : "–"}</p>
      <p class="faint">Regnrisk i tiotal, kalibrerad mot SMHI.</p>`)}
    ${tile("UV", `<p class="big">${air?.uvMax == null ? "–" : String(air.uvMax).replace(".", ",")}</p><p>${esc(air?.uvLabel || "Saknas")} idag${air?.uvNow == null ? "" : ` · nu ${String(air.uvNow).replace(".", ",")}`}</p>`)}
    ${tile("Luft", `<p class="big">${air?.aqi == null ? "–" : air.aqi}</p><p>${esc(air?.aqiLabel || "Saknas")}</p>`)}
    ${tile("Pollen", pollenBody)}
    ${tile("Sol", `
      <p>${data.sun?.polarNight ? "Polarnatt" : data.sun?.midnightSun ? "Midnattssol" : `Upp ${esc(data.sun?.rise || "–")} · ner ${esc(data.sun?.set || "–")}`}</p>
      <p>Dagslängd ${esc(data.sun?.daylight || "–")}</p>`)}
    ${tile("Måne", `<p class="big">${esc(data.moon?.name || "–")}</p><p>${data.moon ? `${Math.round(data.moon.illumination * 100)} % upplyst` : ""}</p>`)}
    ${tile("Norrsken", aurora ? `
      <p class="big">${esc(aurora.text)}</p>
      <p>Kp nu ${aurora.kp == null ? "–" : String(aurora.kp).replace(".", ",")} · i natt ${aurora.tonight == null ? "–" : String(aurora.tonight).replace(".", ",")}</p>
      <p>Kräver ungefär Kp ${aurora.needed} på den här breddgraden.${esc(cloudNote)}</p>` : `<p>Ingen Kp-prognos.</p>`)}
    ${roadTile}
    ${(data.warnings || []).map((warning) => tile(warning.levelName, `
      <p class="big">${esc(warning.event)}</p>
      <p>${esc(warning.area)}</p>
      ${(warning.sections || []).slice(0, 3).map((section) => `<p><b>${esc(section.title)}. </b>${esc(section.text)}</p>`).join("")}
    `)).join("")}
    ${tile("Källor", `<p>Prognos: Open-Meteo, 13 modeller (CC BY 4.0). Mätning och varningar: SMHI (CC BY 4.0). Nederbörd nu: MET Norway (CC BY 4.0). UV och pollen: CAMS via Open-Meteo. Norrsken: NOAA SWPC. Hopvägningen följer metoden i himla-weather.</p>`, "sources")}
  </div>`;
}

function overlay() {
  const results = state.results.map((place) => `
    <button type="button" class="pick" data-action="choose" data-name="${esc(place.name)}" data-admin="${esc(place.admin)}" data-lat="${place.lat}" data-lon="${place.lon}">
      <span>${esc(place.name)}</span>
      <small>${esc([place.admin, place.country].filter(Boolean).join(" · "))}</small>
    </button>`).join("");
  const saved = state.saved.map((place) => `
    <button type="button" class="pick" data-action="choose" data-name="${esc(place.name)}" data-admin="${esc(place.admin || "")}" data-lat="${place.lat}" data-lon="${place.lon}">
      <span>${esc(place.name)}</span>
      <small>${esc(place.admin || "Sparad")}</small>
    </button>`).join("");
  const already = state.saved.some((place) => samePlace(place, state.place));
  return `
    <div class="overlay" ${state.overlay ? "" : "hidden"}>
      <header>
        <h2>Välj ort</h2>
        <button class="ghost" type="button" data-action="close">Stäng</button>
      </header>
      <input class="search" type="search" placeholder="Sök ort" value="${esc(state.query)}" autocomplete="off" enterkeyhint="search" />
      <div class="results">
        ${results}
        <p class="label">Sparade</p>
        ${saved}
        ${already ? "" : `<button class="ghost" type="button" data-action="save">Spara ${esc(state.place.name)}</button>`}
      </div>
    </div>`;
}

function stage() {
  if (state.loading && !state.data) {
    return `<div class="empty-state">Hämtar väder för ${esc(state.place.name)}…</div>`;
  }
  if (state.failed || !state.data) {
    return `<div class="empty-state">Kunde inte nå vädertjänsten.<button type="button" data-action="retry">Försök igen</button></div>`;
  }
  const views = {
    overview: overview(state.data),
    hours: hoursView(state.data),
    days: daysView(state.data),
    details: detailsView(state.data),
  };
  return `<div class="stage">${views[state.tab] || views.overview}</div>`;
}

function render() {
  const active = document.activeElement;
  const keepSearch = state.overlay && active?.classList?.contains("search");
  app.innerHTML = `
    <div class="app">
      ${header()}
      <div class="alerts">
        ${banner(state.data)}
        ${issues(state.data)}
      </div>
      ${stage()}
    </div>
    ${overlay()}`;
  document.body.dataset.sky = skyOf(state.data);
  document.body.dataset.ready = state.data?.current && state.tab === "overview" ? "1" : "0";
  document.title = `Väder · ${state.place.name}`;
  if (keepSearch) {
    const input = app.querySelector(".search");
    if (input) {
      input.focus();
      const end = input.value.length;
      input.setSelectionRange(end, end);
    }
  }
}

let searchTimer = 0;
async function search(query) {
  state.query = query;
  if (query.trim().length < 2) {
    state.results = [];
    render();
    return;
  }
  try {
    const response = await fetch(`/api/geocode?q=${encodeURIComponent(query.trim())}`);
    const json = await response.json();
    if (state.query !== query) return;
    state.results = json.results || [];
  } catch {
    state.results = [];
  }
  render();
}

function choosePlace(button) {
  state.place = {
    name: button.dataset.name,
    admin: button.dataset.admin || "",
    lat: Number(button.dataset.lat),
    lon: Number(button.dataset.lon),
  };
  state.overlay = false;
  state.loading = true;
  state.tab = "overview";
  saveStore();
  render();
  loadWeather();
}

app.addEventListener("click", (event) => {
  const tab = event.target.closest("[data-tab]");
  if (tab) {
    state.tab = tab.dataset.tab;
    render();
    return;
  }
  const action = event.target.closest("[data-action]");
  if (!action) return;
  if (action.dataset.action === "place") {
    state.overlay = !state.overlay;
    state.results = [];
    state.query = "";
    render();
    app.querySelector(".search")?.focus();
  } else if (action.dataset.action === "close") {
    state.overlay = false;
    render();
  } else if (action.dataset.action === "retry") {
    state.loading = !state.data;
    state.failed = false;
    render();
    loadWeather();
  } else if (action.dataset.action === "choose") {
    choosePlace(action);
  } else if (action.dataset.action === "save") {
    if (!state.saved.some((place) => samePlace(place, state.place))) {
      state.saved = [state.place, ...state.saved].slice(0, 8);
      saveStore();
      render();
    }
  }
});

app.addEventListener("input", (event) => {
  if (!event.target.classList.contains("search")) return;
  const value = event.target.value;
  state.query = value;
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => search(value), 250);
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && state.overlay) {
    state.overlay = false;
    render();
  }
});

setInterval(() => {
  const node = app.querySelector("[data-clock]");
  if (!node) return;
  const formatted = clockFormat.format(new Date());
  node.textContent = formatted.startsWith("24:") ? formatted.replace("24:", "00:") : formatted;
}, 1000);

setInterval(() => {
  if (!document.hidden) loadWeather();
}, REFRESH_MS);

loadStore();
render();
loadWeather();
