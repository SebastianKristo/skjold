// Pene navn på KI-modellene i modellvelgeren. Modellene kommer fra serveren som «leverandør:modell».
// Tom streng = serverens standardmodell. «gemini:» (uten navn) = nyeste Gemini Flash.

export const LEVERANDOR = { ollama: 'Ollama', openai: 'Lokal', gemini: 'Gemini', claude: 'Claude' };
const stor = w => w ? w[0].toUpperCase() + w.slice(1) : w;

// claude-opus-5-5 → Claude Opus 5.5, claude-sonnet-4-20250514 → Claude Sonnet 4, claude-3-5-haiku-20241022 → Claude Haiku 3.5
export function claudeNavn(id = '') {
  const deler = String(id).replace(/^claude-/, '').replace(/-\d{8}$/, '').split('-');
  const familie = deler.filter(d => !/^\d+$/.test(d)), tall = deler.filter(d => /^\d+$/.test(d));
  if (!String(id).startsWith('claude-') || familie.length !== 1 || !tall.length) return id;
  return `Claude ${stor(familie[0])} ${tall.join('.')}`;
}

// gemini-2.5-flash-lite → Gemini 2.5 Flash-Lite, gemini-3-flash-preview → Gemini 3 Flash (forhåndsvisning)
const GEMINI_TILLEGG = { preview: 'forhåndsvisning', exp: 'eksperimentell', latest: 'nyeste' };
export function geminiNavn(id = '') {
  const s = String(id);
  if (!s.startsWith('gemini-')) return s;
  const deler = s.slice(7).split('-'), ord = [], tillegg = [];
  for (const d of deler) {
    if (GEMINI_TILLEGG[d]) tillegg.push(GEMINI_TILLEGG[d]);
    else if (/^\d{2,4}$/.test(d) && ord.length > 1) continue;   // datoer som 09-2025
    else if (d === 'lite' && ord.length) ord[ord.length - 1] += '-Lite';
    else ord.push(/^\d/.test(d) ? d : stor(d));
  }
  return ['Gemini', ...ord].join(' ') + (tillegg.length ? ` (${tillegg.join(', ')})` : '');
}

// Navnet i velgeren. suggested er forslaget fra serveren (/api/models): { gemini: 'gemini-2.5-flash', claude: … }.
export function kiNavn(m, suggested = {}) {
  if (!m) return 'Standardmodell';
  const [p, ...rest] = String(m).split(':'), navn = rest.join(':');
  if (p === 'gemini' && (!navn || navn === suggested.gemini)) return 'Gemini Flash (gratis)';
  if (p === 'gemini') return geminiNavn(navn);
  if (p === 'claude') return claudeNavn(navn);
  return `${navn} · ${LEVERANDOR[p] || p}`;
}

// Grupper til velgeren: Gemini (foreslått Flash først), Claude, lokal KI. Standardvalget står alene øverst.
export function kiGrupper(modeller = [], suggested = {}) {
  const av = p => modeller.filter(m => m.startsWith(p + ':'));
  const gemini = av('gemini'), forslag = 'gemini:' + (suggested.gemini || '');
  const grupper = [
    ['Gemini', gemini.includes(forslag) ? [forslag, ...gemini.filter(m => m !== forslag)] : gemini],
    ['Claude', av('claude')],
    ['Lokal KI', [...av('ollama'), ...av('openai')]],
  ];
  const kjent = new Set(grupper.flatMap(g => g[1]));
  const andre = modeller.filter(m => m && !kjent.has(m));
  return [...grupper, ['Andre', andre]].filter(g => g[1].length);
}

// Er KI satt opp? Nei når serveren ikke har noen modeller (bare standardvalget) eller listen ikke kunne hentes.
export const kiMangler = (modeller, feil) => !!feil || !(modeller || []).some(Boolean);
