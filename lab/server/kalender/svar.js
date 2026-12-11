// Svarsiden for gjester uten innlogging: lenkene «Ja / Kanskje / Nei» i kalender-e-posten.
//
//   GET  /kalender/svar/:token[?s=ja|kanskje|nei]  → siden med hendelsen og tre knapper (svaret i lenken er forhåndsvalgt)
//   POST /kalender/svar/:token  (skjema, s=ja|kanskje|nei) → lagrer svaret hos gjesten, varsler arrangøren, viser kvittering
//   GET  /kalender/svar/:token/invite.ics → hendelsen som iCalendar (METHOD:PUBLISH, samme UID) for «Legg til i kalender»
//
// GET endrer aldri noe: e-postprogrammer og virusskannere åpner lenker av seg selv. Svaret lagres først når gjesten trykker.
// Tokenet er signert (utsending.js) og gjelder én gjest i én hendelse. Fjernes gjesten eller hendelsen, virker det ikke lenger.
// Registreres i server/index.js FØR secureHeaders, med egen streng CSP: ingen skript, stilark fra samme opphav og fontene,
// skjema bare til samme opphav, ingen ramme.
import { lesSvarToken } from './utsending.js';
import { setRsvpStatus44, icsUid } from './invites.js';
import { buildInviteIcs } from './ics.js';
import { naarTekst } from './invitasjon-epost.js';

export const SVAR_CSP = [
  "default-src 'none'",
  "style-src 'self' https://fonts.googleapis.com",
  'font-src https://fonts.gstatic.com',
  "img-src 'self'",
  "form-action 'self'",
  "base-uri 'none'",
  "frame-ancestors 'none'",
].join('; ');
const HODER = { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Security-Policy': SVAR_CSP, 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'X-Robots-Tag': 'noindex' };
const SVAR = { ja: 'accepted', kanskje: 'tentative', nei: 'declined' };
const ORD = { accepted: 'Ja', tentative: 'Kanskje', declined: 'Nei' };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);

function side({ tittel, kick, innhold }) {
  return `<!doctype html>
<html lang="nb" data-kal-app>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="referrer" content="no-referrer">
<meta name="robots" content="noindex">
<title>${esc(tittel)} · Skjold Kalender</title>
<link href="https://fonts.googleapis.com/css2?family=Newsreader:opsz,wght@6..72,500&family=Manrope:wght@400;600;700&family=IBM+Plex+Mono:wght@500;600&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/assets/css/tokens.css">
<link rel="stylesheet" href="/assets/css/pages/kalender-svar.css">
</head>
<body class="ks-body">
<main class="ks-kort">
  <span class="ks-merke">SKJOLD</span>
  <span class="ks-kick">${esc(kick)}</span>
  ${innhold}
</main>
</body>
</html>`;
}
const feilside = (c, tittel, tekst, status = 404) => c.body(side({ tittel, kick: 'Skjold Kalender', innhold: `<h1 class="ks-tittel">${esc(tittel)}</h1><p class="ks-tekst">${esc(tekst)}</p>` }), status, HODER);
const UGYLDIG = ['Lenken virker ikke', 'Invitasjonen finnes ikke lenger. Kanskje er avtalen avlyst, eller arrangøren har fjernet deg fra gjestelisten.'];

/** Er avtalen over (mer enn ett døgn siden slutt)? Da tas ikke svar imot. */
const over = (ev, now = Date.now()) => { const e = Date.parse(ev.allDay ? `${ev.end ?? ev.date}T00:00:00Z` : ev.end ?? ev.start); return Number.isFinite(e) && e < now - 86400_000; };

function detaljer(ev, r) {
  const rad = (k, v) => `<div class="ks-rad"><dt>${esc(k)}</dt><dd>${v}</dd></div>`;
  return `<h1 class="ks-tittel">${esc(ev.title)}</h1>
  <dl class="ks-detaljer">${rad('Når', esc(naarTekst(ev)))}${ev.room ? rad('Hvor', esc(ev.room)) : ''}${rad('Arrangør', esc(r.organizer.name))}</dl>
  ${ev.note ? `<p class="ks-notat">${esc(ev.note)}</p>` : ''}`;
}
function knapper(token, valgt, naa) {
  return `<form class="ks-svar" method="post" action="/kalender/svar/${esc(token)}">
    ${Object.entries(SVAR).map(([k, st]) => `<button class="ks-knapp${st === valgt ? ' ks-valgt' : ''}${st === naa ? ' ks-na' : ''}" type="submit" name="s" value="${k}">${ORD[st]}</button>`).join('')}
  </form>`;
}

export function mountKalenderSvar(app) {
  app.get('/kalender/svar/:token/invite.ics', (c) => {
    const t = lesSvarToken(c.req.param('token')), r = t && setRsvpStatus44(t.org, t.eid, t.nonce, null);
    if (!r?.ev) return feilside(c, ...UGYLDIG);
    const ics = buildInviteIcs(r.ev, { method: 'PUBLISH', uid: icsUid(r.eventId), seq: r.seq, organizer: r.organizer });
    return c.body(ics, 200, { 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': 'attachment; filename="invite.ics"', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  });
  app.get('/kalender/svar/:token', (c) => {
    const token = c.req.param('token'), t = lesSvarToken(token), r = t && setRsvpStatus44(t.org, t.eid, t.nonce, null);
    if (!r?.ev) return feilside(c, ...UGYLDIG);
    const valgt = SVAR[c.req.query('s')] ?? null, naa = SVAR[{ accepted: 'ja', tentative: 'kanskje', declined: 'nei' }[r.attendee.status]] ?? null;
    if (over(r.ev)) return c.body(side({ tittel: r.ev.title, kick: 'Invitasjon', innhold: `${detaljer(r.ev, r)}<p class="ks-tekst">Avtalen er over, så svaret kan ikke endres.</p>` }), 200, HODER);
    const hilsen = r.attendee.name ? `Hei, ${r.attendee.name}.` : 'Hei.';
    const linje = naa ? `Du har svart «${ORD[naa]}». Trykk på et annet svar for å endre det.` : valgt ? `Trykk «${ORD[valgt]}» for å sende svaret.` : 'Kommer du?';
    return c.body(side({ tittel: r.ev.title, kick: 'Invitasjon', innhold: `${detaljer(r.ev, r)}<p class="ks-tekst">${esc(hilsen)} ${esc(linje)}</p>${knapper(token, valgt, naa)}
      <a class="ks-lenke" href="/kalender/svar/${esc(token)}/invite.ics">Legg til i kalender</a>` }), 200, HODER);
  });
  app.post('/kalender/svar/:token', async (c) => {
    const token = c.req.param('token'), t = lesSvarToken(token);
    const peek = t && setRsvpStatus44(t.org, t.eid, t.nonce, null);
    if (!peek?.ev) return feilside(c, ...UGYLDIG);
    if (over(peek.ev)) return feilside(c, 'Avtalen er over', 'Svaret kan ikke endres etter at avtalen er ferdig.', 410);
    const b = await c.req.parseBody().catch(() => ({}));
    const st = SVAR[String(b?.s ?? '')];
    if (!st) return feilside(c, 'Velg et svar', 'Trykk Ja, Kanskje eller Nei.', 400);
    const r = setRsvpStatus44(t.org, t.eid, t.nonce, st);
    const takk = { accepted: 'Så fint! Arrangøren får beskjed om at du kommer.', tentative: 'Arrangøren får beskjed om at du kanskje kommer.', declined: 'Arrangøren får beskjed om at du ikke kommer.' }[st];
    return c.body(side({ tittel: r.ev.title, kick: 'Svaret er sendt', innhold: `${detaljer(r.ev, r)}<p class="ks-tekst ks-ok">Du har svart «${ORD[st]}». ${esc(takk)}</p>
      <p class="ks-tekst">Vil du endre svaret, trykker du på et annet.</p>${knapper(token, null, st)}
      <a class="ks-lenke" href="/kalender/svar/${esc(token)}/invite.ics">Legg til i kalender</a>` }), 200, HODER);
  });
}
