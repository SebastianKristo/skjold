// Paring med Skjold OS (kontraktens punkt 8). Ingen tekster eller dialoger her: skjermen viser koden.
// Koden, beviset og tilgangen logges aldri. Kallene sendes uten informasjonskapsler.
import * as Crypto from 'expo-crypto';
import { AppState, Linking } from 'react-native';
import { api } from '../api';
import { APP, RUTER, erLokalAdresse, skjoldOs, tjeneste } from '../innloggingPlassholder';
import { gyldigTrust, kjennemerke, kort } from '../sertifikat';
import { setSecret } from '../storage';
import { InnloggingFeil, PARING_MS, feilFraStatus, gyldigParing, gyldigTilgang, type Kall } from '../innloggingskontrakt';

async function post(base: string, method: 'start' | 'claim', body: Record<string, string>, signal: AbortSignal) {
  const kall: Kall = method === 'start' ? 'paring_start' : 'paring_claim';
  let result: Response;
  try {
    result = await fetch(base + (method === 'start' ? RUTER.parStart : RUTER.parClaim), {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      credentials: 'omit', redirect: 'error', signal,
    });
  } catch (e) {
    if (signal.aborted) throw e;
    throw new InnloggingFeil('ingen_kontakt');
  }
  if (!result.ok || result.redirected) throw new InnloggingFeil(feilFraStatus(result.redirected ? 0 : result.status, kall));
  if (result.status === 202) return null;
  try { return await result.json(); } catch { throw new InnloggingFeil('ugyldig_svar'); }
}

/** Kjennemerket til utstederen lagres i enhetens sikre lager sammen med tilgangen. Det deles ikke mellom apper. */
export const KEY_UTSTEDER = 'bilder.utsteder';

/**
 * Sertifikatlåsing ved første tilkobling på lokal adresse: henter utstedersertifikatet og regner ut kjennemerket.
 * Gir null når adressen ikke er lokal eller serveren ikke har egen utsteder. Sertifikatkontrollen slås aldri av:
 * forbindelsen går med systemets vanlige kontroll.
 */
async function utsteder(domene: string, base: string, trust: unknown, signal: AbortSignal): Promise<string | null> {
  const t = erLokalAdresse(domene) ? gyldigTrust(trust) : null;
  if (!t) return null;
  let fil: Uint8Array;
  try {
    const svar = await fetch(base + RUTER.utsteder, { credentials: 'omit', redirect: 'error', signal });
    if (!svar.ok) throw new InnloggingFeil('ugyldig_svar');
    fil = new Uint8Array(await svar.arrayBuffer());
  } catch (e) {
    if (signal.aborted || e instanceof InnloggingFeil) throw e;
    throw new InnloggingFeil('ingen_kontakt');
  }
  const pin = await kjennemerke(fil, (d) => Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, d as Uint8Array<ArrayBuffer>));
  if (!pin) throw new InnloggingFeil('ugyldig_svar');
  // Serveren sier ett kjennemerke og leverer et annet sertifikat: stopp.
  if (pin !== t.pin) throw new InnloggingFeil('feil_utsteder');
  return pin;
}

/**
 * Parer appen med Skjold OS for Skjold-domenet. Adressene kommer fra plassholderfila. `visKode` viser den
 * sekssifrede koden og svarer om brukeren vil åpne Skjold OS. På lokal adresse får den også serverens kjennemerke
 * («ABCD 1234 …»), som brukeren sammenligner med det Skjold OS viser. Gir true når appen er innlogget, og false
 * når brukeren avbrøt.
 */
export async function pair(domene: string, signal: AbortSignal, visKode: (kode: string, adresse: string, kjennemerke?: string) => Promise<boolean>) {
  const base = skjoldOs(domene);
  const endpoint = tjeneste(domene);
  const start = await post(base, 'start', { app: APP }, signal);
  if (!gyldigParing(start)) throw new InnloggingFeil('ugyldig_svar');
  const { code, proof, ref } = start;
  const pin = await utsteder(domene, base, (start as { trust?: unknown }).trust, signal);
  const deadline = Date.now() + PARING_MS;
  if (signal.aborted) return false;
  const accepted = await visKode(code, domene, pin ? kort(pin) : undefined);
  if (!accepted || signal.aborted) return false;
  await Linking.openURL(base + RUTER.godkjenning(ref));
  while (Date.now() < deadline && !signal.aborted) {
    await new Promise<void>((resolve) => setTimeout(resolve, 1800));
    if (AppState.currentState !== 'active' || signal.aborted) continue;
    const grant = await post(base, 'claim', { ref, proof }, signal);
    if (!grant) continue;
    if (grant.app !== APP) throw new InnloggingFeil('ingen_tilgang');
    if (!gyldigTilgang(grant, APP)) throw new InnloggingFeil('ugyldig_svar');
    // Utstederen må være den samme som da koden ble vist.
    const etter = gyldigTrust((grant as { trust?: unknown }).trust);
    if (pin && etter && etter.pin !== pin) throw new InnloggingFeil('feil_utsteder');
    let me: Response;
    try {
      me = await fetch(endpoint + RUTER.meg, { headers: { Authorization: 'Bearer ' + grant.token }, credentials: 'omit', redirect: 'error', signal });
    } catch (e) {
      if (signal.aborted) throw e;
      throw new InnloggingFeil('ingen_kontakt');
    }
    if (!me.ok || me.redirected) throw new InnloggingFeil(feilFraStatus(me.redirected ? 0 : me.status, 'annet'));
    let profile: unknown;
    try { profile = await me.json(); } catch { throw new InnloggingFeil('ugyldig_svar'); }
    if (signal.aborted) return false;
    if (!profile || typeof profile !== 'object') throw new InnloggingFeil('ugyldig_svar');
    // Tilgangen lagres i enhetens sikre lager (nøkkelring eller Keystore), se src/storage.ts.
    try {
      await api.useSkjoldDevice(endpoint, grant.token, profile);
      await setSecret(KEY_UTSTEDER, pin);
    } catch { throw new InnloggingFeil('lagring_feilet'); }
    return true;
  }
  if (signal.aborted) return false;
  throw new InnloggingFeil('utlopt');
}

/**
 * Trekker tilgangen fra paringen tilbake hos Skjold OS (F9, ruten står i plassholderfila). Sendes uten
 * informasjonskapsler. Svaret har ingen betydning: appen sletter alltid det lokale etterpå.
 */
export async function trekkTilbake(base: string, token: string): Promise<void> {
  const kontroll = new AbortController();
  const frist = setTimeout(() => kontroll.abort(), 6000);
  try {
    await fetch(base + RUTER.session, { method: 'DELETE', headers: { Authorization: 'Bearer ' + token }, credentials: 'omit', redirect: 'error', signal: kontroll.signal });
  } catch { /* uansett */ } finally { clearTimeout(frist); }
}
