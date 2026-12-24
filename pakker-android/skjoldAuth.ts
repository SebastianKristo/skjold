// Sign-in layer for Skjold Pakker. Follows Skjold-OS/Studio/INNLOGGING.md,
// contract 0.4. Every call to Skjold OS for sign-in goes through this module.
// It holds no colours, texts or layout: screens show its states and faults.
import { AppState, Linking, Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import * as SecureStore from "expo-secure-store";
import { api } from "./studioAccount";
import { apptjeneste, ruter, skjoldOS, tjeneste } from "./skjoldPlassholder";

export const contract = "0.4";
export type AuthState =
  | "ingen-server"
  | "klar"
  | "venter"
  | "krever-engangskode"
  | "innlogget"
  | "utlogget";
export type AuthFault =
  | "avslatt"
  | "utlopt"
  | "feil-kode"
  | "ingen-kontakt"
  | "ingen-tilgang"
  | "for-mange-forsok"
  | "ugyldig-adresse"
  | "ugyldig-svar"
  | "lagring-feilet";
export type Place = "app" | "system" | "mangler" | "gjelder-ikke";
// A cancelled sign-in is not a fault: ok is false and fault is absent.
export type Outcome = { ok: true } | { ok: false; fault?: AuthFault };

// Where each function of the contract lives in this app today. A function
// with an empty route in the placeholder file is "mangler", and no screen
// offers it.
const offered = (route: string, place: Place): Place =>
  route ? place : "mangler";
export const functions: Record<string, Place> = {
  F1: "system",
  F2: offered(ruter.F2, "app"),
  F3: offered(ruter.F3, "app"),
  F4: offered(ruter.F4, "app"),
  F5: "app",
  F6: offered(ruter.F6, "app"),
  F7: offered(ruter.F7, "app"),
  F8: "app",
  F9: "app",
  V1: "gjelder-ikke",
  V2: "app",
  // Demo is offered on iPhone and iPad only.
  V3: Platform.OS === "ios" ? "app" : "gjelder-ikke",
};

export const pairingTime = 180000;

// Storage. The domain is shared between the Skjold apps on the device. The
// access never is: it stays in this app's own secure store.
const sharedKey = "skjold.installasjon.v1",
  ownKey = "skjold.server.pakker",
  accountKey = "skjold.konto.pakker",
  accessKey = "skjold.tilgang.pakker";
const native = Platform.OS !== "web";
const sharedStore = native && Platform.OS === "ios";
const shared = {
  accessGroup: Constants.expoConfig?.extra?.domeneGruppe as string | undefined,
};
const quiet = <T>(task: Promise<T>) => task.catch(() => null);
// The shared value is the domain as the user wrote it, so Skjold apps on
// different versions read the same one.
async function readDomain() {
  const common = sharedStore
    ? await quiet(SecureStore.getItemAsync(sharedKey, shared))
    : null;
  return common || quiet(AsyncStorage.getItem(ownKey));
}
async function writeDomain(host: string) {
  const kept = sharedStore
    ? await quiet(
        SecureStore.setItemAsync(sharedKey, host, shared).then(() => true),
      )
    : null;
  const own = await quiet(AsyncStorage.setItem(ownKey, host).then(() => true));
  return kept === true || own === true;
}
const readAccess = () =>
  native ? quiet(SecureStore.getItemAsync(accessKey)) : Promise.resolve(null);
const writeAccess = (value: string | null) =>
  !native
    ? Promise.resolve(true)
    : quiet(
        (value
          ? SecureStore.setItemAsync(accessKey, value, {
              keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
            })
          : SecureStore.deleteItemAsync(accessKey)
        ).then(() => true),
      ).then((done) => done === true);

class Fault extends Error {
  constructor(readonly fault: AuthFault) {
    super(fault);
  }
}
type Codes = Record<number, AuthFault>;
const startCodes: Codes = {
  400: "ingen-tilgang",
  403: "ingen-tilgang",
  429: "for-mange-forsok",
};
const claimCodes: Codes = {
  401: "utlopt",
  404: "avslatt",
  429: "for-mange-forsok",
};
const serviceCodes: Codes = { 401: "ingen-tilgang", 403: "ingen-tilgang" };

async function call(
  url: string,
  init: RequestInit,
  codes: Codes,
  signal?: AbortSignal,
) {
  let result: Response;
  try {
    result = await fetch(url, {
      ...init,
      credentials: "omit",
      redirect: "error",
      signal,
    });
  } catch {
    throw new Fault("ingen-kontakt");
  }
  if (!result.ok || result.redirected)
    throw new Fault(codes[result.status] ?? "ingen-kontakt");
  if (result.status === 202) return null;
  try {
    return await result.json();
  } catch {
    throw new Fault("ugyldig-svar");
  }
}
const post = (
  base: string,
  step: "start" | "hent",
  body: Record<string, string>,
  signal: AbortSignal,
) =>
  call(
    base + ruter.F1[step],
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
    step === "start" ? startCodes : claimCodes,
    signal,
  );

// The Skjold domain of the installation the user belongs to: a domain or IP
// address with an optional port, used as written. Nothing is put in front of
// it. No scheme, path or user info. Never built in.
export function skjoldDomain(input: string) {
  const host = input
    .trim()
    .toLowerCase()
    .replace(/^https:\/\//, "")
    .replace(/\/$/, "");
  const port = Number(host.split(":")[1] ?? 443);
  if (
    !/^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?(?::[0-9]{1,5})?$/.test(host) ||
    host.includes("..") ||
    port < 1 ||
    port > 65535
  )
    return null;
  return host;
}

let state: AuthState = "ingen-server";
let domain: string | null = null;
let account = false;
let access: string | null = null;
let pending: AbortController | null = null;
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();
function move(next: AuthState) {
  state = next;
  listeners.forEach((fn) => fn());
}
const idle = (): AuthState => (domain ? "klar" : "ingen-server");

// Opens the library with a stored or new access.
async function open(host: string, token: string, signal?: AbortSignal) {
  const service = apptjeneste(host);
  const profile = await call(
    service + ruter.profil,
    { headers: { Authorization: "Bearer " + token } },
    serviceCodes,
    signal,
  );
  if (signal?.aborted) return false;
  try {
    await api.useSkjoldDevice(service, token, profile);
  } catch {
    throw new Fault("ugyldig-svar");
  }
  access = token;
  return true;
}

export const auth = {
  get state() {
    return state;
  },
  // F5: the one Skjold domain this app uses.
  get domain() {
    return domain;
  },
  // F8: this device has been signed in to the domain before.
  get remembered() {
    return account ? domain : null;
  },
  subscribe(fn: () => void) {
    listeners.add(fn);
    return () => void listeners.delete(fn);
  },
  // Reads the domain, shared store first, and continues a stored sign-in.
  load() {
    return (loading ??= (async () => {
      const host = skjoldDomain((await readDomain()) ?? "");
      if (!host || domain) return;
      domain = host;
      account = (await quiet(AsyncStorage.getItem(accountKey))) === host;
      const token = account ? await readAccess() : null;
      if (token)
        try {
          if (await open(host, token)) return move("innlogget");
        } catch (error) {
          // Withdrawn on the server: forget it here too.
          if (error instanceof Fault && error.fault === "ingen-tilgang")
            await writeAccess(null);
        }
      move(account ? "utlogget" : "klar");
    })());
  },
  // F5. Writes to the shared store, so a change reaches every Skjold app.
  async setDomain(input: string): Promise<AuthFault | null> {
    const host = skjoldDomain(input);
    if (!host || state === "venter" || state === "innlogget")
      return "ugyldig-adresse";
    if (host !== domain) {
      account = false;
      access = null;
      await writeAccess(null);
    }
    domain = host;
    move(account ? "utlogget" : "klar");
    return (await writeDomain(host)) ? null : "lagring-feilet";
  },
  // F1. Skjold OS approves this device in the system browser. `show` receives
  // the code and resolves true when the user asks to open Skjold OS.
  async signIn(
    show: (code: string, deadline: number) => Promise<boolean>,
  ): Promise<Outcome> {
    if (!domain || pending) return { ok: false };
    const controller = new AbortController(),
      signal = controller.signal,
      host = domain;
    pending = controller;
    const base = skjoldOS(host);
    try {
      const start = await post(base, "start", { app: tjeneste }, signal);
      const { code, proof, ref } = start ?? {};
      if (
        !/^[0-9]{6}$/.test(code) ||
        !/^[a-f0-9]{64}$/.test(proof) ||
        !/^[a-f0-9]{32}$/.test(ref)
      )
        throw new Fault("ugyldig-svar");
      // The server removes expired pairings, so the time is counted here.
      const deadline = Date.now() + pairingTime;
      move("venter");
      if (!(await show(code, deadline)) || signal.aborted) return { ok: false };
      await Linking.openURL(base + ruter.F1.godkjenn(ref));
      while (Date.now() < deadline && !signal.aborted) {
        await new Promise<void>((done) => {
          const timer = setTimeout(done, 1800);
          signal.addEventListener("abort", () => {
            clearTimeout(timer);
            done();
          });
        });
        if (AppState.currentState !== "active" || signal.aborted) continue;
        if (Date.now() >= deadline) break;
        const grant = await post(base, "hent", { ref, proof }, signal);
        if (!grant) continue;
        if (grant.app !== tjeneste) throw new Fault("ingen-tilgang");
        if (!/^skm_[a-f0-9]{64}$/.test(grant.token))
          throw new Fault("ugyldig-svar");
        if (!(await open(host, grant.token, signal))) return { ok: false };
        account = true;
        const kept =
          (await writeAccess(grant.token)) &&
          (await quiet(
            AsyncStorage.setItem(accountKey, host).then(() => true),
          )) === true;
        pending = null;
        move("innlogget");
        // Signed in for now, but the access will not survive a restart.
        return kept ? { ok: true } : { ok: false, fault: "lagring-feilet" };
      }
      if (signal.aborted) return { ok: false };
      throw new Fault("utlopt");
    } catch (error) {
      if (signal.aborted) return { ok: false };
      return {
        ok: false,
        fault: error instanceof Fault ? error.fault : "ingen-kontakt",
      };
    } finally {
      if (pending === controller) {
        pending = null;
        move(idle());
      }
    }
  },
  cancel() {
    pending?.abort();
  },
  // F9. Withdraws the access on the Skjold domain and signs out of the app
  // service. What is kept on this device is removed whatever they answer.
  async logout() {
    const token = access,
      host = domain;
    access = null;
    const cleared = writeAccess(null);
    if (token && host)
      await quiet(
        call(
          skjoldOS(host) + ruter.F9.sti,
          {
            method: ruter.F9.metode,
            headers: { Authorization: "Bearer " + token },
          },
          {},
        ),
      );
    await quiet(api.logout());
    await cleared;
    move("utlogget");
  },
  // The server withdrew the access, or it expired.
  ended() {
    if (state !== "innlogget") return;
    access = null;
    void writeAccess(null);
    move("utlogget");
  },
};
