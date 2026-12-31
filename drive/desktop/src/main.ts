// Innstillingsvinduet i Skjold Drive for Mac og Windows: innlogging, konto, mappe, selektiv synk og valg.
import '@fontsource/sora/400.css';
import '@fontsource/sora/600.css';
import '@fontsource/ibm-plex-mono/400.css';
import './stil.css';

import { getVersion } from '@tauri-apps/api/app';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { open } from '@tauri-apps/plugin-dialog';
import { profilbilde } from './ring';
// «Hva er nytt»: samme ark og liste som Drive-web (drive/web/src/nyheter), med nyhetene for 'desktop'.
import { driveNyheter, visAlleDriveNyheter, visNyeDriveNyheter } from '../../web/src/nyheter/drive';
// Logoen fra drive/merke/ (samme tegning som programikonet).
import logo from '../../merke/skjold-drive-ikon.svg';

type Status =
  | { tilstand: 'starter' | 'synkronisert' | 'pause' | 'utlogget' }
  | { tilstand: 'synker'; filer: number }
  | { tilstand: 'frakoblet' | 'feil'; melding: string };

type Visning = {
  innlogget: boolean;
  server: string;
  bruker: string;
  mappe: string;
  utelatt: string[];
  pause: boolean;
  enhet: string;
  opp_kbps: number;
  ned_kbps: number;
  autostart: boolean;
  status: Status | null;
  status_tekst: string;
};

type Konto = {
  name?: string;
  username?: string;
  email?: string;
  ring?: boolean;
  avatar_data?: string;
  used_bytes?: number;
  quota_bytes?: number | null;
};

type Mappe = { path: string; name: string };

const app = document.getElementById('app')!;
let visning: Visning | null = null;

// ---------- små hjelpere ----------

function el<K extends keyof HTMLElementTagNameMap>(tag: K, attr: Record<string, string> = {}, ...barn: (Node | string | null | undefined)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attr)) {
    if (k === 'class') e.className = v;
    else e.setAttribute(k, v);
  }
  for (const b of barn) if (b != null) e.append(b);
  return e;
}

// Skjold-kontomerket på «Logg inn med Skjold» (docs/logg-inn-med-skjold.md): fem stolper fra en felles topp.
const SKJOLD_MERKE = '<svg viewBox="0 0 169.12 117.65" aria-hidden="true" focusable="false"><rect x="0" width="22.06" height="58.82" rx="11.03" fill="currentColor"/><rect x="36.76" width="22.06" height="88.24" rx="11.03" fill="currentColor"/><rect class="skjold-midt" x="73.53" width="22.06" height="117.65" rx="11.03" fill="currentColor"/><rect x="110.29" width="22.06" height="88.24" rx="11.03" fill="currentColor"/><rect x="147.06" width="22.06" height="58.82" rx="11.03" fill="currentColor"/></svg>';

function knapp(tekst: string, klikk: () => void | Promise<void>, klasse = 'knapp'): HTMLButtonElement {
  const k = el('button', { class: klasse, type: 'button' }, tekst);
  k.addEventListener('click', async () => {
    k.disabled = true;
    try {
      await klikk();
    } finally {
      k.disabled = false;
    }
  });
  return k;
}

function feiltekst(e: unknown): string {
  return typeof e === 'string' ? e : e instanceof Error ? e.message : JSON.stringify(e);
}

export function bytes(n: number): string {
  const enheter = ['B', 'kB', 'MB', 'GB', 'TB'];
  let i = 0;
  while (n >= 1000 && i < enheter.length - 1) {
    n /= 1000;
    i++;
  }
  return `${n.toLocaleString('nb-NO', { maximumFractionDigits: i === 0 ? 0 : 1 })} ${enheter[i]}`;
}

function ordmerke(): HTMLElement {
  return el(
    'div',
    { class: 'ordmerke', role: 'heading', 'aria-label': 'Skjold Drive' },
    el('img', { class: 'logo', src: logo, alt: '', width: '28', height: '28' }),
    el('span', { class: 'skjold' }, 'SKJOLD'),
    el('span', { class: 'drive' }, 'Drive'),
  );
}

function statusPunkt(s: Status | null): string {
  if (!s) return 'gra';
  switch (s.tilstand) {
    case 'synkronisert':
      return 'gronn';
    case 'synker':
    case 'starter':
      return 'gull';
    case 'pause':
      return 'gra';
    default:
      return 'rod';
  }
}

// ---------- innlogging ----------

function visInnlogging(v: Visning) {
  app.replaceChildren();
  const feil = el('p', { class: 'feil', role: 'alert' });
  const server = el('input', { type: 'text', placeholder: 'drive.eksempel.no eller 192.168.1.20:8484', autocomplete: 'url', spellcheck: 'false' });
  server.value = v.server;
  const bruker = el('input', { type: 'text', placeholder: 'Brukernavn eller e-post', autocomplete: 'username', spellcheck: 'false' });
  bruker.value = v.bruker;
  const passord = el('input', { type: 'password', placeholder: 'Passord', autocomplete: 'current-password' });
  // Tofaktor: feltet vises når serveren ber om koden fra autentiseringsappen.
  const kode = el('input', { type: 'text', placeholder: '123456 eller en reservekode', autocomplete: 'one-time-code', inputmode: 'numeric', spellcheck: 'false', maxlength: '12' });
  const kodeFelt = el('label', {}, el('span', {}, 'Kode fra autentiseringsappen'), kode);
  kodeFelt.hidden = true;
  const loggInnSkjold = async (metode = '') => {
    feil.textContent = '';
    try {
      await invoke('logg_inn_skjold', { server: server.value, metode });
      feil.textContent = '';
      info.textContent = 'Fullfør innloggingen i nettleseren. Du kommer tilbake hit av deg selv.';
    } catch (e) {
      feil.textContent = feiltekst(e);
    }
  };
  const skjoldKnapp = knapp('Logg inn med Skjold', () => loggInnSkjold(), 'skjold-knapp');
  const valg = el('div', { class: 'fjord-valg' },
    knapp('Passkey', () => loggInnSkjold('passkey')),
    knapp('QR-kode', () => loggInnSkjold('qr')),
    knapp('Passord', () => loggInnSkjold('passord')),
    knapp('Glemt Skjold-passordet?', () => loggInnSkjold('reset')));
  skjoldKnapp.innerHTML = `${SKJOLD_MERKE}<span>Logg inn med Skjold</span>`;
  const info = el('p', { class: 'dempet' });

  const sjekk = async () => {
    if (!server.value.trim()) return;
    try {
      const r = await invoke<{ server: string; skjold: boolean }>('sjekk_server', { server: server.value });
      server.value = r.server;
      skjoldKnapp.hidden = valg.hidden = !r.skjold;
      feil.textContent = '';
    } catch (e) {
      feil.textContent = `Fant ingen Skjold Drive-server der. ${feiltekst(e)}`;
    }
  };
  server.addEventListener('change', sjekk);

  const skjema = el('form', { class: 'skjema' });
  skjema.append(
    el('label', {}, el('span', {}, 'Serveradresse'), server),
    skjoldKnapp, valg,
    el('div', { class: 'skjold-eller' }, 'eller med brukernavn og passord'),
    el('label', {}, el('span', {}, 'Brukernavn'), bruker),
    el('label', {}, el('span', {}, 'Passord'), passord),
    kodeFelt,
    el('button', { class: 'knapp hoved', type: 'submit' }, 'Logg inn'),
    feil,
    info,
  );
  skjema.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    feil.textContent = '';
    const k = skjema.querySelector<HTMLButtonElement>('button[type=submit]')!;
    k.disabled = true;
    try {
      await invoke('logg_inn', { server: server.value, bruker: bruker.value, passord: passord.value, kode: kodeFelt.hidden ? null : kode.value });
      await last();
    } catch (e) {
      const t = feiltekst(e);
      if (t.startsWith('tofaktor:')) {
        // Første gang: vis feltet uten feilmelding. Etterpå: feil kode.
        if (!kodeFelt.hidden) feil.textContent = t.slice('tofaktor:'.length);
        kodeFelt.hidden = false;
        kode.value = '';
        kode.focus();
      } else {
        feil.textContent = t;
      }
    } finally {
      k.disabled = false;
    }
  });

  app.append(
    el('header', { class: 'topp' }, ordmerke()),
    el('section', { class: 'kort velkommen' },
      el('h1', {}, 'Koble til Skjold Drive'),
      el('p', { class: 'dempet' }, 'Filene i Skjold Drive-mappen på denne maskinen holdes i synk med din egen server.'),
      skjema,
    ),
  );
  if (v.server) void sjekk();
  (v.server ? bruker : server).focus();
}

// ---------- innlogget ----------

async function visInnlogget(v: Visning) {
  app.replaceChildren();

  // Status
  const punkt = el('span', { class: `punkt ${statusPunkt(v.status)}` });
  const statusTekst = el('span', { class: 'statustekst' }, v.status_tekst || 'Starter …');
  const pauseKnapp = knapp(v.pause ? 'Fortsett' : 'Pause', async () => {
    await invoke('sett_pause', { pause: !visning!.pause });
    visning!.pause = !visning!.pause;
    pauseKnapp.textContent = visning!.pause ? 'Fortsett' : 'Pause';
  });
  const statusKort = el('section', { class: 'kort status' },
    el('div', { class: 'statuslinje' }, punkt, statusTekst),
    el('div', { class: 'knapper' }, knapp('Synk nå', () => invoke('synk_na')), pauseKnapp),
  );

  // Konto
  const kontoKort = el('section', { class: 'kort konto' }, el('p', { class: 'dempet' }, 'Henter kontoen …'));

  // Mappe
  const windows = navigator.userAgent.includes('Windows');
  const mappeSti = el('code', { class: 'sti' }, v.mappe);
  const mappeFeil = el('p', { class: 'feil' });
  const mappeKort = el('section', { class: 'kort' },
    el('h2', {}, windows ? 'Skjold Drive i Filutforsker' : 'Skjold Drive i Finder'),
    el('p', { class: 'dempet' }, 'Dra filer og mapper inn i synkmappen for å laste dem opp. Endringer og slettinger synkroniseres begge veier.'),
    el('p', { class: 'dempet' }, windows ? 'Høyreklikk på mappen og velg «Fest til Hurtigtilgang» for å ha den i sidemenyen.' : 'Dra mappen til Favoritter i sidepanelet for rask tilgang.'),
    windows ? el('p', { class: 'dempet' }, 'Høyreklikk på en fil eller mappe og velg «Behold alltid på denne enheten» eller «Frigjør plass». I Windows 11 kan valgene ligge under «Vis flere alternativer».') : null,
    mappeSti,
    el('div', { class: 'knapper' },
      knapp(windows ? 'Åpne i Filutforsker' : 'Vis i Finder', async () => {
        try {
          await invoke('apne_mappe');
          mappeFeil.textContent = '';
        } catch (e) {
          mappeFeil.textContent = feiltekst(e);
        }
      }),
      knapp('Endre …', async () => {
        const valgt = await open({ directory: true, multiple: false, defaultPath: v.mappe, title: 'Velg Skjold Drive-mappen' });
        if (typeof valgt !== 'string') return;
        try {
          await invoke('sett_mappe', { mappe: valgt });
          v.mappe = valgt;
          mappeSti.textContent = valgt;
          mappeFeil.textContent = '';
        } catch (e) {
          mappeFeil.textContent = feiltekst(e);
        }
      }),
    ),
    mappeFeil,
  );

  // Selektiv synk
  const liste = el('ul', { class: 'mapper' }, el('li', { class: 'dempet' }, 'Henter mappene …'));
  const utvalgInfo = el('p', { class: 'dempet' });
  const lagreUtvalg = knapp('Lagre utvalget', async () => {
    const av = [...liste.querySelectorAll<HTMLInputElement>('input[type=checkbox]')].filter((c) => !c.checked).map((c) => c.value);
    try {
      await invoke('sett_utvalg', { utelatt: av });
      visning!.utelatt = av;
      utvalgInfo.textContent = av.length ? 'Lagret. Mapper du valgte bort, fjernes fra maskinen, men blir liggende på serveren.' : 'Lagret. Alle mapper synkes.';
    } catch (e) {
      utvalgInfo.textContent = feiltekst(e);
    }
  });
  lagreUtvalg.hidden = true;
  const utvalgKort = el('section', { class: 'kort' },
    el('h2', {}, 'Mapper som synkes'),
    el('p', { class: 'dempet' }, 'Velg bort mapper du ikke trenger på denne maskinen. Nye mapper på toppnivå synkes av seg selv.'),
    liste,
    el('div', { class: 'knapper' }, lagreUtvalg),
    utvalgInfo,
  );

  // Valg
  const autostart = el('input', { type: 'checkbox' });
  autostart.checked = v.autostart;
  autostart.addEventListener('change', () => invoke('sett_autostart', { pa: autostart.checked }).catch(() => (autostart.checked = !autostart.checked)));
  const opp = el('input', { type: 'number', min: '0', step: '100', inputmode: 'numeric' });
  const ned = el('input', { type: 'number', min: '0', step: '100', inputmode: 'numeric' });
  opp.value = String(v.opp_kbps);
  ned.value = String(v.ned_kbps);
  const lagreFart = () => invoke('sett_bandbredde', { oppKbps: Math.max(0, Number(opp.value) || 0), nedKbps: Math.max(0, Number(ned.value) || 0) });
  opp.addEventListener('change', lagreFart);
  ned.addEventListener('change', lagreFart);
  const valgKort = el('section', { class: 'kort' },
    el('h2', {}, 'Valg'),
    el('label', { class: 'bryter' }, autostart, el('span', {}, 'Start Skjold Drive når jeg logger inn')),
    el('div', { class: 'fart' },
      el('label', {}, el('span', {}, 'Opplasting (KB/s)'), opp),
      el('label', {}, el('span', {}, 'Nedlasting (KB/s)'), ned),
    ),
    el('p', { class: 'dempet' }, '0 betyr ingen grense.'),
    el('p', { class: 'dempet liten' }, `Denne maskinen heter «${v.enhet}» i konfliktkopier.`),
    el('div', { class: 'knapper' }, knapp('Hva er nytt', () => visAlleDriveNyheter('desktop'))),
  );

  app.append(el('header', { class: 'topp' }, ordmerke()), kontoKort, statusKort, mappeKort, utvalgKort, valgKort);

  void fyllKonto(kontoKort, v);
  void fyllMapper(liste, lagreUtvalg, v);
  // Etter en oppdatering: nyhetene som ikke er sett, én gang, når vinduet viser kontoen (aldri under innloggingen).
  if (!nyheterVist) {
    nyheterVist = true;
    setTimeout(() => visNyeDriveNyheter('desktop'), 500);
  }
}
let nyheterVist = false;

async function fyllKonto(kort: HTMLElement, v: Visning) {
  try {
    const k = await invoke<Konto>('konto');
    const navn = k.name || k.username || v.bruker;
    const brukt = k.used_bytes ?? 0;
    const kvote = k.quota_bytes ?? null;
    const andel = kvote ? Math.min(1, brukt / kvote) : 0;
    const maaler = el('div', { class: 'maaler' }, el('div', { class: 'fyll' }));
    (maaler.firstChild as HTMLElement).style.width = `${(andel * 100).toFixed(1)}%`;
    if (andel > 0.9) maaler.classList.add('nesten-full');
    const bg = getComputedStyle(document.documentElement).getPropertyValue('--kort').trim() || '#141415';
    kort.replaceChildren(
      el('div', { class: 'konto-topp' },
        profilbilde({ px: 56, navn, bilde: k.avatar_data, ring: k.ring === true, bakgrunn: bg }),
        el('div', { class: 'konto-navn' },
          el('strong', {}, navn),
          el('span', { class: 'dempet' }, k.email || k.username || ''),
          el('code', { class: 'server' }, v.server.replace(/^https?:\/\//, '')),
        ),
        knapp('Logg ut', async () => {
          await invoke('logg_ut');
          await last();
        }, 'knapp stille'),
      ),
      el('div', { class: 'lagring' },
        el('div', { class: 'lagring-tekst' },
          el('span', {}, 'Lagring'),
          el('span', { class: 'mono' }, kvote ? `${bytes(brukt)} av ${bytes(kvote)}` : `${bytes(brukt)} brukt`),
        ),
        maaler,
      ),
      el('div', { class: 'knapper' }, knapp('Åpne Drive på nett', () => invoke('apne_nett'), 'knapp stille')),
    );
  } catch (e) {
    kort.replaceChildren(el('p', { class: 'feil' }, `Fikk ikke hentet kontoen. ${feiltekst(e)}`));
  }
}

async function fyllMapper(liste: HTMLElement, lagre: HTMLElement, v: Visning) {
  try {
    const mapper = await invoke<Mappe[]>('mapper', { sti: '/' });
    // Mapper som er valgt bort, men ikke finnes lenger, vises også, så de kan velges inn igjen.
    const alle = new Map(mapper.map((m) => [m.path, m.name]));
    for (const u of v.utelatt) if (!alle.has(u)) alle.set(u, u.replace(/^\//, ''));
    if (alle.size === 0) {
      liste.replaceChildren(el('li', { class: 'dempet' }, 'Ingen mapper på serveren ennå.'));
      return;
    }
    liste.replaceChildren(
      ...[...alle.entries()]
        .sort((a, b) => a[1].localeCompare(b[1], 'nb'))
        .map(([sti, navn]) => {
          const c = el('input', { type: 'checkbox', value: sti });
          c.checked = !v.utelatt.includes(sti);
          c.addEventListener('change', () => (lagre.hidden = false));
          return el('li', {}, el('label', { class: 'bryter' }, c, el('span', {}, navn)));
        }),
    );
  } catch (e) {
    liste.replaceChildren(el('li', { class: 'feil' }, `Fikk ikke hentet mappene. ${feiltekst(e)}`));
  }
}

function oppdateringskort() {
  const versjon = el('p', { class: 'dempet liten' });
  void getVersion().then(v => { versjon.textContent = 'Installert versjon ' + v; });
  const status = el('p', { class: 'dempet', role: 'status' });
  const handling = el('div', { class: 'knapper' });
  const sjekk = knapp('Se etter oppdateringer', async () => {
    handling.replaceChildren(sjekk);
    status.textContent = 'Ser etter nye versjoner …';
    try {
      const ny = await invoke<string | null>('oppdater', { installer: null });
      if (!ny) {
        status.textContent = 'Du har nyeste versjon.';
        return;
      }
      status.textContent = 'Versjon ' + ny + ' er klar. Drive starter på nytt etter installasjon.';
      handling.replaceChildren(knapp('Installer ' + ny, async () => {
        status.textContent = 'Laster ned og kontrollerer signaturen …';
        try {
          const svar = await invoke<string | null>('oppdater', { installer: ny });
          status.textContent = svar ? 'Installasjonen starter …' : 'Du har nyeste versjon.';
        } catch (e) {
          status.textContent = feiltekst(e);
        }
        handling.replaceChildren(sjekk);
      }));
    } catch (e) {
      status.textContent = feiltekst(e);
    }
  });
  handling.append(sjekk);
  return el('section', { class: 'kort' }, el('h2', {}, 'Oppdateringer'), versjon, handling, status);
}

// ---------- oppstart ----------

async function last() {
  visning = await invoke<Visning>('hent_tilstand');
  // Logget inn fra før da vinduet åpnet = en oppdatering. Ellers regnes alle nyhetene som sett (se nyheter.ts).
  driveNyheter.start(visning.innlogget);
  if (visning.innlogget) await visInnlogget(visning);
  else visInnlogging(visning);
  if (navigator.userAgent.includes('Windows')) app.append(oppdateringskort());
}

void listen<{ status: Status; tekst: string }>('status', (ev) => {
  if (visning) {
    visning.status = ev.payload.status;
    visning.status_tekst = ev.payload.tekst;
  }
  const t = document.querySelector('.statustekst');
  const p = document.querySelector('.punkt');
  if (t) t.textContent = ev.payload.tekst;
  if (p) p.className = `punkt ${statusPunkt(ev.payload.status)}`;
  if (ev.payload.status.tilstand === 'utlogget' && visning?.innlogget) void last();
});
void listen('innlogget', () => void last());
void listen<string>('innlogging_feil', (ev) => {
  const f = document.querySelector('.feil');
  if (f) f.textContent = ev.payload;
});

void last();
