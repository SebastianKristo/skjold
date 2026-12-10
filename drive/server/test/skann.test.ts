import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { pdfFraBilder } from '../src/skann/pdf.js';
import { STANDARD_REGLER, finnAvsender, finnDato, iDag, lagFilnavn, sjekkOppsett, velgRegel } from '../src/skann/regler.js';
import { addUser, enc, makeApp, setupAdmin, type TestApp } from './helpers.js';

// Skanne-innboksen (src/skann): sider → én PDF, tekstgjenkjenning, sortering etter regler og filnavn.

const FAKTURA = `Strømselskapet Nord AS
Postboks 12, 9008 Tromsø
Org.nr. 999 888 777 MVA

Kari Nordmann
Storgata 1
0150 Oslo

FAKTURA
Fakturanr: 20261103
Fakturadato: 03.11.2026
Forfallsdato: 17.11.2026
KID: 0012345678903
Å betale: 1 234,00 kr`;

const side = (farge = '#ffffff', b = 210, h = 297) => sharp({ create: { width: b, height: h, channels: 3, background: farge } }).jpeg().toBuffer();

describe('skann: regler, dato, avsender og filnavn', () => {
  it('velger den øverste regelen som treffer, og ingen uten treff', () => {
    expect(velgRegel(FAKTURA, STANDARD_REGLER)?.id).toBe('faktura');
    expect(velgRegel('KVITTERING\nKortbetaling 249,00\nTakk for handelen', STANDARD_REGLER)?.id).toBe('kvittering');
    expect(velgRegel('Lønnsslipp for november\nForskuddstrekk 12 000', STANDARD_REGLER)?.id).toBe('lonnsslipp');
    expect(velgRegel('Forsikringsbevis innbo\nEgenandel 4 000 kr', STANDARD_REGLER)?.id).toBe('forsikring');
    expect(velgRegel('Hei! Velkommen til sommerfesten.', STANDARD_REGLER)).toBeNull();
    // Starten av et ord teller («faktura» i «fakturadato»), men ikke midt i et ord.
    expect(velgRegel('Fakturadato 01.01.2027', STANDARD_REGLER)?.id).toBe('faktura');
    expect(velgRegel('omfakturaen', STANDARD_REGLER)).toBeNull();
    // Rekkefølgen bestemmer: en smal regel øverst vinner over «Faktura».
    expect(velgRegel(FAKTURA, [{ id: 'strom', navn: 'Strøm', nokkelord: ['strømselskapet'], mappe: '/Hus' }, ...STANDARD_REGLER])?.id).toBe('strom');
  });

  it('finner datoen dokumentet gjelder, ikke forfallsdatoen', () => {
    expect(finnDato(FAKTURA)).toBe('2026-11-03');
    expect(finnDato('Forfall: 20.12.2026\nKjøpt 14.12.2026')).toBe('2026-12-14');
    expect(finnDato('Dato: 5. mars 2027')).toBe('2027-03-05');
    expect(finnDato('Utskrift 2026-10-31 kl 12:00')).toBe('2026-10-31');
    expect(finnDato('Ingen dato her, bare 31.02.2026 som ikke finnes')).toBeNull();
    expect(finnDato('')).toBeNull();
  });

  it('finner avsenderen: selskapsform, linja før org.nr eller første navnelinje', () => {
    expect(finnAvsender(FAKTURA)).toBe('Strømselskapet Nord AS');
    expect(finnAvsender('Tannlege Hansen\nOrg.nr 912 345 678\nKvittering')).toBe('Tannlege Hansen');
    expect(finnAvsender('KVITTERING\nBakeriet på hjørnet\n12.12.2026')).toBe('Bakeriet på hjørnet');
    expect(finnAvsender('12345\n09.12.2026\n')).toBeNull();
  });

  it('lager filnavnet <dato> - <type> - <avsender>.pdf', () => {
    expect(lagFilnavn({ dato: '2026-11-03', type: 'Faktura', avsender: 'Strømselskapet Nord AS' })).toBe('2026-11-03 - Faktura - Strømselskapet Nord AS.pdf');
    expect(lagFilnavn({ dato: '2026-11-03', type: 'Faktura', avsender: null })).toBe('2026-11-03 - Faktura.pdf');
    expect(lagFilnavn({ dato: null, type: null, avsender: null, nå: new Date(2026, 11, 10) })).toBe('2026-12-10 - Skannet.pdf');
    expect(lagFilnavn({ dato: '2026-01-02', type: 'Faktura', avsender: 'A/S: «Ond»?', tittel: null })).toBe('2026-01-02 - Faktura - A S «Ond».pdf');
    expect(lagFilnavn({ dato: '2026-01-02', type: 'Faktura', avsender: 'X', tittel: 'Garantibevis TV' })).toBe('2026-01-02 - Garantibevis TV.pdf');
  });

  it('sjekker regler fra web', () => {
    const o = sjekkOppsett({ regler: [{ navn: 'Faktura', nokkelord: 'Faktura, KID ,faktura', mappe: 'Økonomi/Fakturaer/' }], standard_mappe: '' });
    expect(o).toEqual({ regler: [{ id: 'faktura', navn: 'Faktura', nokkelord: ['faktura', 'kid'], mappe: '/Økonomi/Fakturaer' }], standard_mappe: '/Innboks' });
    expect(() => sjekkOppsett({})).toThrow('regler');
    expect(() => sjekkOppsett({ regler: [{ navn: '', nokkelord: ['x'], mappe: '/A' }] })).toThrow('navn');
    expect(() => sjekkOppsett({ regler: [{ navn: 'A', nokkelord: [], mappe: '/A' }] })).toThrow('nøkkelord');
    expect(() => sjekkOppsett({ regler: [{ navn: 'A', nokkelord: ['a'], mappe: '/' }] })).toThrow('roten');
    expect(() => sjekkOppsett({ regler: [{ navn: 'A', nokkelord: ['a'], mappe: '/a/../../etc' }] })).toThrow('Ugyldig');
  });

  it('PDF uten tekstlag: én side per bilde', async () => {
    const jpeg = await side();
    const pdf = pdfFraBilder([{ jpeg, bredde: 210, høyde: 297 }, { jpeg, bredde: 210, høyde: 297 }], 'Æøå');
    const s = pdf.toString('latin1');
    expect(s.startsWith('%PDF-1.4')).toBe(true);
    expect(s).toContain('/Count 2');
    expect(s).toContain('/MediaBox [0 0 595 842]');
    expect(s.trimEnd().endsWith('%%EOF')).toBe(true);
    // xref peker på riktige objekter.
    const start = Number(/startxref\n(\d+)/.exec(s)![1]);
    expect(s.slice(start, start + 4)).toBe('xref');
    const første = Number(/\n0{0,9}(\d+) 00000 n /.exec(s.slice(start))![1]);
    expect(s.slice(første, første + 7)).toBe('1 0 obj');
  });
});

describe('skann: API', () => {
  let t: TestApp;
  let ola: { token: string };
  let dir: string;
  let tekstFil: string;

  beforeAll(async () => {
    // En falsk Tesseract: skriver teksten fra en fil og en liten PDF, akkurat som den ekte (`<liste> <ut> … pdf txt`).
    dir = mkdtempSync(join(tmpdir(), 'skjold-skann-'));
    tekstFil = join(dir, 'tekst.txt');
    writeFileSync(tekstFil, FAKTURA);
    const prog = join(dir, 'tesseract');
    writeFileSync(prog, `#!/bin/sh
if [ "$1" = "--version" ]; then echo "tesseract 5 (falsk)"; exit 0; fi
test -s "$1" || exit 3
cp "${tekstFil}" "$2.txt"
printf '%%PDF-1.5\\n%% falsk med tekstlag\\n' > "$2.pdf"
`);
    chmodSync(prog, 0o755);
    t = await makeApp({ env: { SKANN_TESSERACT: prog, SKANN_MAKS_SIDER: '3' } });
    await setupAdmin(t);
    ola = await addUser(t, 'ola');
  });
  afterAll(async () => {
    await t.stop();
    rmSync(dir, { recursive: true, force: true });
  });

  const skann = async (sider: number, token?: string) => {
    const n = await t.api('POST', '/api/skann', undefined, token);
    expect(n.status).toBe(200);
    for (let i = 1; i <= sider; i++) expect((await t.put(`/api/skann/${n.json.id}/sider/${i}`, await side(), { 'content-type': 'image/jpeg' }, token)).json.sider).toBe(i);
    return n.json.id as string;
  };

  it('regler: standard, lagre egne og avvise feil', async () => {
    const r = await t.api('GET', '/api/skann/regler');
    expect(r.status).toBe(200);
    expect(r.json.standard_mappe).toBe('/Innboks');
    expect(r.json.regler.map((x: any) => x.id)).toEqual(['faktura', 'kvittering', 'lonnsslipp', 'forsikring', 'skatt']);
    expect(r.json.ocr).toEqual({ tilgjengelig: true, sprak: 'nor+eng' });
    const ny = await t.api('PUT', '/api/skann/regler', { regler: [{ navn: 'Strøm', nokkelord: ['strømselskapet'], mappe: '/Hus/Strøm' }, ...r.json.regler], standard_mappe: '/Post' }, ola.token);
    expect(ny.status).toBe(200);
    expect(ny.json.regler[0]).toEqual({ id: 'strom', navn: 'Strøm', nokkelord: ['strømselskapet'], mappe: '/Hus/Strøm' });
    // Reglene er per bruker.
    expect((await t.api('GET', '/api/skann/regler')).json.standard_mappe).toBe('/Innboks');
    expect((await t.api('PUT', '/api/skann/regler', { regler: [{ navn: 'X' }] })).status).toBe(400);
    expect((await t.api('GET', '/api/skann/regler', undefined, '')).status).toBe(401);
  });

  it('to sider med tekstgjenkjenning: sortert til Fakturaer med dato, type og avsender i navnet', async () => {
    const id = await skann(2);
    const r = await t.api('POST', `/api/skann/${id}/ferdig`, {});
    expect(r.status).toBe(200);
    expect(r.json.ocr).toBe('ok');
    expect(r.json.regel).toEqual({ id: 'faktura', navn: 'Faktura' });
    expect(r.json.fil.path).toBe('/Økonomi/Fakturaer/2026-11-03 - Faktura - Strømselskapet Nord AS.pdf');
    expect(r.json.fil.mime).toBe('application/pdf');
    expect(r.json.sider).toBe(2);
    expect(r.json.tekst).toContain('KID');
    // Samme dokument en gang til: nytt navn, ikke overskrevet.
    const id2 = await skann(1);
    expect((await t.api('POST', `/api/skann/${id2}/ferdig`, {})).json.fil.name).toBe('2026-11-03 - Faktura - Strømselskapet Nord AS (2).pdf');
    // Økten er brukt opp.
    expect((await t.api('POST', `/api/skann/${id}/ferdig`, {})).status).toBe(404);
  });

  it('egne regler og egen standardmappe; tittel og valgt mappe går foran', async () => {
    const id = await skann(1, ola.token);
    expect((await t.api('POST', `/api/skann/${id}/ferdig`, {}, ola.token)).json.fil.path).toBe('/Hus/Strøm/2026-11-03 - Strøm - Strømselskapet Nord AS.pdf');
    writeFileSync(tekstFil, 'Handleliste\nmelk, brød');
    const id2 = await skann(1, ola.token);
    const r = await t.api('POST', `/api/skann/${id2}/ferdig`, {}, ola.token);
    expect(r.json.regel).toBeNull();
    expect(r.json.fil.path).toBe(`/Post/${iDag()} - Skannet - Handleliste.pdf`);
    const id3 = await skann(1, ola.token);
    const v = await t.api('POST', `/api/skann/${id3}/ferdig`, { tittel: 'Garantibevis', mappe: '/Papirer' }, ola.token);
    expect(v.json.fil.path).toBe(`/Papirer/${iDag()} - Garantibevis.pdf`);
    writeFileSync(tekstFil, FAKTURA);
  });

  it('avviser feil: ikke bilde, for mange sider, andres skanning, tom skanning', async () => {
    const n = (await t.api('POST', '/api/skann')).json;
    expect(n.maks_sider).toBe(3);
    expect((await t.put(`/api/skann/${n.id}/sider/1`, 'ikke et bilde')).status).toBe(415);
    expect((await t.put(`/api/skann/${n.id}/sider/4`, await side())).status).toBe(400);
    expect((await t.put(`/api/skann/${n.id}/sider/1`, await side(), {}, ola.token)).status).toBe(404);
    expect((await t.api('POST', `/api/skann/${n.id}/ferdig`, {})).status).toBe(400);
    expect((await t.api('DELETE', `/api/skann/${n.id}`)).json.ok).toBe(true);
    expect((await t.put(`/api/skann/${n.id}/sider/1`, await side())).status).toBe(404);
    expect((await t.api('POST', '/api/skann', undefined, '')).status).toBe(401);
  });

  it('PNG og liggende bilder går også', async () => {
    const n = (await t.api('POST', '/api/skann')).json;
    const png = await sharp({ create: { width: 400, height: 300, channels: 4, background: '#eeeeee' } }).png().toBuffer();
    expect((await t.put(`/api/skann/${n.id}/sider/1`, png, { 'content-type': 'image/png' })).status).toBe(200);
    expect((await t.api('POST', `/api/skann/${n.id}/ferdig`, {})).status).toBe(200);
  });
});

describe('skann: uten Tesseract', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await makeApp({ env: { SKANN_TESSERACT: '/finnes/ikke/tesseract' } });
    await setupAdmin(t);
  });
  afterAll(() => t.stop());

  it('lager PDF-en av bildene, legger den i Innboks og sier fra at tekstgjenkjenning mangler', async () => {
    expect((await t.api('GET', '/api/skann/regler')).json.ocr.tilgjengelig).toBe(false);
    const n = (await t.api('POST', '/api/skann')).json;
    for (const i of [2, 1]) await t.put(`/api/skann/${n.id}/sider/${i}`, await side(i === 1 ? '#ffffff' : '#dddddd'));
    const r = await t.api('POST', `/api/skann/${n.id}/ferdig`, {});
    expect(r.status).toBe(200);
    expect(r.json.ocr).toBe('mangler');
    expect(r.json.fil.path).toBe(`/Innboks/${iDag()} - Skannet.pdf`);
    const fil = await t.app.f.inject({ method: 'GET', url: `/api/files/download?path=${enc(r.json.fil.path)}`, headers: { authorization: `Bearer ${t.token}` } });
    const s = fil.rawPayload.toString('latin1');
    expect(s.startsWith('%PDF-')).toBe(true);
    expect(s).toContain('/Count 2');
    expect(s).toContain('/DCTDecode');
  });
});
