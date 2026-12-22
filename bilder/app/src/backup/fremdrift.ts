// Fremdriften i backupen (ren logikk, uten React Native, så den kan testes).
//
// Bare sjekksummer som serveren har bekreftet kan markeres som ferdige.

// Serveren avviser denne filen. Resten av køen kan likevel lastes opp.
export class UstottetFiltype extends Error {
  constructor(navn: string) {
    const type = navn.match(/\.([a-z0-9]{1,10})$/i)?.[1]?.toUpperCase();
    super(type ? `Serveren støtter ikke ${type}-filer. Originalen er ikke sikkerhetskopiert.` : 'Serveren støtter ikke filtypen. Originalen er ikke sikkerhetskopiert.');
  }
}

export interface LokaltBilde { id: string; filename: string; creationTime: number; modificationTime: number }

/** Bildene som aldri er sett før (ikke bare endret). */
export function aldriSett<A extends { id: string }>(todo: A[], done: Record<string, number>): A[] {
  return todo.filter((a) => done[a.id] === undefined);
}

/** Det vi sender til serveren for ett bilde. */
export function serverSporsmal(a: LokaltBilde): { id: string; name: string; taken: number } {
  return { id: a.id, name: a.filename, taken: Math.round(a.creationTime) };
}

/** Del en liste i biter. */
export function deler<T>(list: T[], n: number): T[][] {
  const ut: T[][] = [];
  for (let i = 0; i < list.length; i += Math.max(1, n)) ut.push(list.slice(i, i + Math.max(1, n)));
  return ut;
}

export function merkFunnet<A extends LokaltBilde>(
  a: A, sum: string, video: string | undefined, bekreftet: Set<string>,
  done: Record<string, number>, liveDone: Record<string, number>, erLive: (a: A) => boolean,
): boolean {
  if (!sum || !bekreftet.has(sum)) return false;
  if (erLive(a)) {
    if (!video || !bekreftet.has(video)) return false;
    liveDone[a.id] = a.modificationTime;
  }
  done[a.id] = a.modificationTime;
  return true;
}

/** Tøm et lager uten å bytte det ut (andre deler av appen holder på samme objekt). */
export function tom(o: Record<string, unknown>) {
  for (const k of Object.keys(o)) delete o[k];
}

export interface RestRad { id: string; navn: string; tatt: number; grunn: string }

/** Lista over det som ikke er tatt vare på ennå, med hvorfor. */
export function restRader(
  todo: LokaltBilde[],
  info: { feil: Record<string, string>; utsatt: Set<string>; naa: string | null; hindring: string | null; icloud?: Set<string> },
): RestRad[] {
  return todo.map((a) => ({
    id: a.id,
    navn: a.filename,
    tatt: a.creationTime,
    grunn: info.icloud?.has(a.id)
      ? 'Originalen hentes fra iCloud'
      : a.id === info.naa
        ? 'Behandles nå'
        : info.feil[a.id]
          ? `Feilet: ${info.feil[a.id]}`
          : info.utsatt.has(a.id)
            ? 'Stor video. Venter på lokalt nett'
            : info.hindring ?? 'I kø',
  }));
}

export interface AlbumValg { allPhotos: boolean; albumIds: string[]; excludedAlbumIds: string[] }

const navnListe = (navn: string[]) => (navn.length <= 3 ? navn.join(', ') : `${navn.slice(0, 3).join(', ')} og ${navn.length - 3} til`);

/** Kort tekst om hvilke album som er med («Alle bilder og videoer, uten Skjermbilder»). */
export function albumTekst(v: AlbumValg, album: { id: string; title: string }[]): string {
  const tittel = (id: string) => album.find((a) => a.id === id)?.title;
  const uten = v.excludedAlbumIds.map(tittel).filter((x): x is string => Boolean(x));
  const med = v.allPhotos ? ['Alle bilder og videoer'] : v.albumIds.map(tittel).filter((x): x is string => Boolean(x));
  if (!med.length) return v.allPhotos || v.albumIds.length ? 'Valgte album' : 'Ingen album valgt';
  return uten.length ? `${navnListe(med)}, uten ${navnListe(uten)}` : navnListe(med);
}

export type AlbumTilstand = 'med' | 'uten' | 'ingen';

export function albumTilstand(v: AlbumValg, id: string): AlbumTilstand {
  if (v.excludedAlbumIds.includes(id)) return 'uten';
  if (!v.allPhotos && v.albumIds.includes(id)) return 'med';
  return 'ingen';
}

/**
 * Trykk på et album: ingen → med → uten → ingen. Med «Alle bilder og videoer» kan et album bare holdes utenfor.
 */
export function trykkAlbum(v: AlbumValg, id: string): Pick<AlbumValg, 'albumIds' | 'excludedAlbumIds'> {
  const st = albumTilstand(v, id);
  const albumIds = v.albumIds.filter((x) => x !== id);
  const excludedAlbumIds = v.excludedAlbumIds.filter((x) => x !== id);
  if (st === 'ingen' && !v.allPhotos) return { albumIds: [...albumIds, id], excludedAlbumIds };
  if (st === 'ingen' && v.allPhotos) return { albumIds, excludedAlbumIds: [...excludedAlbumIds, id] };
  if (st === 'med') return { albumIds, excludedAlbumIds: [...excludedAlbumIds, id] };
  return { albumIds, excludedAlbumIds };
}

/** Fjern bildene som ligger i album som skal holdes utenfor. */
export function utenUtelatt<A extends { id: string }>(assets: A[], utelatt: Set<string>): A[] {
  return utelatt.size ? assets.filter((a) => !utelatt.has(a.id)) : assets;
}

/** En eldre server kan ta imot manglende filer, men kvitterer ikke for kontroll av innholdet. */
export function lesKontroll(svar: unknown) {
  const r = svar as { verified?: unknown; blocked?: unknown; existing?: unknown; missing?: unknown } | null;
  const summer = (liste: unknown): liste is string[] =>
    Array.isArray(liste) && liste.every((v) => typeof v === 'string' && /^[a-f0-9]{40}$/.test(v));
  if (summer(r?.verified) && summer(r?.blocked)) {
    return { verified: new Set(r.verified), blocked: new Set(r.blocked), mangler: null };
  }
  if (Array.isArray(r?.existing) && summer(r?.missing)) {
    return { verified: new Set<string>(), blocked: new Set<string>(), mangler: new Set(r.missing) };
  }
  throw new Error('Serveren ga ikke et gyldig svar på kontrollen av sikkerhetskopiene.');
}

// Én liten kvittering per bekreftet original. Ny linje først gjør at selv et avbrutt
// siste skriv ikke ødelegger neste oppføring. Samme kvittering kan leses flere ganger.
export function kvittering(a: LokaltBilde, live: boolean, total: number, backedUp: number) {
  return '\n' + JSON.stringify([a.id, a.modificationTime, live, total, backedUp]);
}

export function lesKvitteringer(tekst: string, done: Record<string, number>, liveDone: Record<string, number>) {
  let fremdrift: { total: number; backedUp: number } | undefined;
  for (const linje of tekst.split('\n')) {
    if (!linje) continue;
    try {
      const rad: unknown = JSON.parse(linje);
      if (!Array.isArray(rad) || rad.length !== 5) continue;
      const [id, tid, live, total, backedUp] = rad;
      if (!Number.isSafeInteger(total) || !Number.isSafeInteger(backedUp) || backedUp < 1 || backedUp > total) continue;
      if (typeof id !== 'string' || !id || !Number.isFinite(tid) || typeof live !== 'boolean') continue;
      fremdrift = { total, backedUp };
      done[id] = tid;
      if (live) liveDone[id] = tid;
      else delete liveDone[id];
    } catch { /* En avbrutt linje må sjekkes på nytt. */ }
  }
  return fremdrift;
}
