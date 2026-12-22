// Skjold-produktene i Skjold Cloud: navn, logo og hvordan en tjeneste i lista kjennes igjen.
// Logoene er de samme som i README og Torget (docs/produkter/img/*-ikon.png, laget med docs/produkter/logo/lag-ikoner.mjs),
// skalert ned til 128 × 128 i public/produkter/. Kalender-ikonet er fra Torget (butikk/ikoner/kalender.png).
// Torden og Huske: docs/produkter/img/torden-ikon.png og huske-ikon.png (også i public/logo/tjenester/).

export interface Produkt { id: string; navn: string; kort: string; om: string; side: string }

const GH = 'https://github.com/SebastianKristo/skjold/blob/main/docs/produkter/';
/** Last ned Torget (appbutikken for Android). Derfra hentes resten av appene. */
export const TORGET_APK = 'https://github.com/SebastianKristo/skjold/releases/download/butikk-latest/SkjoldButikk.apk';
/** Oversikten over alle produktene, med nedlasting og installasjon. */
export const PRODUKTSIDE = 'https://github.com/SebastianKristo/skjold/tree/main/docs/produkter';

export const PRODUKTER: Produkt[] = [
  { id: 'lyd', navn: 'Skjold Lyd', kort: 'Lyd', om: 'Høyttalerne og forsterkerne dine', side: GH + 'lyd.md' },
  { id: 'musikk', navn: 'Skjold Musikk', kort: 'Musikk', om: 'Biblioteket og podkastene', side: GH + 'musikk.md' },
  { id: 'media', navn: 'Skjold Media', kort: 'Media', om: 'Filmer og serier', side: GH + 'media.md' },
  { id: 'bilder', navn: 'Skjold Bilder', kort: 'Bilder', om: 'Bilder, personer og kart', side: GH + 'bilder.md' },
  { id: 'drive', navn: 'Skjold Drive', kort: 'Drive', om: 'Filene dine, deling og synk', side: GH + 'drive.md' },
  { id: 'kontor', navn: 'Skjold Kontor', kort: 'Kontor', om: 'Dokument, Regneark og Presentasjon', side: GH + 'skjold-kontor.md' },
  { id: 'skriv', navn: 'Skjold Skriv', kort: 'Skriv', om: 'LaTeX-rapporter uten LaTeX', side: GH + 'skriv.md' },
  { id: 'notat', navn: 'Skjold Notat', kort: 'Notat', om: 'Notater, databaser og kalender', side: GH + 'notat.md' },
  { id: 'glimt', navn: 'Skjold Glimt', kort: 'Glimt', om: 'KI-chat mot din egen Ollama', side: GH + 'glimt.md' },
  { id: 'torden', navn: 'Skjold Torden', kort: 'Torden', om: 'Været for stedene dine', side: GH + 'torden.md' },
  { id: 'huske', navn: 'Skjold Huske', kort: 'Huske', om: 'Påminnelser og huskelister', side: GH + 'huske.md' },
  { id: 'stack', navn: 'Skjold Stack', kort: 'Stack', om: 'Dashbordet for homelabben', side: GH + 'stack.md' },
  { id: 'backup', navn: 'Skjold Backup', kort: 'Backup', om: 'Lokalt og til hytta', side: GH + 'skjold-backup.md' },
  { id: 'lab', navn: 'Skjoldlab', kort: 'Skjoldlab', om: 'Oversikt og verktøy for hjemmet', side: GH + 'lab.md' },
  { id: 'finans', navn: 'Skjold Finans', kort: 'Finans', om: 'Økonomi, budsjett og bilag', side: GH + 'lab.md' },
  { id: 'kalender', navn: 'Skjold Kalender', kort: 'Kalender', om: 'Avtaler og delte kalendere', side: GH + 'lab.md' },
  { id: 'bifrost', navn: 'Skjold Bifrost', kort: 'Bifrost', om: 'Privat nettleser', side: GH + 'bifrost.md' },
];
export const PRODUKT: Record<string, Produkt> = Object.fromEntries(PRODUKTER.map((p) => [p.id, p]));

/** Adressen til logoen. Kontosiden serveres bare fra roten av Skjold-hjem, så stien er absolutt. */
export const logo = (id: string): string => '/produkter/' + id + '.png';

/** kind fra hjerteslaget (skjold-media …) → produkt-id. */
const KIND: Record<string, string> = {
  'skjold-media': 'media', 'skjold-musikk': 'musikk', 'skjold-skriv': 'skriv', 'skjold-notat': 'notat', 'skjold-bilder': 'bilder',
  'skjold-drive': 'drive', 'skjold-kontor': 'kontor', 'skjold-stack': 'stack', 'skjold-backup': 'backup', 'skjold-glimt': 'glimt',
  'skjold-torden': 'torden', 'skjold-huske': 'huske',
  'skjold-lab': 'lab', 'skjold-kalender': 'kalender', 'skjold-finans': 'finans', 'skjold-nettleser': 'bifrost', 'skjold-bifrost': 'bifrost',
};
/** Ord i navnet eller notatet → produkt-id (for tjenester lagt inn for hånd, og fliser fra før kind ble lagret). */
const ORD: [RegExp, string][] = [
  [/\bkalender\b/, 'kalender'], [/\bskjold ?lab\b/, 'lab'], [/\bmusikk\b|\bklang\b/, 'musikk'], [/\bmedia\b/, 'media'],
  [/\bbilder\b/, 'bilder'], [/\bdrive\b/, 'drive'], [/\bkontor\b/, 'kontor'], [/\bskriv\b|\bkobling\b/, 'skriv'],
  [/\bnotat\b|\bmarg\b/, 'notat'], [/\bglimt\b/, 'glimt'], [/\btorden\b/, 'torden'], [/\bhuske\b/, 'huske'], [/\bstack\b|\blabdeck\b/, 'stack'], [/\bskjold backup\b|\bbackup\b.*\bskjold\b/, 'backup'],
  [/\bbifrost\b/, 'bifrost'],
];

/** Hvilket Skjold-produkt en tjeneste er, eller null for andre tjenester (Proxmox, Home Assistant …). */
export function produktFor(t: { kind?: string; navn: string; notat?: string; type?: string }): Produkt | null {
  if (t.kind && KIND[t.kind]) return PRODUKT[KIND[t.kind]!]!;
  const notat = (t.notat || '').toLowerCase();
  const forste = notat.split(/[\s·]/)[0] || '';
  if (KIND[forste]) return PRODUKT[KIND[forste]!]!;   // eldre fliser: notatet starter med kind
  const tekst = ((t.navn || '') + ' ' + notat).toLowerCase();
  // Bare navn som tydelig er Skjold-tjenester: «Skjold …» i navnet eller notatet, eller en koblet server
  if (!/skjold|klang|kobling|marg|labdeck/.test(tekst)) return null;
  for (const [re, id] of ORD) if (re.test(tekst)) return PRODUKT[id]!;
  return null;
}

/** Navnet som vises: et koblet Skjold-produkt som bare heter «Skjold» (standardnavnet), vises med produktnavnet. */
export function visningsnavn(t: { navn: string }, p: Produkt | null): string {
  const n = (t.navn || '').trim();
  if (p && (!n || /^skjold$/i.test(n) || /^skjold-[a-z-]+$/.test(n))) return p.navn;
  return n;
}

/** Privat adresse (hjemmenettet, Docker, Tailscale): vises ikke i lista, bare i detaljene. */
export function privatVert(host: string): boolean {
  const h = host.replace(/:\d+$/, '').replace(/^\[|\]$/g, '').toLowerCase();
  if (/^(localhost|.*\.local|.*\.lan|.*\.home|.*\.internal)$/.test(h)) return true;
  const m = /^(\d+)\.(\d+)\.\d+\.\d+$/.exec(h);
  if (!m) return /^(fd|fc|fe80)/.test(h) && h.includes(':');
  const a = Number(m[1]), b = Number(m[2]);
  return a === 10 || a === 127 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254);
}
