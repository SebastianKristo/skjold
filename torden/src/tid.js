// Skjold Torden · lokal tid uten avhengigheter (Intl med tidssonen til stedet).
'use strict';

const formater = new Map();
function fmt(tz) {
  let f = formater.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short' });
    formater.set(tz, f);
  }
  return f;
}
const UKEDAG = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 0 };

/** Lokale deler for et tidspunkt (ms): { år, mnd, dag, time, min, ukedag (0 = søndag), dato: 'YYYY-MM-DD' }. */
function lokal(ms, tz = 'Europe/Oslo') {
  const d = {};
  for (const p of fmt(tz).formatToParts(new Date(ms))) d[p.type] = p.value;
  const år = +d.year, mnd = +d.month, dag = +d.day;
  return { år, mnd, dag, time: +d.hour, min: +d.minute, ukedag: UKEDAG[d.weekday], dato: `${d.year}-${d.month}-${d.day}` };
}

/** Forskjellen mellom lokal tid og UTC (ms) ved et tidspunkt. */
function forskyvning(ms, tz) {
  const l = lokal(ms, tz);
  return Date.UTC(l.år, l.mnd - 1, l.dag, l.time, l.min) - Math.floor(ms / 60000) * 60000;
}

/** Tidspunktet (ms) for en lokal dato og time i tidssonen. */
function fraLokal(dato, time = 0, tz = 'Europe/Oslo') {
  const [å, m, d] = dato.split('-').map(Number);
  const gjett = Date.UTC(å, m - 1, d, time);
  let t = gjett - forskyvning(gjett, tz);
  t = gjett - forskyvning(t, tz);   // én gang til rundt sommertid
  return t;
}

/** Datoen dager etter (eller før) en dato. */
function plussDager(dato, n) {
  const [å, m, d] = dato.split('-').map(Number);
  return new Date(Date.UTC(å, m - 1, d + n)).toISOString().slice(0, 10);
}

/** «+01:00» for Sunrise 3.0. */
function offsetTekst(ms, tz) {
  const o = Math.round(forskyvning(ms, tz) / 60000), t = Math.abs(o);
  return (o < 0 ? '-' : '+') + String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0');
}

/** ISO-ukenummeret for en dato. */
function ukenummer(dato) {
  const [å, m, d] = dato.split('-').map(Number);
  const t = new Date(Date.UTC(å, m - 1, d));
  const dag = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - dag);
  const start = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return Math.ceil(((t - start) / 864e5 + 1) / 7);
}

module.exports = { lokal, fraLokal, plussDager, offsetTekst, ukenummer, forskyvning };
