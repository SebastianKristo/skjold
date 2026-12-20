import { skjermvalg } from './skjerm';
import { kildevalg, utstyr } from './utstyr';
import { useEffect, useState } from 'react';
import { browse, lanFetch, LAN_SOK } from '../../modules/klang-lan';
import { SKJOLD_MDNS, lyrionRpc } from '../cast/lanLogikk';
import { getItem, setItem } from '../storage';
import {
  enhetUrl, glem, husk, normVert, slaSammen, tolkHusket, tolkStatus, tolkSynkGrupper,
  type EnhetStatus, type Funnet, type Gruppe, type Husket, type Rad,
} from './logikk';

// Skjold-fanen: finn, husk og styr Skjold-enhetene på nettet appen er på. Søket bruker samme Bonjour/mDNS-modul som
// Skjold Cast (modules/klang-lan), og kallene går via lanFetch (i Mac-appen gjennom programmet, ellers rett fra appen).
// API-et på enhetene er åpent på hjemmenettet, uten token, slik Skjold-appen også bruker det.

export { LAN_SOK };

const NOKKEL = 'skjold.enheter';

const tid = (ms: number) => (typeof AbortSignal !== 'undefined' && 'timeout' in AbortSignal ? AbortSignal.timeout(ms) : undefined);

/** Feil fra enheten med teksten den sendte ({"error": …}) når den finnes. */
export class EnhetFeil extends Error {}
export class KontaktFeil extends EnhetFeil {}

async function kall(vert: string, sti: string, init: { method?: string; body?: unknown; ms?: number } = {}): Promise<unknown> {
  const method = init.method ?? (init.body === undefined ? 'GET' : 'POST');
  let r;
  try {
    r = await lanFetch(enhetUrl(vert, sti), {
      method,
      headers: method === 'GET' ? (sti === '/api/status' ? { 'Cache-Control': 'no-cache' } : undefined) : { 'Content-Type': 'application/json' },
      body: method === 'GET' ? undefined : JSON.stringify(init.body ?? {}),
      signal: tid(init.ms ?? 6000),
    });
  } catch {
    throw new KontaktFeil('Fikk ikke kontakt med enheten.');
  }
  const j = await r.json().catch(() => null);
  if (!r.ok) {
    const feil = j && typeof j === 'object' && typeof (j as { error?: unknown }).error === 'string' ? (j as { error: string }).error : `Enheten svarte ${r.status}.`;
    throw new EnhetFeil(feil);
  }
  return j;
}

export const enhet = {
  hent: (vert: string, sti: string, ms?: number) => kall(vert, sti, { ms }),
  send: (vert: string, sti: string, body: unknown = {}, ms?: number) => kall(vert, sti, { body, ms }),
  status: async (vert: string, ms = 3500): Promise<EnhetStatus> => tolkStatus(await kall(vert, '/api/status', { ms }), vert),
  detaljer: async (vert: string, ms = 3500) => {
    const data = await kall(vert, '/api/status', { ms });
    return { ...tolkStatus(data, vert), ...utstyr(data), valg: kildevalg(data), panel: skjermvalg(data) };
  },
};

// ── Huskede enheter ──────────────────────────────────────────────────────────────────────────────

let husket: Husket[] | null = null;
const lyttere = new Set<() => void>();

export async function huskede(): Promise<Husket[]> {
  husket ??= tolkHusket(await getItem(NOKKEL).catch(() => null));
  return husket;
}

async function lagre(liste: Husket[]) {
  husket = liste;
  await setItem(NOKKEL, JSON.stringify(liste)).catch(() => undefined);
  lyttere.forEach((f) => f());
}

export async function huskEnhet(vert: string, s: Pick<EnhetStatus, 'navn' | 'produkt' | 'id'>) {
  await lagre(husk(await huskede(), { vert, navn: s.navn, produkt: s.produkt || undefined, id: s.id || undefined, sist: Date.now() }));
}

export async function glemEnhet(vert: string) {
  await lagre(glem(await huskede(), vert));
}

// ── Søk ──────────────────────────────────────────────────────────────────────────────────────────

/** Skjold-enhetene mDNS finner nå (tom liste i en vanlig nettleser). */
export async function sokEtterEnheter(ms = 2500): Promise<Funnet[]> {
  if (!LAN_SOK) return [];
  const tjenester = await browse([SKJOLD_MDNS], ms).catch(() => []);
  const ut: Funnet[] = [];
  for (const t of tjenester) {
    const vert = normVert(`${t.host}:${t.port}`);
    if (!vert) continue;
    ut.push({ vert, navn: t.txt?.name || t.name, produkt: t.txt?.product, id: t.txt?.id });
  }
  return ut;
}

export type EnhetRad = Rad & { kobler?: boolean; status?: EnhetStatus; feil?: string };

/** Lista i fanen: funnet + husket, med status fra hver enhet. */
export async function enhetsliste(): Promise<EnhetRad[]> {
  const [funnet, h] = await Promise.all([sokEtterEnheter(), huskede()]);
  const rader = slaSammen(funnet, h);
  return Promise.all(rader.map(async (r): Promise<EnhetRad> => {
    try {
      const status = await enhet.status(r.vert);
      // Navnet kan være endret et annet sted: hold det huskede navnet oppdatert.
      if (r.husket && status.navn !== r.navn) void huskEnhet(r.vert, status);
      return { ...r, navn: status.navn, produkt: status.produkt || r.produkt, id: status.id || r.id, status };
    } catch (e) {
      return { ...r, feil: (e as Error).message };
    }
  }));
}

/** Oppdateres når huskede enheter endres (lagt til eller glemt). */
export function useHuskedeEndret(): number {
  const [n, setN] = useState(0);
  useEffect(() => {
    const f = () => setN((x) => x + 1);
    lyttere.add(f);
    return () => { lyttere.delete(f); };
  }, []);
  return n;
}

// ── Grupper via Lyrion ───────────────────────────────────────────────────────────────────────────

const lyrionUrl = (server: string) => `http://${server}`;

export async function synkGrupper(server: string): Promise<Gruppe[]> {
  return tolkSynkGrupper(await lyrionRpc(lanFetch, lyrionUrl(server), '', ['syncgroups', '?'], 4000));
}

export async function lyrionKommandoer(server: string, cmds: [string, string[]][]) {
  for (const [spiller, cmd] of cmds) await lyrionRpc(lanFetch, lyrionUrl(server), spiller, cmd, 5000);
}
