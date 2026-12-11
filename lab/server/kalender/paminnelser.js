// Påminnelse på e-post før en hendelse (emailReminder: 10m, 1h eller day på hendelsen, invites.js).
//
// Bakgrunnsjobben «kalender-paminnelser» går hvert minutt. For hver bruker med påminnelse på minst én hendelse leses
// hendelsene fra i dag til i overmorgen (Oslo-dato, så gjentakelser er med). Når tiden er inne (start − varsel ≤ nå < start)
// sendes påminnelsen én gang per forekomst til eieren og til gjestene som har sagt ja (e-postgjester, og brukere på
// serveren med kjent e-postadresse). Uten vei for e-post (ingen SMTP og ingen Skjold Cloud) hoppes det over.
// Heldagshendelser regnes fra midnatt (Oslo) den dagen.
import { listUsers } from '../auth/session.js';
import { osloDate, addDays } from '../dates/oslo.js';
import { registerJob } from '../jobs/index.js';
import { eventsFor, osloAt } from './events.js';
import { eventStateOf44, saveEventState44, baseId44 } from './invites.js';
import { sendKalenderEpost, transport, brukerEpost, arrangor } from './utsending.js';
import { naarTekst, omTekst } from './invitasjon-epost.js';

export const PAMINNELSE_MIN = { '10m': 10, '1h': 60, day: 1440 };
const startMs = (e) => (e.allDay ? osloAt(e.date) : Date.parse(e.start));

/** Mottakerne for en påminnelse: eieren og gjestene som har sagt ja. Unike adresser. */
export function mottakere(u, x) {
  const list = [brukerEpost(u)];
  for (const a of x.attendees ?? []) {
    if (a.status !== 'accepted') continue;
    list.push(a.email ?? (a.userId ? brukerEpost(a.userId) : null));
  }
  return [...new Set(list.filter(Boolean).map((s) => String(s).toLowerCase()))];
}

/** Én runde for én bruker. → antall påminnelser sendt (eller lagt i utboksen) */
export async function paminnelserFor(u, now = Date.now()) {
  const state = eventStateOf44(u);
  const med = Object.entries(state).filter(([, x]) => PAMINNELSE_MIN[x?.epostVarsel]);
  if (!med.length || !transport(u)) return 0;
  const today = osloDate(now);
  const { events } = await eventsFor(u, today, addDays(today, 2));
  let n = 0;
  for (const e of events) {
    const k = baseId44(e.id), x = state[k], min = PAMINNELSE_MIN[x?.epostVarsel];
    if (!min) continue;
    const s = startMs(e);
    if (!Number.isFinite(s) || now < s - min * 60_000 || now >= s) continue;
    const sendt = x.paminnet ?? {};
    if (sendt[e.id]) continue;
    // Merk først, så en treg sending ikke gir dobbel påminnelse i neste runde.
    const ny = Object.fromEntries(Object.entries({ ...sendt, [e.id]: now }).sort((a, b) => b[1] - a[1]).slice(0, 50));
    saveEventState44(u, e.id, { paminnet: ny });
    const org = arrangor(u);
    for (const to of mottakere(u, x)) {
      try {
        await sendKalenderEpost(u, { type: 'paminnelse', to, eventId: k, data: {
          fraNavn: org.name, arrangor: org.name, tittel: e.title, naar: naarTekst(e), dato: e.date, sted: e.room ?? '', beskrivelse: e.note ?? '',
          om: omTekst((s - now) / 60_000), gjester: (x.attendees ?? []).map((a) => ({ navn: a.name || a.email || '', status: a.status })),
        } });
        n++;
      } catch (err) { console.warn('[kalender] påminnelse:', String(err?.message ?? err).slice(0, 120)); }
    }
  }
  return n;
}

/** Bakgrunnsjobben: alle brukere. */
export async function sendPaminnelser(now = Date.now()) {
  let n = 0;
  for (const usr of listUsers()) {
    try { n += await paminnelserFor(usr.id, now); } catch (e) { console.warn('[kalender] påminnelser:', String(e?.message ?? e).slice(0, 120)); }
  }
  return n;
}

registerJob('kalender-paminnelser', 60_000, () => sendPaminnelser(), { note: 'Påminnelse på e-post før hendelser (10 min, 1 t eller 1 dag)' });
