// Søk fra Skjold OS: GET /api/skjold/search?q=&limit= svarer {"items":[{"title","sub","why","url"}]}.
// Søkeboksen i Skjold OS spør som den innloggede brukeren. Ruten bruker samme innlogging som resten av API-et
// (auth i index.js), og leser bare arbeidsområdet til den brukeren. Et treff er derfor alltid noe brukeren kan åpne.
// Søker i det som alt er lagret: titler og tekst i sidene, også transkripsjonen i et møtenotat. Ingen ny analyse.
// Søkeord og innhold logges aldri.
import { linkText } from './lenker.js';

export const STANDARD = 6, HØYST = 20;
const små = s => String(s ?? '').toLocaleLowerCase('nb');
const kort = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

// limit fra adressen: standard 6, høyst 20. Alt annet enn et positivt heltall gir standarden.
export function grense(verdi) {
  const n = Number(verdi);
  return Number.isInteger(n) && n > 0 ? Math.min(n, HØYST) : STANDARD;
}

// All tekst i en side utenom tittelen: tekst og innhold i blokkene, også blokker inni blokker.
function tekstI(blokker, ut = [], dybde = 0) {
  if (!Array.isArray(blokker) || dybde > 6) return ut;
  for (const b of blokker) {
    if (!b || typeof b !== 'object') continue;
    for (const felt of ['text', 'body', 'caption']) if (typeof b[felt] === 'string' && b[felt]) ut.push(b[felt]);
    for (const felt of ['children', 'items', 'blocks']) tekstI(b[felt], ut, dybde + 1);
  }
  return ut;
}
const dato = t => { const d = new Date(t); return Number.isFinite(d.getTime()) ? d.toISOString().slice(0, 10).split('-').reverse().join('.') : ''; };

// Treffene i ett arbeidsområde. Alle ordene i søket må finnes, i tittelen («navn») eller i teksten («tekst»).
// Treff på navn kommer først, deretter det som sist ble endret. Sider i papirkurven er ikke med.
export function søk(sider, q, limit = STANDARD) {
  const ord = små(q).split(/\s+/).filter(Boolean).slice(0, 12);
  if (!ord.length || !sider || typeof sider !== 'object') return [];
  const finnes = id => sider[id] && !sider[id].trashed;
  const treff = [];
  for (const [id, p] of Object.entries(sider)) {
    if (!p || typeof p !== 'object' || p.trashed || !/^[\w:-]+$/.test(id)) continue;
    const tittel = små(linkText(p.title, sider));
    let why = ord.every(o => tittel.includes(o)) ? 'navn' : '';
    if (!why) {
      const alt = tittel + '\n' + små(linkText(tekstI(p.blocks).join('\n'), sider));
      if (ord.every(o => alt.includes(o))) why = 'tekst';
    }
    if (!why) continue;
    // sub: mappen (siden over, eller databasen raden ligger i), ellers datoen siden sist ble endret.
    const over = [p.parent, p.rowOf].find(finnes);
    treff.push({ title: kort(linkText(p.title, sider), 120) || 'Uten tittel', sub: kort(over ? linkText(sider[over].title, sider) || 'Uten tittel' : dato(p.t ?? p.created), 80),
      why, url: '/#page=' + id, t: Number(p.t ?? p.created) || 0 });
  }
  treff.sort((a, b) => (a.why === 'navn' ? 0 : 1) - (b.why === 'navn' ? 0 : 1) || b.t - a.t);
  return treff.slice(0, grense(limit)).map(({ t, ...resten }) => resten);
}

// workspace(uid) gir arbeidsområdet til én bruker (features.js).
export function createSok({ send, workspace }) {
  return { routes: {
    'GET /api/skjold/search': async (req, res, uid) => {
      const p = new URL(req.url, 'http://x').searchParams, q = String(p.get('q') || '').trim().slice(0, 200);
      if (!q) return send(res, 200, { items: [] });
      send(res, 200, { items: søk((await workspace(uid)).pages, q, p.get('limit')) });
    }
  } };
}
