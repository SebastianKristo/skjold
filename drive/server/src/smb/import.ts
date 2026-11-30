import { randomUUID } from 'node:crypto';
import { rm, stat } from 'node:fs/promises';
import type { Ctx } from '../context.js';
import { HttpError } from '../http.js';
import { baseName, checkName, hashFile, isHidden, joinPath, type FileRow } from '../store.js';
import { SmbFeil, gyldigNavn, type SmbKlient, type SmbMål } from './klient.js';

/*
 * Import fra en SMB-deling som bakgrunnsjobb.
 *
 * 1. Skanner: går gjennom det som er valgt (mapper rekursivt) og lager en liste. Grensene for antall filer og total
 *    størrelse sjekkes her, før noe kopieres.
 * 2. Kopierer: én fil om gangen. Mappestrukturen beholdes, og endringstiden settes fra delingen.
 *    - Finnes filen allerede med samme størrelse og endringstid, hoppes den over (også «navn (2)» osv.).
 *    - Ellers lagres den som «navn (2)», eller som en ny versjon når `erstatt` er på.
 *    - Én fil som feiler stopper ikke jobben. Feilene listes til slutt.
 *    - Er lagringsgrensen nådd, stopper jobben med status `kvote`.
 * Jobbene ligger i minnet. Starter serveren på nytt, er jobben borte (filene som er kopiert, blir liggende).
 */

export type JobbStatus = 'skanner' | 'kopierer' | 'ferdig' | 'avbrutt' | 'feilet' | 'kvote';

export interface JobbFeil {
  sti: string;
  melding: string;
}

export interface JobbVisning {
  id: string;
  status: JobbStatus;
  adresse: string;
  deling_id: string | null;
  mål: { id: string; path: string };
  filer_totalt: number;
  filer_ferdig: number;
  filer_hoppet: number;
  filer_feilet: number;
  byte_totalt: number;
  byte_ferdig: number;
  gjeldende: string | null;
  feil: JobbFeil[];
  /** Flere feil enn de som er i lista. */
  feil_flere: number;
  melding: string | null;
  startet: number;
  ferdig_at: number | null;
}

interface Jobb extends JobbVisning {
  bruker: string;
  eier: string;
  ac: AbortController;
}

export interface Grenser {
  maksFiler: number;
  maksByte: number;
}

export interface ImportOppgave {
  bruker: string;
  mål: SmbMål;
  /** Roten i delingen (fra adressen), f.eks. `/` eller `/Bilder`. */
  rot: string;
  adresse: string;
  /** Det som er valgt, relativt til roten. `/` = alt. */
  utvalg: string[];
  /** Mappa i Drive det skal havne i. */
  målRad: FileRow;
  erstatt: boolean;
  deling_id?: string | null;
  ferdig?: (j: JobbVisning) => void;
}

interface Plan {
  kilde: string;
  /** Mappene under målet (relative navn). */
  mapper: string[];
  navn: string;
  size: number;
  mtime: number;
}

const MAKS_FEIL = 200;
const MAKS_DYBDE = 64;
const MAKS_PER_BRUKER = 20;
const BEHOLD_MS = 24 * 3600_000;

const joinSmb = (a: string, b: string) => (a === '/' ? `/${b}` : `${a}/${b}`);

export class SmbJobber {
  private jobber = new Map<string, Jobb>();

  constructor(private readonly ctx: Ctx, readonly klient: SmbKlient, readonly grenser: Grenser) {}

  vis(j: Jobb): JobbVisning {
    const { bruker: _b, eier: _e, ac: _a, ...v } = j;
    return { ...v, feil: [...v.feil] };
  }

  liste(bruker: string): JobbVisning[] {
    this.rydd();
    return [...this.jobber.values()].filter((j) => j.bruker === bruker).sort((a, b) => b.startet - a.startet).map((j) => this.vis(j));
  }

  hent(bruker: string, id: string): Jobb {
    const j = this.jobber.get(id);
    if (!j || j.bruker !== bruker) throw new HttpError(404, 'Jobben finnes ikke');
    return j;
  }

  /** Avbryt en jobb som går, eller glem en som er ferdig. */
  avbryt(bruker: string, id: string): JobbVisning {
    const j = this.hent(bruker, id);
    if (j.status === 'skanner' || j.status === 'kopierer') j.ac.abort();
    else this.jobber.delete(id);
    return this.vis(j);
  }

  /** Stopp alt (når serveren lukkes). */
  stopp() {
    for (const j of this.jobber.values()) j.ac.abort();
  }

  aktive(bruker?: string) {
    return [...this.jobber.values()].filter((j) => (j.status === 'skanner' || j.status === 'kopierer') && (!bruker || j.bruker === bruker));
  }

  private rydd() {
    const nå = Date.now();
    for (const [id, j] of this.jobber) if (j.ferdig_at && nå - j.ferdig_at > BEHOLD_MS) this.jobber.delete(id);
  }

  start(o: ImportOppgave): JobbVisning {
    this.rydd();
    if (this.aktive(o.bruker).length) throw new HttpError(409, 'Du har allerede en import som går. Vent til den er ferdig, eller avbryt den.');
    if (this.aktive().length >= 3) throw new HttpError(429, 'Serveren har mange importer som går nå. Prøv igjen om litt.');
    const mine = [...this.jobber.values()].filter((j) => j.bruker === o.bruker).sort((a, b) => a.startet - b.startet);
    while (mine.length >= MAKS_PER_BRUKER) this.jobber.delete(mine.shift()!.id);
    const j: Jobb = {
      id: randomUUID(), status: 'skanner', adresse: o.adresse, deling_id: o.deling_id ?? null,
      mål: { id: o.målRad.id, path: o.målRad.path }, filer_totalt: 0, filer_ferdig: 0, filer_hoppet: 0, filer_feilet: 0,
      byte_totalt: 0, byte_ferdig: 0, gjeldende: null, feil: [], feil_flere: 0, melding: null, startet: Date.now(), ferdig_at: null,
      bruker: o.bruker, eier: o.målRad.owner_id, ac: new AbortController(),
    };
    this.jobber.set(j.id, j);
    void this.kjør(j, o)
      .catch((e) => {
        if (j.ac.signal.aborted) {
          j.status = 'avbrutt';
          j.melding = 'Importen ble avbrutt';
        } else {
          j.status = 'feilet';
          j.melding = e instanceof SmbFeil || e instanceof HttpError ? e.message : 'Noe gikk galt under importen';
          if (!(e instanceof SmbFeil || e instanceof HttpError)) this.ctx.log.warn(`SMB-import feilet: ${String(e)}`);
        }
      })
      .finally(() => {
        j.gjeldende = null;
        j.ferdig_at = Date.now();
        o.ferdig?.(this.vis(j));
      });
    return this.vis(j);
  }

  private feil(j: Jobb, sti: string, melding: string) {
    j.filer_feilet++;
    if (j.feil.length < MAKS_FEIL) j.feil.push({ sti, melding });
    else j.feil_flere++;
  }

  private sjekk(j: Jobb) {
    if (j.ac.signal.aborted) throw new SmbFeil('Avbrutt', 'AVBRUTT');
  }

  // ---------- 1. skanning ----------
  private async skann(j: Jobb, o: ImportOppgave): Promise<Plan[]> {
    const plan: Plan[] = [];
    const { klient } = this;
    const leggTil = (p: Plan) => {
      plan.push(p);
      j.filer_totalt++;
      j.byte_totalt += p.size;
      if (j.filer_totalt > this.grenser.maksFiler) throw new HttpError(413, `Utvalget har mer enn ${this.grenser.maksFiler} filer. Velg færre mapper.`);
      if (j.byte_totalt > this.grenser.maksByte) throw new HttpError(413, `Utvalget er større enn grensen på ${Math.round(this.grenser.maksByte / 1e9)} GB. Velg færre mapper.`);
    };
    const gå = async (kilde: string, mapper: string[]) => {
      this.sjekk(j);
      if (mapper.length > MAKS_DYBDE) {
        this.feil(j, kilde, 'For mange mapper inni hverandre');
        return;
      }
      j.gjeldende = kilde;
      let innhold;
      try {
        innhold = await klient.liste(o.mål, kilde, j.ac.signal);
      } catch (e) {
        if (j.ac.signal.aborted || (e instanceof SmbFeil && e.tilkobling)) throw e;
        this.feil(j, kilde, e instanceof Error ? e.message : String(e));
        return;
      }
      for (const x of innhold) {
        if (x.navn === '.' || x.navn === '..') continue;
        if (!gyldigNavn(x.navn)) {
          this.feil(j, joinSmb(kilde, x.navn.slice(0, 200)), 'Ugyldig navn, hoppet over');
          continue;
        }
        if (isHidden(x.navn)) continue;
        if (x.type === 'folder') await gå(joinSmb(kilde, x.navn), [...mapper, x.navn]);
        else leggTil({ kilde: joinSmb(kilde, x.navn), mapper, navn: x.navn, size: x.size, mtime: x.mtime });
      }
      if (!innhold.length) plan.push({ kilde, mapper, navn: '', size: 0, mtime: 0 });
    };
    // Det samme valgt to ganger (eller en mappe og noe inni den) tas bare med én gang.
    const valgt = [...new Set(o.utvalg)].sort();
    const unike = valgt.filter((s) => !valgt.some((a) => a !== s && (a === '/' || s.startsWith(a + '/'))));
    for (const rel of unike) {
      const kilde = rel === '/' ? o.rot : o.rot === '/' ? rel : o.rot + rel;
      if (rel === '/') {
        await gå(kilde, []);
        continue;
      }
      // Fil eller mappe? Slå opp i mappa over.
      const navn = baseName(kilde);
      const over = kilde.slice(0, kilde.length - navn.length - 1) || '/';
      const innhold = await klient.liste(o.mål, over, j.ac.signal);
      const x = innhold.find((e) => e.navn === navn);
      if (!x || !gyldigNavn(x.navn)) {
        this.feil(j, rel, 'Finnes ikke i delingen');
        continue;
      }
      if (x.type === 'folder') await gå(kilde, [x.navn]);
      else leggTil({ kilde, mapper: [], navn: x.navn, size: x.size, mtime: x.mtime });
    }
    return plan;
  }

  // ---------- 2. kopiering ----------
  private kvoteIgjen(eier: string): number {
    const { db } = this.ctx;
    const q = db.get<{ quota_bytes: number | null }>('SELECT quota_bytes FROM users WHERE id = ?', eier)?.quota_bytes;
    if (q == null) return Infinity;
    const brukt = db.get<{ n: number }>(`SELECT COALESCE(sum(size), 0) AS n FROM files WHERE owner_id = ? AND type = 'file'`, eier)!.n;
    return Math.max(0, q - brukt);
  }

  private async kjør(j: Jobb, o: ImportOppgave) {
    const { store } = this.ctx;
    const plan = await this.skann(j, o);
    this.sjekk(j);
    j.status = 'kopierer';
    const eier = j.eier;
    // Mappene i Drive for hver mappe i delingen (nøkkel: mappenavnene skilt med \0).
    const mapper = new Map<string, string>([['', o.målRad.path]]);
    const mappe = async (deler: string[]): Promise<string> => {
      const nøkkel = deler.join('\0');
      const kjent = mapper.get(nøkkel);
      if (kjent) return kjent;
      const over = await mappe(deler.slice(0, -1));
      const navn = checkName(deler[deler.length - 1]!);
      const sti = await store.lock(eier, async () => {
        let kandidat = navn;
        // En fil med samme navn som mappa: mappa får «navn (2)».
        for (let n = 2; store.byPath(eier, joinPath(over, kandidat))?.type === 'file'; n++) kandidat = `${navn} (${n})`;
        const p = joinPath(over, kandidat);
        await store.ensureFolder(eier, p);
        return p;
      });
      mapper.set(nøkkel, sti);
      return sti;
    };

    let feilPåRad = 0;
    for (const p of plan) {
      this.sjekk(j);
      if (!p.navn) {
        // Tom mappe: lag den likevel, så strukturen blir lik.
        await mappe(p.mapper).catch(() => undefined);
        continue;
      }
      j.gjeldende = p.kilde;
      try {
        const dir = await mappe(p.mapper);
        const navn = checkName(p.navn);
        // Finn målet: samme fil finnes allerede (hopp over), et ledig navn, eller (erstatt) samme navn.
        const lik = (r: FileRow | undefined) => r?.type === 'file' && r.size === p.size && Math.abs(r.mtime - p.mtime) < 2000;
        const i = navn.lastIndexOf('.');
        const stamme = i > 0 ? navn.slice(0, i) : navn;
        const endelse = i > 0 ? navn.slice(i) : '';
        let mål: string | null = null;
        let hopp = false;
        for (let n = 1; n < 1000; n++) {
          const kandidat = joinPath(dir, n === 1 ? navn : `${stamme} (${n})${endelse}`);
          const rad = store.byPath(eier, kandidat);
          if (lik(rad)) {
            hopp = true;
            break;
          }
          // Med «erstatt» byttes bare det opprinnelige navnet ut (den gamle blir en versjon).
          if (!rad || (o.erstatt && n === 1 && rad.type === 'file')) {
            mål = kandidat;
            break;
          }
        }
        if (hopp) {
          j.filer_hoppet++;
          j.byte_ferdig += p.size;
          feilPåRad = 0;
          continue;
        }
        if (!mål) throw new SmbFeil('Fant ikke et ledig navn');
        const fra = store.byPath(eier, mål);
        if (p.size - (fra?.size ?? 0) > this.kvoteIgjen(eier)) {
          j.status = 'kvote';
          j.melding = `Lagringsgrensen er nådd. ${j.filer_ferdig} av ${j.filer_totalt} filer ble importert. Frigjør plass eller be administratoren om mer, og importer på nytt.`;
          return;
        }
        const tmp = store.tmpFile();
        const før = j.byte_ferdig;
        try {
          this.sjekk(j);
          await this.klient.hent(o.mål, p.kilde, tmp, j.ac.signal, (n) => (j.byte_ferdig = før + Math.min(n, p.size)));
          this.sjekk(j);
          const size = (await stat(tmp)).size;
          const etag = await hashFile(tmp);
          await store.commit(eier, mål, tmp, { size, etag, mtime: p.mtime || undefined, ...(fra ? {} : { ifNoneMatch: '*' }) });
        } catch (e) {
          j.byte_ferdig = før;
          throw e;
        } finally {
          await rm(tmp, { force: true });
        }
        j.filer_ferdig++;
        j.byte_ferdig = før + p.size;
        feilPåRad = 0;
      } catch (e) {
        if (j.ac.signal.aborted) throw e;
        if (e instanceof HttpError && e.status === 507) {
          j.status = 'kvote';
          j.melding = `Lagringsgrensen er nådd. ${j.filer_ferdig} av ${j.filer_totalt} filer ble importert. Frigjør plass eller be administratoren om mer, og importer på nytt.`;
          return;
        }
        const melding = e instanceof SmbFeil || e instanceof HttpError ? e.message : 'Kunne ikke kopiere filen';
        if (!(e instanceof SmbFeil || e instanceof HttpError)) this.ctx.log.warn(`SMB-import: ${p.kilde}: ${String(e)}`);
        this.feil(j, p.kilde, melding);
        j.byte_ferdig += p.size;
        // Mange feil på rad med forbindelsen: delingen er borte. Stopp i stedet for å prøve alle filene.
        if (e instanceof SmbFeil && e.tilkobling && ++feilPåRad >= 5) throw new SmbFeil(`Mistet forbindelsen til delingen: ${e.message}`, e.kode);
      }
    }
    j.status = 'ferdig';
    const deler = [`${j.filer_ferdig} ${j.filer_ferdig === 1 ? 'fil' : 'filer'} importert`];
    if (j.filer_hoppet) deler.push(`${j.filer_hoppet} fantes fra før`);
    if (j.filer_feilet) deler.push(`${j.filer_feilet} feilet`);
    j.melding = deler.join(', ');
  }
}
