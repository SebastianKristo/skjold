// «Tidligere Skjold Bilder»: ta i bruk mappen fra en gammel installasjon (server/src/gammel.ts). Ren logikk uten React.

export interface GammelBruker { id: string; navn: string; epost: string | null; bilder: number; album: number; personer: number; forslag: string | null }
export interface GammelResultat { nye: number; fantes: number; mangler: number; album: number; personer: number; mapper: number }
export interface GammelStatus {
  tilstand: 'tom' | 'leser' | 'klar' | 'importerer' | 'ferdig' | 'feil';
  mappe: string | null;
  kilde: 'database' | 'kopi' | 'filer' | null;
  merknader: string[];
  brukere: GammelBruker[];
  totalt: number;
  resultat: GammelResultat | null;
  feil: string | null;
  i_bruk: boolean;
}
export interface GammelInfo { rot: string; finnes: boolean; mapper: { sti: string; navn: string }[]; status: GammelStatus }

/** Valget per gammel bruker: en bruker her, null (hopp over), eller ikke valgt ennå. */
export type GammelValg = Record<string, string | null | undefined>;

/** Forslagene fra serveren (samme Skjold-konto eller e-post). Resten må velges for hånd. */
export function forsteValg(s: GammelStatus): GammelValg {
  return Object.fromEntries(s.brukere.map((b) => [b.id, b.forslag ?? undefined]));
}

/** Kan importen starte? Alle må være valgt, og minst én skal være med. */
export function kanImportere(s: GammelStatus, v: GammelValg): boolean {
  return s.tilstand === 'klar' && s.brukere.every((b) => v[b.id] !== undefined) && s.brukere.some((b) => Boolean(v[b.id]));
}

const antall = (n: number, en: string, flere: string) => `${n.toLocaleString('nb-NO')} ${n === 1 ? en : flere}`;

export function innhold(b: Pick<GammelBruker, 'bilder' | 'album' | 'personer'>): string {
  return [antall(b.bilder, 'bilde', 'bilder'), b.album ? `${b.album} album` : null, b.personer ? antall(b.personer, 'person', 'personer') : null].filter(Boolean).join(' · ');
}

/** Det som skjedde, i én eller to setninger. */
export function oppsummering(s: GammelStatus): string {
  const r = s.resultat;
  if (!r) return 'Bildene leses inn i bakgrunnen og dukker opp etter hvert.';
  const deler = [`${antall(r.nye, 'nytt bilde', 'nye bilder')}`, r.album ? `${r.album} album` : null, r.personer ? antall(r.personer, 'person', 'personer') : null, r.fantes ? `${r.fantes.toLocaleString('nb-NO')} fantes fra før` : null].filter(Boolean).join(', ');
  return `${deler}.${r.mangler ? ` ${antall(r.mangler, 'bilde', 'bilder')} ble ikke med fordi filen mangler i mappen.` : ''}`;
}

/** 0–1 under importen. */
export function andel(s: GammelStatus): number {
  const r = s.resultat;
  return r && s.totalt ? Math.min(1, (r.nye + r.fantes + r.mangler) / s.totalt) : 0;
}
