// Paring med Skjold OS (kontraktens punkt 8). Ingen tekster eller dialoger her: skjermen viser koden.
// Koden, beviset og tilgangen logges aldri. Kallene sendes uten informasjonskapsler.
import { AppState, Linking } from 'react-native';
import { api } from '../api';
import { APP, RUTER, skjoldOs, tjeneste } from '../innloggingPlassholder';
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

/**
 * Parer appen med Skjold OS for Skjold-domenet. Adressene kommer fra plassholderfila. `visKode` viser den
 * sekssifrede koden og svarer om brukeren vil åpne Skjold OS. Gir true når appen er innlogget, og false når
 * brukeren avbrøt.
 */
export async function pair(domene: string, signal: AbortSignal, visKode: (kode: string, adresse: string) => Promise<boolean>) {
  const base = skjoldOs(domene);
  const endpoint = tjeneste(domene);
  const start = await post(base, 'start', { app: APP }, signal);
  if (!gyldigParing(start)) throw new InnloggingFeil('ugyldig_svar');
  const { code, proof, ref } = start;
  const deadline = Date.now() + PARING_MS;
  if (signal.aborted) return false;
  const accepted = await visKode(code, domene);
  if (!accepted || signal.aborted) return false;
  await Linking.openURL(base + RUTER.godkjenning(ref));
  while (Date.now() < deadline && !signal.aborted) {
    await new Promise<void>((resolve) => setTimeout(resolve, 1800));
    if (AppState.currentState !== 'active' || signal.aborted) continue;
    const grant = await post(base, 'claim', { ref, proof }, signal);
    if (!grant) continue;
    if (grant.app !== APP) throw new InnloggingFeil('ingen_tilgang');
    if (!gyldigTilgang(grant, APP)) throw new InnloggingFeil('ugyldig_svar');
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
    try { await api.useSkjoldDevice(endpoint, grant.token, profile); } catch { throw new InnloggingFeil('lagring_feilet'); }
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
