// Tekststil i en tekstblokk: **fet**, *kursiv* og ++understreket++.
// Teksten lagres som vanlig tekst med merkene (samme måte som [[lenker]] og $matte$). Mens du skriver i blokken,
// står merkene synlige. Ellers vises teksten med stilen (richHtml i math.js).
// ** og * gir også riktig Markdown ved eksport. ++ er vanlig for understreking i Markdown-utvidelser.

export const MERKER = { fet: '**', kursiv: '*', understrek: '++' };

// Merket må stå inntil teksten (ikke mellomrom innenfor), og ikke midt i et ord.
// Da blir «2*3*4», «x**2 + y**2» og «C++» vanlig tekst.
const MONSTER = [
  ['strong', /(?<![\w*])\*\*(?=\S)([^\n]*?\S)\*\*(?![\w*])/],
  ['u', /(?<![\w+])\+\+(?=\S)([^\n]*?\S)\+\+(?![\w+])/],
  ['em', /(?<![\w*])\*(?=[^\s*])([^\n*]*?[^\s*])\*(?![\w*])/],
];

// Har teksten noen stilmerker?
export const harStil = t => typeof t === 'string' && MONSTER.some(([, r]) => r.test(t));

// Teksten som HTML med <strong>, <em> og <u>. vanlig(tekst) lager HTML av bitene uten stil (escaper og lager lenker).
export function stilHtml(tekst, vanlig) {
  const t = String(tekst ?? '');
  let forst = null;
  for (const [tag, r] of MONSTER) {
    const m = r.exec(t);
    if (m && (!forst || m.index < forst.m.index)) forst = { tag, m };
  }
  if (!forst) return vanlig(t);
  const { tag, m } = forst;
  return vanlig(t.slice(0, m.index)) + `<${tag}>${stilHtml(m[1], vanlig)}</${tag}>` + stilHtml(t.slice(m.index + m[0].length), vanlig);
}

// Slår en stil av eller på for det markerte (start til slutt) i teksten. Gir ny tekst og ny markering.
// Uten markering gjelder det ordet markøren står i. Står den ikke i et ord, settes et tomt par merker inn,
// med markøren mellom dem.
const ORD = /[\p{L}\p{N}_'’-]/u;
export function veksleStil(tekst, start, slutt, stil) {
  const t = String(tekst ?? ''), mk = MERKER[stil];
  if (!mk) return { tekst: t, start, slutt };
  let a = Math.max(0, Math.min(start, t.length)), b = Math.max(a, Math.min(slutt, t.length));
  if (a === b) { while (a > 0 && ORD.test(t[a - 1])) a--; while (b < t.length && ORD.test(t[b])) b++; }
  // Ta ikke med mellomrom i kantene av markeringen (iOS markerer ofte ordet med mellomrommet etter)
  while (a < b && /\s/.test(t[a])) a++;
  while (b > a && /\s/.test(t[b - 1])) b--;
  const n = mk.length;
  // Står merkene rett utenfor markeringen? Da fjernes de. (For kursiv: ikke hvis det egentlig er fet.)
  const utenfor = t.slice(a - n, a) === mk && t.slice(b, b + n) === mk
    && !(stil === 'kursiv' && (t[a - n - 1] === '*' || t[b + n] === '*'));
  if (utenfor) return { tekst: t.slice(0, a - n) + t.slice(a, b) + t.slice(b + n), start: a - n, slutt: b - n };
  // Står merkene innerst i markeringen? Fjern dem også.
  const sel = t.slice(a, b);
  if (sel.length >= 2 * n && sel.startsWith(mk) && sel.endsWith(mk) && !(stil === 'kursiv' && sel.startsWith('**'))) {
    return { tekst: t.slice(0, a) + sel.slice(n, -n) + t.slice(b), start: a, slutt: b - 2 * n };
  }
  return { tekst: t.slice(0, a) + mk + sel + mk + t.slice(b), start: a + n, slutt: b + n };
}

// Hvilke stiler gjelder rundt markøren (for å vise knappene som valgt)
export function stilerVed(tekst, pos) {
  const t = String(tekst ?? ''), ut = new Set();
  for (const [tag, r] of MONSTER) {
    const g = new RegExp(r.source, 'g');
    for (let m; (m = g.exec(t));) {
      const n = tag === 'em' ? 1 : 2;
      if (pos >= m.index + n && pos <= m.index + m[0].length - n) ut.add({ strong: 'fet', em: 'kursiv', u: 'understrek' }[tag]);
    }
  }
  return ut;
}
