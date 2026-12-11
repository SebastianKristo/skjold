// Skjold Cloud for appene: et skrivebeskyttet sammendrag for Innstillinger → Konto og sikkerhet → Skjold Cloud på iOS og Android.
//
//   GET  /api/admin/cloud/status          → sammendraget (api/skjold-cloud-status.schema.json)
//   POST /api/admin/cloud/status/report   → send adressene nå → sammendraget (høyst én gang i minuttet)
//
// Hvorfor et eget endepunkt og ikke authOrToken på GET /api/admin/cloud (docs/sikkerhet.md, docs/skjold-cloud.md):
//   - GET /api/admin/cloud spør også Skjold Cloud om kodene som venter (pollKoder) og sender kodene, lenkene og nøkkeltilstanden.
//     Appene trenger ingenting av det. Her er svaret bare det appene viser, og kallet sender aldri noe til Skjold Cloud.
//   - Alt som endrer koblingen (kode, nøkkel, koble fra, Kalender av/på, Cloud-adressen) ligger fortsatt bak økt i api.js.
//     Et app-token som kommer på avveie, kan dermed ikke koble serveren til en annen Skjold Cloud-konto eller fra.
//   - «Send adressene nå» godtar app-token: den sender bare hjerteslaget Skjold Cloud allerede får hvert 2. minutt, til den Skjold Cloud
//     serveren allerede er koblet til, med hemmeligheten som blir på serveren. Grensen på ett minutt hindrer at den brukes til å
//     hamre på Skjold Cloud.
// Bare administrator, og aldri under «Logg inn som». Ingen hemmeligheter: ikke server_secret, ikke koblingsnøkkelen, ikke serverId
// og ikke kodene. Visningstekstene (label, sistSendtTekst …) lages her, i Oslo-tid, så appene viser dem som de er.
import { Hono } from 'hono';
import { isAdmin } from '../auth/session.js';
import { authOrToken } from '../mobile.js';
import { osloParts, osloDate, addDays } from '../dates/oslo.js';
import { status, meldAlle } from './kobling.js';

const NS = { 'Cache-Control': 'no-store' };
/** Siden på web der koblingen endres (åpnes fra «Åpne i nettleseren»). */
export const WEB_STI = '/#/innstillinger/konto';
/** «Send adressene nå» fra appene: høyst så ofte. */
export const SEND_MINST_MS = 60_000;
let sistSendtFraApp = 0;
/** Tester: glem grensen for «Send adressene nå». */
export const _nullstillAppStatus = () => { sistSendtFraApp = 0; };

const pad = (n) => String(n).padStart(2, '0');
/** «I dag kl. 14:05», «I går kl. 23:10» eller «02.12.2026 kl. 08:00», alltid i Oslo-tid. */
export function tidTekst(iso, naa = Date.now()) {
  const p = iso ? osloParts(iso) : null;
  if (!p) return '';
  const kl = `kl. ${pad(p.hour)}:${pad(p.minute)}`;
  const idag = osloDate(naa);
  if (p.date === idag) return `I dag ${kl}`;
  if (p.date === addDays(idag, -1)) return `I går ${kl}`;
  return `${pad(p.day)}.${pad(p.month)}.${p.year} ${kl}`;
}

const host = (u) => { try { return new URL(u).hostname; } catch { return ''; } };
/** Tailscale: MagicDNS-navn (*.ts.net) eller en adresse i 100.64.0.0/10. */
const erTailscale = (u) => { const h = host(u); const m = /^100\.(\d+)\.\d+\.\d+$/.exec(h); return /\.ts\.net$/i.test(h) || (!!m && +m[1] >= 64 && +m[1] <= 127); };
/** Adressene med type og navn til visning: Ute, Hjemme, Tailscale. */
export function adresseListe(a) {
  const ut = [];
  if (a?.remote) ut.push({ type: 'ute', label: 'Ute', url: a.remote });
  for (const u of a?.local ?? []) ut.push(erTailscale(u) ? { type: 'tailscale', label: 'Tailscale', url: u } : { type: 'hjemme', label: 'Hjemme', url: u });
  return ut;
}

/** Én tjeneste i sammendraget. tilstand: koblet | feil | ikke-koblet | av | ulesbar. ikon: ok | feil | av | venter. */
function tjeneste(x, naa) {
  const m = x.sistMeldt;
  let tilstand, label, ikon;
  if (!x.onsket && !x.koblet) { tilstand = 'av'; label = 'Av'; ikon = 'av'; }
  else if (x.ulesbar) { tilstand = 'ulesbar'; label = 'Må kobles på nytt'; ikon = 'feil'; }
  else if (!x.koblet) { tilstand = 'ikke-koblet'; label = 'Ikke koblet'; ikon = 'venter'; }
  else if (m && !m.ok) { tilstand = 'feil'; label = 'Koblet, men siste sending feilet'; ikon = 'feil'; }
  else { tilstand = 'koblet'; label = 'Koblet'; ikon = 'ok'; }
  return {
    hvem: x.hvem, kind: x.kind, navn: x.navn,
    onsket: x.onsket, koblet: x.koblet, tilstand, label, ikon,
    kobletAt: x.kobletAt,
    kobletTekst: x.kobletAt ? `Koblet ${tidTekst(x.kobletAt, naa).replace(/^I (dag|går)/, (s) => s.toLowerCase())} med ${x.med === 'nøkkel' ? 'koblingsnøkkel' : 'kode'}` : '',
    konto: x.konto ? { navn: x.konto.name || '', epost: x.konto.email || '' } : null,
    adresser: adresseListe(x.adresser),
    sistSendt: m?.at ?? null,
    sistSendtTekst: m ? tidTekst(m.at, naa) : x.koblet ? 'Ikke sendt ennå' : '',
    feil: x.ulesbar ? 'Koblingen kan ikke leses fordi serverhemmeligheten er endret. Koble fra og koble til på nytt på web.' : (m && !m.ok ? m.feil || 'Skjold Cloud svarte ikke' : ''),
  };
}

/** Sammendraget appene viser. Leser bare det som er lagret (og adressene); sender ingenting til Skjold Cloud. */
export async function appStatus({ env = process.env, naa = Date.now() } = {}) {
  const s = await status({ env });
  const tjenester = s.servere.map((x) => tjeneste(x, naa));
  const lab = tjenester[0];
  const konto = tjenester.find((t) => t.konto)?.konto ?? null;
  const sist = tjenester.map((t) => t.sistSendt).filter(Boolean).sort().at(-1) ?? null;
  const feil = tjenester.some((t) => t.ikon === 'feil');
  const label = !lab.koblet ? 'Ikke koblet til Skjold Cloud' : feil ? 'Koblet, men noe må sjekkes' : 'Koblet til Skjold Cloud';
  return {
    koblet: lab.koblet,
    kalender: s.kalender,
    label,
    ikon: !lab.koblet ? (lab.ikon === 'feil' ? 'feil' : 'venter') : feil ? 'feil' : 'ok',
    beskrivelse: lab.koblet
      ? 'Skjoldlab og Skjold Kalender vises som tjenester i Skjold Cloud. Adressene sendes av seg selv når de endrer seg.'
      : 'Koble til på web under Innstillinger → Konto og sikkerhet → Skjold Cloud.',
    cloudUrl: s.cloudUrl,
    konto,
    kontoTekst: konto ? [konto.navn, konto.epost].filter(Boolean).join(' · ') : '',
    tjenester,
    sistSendt: sist,
    sistSendtTekst: sist ? tidTekst(sist, naa) : '',
    melding: s.melding || '',
    kanSende: tjenester.some((t) => t.koblet),
    webSti: WEB_STI,
    oppdatert: new Date(naa).toISOString(),
  };
}

export const cloudStatusApi = new Hono();
cloudStatusApi.use('*', authOrToken, async (c, next) => {
  if (!isAdmin(c.get('user')) || c.get('impersonation')?.target) return c.json({ error: 'Bare administratorer kan se Skjold Cloud-koblingen' }, 403, NS);
  await next();
});
cloudStatusApi.get('/', async (c) => c.json(await appStatus(), 200, NS));
cloudStatusApi.post('/report', async (c) => {
  const naa = Date.now();
  if (naa - sistSendtFraApp < SEND_MINST_MS) {
    return c.json({ error: 'Adressene ble sendt for under ett minutt siden. Prøv igjen om litt.', code: 'RATE_LIMITED' }, 429, { ...NS, 'Retry-After': String(Math.ceil((SEND_MINST_MS - (naa - sistSendtFraApp)) / 1000)) });
  }
  sistSendtFraApp = naa;
  await meldAlle({ tving: true });
  return c.json(await appStatus(), 200, NS);
});
