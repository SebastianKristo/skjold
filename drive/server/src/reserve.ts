import { createServer, type Server } from 'node:http';
import { svarStatus } from './statusside.js';

/**
 * Vakten for reserven på hytta (se docs/reserve.md i skjold-repoet).
 *
 * Skjold Backup på hytta bestemmer hvem som leder: hjem eller hytta. Før tjenesten starter (og hvert 30. sekund etterpå)
 * spør den Skjold Backup: «får jeg lede?». Da kan aldri hjem og hytta skrive samtidig, og cloudflared kobler seg bare
 * til tunnelen der tjenesten leder.
 *
 *   SKJOLD_RESERVE_VAKT    adressen til Skjold Backup på hytta, f.eks. http://100.64.0.3:8090
 *   SKJOLD_RESERVE_NOKKEL  reservenøkkelen (Skjold Backup → Reserve)
 *   SKJOLD_RESERVE_STED    hjem (standard) eller hytta
 *   SKJOLD_RESERVE_VENT    hjem: sekunder å vente når vakten ikke svarer, før tjenesten starter likevel (standard 120)
 *   SKJOLD_RESERVE_INTERVALL_MS  hvor ofte vakten spørres etter oppstart (standard 30000)
 *
 * Uten SKJOLD_RESERVE_VAKT er vakten av, og tjenesten starter som før.
 * Hjemme starter tjenesten når vakten ikke svarer (etter ventetiden), så hjem virker selv om hytta er nede.
 * På hytta (reserve) starter den bare når vakten sier at hytta leder.
 * Hvert sted ser ny avgjørelse innen 30 s. Sier vakten at et annet sted leder, avslutter tjenesten (Docker starter den
 * igjen, og den venter ved oppstart).
 */
export type Sted = 'hjem' | 'hytta';
export type Svar = 'leder' | 'hvile' | 'ukjent';

export interface VaktConfig {
  url: string;
  nøkkel: string;
  sted: Sted;
  tjeneste: string;
  ventUkjentMs: number;
  intervallMs: number;
}

export function vaktFraMiljø(env: NodeJS.ProcessEnv, tjeneste: string): VaktConfig | null {
  const url = (env.SKJOLD_RESERVE_VAKT || '').trim().replace(/\/+$/, '');
  if (!url) return null;
  return {
    url,
    nøkkel: (env.SKJOLD_RESERVE_NOKKEL || '').trim(),
    sted: env.SKJOLD_RESERVE_STED === 'hytta' ? 'hytta' : 'hjem',
    tjeneste,
    ventUkjentMs: Math.max(0, Number(env.SKJOLD_RESERVE_VENT ?? 120)) * 1000,
    intervallMs: Math.max(200, Number(env.SKJOLD_RESERVE_INTERVALL_MS ?? 30_000)),
  };
}

/** Stedet tjenesten kjører på, fra miljøet (for x-skjold-sted og reserve-modus). Tom når reserven ikke er i bruk. */
export const stedFraMiljø = (env: NodeJS.ProcessEnv): Sted | undefined =>
  env.SKJOLD_RESERVE_STED === 'hytta' ? 'hytta' : env.SKJOLD_RESERVE_STED === 'hjem' || env.SKJOLD_RESERVE_VAKT ? 'hjem' : undefined;

/** Spør vakten én gang. */
export async function spør(cfg: VaktConfig, f: typeof fetch = fetch): Promise<{ svar: Svar; leder?: string; grunn?: string }> {
  try {
    const u = `${cfg.url}/api/reserve/vakt?tjeneste=${encodeURIComponent(cfg.tjeneste)}&sted=${cfg.sted}`;
    const r = await f(u, { headers: { 'x-skjold-reserve': cfg.nøkkel }, signal: AbortSignal.timeout(8000) });
    if (!r.ok) return { svar: 'ukjent', grunn: `vakten svarte ${r.status}` };
    const j = (await r.json()) as { svar?: string; leder?: string };
    if (j.svar === 'leder' || j.svar === 'hvile') return { svar: j.svar, leder: j.leder };
    return { svar: 'ukjent', grunn: 'uventet svar fra vakten' };
  } catch (e) {
    return { svar: 'ukjent', grunn: e instanceof Error ? e.message : String(e) };
  }
}

export interface VentDeps {
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  log?: (m: string) => void;
}

/**
 * Ved oppstart: vent til tjenesten får lede. Gir 'leder', eller 'ukjent' når hjem har ventet ventUkjentMs uten svar
 * (da starter hjem likevel). Reserven (hytta) venter alltid på 'leder'.
 */
export async function ventPåLedelse(cfg: VaktConfig, d: VentDeps = {}): Promise<'leder' | 'ukjent'> {
  const sleep = d.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  const now = d.now ?? Date.now;
  const log = d.log ?? (() => undefined);
  const start = now();
  let sist = '';
  for (;;) {
    const r = await spør(cfg, d.fetch);
    if (r.svar === 'leder') return 'leder';
    const melding = r.svar === 'hvile'
      ? `Reserve: ${r.leder === 'ingen' ? 'lederen byttes' : `${r.leder} leder`} – ${cfg.tjeneste} hviler her (${cfg.sted}) til vakten sier at ${cfg.sted} leder.`
      : `Reserve: vakten svarer ikke (${r.grunn}).`;
    if (melding !== sist) { log(melding); sist = melding; }
    if (r.svar === 'ukjent' && cfg.sted === 'hjem' && now() - start >= cfg.ventUkjentMs) {
      log(`Reserve: starter hjemme uten svar fra vakten (ventet ${Math.round(cfg.ventUkjentMs / 1000)} s).`);
      return 'ukjent';
    }
    await sleep(Math.min(cfg.intervallMs, 10_000));
  }
}

/** Etter oppstart: spør hvert intervall. Sier vakten at et annet sted leder, kalles hvile() (én gang). */
export function vakt(cfg: VaktConfig, hvile: (leder?: string) => void, d: VentDeps = {}): () => void {
  let stoppet = false, ferdig = false;
  const t = setInterval(async () => {
    if (stoppet || ferdig) return;
    const r = await spør(cfg, d.fetch);
    if (r.svar === 'hvile' && !ferdig) { ferdig = true; hvile(r.leder); }
  }, cfg.intervallMs);
  t.unref?.();
  return () => { stoppet = true; clearInterval(t); };
}

/** En liten server som svarer 503 mens tjenesten venter på å få lede, så helsesjekker og Skjold Stack ser hvorfor. */
export function hvileServer(port: number, host: string, navn: string, sted: Sted): Promise<Server> {
  const tjeneste = navn.replace(/^Skjold\s+/i, '').toLowerCase();
  const s = createServer((req, res) => {
    // Nettlesere får Skjold-statussiden (scripts/statusside), helsesjekker og apper JSON som før.
    svarStatus(req, res, 503, { tjeneste, navn, variant: 'bytter', sekunder: 30, tittel: 'Kjører et annet sted',
      tekst: `${navn} kjører fra et annet sted akkurat nå, og denne serveren venter som reserve. Prøv adressen du vanligvis bruker, eller vent litt.` },
    { error: `${navn} hviler her (${sted}) fordi et annet sted leder akkurat nå. Se Skjold Backup → Reserve.`, reserve: { sted, hviler: true } },
    { 'x-skjold-sted': sted });
  });
  return new Promise((ok, no) => { s.once('error', no); s.listen(port, host, () => ok(s)); });
}

/** Oppstart med vakt: venter (med hvile-serveren på porten), og starter så tjenesten. */
export async function medVakt<T>(cfg: VaktConfig | null, port: number, host: string, navn: string, start: () => Promise<T>, d: VentDeps = {}): Promise<T> {
  if (!cfg) return start();
  const s = await hvileServer(port, host, navn, cfg.sted).catch(() => null);
  try { await ventPåLedelse(cfg, d); } finally { if (s) await new Promise((r) => { s.close(() => r(undefined)); s.closeAllConnections(); }); }
  return start();
}
