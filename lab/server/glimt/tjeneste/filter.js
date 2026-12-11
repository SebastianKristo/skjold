// Hva Skjold Glimt aldri får se: økonomi, helse og hemmeligheter.
//
// Regelen (docs/glimt-tjeneste.md): «Finansdata forlater aldri huset». Skjold Glimt er en egen tjeneste, så alt som går dit, regnes
// som at det forlater Skjoldlab. Derfor filtreres minnet og samtalene før de sendes, og før de legges i systemprompten for svar som
// strømmes til Skjold Glimt. Filteret er med vilje strengt: heller ett minne for mye holdt tilbake enn ett for lite.
//
// Det som holdes tilbake, finnes fortsatt i Skjoldlab. Brukeren ser og endrer det der. Skjold Glimt får 404 på det.
// Verktøy (Økonomi, Helse, Mine data, kalender, nett) brukes aldri i svar til Skjold Glimt.

const R = (s) => new RegExp(s, 'iu');
const B = '(?<![\\p{L}\\d])';
// Økonomi: ord som peker på penger, konto og gjeld. Ordstammer, så bøyninger og sammensetninger («lønnskonto», «boliglånet») treffer.
const OKONOMI = R(`${B}(konto|kontonummer|saldo|lønn|lønna|lønnen|gjeld|lån|boliglån|studielån|kredittkort|bankkort|kortnummer|bank|nettbank|budsjett|forbruk|utgift|inntekt|sparing|sparekonto|aksje|fond|krypto|bitcoin|skatt|skattemelding|faktura|regning|purring|inkasso|kvittering|transaksjon|vipps|betaling|abonnement|husleie|formue|pensjon|renter?|avdrag|finans|økonomi|kr\\b|kroner|\\d[\\d  .]*\\s?(kr|kroner|nok|,-))`);
// Helse: diagnose, behandling, kropp og sinn.
const HELSE = R(`${B}(lege|fastlege|legevakt|sykehus|diagnose|medisin|tablett|resept|dose|allergi|sykdom|syk\\b|kreft|diabetes|astma|depresjon|angst|adhd|psykolog|psykiater|terapi|terapeut|behandling|operasjon|graviditet|gravid|menstruasjon|blodtrykk|blodsukker|vekt\\b|kilo\\b|bmi|helse|tannlege|fysio|fysioterapeut|kiropraktor|optiker|vaksine|symptom)`);
// Hemmeligheter og id-numre.
const HEMMELIG = R(`${B}(passord|pin|pinkode|kode til|personnummer|fødselsnummer|bankid|token|api-?nøkkel|hemmelig)|\\b\\d{11}\\b|\\b\\d{4}[ .]?\\d{2}[ .]?\\d{5}\\b`);

/** Er teksten sensitiv (økonomi, helse eller hemmelighet)? */
export function erSensitiv(tekst) {
  const t = String(tekst ?? '');
  return OKONOMI.test(t) || HELSE.test(t) || HEMMELIG.test(t);
}
/** Kilder i AI-minnet som alltid holdes tilbake (Claude-minnets områder, Økonomi og Helse). */
const SENSITIV_KILDE = R('(økonomi|finans|helse|kvittering|bank|lønn)');
export const minneSkjult = (m) => erSensitiv(m?.text) || SENSITIV_KILDE.test(String(m?.src ?? ''));

/** «Glimt husker»-typene som er helse (lege, tannlege osv.). Bare frisør og annet kan vises. */
const HELSETYPER = new Set(['lege', 'tannlege', 'fysio', 'optiker', 'psykolog']);
export const huskerSkjult = (m) => HELSETYPER.has(m?.type) || erSensitiv([m?.match, m?.title, m?.note].join(' '));

/** Samtaler som aldri vises i Skjold Glimt: systemsamtaler (kvitteringer, skanninger), Økonomi-personaen, samtaler som har
 *  brukt Økonomi- eller Helse-verktøy, og samtaler der en melding er sensitiv. */
export function samtaleSkjult(r, meldinger = null) {
  if (r?.kind) return true;
  if (r?.sys) return true;
  let s = {};
  try { s = JSON.parse(r?.settings ?? '{}') ?? {}; } catch { /* */ }
  if (s.persona === 'okonomi' || s.persona === 'helse') return true;
  let m = meldinger;
  if (!m) { try { m = JSON.parse(r?.messages ?? '[]'); } catch { m = []; } }
  if (!Array.isArray(m)) return true;
  for (const x of m) {
    const brukt = JSON.stringify(x?.meta?.used ?? x?.meta?.tools ?? '');
    if (/økonomi|finans|helse|kvittering|mine data/i.test(brukt)) return true;
    if (x?.receipt || x?.meta?.receipt) return true;
    if (erSensitiv(typeof x?.content === 'string' ? x.content : '')) return true;
  }
  return erSensitiv(r?.title);
}
