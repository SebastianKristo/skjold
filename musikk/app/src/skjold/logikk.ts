// Skjold-fanen: ren logikk uten React Native, så den kan testes i Node (test/skjoldLogikk.test.ts).
// Enhetene har et HTTP-API på port 8765 (pi/ki_amp_daemon.py, docs/api/openapi.yaml). Det er åpent på hjemmenettet,
// uten paring eller token, slik Skjold-appen også bruker det (DeviceLink i skjold/ios/Skjold/Services.swift).

export const SKJOLD_PORT = 8765;

/** Oppsett-nettet en ny enhet lager når den ikke har nett (pi/skjold_setupnet.py). */
export const OPPSETT_VERT = `10.42.0.1:${SKJOLD_PORT}`;
export const OPPSETT_PASSORD = 'skjoldoppsett';
export const erOppsettNett = (ssid: string) => /^Skjold-oppsett-/i.test(ssid.trim());

/**
 * «192.168.1.20», «skjold.local», «http://192.168.1.20:8765/» eller «[fe80::1]» → «vert:port».
 * null når det ikke ser ut som en adresse.
 */
export function normVert(s: string): string | null {
  let h = s.trim();
  if (!h) return null;
  const skjema = /^([a-z][a-z0-9+.-]*):\/\//i.exec(h);
  if (skjema) {
    if (!/^https?$/i.test(skjema[1])) return null;
    h = h.slice(skjema[0].length);
  }
  h = h.split(/[/?#]/)[0];
  if (!h) return null;
  // IPv6 uten klammer (fra mDNS): legg på klammer.
  if (!h.startsWith('[') && (h.match(/:/g) ?? []).length > 1) h = `[${h}]`;
  const ipv6 = /^\[[0-9a-f:.%a-z]+\](:\d{1,5})?$/i.exec(h);
  if (ipv6) return ipv6[1] ? h : `${h}:${SKJOLD_PORT}`;
  if (!/^[a-z0-9.-]+(:\d{1,5})?$/i.test(h)) return null;
  return h.includes(':') ? h : `${h}:${SKJOLD_PORT}`;
}

/** Full adresse til et kall på enheten. */
export const enhetUrl = (vert: string, sti: string) => `http://${vert}${sti.startsWith('/') ? sti : `/${sti}`}`;

/** Bare verten (uten port), f.eks. for å bytte ut 127.0.0.1 i lyrion_server. */
export const vertUtenPort = (vert: string) => (vert.startsWith('[') ? vert.slice(0, vert.indexOf(']') + 1) : vert.split(':')[0]);

// ── Status ────────────────────────────────────────────────────────────────────────────────────────

export type EnhetStatus = {
  id: string;
  navn: string;
  produkt: string;
  pa: boolean;
  spiller: boolean;
  volum: number;
  demp: boolean;
  kilde: string;
  kilder: string[];
  tittel: string;
  artist: string;
  album: string;
  posisjon?: number;
  varighet?: number;
  kanSpole?: boolean;
  /** Absolutt adresse til omslaget, eller tom. */
  omslag: string;
  /** «host:port» for Lyrion JSON-RPC, med enhetens egen adresse i stedet for 127.0.0.1. */
  lyrionServer: string;
  lyrionSpiller: string;
  starterPaNytt: boolean;
};

type Obj = Record<string, unknown>;
const obj = (x: unknown): Obj => (x && typeof x === 'object' && !Array.isArray(x) ? (x as Obj) : {});
const tekst = (x: unknown) => (typeof x === 'string' ? x : typeof x === 'number' ? String(x) : '');
const tall = (x: unknown, d = 0) => (typeof x === 'number' && Number.isFinite(x) ? x : typeof x === 'string' && x.trim() && Number.isFinite(Number(x)) ? Number(x) : d);
const sann = (x: unknown) => x === true || x === 1 || x === '1';

/** GET /api/status → det Skjold-fanen trenger. `vert` er adressen svaret kom fra. */
export function tolkStatus(j: unknown, vert: string): EnhetStatus {
  const s = obj(j);
  const omslag = tekst(s.cover_url);
  let lyrion = tekst(s.lyrion_server);
  if (/^(127\.0\.0\.1|localhost):\d+$/.test(lyrion)) lyrion = `${vertUtenPort(vert)}:${lyrion.split(':').pop()}`;
  const volum = tall(s.eff_volume, tall(s.volume));
  return {
    id: tekst(s.id),
    navn: tekst(s.name) || 'Skjold',
    produkt: tekst(s.product),
    pa: s.power === undefined ? true : sann(s.power),
    spiller: sann(s.playing),
    volum: Math.max(0, Math.min(100, Math.round(volum))),
    demp: sann(s.mute),
    kilde: tekst(s.input),
    kilder: Array.isArray(s.inputs) ? s.inputs.map(tekst).filter(Boolean) : [],
    tittel: tekst(s.title),
    artist: tekst(s.artist),
    album: tekst(s.album),
    posisjon: Math.max(0, tall(s.position)),
    varighet: Math.max(0, tall(s.duration)),
    kanSpole: tall(s.duration) > 0 && (s.source === 'plex' || s.input === 'radio'),
    omslag: !omslag ? '' : /^https?:\/\//i.test(omslag) ? omslag : enhetUrl(vert, omslag),
    lyrionServer: lyrion,
    lyrionSpiller: tekst(s.lyrion_player).toLowerCase(),
    starterPaNytt: sann(s.rebooting),
  };
}

const KILDE_NAVN: Record<string, string> = {
  airplay: 'AirPlay', bt: 'Blåtann', aux: 'AUX', aux2: 'AUX 2', usb: 'USB', radio: 'Radio', spotify: 'Spotify Connect',
  plex: 'Plex', roon: 'Roon',
};
export const kildeNavn = (k: string) => KILDE_NAVN[k] ?? (k ? k[0].toUpperCase() + k.slice(1) : 'Ingen kilde');

/** Én linje om hva som spiller: «Tittel – Artist · AirPlay», eller bare kilden. */
export function spillerNa(s: Pick<EnhetStatus, 'pa' | 'tittel' | 'artist' | 'kilde' | 'spiller'>): string {
  if (!s.pa) return 'Standby';
  const sang = [s.tittel, s.artist].filter(Boolean).join(' – ');
  const kilde = kildeNavn(s.kilde);
  if (!sang) return s.spiller ? kilde : `${kilde} · stille`;
  return `${sang} · ${kilde}`;
}

// ── Enheter appen husker ─────────────────────────────────────────────────────────────────────────

/** En enhet appen husker (lagret på telefonen), så den vises selv om mDNS ikke svarer. */
export type Husket = { vert: string; navn: string; produkt?: string; id?: string; sist: number };

export const MAKS_HUSKET = 30;

export function tolkHusket(raw: string | null): Husket[] {
  if (!raw) return [];
  try {
    const a = JSON.parse(raw);
    if (!Array.isArray(a)) return [];
    return a
      .map((x) => obj(x))
      .filter((x) => typeof x.vert === 'string' && normVert(x.vert as string))
      .map((x) => ({ vert: normVert(x.vert as string)!, navn: tekst(x.navn) || 'Skjold', produkt: tekst(x.produkt) || undefined, id: tekst(x.id) || undefined, sist: tall(x.sist) }));
  } catch {
    return [];
  }
}

/** Legg til eller oppdater (samme id, ellers samme adresse). Nyeste først. */
export function husk(liste: Husket[], ny: Husket): Husket[] {
  const rest = liste.filter((h) => !(h.vert === ny.vert || (ny.id && h.id === ny.id)));
  return [ny, ...rest].slice(0, MAKS_HUSKET);
}

export const glem = (liste: Husket[], vert: string) => liste.filter((h) => h.vert !== vert);

/** En enhet funnet med mDNS (_kipultamp._tcp). TXT-feltene har id, product og name. */
export type Funnet = { vert: string; navn: string; produkt?: string; id?: string };

export type Rad = { vert: string; navn: string; produkt?: string; id?: string; funnet: boolean; husket: boolean };

/**
 * Lista i Skjold-fanen: det appen fant på nettet nå, og det den husker. Samme enhet (samme id, ellers samme
 * adresse) står én gang. Funnet først, så huskede, begge i navnerekkefølge.
 */
export function slaSammen(funnet: Funnet[], husket: Husket[]): Rad[] {
  const ut: Rad[] = [];
  for (const f of funnet) {
    if (ut.some((r) => r.vert === f.vert || (f.id && r.id === f.id))) continue;
    const h = husket.find((x) => (f.id && x.id === f.id) || x.vert === f.vert);
    ut.push({ vert: f.vert, navn: f.navn || h?.navn || 'Skjold', produkt: f.produkt || h?.produkt, id: f.id || h?.id, funnet: true, husket: Boolean(h) });
  }
  for (const h of husket) {
    if (ut.some((r) => r.vert === h.vert || (h.id && r.id === h.id))) continue;
    ut.push({ vert: h.vert, navn: h.navn, produkt: h.produkt, id: h.id, funnet: false, husket: true });
  }
  const navn = (a: Rad, b: Rad) => a.navn.localeCompare(b.navn, 'nb');
  return [...ut.filter((r) => r.funnet).sort(navn), ...ut.filter((r) => !r.funnet).sort(navn)];
}

// ── QR-kode og adresse ───────────────────────────────────────────────────────────────────────────

export type Qr = { type: 'adresse'; vert: string } | { type: 'wifi'; ssid: string; passord: string };

/**
 * Teksten fra QR-koden på skjermen til enheten: en adresse (http://192.168.1.20:8765) eller Wi-Fi-koden til
 * oppsett-nettet («WIFI:T:WPA;S:Skjold-oppsett-AB12;P:skjoldoppsett;;»).
 */
export function tolkQr(s: string): Qr | null {
  const t = s.trim();
  if (/^WIFI:/i.test(t)) {
    const felt: Record<string, string> = {};
    // Felt skilles med «;», og \ foran spesialtegn.
    let i = 5;
    while (i < t.length) {
      const kolon = t.indexOf(':', i);
      if (kolon < 0) break;
      const nokkel = t.slice(i, kolon).toUpperCase();
      let v = '';
      let j = kolon + 1;
      for (; j < t.length && t[j] !== ';'; j++) {
        if (t[j] === '\\' && j + 1 < t.length) j++;
        v += t[j];
      }
      if (nokkel) felt[nokkel] = v;
      i = j + 1;
      if (t[i] === ';') break;
    }
    return felt.S ? { type: 'wifi', ssid: felt.S, passord: felt.P ?? '' } : null;
  }
  const vert = normVert(t);
  return vert ? { type: 'adresse', vert } : null;
}

// ── Lyd: EQ per kilde (samme som Skjold-appen, SkjoldData.swift) ──────────────────────────────────

export const EQ_BAND = [
  { hz: '60 Hz', navn: 'Dypbass' },
  { hz: '250 Hz', navn: 'Bass' },
  { hz: '1 kHz', navn: 'Mellomtone' },
  { hz: '4 kHz', navn: 'Presens' },
  { hz: '12 kHz', navn: 'Luft' },
];
export const EQ_MAKS = 12;
export const EQ_FORVALG: [string, number[]][] = [
  ['Flat', [0, 0, 0, 0, 0]], ['Bass+', [5, 2, 0, 0, 1]], ['Vokal', [-2, -1, 2, 3, 1]], ['Kveld', [2, 1, 0, -2, -3]],
  ['Podkast', [-5, -1, 3, 3, -2]], ['Klassisk', [1, 0, 0, 1, 2]], ['Rock', [4, 1, -2, 2, 3]], ['Pop', [2, 0, 1, 2, 2]],
  ['Elektronisk', [6, 1, -1, 1, 3]], ['Hip-hop', [6, 3, -1, 1, 1]], ['Jazz', [2, 1, -1, 1, 2]], ['Akustisk', [1, 2, 0, 2, 2]],
  ['Små høyttalere', [-4, 2, 1, 1, 0]], ['Lavt volum', [4, 1, -1, 1, 3]],
];
/** Kildene som har egen EQ (nøklene i settings.eq på enheten). */
export const EQ_KILDER: [string, string][] = [['air', 'AirPlay'], ['bt', 'Blåtann'], ['radio', 'Radio'], ['aux', 'AUX'], ['usb', 'USB'], ['hp', 'Hodetelefoner']];
const EQ_STANDARD: Record<string, number> = { air: 0, bt: 1, radio: 2, aux: 0, usb: 0, hp: 3 };

export type EqProfil = { preset: number; eq: number[]; loud: boolean };

const klem = (v: number) => Math.max(-EQ_MAKS, Math.min(EQ_MAKS, Math.round(v)));

/** EQ-profilen for en kilde fra GET /api/settings (svaret kan ha innstillingene under «settings»). */
export function eqProfil(innstillinger: unknown, kilde: string): EqProfil {
  const o = obj(innstillinger);
  const s = o.settings && typeof o.settings === 'object' ? obj(o.settings) : o;
  const p = obj(obj(s.eq)[kilde]);
  const std = EQ_STANDARD[kilde] ?? 0;
  const preset = Number.isInteger(p.preset) ? (p.preset as number) : std;
  const eq = Array.isArray(p.eq) && p.eq.length === 5 ? p.eq.map((x) => klem(tall(x))) : [...(EQ_FORVALG[preset]?.[1] ?? EQ_FORVALG[0][1])];
  return { preset, eq, loud: typeof p.loud === 'boolean' ? p.loud : kilde !== 'hp' };
}

export const forvalgNavn = (preset: number) => EQ_FORVALG[preset]?.[0] ?? 'Egendefinert';

export const velgForvalg = (p: EqProfil, i: number): EqProfil => ({ ...p, preset: i, eq: [...(EQ_FORVALG[i]?.[1] ?? EQ_FORVALG[0][1])] });

/** Endre ett bånd: profilen blir «Egendefinert» (preset −1), som i Skjold-appen. */
export function settBand(p: EqProfil, band: number, db: number): EqProfil {
  const eq = p.eq.length === 5 ? [...p.eq] : [0, 0, 0, 0, 0];
  if (band < 0 || band > 4) return p;
  eq[band] = klem(db);
  return { ...p, eq, preset: -1 };
}

/** Kroppen til POST /api/settings for en EQ-endring. */
export const eqKropp = (kilde: string, p: EqProfil) => ({ eq: { [kilde]: { preset: p.preset, eq: p.eq, loud: p.loud } } });

// ── Navn og rom ──────────────────────────────────────────────────────────────────────────────────

export const ROM_FORSLAG = ['Stue', 'Kjøkken', 'Soverom', 'Kontor', 'Barnerom', 'Bad', 'Gang', 'Verksted'];

/** Som enheten selv gjør (effective_name): ingen kontrolltegn, «"\/;», og maks 32 tegn. */
export const rensNavn = (s: string) => s.replace(/[\x00-\x1f"\\/;]/g, '').trim().slice(0, 32);

// ── Wi-Fi ────────────────────────────────────────────────────────────────────────────────────────

export type Nett = { ssid: string; signal: number; sikkerhet: 'open' | 'wpa2' | 'wpa3'; aktiv: boolean };

/** GET /api/wifi → nettene enheten ser, uten oppsett-nettet og uten dubletter. */
export function tolkWifi(j: unknown): Nett[] {
  const n = obj(j).networks;
  if (!Array.isArray(n)) return [];
  const ut: Nett[] = [];
  for (const x of n.map(obj)) {
    const ssid = tekst(x.ssid);
    if (!ssid || erOppsettNett(ssid) || ut.some((u) => u.ssid === ssid)) continue;
    const sik = tekst(x.security);
    ut.push({ ssid, signal: tall(x.signal), sikkerhet: sik === 'open' || sik === 'wpa3' ? sik : 'wpa2', aktiv: sann(x.active) });
  }
  return ut;
}

/** Enheten godtar passord på 8–63 tegn, eller ingen for åpne nett. */
export function wifiFeil(ssid: string, passord: string, apent: boolean): string | null {
  if (!ssid.trim()) return 'Velg et nett eller skriv navnet.';
  if (ssid.trim().length > 32) return 'Navnet på nettet kan ha maks 32 tegn.';
  if (apent) return null;
  if (passord.length < 8 || passord.length > 63) return 'Passordet må ha 8–63 tegn.';
  return null;
}

// ── Programvare ──────────────────────────────────────────────────────────────────────────────────

export type Oppdatering = { kanal: string; na: string; nyeste: string; tilgjengelig: boolean; kjorer: boolean; resultat: string; logg: string[]; kan: boolean; feil: string };

/** GET /api/update → {current, latest, available, running, result, log[], can_update}. */
export function tolkOppdatering(j: unknown): Oppdatering {
  const o = obj(j);
  return {
    kanal: o.demo === true ? 'Demo' : o.channel === 'beta' ? 'Beta' : o.channel === 'stabil' ? 'Stabil' : '',
    na: tekst(o.current) || tekst(o.version),
    nyeste: tekst(o.latest),
    tilgjengelig: sann(o.available),
    kjorer: sann(o.running),
    resultat: tekst(o.result),
    logg: Array.isArray(o.log) ? o.log.map(tekst).filter(Boolean) : [],
    kan: sann(o.can_update),
    feil: tekst(o.error),
  };
}

export function oppdateringTekst(u: Oppdatering): string {
  if (u.kjorer) return 'Oppdaterer …';
  if (u.feil) return u.feil;
  if (u.tilgjengelig && u.nyeste) return `${u.na || 'Ukjent versjon'} → ${u.nyeste} er klar`;
  if (!u.na) return 'Ukjent versjon';
  return u.nyeste ? `${u.na} · nyeste versjon` : `${u.na} · ikke sjekket`;
}

// ── Grupper (Lyrion-synk, som rommene i Skjold-appen) ────────────────────────────────────────────

export type Gruppe = { medlemmer: string[] };

/** Lyrion «syncgroups ?» → grupper med spiller-id-er (små bokstaver). */
export function tolkSynkGrupper(j: unknown): Gruppe[] {
  const loop = obj(j).syncgroups_loop;
  if (!Array.isArray(loop)) return [];
  return loop
    .map((g) => tekst(obj(g).sync_members).split(',').map((x) => x.trim().toLowerCase()).filter(Boolean))
    .filter((m) => m.length > 1)
    .map((medlemmer) => ({ medlemmer }));
}

/**
 * Lyrion-kommandoene som gir `onsket` (spillerne som skal spille sammen, lederen først) ut fra gruppene nå:
 * de som er med i en annen gruppe, går ut først («sync -»), så legger lederen til de andre («sync <id>»).
 */
export function synkKommandoer(na: Gruppe[], onsket: string[]): [string, string[]][] {
  const vil = onsket.map((x) => x.toLowerCase());
  const [leder, ...andre] = vil;
  if (!leder) return [];
  const ut: [string, string[]][] = [];
  const gruppeAv = (id: string) => na.find((g) => g.medlemmer.includes(id));
  const sammeGruppe = (a: string, b: string) => { const g = gruppeAv(a); return Boolean(g && g.medlemmer.includes(b)); };
  // Lederen ut av en gruppe der det er andre enn de ønskede.
  const lg = gruppeAv(leder);
  const lederForlot = Boolean(lg && lg.medlemmer.some((m) => !vil.includes(m)));
  if (lederForlot) ut.push([leder, ['sync', '-']]);
  for (const id of andre) {
    if (!lederForlot && sammeGruppe(leder, id)) continue;
    if (gruppeAv(id) && id !== leder) ut.push([id, ['sync', '-']]);
    ut.push([leder, ['sync', id]]);
  }
  return ut;
}

/** Ta én spiller ut av gruppen sin. */
export const forlatGruppe = (id: string): [string, string[]] => [id.toLowerCase(), ['sync', '-']];

// ── Oppsett ──────────────────────────────────────────────────────────────────────────────────────

export const OPPSETT_STEG = ['finn', 'wifi', 'navn', 'sky', 'test', 'programvare', 'klar'] as const;
export type OppsettSteg = typeof OPPSETT_STEG[number];
export const stegNummer = (s: OppsettSteg) => OPPSETT_STEG.indexOf(s) + 1;
export const nesteSteg = (s: OppsettSteg): OppsettSteg | null => OPPSETT_STEG[OPPSETT_STEG.indexOf(s) + 1] ?? null;
export const forrigeSteg = (s: OppsettSteg): OppsettSteg | null => OPPSETT_STEG[OPPSETT_STEG.indexOf(s) - 1] ?? null;

/** GET /api/settings → er enheten satt opp før? */
export function erSattOpp(innstillinger: unknown): boolean {
  const o = obj(innstillinger);
  const s = o.settings && typeof o.settings === 'object' ? obj(o.settings) : o;
  return sann(s.setupDone);
}

export function skyStatus(data: unknown) {
  const s = obj(data);
  if (typeof s.koblet !== 'boolean') return null;
  return { koblet: s.koblet, sted: tekst(s.stedNavn), tilkoblet: s.tilkoblet === true };
}
export const gyldigKode = (kode: string) => /^[A-Z0-9]{6}$/.test(kode);

// Ikke velg en annen enhet etter et nettbytte. Eldre enheter uten ID må velges manuelt.
export function riktigEnhet(id: string | undefined, funnet: string | undefined, vert: string) {
  return vert !== OPPSETT_VERT && (!id || id === funnet);
}

export function kabelStatus(data: unknown) {
  const s = obj(data);
  if (s.ethernet === null) return 'utenPort';
  if (tekst(obj(s.ethernet).state).startsWith('connected')) return 'koblet';
  if (s.active === true && s.ethernet) return 'venter';
  return 'ukjent';
}

// Et kameratreff må være en enhetsadresse eller et oppsettnett, aldri en konto- eller påloggingslenke.
export function skannetEnhet(data: string): Qr | null {
  const tekst = data.trim();
  if (tekst.length > 1024 || /[\u0000-\u001f]/.test(tekst)) return null;
  const qr = tolkQr(tekst);
  if (!qr) return null;
  if (qr.type === 'wifi') return erOppsettNett(qr.ssid) ? qr : null;
  const adresse = tekst.replace(/^https?:\/\//i, '').replace(/(?:\/api\/status)?\/?$/, '');
  if (/[/?#@]/.test(adresse) || !/[.:]/.test(adresse)) return null;
  const port = Number(qr.vert.slice(qr.vert.lastIndexOf(':') + 1));
  return port > 0 && port <= 65535 ? qr : null;
}

// Samme fire tegn som ssid_for i pi/skjold_setupnet.py.
export function sjekkOppsett(id: string, ssid: string) {
  const kode = id.replace(/[^a-z0-9]/gi, '').slice(-4).toUpperCase();
  return !!kode && ssid === 'Skjold-oppsett-' + kode;
}

// Cloud-utganger har ingen lokal adresse. Bruk kun stabil enhets-ID ved sammenslåing,
// slik at to rom med samme navn i forskjellige hjem fortsatt vises.
export function fordelRom<L extends { id?: string; status?: unknown; kobler?: boolean },
  S extends { id: string; kind: string; connected: boolean; tilgjengelig?: boolean }>(lokale: L[], utganger: S[]) {
  const sky = utganger.filter(o => o.kind === 'skjold' && o.id.startsWith('sky:') && o.id.length > 4);
  const viaSky = sky.filter(o => {
    const rom = lokale.find(r => r.id === o.id.slice(4));
    return !rom || (!rom.status && !rom.kobler && o.connected && o.tilgjengelig !== false);
  });
  return { lokale: lokale.filter(r => !r.id || !viaSky.some(o => o.id === 'sky:' + r.id)), viaSky };
}
