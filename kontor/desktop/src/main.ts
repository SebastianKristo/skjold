// Startvinduet i Skjold Dokument, Regneark, Presentasjon og Kontor for Mac og Windows: innlogging, og så
// startvinduet (det samme som i Drive-web). Hvilket program det er, står i adressen (?app=dokument), som Rust setter
// ut fra programmets identifier (src-tauri/src/variant.rs). I nettleseren: npm run dev:web, og så ?app=regneark.
// All kontakt med Drive går gjennom Rust-kommandoene (src-tauri/src/lib.rs). Tokenet ligger i nøkkelringen og kommer
// aldri hit. Uten Tauri (npm run dev:web, eller ?demo) vises eksempeldata, så utseendet kan sjekkes i en nettleser.
import '@fontsource/sora/400.css';
import '@fontsource/sora/500.css';
import '@fontsource/sora/600.css';
import '@fontsource/sora/700.css';
import '@fontsource/ibm-plex-mono/500.css';
import '../../../drive/web/src/startvindu/startvindu.css';
import './stil.css';
import { startvindu, type Slag, type StartFil, type StartKilde, type StartMal } from '../../../drive/web/src/startvindu/startvindu';
import { demoKilde } from './demo';
import { kontorNyheter, visAlleKontorNyheter, visNyeKontorNyheter } from './nyheter';

type Tilstand = { innlogget: boolean; server: string; navn: string; bilde: string | null };
type Entry = { id: string; name: string; path: string; type: string; starred?: boolean; mtime: number; shared_at?: number; apnet_at?: number | null; owner?: { name: string } | null };

const tauri = '__TAURI_INTERNALS__' in window;
const rot = document.getElementById('app')!;
const q = new URLSearchParams(location.search);
// Mac: vinduet har ekte glass bak seg (glass_bak i src-tauri/src/lib.rs). Da er flatene som skal vise det, gjennomsiktige.
if (q.get('effekt') === '1') document.documentElement.classList.add('effekt');

type AppId = 'kontor' | Slag;
interface Program { navn: string; programmer: Slag[]; typer: RegExp; logo: string }
// Samme som variant.rs (filtypene) og kontor/merke/ (logoene). new URL(…) må stå med fast tekst, så Vite tar med filene.
const PROGRAM: Record<AppId, Program> = {
  kontor: { navn: 'Skjold Kontor', programmer: ['dokument', 'regneark', 'presentasjon'], typer: /\.(docx|odt|doc|rtf|txt|xlsx|ods|xls|csv|pptx|odp|ppt)$/i, logo: new URL('../../merke/skjold-kontor-ikon.svg', import.meta.url).href },
  dokument: { navn: 'Skjold Dokument', programmer: ['dokument'], typer: /\.(docx|odt|doc|rtf|txt)$/i, logo: new URL('../../merke/skjold-dokument-ikon.svg', import.meta.url).href },
  regneark: { navn: 'Skjold Regneark', programmer: ['regneark'], typer: /\.(xlsx|ods|xls|csv)$/i, logo: new URL('../../merke/skjold-regneark-ikon.svg', import.meta.url).href },
  presentasjon: { navn: 'Skjold Presentasjon', programmer: ['presentasjon'], typer: /\.(pptx|odp|ppt)$/i, logo: new URL('../../merke/skjold-presentasjon-ikon.svg', import.meta.url).href },
};
const appId = ((Object.keys(PROGRAM) as AppId[]).find((a) => a === q.get('app')) ?? 'kontor');
const P = PROGRAM[appId];
const slag = P.programmer.find((s) => s === q.get('slag')) ?? P.programmer[0]!;
document.title = P.navn;
const mac = /Mac/.test(navigator.platform) || q.has('mac');

async function invoke<T>(cmd: string, args: Record<string, unknown> = {}): Promise<T> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<T>(cmd, args);
}

const sti = (e: Entry) => (e.owner ? `Delt av ${e.owner.name}` : ['Min Drive', ...e.path.split('/').slice(1, -1)].join(' › '));
const tilFil = (e: Entry): StartFil => ({
  id: e.id, navn: e.name, sti: sti(e), tid: e.apnet_at ?? e.shared_at ?? e.mtime, stjerne: e.starred, deltAv: e.owner?.name ?? null, deltTid: e.shared_at ?? null,
});
/** Bare filene programmet åpner (Skjold Regneark viser bare regneark). */
const bare = (l: Entry[]) => l.filter((e) => e.type === 'file' && P.typer.test(e.name)).map(tilFil);

function melding(t: string) {
  let m = document.querySelector<HTMLDivElement>('.melding');
  if (!m) { m = document.createElement('div'); m.className = 'melding'; document.body.appendChild(m); }
  m.textContent = t;
  m.classList.add('vis');
  setTimeout(() => m!.classList.remove('vis'), 4000);
}
const feil = (e: unknown) => melding(typeof e === 'string' ? e : e instanceof Error ? e.message : 'Noe gikk galt');

function driveKilde(t: Tilstand): StartKilde {
  return {
    bruker: { navn: t.navn, bilde: t.bilde },
    maler: async () => (await invoke<{ maler: StartMal[] }>('hent', { sti: '/api/kontor/maler' })).maler.map((m) => ({ ...m, bilde: `${t.server}${m.bilde}` })),
    nylige: async () => bare((await invoke<{ entries: Entry[] }>('hent', { sti: '/api/kontor/nylige' })).entries),
    favoritter: async () => bare((await invoke<{ entries: Entry[] }>('hent', { sti: '/api/starred' })).entries),
    delt: async () => bare((await invoke<{ entries: Entry[] }>('hent', { sti: '/api/shared-with-me' })).entries),
    åpne: (f) => void invoke('apne', { id: f.id, navn: f.navn }).catch(feil),
    opprett: (m) => invoke<void>('opprett', { slag: m.slag, mal: m.id }).catch(feil),
    åpneFraMaskin: () => void invoke('apne_fra_maskin').catch(feil),
    avbryt: () => void invoke('lukk_start'),
    del: (f) => void invoke('apne', { id: f.id, navn: f.navn }).then(() => melding('Del fra «Del» til høyre i fanelinja i dokumentet.')).catch(feil),
    stjerne: (f, på) => invoke('stjerne', { id: f.id, pa: på }).then(() => undefined).catch(feil),
    nyheter: () => visAlleKontorNyheter(P.navn),
  };
}

// ---------- innloggingen ----------
// Skjold-kontomerket på «Logg inn med Skjold» (docs/logg-inn-med-skjold.md): fem stolper fra en felles topp.
const SKJOLD_MERKE = '<svg viewBox="0 0 169.12 117.65" aria-hidden="true" focusable="false"><rect x="0" width="22.06" height="58.82" rx="11.03" fill="currentColor"/><rect x="36.76" width="22.06" height="88.24" rx="11.03" fill="currentColor"/><rect class="skjold-midt" x="73.53" width="22.06" height="117.65" rx="11.03" fill="currentColor"/><rect x="110.29" width="22.06" height="88.24" rx="11.03" fill="currentColor"/><rect x="147.06" width="22.06" height="58.82" rx="11.03" fill="currentColor"/></svg>';

function logginn(t: Tilstand) {
  rot.className = 'innlogging';
  rot.innerHTML = `
    <div class="dra" data-tauri-drag-region></div>
    <form class="kort">
      <img src="${P.logo}" width="56" height="56" alt="">
      <h1>Logg inn</h1>
      <p class="dempet">${P.navn} lagrer alt i Skjold Drive. Skriv adressen til Drive, og logg inn med Skjold-kontoen eller brukernavn og passord.</p>
      <label class="felt"><span>Adressen til Skjold Drive</span><input name="server" placeholder="drive.eksempel.no eller 192.168.1.20:8484" autocomplete="url" value="${t.server.replace(/"/g, '&quot;')}"></label>
      <button type="button" class="skjold-knapp" data-skjold>${SKJOLD_MERKE}<span>Logg inn med Skjold</span></button>
      <div class="fjord-valg">
        <button type="button" data-skjold="passkey">Passkey</button><button type="button" data-skjold="qr">QR-kode</button>
        <button type="button" data-skjold="passord">Passord</button><button type="button" data-skjold="reset">Glemt Skjold-passordet?</button>
      </div>
      <div class="skjold-eller">eller med brukernavn og passord</div>
      <label class="felt"><span>Brukernavn eller e-post</span><input name="bruker" autocomplete="username"></label>
      <label class="felt"><span>Passord</span><input name="passord" type="password" autocomplete="current-password"></label>
      <p class="feil" role="alert"></p>
      <button class="knapp gull">Logg inn</button>
      <p class="dempet liten">Bygger på Collabora Online og LibreOffice. Redigeringen skjer på serveren, så programmet trenger nett.</p>
    </form>`;
  const f = rot.querySelector('form')!;
  const v = (n: string) => (f.elements.namedItem(n) as HTMLInputElement).value.trim();
  const vis = (e: unknown) => { f.querySelector('.feil')!.textContent = typeof e === 'string' ? e : e instanceof Error ? e.message : String(e); };
  f.addEventListener('submit', (ev) => {
    ev.preventDefault();
    vis('');
    invoke('logg_inn', { server: v('server'), bruker: v('bruker'), passord: v('passord') }).then(start).catch(vis);
  });
  f.querySelectorAll<HTMLButtonElement>('[data-skjold]').forEach(knapp => knapp.addEventListener('click', () => {
    vis('');
    invoke('logg_inn_skjold', { server: v('server'), metode: knapp.dataset.skjold }).then(() => vis('Fullfør innloggingen i nettleseren. Programmet går videre av seg selv.')).catch(vis);
  }));
}

async function start() {
  if (!tauri) {
    rot.className = '';
    startvindu(rot, demoKilde(), { slag, mac, programmer: P.programmer });
    return;
  }
  const t = await invoke<Tilstand>('tilstand');
  // «Hva er nytt»: logget inn fra før da programmet startet = en oppdatering. Ellers regnes alt som sett (nyheter.ts).
  kontorNyheter.start(t.innlogget);
  rot.innerHTML = '';
  if (!t.innlogget) return logginn(t);
  rot.className = '';
  startvindu(rot, driveKilde(t), { slag, mac, programmer: P.programmer });
  setTimeout(() => visNyeKontorNyheter(P.navn), 500);
}

if (tauri) {
  void import('@tauri-apps/api/event').then(({ listen }) => {
    void listen('innlogget', () => void start());
    void listen('innlogging_feil', (e) => { const p = document.querySelector('.feil'); if (p) p.textContent = String(e.payload); else feil(String(e.payload)); });
    void listen('melding', (e) => melding(String(e.payload)));
    void listen('logget_ut', () => void start());
  });
}
// Mac: i fullskjerm er trafikklysene borte, så plassen til dem i tittellinja tas bort (klassen fullskjerm, stil.css).
// Sjekkes når vinduet endrer størrelse, og en gang til når overgangen til eller fra fullskjerm er ferdig.
if (tauri && mac) {
  void import('@tauri-apps/api/window').then(({ getCurrentWindow }) => {
    const w = getCurrentWindow();
    let tid = 0;
    const sjekk = () => void w.isFullscreen().then((f) => document.documentElement.classList.toggle('fullskjerm', f)).catch(() => undefined);
    addEventListener('resize', () => {
      clearTimeout(tid);
      tid = window.setTimeout(sjekk, 150);
      window.setTimeout(sjekk, 900);
    });
    sjekk();
  });
}

void start().catch(feil);
