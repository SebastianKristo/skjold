// Innlimte meldinger i Kalender («GLIMT FORSTÅR»): en SMS eller e-post om en time blir en kort avtale, ikke hele meldingen.
// Ren ES-modul uten DOM. Brukes av serveren (Glimt calendar.create og rask time i server/kalender/quick.js) og web.
// Appene har den samme regelen for bruk uten nett (iOS: SharedKal/Core/KalMeldingCore.swift, Android: kalender/Melding.kt).
// Fasit for alle: shared/testvektorer/innlimte-meldinger.json.
//
// erInnlimtMelding(tekst) → true når teksten ser ut som en melding (lang, flere setninger, «Hilsen», «tlf», «minner om»,
//   «avtale», «time», STORE BOKSTAVER …). En vanlig kort tekst («frisør 14.30 fredag») er aldri en melding.
// tolkMelding(tekst) → {melding, type, label, title, business, address, phone, cancel, start, end, note}
//   title   «Frisørtime – Påhåret Studio Hoff» (type + navn, høyst ca. 40 tegn). Aldri hele meldingen.
//   address «Hoffsveien 4, Skøyen» (etter «adresse er», «ny adresse», «Oppmøte:» eller «Gateveien 12»).
//   start   klokkeslettet bare når meldingen sier det («kl 14», «14:30»). Ellers null: tiden skal ikke gjettes.
//   note    telefonnummeret, regelen om avbestilling og hele meldingen.
// Datoen tolkes av den vanlige dato-tolkeren der den brukes (serveren, web og appene har hver sin, med felles fasit).
import { senderOf, niceCase } from './quick-time.js';

/** [mønster, type, tittel]. Mer spesifikke først (EU-kontroll før verksted, tannlege før lege). */
export const MELDING_TYPER = [
  [/eu-?\s?kontroll|periodisk\s+kjøretøykontroll|(?<![a-zæøå])pkk(?![a-zæøå])/, 'eu-kontroll', 'EU-kontroll'],
  [/teoriprøve/, 'teoriprøve', 'Teoriprøve'],
  [/førerprøve|oppkjøring/, 'førerprøve', 'Førerprøve'],
  [/blodprøve/, 'blodprøve', 'Blodprøve'],
  [/tannlege|tannklinikk|tannhelse|tannpleier|tannbehandling|dental|kjeveortoped/, 'tannlege', 'Tannlegetime'],
  [/veterinær|dyrlege|dyreklinikk|dyresykehus/, 'veterinær', 'Veterinærtime'],
  [/fotterapeut|fotpleie|fotklinikk/, 'fotterapeut', 'Fotterapeut'],
  [/fysio|kiropraktor|naprapat|osteopat|manuellterapeut/, 'fysio', 'Fysioterapi'],
  [/psykolog/, 'psykolog', 'Psykologtime'],
  [/optiker|synsam|specsavers|interoptik|brilleland/, 'optiker', 'Optikertime'],
  [/massasje|massør/, 'massasje', 'Massasje'],
  [/hudpleie|hudklinikk|hudterapeut|negl|vippe|bryn|ansiktsbehandling/, 'hudpleie', 'Hudpleie'],
  [/vaksin/, 'vaksine', 'Vaksinasjon'],
  [/fastlege|legetime|legekontor|legesenter|legevakt|helsestasjon|poliklinikk|(?<![a-zæøå])legen?(?![a-zæøå])/, 'lege', 'Legetime'],
  [/verksted|bilverksted|bilservice|dekkskift|dekkhotell|hjulskift|mekaniker|(?<![a-zæøå])service\s+på\s+bilen|(?<![a-zæøå])bilen\s+(?:din|deres)(?![a-zæøå])/, 'verksted', 'Verkstedtime'],
  [/fris(?:ø|o)r|hårsalong|salong|klipp|barber|hair|cutters|(?<![a-zæøå])hår|påhår/, 'frisør', 'Frisørtime'],
];

const PHONE_RE = /(?:\+47[\s-]?)?(?<![\d.:])\d{2}[\s-]?\d{2}[\s-]?\d{2}[\s-]?\d{2}(?![\d.:])|(?<![\d.:])\d{3}[\s-]\d{2}[\s-]\d{3}(?![\d.:])/;
const STREET = '(?:veien|vegen|vei|veg|gata|gate|gaten|plass|plassen|allé|alle|torg|torget|bakken|stien|kaia|brygge|bryggen|løkka|haugen|ringen|svingen|lia)';
// Ord som aldri er et stedsnavn etter husnummeret («Gateveien 12 kl 14», «Bogstadveien 12 i morgen»).
const NOT_PLACE = /^(?:kl|klokka|klokken|i|på|den|og|til|fra|om|for|med|hos|kan|er|ved|etter|før|mandag|tirsdag|onsdag|torsdag|fredag|lørdag|søndag|neste|tlf|telefon|vi|du|dere|husk|velkommen|avtale|time|timen|hilsen|mvh)$/i;
const cap = (s) => String(s ?? '').replace(/^./, (c) => c.toUpperCase());
const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

/** Setningene i teksten (linjeskift og . ! ? etterfulgt av mellomrom). */
const sentencesOf = (t) => String(t ?? '').replace(/\r\n?/g, '\n').split(/\n+|(?<=[.!?])\s+/).map(clean).filter(Boolean);

/** Ser teksten ut som en innlimt melding (SMS, e-post, påminnelse)? */
export function erInnlimtMelding(text) {
  const t = clean(text);
  if (t.length < 50) return false;
  const lo = t.toLowerCase();
  let score = 0;
  if (t.length >= 80) score++;
  if (sentencesOf(text).length >= 2) score++;
  if (/(?<![a-zæøå])(hilsen|mvh|m\.v\.h)(?![a-zæøå])/.test(lo)) score++;
  if (/(?<![a-zæøå])(tlf|telefon|tel|ring\s+oss)(?![a-zæøå])/.test(lo) || PHONE_RE.test(t)) score++;
  if (/minner\s+(?:deg\s+|dere\s+)?om|påminnelse|velkommen\s+til|du\s+har\s+(?:en\s+)?(?:time|avtale)|bekreft(?:else|er)/.test(lo)) score++;
  if (/(?<![a-zæøå])(avtale|avtalen|time|timen|timeavtale|bestilt|booket|booking)(?![a-zæøå])/.test(lo)) score++;
  if (/avbestill|avlys|kan\s+ikke\s+besvares|svar\s+(?:ja|nei|stopp)|gebyr/.test(lo)) score++;
  if (/(?:(?<![\p{L}])[A-ZÆØÅ]{2,}(?![\p{L}])[\s,.!:]+){3,}/u.test(t)) score++;
  return score >= 3;
}

/** Klokkeslettet meldingen faktisk sier («kl 14», «kl. 09.30», «14:30», «14.45–15.30»), eller null. Telefonnumre teller ikke. */
export function klokkeslettIMelding(text) {
  const t = ` ${String(text ?? '').replace(PHONE_RE, ' ').replace(/\s+/g, ' ')} `;
  const pad = (n) => String(n).padStart(2, '0');
  const ok = (h, m) => h >= 0 && h <= 23 && m >= 0 && m <= 59;
  const rng = t.match(/(?:kl\.?|klokka|klokken)?\s*(?<![\d.:])(\d{1,2})[:.](\d{2})\s*(?:-|–|—|til)\s*(\d{1,2})[:.](\d{2})(?![\d.:])/i);
  if (rng && ok(+rng[1], +rng[2]) && ok(+rng[3], +rng[4]) && (/[:]/.test(rng[0]) || /kl|klokk/i.test(rng[0]) || +rng[2] > 12)) {
    return { start: `${pad(+rng[1])}:${rng[2]}`, end: `${pad(+rng[3])}:${rng[4]}` };
  }
  const kl = t.match(/(?<![a-zæøå])(?:kl\.?|klokka|klokken)\s*(\d{1,2})(?:[:.](\d{2}))?(?![\d])/i);
  if (kl && ok(+kl[1], +(kl[2] ?? 0))) return { start: `${pad(+kl[1])}:${kl[2] ?? '00'}`, end: null };
  const col = t.match(/(?<![\d.:])(\d{1,2}):(\d{2})(?![\d:])/);
  if (col && ok(+col[1], +col[2])) return { start: `${pad(+col[1])}:${col[2]}`, end: null };
  // «14.45» er et klokkeslett bare når minuttene ikke kan være en måned (> 12) og det ikke er en del av en dato (14.12.2026).
  for (const m of t.matchAll(/(?<![\d.:])(\d{1,2})\.(\d{2})(?![\d.:]|\.\d)/g)) {
    if (+m[2] > 12 && ok(+m[1], +m[2])) return { start: `${pad(+m[1])}:${m[2]}`, end: null };
  }
  return null;
}

/** Adressen i meldingen, pent skrevet («Hoffsveien 4, Skøyen»), eller null. */
export function adresseIMelding(text) {
  const one = String(text ?? '').replace(/\r\n?/g, '\n').replace(/[ \t]+/g, ' ');
  const tidy = (s) => {
    let a = clean(s).replace(/[\s,.:;–-]+$/, '');
    if (!a) return null;
    // «HOFFSVEIEN 4 skøyen» → «Hoffsveien 4, Skøyen»
    const m = a.match(/^(.+?\s\d{1,4}(?:\s?[A-Za-z](?![\p{L}]))?)(?:\s*,\s*|\s+)(?:(\d{4})\s+)?([\p{L}][\p{L}-]+(?:\s[\p{L}][\p{L}-]+)?)$/u);
    if (m && !NOT_PLACE.test(m[3].split(' ')[0])) a = `${m[1].trim()}, ${m[2] ? `${m[2]} ` : ''}${m[3]}`;
    a = a.split(/\s*,\s*/).map((p) => (p === p.toUpperCase() && /[A-ZÆØÅ]{2}/.test(p) ? niceCase(p) : cap(p))).join(', ');
    return a.length > 80 ? a.slice(0, 80).trim() : a;
  };
  // «ny adresse er …», «Adresse: …», «Oppmøte: …», «Oppmøtested er …»
  const lead = one.match(/(?:^|[^\p{L}])(?:ny\s+)?(?:adresse|adressen|oppmøtested|oppmøte|møtested)(?:\s+er|\s+blir|\s*:)\s*([^\n;!?]+?)(?=\s*(?:\n|;|[.!?](?:\s|$)|$))/iu);
  if (lead) {
    const a = tidy(lead[1]);
    if (a && !PHONE_RE.test(a)) return a;
  }
  // «Gateveien 12», «Bogstadveien 12B, 0355 Oslo»
  const st = one.match(new RegExp(`(?<![\\p{L}])([\\p{L}][\\p{L}.-]*${STREET}(?:\\s+[\\p{L}]+)?)\\s+(\\d{1,4}(?:\\s?[A-Za-z](?![\\p{L}]))?)(?![\\d:]|\\.\\d)(?:\\s*,?\\s*(\\d{4}\\s+)?([\\p{L}][\\p{L}-]+)(?=\\s*(?:[.,;!?\\n]|$)))?`, 'iu'));
  if (st) {
    const city = st[4] && !NOT_PLACE.test(st[4]) ? `, ${st[3] ? st[3].trim() + ' ' : ''}${st[4]}` : '';
    return tidy(`${st[1]} ${st[2]}${city}`);
  }
  return null;
}

/** Telefonnummeret i meldingen («22 49 01 73»), eller null. */
export const telefonIMelding = (text) => { const m = String(text ?? '').match(PHONE_RE); return m ? clean(m[0]) : null; };

/** Setningene om avbestilling, gebyr eller endring («Unngå avbestillingsgebyr avbestill 24 timer før avtale.»), eller null. */
export function avbestillingIMelding(text) {
  const s = sentencesOf(text).filter((x) => /avbestill|avlys|gebyr|ikke\s+møtt/i.test(x));
  if (!s.length) return null;
  const out = s.map((x) => clean(x.replace(PHONE_RE, '').replace(/(?:^|\s)(?:på\s+)?(?:tlf|telefon)\.?\s*$/i, ''))).filter(Boolean).join(' ');
  return out ? cap(out.replace(/[^.!?]$/, (c) => `${c}.`)) : null;
}

/** Navnet på stedet som sendte meldingen: signaturen («Hilsen X», «Mvh X»), «fra X» eller «hos X». */
export function avsenderIMelding(text) {
  const s = senderOf(text);
  if (s) return s;
  const hos = String(text ?? '').match(/(?<![\p{L}])hos\s+([A-ZÆØÅ][\p{L}.&'-]*(?:\s+[A-ZÆØÅ][\p{L}.&'-]*){0,4})/u);
  return hos ? niceCase(hos[1].replace(/[.,]+$/, '')) : null;
}

/** «Frisørtime» + «Påhåret Studio Hoff» → «Frisørtime – Påhåret Studio Hoff», høyst ca. 40 tegn. */
export function meldingTittel(label, business) {
  if (!business) return label || 'Avtale';
  if (!label) return kort(business, 40);
  const room = 40 - label.length - 3;
  return `${label} – ${kort(business, Math.max(12, room))}`;
}
function kort(s, max) {
  const t = clean(s);
  if (t.length <= max) return t;
  const words = t.split(' ');
  let out = '';
  for (const w of words) { if ((out ? `${out} ${w}` : w).length > max - 1) break; out = out ? `${out} ${w}` : w; }
  return `${out || t.slice(0, max - 1)}…`;
}

/** Hele tolkningen av en innlimt melding. */
export function tolkMelding(text) {
  const orig = String(text ?? '').replace(/\r\n?/g, '\n').trim();
  const lo = orig.toLowerCase();
  const business = avsenderIMelding(orig);
  // Typen fra navnet først (det er mest presist), så fra resten av teksten.
  const byName = business ? MELDING_TYPER.find(([re]) => re.test(business.toLowerCase())) : null;
  const kind = byName ?? MELDING_TYPER.find(([re]) => re.test(lo));
  const type = kind ? kind[1] : 'annet';
  const label = kind ? kind[2] : '';
  const tid = klokkeslettIMelding(orig);
  const phone = telefonIMelding(orig);
  const cancel = avbestillingIMelding(orig);
  const note = [phone ? `Tlf: ${phone}` : null, cancel ? `Avbestilling: ${cancel}` : null].filter(Boolean).join('\n');
  return {
    melding: erInnlimtMelding(orig), type, label, title: meldingTittel(label, business), business: business ?? null,
    address: adresseIMelding(orig), phone, cancel, start: tid?.start ?? null, end: tid?.end ?? null,
    note: note ? `${note}\n\n${orig}` : orig,
  };
}
