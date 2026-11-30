// Skjold Backup · Reserve: hvem leder (ren logikk, uten nettverk og disk, så den kan testes for seg).
//
// To steder: «hjem» (hovedserveren) og «hytta» (reserven, der denne Skjold Backup kjører). Hytta tar bare over når
// flertallet av tre stemmer sier at hjem er borte, og ingen stemme sier at hjem lever:
//
//   1. direkte    hytta når hjem over Tailscale (SSH eller Skjold Backup hjemme svarer)
//   2. tailscale  Tailscale sin koordineringsserver ser hjem som pålogget (Online i «tailscale status»)
//   3. offentlig  Skjold-adressene (drive.skjold-lab.com …) svarer gjennom Cloudflare. Svarer de, har tunnelen en kobling
//                 et sted (hjemme), og da ville en overtakelse gitt to ledere. 530 betyr at ingen kobling er oppe.
//
// I tillegg må hytta selv ha internett (ellers hjelper ikke overtakelsen, og den ville gitt to ledere når nettet kom
// tilbake). Hver stemme er 'borte', 'lever' eller 'ukjent'.
'use strict';

const STEDER = ['hjem', 'hytta'];
const FASER = ['reserve', 'tar-over', 'leder', 'gir-tilbake'];

// Svar fra én Skjold-adresse → stemme. svar: { status, sted } eller { feil }.
// sted er x-skjold-sted fra tjenesten (Drive, Bilder og Stack setter den). Svarer hytta selv, er det «egen».
function tolkOffentlig(svar, mittSted = 'hytta') {
  if (!svar || svar.feil) return 'ukjent';
  if (svar.status === 530) return 'borte';                     // Cloudflare: ingen kobling til tunnelen
  if (svar.sted && svar.sted === mittSted) return 'egen';
  return 'lever';
}

// Flere adresser → én stemme. Én som svarer fra et annet sted er nok til «lever».
function samleOffentlig(liste) {
  if (!liste || !liste.length) return 'ukjent';
  if (liste.includes('lever')) return 'lever';
  if (liste.includes('borte')) return 'borte';
  if (liste.every(x => x === 'egen')) return 'egen';
  return 'ukjent';
}

// Flertallet bestemmer. Gir { kanTaOver, borte, lever, grunn, stemmer }.
function vurder({ direkte = 'ukjent', tailscale = 'ukjent', offentlig = 'ukjent', internett = false } = {}) {
  const stemmer = { direkte, tailscale, offentlig: offentlig === 'egen' ? 'ukjent' : offentlig };
  const v = Object.values(stemmer), borte = v.filter(x => x === 'borte').length, lever = v.filter(x => x === 'lever').length;
  const ut = (kanTaOver, grunn) => ({ kanTaOver, borte, lever, grunn, stemmer, internett });
  if (!internett) return ut(false, 'Hytta får ikke kontakt med internett. En overtakelse ville ikke hjulpet, og den kunne gitt to ledere når nettet kommer tilbake.');
  if (stemmer.offentlig === 'lever') return ut(false, 'Skjold-adressene svarer fra hjem (tunnelen har en kobling hjemme).');
  if (stemmer.direkte === 'lever') return ut(false, 'Hytta når hjem over Tailscale.');
  if (lever) return ut(false, 'Tailscale ser hjem som pålogget.');
  if (borte >= 2) return ut(true, `${borte} av 3 stemmer sier at hjem er borte, og ingen sier at hjem lever.`);
  return ut(false, 'Ikke flertall: bare ' + borte + ' av 3 stemmer sier at hjem er borte (resten er ukjent).');
}

// Hvem leder nå, sett utenfra (vakten i tjenestene). Mens hytta gir tilbake, leder ingen.
function lederNå(t) {
  if (!t || t.leder !== 'hytta') return 'hjem';
  return t.fase === 'gir-tilbake' ? 'ingen' : 'hytta';
}

// Svaret til vakten i en tjeneste: { leder, svar: 'leder' | 'hvile', epoke }.
// En tjeneste som ikke er med i reserven, leder alltid hjemme.
function vaktSvar(t, { tjeneste, sted, med = true } = {}) {
  const leder = med ? lederNå(t) : 'hjem';
  return { tjeneste: tjeneste || '', leder, epoke: (t && t.epoke) || 0, svar: leder === sted ? 'leder' : 'hvile' };
}

// Ett steg i tilstandsmaskinen (hvert 20. sekund). Gir { t, handling }:
//   'varsle'        hjem har vært borte lenge nok, automatikken er av: be eieren trykke «Ta over nå»
//   'ta-over'       hjem har vært borte lenge nok, og automatikken er på
//   'hjem-tilbake'  hytta leder, og hjem er tilbake: be eieren trykke «Gi tilbake» (og stopp tjenestene hjemme)
// Endrer ikke t; gir en ny.
function steg(t0, vurdering, nå, { automatikk = false, ventMs = 5 * 60e3 } = {}) {
  const t = { ...t0 };
  let handling = null;
  if (t.leder === 'hjem' && t.fase === 'reserve') {
    if (vurdering && vurdering.kanTaOver) {
      if (t.borteSiden == null) t.borteSiden = nå;
      if (nå - t.borteSiden >= ventMs) {
        if (automatikk) handling = 'ta-over';
        else if (!t.varslet) { handling = 'varsle'; t.varslet = nå }
      }
    } else { t.borteSiden = null; t.varslet = null }
  } else if (t.leder === 'hytta' && t.fase === 'leder') {
    const tilbake = !!(vurdering && vurdering.stemmer && vurdering.stemmer.direkte === 'lever');
    if (tilbake && !t.hjemTilbake) { t.hjemTilbake = nå; handling = 'hjem-tilbake' }
    if (!tilbake) t.hjemTilbake = null;
  }
  return { t, handling };
}

// Ny tilstand ved overtakelse og tilbakeføring. Epoken øker hver gang lederen bytter.
const startOvertakelse = (t, nå, av) => ({ ...t, leder: 'hytta', fase: 'tar-over', epoke: (t.epoke || 0) + 1, siden: nå, av, borteSiden: null, varslet: null, hjemTilbake: null });
const ferdigOvertakelse = t => ({ ...t, fase: 'leder' });
const startTilbakeføring = (t, nå) => ({ ...t, fase: 'gir-tilbake', tilbakeStart: nå });
const ferdigTilbakeføring = (t, nå, av) => ({ ...t, leder: 'hjem', fase: 'reserve', epoke: (t.epoke || 0) + 1, siden: nå, av, hjemTilbake: null, tilbakeStart: null });
// Tilbakeføringen feilet: hytta leder videre (tjenestene startes igjen der).
const avbrytTilbakeføring = (t, feil) => ({ ...t, fase: 'leder', tilbakeStart: null, sisteFeil: feil });

function nyTilstand() { return { leder: 'hjem', fase: 'reserve', epoke: 0, siden: null, av: null, borteSiden: null, varslet: null, hjemTilbake: null } }

module.exports = { STEDER, FASER, tolkOffentlig, samleOffentlig, vurder, lederNå, vaktSvar, steg, nyTilstand,
  startOvertakelse, ferdigOvertakelse, startTilbakeføring, ferdigTilbakeføring, avbrytTilbakeføring };
