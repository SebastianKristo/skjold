// Nettsiden bak inngangen til Skjold OS. Der eier Skjold OS innloggingen: appen viser aldri sin egen,
// «Logg ut» avslutter økten i Skjold, og en utløpt økt sender deg til innloggingen der.
// Uten Skjold OS (og i mobilappene) brukes ingenting av dette.

/** Settes av Skjold OS når nettsiden bygges for det. Aldri fra lenken, og det gir ingen tilgang: serveren kontrollerer hvert kall. */
const OS_OKT = 'studio-session';
export const bakSkjoldOs = (token: string) => typeof document !== 'undefined' && token === OS_OKT;

let ute = false;
let bruker: number | undefined;
const lyttere = new Set<() => void>();
export const okt = {
  /** Økten er utløpt, men siden står fordi noe ikke er lagret. */
  ute: () => ute,
  folg(fn: () => void) { lyttere.add(fn); return () => { lyttere.delete(fn); }; },
};
function sett(v: boolean) { if (ute !== v) { ute = v; lyttere.forEach((l) => l()); } }

// Felt brukeren har skrevet i. Søk teller ikke.
const skrevet = new Set<HTMLInputElement | HTMLTextAreaElement>();
export const erUlagret = (f: { isConnected: boolean; value: string; type?: string; placeholder?: string }) =>
  f.isConnected && !!f.value.trim() && f.type !== 'search' && !/^søk/i.test(f.placeholder ?? '');
const harSkrevet = () => {
  for (const f of skrevet) if (!f.isConnected) skrevet.delete(f);
  return [...skrevet].some(erUlagret);
};

const SIST = 'klang.osTilStart';
/** Gikk vi til «/» for under et halvt minutt siden, gjør vi det ikke av oss selv igjen. */
export const kanLaste = (sist: string | null, naa: number) => !sist || !(naa - Number(sist) < 30_000);
export const tilStart = () => window.location.replace('/');

/** Økten er borte. Last «/», der Skjold OS viser innloggingen. Er noe ikke lagret, blir siden stående med et valg. */
export function oktenUte() {
  if (ute) return;
  let ring = false;
  try {
    ring = !kanLaste(sessionStorage.getItem(SIST), Date.now());
    if (!ring && !harSkrevet()) sessionStorage.setItem(SIST, String(Date.now()));
  } catch { /* privat modus */ }
  if (ring || harSkrevet()) sett(true);
  else tilStart();
}

/** 'ok', 'ute' (Skjold OS avviste økten) eller 'borte' (ingen kontakt eller 503: da vet vi ingenting). */
export async function sjekkOkt(): Promise<'ok' | 'ute' | 'borte'> {
  try {
    const r = await fetch('/api/me', { cache: 'no-store', signal: AbortSignal.timeout(10_000) });
    if (r.status === 401) return 'ute';
    if (!r.ok) return 'borte';
    const id = ((await r.json()) as { id?: number }).id;
    // Noen andre logget inn i en annen fane: denne siden viser den forrige brukeren.
    if (bruker !== undefined && id !== bruker) { tilStart(); return 'borte'; }
    sett(false);
    return 'ok';
  } catch { return 'borte'; }
}

/** Avslutter økten i Skjold. Gir false når Skjold OS ikke svarte, for da er brukeren fortsatt innlogget. */
export async function loggUtAvSkjoldOs(): Promise<boolean> {
  try {
    const r = await fetch('/logout', { method: 'POST', signal: AbortSignal.timeout(15_000) });
    if (!r.ok && r.status !== 401) return false;
  } catch { return false; }
  tilStart();
  return true;
}

const EIER = 'klang.osBruker';
/** Lagret i nettleseren uten å være merket med bruker. */
export const erPersonlig = (k: string) =>
  ['klang.player', 'klang.homePlaylist', 'klang.quickPlaylists', 'klang.seenJobs'].includes(k) || k.startsWith('klang.resume.');

/** Kalles når brukeren er kjent. Er det en annen enn sist, fjernes det den forrige lot ligge i nettleseren. */
export function nyBruker(id: number) {
  if (bruker === id) return;
  bruker = id;
  try {
    if (localStorage.getItem(EIER) !== String(id))
      for (const k of Object.keys(localStorage)) if (erPersonlig(k)) localStorage.removeItem(k);
    localStorage.setItem(EIER, String(id));
  } catch { /* privat modus */ }
}

let folger = false;
/** Følger skrivefelt og sider som ikke kan hentes. */
export function startSkjoldOs() {
  if (folger) return;
  folger = true;
  document.addEventListener('input', (e) => {
    const f = e.target;
    if (f instanceof HTMLInputElement || f instanceof HTMLTextAreaElement) skrevet.add(f);
  }, true);
  // Er økten utløpt, svarer inngangen 401 på koden til sider som ikke er åpnet før.
  window.addEventListener('error', (e) => {
    if (e.target instanceof HTMLScriptElement) void sjekkOkt().then((s) => { if (s === 'ute') oktenUte(); });
  }, true);
  // Logget inn igjen i en annen fane? Da kan denne fortsette der den var.
  const tilbake = () => { if (ute && document.visibilityState === 'visible') void sjekkOkt(); };
  window.addEventListener('focus', tilbake);
  document.addEventListener('visibilitychange', tilbake);
}
