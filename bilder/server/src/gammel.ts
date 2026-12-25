import { opendir, readFile, readdir, realpath, rename, stat, writeFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { randomBytes } from 'node:crypto';
import type { Ctx } from './context.js';
import { MIGRATIONS } from './migrations.js';
import { migrate, one, openDatabase, type Sql } from './db.js';
import { HttpError, isUuid } from './http.js';
import { mediaType } from './media/images.js';
import { processNew } from './assets.js';
import { filfinner, flett, type FlettResultat } from './gammelFlett.js';

/**
 * «Tidligere Skjold Bilder»: ta i bruk mappen fra en gammel installasjon. Mappen monteres skrivebeskyttet på GAMMEL_ROOT
 * (/gammel), enten selve installasjonen eller en mappe med flere. Den endres aldri.
 *
 * Finnes den gamle databasen (mappen db/ eller en nattkopi i hytte/), kopieres den til en midlertidig Postgres ved siden av
 * vår egen, og flettes inn (gammelFlett.ts). Finnes bare filene, legges de inn som eksterne biblioteker og leses på nytt.
 *
 * Serveren kjører som node og kan ikke lese en databasemappe. Det gjør docker/gammel.sh (root/postgres), på bestilling
 * gjennom en fil i /run/skjold-bilder/gammel. Den godtar bare mapper under GAMMEL_ROOT.
 */
export interface Funn {
  /** Databasemapper, grunneste først. `ibruk`: postmaster.pid finnes (Postgres kjører, eller ble ikke stoppet rent). */
  db: { sti: string; versjon: string; ibruk: boolean }[];
  /** Nattkopier (bilder-ÅÅÅÅ-MM-DD.sql.zst), nyeste først. */
  kopi: { sti: string; dato: string }[];
}
export interface Hjelper {
  tilgjengelig(): Promise<boolean>;
  finn(mappe: string): Promise<Funn>;
  /** Åpne en KOPI av databasen. Kilden er en sti fra `finn`. */
  aapne(kilde: string): Promise<Sql>;
  rydd(): Promise<void>;
}

const vent = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Hjelperen i containeren (docker/start.sh og docker/gammel.sh). */
export class ContainerHjelper implements Hjelper {
  constructor(private rot: string, private kjør = '/run/skjold-bilder') {}

  async tilgjengelig() {
    return stat(join(this.kjør, 'gammel')).then((s) => s.isDirectory(), () => false);
  }

  private async be(kommando: 'finn' | 'hent' | 'rydd', full: string, maksMs: number): Promise<string[]> {
    const sti = full ? relative(this.rot, full) || '.' : '.';
    if (/[\r\n]/.test(sti)) throw new HttpError(400, 'Mappenavnet har et linjeskift og kan ikke brukes');
    const id = randomBytes(8).toString('hex');
    const fil = join(this.kjør, 'gammel', 'bestilling');
    await writeFile(`${fil}.${id}`, `${id}\n${kommando}\n${sti}\n`);
    await rename(`${fil}.${id}`, fil);
    for (const slutt = Date.now() + maksMs; Date.now() < slutt; await vent(500)) {
      const svar = await readFile(join(this.kjør, 'gammel-svar', id), 'utf8').catch(() => null);
      if (svar === null) continue;
      const linjer = svar.split('\n').filter(Boolean);
      if (linjer[0] !== 'ok') throw new HttpError(422, linjer.slice(1).join(' ') || 'Klarte ikke å lese den gamle databasen');
      return linjer.slice(1);
    }
    throw new HttpError(504, 'Det tok for lang tid å lese den gamle databasen');
  }

  async finn(mappe: string): Promise<Funn> {
    const ut: Funn = { db: [], kopi: [] };
    for (const l of await this.be('finn', mappe, 120_000)) {
      const [type, info, ...rest] = l.split('\t');
      const sti = join(this.rot, rest.join('\t'));
      if (type === 'db') ut.db.push({ sti, versjon: info.replace('!', ''), ibruk: info.endsWith('!') });
      if (type === 'kopi') ut.kopi.push({ sti, dato: info });
    }
    ut.db.sort((a, b) => a.sti.split('/').length - b.sti.split('/').length);
    ut.kopi.sort((a, b) => b.dato.localeCompare(a.dato));
    return ut;
  }

  async aapne(kilde: string) {
    await this.be('hent', kilde, 6 * 3600_000);
    return openDatabase(`postgresql://bilder@/bilder?host=${join(this.kjør, 'gammel-sock')}`);
  }

  async rydd() {
    if (await this.tilgjengelig()) await this.be('rydd', '', 120_000).catch(() => undefined);
  }
}

export interface GammelBruker {
  /** ID-en fra den gamle databasen, bruker-ID-en i mappenavnet, eller «filer» for en vanlig bildemappe. */
  id: string;
  navn: string;
  epost: string | null;
  bilder: number;
  album: number;
  personer: number;
  /** Brukeren her med samme Skjold-konto eller e-post. Bare et forslag: admin må bekrefte. */
  forslag: string | null;
}

export interface GammelStatus {
  tilstand: 'tom' | 'leser' | 'klar' | 'importerer' | 'ferdig' | 'feil';
  mappe: string | null;
  /** «database»: den gamle databasemappen. «kopi»: en nattkopi. «filer»: bare bildene. */
  kilde: 'database' | 'kopi' | 'filer' | null;
  kilde_dato: string | null;
  merknader: string[];
  brukere: GammelBruker[];
  totalt: number;
  resultat: FlettResultat | null;
  feil: string | null;
  /** Den gamle databasen ser ut til å være i bruk: admin kan bekrefte at den er stoppet, eller ta bare filene. */
  i_bruk: boolean;
}

/** Ny hver gang: listene fylles underveis. */
const tom = (): GammelStatus => ({
  tilstand: 'tom', mappe: null, kilde: null, kilde_dato: null, merknader: [], brukere: [], totalt: 0, resultat: null, feil: null, i_bruk: false,
});
const UTEN_DB = 'Album, personer, favoritter og endrede datoer følger ikke med uten den gamle databasen. Bilder fra låste mapper og papirkurven kan ikke kjennes igjen, og blir synlige i biblioteket.';
const DYBDE = 4;

export class GammelImport {
  status: GammelStatus = tom();
  private db: Sql | null = null;
  private opplasting: string[] = [];
  private jobb: Promise<void> | null = null;

  constructor(private ctx: Ctx, private hjelper: Hjelper = new ContainerHjelper(ctx.config.gammelRoot)) {}

  /** Mappene som kan velges: GAMMEL_ROOT selv og mappene rett under. */
  async mapper(): Promise<{ rot: string; finnes: boolean; mapper: { sti: string; navn: string }[] }> {
    const rot = this.ctx.config.gammelRoot;
    const inni = await readdir(rot, { withFileTypes: true }).catch(() => null);
    if (!inni?.length) return { rot, finnes: false, mapper: [] };
    return {
      rot, finnes: true,
      mapper: [{ sti: rot, navn: 'Hele mappen' }, ...inni.filter((e) => e.isDirectory() && !e.name.startsWith('.')).map((e) => ({ sti: join(rot, e.name), navn: e.name })).sort((a, b) => a.navn.localeCompare(b.navn, 'nb'))],
    };
  }

  private async godkjenn(mappe: string): Promise<string> {
    const rot = await realpath(this.ctx.config.gammelRoot).catch(() => null);
    const p = await realpath(mappe).catch(() => null);
    if (!rot || !p || !(await stat(p)).isDirectory()) throw new HttpError(400, 'Finner ikke mappen på serveren. Er den montert?');
    if (p !== rot && !p.startsWith(rot + sep)) throw new HttpError(400, `Mappen må ligge under ${this.ctx.config.gammelRoot}`);
    const egen = await realpath(this.ctx.storage.root);
    if (p === egen || p.startsWith(egen + sep) || egen.startsWith(p + sep)) throw new HttpError(400, 'Mappen er i bruk av denne installasjonen');
    return p;
  }

  private opptatt() {
    if (this.status.tilstand === 'leser' || this.status.tilstand === 'importerer') throw new HttpError(409, 'Et arbeid med den gamle mappen pågår allerede');
  }

  /** Se hva mappen inneholder. Endrer ingenting i biblioteket. Går i bakgrunnen; følg `status`. */
  async les(mappe: string, o: { stoppet?: boolean; bareFiler?: boolean } = {}) {
    this.opptatt();
    this.status = { ...tom(), tilstand: 'leser' };
    try {
      const p = await this.godkjenn(mappe);
      this.status.mappe = p;
      this.start(() => this.lesNå(p, o));
    } catch (e) {
      this.status = tom();
      throw e;
    }
  }

  private start(fn: () => Promise<void>) {
    this.jobb = fn().catch(async (e) => {
      await this.lukk();
      const kjent = e instanceof HttpError;
      if (!kjent) this.ctx.log.error(`Tidligere Skjold Bilder: ${e?.stack ?? String(e)}`);
      this.status = { ...this.status, tilstand: 'feil', feil: kjent ? e.message : 'Noe gikk galt. Se loggen på serveren.' };
    });
  }

  /** Vent til arbeidet i bakgrunnen er ferdig (tester og avslutning). */
  async ferdig() { await this.jobb; }

  private async lukk() {
    await this.db?.close().catch(() => undefined);
    this.db = null;
    await this.hjelper.rydd().catch(() => undefined);
  }

  /** Slipp mappen og slett den midlertidige databasekopien. Det som er importert, beholdes. */
  async avbryt() {
    this.opptatt();
    await this.lukk();
    this.status = tom();
  }

  async stopp() {
    if (this.db) { await this.db.close().catch(() => undefined); this.db = null; }
  }

  private async lesNå(p: string, o: { stoppet?: boolean; bareFiler?: boolean }) {
    await this.lukk();
    const s = this.status;
    this.opplasting = await opplastingsmapper(p);
    let kilde: { sti: string; type: 'database' | 'kopi'; dato: string | null } | null = null;
    if (!o.bareFiler) {
      if (await this.hjelper.tilgjengelig()) {
        const funn = await this.hjelper.finn(p);
        const db = funn.db.find((d) => d.versjon === '16');
        if (db && (!db.ibruk || o.stoppet)) kilde = { sti: db.sti, type: 'database', dato: null };
        else if (db && !funn.kopi.length) {
          s.i_bruk = true;
          throw new HttpError(409, 'Den gamle databasen ser ut til å være i bruk. Stopp den gamle Skjold Bilder først, og prøv igjen.');
        } else if (funn.kopi.length) {
          kilde = { sti: funn.kopi[0].sti, type: 'kopi', dato: funn.kopi[0].dato };
          s.i_bruk = Boolean(db);
          s.merknader.push(db ? 'Den gamle databasen ser ut til å være i bruk, så nattkopien leses i stedet. Det som er nyere enn kopien, er ikke med.' : 'Leser en nattkopi av databasen. Det som er nyere enn kopien, er ikke med.');
        } else if (funn.db.length) s.merknader.push(`Den gamle databasen er fra Postgres ${funn.db[0].versjon} og kan ikke leses her.`);
      } else s.merknader.push('Denne serveren kan ikke lese gamle databaser (den kjører uten den innebygde databasen).');
    }

    if (kilde) {
      this.db = await this.hjelper.aapne(kilde.sti);
      const [t] = await this.db.query<{ ok: boolean }>(`SELECT to_regclass('public.schema_migrations') IS NOT NULL AND to_regclass('public.assets') IS NOT NULL AS ok`);
      if (!t.ok) throw new HttpError(422, 'Databasen i mappen er ikke fra Skjold Bilder');
      const [v] = await this.db.query<{ v: number }>('SELECT max(version)::int AS v FROM schema_migrations');
      if (v.v > Math.max(...MIGRATIONS.map((m) => m.version))) throw new HttpError(422, 'Den gamle mappen er fra en nyere Skjold Bilder. Oppdater denne serveren først.');
      await migrate(this.db); // bare kopien
      s.kilde = kilde.type;
      s.kilde_dato = kilde.dato;
      s.merknader.push('Papirkurven, delte lenker og passord følger ikke med.');
      const rader = await this.db.query<Omit<GammelBruker, 'forslag'> & { sub: string | null }>(
        `SELECT u.id, COALESCE(NULLIF(u.name, ''), u.email) AS navn, u.email AS epost, u.skjold_sub AS sub,
                (SELECT count(*)::int FROM assets a WHERE a.owner_id = u.id AND NOT a.is_trashed) AS bilder,
                (SELECT count(*)::int FROM albums a WHERE a.owner_id = u.id AND a.person_id IS NULL) AS album,
                (SELECT count(*)::int FROM people a WHERE a.owner_id = u.id AND a.name <> '') AS personer
           FROM users u ORDER BY u.created_at`);
      for (const { sub, ...u } of rader) {
        const f = await one<{ id: string }>(this.ctx.sql,
          'SELECT id FROM users WHERE NOT is_disabled AND (skjold_sub = $1 OR lower(email) = lower($2)) ORDER BY (skjold_sub = $1) DESC NULLS LAST LIMIT 1', [sub, u.epost]);
        s.brukere.push({ ...u, forslag: f?.id ?? null });
      }
    } else {
      s.kilde = 'filer';
      s.merknader.push(UTEN_DB);
      for (const m of await this.filmapper(p)) s.brukere.push({ id: m.id, navn: m.navn, epost: null, bilder: await antallFiler(m.sti), album: 0, personer: 0, forslag: null });
    }
    s.brukere = s.brukere.filter((u) => u.bilder > 0);
    s.totalt = s.brukere.reduce((n, u) => n + u.bilder, 0);
    if (!s.totalt) throw new HttpError(422, 'Fant ingen bilder i mappen');
    s.tilstand = 'klar';
  }

  /** Uten database: én del per brukermappe i opplastingsmappen, ellers hele mappen som én. */
  private async filmapper(p: string): Promise<{ id: string; navn: string; sti: string }[]> {
    const ut: { id: string; navn: string; sti: string }[] = [];
    for (const o of this.opplasting)
      for (const e of await readdir(o, { withFileTypes: true })) if (e.isDirectory() && isUuid(e.name) && !ut.some((x) => x.id === e.name)) ut.push({ id: e.name, navn: `Bruker ${ut.length + 1}`, sti: join(o, e.name) });
    return ut.length ? ut : [{ id: 'filer', navn: 'Alle bildene i mappen', sti: p }];
  }

  /** Start importen. Hver gamle bruker må ha fått en bruker her, eller være hoppet over (null). */
  async importer(valg: { fra?: unknown; til?: unknown }[]) {
    if (this.status.tilstand !== 'klar') { this.opptatt(); throw new HttpError(409, 'Velg mappen og se gjennom den først'); }
    const brukere = new Map<string, string>();
    for (const u of this.status.brukere) {
      const x = valg.filter((y) => y?.fra === u.id);
      if (x.length !== 1 || x[0].til === undefined) throw new HttpError(400, `Velg hvem bildene til ${u.navn} skal høre til`);
      if (x[0].til === null) continue;
      if (!isUuid(x[0].til) || !(await one(this.ctx.sql, 'SELECT 1 FROM users WHERE id = $1 AND NOT is_disabled', [x[0].til]))) throw new HttpError(400, 'Finner ikke brukeren');
      brukere.set(u.id, x[0].til);
    }
    if (!brukere.size) throw new HttpError(400, 'Velg minst én bruker');
    if (this.status.tilstand !== 'klar') throw new HttpError(409, 'Et arbeid med den gamle mappen pågår allerede');
    this.status.tilstand = 'importerer';
    this.status.totalt = this.status.brukere.filter((u) => brukere.has(u.id)).reduce((n, u) => n + u.bilder, 0);
    this.start(() => (this.status.kilde === 'filer' ? this.importerFiler(brukere) : this.importerDatabase(brukere)));
  }

  private async importerDatabase(brukere: Map<string, string>) {
    const { ctx } = this;
    const p = this.status.mappe!;
    const r = await flett(this.db!, ctx.sql, {
      brukere,
      finn: filfinner(this.opplasting, [p, ...ctx.config.immichRoots]),
      behandle: async (id, jobb) => (jobb === 'metadata' ? processNew(ctx, id) : void (await ctx.jobs.enqueue(jobb, id, undefined, 1))),
      fremdrift: (x) => { this.status.resultat = { ...x }; },
    });
    await this.lukk();
    this.status = { ...this.status, tilstand: 'ferdig', resultat: r };
    ctx.log.info(`Tidligere Skjold Bilder: ${r.nye} nye, ${r.fantes} fantes, ${r.mangler} uten fil, ${r.album} album, ${r.personer} personer`);
  }

  /** Bare filene: hver del blir et eksternt bibliotek (leses, endres aldri) og skannes i bakgrunnen. */
  private async importerFiler(brukere: Map<string, string>) {
    const { sql, jobs } = this.ctx;
    for (const m of await this.filmapper(this.status.mappe!)) {
      const til = brukere.get(m.id);
      if (!til) continue;
      const l = (await one<{ id: string }>(sql, 'SELECT id FROM libraries WHERE owner_id = $1 AND path = $2', [til, m.sti]))
        ?? (await one<{ id: string }>(sql, 'INSERT INTO libraries (owner_id, name, path, exclude) VALUES ($1, $2, $3, $4) RETURNING id', [til, 'Tidligere Skjold Bilder', m.sti, ['@eaDir', '#recycle', '.*']]))!;
      await jobs.enqueue('library-scan', null, { library_id: l.id }, 5);
    }
    this.status = { ...this.status, tilstand: 'ferdig', resultat: null };
  }
}

/** Opplastingsmapper: mapper som har minst én <bruker-id>/<år>/ i seg. Leter noen nivåer ned, uten å følge lenker. */
export async function opplastingsmapper(rot: string, dybde = DYBDE): Promise<string[]> {
  const inni = await readdir(rot, { withFileTypes: true }).catch(() => []);
  const mapper = inni.filter((e) => e.isDirectory()).map((e) => e.name);
  for (const n of mapper.filter(isUuid)) {
    if ((await readdir(join(rot, n)).catch(() => [])).some((x) => /^\d{4}$/.test(x))) return [rot];
  }
  if (!dybde) return [];
  const ut: string[] = [];
  for (const n of mapper) if (!n.startsWith('.') && !isUuid(n) && !/^\d{4}$/.test(n)) ut.push(...(await opplastingsmapper(join(rot, n), dybde - 1)));
  return ut;
}

async function antallFiler(rot: string): Promise<number> {
  let n = 0;
  const kø = [rot];
  while (kø.length) {
    const d = await opendir(kø.pop()!).catch(() => null);
    if (!d) continue;
    for await (const e of d) {
      if (e.name.startsWith('.') || e.name === '@eaDir' || e.name === '#recycle') continue;
      if (e.isDirectory()) kø.push(join(d.path, e.name));
      else if (e.isFile() && mediaType(e.name)) n++;
    }
  }
  return n;
}
