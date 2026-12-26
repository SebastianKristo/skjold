import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { FEILTEKST, feiltekst } from '../src/inngang.ts';
import {
  Avbrutt, FEIL, FUNKSJONER, InnloggingFeil, KODE_GJELDER_MS, KONTRAKT, TILSTANDER, feilkode, gyldigParing, gyldigTilgang, skjoldDomene, tilstand,
} from '../src/innlogging/kontrakt.ts';
import { PLASSHOLDER } from '../src/innlogging/plassholder.ts';

const les = (fil: string) => readFileSync(new URL('../' + fil, import.meta.url), 'utf8');

test('appen følger kontraktversjon 0.4 med alle funksjonene', () => {
  assert.equal(KONTRAKT, '0.4');
  assert.deepEqual(Object.keys(FUNKSJONER), ['F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9', 'V1', 'V2', 'V3']);
  assert.deepEqual([...TILSTANDER], ['ingen-server', 'klar', 'venter', 'krever-kode', 'innlogget', 'utlogget']);
  assert.deepEqual([...FEIL], ['avslatt', 'utlopt', 'feil-kode', 'ingen-kontakt', 'ingen-tilgang', 'for-mange', 'ugyldig-adresse', 'ugyldig-svar', 'lagring-feilet']);
});

test('funksjonene ligger der kontrakten sier: Skjold har paring, Musikk-serveren har resten', () => {
  const sted = (id: keyof typeof FUNKSJONER) => [FUNKSJONER[id].skjold, FUNKSJONER[id].server];
  assert.deepEqual(sted('F1'), ['systemvindu', 'systemvindu']);
  // F2, F3, F4 og F7 mot Skjold venter på ruter hos Skjold OS. Tom plassholder betyr «mangler».
  for (const id of ['F2', 'F3', 'F4'] as const) assert.deepEqual(sted(id), ['mangler', 'appen'], id);
  assert.deepEqual(sted('F7'), ['mangler', 'gjelder-ikke']);
  assert.deepEqual(sted('F5'), ['appen', 'appen']);
  assert.deepEqual(sted('F6'), ['systemvindu', 'gjelder-ikke']);
  assert.deepEqual(sted('F9'), ['appen', 'appen']);
  for (const id of ['V1', 'V2', 'V3'] as const) assert.deepEqual(sted(id), ['gjelder-ikke', 'appen'], id);
  assert.ok(FUNKSJONER.F1.ruter.includes('POST /api/pair-start') && FUNKSJONER.F1.ruter.includes('POST /api/pair-claim'));
  assert.deepEqual(FUNKSJONER.F4.ruter, ['POST /api/auth/login']);
  assert.ok(FUNKSJONER.F9.ruter.includes('DELETE /session/musikk'));
});

test('plassholderfila er det eneste stedet med adresseregler, porter og Skjold-ruter', () => {
  assert.equal(PLASSHOLDER.tjeneste, 'musikk');
  assert.equal(PLASSHOLDER.deltNokkel, 'skjold.installasjon.v1');
  assert.equal(PLASSHOLDER.os('sky.eksempel.no'), 'https://sky.eksempel.no');
  assert.equal(PLASSHOLDER.cloud('sky.eksempel.no'), 'https://hjem.sky.eksempel.no');
  assert.equal(PLASSHOLDER.tjenesteadresse('sky.eksempel.no'), 'https://sky.eksempel.no:14747');
  assert.equal(PLASSHOLDER.ruter.F9, '/session/musikk');
  assert.match(les('src/innlogging/plassholder.ts'), /PLASSHOLDER/);
  for (const fil of ['src/innlogging/index.ts', 'src/innlogging/kontrakt.ts', 'src/inngang.ts', 'src/components/FirstRun.tsx', 'src/components/QrLogin.tsx', 'app/login.tsx']) {
    const kode = les(fil).replace(/\/\/.*|\/\*[\s\S]*?\*\//g, '');
    assert.doesNotMatch(kode, /14747|hjem\.|pair-start|pair-claim|\/mobil\/|\/session\/|soknad|skjold\.installasjon/, fil);
  }
});

test('hver feil har sin egen melding', () => {
  const tekster = [...FEIL, 'annet' as const].map((kode) => FEILTEKST[kode]);
  assert.equal(new Set(tekster).size, FEIL.length + 1);
  for (const t of tekster) assert.ok(t.length > 10);
  assert.equal(feiltekst(new InnloggingFeil('utlopt')), FEILTEKST.utlopt);
  assert.equal(feiltekst(new InnloggingFeil('annet', 'Serveren mangler ekstern adresse.')), 'Serveren mangler ekstern adresse.');
  // Serverens forklaring erstatter aldri meldingen for en feil i kontrakten.
  assert.equal(feiltekst(new InnloggingFeil('avslatt', 'x')), FEILTEKST.avslatt);
  assert.equal(feiltekst(new Error('ukjent')), FEILTEKST.annet);
  // Avbrutt er ikke en feil og gir ingen melding.
  assert.equal(feiltekst(new Avbrutt()), '');
});

test('paringen følger Skjold OS: 404 før fristen er avslått, 401 er utløpt', () => {
  assert.equal(feilkode(404, 'paring-hent'), 'avslatt');
  assert.equal(feilkode(401, 'paring-hent'), 'utlopt');
  assert.equal(feilkode(429, 'paring-hent'), 'for-mange');
  // 400 (ukjent app) og 403 (feil form) fra start betyr at appen ikke har tilgang.
  assert.equal(feilkode(403, 'paring-start'), 'ingen-tilgang');
  assert.equal(feilkode(400, 'paring-start'), 'ingen-tilgang');
  assert.equal(feilkode(429, 'paring-start'), 'for-mange');
  assert.equal(feilkode(0, 'paring-start'), 'ingen-kontakt');
  assert.equal(KODE_GJELDER_MS, 180_000);
});

test('innloggingen på Musikk-serveren gir egne feil for passord, kode og sperre', () => {
  assert.equal(feilkode(401, 'innlogging'), 'avslatt');
  assert.equal(feilkode(401, 'kode'), 'feil-kode');
  assert.equal(feilkode(429, 'innlogging'), 'for-mange');
  assert.equal(feilkode(403, 'innlogging'), 'ingen-tilgang');
  assert.equal(feilkode(503, 'innlogging'), 'ingen-kontakt');
  assert.equal(feilkode(404, 'kontakt'), 'ingen-kontakt');
  assert.equal(feilkode(409, 'innlogging'), null);
});

test('bare gyldig kode, bevis, referanse og appens egen tilgang godtas', () => {
  const bevis = 'a'.repeat(64), ref = 'b'.repeat(32);
  assert.deepEqual(gyldigParing({ code: '123456', proof: bevis, ref, ekstra: 1 }), { code: '123456', proof: bevis, ref });
  for (const svar of [null, {}, { code: '12345', proof: bevis, ref }, { code: '123456', proof: 'A'.repeat(64), ref }, { code: '123456', proof: bevis, ref: ref + 'b' }])
    assert.equal(gyldigParing(svar), null);
  const tilgang = 'skm_' + 'c'.repeat(64);
  assert.equal(gyldigTilgang({ app: 'musikk', token: tilgang }, 'musikk', 'skm'), tilgang);
  // Tilgang til en annen app, eller med en annen form, avvises.
  assert.equal(gyldigTilgang({ app: 'bilder', token: tilgang }, 'musikk', 'skm'), null);
  assert.equal(gyldigTilgang({ app: 'musikk', token: 'skb_' + 'c'.repeat(64) }, 'musikk', 'skm'), null);
  assert.equal(gyldigTilgang({ app: 'musikk', token: tilgang + '0' }, 'musikk', 'skm'), null);
});

test('Skjold-domenet brukes slik brukeren skrev det, og er ikke innebygd', () => {
  assert.equal(skjoldDomene(' https://Sky.Eksempel.no/ '), 'sky.eksempel.no');
  assert.equal(skjoldDomene('eksempel.no'), 'eksempel.no');
  // Bare HTTPS, bare domenet: ingen sti, port eller IP-adresse.
  for (const ugyldig of ['', 'http://sky.eksempel.no', 'sky.eksempel.no/sti', 'sky.eksempel.no:8443', '192.168.1.20', 'sky..eksempel.no', 'bruker@sky.eksempel.no'])
    assert.equal(skjoldDomene(ugyldig), null, ugyldig);
  // Innloggingskoden har ingen fast adresse. Eksempeladressene i plassholderne er de eneste.
  for (const fil of ['src/innlogging/index.ts', 'src/innlogging/kontrakt.ts', 'src/innlogging/plassholder.ts', 'src/components/FirstRun.tsx', 'app/login.tsx']) {
    // Adresser står etter en protokoll eller først i en tekst.
    const adresser = [...les(fil).matchAll(/(?:https?:\/\/|['"`])([a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:no|com|net|org|io|app|cloud))\b/g)].map((m) => m[1]!);
    assert.deepEqual(adresser.filter((a) => !/eksempel\.no$/.test(a)), [], fil);
  }
});

test('domenet skrives én gang: laget leser og skriver det delte lageret, og deler aldri tilgangen', () => {
  const kobling = les('src/innlogging/domene.ts');
  // iPhone og iPad: den delte nøkkelringen. Android: modulens stille kall, aldri dialogen.
  assert.match(kobling, /getItemAsync\(P\.deltNokkel, delt\(\)\)/);
  assert.match(kobling, /setItemAsync\(P\.deltNokkel, domene, delt\(\)\)/);
  assert.match(kobling, /SkjoldPasskey\.lesDomene\(\)/);
  assert.match(kobling, /skriv: .*SkjoldPasskey\.lagreDomene\(domene\)/);
  assert.match(kobling, /leggInn: .*SkjoldPasskey\.leggInnDomene\(domene\)/);
  assert.doesNotMatch(kobling, /SkjoldPasskey\.domene\(|token|tilgang|passord/i);
  // Bare domenet går til det delte lageret.
  assert.equal(kobling.split('delt()').length - 1, 2);
  assert.doesNotMatch(les('src/innlogging/index.ts'), /SecureStore|SkjoldPasskey/);
  const flyt = les('src/components/FirstRun.tsx');
  assert.match(flyt, /innlogging\.domene\(\)/);
  assert.match(flyt, /innlogging\.settDomene\(server\)/);
  // Leses før første side tegnes og når appen kommer tilbake, men ikke mens en innlogging pågår.
  assert.match(flyt, /if \(!klar\) return <View/);
  assert.match(flyt, /AppState\.addEventListener\('change'/);
  assert.match(flyt, /if \(pending\.current\) return;\s+const d = await innlogging\.domene\(\)/);
  // «Endre Skjold-domene» finnes bare som F5.
  assert.doesNotMatch(les('app/login.tsx'), /DomeneKnapp|endreDomene/);
});

test('demo har én inngang på iPhone og iPad, og ingen på Android', () => {
  const flyt = les('src/components/FirstRun.tsx'), side = les('app/login.tsx'), lag = les('src/innlogging/index.ts');
  assert.match(flyt, /Platform\.OS === 'ios' \? <Lenke f=\{f\} tekst="Prøv demo"/);
  assert.match(flyt, /demo=\{steg === 'velkomst' && Platform\.OS === 'web'/);
  assert.match(side, /demo=\{known && Platform\.OS === 'web'/);
  assert.match(lag, /if \(Platform\.OS === 'android'\) return;\s+await api\.startDemo\(\)/);
});

test('utlogging trekker tilgangen tilbake hos Skjold og sletter alltid det lokale', () => {
  const lag = les('src/innlogging/index.ts');
  const ut = lag.slice(lag.indexOf('async loggUt'), lag.indexOf('harDemo:'));
  assert.match(ut, /fetch\(P\.os\(vert\) \+ P\.ruter\.F9, \{ method: 'DELETE', headers: \{ Authorization: 'Bearer ' \+ tilgang \}, credentials: 'omit'/);
  // Svaret fra Skjold stopper aldri den lokale slettingen.
  assert.match(ut, /\.catch\(\(\) => undefined\);[\s\S]*await api\.logout\(\)/);
  // Tilgangen sendes bare når appen er koblet til tjenesteadressen på det samme domenet.
  // Regelen ligger i osTilgang, som også brukes når appen svarer på spørsmål fra Skjold OS.
  assert.match(ut, /const os = osTilgang\(\);\s*if \(os\) \{\s*const \{ vert, tilgang \} = os;/);
  const regel = lag.slice(lag.indexOf('function osTilgang'), lag.indexOf('async function spor'));
  assert.match(regel, /if \(api\.demo \|\| !vert \|\| api\.serverUrl !== P\.tjenesteadresse\(vert\) \|\| !new RegExp/);
  // Domenet kan være byttet i en annen app. Derfor brukes adressen tilgangen kom fra, ikke det lagrede domenet.
  assert.match(regel, /const vert = skjoldDomene\(.*api\.serverUrl/);
  assert.doesNotMatch(ut + regel, /lesDomene/);
  for (const fil of ['app/_layout.tsx', 'app/(main)/(home,new,library,podcasts,search)/settings.tsx']) assert.doesNotMatch(les(fil), /api\.logout\(/, fil);
});

test('tilstanden følger kontrakten', () => {
  const vet = { server: false, innlogget: false, venter: false, loggetUt: false };
  assert.equal(tilstand(vet), 'ingen-server');
  assert.equal(tilstand({ ...vet, server: true }), 'klar');
  assert.equal(tilstand({ ...vet, venter: true }), 'venter');
  assert.equal(tilstand({ ...vet, server: true, kreverKode: true }), 'krever-kode');
  assert.equal(tilstand({ ...vet, server: true, loggetUt: true }), 'utlogget');
  assert.equal(tilstand({ ...vet, server: true, innlogget: true, loggetUt: true }), 'innlogget');
});

test('skjermene kaller bare innloggingslaget, og laget har ingen farger eller tekster', () => {
  for (const fil of ['app/login.tsx', 'src/components/FirstRun.tsx', 'src/components/QrLogin.tsx']) {
    const kode = les(fil);
    assert.doesNotMatch(kode, /\bfetch\(|\bapi\.[a-zA-Z]+\(|pair-start|pair-claim|\/api\/auth|SecureStore|localStorage/, fil);
    assert.match(kode, /from '(\.\.\/)+(src\/)?innlogging'/, fil);
  }
  for (const fil of ['src/innlogging/index.ts', 'src/innlogging/kontrakt.ts']) {
    const kode = les(fil).replace(/\/\/.*|\/\*[\s\S]*?\*\//g, '');
    assert.doesNotMatch(kode, /#[0-9a-fA-F]{6}\b|StyleSheet|from 'react'|theme|\.tsx/, fil);
  }
  // Mot Skjold-domenet sender laget bare tjenestenøkkelen, referansen og beviset. Aldri passord.
  const lag = les('src/innlogging/index.ts');
  const paring = lag.slice(lag.indexOf('async medSkjold'), lag.indexOf('skjoldInfo:'));
  assert.doesNotMatch(paring, /passord|password|brukernavn/i);
  assert.match(lag, /credentials: 'omit', redirect: 'error'/);
});
