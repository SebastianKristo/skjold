// Den rene logikken bak «Hva du kan teste» i TestFlight: rydder commit-meldinger, henter øverste seksjon fra en
// CHANGELOG og setter sammen teksten (maks 4000 tegn, som Apple tillater). Ingen nett, ingen git: testes med
// `node --test scripts/testflight/*.test.mjs`.

export const MAKS_TEGN = 4000;
export const MAKS_PUNKTER = 15;
export const MAKS_ENDRINGSLOGG = 8;
const MAKS_LINJE = 200;

// Commit-typer som ikke sier testerne noe.
const STOY_TYPER = new Set(['ci', 'test', 'tests', 'build', 'chore', 'style', 'docs']);

// Linjer med dette tas aldri med: private adresser, e-post og nøkler. Commit-meldingene er offentlige allerede, men
// teksten skal ikke spre slikt videre.
const PRIVAT = [
  /\b10\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/,
  /\b192\.168\.\d{1,3}\.\d{1,3}\b/,
  /\b172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}\b/,
  /\b100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d{1,3}\.\d{1,3}\b/, // Tailscale
  /\b[\w.-]+\.ts\.net\b/i,
  /[\w.+-]+@[\w-]+\.[\w.-]+/, // e-post
  /\b(ghp|gho|ghs|github_pat|sk|xox[bp])[-_][A-Za-z0-9_-]{10,}/, // nøkler
  /-----BEGIN [A-Z ]*KEY-----/,
];

/** Kort en linje til maks n tegn, med «…» til slutt. */
export function kort(s, n = MAKS_LINJE) {
  return s.length <= n ? s : s.slice(0, n - 1).trimEnd() + '…';
}

/**
 * Rydder én commit-melding (første linje brukes). Gir null for støy: trailere, merge-commits, fixup/wip,
 * ci/test/chore og linjer med private adresser eller nøkler.
 */
export function renCommit(melding) {
  let s = String(melding ?? '').split('\n')[0].trim();
  if (!s) return null;
  if (/^(co-authored-by|claude-session|signed-off-by|reviewed-by|change-id)\s*:/i.test(s)) return null;
  if (/^merge (pull request|branch|remote-tracking branch|tag|commit)\b/i.test(s)) return null;
  if (/^merge\s+\S+\s+into\s+\S+/i.test(s)) return null;
  if (/^(fixup|squash|amend)!/i.test(s) || /^wip\b/i.test(s)) return null;
  if (/\[(skip ci|ci skip|no ci)\]/i.test(s)) return null;
  if (PRIVAT.some((r) => r.test(s))) return null;
  // Konvensjonelle prefikser: «feat(app): …» → «…». Støytyper droppes helt.
  const m = s.match(/^([a-z]+)(\([^)]*\))?!?:\s+(.*)$/i);
  if (m && /^(feat|fix|chore|docs|refactor|perf|test|tests|ci|build|style|revert)$/i.test(m[1])) {
    if (STOY_TYPER.has(m[1].toLowerCase())) return null;
    s = m[3];
  }
  // PR-nummer: «(#123)», «(#12, #13)» og «#123» til slutt.
  s = s.replace(/\s*\(\s*#\d+(\s*,\s*#\d+)*\s*\)/g, '').replace(/\s+#\d+$/, '');
  s = s.replace(/\s+/g, ' ').replace(/[.\s]+$/, '').trim();
  if (!s) return null;
  s = s[0].toUpperCase() + s.slice(1);
  return kort(s);
}

/** Lager punkter («• …») av meldinger: ryddet, uten duplikater, maks `maks` og «• og N til». */
export function punkter(meldinger, maks = MAKS_PUNKTER) {
  const sett = new Set();
  const ut = [];
  for (const m of meldinger) {
    const r = renCommit(m);
    if (!r || sett.has(r.toLowerCase())) continue;
    sett.add(r.toLowerCase());
    ut.push(r);
  }
  return medResten(ut, maks);
}

function medResten(linjer, maks) {
  const vist = linjer.slice(0, maks).map((l) => `• ${l}`);
  const resten = linjer.length - Math.min(maks, linjer.length);
  if (resten > 0) vist.push(`• og ${resten} til`);
  return vist;
}

/** Fjerner Markdown som ikke vises i TestFlight: fet/kursiv, lenker, kode. */
export function utenMarkdown(s) {
  return s
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/(^|[\s(])\*([^*\s][^*]*)\*/g, '$1$2')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Øverste seksjon («## …») i en CHANGELOG: versjon, tittel og toppnivåpunktene ryddet for Markdown.
 * Gir null hvis det ikke finnes noen seksjon med punkter.
 */
export function endringslogg(md) {
  const linjer = String(md ?? '').split(/\r?\n/);
  const start = linjer.findIndex((l) => /^##\s+/.test(l));
  if (start < 0) return null;
  const head = linjer[start].replace(/^##\s+/, '').trim();
  const versjon = head.match(/\[?v?(\d+\.\d+(?:\.\d+)?)\]?/)?.[1] ?? null;
  // «[5.10.8] – 11.12.2026 · Tittel» → «Tittel». Uten «·» brukes resten etter versjonen og datoen.
  const tittel = utenMarkdown(head.includes('·') ? head.slice(head.indexOf('·') + 1) : head.replace(/^\[?v?\d+(\.\d+)*\]?\s*([-–—]\s*[\d.\-/]+)?\s*/, '')) || null;
  const punkt = [];
  for (let i = start + 1; i < linjer.length && !/^##\s+/.test(linjer[i]); i++) {
    const m = linjer[i].match(/^[-*]\s+(.*)$/); // bare toppnivå, ikke innrykkede underpunkter
    if (!m) continue;
    const t = utenMarkdown(m[1]);
    if (t && !PRIVAT.some((r) => r.test(t))) punkt.push(kort(t));
  }
  if (!punkt.length) return null;
  return { versjon, tittel, punkter: punkt };
}

/**
 * Setter sammen teksten. `commits` er rå commit-meldinger (nyeste først), `logg` er resultatet av endringslogg(),
 * `forrige` sier om commitene er siden forrige bygg (true) eller bare de siste (false).
 * Teksten krympes til den er under maksTegn.
 */
export function lagTekst({ commits = [], logg = null, forrige = true, maksTegn = MAKS_TEGN } = {}) {
  let maksC = MAKS_PUNKTER;
  let maksL = MAKS_ENDRINGSLOGG;
  for (;;) {
    const deler = [];
    if (logg?.punkter?.length && maksL > 0) {
      const tittel = [logg.versjon, logg.tittel].filter(Boolean).join(' · ');
      deler.push([`Fra endringsloggen${tittel ? ` (${tittel})` : ''}:`, ...medResten(logg.punkter, maksL)].join('\n'));
    }
    const p = maksC > 0 ? punkter(commits, maksC) : [];
    if (p.length) deler.push([forrige ? 'Endringer siden forrige bygg:' : 'Siste endringer:', ...p].join('\n'));
    let tekst = deler.join('\n\n');
    if (!tekst) tekst = forrige ? 'Ingen endringer i appen siden forrige bygg.' : 'Nytt bygg.';
    if (tekst.length <= maksTegn) return tekst;
    if (maksC > 3) maksC--;
    else if (maksL > 2) maksL--;
    else if (maksC > 0) maksC--;
    else if (maksL > 0) maksL--;
    else return kort(tekst, maksTegn);
  }
}
