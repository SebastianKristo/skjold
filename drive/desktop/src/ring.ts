// Skjold-ringen rundt profilbildet: fem buer (72° hver med 7° åpning), første bue sentrert øverst.
// Samme mål som i resten av Skjold: tykkelse max(2, round(px/18)), luft max(1.5, round(px/28)).

export const RING_FARGER = ['#f0c46a', '#e0705a', '#b04a9a', '#7a8cff', '#5fb3a1'];

// conic-gradient fra -36°: bue i går fra 72·i + 3,5° til 72·i + 68,5°; åpningene (7°) er gjennomsiktige.
export const RING_GRADIENT =
  'conic-gradient(from -36deg, transparent 0deg 3.5deg, ' +
  RING_FARGER.map((c, i) => {
    const a = 72 * i;
    return `${c} ${a + 3.5}deg ${a + 68.5}deg, transparent ${a + 68.5}deg ${i === 4 ? 360 : a + 75.5}deg`;
  }).join(', ') +
  ')';

export const ringTykkelse = (px: number) => Math.max(2, Math.round(px / 18));
export const ringLuft = (px: number) => Math.max(1.5, Math.round(px / 28));

function forbokstaver(navn: string): string {
  const d = navn.trim().split(/\s+/).filter(Boolean);
  return ((d[0]?.[0] ?? '') + (d.length > 1 ? d[d.length - 1][0] : '')).toUpperCase() || '?';
}

/** Profilbilde med eller uten ring. `bakgrunn` er fargen i luften mellom ring og bilde. */
export function profilbilde(opts: { px: number; navn: string; bilde?: string | null; ring: boolean; bakgrunn: string }): HTMLElement {
  const { px, navn, bilde, ring, bakgrunn } = opts;
  const ansikt = document.createElement('div');
  ansikt.className = 'ansikt';
  if (bilde) {
    const img = document.createElement('img');
    img.src = bilde;
    img.alt = '';
    ansikt.append(img);
  } else {
    ansikt.textContent = forbokstaver(navn);
  }
  const ytre = document.createElement('div');
  ytre.className = 'profilbilde';
  ytre.style.width = ytre.style.height = `${px}px`;
  if (!ring) {
    ansikt.style.fontSize = `${Math.round(px * 0.4)}px`;
    ytre.append(ansikt);
    return ytre;
  }
  const w = ringTykkelse(px);
  const luft = ringLuft(px);
  const pad = w + luft;
  ytre.dataset.skjoldRing = '';
  ytre.style.padding = `${pad}px`;
  ytre.style.background = RING_GRADIENT;
  ansikt.style.boxShadow = `0 0 0 ${luft}px ${bakgrunn}`;
  ansikt.style.fontSize = `${Math.round((px - 2 * pad) * 0.4)}px`;
  ytre.append(ansikt);
  return ytre;
}
