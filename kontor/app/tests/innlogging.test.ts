import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  FEIL, FUNKSJONER, InnloggingFeil, KONTRAKT, SKJOLD_METODE, feilFraParing, feilFraServer, førsteSteg, har, harDemo,
  kanTrekkesTilbake, tilstand, velgDomene, type FunksjonId,
} from '../src/logikk/innlogging';
import { osVert } from '../src/logikk/studio';
import fasit from './fasit.json';
import {
  DOMENE_NØKKEL, RUTER, TJENESTE, TJENESTEPORT, cloudAdresse, godkjenningsLenke, kontoAdresse, osAdresse, tjenesteAdresse, utloggingsAdresse,
} from '../src/innlogging/plassholder';
import { FEILTEKST, feillinje } from '../src/studio/tekster';

// Låser innloggingens funksjoner (kontrakten Skjold-OS/Studio/INNLOGGING.md) uavhengig av hvordan skjermene ser ut:
// hvilke funksjoner appen har, hvor de ligger, at skjermene bare kaller innloggingslaget, og egen melding per feil.

const les = (fil: string) => readFileSync(new URL(fil, import.meta.url), 'utf8');
const LAG = les('../src/innlogging/lag.ts');
const SKJERMER = readdirSync(new URL('../src/studio/', import.meta.url)).filter((f) => f.endsWith('.tsx'));
const ALLE: FunksjonId[] = ['F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9', 'V1', 'V2', 'V3'];

describe('funksjonene i kontrakten', () => {
  it('appen følger kontraktversjon 0.4', () => {
    expect(KONTRAKT).toBe('0.4');
  });

  it('alle funksjonene er kartlagt', () => {
    expect(Object.keys(FUNKSJONER).sort()).toEqual([...ALLE].sort());
  });

  it('hvor hver funksjon skjer i dag', () => {
    const sted = Object.fromEntries(ALLE.map((id) => [id, FUNKSJONER[id].sted]));
    expect(sted).toEqual({
      F1: 'appen', F2: 'nettleser', F3: 'nettleser', F4: 'nettleser', F5: 'appen', F6: 'nettleser', F7: 'nettleser', F8: 'appen', F9: 'appen',
      V1: 'appen', V2: 'gjelder-ikke', V3: 'appen',
    });
  });

  it('hver funksjon appen har, finnes i innloggingslaget og har en rute', () => {
    for (const id of ALLE) {
      const f = FUNKSJONER[id];
      if (f.sted === 'gjelder-ikke' || f.sted === 'mangler') { expect(f.kall, id).toBe(''); continue; }
      expect(f.rute, id).not.toBe('');
      expect(LAG, `${id}: ${f.kall}`).toMatch(new RegExp(`^  (async )?${f.kall}\\b`, 'm'));
    }
  });

  it('hver funksjon appen har, brukes av en skjerm', () => {
    const kode = SKJERMER.map((f) => les('../src/studio/' + f)).join('\n') + les('../app/meg.tsx') + les('../app/_layout.tsx');
    for (const id of ALLE) {
      const f = FUNKSJONER[id];
      if (f.kall) expect(kode, `${id}: ${f.kall}`).toContain('innlogging.' + f.kall);
    }
  });

  it('innloggingsvalgene hos Skjold: passnøkkel, QR-kode, passord og glemt passord', () => {
    expect(SKJOLD_METODE).toEqual({ F2: 'passkey', F3: 'qr', F4: 'passord', F7: 'reset' });
    const metoder = les('../src/studio/Innlogging.tsx');
    for (const m of Object.values(SKJOLD_METODE)) expect(metoder).toContain(`metode: '${m}'`);
    for (const id of ['F2', 'F3', 'F4', 'F6', 'F7'] as const) { expect(har(id)).toBe(true); expect(metoder).toContain(`innlogging.har('${id}')`); }
  });
});

describe('lagene er skilt', () => {
  it('skjermene gjør ingen nettverkskall og kaller bare innloggingslaget', () => {
    for (const fil of SKJERMER) {
      const kode = les('../src/studio/' + fil);
      expect(kode, fil).not.toMatch(/\bfetch\(/);
      expect(kode, fil).not.toMatch(/from '\.\.\/(api|skjoldLogin|finnTjeneste|Installasjon|drive|storage)'/);
      expect(kode, fil).not.toMatch(/Linking\.openURL|WebBrowser/);
    }
  });

  it('innloggingslaget har ingen farger, komponenter eller tekster til brukeren', () => {
    expect(LAG).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(LAG).not.toMatch(/from 'react'|StyleSheet|fontFamily|backgroundColor|<\/[A-Za-z]/);
    // Ingen strenger med mellomrom og stor forbokstav utenom kommentarer (det ville vært tekst til brukeren).
    const utenKommentarer = LAG.replace(/\/\*[\s\S]*?\*\/|(^|\s)\/\/.*$/gm, '');
    expect(utenKommentarer).not.toMatch(/'[A-ZÆØÅ][^']* [a-zæøå][^']*'/);
  });

  it('ingen fast Skjold-adresse i laget: domenet kommer fra brukeren', () => {
    const utenKommentarer = (LAG + les('../src/innlogging/plassholder.ts')).replace(/\/\*[\s\S]*?\*\/|(^|\s)\/\/.*$/gm, '');
    expect(utenKommentarer).not.toMatch(/https?:\/\/[a-z0-9-]+\.[a-z0-9.-]*[a-z]{2,}/i);
  });

  it('koder, bevis og nøkler logges ikke', () => {
    expect(LAG).not.toMatch(/console\./);
    for (const fil of SKJERMER) expect(les('../src/studio/' + fil), fil).not.toMatch(/console\./);
  });
});

describe('tilstander og feil', () => {
  it('tilstandene i kontrakten', () => {
    const o = { innlogget: false, venter: false, domene: '', harVærtInnlogget: false };
    expect(tilstand(o)).toBe('ingen-server');
    expect(tilstand({ ...o, domene: 'sky.eksempel.no' })).toBe('klar');
    expect(tilstand({ ...o, domene: 'sky.eksempel.no', venter: true })).toBe('venter');
    expect(tilstand({ ...o, innlogget: true, venter: true })).toBe('innlogget');
    expect(tilstand({ ...o, harVærtInnlogget: true })).toBe('utlogget');
    expect(tilstand({ ...o, domene: 'sky.eksempel.no', engangskode: true })).toBe('krever-engangskode');
  });

  it('feilene i kontrakten, og bare dem', () => {
    expect([...FEIL]).toEqual(['avslått', 'utløpt', 'feil-kode', 'ingen-kontakt', 'ingen-tilgang', 'for-mange-forsøk', 'ugyldig-adresse', 'ugyldig-svar', 'lagring-feilet']);
    expect(new InnloggingFeil('utløpt').slag).toBe('utløpt');
  });

  it('hver feil har sin egen melding', () => {
    expect(Object.keys(FEILTEKST).sort()).toEqual([...FEIL].sort());
    expect(new Set(FEIL.map((f) => FEILTEKST[f].tittel)).size).toBe(FEIL.length);
    expect(new Set(FEIL.map((f) => FEILTEKST[f].tekst)).size).toBe(FEIL.length);
    expect(new Set(FEIL.map((f) => feillinje(f))).size).toBe(FEIL.length);
    expect(feillinje('feil-kode', 'Feil brukernavn eller passord')).toBe('Feil brukernavn eller passord');
  });

  it('svar fra paringen blir til riktig feil (Skjold-OS/beta2/src/server.py)', () => {
    expect(feilFraParing('start', 0)).toBe('ingen-kontakt');
    expect(feilFraParing('start', 400)).toBe('ingen-tilgang');
    expect(feilFraParing('start', 403)).toBe('ingen-tilgang');
    expect(feilFraParing('start', 429)).toBe('for-mange-forsøk');
    expect(feilFraParing('start', 500)).toBe('ingen-kontakt');
    expect(feilFraParing('claim', 404)).toBe('avslått');
    expect(feilFraParing('claim', 401)).toBe('utløpt');
    expect(feilFraParing('claim', 429)).toBe('for-mange-forsøk');
    expect(feilFraParing('claim', 502)).toBe('ingen-kontakt');
    // Statuskodene serveren faktisk svarer med for paringen.
    expect(fasit.paring.ukjentReferanse404).toBe(true);
    expect(fasit.paring.venter202).toBe(true);
  });

  it('svar fra appens egen server blir til riktig feil', () => {
    expect(feilFraServer(0)).toBe('ingen-kontakt');
    expect(feilFraServer(401)).toBe('feil-kode');
    expect(feilFraServer(403)).toBe('ingen-tilgang');
    expect(feilFraServer(429)).toBe('for-mange-forsøk');
    expect(feilFraServer(400)).toBe('avslått');
    expect(feilFraServer(404)).toBe('ingen-kontakt');
    expect(feilFraServer(503)).toBe('ingen-kontakt');
  });
});

describe('logg ut (F9)', () => {
  const nøkkel = 'skm_' + 'a'.repeat(64);
  it('tilgang fra paringen trekkes tilbake hos Skjold-domenet den kom fra', () => {
    expect(kanTrekkesTilbake(nøkkel, 'https://sky.eksempel.no:18484', 'https://sky.eksempel.no')).toBe(true);
    expect(kanTrekkesTilbake(nøkkel, 'https://sky.eksempel.no:18484', 'https://sky.eksempel.no:8443')).toBe(true);
  });
  it('nøkkelen sendes aldri til en annen vert, og andre nøkler sendes ikke til Skjold', () => {
    expect(kanTrekkesTilbake(nøkkel, 'https://drive.eksempel.no', 'https://sky.eksempel.no')).toBe(false);
    expect(kanTrekkesTilbake(nøkkel, 'http://sky.eksempel.no:18484', 'https://sky.eksempel.no')).toBe(false);
    expect(kanTrekkesTilbake(nøkkel, 'https://sky.eksempel.no:18484', '')).toBe(false);
    expect(kanTrekkesTilbake('en-annen-nøkkel', 'https://sky.eksempel.no:18484', 'https://sky.eksempel.no')).toBe(false);
  });
  it('ruten finnes på serveren og godtar bare enhetens egen nøkkel', () => {
    expect(fasit.paring.utloggingsrute).toBe(true);
    expect(fasit.paring.bareEnhetensNøkkel).toBe(true);
  });
});

describe('Skjold-domenet (kontraktens punkt 4 og 5)', () => {
  const DOMENE = les('../src/innlogging/domene.ts');
  const SKJERM = les('../src/studio/Innlogging.tsx');

  it('domenefeltet først, så innloggingsvalgene, så «Velkommen tilbake»', () => {
    expect(førsteSteg({ domene: '', konto: false })).toBe('server');
    expect(førsteSteg({ domene: '', konto: true })).toBe('server');
    expect(førsteSteg({ domene: 'sky.eksempel.no', konto: false })).toBe('metoder');
    expect(førsteSteg({ domene: 'sky.eksempel.no', konto: true })).toBe('gjenoppta');
  });

  it('én lagret verdi, i lageret Skjold-appene deler, slik brukeren skrev den', () => {
    expect(DOMENE_NØKKEL).toBe('skjold.installasjon.v1');
    expect(osVert('sky.eksempel.no')).toBe('sky.eksempel.no');
    expect(velgDomene({ delt: 'sky.eksempel.no', egen: 'annen.eksempel.no' }, osVert)).toBe('sky.eksempel.no');
    expect(velgDomene({ egen: 'annen.eksempel.no' }, osVert)).toBe('annen.eksempel.no');
    expect(velgDomene({ delt: 'ikke et domene/sti' }, osVert)).toBe('');
    expect(DOMENE).toContain('accessGroup');
    expect(DOMENE).toContain('DOMENE_NØKKEL');
    expect(les('../app.config.ts')).toContain('domeneGruppe');
  });

  it('bare domenet deles: tilgang og konto ligger ikke i det delte lageret', () => {
    expect(DOMENE.replace(/(^|\s)\/\/.*$/gm, '')).not.toMatch(/token|passord|skm_/i);
  });

  it('F5 er eneste sted å bytte domene', () => {
    const skjermer = SKJERMER.map((f) => les('../src/studio/' + f)).join('\n');
    expect(skjermer).not.toMatch(/Endre Skjold-domene|endreSkjoldDomene|Alert\.prompt/);
    expect(LAG).not.toMatch(/endreDomene|hentCloud|Installasjon/);
    expect(SKJERM.match(/etikett="Skjold-domene"/g)).toHaveLength(1);
    expect(SKJERM).toContain('Finn eller bytt server');
  });

  it('alle valgene hos Skjold går mot det samme domenet', () => {
    expect(LAG).toContain('finnMedSkjold(TJENESTE, SKJOLD_METODE[id], cloudAdresse(domene), RUTER[id])');
    expect(LAG).toContain('kontoAdresse(domene)');
  });
});

describe('demo (kontraktens punkt 9)', () => {
  it('iPhone og iPad har demo, Android har ikke', () => {
    expect(harDemo('ios')).toBe(true);
    expect(harDemo('android')).toBe(false);
  });
  it('én lenke, bare på første skjerm, og bare der plattformen har demo', () => {
    const skjermer = SKJERMER.map((f) => les('../src/studio/' + f)).join('\n');
    expect(skjermer.match(/Prøv demo</g)).toHaveLength(1);
    expect(skjermer.match(/innlogging\.startDemo/g)).toHaveLength(1);
    expect(les('../src/studio/Innlogging.tsx')).toContain('innlogging.harDemo() ? demo : null');
    expect(LAG).toContain('if (harDemo(Platform.OS)) await api.startDemo()');
  });
});

describe('sikker lagring og utlogging (kontraktens punkt 8 og 10)', () => {
  it('tilgangen ligger i enhetens sikre lager', () => {
    expect(les('../src/api.ts')).toMatch(/setSecret\(/);
    expect(les('../src/storage.ts')).toContain('SecureStore.setItemAsync');
  });
  it('utlogging trekker tilbake hos Skjold og sletter alltid lokalt', () => {
    const loggUt = LAG.slice(LAG.indexOf('async loggUt()'));
    expect(loggUt).toContain("method: 'DELETE'");
    expect(loggUt).toContain("credentials: 'omit'");
    expect(loggUt).toMatch(/\.catch\(\(\) => null\);\s+\}\s+\/\/[^\n]*\n\s+await api\.logout\(\)/);
  });
});

describe('plassholderen (kontraktens punkt 11)', () => {
  const PLASS = les('../src/innlogging/plassholder.ts');

  it('fila er merket, og har adressene slik appen regner dem ut i dag', () => {
    expect(PLASS.startsWith('// PLASSHOLDER')).toBe(true);
    expect(TJENESTE).toBe('drive');
    expect(TJENESTEPORT).toBe(18484);
    expect(osAdresse('eksempel.no')).toBe('https://eksempel.no');
    expect(cloudAdresse('eksempel.no')).toBe('https://hjem.eksempel.no');
    expect(cloudAdresse('hjem.eksempel.no')).toBe('https://hjem.eksempel.no');
    expect(cloudAdresse('eksempel.no:8443')).toBe('https://hjem.eksempel.no');
    expect(tjenesteAdresse('eksempel.no')).toBe('https://eksempel.no:18484');
    expect(godkjenningsLenke('eksempel.no', 'Dokument', 'c'.repeat(32))).toBe('https://eksempel.no/mobil/Dokument#pair-' + 'c'.repeat(32));
    expect(utloggingsAdresse('eksempel.no')).toBe('https://eksempel.no/session/drive');
    expect(kontoAdresse('eksempel.no')).toBe('https://hjem.eksempel.no/inn?soknad=1');
    expect(RUTER.F2).toBe('/finn-tjeneste');
  });

  it('tabellen leser rutene fra plassholderen', () => {
    expect(FUNKSJONER.F2.rute).toContain(RUTER.F2);
    expect(FUNKSJONER.F6.rute).toContain(RUTER.F6);
    expect(FUNKSJONER.F9.rute).toContain(RUTER.F9);
    expect(les('../src/logikk/innlogging.ts')).toContain("{ sted: 'mangler', kall: '', rute: '' }");
  });

  it('ingen annen fil i appen har adresseregler, porter eller Skjold-ruter', () => {
    const filer: string[] = [];
    const gå = (mappe: string) => {
      for (const f of readdirSync(new URL(mappe, import.meta.url), { withFileTypes: true })) {
        if (f.isDirectory()) gå(`${mappe}${f.name}/`);
        else if (/\.tsx?$/.test(f.name)) filer.push(mappe + f.name);
      }
    };
    gå('../src/'); gå('../app/');
    filer.push('../FirstRun.tsx', '../OfficeLaunch.tsx', '../FamilyLaunch.tsx');
    // src/finnTjeneste.ts er en delt kopi appen ikke eier; adressebyggeren i den brukes ikke (se testen under).
    const unntak = ['../src/innlogging/plassholder.ts', '../src/finnTjeneste.ts'];
    const forbudt = /['"`\/]hjem\.(?!png)|18484|\/api\/pair-|\/session\/|\/finn-tjeneste|soknad=|\/mobil\/|skjold\.installasjon/;
    expect(filer.length).toBeGreaterThan(40);
    for (const fil of filer) if (!unntak.includes(fil)) expect(les(fil).replace(/\/\*[\s\S]*?\*\/|(^|\s)\/\/.*$/gm, ''), fil).not.toMatch(forbudt);
  });

  it('den delte adressebyggeren med fast rute brukes ikke', () => {
    const kode = ['../src/skjoldLogin.ts', '../src/innlogging/lag.ts'].map(les).join('\n');
    expect(kode).not.toContain('finnTjenesteUrl');
  });
});

describe('engangskode ved lokal innlogging (V1)', () => {
  it('laget ber om koden, og skjermen har feltet', () => {
    expect(LAG).toContain("return 'krever-engangskode'");
    expect(les('../src/studio/DriveInnlogging.tsx')).toContain('etikett="Engangskode"');
  });
});
