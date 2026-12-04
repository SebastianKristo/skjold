// Skjold Glimt · enkel tekstuttrekk fra PDF, uten avhengigheter.
// Leser innholdsstrømmene (ukomprimert eller FlateDecode) og plukker ut teksten fra Tj, TJ, ' og ".
// Virker for de fleste PDF-er laget av tekstbehandlere og LaTeX. Skannede PDF-er (bare bilder) og skrifter med egne
// tegnkart gir ingen lesbar tekst; da sier vi fra i stedet for å sende rot til modellen.
'use strict';
const zlib = require('zlib');

const MAKS_STRØMMER = 4000;

function strømmer(buf) {
  const ut = [];
  const s = buf.toString('latin1');
  let i = 0;
  while (ut.length < MAKS_STRØMMER) {
    const a = s.indexOf('stream', i);
    if (a < 0) break;
    if (s.slice(a - 3, a) === 'end') { i = a + 6; continue }
    let start = a + 6;
    if (s[start] === '\r') start++;
    if (s[start] === '\n') start++;
    const slutt = s.indexOf('endstream', start);
    if (slutt < 0) break;
    // Ordboken foran strømmen sier om den er komprimert.
    const ord = s.slice(Math.max(0, s.lastIndexOf('obj', a) - 20), a);
    const data = buf.subarray(start, slutt);
    let tekst = null;
    if (/\/FlateDecode/.test(ord)) {
      try { tekst = zlib.inflateSync(data).toString('latin1') } catch (e) {
        try { tekst = zlib.inflateSync(data, { finishFlush: zlib.constants.Z_SYNC_FLUSH }).toString('latin1') } catch (e2) { tekst = null }
      }
    } else if (!/\/Filter/.test(ord)) tekst = data.toString('latin1');
    // Bilder, skrifter og andre filtre hoppes over.
    if (tekst && !/\/Subtype\s*\/(Image|Type1C|CIDFontType0C|OpenType)/.test(ord)) ut.push(tekst);
    i = slutt + 9;
  }
  return ut;
}

// PDF-strenger: (tekst med \-escapes) eller <hex>.
function lesStreng(s, i) {
  if (s[i] === '(') {
    let dybde = 1, ut = '';
    i++;
    while (i < s.length && dybde > 0) {
      const c = s[i];
      if (c === '\\') {
        const n = s[i + 1];
        const esc = { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f', '(': '(', ')': ')', '\\': '\\' };
        if (n in esc) { ut += esc[n]; i += 2; continue }
        if (/[0-7]/.test(n)) { const m = /^[0-7]{1,3}/.exec(s.slice(i + 1, i + 4))[0]; ut += String.fromCharCode(parseInt(m, 8)); i += 1 + m.length; continue }
        if (n === '\r' || n === '\n') { i += 2; if (n === '\r' && s[i] === '\n') i++; continue }
        i++; continue;
      }
      if (c === '(') dybde++;
      if (c === ')') { dybde--; if (!dybde) { i++; break } }
      ut += c; i++;
    }
    return { tekst: ut, i };
  }
  const slutt = s.indexOf('>', i);
  const hex = s.slice(i + 1, slutt < 0 ? s.length : slutt).replace(/\s+/g, '');
  let ut = '';
  // To byte per tegn (UTF-16BE) når strengen starter med FEFF eller ser ut som det; ellers én.
  if (/^feff/i.test(hex) || (hex.length % 4 === 0 && /^(00[0-9a-f]{2})+$/i.test(hex))) {
    for (let k = /^feff/i.test(hex) ? 4 : 0; k + 4 <= hex.length; k += 4) ut += String.fromCharCode(parseInt(hex.slice(k, k + 4), 16));
  } else for (let k = 0; k + 2 <= hex.length; k += 2) ut += String.fromCharCode(parseInt(hex.slice(k, k + 2), 16));
  return { tekst: ut, i: slutt < 0 ? s.length : slutt + 1 };
}

function tekstFraStrøm(s) {
  if (!/\bBT\b/.test(s)) return '';
  let ut = '', i = 0, iTekst = false;
  const deler = [];
  while (i < s.length) {
    const c = s[i];
    if (c === '%') { const n = s.indexOf('\n', i); i = n < 0 ? s.length : n; continue }
    if (c === '(' || (c === '<' && s[i + 1] !== '<')) {
      const r = lesStreng(s, i); deler.push({ t: 's', v: r.tekst }); i = r.i; continue;
    }
    if (c === '[') { deler.push({ t: '[' }); i++; continue }
    if (c === ']') { deler.push({ t: ']' }); i++; continue }
    if (/[-+.\d]/.test(c)) { const m = /^[-+]?\d*\.?\d+/.exec(s.slice(i, i + 20)); if (m) { deler.push({ t: 'n', v: +m[0] }); i += m[0].length; continue } }
    if (/[A-Za-z'"*]/.test(c)) {
      const m = /^[A-Za-z'"*]+/.exec(s.slice(i, i + 10))[0];
      i += m.length;
      if (m === 'BT') { iTekst = true; deler.length = 0; continue }
      if (m === 'ET') { iTekst = false; ut += '\n'; deler.length = 0; continue }
      if (!iTekst) { deler.length = 0; continue }
      if (m === 'Tj' || m === "'" || m === '"') {
        if (m !== 'Tj') ut += '\n';
        const x = deler.filter(d => d.t === 's').pop(); if (x) ut += x.v;
      } else if (m === 'TJ') {
        const start = deler.map(d => d.t).lastIndexOf('[');
        for (const d of deler.slice(start + 1)) {
          if (d.t === 's') ut += d.v;
          else if (d.t === 'n' && d.v < -200) ut += ' ';   // stort mellomrom mellom ord
        }
      } else if (m === 'Td' || m === 'TD') {
        const ty = deler.filter(d => d.t === 'n').pop();
        if (ty && Math.abs(ty.v) > 0.1) ut += '\n'; else ut += ' ';
      } else if (m === 'T*' || m === 'Tm') ut += '\n';
      deler.length = 0;
      continue;
    }
    i++;
  }
  return ut;
}

/** Teksten i PDF-en, eller '' hvis den ikke kunne leses. */
function pdfTekst(buf) {
  if (!Buffer.isBuffer(buf) || buf.subarray(0, 5).toString('latin1') !== '%PDF-') return '';
  let ut = '';
  for (const s of strømmer(buf)) ut += tekstFraStrøm(s);
  ut = ut.replace(/\r/g, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  // Mest kontrolltegn og rare tegn: skriften har egne tegnkart. Da er teksten ubrukelig.
  const rart = (ut.match(/[\x00-\x08\x0e-\x1f\x7f-\x9f�]/g) || []).length;
  if (!ut || rart > ut.length * 0.1) return '';
  return ut;
}

module.exports = { pdfTekst };
