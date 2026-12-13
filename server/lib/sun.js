/**
 * Soluppgång och solnedgång med NOAA:s förenklade algoritm
 * (samma som himla-weather sun.dart). Någon minut fel, räcker för väder.
 */

function rad(degrees) {
  return degrees * Math.PI / 180;
}

function deg(radians) {
  return radians * 180 / Math.PI;
}

function wrap(value, mod) {
  return ((value % mod) + mod) % mod;
}

/**
 * @returns {{ rise: Date | null, set: Date | null, polarNight: boolean, midnightSun: boolean }}
 */
export function sunTimes(year, month, day, lat, lon) {
  const dayUtc = Date.UTC(year, month - 1, day);
  const yearStart = Date.UTC(year, 0, 1);
  const n = Math.round((dayUtc - yearStart) / 86400000) + 1;
  const lngHour = lon / 15;

  function event(rising) {
    const t = n + ((rising ? 6 : 18) - lngHour) / 24;
    const m = 0.9856 * t - 3.289;
    const l = wrap(m + 1.916 * Math.sin(rad(m)) + 0.02 * Math.sin(rad(2 * m)) + 282.634, 360);
    let ra = wrap(deg(Math.atan(0.91764 * Math.tan(rad(l)))), 360);
    ra += Math.floor(l / 90) * 90 - Math.floor(ra / 90) * 90;
    ra /= 15;
    const sinDec = 0.39782 * Math.sin(rad(l));
    const cosDec = Math.cos(Math.asin(sinDec));
    const cosH =
      (Math.cos(rad(90.833)) - sinDec * Math.sin(rad(lat))) / (cosDec * Math.cos(rad(lat)));
    if (cosH > 1) return Number.POSITIVE_INFINITY;
    if (cosH < -1) return Number.NEGATIVE_INFINITY;
    const h = (rising ? 360 - deg(Math.acos(cosH)) : deg(Math.acos(cosH))) / 15;
    const localT = h + ra - 0.06571 * t - 6.622;
    return wrap(localT - lngHour, 24);
  }

  const riseHour = event(true);
  const setHour = event(false);
  if (riseHour === Number.POSITIVE_INFINITY || setHour === Number.POSITIVE_INFINITY) {
    return { rise: null, set: null, polarNight: true, midnightSun: false };
  }
  if (!Number.isFinite(riseHour) || !Number.isFinite(setHour)) {
    return { rise: null, set: null, polarNight: false, midnightSun: true };
  }

  const at = (utHours) => new Date(dayUtc + Math.round(utHours * 3600) * 1000);
  let rise = at(riseHour);
  let set = at(setHour);
  if (set.getTime() < rise.getTime()) set = new Date(set.getTime() + 86400000);
  return { rise, set, polarNight: false, midnightSun: false };
}

export function daylightMs(sun) {
  if (!sun.rise || !sun.set) return null;
  return sun.set.getTime() - sun.rise.getTime();
}
