import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  DRA_FERDIG, LAG_VARIGHET, OPPSTART_MS, OPPSTART_REDUSERT_MS, PARING_MS, STUDIO, bland, draPil, draTrinn, gjenstår,
  gyldigParStart, gyldigTilgang, lagXml, medAlfa, merkeXml, osVert, sceneXml,
} from '../src/logikk/studio';
import { godkjenningsLenke, tjenesteAdresse } from '../src/innlogging/plassholder';
import { VARIANTER, type AppId } from '../src/logikk/variant';
import fasit from './fasit.json';

// Fasiten er originalene i Skjold-OS/Studio. Verdiene testene trenger derfra, står i tests/fasit.json, så testene
// kan kjøres uten Skjold-OS-mappen. tests/fasit.test.ts holder fasiten lik originalene der de finnes.
const ALLE = Object.keys(VARIANTER) as AppId[];

describe('oppstarten (Skjold-OS/Studio/Oppstart.html)', () => {
  it('varer 1350 ms, og 180 ms med redusert bevegelse', () => {
    expect(OPPSTART_MS).toBe(1350);
    expect(OPPSTART_REDUSERT_MS).toBe(180);
    expect(fasit.oppstart.varighet).toEqual({ vanlig: OPPSTART_MS, redusert: OPPSTART_REDUSERT_MS });
    // FamilyLaunch.tsx spiller den av med de samme tallene.
    const spiller = readFileSync(new URL('../FamilyLaunch.tsx', import.meta.url), 'utf8');
    expect(spiller).toContain('duration: reduced ? 180 : 1350');
  });

  it.each(ALLE)('%s har lagene, fargen og tidene fra Studio', (id) => {
    const d = STUDIO[id];
    const original = fasit.oppstart.apper[d.navn as keyof typeof fasit.oppstart.apper];
    expect(original.view).toBe('0 0 200 200');
    expect(d.farge).toBe(original.color);
    expect(d.lag.map((l) => l.svg)).toEqual(original.layers.map((l) => l.svg));
    expect(d.lag.map((l) => [l.y, l.r, l.start])).toEqual(original.layers.map((l) => [l.y, l.r, l.start]));
    // Ingen av lagene bruker sideforskyvning eller zoom, og alle varer like lenge.
    expect(original.layers.every((l) => l.x === 0 && l.z === 0 && l.duration === LAG_VARIGHET)).toBe(true);
    expect(lagXml(d.lag[0]!)).toContain('viewBox="0 0 200 200"');
    expect(merkeXml(d)).toContain(d.lag[2]!.svg);
  });

  it('hver app har sitt eget merke', () => {
    expect(new Set(ALLE.map((id) => merkeXml(STUDIO[id]))).size).toBe(4);
    expect(ALLE.map((id) => STUDIO[id].navn)).toEqual(ALLE.map((id) => VARIANTER[id].ord));
  });
});

describe('velkomsten og innloggingen (Velkomst.html og Innlogging.html)', () => {
  it.each(ALLE)('%s har ordene, brikkene og fargen fra Studio', (id) => {
    const d = STUDIO[id];
    const navn = d.navn as keyof typeof fasit.velkomst;
    for (const side of [fasit.velkomst[navn], fasit.innlogging[navn]]) {
      const [ord, lys, farget, bakgrunn] = side.design;
      expect(d.ord.join('|')).toBe(ord);
      expect(d.brikker).toEqual([lys, farget]);
      expect(d.bakgrunn).toBe(bakgrunn);
      expect(side.tekster).toContain(d.beskrivelse);
    }
    // Teksten på arket (mellomrommet i Studio er et bredt mellomrom; appen bruker to vanlige).
    expect(d.ark).toBe(fasit.velkomst[navn].ark.replace('\u3000', '  '));
  });

  it.each(ALLE)('%s har sin egen illustrasjon', (id) => {
    const xml = sceneXml(id);
    expect(xml.startsWith('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 110">')).toBe(true);
    expect(xml).not.toContain('undefined');
    expect(xml).not.toContain('NaN');
  });
  it('illustrasjonene er forskjellige', () => {
    expect(new Set(ALLE.map(sceneXml)).size).toBe(4);
  });

  it('farger', () => {
    expect(bland('#000000', '#ffffff', 0.5)).toBe('#808080');
    expect(bland('#d9a441', '#624525', 0)).toBe('#d9a441');
    expect(bland('#d9a441', '#624525', 1)).toBe('#624525');
    expect(medAlfa('#d9a441', 0.2)).toBe('#d9a44133');
    expect(medAlfa('#d9a441', 2)).toBe('#d9a441ff');
  });
});

describe('adressen til Skjold OS', () => {
  it('godtar domene og IP-adresse, med eller uten port', () => {
    expect(osVert('sky.eksempel.no')).toBe('sky.eksempel.no');
    expect(osVert('  HTTPS://Sky.Eksempel.no/ ')).toBe('sky.eksempel.no');
    expect(osVert('192.168.1.20:8443')).toBe('192.168.1.20:8443');
    expect(osVert('skjold.home.arpa')).toBe('skjold.home.arpa');
  });
  it('avviser http, sti, brukernavn, mellomrom og ugyldig port', () => {
    for (const feil of ['', 'http://sky.eksempel.no', 'sky.eksempel.no/mobil', 'bruker@sky.eksempel.no', 'sky eksempel.no', 'sky..eksempel.no',
      'sky.eksempel.no:0', 'sky.eksempel.no:70000', 'sky.eksempel.no:', '-sky.no', 'sky.eksempel.no?x=1', 'sky.eksempel.no#pair']) {
      expect(osVert(feil), feil).toBeNull();
    }
  });
  it('tjenesten ligger på samme vert, på tjenestens port', () => {
    expect(tjenesteAdresse('sky.eksempel.no')).toBe('https://sky.eksempel.no:18484');
    expect(tjenesteAdresse('192.168.1.20:8443')).toBe('https://192.168.1.20:18484');
    // Porten er den Skjold OS bruker for Drive.
    expect(fasit.porter.drive).toBe(18484);
  });
  it('bare referansen står i lenken til godkjenningen', () => {
    const ref = 'a'.repeat(32);
    expect(godkjenningsLenke('sky.eksempel.no', 'Regneark', ref)).toBe(`https://sky.eksempel.no/mobil/Regneark#pair-${ref}`);
  });
  it('Skjold OS kjenner alle fire navnene og gir dem tilgang til Drive', () => {
    for (const id of ALLE) expect(fasit.mobil[STUDIO[id].navn as keyof typeof fasit.mobil]).toBe('drive');
  });
});

describe('svarene fra paringen', () => {
  const ok = { code: '012345', proof: 'b'.repeat(64), ref: 'c'.repeat(32) };
  it('pair-start: seks sifre (også med null først), bevis og referanse', () => {
    expect(gyldigParStart(ok)).toBe(true);
    expect(gyldigParStart({ ...ok, code: '12345' })).toBe(false);
    expect(gyldigParStart({ ...ok, code: 12345 })).toBe(false);
    expect(gyldigParStart({ ...ok, proof: 'B'.repeat(64) })).toBe(false);
    expect(gyldigParStart({ ...ok, ref: 'c'.repeat(31) })).toBe(false);
    expect(gyldigParStart(null)).toBe(false);
  });
  it('pair-claim: riktig tjeneste og en nøkkel i riktig form', () => {
    const token = 'skm_' + 'd'.repeat(64);
    expect(gyldigTilgang({ app: 'drive', token }, 'drive')).toBe(true);
    expect(gyldigTilgang({ app: 'musikk', token }, 'drive')).toBe(false);
    expect(gyldigTilgang({ app: 'drive', token: 'd'.repeat(64) }, 'drive')).toBe(false);
    expect(gyldigTilgang({ app: 'drive' }, 'drive')).toBe(false);
    expect(gyldigTilgang(undefined, 'drive')).toBe(false);
  });
  it('koden gjelder i tre minutter', () => {
    expect(PARING_MS).toBe(180_000);
    expect(gjenstår(180_000, 0)).toBe('3:00');
    expect(gjenstår(180_000, 120_500)).toBe('1:00');
    expect(gjenstår(180_000, 175_000)).toBe('0:05');
    expect(gjenstår(180_000, 999_000)).toBe('0:00');
  });
});

describe('glidebryteren «Logg inn med Skjold»', () => {
  it('trinnene som i Studio: 16 %, 48 % og 80 %', () => {
    expect(DRA_FERDIG).toBe(0.8);
    expect([0, 0.15, 0.16, 0.47, 0.48, 0.79, 0.8, 1].map(draTrinn)).toEqual([0, 0, 1, 1, 2, 2, 3, 3]);
    expect(fasit.dratrinn).toEqual([0.16, 0.48, 0.8]);
  });
  it('pilene forsvinner én etter én', () => {
    expect(draPil(0, 0)).toEqual({ flytt: 0, skala: 1, alfa: 1 });
    expect(draPil(1, 0).alfa).toBe(0);
    expect(draPil(0.3, 0).alfa).toBeLessThan(draPil(0.3, 1).alfa);
    expect(draPil(0.3, 2)).toEqual({ flytt: 0, skala: 1, alfa: 1 });
  });
});
