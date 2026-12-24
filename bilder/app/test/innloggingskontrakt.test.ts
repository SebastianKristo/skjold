import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { FEILTYPER, FUNKSJONER, InnloggingFeil, KONTRAKT, PARING_MS, erParingstilgang, feilFraStatus, gyldigParing, gyldigTilgang, harDemo, tilstand } from '../src/innloggingskontrakt.ts';
import { FEILTEKST, feilTekst } from '../src/innloggingTekster.ts';

// Disse testene låser funksjonene i innloggingen (Skjold-OS/Studio/INNLOGGING.md), uavhengig av utseendet.

const les = (sti: string) => readFileSync(new URL('../' + sti, import.meta.url), 'utf8');
const LAG = les('src/innloggingslag.ts');
const SKJERMER = ['app/login.tsx', 'app/tilbakestill.tsx', 'src/components/FirstRun.tsx', 'src/components/StudioInnlogging.tsx'];

test('Appen følger kontraktversjon 0.4', () => assert.equal(KONTRAKT, '0.4'));

test('Alle funksjonene i kontrakten er kartlagt: F1–F9 og V1–V3', () => {
  assert.deepEqual(Object.keys(FUNKSJONER).sort(), ['F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9', 'V1', 'V2', 'V3']);
  for (const [id, f] of Object.entries(FUNKSJONER)) {
    assert.ok(f.navn, id);
    if (f.sted === 'mangler' || f.sted === 'gjelder ikke') { assert.equal(f.kall, '', id); continue; }
    assert.ok(f.rute, `${id} mangler rute`);
    assert.match(LAG, new RegExp(`\\b${f.kall}\\b\\s*[:(]`), `${id}: innloggingslaget mangler ${f.kall}`);
  }
});

test('Dette har Skjold Bilder i dag, og her ligger det', () => {
  const sted = Object.fromEntries(Object.entries(FUNKSJONER).map(([id, f]) => [id, f.sted]));
  assert.deepEqual(sted, {
    F1: 'i appen', F2: 'i nettleser/systemvindu', F3: 'i nettleser/systemvindu', F4: 'i nettleser/systemvindu',
    F5: 'i appen', F6: 'i nettleser/systemvindu', F7: 'i nettleser/systemvindu', F8: 'i appen', F9: 'i appen',
    V1: 'i appen', V2: 'gjelder ikke', V3: 'i appen',
  });
});

test('Hver feil har sin egen melding', () => {
  const tekster = FEILTYPER.map((t) => FEILTEKST[t]);
  assert.equal(new Set(tekster).size, FEILTYPER.length);
  for (const t of tekster) assert.ok(t.length > 10);
  for (const t of ['avslatt', 'utlopt', 'feil_kode', 'ingen_kontakt', 'ingen_tilgang', 'for_mange', 'ugyldig_adresse', 'ugyldig_svar', 'lagring_feilet'] as const) assert.ok(FEILTEKST[t], t);
});

test('Feilteksten: kjente feil bruker appens tekst, ukjente serverens', () => {
  assert.equal(feilTekst(new InnloggingFeil('utlopt', 'expired')), FEILTEKST.utlopt);
  assert.equal(feilTekst(new InnloggingFeil('annet', 'Lenken er brukt.')), 'Lenken er brukt.');
  assert.equal(feilTekst(new InnloggingFeil('annet')), FEILTEKST.annet);
  assert.equal(feilTekst(new Error('Avbrutt')), 'Avbrutt');
});

test('Paring: statuskodene fra pair-start og pair-claim gir hver sin feil', () => {
  assert.equal(feilFraStatus(400, 'paring_start'), 'ingen_tilgang');
  assert.equal(feilFraStatus(403, 'paring_start'), 'ingen_tilgang');
  assert.equal(feilFraStatus(429, 'paring_start'), 'for_mange');
  assert.equal(feilFraStatus(404, 'paring_claim'), 'avslatt');
  assert.equal(feilFraStatus(401, 'paring_claim'), 'utlopt');
  assert.equal(feilFraStatus(0, 'paring_claim'), 'ingen_kontakt');
  assert.equal(feilFraStatus(503, 'paring_start'), 'ingen_kontakt');
  assert.equal(PARING_MS, 180000);
});

test('Paringen sender tjenestenavnet og teller de 180 sekundene selv', () => {
  const pair = les('src/components/Pair.ts');
  assert.match(pair, /\{ app: APP \}/);
  assert.match(pair, /Date\.now\(\) \+ PARING_MS/);
});

test('Logg ut: DELETE med tilgangen som Bearer, egen utlogging, og alltid lokal sletting', () => {
  const pair = les('src/components/Pair.ts');
  assert.match(pair, /RUTER\.session, \{ method: 'DELETE', headers: \{ Authorization: 'Bearer ' \+ token \}, credentials: 'omit'/);
  const loggUt = LAG.slice(LAG.indexOf('async loggUt()'), LAG.indexOf('erInnlogget:'));
  assert.match(loggUt, /trekkTilbake\(base, api\.token\)/);
  assert.match(loggUt, /finally \{\s*await api\.logout\(\);/);
  assert.match(les('app/(tabs)/(bibliotek)/innstillinger.tsx'), /await innlogging\.loggUt\(\)/);
  assert.equal(erParingstilgang('skm_' + 'a'.repeat(64)), true);
  assert.equal(erParingstilgang('a'.repeat(64)), false);
});

test('Demo: bare iPhone og iPad har inngang i appen, ikke Android', () => {
  assert.equal(harDemo('ios'), true);
  assert.equal(harDemo('android'), false);
  const velkomst = les('src/components/FirstRun.tsx');
  assert.match(velkomst, /innlogging\.harDemo \?/);
  assert.equal(velkomst.split('>Prøv demo<').length - 1, 1, 'én lenke på velkomsten');
  // Innloggingssidene har ingen demo i appen. Web har ingen velkomst og beholder inngangen sin.
  assert.equal(les('app/login.tsx').split('innlogging.demo').length - 1, 1);
  assert.match(les('app/login.tsx'), /\{web \? <SKnapp variant="tekst" tittel="Prøv demo uten konto"/);
});

test('Ett Skjold-domene: én lagret verdi, og det gamle domenefeltet er ikke i bruk', () => {
  for (const sti of ['src/innloggingslag.ts', 'src/skjoldLogin.ts', 'src/components/Pair.ts', 'src/domenelager.ts', 'app/login.tsx']) {
    const kode = les(sti).replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
    assert.doesNotMatch(kode, /Installasjon['"]|hentCloud|endreDomene|Endre Skjold-domene/, `${sti} bruker det gamle domenefeltet`);
  }
  // Paring, F2–F4, F6 og F7 leser samme lagrede verdi.
  assert.equal(LAG.split('await lesDomene()').length - 1, 3);
});

test('Domenefeltet kommer først uten lagret domene, og bare F5 bytter det', () => {
  const side = les('app/login.tsx');
  assert.match(side, /innlogging\.domene\(\)\.then\(\(d\) => velg\(d \? 'start' : 'sky'\)/);
  assert.equal(side.split('innlogging.settDomene(').length - 1, 1);
  assert.match(side, /tittel="Finn eller bytt server" onPress=\{til\('sky'\)\}/);
});

test('Egen server: feil passord er avslått, feil engangskode er feil kode', () => {
  assert.equal(feilFraStatus(401, 'innlogging'), 'avslatt');
  assert.equal(feilFraStatus(401, 'kode'), 'feil_kode');
  assert.equal(feilFraStatus(429, 'kode'), 'for_mange');
  assert.equal(feilFraStatus(403, 'innlogging'), 'ingen_tilgang');
  assert.equal(feilFraStatus(0, 'innlogging'), 'ingen_kontakt');
  assert.equal(feilFraStatus(500, 'innlogging'), 'annet');
  assert.equal(feilFraStatus(404, 'annet'), 'annet');
});

test('Tilstandene: ingen server, klar, venter på godkjenning, krever engangskode, innlogget, utlogget', () => {
  assert.equal(tilstand({ innlogget: false, venter: false, harServer: false }), 'ingen_server');
  assert.equal(tilstand({ innlogget: false, venter: false, harServer: true }), 'klar');
  assert.equal(tilstand({ innlogget: false, venter: true, harServer: true }), 'venter');
  assert.equal(tilstand({ innlogget: true, venter: true, harServer: true }), 'innlogget');
  assert.equal(tilstand({ innlogget: false, venter: false, harServer: true, loggetUt: true }), 'utlogget');
  assert.equal(tilstand({ innlogget: false, venter: false, harServer: true, kreverKode: true }), 'krever_kode');
});

test('Paring godtar bare svar i riktig form, og tilgang bare for denne appen', () => {
  const ok = { code: '123456', proof: 'a'.repeat(64), ref: 'b'.repeat(32) };
  assert.equal(gyldigParing(ok), true);
  assert.equal(gyldigParing({ ...ok, code: '12345' }), false);
  assert.equal(gyldigParing({ ...ok, proof: 'A'.repeat(64) }), false);
  assert.equal(gyldigParing({ ...ok, ref: '' }), false);
  assert.equal(gyldigParing(null), false);
  assert.equal(gyldigTilgang({ app: 'bilder', token: 'skm_' + 'c'.repeat(64) }, 'bilder'), true);
  assert.equal(gyldigTilgang({ app: 'drive', token: 'skm_' + 'c'.repeat(64) }, 'bilder'), false);
  assert.equal(gyldigTilgang({ app: 'bilder', token: 'c'.repeat(64) }, 'bilder'), false);
});

test('Skjermene kaller bare innloggingslaget og gjør ingen nettverkskall selv', () => {
  for (const sti of SKJERMER) {
    const kode = les(sti);
    assert.doesNotMatch(kode, /from ['"][^'"]*\/(api|skjoldLogin|finnTjeneste|Installasjon|lokal|Pair)['"]/, sti);
    assert.doesNotMatch(kode, /import \{[^}]*\} from ['"][^'"]*\/glemt['"]/, `${sti} henter kall fra glemt`);
    assert.doesNotMatch(kode, /\bfetch\(|XMLHttpRequest|openAuthSessionAsync/, sti);
  }
});

test('Innloggingslaget har ingen farger, og ingen adresse er bygget inn', () => {
  for (const sti of ['src/innloggingslag.ts', 'src/innloggingskontrakt.ts', 'src/components/Pair.ts']) {
    const kode = les(sti).replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
    assert.doesNotMatch(kode, /#[0-9a-fA-F]{6}\b|rgba?\(/, `${sti} har farger`);
    assert.doesNotMatch(kode, /https?:\/\/[a-z0-9]/i, `${sti} har en fast adresse`);
    assert.doesNotMatch(kode, /console\.(log|warn|error|info)/, `${sti} logger`);
    assert.doesNotMatch(kode, /Alert\./, `${sti} viser dialoger`);
  }
});
