// Fargetema (aksentfargen) per bruker: preferansen `accentTheme` på serveren (docs/API.md «Fargetema»), så appene kan
// følge etter. Fargene ligger i styles/tokens.css (:root[data-accent=…]); her er navnene og prøvefargene til velgeren.
// Valget huskes også i nettleseren (`skjold.accent`) og settes av index.html før første bilde, så siden ikke blinker gull.

export interface AccentTheme {
  id: string;
  name: string;
  /** grunnfarge og lys variant – bare til fargeprøven i velgeren (CSS-en har sine egne) */
  base: string;
  light: string;
}

export const ACCENT_THEMES: AccentTheme[] = [
  { id: 'gull', name: 'Skjold-gull', base: '#d9a441', light: '#f0c46a' },
  { id: 'havbla', name: 'Havblå', base: '#3d9fe6', light: '#9cd2ff' },
  { id: 'nordlys', name: 'Nordlys', base: '#2fb47a', light: '#7ee8b5' },
  { id: 'solnedgang', name: 'Solnedgang', base: '#ee6f48', light: '#ffa486' },
  { id: 'fiolett', name: 'Fiolett', base: '#a084f7', light: '#cfbdff' },
  { id: 'rose', name: 'Rosé', base: '#e5709f', light: '#ffb6d0' },
  { id: 'grafitt', name: 'Grafitt', base: '#a9adb4', light: '#e6e8eb' },
];

export const DEFAULT_ACCENT = 'gull';
const KEY = 'skjold.accent';

export const accentById = (id: string | null | undefined) => ACCENT_THEMES.find((t) => t.id === id) ?? ACCENT_THEMES[0]!;

/** Sett temaet på siden (uten å lagre). Ukjente id-er gir Skjold-gull. */
export function showAccent(id: string | null | undefined) {
  const t = accentById(id);
  const root = document.documentElement;
  if (t.id === DEFAULT_ACCENT) root.removeAttribute('data-accent');
  else root.setAttribute('data-accent', t.id);
}

/** Sett temaet og husk det i nettleseren til neste oppstart. */
export function applyAccent(id: string | null | undefined) {
  const t = accentById(id);
  showAccent(t.id);
  try {
    if (t.id === DEFAULT_ACCENT) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, t.id);
  } catch {
    /* privat modus */
  }
}

export function currentAccent(): string {
  return document.documentElement.getAttribute('data-accent') ?? DEFAULT_ACCENT;
}
