// Kalender og Bursdager: monterer alle rutene i domenet. server/index.js kaller funksjonene nøyaktig der de gamle
// monteringene sto, fordi rekkefølgen er bærende (Hono kjører handlere og mellomvare i registreringsrekkefølge):
//   mountBirthdays(app)      – /api/birthdays (bilder før resten), /api/widgets/birthdays og /api/apps/kalender (oppdatering av appen)
//   mountKalenderFront(app)  – rutene som må stå før /api/kalender og før de innebygde kalenderne fra Media og Abonnementer
//   mountKalender(app)       – kalenderlista, hendelsene, vær, widget, companion-token og selve /api/kalender (etter mellomvarene
//                              mediaCalendarsMw43 og abCalendarsMw42, som legger «Media» og «Abonnementer» inn i kalenderlista)
// Filene:
//   events.js         – kildene (skolens iCal, Canvas, Bursdager, Google, lokale), eventsFor, CRUD, søk, /api/kalender og widget-grunnsvaret
//   ical.js           – iCal-tolking og utvidelse av gjentakelser (RRULE, tidssoner)
//   calendars.js      – Kalender-appens kalendere (visning, farger, egne), appCalendar på hendelser, vær 16 dager, widget-tillegget,
//                       companion-token og Glimt i Kalender (/api/assist source:'calendar')
//   four-calendars.js – de fire kalenderne (Personlig, Bursdager, Skole, Helligdager), opprydding/angre, skole-URL, Google-velgeren
//   external.js       – egne kalendere fra iCal-abonnement og Home Assistant
//   google.js         – Google-kalendere i Kalender-appen (hovedkalender og flere kalendere)
//   subjects.js       – fagfarger, prøve/eksamen/frist og adresse + kart på hendelser
//   invites.js        – deltakere og invitasjoner (.ics), konflikter (etag), brukerliste og adresseforslag
//   ics.js            – iCalendar for invitasjoner (RFC 5545/5546: REQUEST, CANCEL og PUBLISH, VTIMEZONE, RRULE, VALARM)
//   utsending.js      – kalender-e-post: egen SMTP eller Skjold Post (Skjold Cloud), utboks med nye forsøk, svartoken
//   invitasjon-epost.js – tid på norsk og e-posten (HTML og tekst) for egen SMTP
//   svar.js           – svarsiden for gjester (/kalender/svar/:token: Ja / Kanskje / Nei uten innlogging, invite.ics)
//   paminnelser.js    – påminnelse på e-post før hendelsen (bakgrunnsjobben kalender-paminnelser)
//   booking.js        – booking-lenker: bookingsider, forespørsler, godkjenning og siden for gjesten (/book/:token)
//   booking-regler.js – reglene for bookingsidene og ledighetsberegningen (ren logikk)
//   glimt.js          – «Beskriv med Glimt» og ✦ Spør i kalendersøket
//   glimt-search.js   – søk med Glimt (POST /api/kalender/glimt/search) og testvarsel
//   quick.js          – rask time (AI-jobbkø)
//   app-update.js     – oppdatering av Kalender-appen (GitHub-releasene)
//   notat.js          – synk med Skjold Notat (kalenderen «Notat», skriving tilbake og API-et Notat bruker)
//   birthdays.js      – Bursdager (Google, Home Assistant, påminnelser, widget)
//   birthday-photos.js – bilder av personer i Bursdager
import { authOrToken } from '../mobile.js';
// Importrekkefølgen følger den gamle rekkefølgen i server/index.js: modulene registrerer kilder og dekoratører i events.js
// når de lastes (subjects før invites osv.), og rekkefølgen bestemmer feltrekkefølgen i hendelsene.
import birthdaysApi, { widgetOut as birthdaysWidget } from './birthdays.js';
import calendarApi from './events.js';
import calendarQuickApi from './quick.js';
import kal37Api from './subjects.js';
import { cals39Api, googleMap39Api } from './four-calendars.js';
import { birthdays41Api } from './birthday-photos.js';
import { kalender41Api } from './glimt-search.js';
import { kalUpdate43Api } from './app-update.js';
import { kal44Api, kalEventsMw44 } from './invites.js';
import { mountKalenderSvar as mountSvar } from './svar.js';
import './paminnelser.js'; // registrerer bakgrunnsjobben for påminnelser på e-post
import { bookingApi, mountBookingSide } from './booking.js'; // booking-lenker (registrerer kilden «Bookinger»)
import { haApi as kal35HaApi } from './external.js';
import { describeApi as calendarDescribeApi, searchAiMiddleware as calendarSearchAi } from './glimt.js';
import { calendarsApi as kalCalendarsApi, weatherApi as kalWeatherApi, eventsMiddleware as kalEventsMw, widgetApi as calendarWidgetApi, companionApi } from './calendars.js';
import { notatApi, notatEventsMw } from './notat.js'; // etter calendars.js: kalenderen «Notat» registrerer seg i external.js

/** Bursdager (per bruker, Google Kalender og Home Assistant) med bilder av personer, widget-svaret og oppdatering av Kalender-appen. */
export function mountBirthdays(app) {
  app.route('/api/birthdays', birthdays41Api); // bilder av personer (før resten av /api/birthdays)
  app.route('/api/birthdays', birthdaysApi);
  app.get('/api/widgets/birthdays', authOrToken, (c) => c.json(birthdaysWidget(c.get('user'))));
  app.route('/api/apps/kalender', kalUpdate43Api); // /latest?platform=mac|android&channel=stabil|beta (uinnlogget) og /:versjon/:fil
}

/** Svarsiden for gjester (/kalender/svar/:token) og bookingsiden (/book/:token), uten innlogging. Monteres i server/index.js FØR secureHeaders (egen CSP). */
export function mountKalenderSvar(app) { mountSvar(app); mountBookingSide(app); }

/** Rutene som må stå før /api/kalender og før de innebygde kalenderne (Media, Abonnementer). */
export function mountKalenderFront(app) {
  app.route('/api/kalender/booking', bookingApi); // booking-lenker: sider og forespørsler (eieren)
  app.route('/api/kalender/notat', notatApi); // synk med Skjold Notat: egen tilgang (økt eller kalender:synk), før authOrToken i events.js
  app.route('/api', kal44Api); // /kalender/events/:id/invite, /kalender/invites, /users/directory, /geo/address
  app.route('/api', kalender41Api); // /kalender/glimt/search, /calendar/ask, /kalender/notify/test, /push/test
  app.route('/api/kalender/describe', calendarDescribeApi); // «Beskriv med Glimt»
  app.use('/api/kalender/search', calendarSearchAi); // ?ai=1 → Glimt-svar, ellers det vanlige søket
  app.route('/api/kalender/quick', calendarQuickApi);
  app.route('/api/kalender/ha', kal35HaApi);
  app.route('/api/kalender', kal37Api); // /subjects (fagfarger) og /geo (adresse + kart)
}

/** Kalenderlista, hendelsene, vær, widget og /api/kalender. Etter mellomvarene for de innebygde kalenderne. */
export function mountKalender(app) {
  app.route('/api/kalender/calendars', cals39Api); // fire kalendere, opprydding/angre, nye felt (før calendars.js)
  app.route('/api/kalender/google', googleMap39Api); // GET/PUT /mapping
  app.route('/api/kalender/calendars', kalCalendarsApi);
  app.route('/api/kalender/weather', kalWeatherApi);
  // Hendelser: først invites.js (attendees og geo, etag-konflikter, avlysning ved sletting), så calendars.js (appCalendar,
  // sanntid «kalender»), så handlerne i events.js.
  app.use('/api/kalender/events/*', notatEventsMw); // Notat-hendelser endres i Notat (skrives tilbake), før de andre
  app.use('/api/kalender/events', kalEventsMw44, kalEventsMw);
  app.use('/api/kalender/events/*', kalEventsMw44, kalEventsMw);
  app.route('/api/tokens/companion', companionApi); // «Logg inn med Homelab-appen»: eget token for Kalender (økt eller token med finance:write)
  app.route('/api/calendar/quick', calendarQuickApi);
  app.route('/api/kalender', calendarApi);
  app.route('/api/widgets/calendar', calendarWidgetApi); // grunnsvaret (events.js) + Kalender-appens tillegg (calendars.js) i én handler
}
