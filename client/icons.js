const cloud =
  '<path d="M16.5 33.5h16a7 7 0 0 0 .6-14 9 9 0 0 0-17.3-2.2 6.2 6.2 0 0 0 .7 16.2z" fill="currentColor" fill-opacity=".14"/>';

const PATHS = {
  clear: `
    <circle cx="24" cy="24" r="7" fill="currentColor" stroke="none"/>
    <path d="M24 7.5v4.5M24 36v4.5M7.5 24H12M36 24h4.5M11.8 11.8l3.2 3.2M33 33l3.2 3.2M11.8 36.2l3.2-3.2M33 15l3.2-3.2"/>`,
  "clear-night": `
    <path d="M29 9.5A13.5 13.5 0 1 0 38 27 10.5 10.5 0 0 1 29 9.5z" fill="currentColor" stroke="none"/>
    <path d="M14 12.5l.6 1.6 1.6.2-1.3 1 .4 1.6L14 16.1l-1.3.8.4-1.6-1.3-1 1.6-.2z" fill="currentColor" stroke="none"/>`,
  partly: `
    <circle cx="18" cy="16" r="5.5" fill="currentColor" stroke="none"/>
    <path d="M18 6.5v2.5M18 23v2.5M8.5 16H11M25 16h2.5M11.2 9.2l1.6 1.6M23.2 21.2l1.6 1.6M11.2 22.8l1.6-1.6"/>
    ${cloud}`,
  "partly-night": `
    <path d="M17 8.5a8 8 0 1 0 6.2 12.2A6.2 6.2 0 0 1 17 8.5z" fill="currentColor" stroke="none"/>
    ${cloud}`,
  mostly: `
    <circle cx="17" cy="15" r="5" fill="currentColor" stroke="none" opacity=".85"/>
    ${cloud}`,
  overcast: cloud,
  fog: `
    <path d="M10 18h22M8 24h28M12 30h20"/>`,
  rain: `
    ${cloud}
    <path d="M18 37.5v0M20 34.5c.8 1.4.8 2.4 0 3.6M28 34.5c.8 1.4.8 2.4 0 3.6"/>`,
  snow: `
    ${cloud}
    <path d="M18 37.2v-3.2M16.4 35.6h3.2M19.2 34.4l-2.4 2.4M16.8 34.4l2.4 2.4M29 38.2v-3.2M27.4 36.6h3.2"/>`,
  sleet: `
    ${cloud}
    <path d="M19 35c.8 1.3.8 2.2 0 3.4M29 37.2v-3M27.6 35.7h2.8"/>`,
  thunder: `
    ${cloud}
    <path d="M22 32.5h5l-3 5h5l-7 8 1.5-5.5H19z" fill="currentColor" stroke="none"/>`,
  wind: `<path d="M8 18h22a4 4 0 1 0-1.2-7.8M8 24h28a4 4 0 1 1-1.2 7.8M8 30h16"/>`,
  sun: `
    <circle cx="24" cy="24" r="6" fill="currentColor" stroke="none"/>
    <path d="M24 10v3.5M24 34.5V38M10 24h3.5M34.5 24H38M13.5 13.5l2.4 2.4M32.1 32.1l2.4 2.4M13.5 34.5l2.4-2.4M32.1 15.9l2.4-2.4"/>`,
  moon: `<path d="M28 8.5A14.5 14.5 0 1 0 39 28 11 11 0 0 1 28 8.5z" fill="currentColor" stroke="none"/>`,
  aurora: `<path d="M10 34c3-8 4-14 2-20M20 34c4-9 5-16 2-22M30 34c3-7 5-13 3-20M38 34c2-6 3-10 2-16"/>`,
  pin: `<path d="M24 42s10-11 10-19a10 10 0 1 0-20 0c0 8 10 19 10 19z"/><circle cx="24" cy="23" r="3.2"/>`,
  drop: `<path d="M24 8s8 10 8 16a8 8 0 0 1-16 0c0-6 8-16 8-16z" fill="currentColor" fill-opacity=".16"/>`,
};

export function icon(name) {
  const body = PATHS[name] || PATHS.overcast;
  return `<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}
