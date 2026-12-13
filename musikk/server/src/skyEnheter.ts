/**
 * Skjold-enhetene fra Skjold Cloud som utganger, uten oppsett.
 *
 * Når Musikk er koblet til Skjold Cloud, henter den jevnlig lista over Skjold-enhetene på kontoen
 * (GET <cloud>/api/cloud/servers/<id>/enheter, med serverens egen nøkkel). Hver enhet kan ha to veier:
 *   - lokalt: adressen enheten har på hjemmenettet (http://192.168.1.50:8765). Brukes når enheten svarer der.
 *   - sky: Cloud-veien (reléet i Skjold Cloud). Brukes når enheten ikke svarer på hjemmenettet.
 * Svarer den ingen av stedene, vises den som utilgjengelig.
 *
 * Avspillingen går gjennom enhetens egen Lyrion (POST /api/lms/rpc på enheten), så køen, spoling og volum virker som
 * for de andre utgangene. Enheter som Lyrion her allerede kjenner (samme spiller), vises bare én gang: som før.
 *
 * Denne modulen rører ikke adressevalget for lyden (lydadresse.ts). Den sier bare hvilken vei som brukes, og app.ts
 * gir Cloud-veien den offentlige adressen, så enheten kan hente lyden utenfra.
 */
import { Lyrion, skjoldInfo, skjoldProductName, type LyrionPlayer, type Output } from './outputs.js';
import { HttpError } from './types.js';

type FetchLike = typeof fetch;

export const SKY_PREFIKS = 'sky:';
export const SKY_MERKE = 'Via Skjold Cloud';

/** Koblingen til Skjold Cloud (fra SkjoldCloud.kobling()). */
export interface SkyKobling { url: string; server_id: string; server_secret: string }

/** En Skjold-enhet slik Skjold Cloud beskriver den. */
export interface SkyEnhet {
  id: string;
  navn: string;
  produkt?: string;
  rom?: string;
  online: boolean;
  hjem?: { id: string; navn: string };
  lan: { ip: string; port: number } | null;
  rele: string | null;
}

export type Vei = 'lokalt' | 'sky';

/** En utgang fra Skjold Cloud. */
export interface SkyOutput extends Output {
  kilde: 'skjold-cloud';
  /** «Via Skjold Cloud» (vises i appen). */
  merke: string;
  /** Veien som brukes nå. null: enheten svarer verken på hjemmenettet eller via Skjold Cloud. */
  vei: Vei | null;
  tilgjengelig: boolean;
  /** Hjemmet i Skjold Cloud (f.eks. «Hytta»). */
  hjem?: string;
}

interface Tilstand {
  enhet: SkyEnhet;
  vei: Vei | null;
  /** http://ip:port når enheten svarer på hjemmenettet. */
  lokal?: string;
  spiller?: string;
  navn: string;
  rom?: string;
  produkt?: string;
  sjekket: number;
}

export interface SkyEnheterValg {
  kobling: () => SkyKobling | null;
  /** Til Skjold Cloud. */
  fetch?: FetchLike;
  /** Til enhetene på hjemmenettet. */
  lokalFetch?: FetchLike;
  /** Hvor ofte lista hentes på nytt (standard 60 s). */
  intervallMs?: number;
  /** Hvor lenge vi venter på enheten på hjemmenettet (standard 1,5 s). */
  lokalMs?: number;
  log?: { info(m: string): void; warn(m: string): void };
}

const PRIVAT = /^(10\.\d{1,3}|172\.(1[6-9]|2\d|3[01])|192\.168)\.\d{1,3}\.\d{1,3}$/;
const ren = (u: string) => u.trim().replace(/\/+$/, '');
const tekst = (v: unknown, maks = 80) => (typeof v === 'string' ? v.slice(0, maks) : '');

/** Rens det Skjold Cloud svarer. Bare private LAN-adresser, og bare relé-adresser hos samme Cloud og server. */
export function rensEnheter(data: unknown, k: SkyKobling): SkyEnhet[] {
  const liste = Array.isArray((data as { enheter?: unknown })?.enheter) ? (data as { enheter: unknown[] }).enheter : [];
  const releStart = `${ren(k.url)}/api/cloud/servers/${encodeURIComponent(k.server_id)}/enheter/`;
  const ut: SkyEnhet[] = [];
  for (const x of liste.slice(0, 100)) {
    const e = x as Record<string, any>;
    if (!e || typeof e.id !== 'string' || !/^[\w.-]{1,64}$/.test(e.id)) continue;
    const ip = tekst(e.lan?.ip, 15);
    const port = Number(e.lan?.port) || 8765;
    const lan = PRIVAT.test(ip) && port > 0 && port < 65536 ? { ip, port } : null;
    const rele = typeof e.rele === 'string' && e.rele.startsWith(releStart) && !e.rele.includes('..') ? ren(e.rele) : null;
    ut.push({
      id: e.id, navn: tekst(e.navn) || 'Skjold', produkt: tekst(e.produkt, 20) || undefined, rom: tekst(e.rom) || undefined,
      online: Boolean(e.online), hjem: e.hjem && typeof e.hjem.id === 'string' ? { id: tekst(e.hjem.id, 64), navn: tekst(e.hjem.navn) } : undefined,
      lan, rele,
    });
  }
  return ut;
}

/** Lyrion gjennom en Skjold-enhet: POST /api/lms/rpc {player, cmd} på enheten (direkte eller via Skjold Cloud). */
export class EnhetLyrion extends Lyrion {
  constructor(private kall: (kropp: { player: string; cmd: string[] }) => Promise<Response>, adresse: string) {
    super(adresse);
  }

  override async rpc<T = any>(player: string, cmd: (string | number)[]): Promise<T> {
    const res = await this.kall({ player, cmd: cmd.map(String) });
    const j = (await res.json().catch(() => ({}))) as { result?: T; error?: string; feil?: string; error_description?: string };
    if (!res.ok) throw new Error(j.error_description || j.error || j.feil || `Skjold-enheten svarte ${res.status}`);
    return j.result as T;
  }
}

export class SkyEnheter {
  private tilstand = new Map<string, Tilstand>();
  private hentet = 0;
  private nøkkel = '';
  private henter: Promise<void> | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(private valg: SkyEnheterValg) {}

  private get intervall() { return this.valg.intervallMs ?? 60_000; }
  private get cloudFetch() { return this.valg.fetch ?? fetch; }
  private get lokalFetch() { return this.valg.lokalFetch ?? fetch; }

  private auth(k: SkyKobling) {
    return `Basic ${Buffer.from(`${k.server_id}:${k.server_secret}`).toString('base64')}`;
  }

  /** Hent lista jevnlig i bakgrunnen. */
  start() {
    if (this.timer || this.intervall <= 0) return;
    this.timer = setInterval(() => void this.oppdater(true).catch(() => undefined), this.intervall);
    this.timer.unref?.();
  }

  stopp() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** Hent lista fra Skjold Cloud (høyst én gang per intervall, med mindre `tving`) og finn veien til hver enhet. */
  async oppdater(tving = false): Promise<void> {
    const k = this.valg.kobling();
    if (!k?.url || !k.server_id || !k.server_secret) {
      this.tilstand.clear();
      this.nøkkel = '';
      return;
    }
    const nøkkel = `${ren(k.url)} ${k.server_id}`;
    if (!tving && nøkkel === this.nøkkel && Date.now() - this.hentet < this.intervall) return;
    this.henter ??= this.hent(k, nøkkel).finally(() => { this.henter = null; });
    return this.henter;
  }

  private async hent(k: SkyKobling, nøkkel: string) {
    let enheter: SkyEnhet[];
    try {
      const r = await this.cloudFetch(`${ren(k.url)}/api/cloud/servers/${encodeURIComponent(k.server_id)}/enheter`, {
        headers: { authorization: this.auth(k), accept: 'application/json' }, signal: AbortSignal.timeout(8_000),
      });
      if (!r.ok) {
        // 403: Cloud kjenner ikke denne ruten ennå, eller serveren er ikke Skjold Musikk. Ingen enheter herfra.
        if (r.status !== 404) this.valg.log?.warn(`Skjold Cloud: fikk ikke Skjold-enhetene (${r.status})`);
        this.tilstand.clear();
        this.nøkkel = nøkkel;
        this.hentet = Date.now();
        return;
      }
      enheter = rensEnheter(await r.json(), k);
    } catch {
      // Skjold Cloud svarer ikke: behold lista vi har, og prøv igjen neste gang.
      this.hentet = Date.now();
      return;
    }
    const ny = new Map<string, Tilstand>();
    await Promise.all(enheter.map(async (e) => { ny.set(e.id, await this.finnVei(e, k)); }));
    this.tilstand = ny;
    this.nøkkel = nøkkel;
    this.hentet = Date.now();
  }

  /** Hjemmenettet først. Ellers Cloud-veien. Ellers utilgjengelig. */
  private async finnVei(e: SkyEnhet, k: SkyKobling): Promise<Tilstand> {
    const grunn: Tilstand = { enhet: e, vei: null, navn: e.navn, rom: e.rom, produkt: e.produkt, sjekket: Date.now() };
    if (e.lan) {
      const info = await skjoldInfo(`http://${e.lan.ip}:${e.lan.port}`, this.lokalFetch, this.valg.lokalMs ?? 1500);
      if (info) {
        return { ...grunn, vei: 'lokalt', lokal: info.base, spiller: info.lyrionPlayer, navn: info.name || e.navn, rom: e.rom || info.room, produkt: info.product ?? e.produkt };
      }
    }
    if (e.rele) {
      try {
        const r = await this.cloudFetch(`${e.rele}/status`, { headers: { authorization: this.auth(k), accept: 'application/json' }, signal: AbortSignal.timeout(8_000) });
        if (r.ok) {
          const s = (await r.json()) as Record<string, any>;
          const spiller = typeof s?.lyrion_player === 'string' && s.lyrion_player ? s.lyrion_player.toLowerCase() : undefined;
          const rom = typeof s?.rom === 'string' && s.rom ? s.rom : undefined;
          return { ...grunn, vei: 'sky', spiller, navn: typeof s?.name === 'string' && s.name ? s.name : e.navn, rom: e.rom || rom, produkt: s?.product ? String(s.product) : e.produkt };
        }
        await r.arrayBuffer().catch(() => undefined);
      } catch {
        // reléet svarte ikke
      }
    }
    return grunn;
  }

  /**
   * Utgangene fra Skjold Cloud. Enheter der Lyrion her allerede har spilleren (`spillere`), er med som før (lms:…),
   * så de står ikke to ganger.
   */
  async utganger(spillere: LyrionPlayer[] = []): Promise<SkyOutput[]> {
    await this.oppdater();
    const kjente = new Set(spillere.map((p) => String(p.playerid).toLowerCase()));
    const ut: SkyOutput[] = [];
    for (const t of this.tilstand.values()) {
      if (t.spiller && kjente.has(t.spiller)) continue;
      const tilgjengelig = Boolean(t.vei && t.spiller);
      ut.push({
        id: `${SKY_PREFIKS}${t.enhet.id}`,
        name: t.navn,
        kind: 'skjold',
        product: t.produkt,
        model: skjoldProductName(t.produkt),
        connected: tilgjengelig,
        playing: false,
        room: t.rom || t.navn,
        kilde: 'skjold-cloud',
        merke: SKY_MERKE,
        vei: tilgjengelig ? t.vei : null,
        tilgjengelig,
        ...(t.enhet.hjem?.navn ? { hjem: t.enhet.hjem.navn } : {}),
      });
    }
    return ut;
  }

  /** Lyrion og spilleren for en utgang (sky:<id>). Sjekker veien på nytt når det er mer enn 30 s siden. */
  async mål(id: string): Promise<{ lms: Lyrion; player: string; vei: Vei }> {
    if (!id.startsWith(SKY_PREFIKS)) throw new HttpError(404, 'Ukjent enhet');
    await this.oppdater();
    const k = this.valg.kobling();
    let t = this.tilstand.get(id.slice(SKY_PREFIKS.length));
    if (!t || !k) throw new HttpError(404, 'Ukjent enhet');
    if (Date.now() - t.sjekket > 30_000 || !t.vei) {
      t = await this.finnVei(t.enhet, k);
      this.tilstand.set(t.enhet.id, t);
    }
    if (!t.vei) throw new HttpError(503, `${t.navn} er utilgjengelig: den svarer verken på hjemmenettet eller via Skjold Cloud.`);
    if (!t.spiller) throw new HttpError(409, `${t.navn} har ingen Lyrion-spiller ennå.`);
    const json = { 'content-type': 'application/json', accept: 'application/json' };
    if (t.vei === 'lokalt') {
      const base = t.lokal!;
      const f = this.lokalFetch;
      return { vei: 'lokalt', player: t.spiller, lms: new EnhetLyrion((kropp) => f(`${base}/api/lms/rpc`, { method: 'POST', headers: json, body: JSON.stringify(kropp), signal: AbortSignal.timeout(8_000) }), base) };
    }
    const rele = t.enhet.rele!;
    const f = this.cloudFetch;
    const auth = this.auth(k);
    return { vei: 'sky', player: t.spiller, lms: new EnhetLyrion((kropp) => f(`${rele}/lms/rpc`, { method: 'POST', headers: { ...json, authorization: auth }, body: JSON.stringify(kropp), signal: AbortSignal.timeout(25_000) }), rele) };
  }
}
