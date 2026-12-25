// Søkeadressen til Skjold OS: GET /api/skjold/search?q=&limit= → {items: [{title, sub, why, url}]}.
// Innloggingen kontrolleres i src/app.js, med samme kontroll som GET /api/tasks. Oppgavene hentes også derfra, så et søk
// aldri kan gi mer enn det brukeren ellers får se. Søkeordet logges ikke.
import { today, addDays } from './lab/dates/oslo.js';

const STANDARD = 6, HOYST = 20, MAKS_SOK = 200;
const MND = ['jan.', 'feb.', 'mars', 'april', 'mai', 'juni', 'juli', 'aug.', 'sep.', 'okt.', 'nov.', 'des.'];
const enkel = (s) => String(s ?? '').normalize('NFC').toLowerCase();
const kort = (s, n) => { const t = [...String(s ?? '').replace(/\s+/g, ' ').trim()]; return t.length > n ? t.slice(0, n - 1).join('') + '…' : t.join(''); };

export function antall(limit) {
  const n = /^\d{1,6}$/.test(limit ?? '') ? Number(limit) : 0;
  return n > 0 ? Math.min(n, HOYST) : STANDARD;
}

function dato(due, nå) {
  if (due === nå) return 'i dag';
  if (due === addDays(nå, 1)) return 'i morgen';
  if (due === addDays(nå, -1)) return 'i går';
  const [år, mnd, dag] = due.split('-').map(Number);
  return `${dag}. ${MND[mnd - 1]}${due.slice(0, 4) === nå.slice(0, 4) ? '' : ' ' + år}`;
}

/** Alle ordene må finnes i tittelen («navn») eller i tittel og notat til sammen («tekst»). */
export function finnTreff(items, lists, q, limit) {
  const ord = enkel(q).slice(0, MAKS_SOK).split(/\s+/).filter(Boolean);
  if (!ord.length) return [];
  const nå = today(), navn = new Map(lists.map((l) => [l.id, l.name]));
  const treff = [];
  for (const t of items) {
    const tittel = enkel(t.title), alt = tittel + '\n' + enkel(t.note);
    const iTittel = ord.every((o) => tittel.includes(o));
    if (iTittel || ord.every((o) => alt.includes(o))) treff.push({ t, vekt: iTittel ? (tittel.startsWith(ord[0]) ? 0 : 1) : 2 });
  }
  const frist = (t) => t.due || '9999';
  treff.sort((a, b) => !!a.t.done - !!b.t.done || a.vekt - b.vekt || frist(a.t).localeCompare(frist(b.t)) || b.t.id - a.t.id);
  return treff.slice(0, antall(limit)).map(({ t, vekt }) => ({
    title: kort(t.title, 200),
    sub: [t.done ? 'Ferdig' : t.due ? dato(t.due, nå) + (t.time ? ' kl. ' + t.time : '') : '', kort(navn.get(t.list), 60)].filter(Boolean).join(' · ') || 'Ikke gjort',
    why: vekt < 2 ? 'navn' : 'tekst',
    url: '/huske/#/oppgave/' + t.id,
  }));
}
