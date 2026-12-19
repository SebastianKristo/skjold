// Innstillingsmodell for Skjold S1 – portert fra skjold/design/felles/skjold_settings.js.
// Nøklene er de samme som /api/settings på forsterkeren bruker.

export type EqSource = 'air' | 'bt' | 'radio' | 'aux' | 'usb' | 'hp';
export interface EqProfile { preset: number; eq: number[]; loud: boolean }
export type EqProfiles = Record<EqSource, EqProfile>;

export interface Settings {
  bass: number; treb: number; bal: number;
  vstart: number; vmax: number; perIn: boolean; hpOwn: boolean;
  /** S1: hvilken UCA202 hodetelefonene står i (0 = AUX 1, 1 = AUX 2). */
  hpDev: number;
  /** Høyttalernivå: fast demping 0, −6, −12, −18, −24 dB (forsterkere med høy fast gain). */
  spkTrim: number; spkMax: number;
  lvlAux: number; lvlUsb: number;
  name: number; nameCustom: string; nAux1: string; nAux2: string; nUsb1: string; nUsb2: string;
  hold: number;
  voice: boolean; lang: number; vv: number;
  dim: number; off: number; clock: boolean; clockStyle: number; saver: number; led: number;
  /** LED-ringer: opplevd lysstyrke 0–100 % (daemonen bruker gamma 2,2). «led» holdes i takt av daemonen. */
  ledLevel: number;
  /** LED-modus: 'press' = lyser ved trykk og toner ut, 'always' = aktiv kilde lyser, 'off' = av. */
  ledMode: LedMode;
  auto: number; wake: boolean; spEn: boolean; upnpEn: boolean; castEn: boolean; ytmEn: boolean; ndEn: boolean; ytmUser: string; ytmCookie: string; ndUrl: string; ndUser: string; ndPass: string; plexEn: boolean; plexUrl: string; plexToken: string; maEn: boolean; maUrl: string; maToken: string; podmeEmail: string; podmePass: string; yubalUrl: string; yubalAuto: boolean; yubalAlbum: boolean; esphomeKey: string; navSkjul: string[];
  /** Skjold Touch-skjermen: rolle, lydutgang, standby etter, standby-visning, nattmodus. */
  tRole: number; tOut: number; tStandby: number; tIdle: number; tNight: boolean; tTips: boolean;
  tStart: number; tBell: number; tKal: boolean; tNav: number; tLyd: number; /** trykkelyder i steg på 10 % (0–10), −1 = bruk tLyd (eldre Av/Lav/Middels) */ tLydP: number; tNightMode: number; tNStart: number; tNEnd: number; tVoice: boolean; tWake: number; tMic: boolean; tBright: number;
  dblPower: number; nightLight: boolean;
  /** Node/Core: lydutgang (indeks i OUT_LIST). 3 = I²S/som installert. USB-lydkort (UCA222/UCA202) finnes automatisk. */
  out: number;
  updChannel: number; updAuto: boolean;
  setupDone: boolean;
  /** Hjemskjermen: rekkefølge og synlighet per seksjon (lib/homelayout.ts) – per enhet, synkes til appene. */
  homeLayout: { id: string; visible: boolean }[];
  eq: EqProfiles;
}

export type LedMode = 'press' | 'always' | 'off';
export const LED_MODES: LedMode[] = ['press', 'always', 'off'];
export const LED_MODE_NAMES = ['Ved trykk', 'Alltid', 'Av'];

export const EQ_NAMES = ['Dypbass', 'Bass', 'Mellomtone', 'Presens', 'Luft'];
export const EQ_HZ = ['60 Hz', '250 Hz', '1 kHz', '4 kHz', '12 kHz'];
export const EQ_DESC = ['Trommer, bassgitar og dunk. Mye her kan gi rumling.', 'Fylde og varme. For mye gjør lyden grøtete.', 'Stemmer og de fleste instrumenter.', 'Klarhet i tale og vokal. For mye blir skarpt.', 'Cymbaler, glans og romfølelse.'];
export const NAMES = ['Skjold S1', 'Stue', 'Kontor', 'Soverom'];
export const LANGS = ['Norsk', 'English', 'Svenska', 'Dansk'];

export const EQ = {
  bands: ['60', '250', '1k', '4k', '12k'],
  presets: [
    ['Flat', [0, 0, 0, 0, 0]], ['Bass+', [5, 2, 0, 0, 1]], ['Vokal', [-2, -1, 2, 3, 1]],
    ['Kveld', [2, 1, 0, -2, -3]], ['Podkast', [-5, -1, 3, 3, -2]], ['Klassisk', [1, 0, 0, 1, 2]],
    ['Rock', [4, 1, -2, 2, 3]], ['Pop', [2, 0, 1, 2, 2]], ['Elektronisk', [6, 1, -1, 1, 3]],
    ['Hip-hop', [6, 3, -1, 1, 1]], ['Jazz', [2, 1, -1, 1, 2]], ['Akustisk', [1, 2, 0, 2, 2]],
    ['Små høyttalere', [-4, 2, 1, 1, 0]], ['Lavt volum', [4, 1, -1, 1, 3]]
  ] as [string, number[]][],
  sources: [['air', 'AirPlay'], ['bt', 'Blåtann'], ['radio', 'Radio'], ['aux', 'AUX'], ['usb', 'USB'], ['hp', 'Hodetelefoner']] as [EqSource, string][],
  defaults: { air: 0, bt: 1, radio: 2, aux: 0, usb: 0, hp: 3 } as Record<EqSource, number>
};

export function defaultEq(): EqProfiles {
  const o = {} as EqProfiles;
  for (const [k] of EQ.sources) {
    const p = EQ.defaults[k];
    o[k] = { preset: p, eq: [...(EQ.presets[p]?.[1] ?? [0, 0, 0, 0, 0])], loud: k !== 'hp' };
  }
  return o;
}

export const DEF: Settings = {
  bass: 0, treb: 0, bal: 0, vstart: 0, vmax: 0, perIn: true, hpOwn: true, hpDev: 0, spkTrim: 0, spkMax: 100, lvlAux: 0, lvlUsb: 0,
  name: 0, nameCustom: '', nAux1: 'AUX 1', nAux2: 'AUX 2', nUsb1: 'PC 1', nUsb2: 'PC 2',
  hold: 2, voice: true, lang: 0, vv: 1, dim: 1, off: 1, clock: true, clockStyle: 0, saver: 0, led: 0, ledLevel: 100, ledMode: 'press', auto: 1, wake: true, spEn: true, upnpEn: false, castEn: false, ytmEn: false, ndEn: false, ytmUser: '', ytmCookie: '', ndUrl: '', ndUser: '', ndPass: '', plexEn: false, plexUrl: '', plexToken: '', maEn: false, maUrl: '', maToken: '', podmeEmail: '', podmePass: '', yubalUrl: '', yubalAuto: true, yubalAlbum: false, esphomeKey: '', navSkjul: [],
  tRole: 0, tOut: 2, tStandby: 1, tIdle: 0, tNight: false, tTips: true,
  tStart: 0, tBell: 0, tKal: true, tNav: 0, tLyd: 1, tLydP: -1, tNightMode: 0, tNStart: 22, tNEnd: 7, tVoice: false, tWake: 0, tMic: true, tBright: 100,
  dblPower: 0, nightLight: true, out: 3,
  updChannel: 0, updAuto: true, setupDone: false,
  homeLayout: [],
  eq: defaultEq()
};

export const fmt = {
  dB: (v: number) => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v) + ' dB',
  bal: (v: number) => (v === 0 ? 'Midt' : (v < 0 ? 'V ' : 'H ') + Math.abs(v))
} as const;

export type NumKey = 'bass' | 'treb' | 'bal' | 'lvlAux' | 'lvlUsb';
export type OptKey = 'vstart' | 'vmax' | 'name' | 'hold' | 'lang' | 'vv' | 'dim' | 'off' | 'led' | 'auto' | 'tRole' | 'tOut' | 'tStandby' | 'tIdle' | 'tStart' | 'tNightMode' | 'tBell' | 'tLyd' | 'tLydP' | 'dblPower' | 'out' | 'saver' | 'hpDev' | 'spkTrim';
export type BoolKey = 'perIn' | 'hpOwn' | 'voice' | 'clock' | 'wake' | 'spEn' | 'upnpEn' | 'castEn' | 'ytmEn' | 'ndEn' | 'tNight' | 'nightLight';
/** Lagres bare på denne telefonen (innlogginger til musikktjenester sendes ikke til forsterkeren). */
export type LocalKey = 'ytmUser' | 'ytmCookie' | 'ndUrl' | 'ndUser' | 'ndPass';
export type StrKey = 'nAux1' | 'nAux2' | 'nUsb1' | 'nUsb2' | 'nameCustom';

export type Item =
  | { kind: 'num'; k: NumKey; n: string; mn: number; mx: number; f: keyof typeof fmt; hint?: string }
  | { kind: 'opt'; k: OptKey; n: string; list: string[]; hint?: string }
  | { kind: 'bool'; k: BoolKey; n: string; hint?: string }
  | { kind: 'range'; k: 'ledLevel' | 'spkMax'; n: string; mn: number; mx: number; step: number; unit: string; hint?: string }
  | { kind: 'ledMode'; k: 'ledMode'; n: string; hint?: string }
  | { kind: 'str'; k: StrKey; n: string; ph: string; hint?: string }
  // API-styrte rader (leses fra /api/status, skrives med egne endepunkt)
  | { kind: 'api-bool'; id: 'loudness' | 'mix' | 'autoInput' | 'hpAutomute' | 'voiceOn' | 'hpOn' | 'speakers'; n: string; hint?: string }
  | { kind: 'api-opt'; id: 'voiceProfile' | 'usbPc' | 'loudLevel'; n: string; hint?: string }
  | { kind: 'levels'; n: string; hint?: string }
  | { kind: 'info'; n: string; key: 'btDev' | 'lyrion' | 'version' | 'ip' | 'id' | 'board' | 'headphones' | 'btPairing' | 'inputs' | 'output' | 'netName' | 'poToken'; hint?: string }
  | { kind: 'local'; k: LocalKey; n: string; ph: string; hint?: string; long?: boolean; secret?: boolean }
  | { kind: 'steps'; n: string; steps: string[] }
  | { kind: 'svc'; id: 'ytmTest' | 'ndTest'; n: string; label: string }
  | { kind: 'test'; n: string; hint?: string }
  | { kind: 'act'; n: string; id: 'btPair' | 'setup' | 'testVoice' | 'forget' | 'reset' | 'reboot' | 'findDevice'; label: string; safe?: boolean; hint?: string }
  | { kind: 'eq'; n: string }
  | { kind: 'clocks'; n: string }
  | { kind: 'update'; n: string }
  /** Skjold Touch: LED-stripen og volumhjulet (components/stripevalg.tsx, /api/stripe). */
  | { kind: 'stripe'; n: string; hint?: string }
  /** Rad som åpner en egen side under innstillingene (route.cat = to). */
  | { kind: 'link'; n: string; to: string; hint?: string };

export interface Category { id: string; n: string; sub: string; items: Item[] }

const num = (k: NumKey, n: string, mn: number, mx: number, f: keyof typeof fmt, hint?: string): Item => ({ kind: 'num', k, n, mn, mx, f, hint });
const opt = (k: OptKey, n: string, list: string[], hint?: string): Item => ({ kind: 'opt', k, n, list, hint });
const bool = (k: BoolKey, n: string, hint?: string): Item => ({ kind: 'bool', k, n, hint });
const str = (k: StrKey, n: string, ph: string, hint?: string): Item => ({ kind: 'str', k, n, ph, hint });

export const TOUCH_ROLES = ['Spiller og fjernkontroll', 'Bare spiller', 'Bare fjernkontroll'];
export const TOUCH_OUT = ['DAC-kortet', '3,5 mm på Pi-en', 'Auto'];
/** Samme rekkefølge som OUT_NAMES i ki_amp_daemon.py og listen i iOS-/Android-appen. */
export const OUT_LIST = ['3,5 mm (innebygd)', 'HDMI', 'USB-lydkort (UCA222 / UCA202)', 'I²S-kort (HiFiBerry / IQaudio)', 'Optisk (S/PDIF)'];
export const TOUCH_STANDBY = ['Aldri', '30 s', '1 min', '5 min'];
export const TOUCH_STANDBY_S = [0, 30, 60, 300];
export const TOUCH_IDLE = ['Klokke', 'Cover', 'Skjerm av', 'Fjord', 'Fjord fullskjerm', 'Foto'];   // Fjord: samme video som skjermspareren på S1
export const TOUCH_START = ['Spiller nå', 'Hjem', 'Smarthus', 'Vekkeklokke', 'Bibliotek', 'Rom', 'Innstillinger', 'Standby'];
export const TOUCH_BELL = ['Vis kamera', 'Bare varsel', 'Av'];
export const TOUCH_NIGHT = ['Av', 'Tidsplan', 'Styrt av HA/Homey', 'På'];
export const TOUCH_WAKE = ['Okay Nabu', 'Hey Jarvis', 'Hey Mycroft', 'Begge'];
/** «Begge» = Okay Nabu og Hey Jarvis (standard på nye Touch-enheter). */
export const TOUCH_WAKE_ID = ['ok_nabu', 'hey_jarvis', 'hey_mycroft', 'ok_nabu+hey_jarvis'];
export const CATS: Category[] = [
  { id: 'eq', n: 'Equalizer', sub: 'Egen profil per inngang', items: [{ kind: 'eq', n: 'Equalizer' }] },
  { id: 'lyd', n: 'Lyd', sub: 'Tone, volum og nivå', items: [
    { kind: 'info', n: 'Lydutgang', key: 'output' },
    opt('out', 'Lydutgang', OUT_LIST, 'USB-lydkort (f.eks. Behringer UCA222) finnes automatisk. Uten kortet tilkoblet brukes standardutgangen.'),
    num('bass', 'Bass', -6, 6, 'dB'), num('treb', 'Diskant', -6, 6, 'dB'), num('bal', 'Balanse', -5, 5, 'bal'),
    { kind: 'api-bool', id: 'loudness', n: 'Loudness', hint: 'Mer bass og diskant ved lavt volum' },
    { kind: 'api-opt', id: 'loudLevel', n: 'Loudness-styrke' },
    opt('vstart', 'Startvolum', ['Sist brukt', '20', '30', '40']), opt('vmax', 'Maksvolum', ['100', '90', '80', '70']),
    { kind: 'range', k: 'spkMax', n: 'Maksnivå for høyttalere', mn: 1, mx: 100, step: 1, unit: ' %',
      hint: 'Med 50 % her gir 100 på volumhjulet samme nivå som 50 før. Hodetelefonene påvirkes ikke. La Maksvolum stå på 100 for å bruke hele skalaen.' },
    opt('spkTrim', 'Høyttalernivå', ['Fullt', '−6 dB', '−12 dB', '−18 dB', '−24 dB'], 'Demper høyttalerne fast. Bruk det hvis lavt volum (også fra AirPlay) er for høyt. Hodetelefonene påvirkes ikke.'),
    bool('perIn', 'Volum per inngang', 'Hver inngang husker sitt eget volum'), bool('hpOwn', 'Eget volum for hodetelefoner'),
    opt('hpDev', 'Hodetelefoner i', ['AUX 1 (UCA202 nr. 1)', 'AUX 2 (UCA202 nr. 2)'], 'Hvilket USB-lydkort hodetelefonene står i. AUX-inngangen på det samme kortet virker fortsatt.'),
    { kind: 'api-bool', id: 'speakers', n: 'Høyttalere', hint: 'Slå av høyttalerne uten å slå av resten. Lyden går fortsatt til hodetelefoner og USB.' },
    { kind: 'api-bool', id: 'hpOn', n: 'Hodetelefoner (USB-lydkort)', hint: 'Lyden går til hodetelefonutgangen på UFO202/UCA202, og høyttalerne slås av' },
    { kind: 'api-bool', id: 'hpAutomute', n: 'Demp høyttalerne med hodetelefoner', hint: 'Når hodetelefoner plugges i fronten' },
    { kind: 'info', n: 'Hodetelefoner', key: 'headphones' },
    { kind: 'api-bool', id: 'mix', n: 'Miks digitale kilder', hint: 'AirPlay, Blåtann, USB og radio kan spille samtidig' },
    { kind: 'levels', n: 'Nivå per kilde', hint: 'Juster så kildene er like høye' },
    num('lvlAux', 'Nivå AUX', -6, 6, 'dB', 'Juster så AUX er like høy som strømming'), num('lvlUsb', 'Nivå USB', -6, 6, 'dB'),
    { kind: 'test', n: 'Test høyttalerne', hint: 'Spill en tone i venstre eller høyre høyttaler' }] },
  { id: 'tilkobling', n: 'Tilkobling', sub: 'Wi-Fi, navn og Blåtann', items: [
    opt('name', 'Enhetsnavn', NAMES, 'Navnet som vises i AirPlay og Blåtann'),
    str('nameCustom', 'Eget navn', 'Valgfritt', 'Overstyrer listen over – AirPlay, Spotify og Blåtann'),
    str('nAux1', 'Navn på AUX 1', 'AUX 1', 'Vises på skjermen og i appen'), str('nAux2', 'Navn på AUX 2', 'AUX 2'),
    str('nUsb1', 'Navn på USB-C «PC 1»', 'PC', 'For eksempel Mac eller Jobb-PC'), str('nUsb2', 'Navn på USB-C «PC 2»', 'Switch'),
    { kind: 'api-opt', id: 'usbPc', n: 'USB-bryter', hint: 'Hvilken PC tastatur, mus og USB-lyd følger' },
    { kind: 'api-bool', id: 'autoInput', n: 'Bytt kilde automatisk', hint: 'Når AirPlay, Blåtann eller radio begynner å spille' },
    { kind: 'info', n: 'Tilkoblet Blåtann-enhet', key: 'btDev' },
    { kind: 'act', n: 'Blåtann-paring', id: 'btPair', label: 'Start paring', safe: true, hint: 'Gjør forsterkeren synlig for Blåtann i 2 minutter' },
    { kind: 'act', n: 'Glem alle Blåtann-enheter', id: 'forget', label: 'Glem alle' }] },
  { id: 'radio', n: 'Radio', sub: 'Favoritter, knapper og oppstart', items: [
    opt('hold', 'Hold radioknappen', [], 'Kanalen som spilles når du holder radioknappen inne'),
    { kind: 'info', n: 'Lyrion', key: 'lyrion' }] },
  { id: 'tjenester', n: 'Musikktjenester', sub: 'Spotify, UPnP/DLNA, YouTube Music, Navidrome', items: [
    bool('spEn', 'Spotify Connect', 'Vises som høyttaler i Spotify-appen'),
    bool('upnpEn', 'UPnP/DLNA-mottaker', 'Vises som høyttaler i apper som BubbleUPnP, foobar2000, Plex og «Cast til enhet» i Windows'),
    { kind: 'info', n: 'Navn på nettverket', key: 'netName', hint: 'Samme navn som i AirPlay. Endres under Tilkobling.' },
    bool('castEn', 'Chromecast', 'Vises som Cast-høyttaler via Music Assistant. Ikke tilkoblet ennå.'),
    bool('ytmEn', 'YouTube Music', 'Krever YouTube Music Premium. Gratiskontoer virker ikke.'),
    { kind: 'local', k: 'ytmUser', n: 'Google-konto', ph: 'navn@gmail.com', hint: 'Gmail-adressen, eller den 21-sifrede ID-en for en merkekonto', long: true },
    { kind: 'local', k: 'ytmCookie', n: 'Innloggings-cookie', ph: 'Lim inn Cookie-verdien', hint: 'Google tillater ikke vanlig innlogging for andre apper. Cookien må hentes på nytt når den utløper.', long: true, secret: true },
    { kind: 'steps', n: 'Slik henter du cookien', steps: ['Åpne music.youtube.com i et privat vindu (inkognito) på en datamaskin og logg inn.', 'Åpne utviklerverktøyene og velg fanen Nettverk (Network).', 'Skriv /browse i filterfeltet. Åpne en av spillelistene dine.', 'Klikk på forespørselen som dukker opp. Under Request Headers kopierer du hele verdien til Cookie, uten mellomrom foran eller bak.', 'Lukk det private vinduet med en gang, uten å logge ut. Lim inn verdien over.'] },
    { kind: 'info', n: 'PO-token-tjeneste', key: 'poToken', hint: 'Bekrefter overfor Google at avspillingen kommer fra en ekte YouTube-klient' },
    { kind: 'svc', id: 'ytmTest', n: 'Test innlogging', label: 'Test' },
    bool('ndEn', 'Navidrome', 'Eget musikkbibliotek via Subsonic-API'),
    { kind: 'local', k: 'ndUrl', n: 'Navidrome-server', ph: 'http://192.168.1.10:4533', hint: 'Adressen til Navidrome-serveren på hjemmenettet' },
    { kind: 'local', k: 'ndUser', n: 'Brukernavn', ph: 'brukernavn' },
    { kind: 'local', k: 'ndPass', n: 'Passord', ph: 'passord', hint: 'Lagres bare på denne telefonen', secret: true },
    { kind: 'svc', id: 'ndTest', n: 'Test Navidrome', label: 'Test tilkobling' }] },
  { id: 'bibliotek', n: 'Bibliotek', sub: 'Lydbeskrivelse av musikken og KI-tolkning', items: [] },
  { id: 'rutiner', n: 'Rutiner og dørklokke', sub: 'Rutiner, dørklokke, intercom og låtgjenkjenning', items: [] },
  { id: 'stemme', n: 'Stemme', sub: 'Talebeskjeder', items: [
    { kind: 'api-bool', id: 'voiceOn', n: 'Talebeskjed ved bytte' },
    { kind: 'api-opt', id: 'voiceProfile', n: 'Stemme' },
    opt('lang', 'Språk', LANGS), opt('vv', 'Stemmevolum', ['Lav', 'Middels', 'Høy']),
    { kind: 'act', n: 'Test stemme', id: 'testVoice', label: 'Spill av', safe: true }] },
  { id: 'touch', n: 'Skjold Touch', sub: 'Rolle, skjerm, standby og LED-stripe', items: [
    opt('tRole', 'Rolle', TOUCH_ROLES, 'Som spiller har den egen lydutgang (RCA og 3,5 mm). Som fjernkontroll styrer den alle Skjold-enhetene i huset.'),
    opt('tOut', 'Lydutgang', TOUCH_OUT, 'Auto bruker DAC-kortet (RCA og 3,5 mm), eller Pi-ens 3,5 mm når kortet mangler. Pi-ens utgang virker etter en omstart.'),
    opt('tStandby', 'Standby etter', TOUCH_STANDBY, 'Uten trykk på skjermen'),
    opt('tIdle', 'I standby vis', TOUCH_IDLE),
    opt('tStart', 'Startside', TOUCH_START, 'Siden som vises etter oppstart'),
    opt('tNightMode', 'Nattmodus', TOUCH_NIGHT, 'Rødlig, svakt lys. Tidsplanen stilles på skjermen.'),
    opt('tBell', 'Ringeklokke', TOUCH_BELL, 'Når noen ringer på'),
    opt('tLydP', 'Trykkelyder', ['Av', '10 %', '20 %', '30 %', '40 %', '50 %', '60 %', '70 %', '80 %', '90 %', '100 %'], 'Myke klikk når du trykker på skjermen. Følger hovedvolumet.'),
    { kind: 'stripe', n: 'LED-stripe og volumhjul', hint: 'Effekt og farge mens den spiller, og retningen på volumet' }] },
  { id: 'skjerm', n: 'Skjerm og lys', sub: 'Dimming, klokke, LED', items: [
    opt('dim', 'Dimme skjermen etter', ['Av', '30 s', '1 min']), opt('off', 'Slukk skjermen etter', ['Av', '2 min', '5 min'], 'Beskytter OLED-skjermen mot innbrenning'),
    bool('clock', 'Klokke i standby'), { kind: 'clocks', n: 'Klokke i standby' },
    opt('saver', 'Skjermsparer', ['Omslag og klokke', 'Klokke på svart', 'Svart, lyset av'], 'Når knappene ikke er rørt på en stund'),
    { kind: 'range', k: 'ledLevel', n: 'LED-lysstyrke', mn: 0, mx: 100, step: 5, unit: ' %', hint: 'Lysstyrken på LED-ringene rundt knappene' },
    { kind: 'ledMode', k: 'ledMode', n: 'LED-modus', hint: 'Ved trykk: ringen lyser når du trykker og toner ut. Alltid: aktiv kilde lyser.' }] },
  { id: 'maskinvare', n: 'Maskinvare', sub: 'GPIO-pinner for knapper, lys og volumhjul', items: [
    { kind: 'link', n: 'Pinner (GPIO)', to: 'pinner', hint: 'Hvilke pinner på Pi-en knappene, LED-ringene, volumhjulet, releet og USB-switchen bruker' }] },
  { id: 'strom', n: 'Strøm', sub: 'Standby og påslag', items: [
    opt('auto', 'Auto-standby uten lyd', ['Av', '20 min', '60 min']), bool('wake', 'Slå på ved signal', 'AirPlay, Blåtann eller Spotify slår forsterkeren på fra standby'),
    opt('dblPower', 'Dobbelttrykk power', ['Nattmodus', 'Av'], 'Starter nattmodus og automasjonene dine i Home Assistant eller Homey'),
    bool('nightLight', 'Nattlys i nattmodus', 'Svak klokke i standby så lenge nattmodus er på')] },
  { id: 'oppdatering', n: 'Oppdatering', sub: 'Ny versjon, endringslogg, backup og gjenoppretting', items: [{ kind: 'update', n: 'Oppdatering' }] },
  { id: 'hjemskjerm', n: 'Hjemskjerm', sub: 'Rekkefølge og hvilke seksjoner som vises', items: [{ kind: 'update', n: 'Hjemskjerm' }] },
  { id: 'sky', n: 'Skjold-hjem og fjernstyring', sub: 'Steder, styring hjemmefra og kryptert synk', items: [{ kind: 'update', n: 'Skjold-hjem' }] },
  { id: 'system', n: 'System', sub: 'Om, oppsett og tilbakestilling', items: [
    { kind: 'info', n: 'Programvare', key: 'version' }, { kind: 'info', n: 'Adresse', key: 'ip' },
    { kind: 'info', n: 'Lyrion', key: 'lyrion' }, { kind: 'info', n: 'Enhets-ID', key: 'id' }, { kind: 'info', n: 'Type', key: 'board' },
    { kind: 'act', n: 'Kjør oppsett på nytt', id: 'setup', label: 'Start oppsett', safe: true },
    { kind: 'act', n: 'Bytt forsterker', id: 'findDevice', label: 'Finn Skjold', safe: true, hint: 'Koble appen til en annen Skjold' },
    { kind: 'act', n: 'Fabrikkinnstillinger', id: 'reset', label: 'Tilbakestill' }] }
];

/** Gamle kategori-id-er (lenker i appen, bokmerker) → kategorien de nå ligger i. */
export const CAT_ALIAS: Record<string, string> = { endringslogg: 'oppdatering', steder: 'sky', skjoldhjem: 'sky', fjernstyring: 'sky', cloud: 'sky' };

/** Gruppene i innstillingslista. Kategorier som ikke står her, havner i den siste gruppen. */
export const CAT_GROUPS: [string, string[]][] = [
  ['Lyd og musikk', ['eq', 'lyd', 'radio', 'tjenester', 'bibliotek']],
  ['Enheten', ['tilkobling', 'touch', 'skjerm', 'strom', 'stemme', 'maskinvare']],
  ['Hjemme', ['rutiner', 'hjemskjerm', 'sky']],
  ['System', ['oppdatering', 'system']],
];

export const ICONS: Record<string, string> = {
  bibliotek: 'M4 4h4v16H4zM10 4h4v16h-4zM16.5 4.5l3.8 1-4 15-3.8-1z',
  rutiner: 'M12 7v5l3 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z',
  hjemskjerm: 'M4 4h7v9H4zM13 4h7v5h-7zM13 11h7v9h-7zM4 15h7v5H4z',
  touch: 'M4 5h16v11H4zM9 20h6M12 16v4',
  sky: 'M7 18a4.5 4.5 0 0 1-.6-9A6 6 0 0 1 18 8.5a4.5 4.5 0 0 1-.5 9.5zM12 11.5l-2.5 2.2V17h5v-3.3z',
  tjenester: 'M9 18V5l12-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM21 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
  home: 'M4 11l8-7 8 7v9H4zM10 20v-5h4v5',
  play: 'M8 5v14l11-7z',
  eq: 'M5 4v6M5 14v6M12 4v3M12 11v9M19 4v9M19 17v3M3 12h4M10 9h4M17 15h4',
  lyd: 'M4 9h3l5-4v14l-5-4H4zM16 9a4 4 0 0 1 0 6M19 6a8 8 0 0 1 0 12',
  tilkobling: 'M7 7l10 10-5 5V2l5 5L7 17',
  radio: 'M4 9h16v11H4zM8 9l9-5M8 14.5h.01M14 13h4M14 16h4',
  stemme: 'M12 3a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5 11a7 7 0 0 0 14 0M12 18v3',
  skjerm: 'M3 5h18v12H3zM8 21h8M12 17v4',
  strom: 'M12 3v8M6.3 6.6a8 8 0 1 0 11.4 0',
  maskinvare: 'M7 7h10v10H7zM10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4',
  steder: 'M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21zM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  cloud: 'M7 18a4.5 4.5 0 0 1-.6-9A6 6 0 0 1 18 8.5a4.5 4.5 0 0 1-.5 9.5zM10 13h4v3h-4zM11 13v-1.5a1 1 0 0 1 2 0V13',
  skjoldhjem: 'M7 18a4.5 4.5 0 0 1-.6-9A6 6 0 0 1 18 8.5a4.5 4.5 0 0 1-.5 9.5z',
  rom: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  oppdatering: 'M12 4v11M7 10l5 5 5-5M5 20h14',
  system: 'M12 8v4M12 16h.01M12 3l9 4v6c0 5-4 8-9 9-5-1-9-4-9-9V7z',
  fjernstyring: 'M3 12a9 9 0 1 0 18 0 9 9 0 0 0-18 0zM3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z',
  settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z'
};

export const CAT_TILE: Record<string, string> = {
  tjenester: '#2a3a2e',
  eq: '#3a2e17', lyd: '#2a3340', tilkobling: '#22314a', radio: '#3d2a2a', stemme: '#2f2a40', skjerm: '#2a3a33',
  strom: '#40362a', maskinvare: '#2a3a2a', steder: '#2a3340', bibliotek: '#3a2e40', rutiner: '#2a3a3a', hjemskjerm: '#3a3326', touch: '#2a3340', sky: '#22314a', skjoldhjem: '#22314a', cloud: '#22314a', rom: '#2a3a33', oppdatering: '#333', system: '#333335'
};

/** Bezier curve through the five EQ bands – same geometry as the design file. */
export function eqCurve(eq: number[], w: number, h: number): { line: string; area: string; mid: number } {
  const n = eq.length, xs = eq.map((_, i) => (w * (i + 0.5)) / n), mid = h / 2;
  const ys = eq.map((v) => mid - (v * (h / 2 - 6)) / 12);
  const y0 = ys[0] ?? mid, x0 = xs[0] ?? 0;
  let d = 'M0 ' + y0.toFixed(1) + ' L' + x0.toFixed(1) + ' ' + y0.toFixed(1);
  for (let i = 0; i < n - 1; i++) {
    const xa = xs[i] ?? 0, xb = xs[i + 1] ?? 0, ya = ys[i] ?? mid, yb = ys[i + 1] ?? mid, mx = (xa + xb) / 2;
    d += ' C' + mx.toFixed(1) + ' ' + ya.toFixed(1) + ' ' + mx.toFixed(1) + ' ' + yb.toFixed(1) + ' ' + xb.toFixed(1) + ' ' + yb.toFixed(1);
  }
  d += ' L' + w + ' ' + (ys[n - 1] ?? mid).toFixed(1);
  return { line: d, area: d + ' L' + w + ' ' + mid + ' L0 ' + mid + ' Z', mid };
}

/** Deterministic placeholder artwork for a title/station (used when there is no cover image). */
export function art(key: string, image?: string): { bg: string; ink: string; logo?: string } {
  if (image && /^((https?:)?\/\/|\/|data:image\/|\.\/)/i.test(image)) {   // også /api/cover og logoer servert av Skjold selv
    const u = image.replace(/"/g, ''), nrk = /static\.nrk\.no|\/logos\/nrk/.test(u), logo = /\/api\/logo\b/.test(u);
    // radiologoer: hele logoen synlig (ikke beskåret) på lys bakgrunn; NRK-logoene på mørk
    return { bg: 'url("' + u + '") center / ' + (nrk ? '72% auto' : logo ? 'contain' : 'cover') + ' no-repeat, ' + (nrk ? '#121214' : '#f4f2ee'), ink: 'transparent', logo: u };
  }
  let h = 0;
  for (const c of key) h = (h * 31 + c.charCodeAt(0)) % 360;
  return {
    bg: `linear-gradient(150deg, oklch(0.42 0.09 ${h}) 0%, oklch(0.2 0.04 ${(h + 40) % 360}) 100%)`,
    ink: `oklch(0.93 0.03 ${h})`
  };
}

export function mergeSettings(partial: unknown): Settings {
  const p = (partial && typeof partial === 'object' ? partial : {}) as Record<string, unknown>;
  const s: Settings = { ...DEF, eq: defaultEq() };
  for (const k of Object.keys(DEF) as (keyof Settings)[]) {
    if (k === 'eq') continue;
    const v = p[k];
    if (k === 'homeLayout') { if (Array.isArray(v)) s.homeLayout = v.filter((x) => x && typeof x === 'object' && typeof (x as { id?: unknown }).id === 'string').map((x) => ({ id: (x as { id: string }).id, visible: (x as { visible?: unknown }).visible !== false })); continue; }
    if (k === 'ledMode') { if (typeof v === 'string' && (LED_MODES as string[]).includes(v)) s.ledMode = v as LedMode; else if (typeof v === 'number' && LED_MODES[v]) s.ledMode = LED_MODES[v] as LedMode; continue; }
    if (v !== undefined && typeof v === typeof DEF[k]) (s as unknown as Record<string, unknown>)[k] = v;
  }
  const eq = p['eq'];
  if (eq && typeof eq === 'object') {
    for (const [src] of EQ.sources) {
      const prof = (eq as Record<string, unknown>)[src] as Partial<EqProfile> | undefined;
      if (prof && Array.isArray(prof.eq) && prof.eq.length === 5) {
        s.eq[src] = { preset: typeof prof.preset === 'number' ? prof.preset : -1, eq: prof.eq.map((x) => Number(x) || 0), loud: !!prof.loud };
      }
    }
  }
  if (p['ledLevel'] === undefined && typeof p['led'] === 'number') s.ledLevel = [100, 60, 30, 0][p['led'] as number] ?? 100;   // eldre daemon
  return s;
}

/**
 * Hva som finnes på hver enhetstype. S1 = alt. Node: skjerm og knapper, men ingen AUX/USB/hodetelefoner.
 * Core (ren Pi): ingen skjerm, knapper, AUX/USB, hodetelefoner eller radioknapp – bare lyd, utgang og Blåtann.
 */
const NO_DISPLAY = new Set(['skjerm']);
const AUX_USB = new Set(['nAux1', 'nAux2', 'nUsb1', 'nUsb2', 'usbPc', 'lvlAux', 'lvlUsb']);
const HEADPHONES = new Set(['hpAutomute', 'headphones', 'hpOwn', 'hpOn', 'hpDev']);
const BUTTONS = new Set(['hold', 'ledLevel']);
const NODE_ONLY = new Set(['ledMode', 'saver']);
const S1_ONLY = new Set(['dblPower', 'nightLight', 'speakers', 'spkMax']);
function itemKey(it: Item): string {
  if ('k' in it) return it.k;
  if (it.kind === 'info') return it.key;
  if ('id' in it) return it.id;
  return it.kind;
}
/** board = status.board: pinne-editoren (Maskinvare) finnes bare på S1 rev F (board «s1f»). */
export function catsFor(product: 's1' | 'node' | 'core' | 'touch', inputs: string[] = [], board = ''): Category[] {
  const hasAux = product === 's1' || inputs.some((i) => i === 'aux' || i === 'aux2');
  const hasUsb = product === 's1' || inputs.includes('usb');
  return CATS.filter((c) => !(product === 'core' && NO_DISPLAY.has(c.id)) && (c.id !== 'touch' || product === 'touch') && (c.id !== 'maskinvare' || (product === 's1' && board === 's1f'))).map((c) => ({
    ...c,
    sub: product === 'core' && c.id === 'tilkobling' ? 'Navn og Blåtann' : c.sub,
    items: c.items.filter((it) => {
      const k = itemKey(it);
      if (k === 'output') return product === 'touch';   // Node/Core: valgbar (out) i stedet
      if (k === 'out') return product === 'node' || product === 'core';
      if (AUX_USB.has(k)) return k.toLowerCase().includes('usb') ? hasUsb : hasAux;
      if (HEADPHONES.has(k)) return product === 's1';
      if (BUTTONS.has(k)) return product !== 'core';
      if (NODE_ONLY.has(k)) return product === 'node';
      if (S1_ONLY.has(k)) return product === 's1';
      return true;
    })
  }));
}
