// Skjold Drive Lager: forbindelsen til Drive. Lager åpner ingen porter. Den spør Drive om oppgaver
// (lang spørring mot /api/lager/poll), gjør dem på disken og sender svaret tilbake. Alt går UT fra TrueNAS,
// så det virker bak NAT og brannmur, og bare den ene Drive-serveren disken er koblet til, kan bruke den.
// Lager følger aldri videresendinger (redirect: 'error'): nøkkelen og filene går bare til adressen i SKJOLD_DRIVE_URL.

import { readFile, rename, rm, writeFile } from 'node:fs/promises';
import { hostname } from 'node:os';
import { Readable } from 'node:stream';
import { LagerFeil } from './lager.js';

const vent = (ms, signal) =>
  new Promise((res) => {
    const t = setTimeout(res, ms);
    signal?.addEventListener('abort', () => { clearTimeout(t); res(); }, { once: true });
  });

/** Koblingskoden slik Drive viser den («ABCD-EFGH»), uten mellomrom og bindestreker, med store bokstaver. */
export const vaskKode = (k) => String(k ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');

export class Klient {
  /**
   * @param {{driveUrl: string, kode?: string, navn?: string, configFil: string, lager: import('./lager.js').Lager,
   *   versjon: string, logg?: (m: string) => void, fetch?: typeof fetch, pauseMs?: number, maksSamtidig?: number}} o
   */
  constructor(o) {
    this.url = String(o.driveUrl ?? '').trim().replace(/\/+$/, '');
    this.kode = vaskKode(o.kode);
    this.navn = o.navn?.trim() || '';
    this.configFil = o.configFil;
    this.lager = o.lager;
    this.versjon = o.versjon;
    this.logg = o.logg ?? ((m) => console.log(m));
    this.fetch = o.fetch ?? fetch;
    this.pauseMs = o.pauseMs ?? 60_000;
    this.maksSamtidig = o.maksSamtidig ?? 16;
    this.aktive = 0;
    this.stopp = new AbortController();
    this.cfg = {};
    this.status = 'starter';
  }

  async lesConfig() {
    try {
      this.cfg = JSON.parse(await readFile(this.configFil, 'utf8'));
    } catch {
      this.cfg = {};
    }
  }

  async lagreConfig() {
    const tmp = `${this.configFil}.tmp`;
    await writeFile(tmp, JSON.stringify(this.cfg, null, 2), { mode: 0o600 });
    await rename(tmp, this.configFil);
  }

  /** Har vi en gyldig kobling til akkurat denne Drive-serveren? */
  koblet() {
    return Boolean(this.cfg.token && this.cfg.drive_url === this.url);
  }

  async kobleTil() {
    if (!this.kode) {
      this.logg('Mangler koblingskode. Åpne Skjold Drive → Lagring → «Koble til en disk», og sett SKJOLD_DRIVE_KODE til koden du får.');
      return false;
    }
    if (this.cfg.brukt_kode === this.kode && this.cfg.drive_url === this.url) {
      this.logg('Koblingskoden er allerede brukt. Lag en ny kode i Drive (Lagring → «Koble til en disk») og start appen på nytt.');
      return false;
    }
    let r;
    try {
      r = await this.fetch(`${this.url}/api/lager/pair`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ code: this.kode, name: this.navn || undefined, host: hostname(), version: this.versjon }),
        signal: AbortSignal.timeout(30_000),
        redirect: 'error',
      });
    } catch (e) {
      this.logg(`Får ikke kontakt med Drive på ${this.url}: ${e?.cause?.code ?? e?.message ?? e}`);
      return false;
    }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      this.logg(`Drive godtok ikke koden: ${j.error ?? r.status}. Lag en ny kode i Drive og start appen på nytt.`);
      if (r.status === 400 || r.status === 404 || r.status === 410) {
        this.cfg = { ...this.cfg, brukt_kode: this.kode, drive_url: this.url, token: undefined };
        await this.lagreConfig();
      }
      return false;
    }
    this.cfg = { drive_url: this.url, disk_id: j.disk_id, token: j.token, navn: j.name, eier: j.user?.name, brukt_kode: this.kode };
    await this.lagreConfig();
    this.logg(`Koblet til Skjold Drive på ${this.url} som «${j.name}»${j.user?.name ? ` for ${j.user.name}` : ''}.`);
    return true;
  }

  async start() {
    await this.lesConfig();
    let pause = 2000;
    while (!this.stopp.signal.aborted) {
      if (!this.koblet()) {
        this.status = 'ikke koblet';
        if (!(await this.kobleTil())) {
          await vent(this.pauseMs * 5, this.stopp.signal);
          continue;
        }
      }
      try {
        const ok = await this.spør();
        if (ok === 'utlogget') continue;
        pause = 2000;
      } catch (e) {
        if (this.stopp.signal.aborted) break;
        this.status = 'frakoblet';
        this.logg(`Mistet kontakten med Drive (${e?.cause?.code ?? e?.message ?? e}). Prøver igjen om ${Math.round(pause / 1000)} s.`);
        await vent(pause, this.stopp.signal);
        pause = Math.min(pause * 2, this.pauseMs);
      }
    }
  }

  stop() {
    this.stopp.abort();
  }

  auth() {
    return { authorization: `Bearer ${this.cfg.token}` };
  }

  /** Én lang spørring: hent oppgaver og start dem. */
  async spør() {
    const plass = await this.lager.plass();
    const r = await this.fetch(`${this.url}/api/lager/poll`, {
      method: 'POST',
      headers: { ...this.auth(), 'content-type': 'application/json' },
      body: JSON.stringify({ version: this.versjon, host: hostname(), read_only: this.lager.lesebeskyttet, ...plass }),
      // Ikke avbrutt ved stopp: spørringen er ferdig etter høyst noen sekunder uansett (LAGER_POLL_MS i Drive).
      signal: AbortSignal.timeout(90_000),
      redirect: 'error',
    });
    if (this.stopp.signal.aborted) {
      await r.arrayBuffer().catch(() => undefined);
      return true;
    }
    if (r.status === 401) {
      this.logg('Drive kjenner ikke disken lenger (den er koblet fra i Drive). Lag en ny kode i Drive for å koble til igjen.');
      this.cfg = { ...this.cfg, token: undefined };
      await this.lagreConfig();
      return 'utlogget';
    }
    if (!r.ok) throw new Error(`Drive svarte ${r.status}`);
    const j = await r.json();
    if (this.status !== 'tilkoblet') this.logg('Tilkoblet. Disken vises i Drive.');
    this.status = 'tilkoblet';
    for (const jobb of j.jobs ?? []) void this.kjør(jobb);
    // Mange oppgaver samtidig: vent litt før neste spørring, så disken ikke får mer enn den rekker.
    while (this.aktive >= this.maksSamtidig) await vent(50);
    return true;
  }

  async kjør(j) {
    this.aktive++;
    try {
      await this.gjør(j);
    } catch (e) {
      const status = e instanceof LagerFeil ? e.status : e?.code === 'ENOENT' ? 404 : e?.code === 'EEXIST' || e?.code === 'ENOTEMPTY' ? 409 : e?.code === 'EACCES' || e?.code === 'EPERM' ? 403 : e?.code === 'ENOSPC' ? 507 : 500;
      const melding = e instanceof LagerFeil ? e.message
        : status === 404 ? 'Finnes ikke på disken'
        : status === 403 ? 'Lager har ikke tilgang til dette på disken (sjekk PUID/PGID og rettighetene på datasettet)'
        : status === 507 ? 'Disken er full'
        : status === 409 ? 'Navnet er tatt'
        : 'Noe gikk galt på disken';
      if (status === 500) this.logg(`Feil i ${j.op}: ${e?.stack ?? e}`);
      await this.svarJson(j, { error: melding, ...(e?.ekstra ?? {}) }, status).catch(() => undefined);
    } finally {
      this.aktive--;
    }
  }

  async gjør(j) {
    const L = this.lager;
    switch (j.op) {
      case 'stat': return this.svarJson(j, await L.stat(j.path));
      case 'list': return this.svarJson(j, await L.list(j.path));
      case 'read': {
        const r = await L.les(j.path, j.offset, j.length);
        return this.svar(j, 200, { 'content-type': 'application/octet-stream', 'x-lager-size': String(r.size) }, r.stream ?? '');
      }
      case 'write': {
        const kropp = await this.hentKropp(j);
        return this.svarJson(j, await L.skrivFil(j.path, kropp, { offset: j.offset, total: j.total, mtime: j.mtime, conflict: j.conflict }));
      }
      case 'mkdir': return this.svarJson(j, await L.mkdir(j.path));
      case 'move': return this.svarJson(j, await L.move(j.path, j.to, Boolean(j.overwrite)));
      case 'delete': return this.svarJson(j, await L.slett(j.path));
      case 'search': return this.svarJson(j, await L.søk(j.q, { sti: j.path || '/' }));
      case 'tree': return this.svarJson(j, await L.tre({ etter: j.after || '', grense: Math.min(20_000, Number(j.limit) || 20_000) }));
      case 'info': return this.svarJson(j, { ...(await L.plass()), read_only: L.lesebeskyttet, version: this.versjon });
      default: throw new LagerFeil(400, `Ukjent oppgave: ${j.op}`);
    }
  }

  async hentKropp(j) {
    const r = await this.fetch(`${this.url}/api/lager/jobs/${encodeURIComponent(j.id)}/body`, { headers: this.auth(), redirect: 'error' });
    if (!r.ok || !r.body) throw new LagerFeil(410, 'Opplastingen er avbrutt');
    return Readable.fromWeb(r.body);
  }

  svarJson(j, data, status = 200) {
    return this.svar(j, status, { 'content-type': 'application/json' }, JSON.stringify(data));
  }

  async svar(j, status, headers, body) {
    // Strømmen kan bli avbrutt underveis (Drive eller nettet). Feilen tas her, ikke som en ubehandlet hendelse.
    if (body && typeof body !== 'string') body.on('error', () => undefined);
    const r = await this.fetch(`${this.url}/api/lager/jobs/${encodeURIComponent(j.id)}`, {
      method: 'POST',
      headers: { ...this.auth(), ...headers, 'x-lager-status': String(status) },
      body,
      duplex: 'half',
      redirect: 'error',
    });
    await r.arrayBuffer().catch(() => undefined);
    if (body && typeof body !== 'string' && !body.destroyed) body.destroy();
  }
}

/** Fjern koblingen (brukes av testene og «LAGER_GLEM=true»). */
export async function glemKobling(configFil) {
  await rm(configFil, { force: true });
}
