import { randomBytes } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync } from 'node:fs';
import { readdir, rename, rm, stat, utimes } from 'node:fs/promises';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import type { Transform } from 'node:stream';
import type { AppConfig } from '../config.js';
import type { Db } from '../db.js';
import { HttpError } from '../http.js';
import { ROOT_ID, within, type FileRow, type Store } from '../store.js';
import { avledGjenoppretting, avledPassord, dekrypterStrom, krypterStrom, nyGjenopprettingsnokkel, pakk, pakkOpp, type KdfParam } from './krypto.js';

/**
 * Låste mapper: en mappe med eget passord, der filene er kryptert på disken (se krypto.ts for nøklene og formatet).
 *
 * - Passordet og mappenøkkelen lagres aldri. Bare den pakkede mappenøkkelen ligger i databasen (`laaste_mapper`).
 * - Når mappa låses opp, holdes mappenøkkelen i minnet for økten som låste opp, i `LAAST_MINUTTER` (15) minutter
 *   uten aktivitet. «Lås nå» glemmer den med en gang (på alle enheter), og den nulles ut i minnet.
 * - Hva som hører til en låst mappe, regnes ut fra stien. `files.laas_id` sier hvilken låst mappe en rad hørte til
 *   da den ble kryptert (brukes for papirkurven), og `files.laas_nokkel` er filnøkkelen pakket med mappenøkkelen.
 *
 * Tilgangsreglene står i `sjekk` (brukes av access.ts) og `synlig` (lister, søk, Hjem).
 */
export interface LaastRad {
  id: string;
  owner_id: string;
  kdf: string;
  salt: string;
  pakket_passord: string;
  gjen_salt: string;
  pakket_gjen: string;
  feil: number;
  sperret_til: number;
  created_at: number;
  updated_at: number;
}

export interface LaastMappe {
  id: string;
  path: string;
  name: string;
}

/** Fil- og mapperader i treet: med de to kolonnene for låste mapper. */
export type KryptRad = FileRow & { laas_id?: string | null; laas_nokkel?: string | null };

/** Så mange feil passord på rad før det må ventes (økende: 30 s, 1 min, 2 min … høyst 1 time). */
export const FRIE_FORSOK = 5;
export const ventetid = (feil: number) => (feil < FRIE_FORSOK ? 0 : Math.min(3600_000, 30_000 * 2 ** (feil - FRIE_FORSOK)));

interface Apen {
  mk: Buffer;
  /** økt (pub_id) → utløper (ms). */
  okter: Map<string, number>;
}

const aadMappe = (id: string) => `skjold-drive laast mappe:${id}`;
const aadFil = (laasId: string) => `skjold-drive laast fil:${laasId}`;

export const sperretMelding = (ms: number) => {
  const s = Math.ceil(ms / 1000);
  return s >= 90 ? `For mange feil passord. Vent ${Math.ceil(s / 60)} minutter og prøv igjen.` : `For mange feil passord. Vent ${s} sekunder og prøv igjen.`;
};

export class Laas {
  private apne = new Map<string, Apen>();
  private timer: NodeJS.Timeout;

  constructor(private db: Db, private config: AppConfig, private store: Store) {
    this.timer = setInterval(() => this.rydd(), 30_000);
    this.timer.unref?.();
  }

  stopp() {
    clearInterval(this.timer);
    for (const id of [...this.apne.keys()]) this.glem(id);
  }

  get varighetMs() {
    return this.config.laastMinutter * 60_000;
  }

  // ---------- oppslag ----------
  rad(id: string): LaastRad | undefined {
    return this.db.get<LaastRad>('SELECT * FROM laaste_mapper WHERE id = ?', id);
  }

  erLaastMappe(id: string): boolean {
    return id !== ROOT_ID && Boolean(this.db.get('SELECT 1 AS x FROM laaste_mapper WHERE id = ?', id));
  }

  /** Eierens låste mapper som ikke ligger i papirkurven. */
  mapper(ownerId: string): LaastMappe[] {
    return this.db.all<LaastMappe>(
      'SELECT f.id, f.path, f.name FROM laaste_mapper l JOIN files f ON f.id = l.id WHERE l.owner_id = ? AND f.trashed_at IS NULL',
      ownerId,
    );
  }

  /** Den låste mappa stien ligger i (eller er), om noen. */
  mappeFor(ownerId: string, path: string, liste = this.mapper(ownerId)): LaastMappe | undefined {
    if (path === '/') return undefined;
    return liste.find((m) => within(path, m.path));
  }

  /** Den låste mappa en rad hører til: stien for rader i treet, `laas_id` for rader i papirkurven. */
  mappeForRad(r: KryptRad, liste?: LaastMappe[]): LaastMappe | undefined {
    if (r.id === ROOT_ID) return undefined;
    if (!r.trashed_at) return this.mappeFor(r.owner_id, r.path, liste);
    if (this.erLaastMappe(r.id)) return { id: r.id, path: r.path, name: r.name };
    if (!r.laas_id) return undefined;
    const m = this.db.get<{ id: string; path: string; name: string }>('SELECT id, path, name FROM files WHERE id = ?', r.laas_id);
    return m ?? { id: r.laas_id, path: r.path, name: '' };
  }

  /** Inneholder mappa (eller er den) en låst mappe? */
  inneholderLaast(r: FileRow): boolean {
    if (r.type !== 'folder') return false;
    if (r.id === ROOT_ID) return this.mapper(r.owner_id).length > 0;
    return this.mapper(r.owner_id).some((m) => within(m.path, r.path));
  }

  // ---------- opplåste nøkler i minnet ----------
  /** Er mappa låst opp for denne økten? Hver sjekk teller som aktivitet (forlenger tiden). */
  erApen(laasId: string, okt: string | null | undefined, forleng = true): boolean {
    if (!okt) return false;
    const a = this.apne.get(laasId);
    const t = a?.okter.get(okt);
    if (!a || !t) return false;
    if (t < Date.now()) {
      a.okter.delete(okt);
      if (!a.okter.size) this.glem(laasId);
      return false;
    }
    if (forleng) a.okter.set(okt, Date.now() + this.varighetMs);
    return true;
  }

  /** Når mappa låses igjen for økten (ms), eller null. */
  utloper(laasId: string, okt: string | null | undefined): number | null {
    if (!okt) return null;
    const t = this.apne.get(laasId)?.okter.get(okt);
    return t && t > Date.now() ? t : null;
  }

  /** Mappenøkkelen, når mappa er låst opp i minst én økt. Ellers 423. */
  mappenokkel(laasId: string): Buffer {
    this.rydd();
    const a = this.apne.get(laasId);
    if (!a) throw new HttpError(423, 'Mappa er låst. Lås den opp først.', { laast: { id: laasId } });
    // En kopi: utløper økten midt i en operasjon, nulles bare originalen.
    return Buffer.from(a.mk);
  }

  private apne_(laasId: string, mk: Buffer, okt: string | null | undefined) {
    let a = this.apne.get(laasId);
    if (!a) {
      a = { mk, okter: new Map() };
      this.apne.set(laasId, a);
    } else if (a.mk !== mk) mk.fill(0);
    if (okt) a.okter.set(okt, Date.now() + this.varighetMs);
    return a;
  }

  /** Glem nøkkelen (på alle enheter). Nøkkelen nulles ut i minnet. */
  glem(laasId: string) {
    const a = this.apne.get(laasId);
    if (a) {
      a.mk.fill(0);
      this.apne.delete(laasId);
    }
  }

  /** Lås for én økt (andre økter beholder sin). */
  glemOkt(laasId: string, okt: string) {
    const a = this.apne.get(laasId);
    if (!a) return;
    a.okter.delete(okt);
    if (!a.okter.size) this.glem(laasId);
  }

  private rydd() {
    const nå = Date.now();
    for (const [id, a] of this.apne) {
      for (const [o, t] of a.okter) if (t < nå) a.okter.delete(o);
      // En nøkkel uten økter er bare åpen mens en operasjon pågår (f.eks. lås en mappe som ikke er åpnet i en økt).
      if (!a.okter.size) this.glem(id);
    }
  }

  // ---------- filnøkler ----------
  /** Filnøkkelen til en kryptert rad (423 hvis mappa er låst). */
  filnokkel(r: KryptRad): Buffer {
    if (!r.laas_id || !r.laas_nokkel) throw new HttpError(500, 'Filen er ikke kryptert');
    const fk = pakkOpp(this.mappenokkel(r.laas_id), r.laas_nokkel, aadFil(r.laas_id));
    if (!fk) throw new HttpError(500, 'Filnøkkelen kunne ikke leses');
    return fk;
  }

  nyFilnokkel(laasId: string): { fk: Buffer; pakket: string } {
    const fk = randomBytes(32);
    return { fk, pakket: pakk(this.mappenokkel(laasId), fk, aadFil(laasId)) };
  }

  /**
   * Sørg for at krypteringen stemmer med hvor radene ligger nå (etter flytt, kopi og gjenoppretting): krypter det som
   * har kommet inn i en låst mappe, dekrypter det som har kommet ut, og bytt nøkkel mellom to låste mapper. Gjelder
   * også eldre versjoner. Kalles med eierens lås i Store.
   */
  async tilpass(ownerId: string, rader: KryptRad[], uten?: string) {
    // `uten`: regn som om denne låste mappa ikke finnes (når låsen fjernes, eller ved feil under låsing).
    const liste = this.mapper(ownerId).filter((m) => m.id !== uten);
    // Sjekk nøklene før noe endres, så en låst mappe ikke gir halvferdig arbeid.
    for (const r0 of rader) {
      const r = this.store.byId(r0.id) as KryptRad | undefined;
      if (!r || r.trashed_at) continue;
      const vil = this.mappeFor(ownerId, r.path, liste)?.id ?? null;
      const har = r.laas_nokkel ? r.laas_id ?? null : null;
      if (r.type === 'file' && vil !== har) {
        if (har) this.mappenokkel(har);
        if (vil) this.mappenokkel(vil);
      }
    }
    for (const r0 of rader) {
      const r = this.store.byId(r0.id) as KryptRad | undefined;
      if (!r || r.trashed_at) continue;
      const m = this.mappeFor(ownerId, r.path, liste);
      const vil = m && m.id !== r.id ? m.id : null;
      if (r.type === 'folder') {
        if ((r.laas_id ?? null) !== vil) this.db.run('UPDATE files SET laas_id = ? WHERE id = ?', vil, r.id);
        continue;
      }
      const har = r.laas_nokkel ? r.laas_id ?? null : null;
      if (vil === har) {
        if ((r.laas_id ?? null) !== vil) this.db.run('UPDATE files SET laas_id = ? WHERE id = ?', vil, r.id);
        continue;
      }
      const gammel = har ? this.filnokkel(r) : null;
      const ny = vil ? this.nyFilnokkel(vil) : null;
      await this.omkod(this.store.abs(ownerId, r.path), gammel, ny?.fk ?? null);
      for (const v of await readdir(join(this.store.skjoldDir, 'versjoner', r.id)).catch(() => [] as string[])) {
        await this.omkod(this.store.versionFile(r.id, v), gammel, ny?.fk ?? null);
      }
      this.db.run('UPDATE files SET laas_id = ?, laas_nokkel = ? WHERE id = ?', vil, ny?.pakket ?? null, r.id);
      // Krypterte filer har ingen miniatyrer (de ville ligget ukryptert i hurtigbufferen).
      if (vil) this.store.events.emit('fil-slettet', r.id);
      else this.store.events.emit('fil-endret', r.id);
      gammel?.fill(0);
      ny?.fk.fill(0);
    }
  }

  /** Skriv fila på nytt: dekrypter med `fra` og/eller krypter med `til`. Endringstiden beholdes. */
  async omkod(abs: string, fra: Buffer | null, til: Buffer | null) {
    if (!existsSync(abs) || (!fra && !til)) return;
    const st = await stat(abs);
    const tmp = this.store.tmpFile();
    const ledd: Transform[] = [];
    if (fra) ledd.push(dekrypterStrom(fra));
    if (til) ledd.push(krypterStrom(til));
    try {
      await (pipeline as (...a: unknown[]) => Promise<void>)(createReadStream(abs), ...ledd, createWriteStream(tmp));
      await rename(tmp, abs);
      await utimes(abs, st.atime, st.mtime).catch(() => undefined);
    } catch (e) {
      await rm(tmp, { force: true });
      throw e;
    }
  }

  // ---------- passord og mappenøkkel ----------
  kdf(): KdfParam {
    return { N: this.config.laastKdfN, r: 8, p: 1 };
  }

  /** Lag pakkene for en ny mappenøkkel. Gir også gjenopprettingsnøkkelen (vises én gang). */
  async nyePakker(id: string, passord: string, mk: Buffer) {
    const salt = randomBytes(16);
    const k = this.kdf();
    const kek = await avledPassord(passord, salt, k);
    const gjen = nyGjenopprettingsnokkel();
    const gjenSalt = randomBytes(16);
    const gk = avledGjenoppretting(gjen.nokkel, gjenSalt);
    const ut = {
      kdf: JSON.stringify(k),
      salt: salt.toString('base64'),
      pakket_passord: pakk(kek, mk, aadMappe(id)),
      gjen_salt: gjenSalt.toString('base64'),
      pakket_gjen: pakk(gk, mk, aadMappe(id)),
      gjenopprettingsnokkel: gjen.tekst,
    };
    kek.fill(0);
    gk.fill(0);
    gjen.nokkel.fill(0);
    return ut;
  }

  /** Prøv passordet. Gir mappenøkkelen, eller null ved feil passord. */
  async provPassord(l: LaastRad, passord: string): Promise<Buffer | null> {
    const k = JSON.parse(l.kdf) as KdfParam;
    const kek = await avledPassord(passord, Buffer.from(l.salt, 'base64'), k);
    const mk = pakkOpp(kek, l.pakket_passord, aadMappe(l.id));
    kek.fill(0);
    return mk;
  }

  provGjenoppretting(l: LaastRad, nokkel: Buffer): Buffer | null {
    const gk = avledGjenoppretting(nokkel, Buffer.from(l.gjen_salt, 'base64'));
    const mk = pakkOpp(gk, l.pakket_gjen, aadMappe(l.id));
    gk.fill(0);
    return mk;
  }

  /** Feil passord: tell opp og sett ventetid. Gir ventetiden (ms). */
  feilet(l: LaastRad): number {
    const feil = l.feil + 1;
    const vent = ventetid(feil);
    this.db.run('UPDATE laaste_mapper SET feil = ?, sperret_til = ? WHERE id = ?', feil, vent ? Date.now() + vent : 0, l.id);
    return vent;
  }

  lyktes(l: LaastRad) {
    if (l.feil || l.sperret_til) this.db.run('UPDATE laaste_mapper SET feil = 0, sperret_til = 0 WHERE id = ?', l.id);
  }

  /** Lås opp med mappenøkkelen for økten. */
  aapne(laasId: string, mk: Buffer, okt: string | null | undefined) {
    this.apne_(laasId, mk, okt);
  }

  /** Mappenøkkelen i minnet, eller null (for å sjekke om en ny opplåsing gir samme nøkkel). */
  harNokkel(laasId: string) {
    return this.apne.has(laasId);
  }

  logg(laasId: string, ownerId: string, hva: string, meta: { ip?: string | null; enhet?: string | null } = {}) {
    this.db.run('INSERT INTO laast_logg (laas_id, owner_id, at, hva, ip, enhet) VALUES (?, ?, ?, ?, ?, ?)', laasId, ownerId, Date.now(), hva, meta.ip ?? null, meta.enhet ?? null);
  }
}
