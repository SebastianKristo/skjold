// Frem og tilbake i toppfeltet på iPad (som pilene i Filer-appen).
// Ren logikk uten import, så den kan testes med `npm test`. Samme fil i Skjold Drive og Skjold Bilder.

export interface Historikk {
  /** Sidene du har vært på, eldste først. */
  liste: string[];
  /** Siden du står på nå (indeks i lista), -1 når lista er tom. */
  i: number;
}

export const TOM_HISTORIKK: Historikk = { liste: [], i: -1 };

/** Så mange sider huskes bakover. */
const MAKS = 50;

/**
 * Adressen til en side: stien og parameterne i fast rekkefølge (`/filer?path=%2FDokumenter`).
 * Parametere som alt står i stien (`/album/abc` med `id=abc`), tas ikke med.
 */
export function sideNokkel(sti: string, params: Record<string, unknown>): string {
  const ledd = new Set(sti.split('/').filter(Boolean).map((x) => { try { return decodeURIComponent(x); } catch { return x; } }));
  const deler: string[] = [];
  for (const k of Object.keys(params).sort()) {
    const v = params[k];
    if (v == null || v === '') continue;
    const verdi = Array.isArray(v) ? v.map(String).join(',') : String(v);
    if (ledd.has(verdi)) continue;
    deler.push(`${encodeURIComponent(k)}=${encodeURIComponent(verdi)}`);
  }
  return deler.length ? `${sti}?${deler.join('&')}` : sti;
}

/**
 * En side er vist. Er det siden før eller etter i lista, flytter vi bare markøren (du gikk tilbake eller frem).
 * Ellers er det en ny side: det som lå foran markøren, kuttes, og siden legges sist.
 */
export function besok(h: Historikk, side: string): Historikk {
  if (h.liste[h.i] === side) return h;
  if (h.i > 0 && h.liste[h.i - 1] === side) return { liste: h.liste, i: h.i - 1 };
  if (h.i >= 0 && h.liste[h.i + 1] === side) return { liste: h.liste, i: h.i + 1 };
  const liste = [...h.liste.slice(0, h.i + 1), side].slice(-MAKS);
  return { liste, i: liste.length - 1 };
}

export const kanTilbake = (h: Historikk): boolean => h.i > 0;
export const kanFrem = (h: Historikk): boolean => h.i >= 0 && h.i < h.liste.length - 1;

/** Siden før den du står på, eller null. */
export const forrige = (h: Historikk): string | null => (kanTilbake(h) ? h.liste[h.i - 1] ?? null : null);

/** Siden etter den du står på (når du har gått tilbake), eller null. */
export const neste = (h: Historikk): string | null => (kanFrem(h) ? h.liste[h.i + 1] ?? null : null);
