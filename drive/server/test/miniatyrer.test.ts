import { existsSync, readdirSync, utimesSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { kontorMiniatyr } from '../src/kontor/miniatyr.js';
import { odf, zip } from '../src/kontor/odf.js';
import { lesUtdrag, rtfTekst, tegnSide, zipFil } from '../src/tekstside.js';
import { addUser, makeApp, setupAdmin, type TestApp } from './helpers.js';

/** En liten .odt med en overskrift og to avsnitt. */
const ODT = (ekstra = '') => odf('odt', {
  tittel: 'Søknad',
  innhold: `<office:text><text:h text:outline-level="1">Søknad om permisjon</text:h><text:p>Hei<text:s/>Kari, dette er første avsnitt.</text:p><text:p>Andre avsnitt ${ekstra}</text:p></office:text>`,
  autoStiler: '', stiler: '',
});

/** En liten .docx (bare det reserven trenger). */
const DOCX = zip([
  { navn: '[Content_Types].xml', data: Buffer.from('<?xml version="1.0"?><Types/>') },
  { navn: 'word/document.xml', data: Buffer.from(`<?xml version="1.0"?><w:document xmlns:w="w"><w:body>
<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Årsrapport</w:t></w:r></w:p>
<w:p><w:r><w:t xml:space="preserve">Inntekter &amp; </w:t></w:r><w:r><w:tab/><w:t>utgifter</w:t></w:r></w:p>
<w:tbl><w:tr><w:tc><w:p><w:r><w:t>Celle</w:t></w:r></w:p></w:tc></w:tr></w:tbl>
</w:body></w:document>`) },
]);

const XLSX = zip([
  { navn: 'xl/sharedStrings.xml', data: Buffer.from('<sst><si><t>Navn</t></si><si><t>Beløp</t></si><si><r><t>Ka</t></r><r><t>ri</t></r></si></sst>') },
  { navn: 'xl/worksheets/sheet1.xml', data: Buffer.from('<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row><row r="3"><c r="A3" t="s"><v>2</v></c><c r="B3"><v>1250</v></c></row></sheetData></worksheet>') },
]);

const PPTX = zip([
  { navn: 'ppt/slides/slide1.xml', data: Buffer.from('<p:sld><p:sp><p:nvSpPr><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr><p:txBody><a:p><a:r><a:t>Kvartalet</a:t></a:r></a:p></p:txBody></p:sp><p:sp><p:txBody><a:p><a:r><a:t>Mer salg</a:t></a:r></a:p></p:txBody></p:sp></p:sld>') },
]);

const png = (farge: string) => sharp({ create: { width: 200, height: 280, channels: 3, background: farge } }).png().toBuffer();

describe('reserven: tekst fra dokumenter', () => {
  it('.odt: overskrift og avsnitt', () => {
    const u = lesUtdrag(ODT(), 'Søknad.odt')!;
    expect(u.slag).toBe('tekst');
    expect(u.linjer).toEqual([
      { tekst: 'Søknad om permisjon', tittel: true },
      { tekst: 'Hei Kari, dette er første avsnitt.', tittel: false },
      { tekst: 'Andre avsnitt', tittel: false },
    ]);
  });

  it('.docx: avsnitt, tabulator, entiteter og tabeller', () => {
    const u = lesUtdrag(DOCX, 'rapport.docx')!;
    expect(u.slag).toBe('tekst');
    expect(u.linjer.map((l) => l.tekst)).toEqual(['Årsrapport', 'Inntekter & utgifter', 'Celle']);
    expect(u.linjer[0].tittel).toBe(true);
  });

  it('leser Word med alternative prefikser og mange tomme avsnitt først', () => {
    const xml = '<x:document xmlns:x="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><x:body>'
      + '<x:p/>'.repeat(80) + '<x:p><x:r><x:t>Ord fra forsiden</x:t></x:r></x:p></x:body></x:document>';
    const b = zip([{ navn: 'word/document.xml', data: Buffer.from(xml) }]);
    expect(lesUtdrag(b, 'test.docx')?.linjer[0]?.tekst).toBe('Ord fra forsiden');
  });

  it('bruker den første sliden i visningsrekkefølgen og leser tekst med attributter', () => {
    const b = zip([
      { navn: 'ppt/presentation.xml', data: Buffer.from('<p:sldIdLst><p:sldId id="300" r:id="rId3"/></p:sldIdLst>') },
      { navn: 'ppt/_rels/presentation.xml.rels', data: Buffer.from('<Relationship Target="slides/slide7.xml" Id="rId3"/>') },
      { navn: 'ppt/slides/slide1.xml', data: Buffer.from('<p:sp><a:p><a:t>Siste</a:t></a:p></p:sp>') },
      { navn: 'ppt/slides/slide7.xml', data: Buffer.from('<p:graphicFrame><a:p><a:t xml:space="preserve">Første</a:t></a:p></p:graphicFrame>') },
    ]);
    expect(lesUtdrag(b, 'test.pptx')?.linjer).toEqual([{ tekst: 'Første', tittel: false }]);
  });

  it('.xlsx: delte strenger, tall og tomme rader', () => {
    const u = lesUtdrag(XLSX, 'budsjett.xlsx')!;
    expect(u.slag).toBe('regneark');
    expect(u.rader).toEqual([['Navn', 'Beløp'], ['', ''], ['Kari', '1250']]);
  });

  it('.pptx: tittel og punkter fra første lysbilde', () => {
    const u = lesUtdrag(PPTX, 'møte.pptx')!;
    expect(u).toEqual({ slag: 'presentasjon', linjer: [{ tekst: 'Kvartalet', tittel: true }, { tekst: 'Mer salg', tittel: false }] });
  });

  it('.ods, .csv, .md og .rtf', () => {
    const ods = odf('ods', { tittel: 'Ark', innhold: '<office:spreadsheet><table:table table:name="Ark1"><table:table-row><table:table-cell><text:p>A</text:p></table:table-cell><table:table-cell table:number-columns-repeated="2"><text:p>B</text:p></table:table-cell><table:table-cell table:number-columns-repeated="1000"/></table:table-row><table:table-row table:number-rows-repeated="1048575"><table:table-cell/></table:table-row></table:table></office:spreadsheet>', autoStiler: '', stiler: '' });
    expect(lesUtdrag(ods, 'ark.ods')!.rader).toEqual([['A', 'B', 'B']]);
    expect(lesUtdrag(Buffer.from('navn;alder\nKari;40\n'), 'liste.csv')!.rader).toEqual([['navn', 'alder'], ['Kari', '40']]);
    expect(lesUtdrag(Buffer.from('# Tittel\nTekst med *uthevet*'), 'notat.md')!.linjer).toEqual([{ tekst: 'Tittel', tittel: true }, { tekst: 'Tekst med uthevet', tittel: false }]);
    expect(rtfTekst(String.raw`{\rtf1\ansi{\fonttbl{\f0 Arial;}}\f0 Hei p\'e5 deg\par Linje to}`)).toBe('Hei på deg\nLinje to');
  });

  it('binære Office-filer og ødelagte filer gir null (ikonet vises)', () => {
    expect(lesUtdrag(Buffer.from('ikke en zip'), 'gammel.doc')).toBeNull();
    expect(lesUtdrag(Buffer.from('ikke en zip'), 'ødelagt.docx')).toBeNull();
  });

  it('zip med «data descriptor» (størrelsene etter dataene) leses via den sentrale katalogen', () => {
    const z = zip([{ navn: 'a.txt', data: Buffer.from('hei hei hei') }]);
    // Nullstill størrelsene i den lokale headeren og sett flagg 3, som Word gjør.
    z.writeUInt16LE(0x0808, 6);
    z.writeUInt32LE(0, 18);
    z.writeUInt32LE(0, 22);
    expect(zipFil(z, 'a.txt')?.toString()).toBe('hei hei hei');
  });

  it('tegnSide gir gyldig SVG som sharp kan tegne', async () => {
    const svg = tegnSide({ slag: 'tekst', linjer: [{ tekst: 'Tittel <&>', tittel: true }, { tekst: 'x '.repeat(400) }] });
    expect(svg).toContain('Tittel &lt;&amp;&gt;');
    const m = await sharp(Buffer.from(svg)).png().toBuffer().then((b) => sharp(b).metadata());
    expect([m.width, m.height]).toEqual([595, 842]);
  });
});

describe('miniatyrer av dokumenter', () => {
  let t: TestApp;
  const thumb = (id: string, token = t.token, w = 256) =>
    t.app.f.inject({ method: 'GET', url: `/api/files/${encodeURIComponent(id)}/thumbnail?w=${w}`, headers: token ? { authorization: `Bearer ${token}` } : {} });
  const filer = (id: string) => {
    const mappe = join(t.app.ctx.config.dataDir, 'cache', 'thumbs', id.slice(0, 2));
    return existsSync(mappe) ? readdirSync(mappe).filter((f) => f.startsWith(`${id}-`)) : [];
  };

  beforeAll(async () => {
    t = await makeApp();
    await setupAdmin(t);
  });
  afterAll(async () => t.stop());

  it('lages i bakgrunnen ved opplasting (reserven uten Skjold Kontor)', async () => {
    const up = await t.put('/api/files/upload?path=/Søknad.odt', ODT());
    expect(up.json).toMatchObject({ mime: 'application/vnd.oasis.opendocument.text', has_thumb: true });
    await t.app.ctx.thumbs.tom();
    expect(filer(up.json.id).some((f) => f.endsWith('.webp'))).toBe(true);
    const r = await thumb(up.json.id);
    expect(r.statusCode).toBe(200);
    expect(r.headers['content-type']).toBe('image/webp');
    const m = await sharp(r.rawPayload).metadata();
    expect(m.format).toBe('webp');
    expect(m.width).toBe(256);
    expect(m.height).toBeLessThan(256);
    const stor = await thumb(up.json.id, t.token, 1024);
    const side = await sharp(stor.rawPayload).metadata();
    expect(side.height).toBe(1024);
    expect(side.width).toBeLessThan(730);
    // Den gamle adressen virker også.
    expect((await t.app.f.inject({ method: 'GET', url: `/api/thumb?id=${up.json.id}&size=256`, headers: { authorization: `Bearer ${t.token}` } })).statusCode).toBe(200);
  });

  it('.docx og .txt får miniatyr, .doc uten motor gir 404', async () => {
    const d = await t.put('/api/files/upload?path=/rapport.docx', DOCX);
    const x = await t.put('/api/files/upload?path=/notat.txt', 'Handleliste\nmelk\nbrød');
    const g = await t.put('/api/files/upload?path=/gammel.doc', 'binært innhold');
    await t.app.ctx.thumbs.tom();
    expect((await thumb(d.json.id)).statusCode).toBe(200);
    expect((await thumb(x.json.id)).statusCode).toBe(200);
    expect(g.json.has_thumb).toBe(true);
    expect((await thumb(g.json.id)).statusCode).toBe(404);
  });

  it('tilgang: samme som fila (feil bruker 404, delt med meg 200, uten innlogging 401)', async () => {
    await t.api('POST', '/api/files/folder', { path: '/Delt' });
    const up = await t.put('/api/files/upload?path=/Delt/plan.odt', ODT('delt'));
    const privat = await t.put('/api/files/upload?path=/privat.odt', ODT('privat'));
    await t.app.ctx.thumbs.tom();
    const ola = await addUser(t, 'ola');
    expect((await thumb(privat.json.id, ola.token)).statusCode).toBe(404);
    expect((await thumb(up.json.id, ola.token)).statusCode).toBe(404);
    expect((await thumb(up.json.id, '')).statusCode).toBe(401);
    const s = await t.api('POST', '/api/shares', { path: '/Delt', kind: 'user', email: 'ola@eksempel.no', role: 'viewer' });
    expect(s.status).toBe(200);
    expect((await thumb(up.json.id, ola.token)).statusCode).toBe(200);
    expect((await thumb(privat.json.id, ola.token)).statusCode).toBe(404);
  });

  it('ny versjon gir ny miniatyr, og den gamle ryddes bort', async () => {
    const v1 = await t.put('/api/files/upload?path=/versjon.odt', ODT('første'));
    await t.app.ctx.thumbs.tom();
    const r1 = await thumb(v1.json.id);
    expect(r1.statusCode).toBe(200);
    const før = filer(v1.json.id);
    const v2 = await t.put('/api/files/upload?path=/versjon.odt', ODT('andre versjon, lengre tekst'));
    expect(v2.json.id).toBe(v1.json.id);
    expect(v2.json.etag).not.toBe(v1.json.etag);
    await t.app.ctx.thumbs.tom();
    const r2 = await thumb(v2.json.id);
    expect(r2.statusCode).toBe(200);
    expect(r2.headers.etag).not.toBe(r1.headers.etag);
    const etter = filer(v1.json.id);
    expect(etter).toHaveLength(1);
    expect(etter[0]).toContain(v2.json.etag.slice(0, 16));
    expect(før.some((f) => etter.includes(f))).toBe(false);
  });

  it('ryddes bort når fila slettes for godt', async () => {
    const up = await t.put('/api/files/upload?path=/slett.odt', ODT('slett'));
    await t.app.ctx.thumbs.tom();
    expect(filer(up.json.id).length).toBeGreaterThan(0);
    expect((await t.api('DELETE', `/api/files?ids=${up.json.id}`)).status).toBe(200);
    expect((await t.api('DELETE', '/api/trash', { ids: [up.json.id] })).status).toBe(200);
    await new Promise((r) => setTimeout(r, 50));
    expect(filer(up.json.id)).toEqual([]);
  });

  it('køen: én av gangen i bakgrunnen, og 404 mens den lages', async () => {
    const thumbs = t.app.ctx.thumbs;
    let aktive = 0;
    let maks = 0;
    const kall: string[] = [];
    thumbs.motor = async (_abs, navn) => {
      kall.push(navn);
      aktive++;
      maks = Math.max(maks, aktive);
      await new Promise((r) => setTimeout(r, 40));
      aktive--;
      return png('#c0392b');
    };
    const vent = thumbs.ventMs;
    thumbs.ventMs = 5;
    try {
      const ids: string[] = [];
      for (let i = 0; i < 4; i++) ids.push((await t.put(`/api/files/upload?path=/kø-${i}.odt`, ODT(`kø ${i}`))).json.id);
      expect(thumbs.iKø).toBeGreaterThan(0);
      await thumbs.tom();
      expect(maks).toBe(1);
      expect(kall.filter((n) => n.startsWith('kø-'))).toHaveLength(4);
      // Mens en miniatyr lages: 404 (klienten viser ikonet), og den er klar etterpå.
      const ny = (await t.put('/api/files/upload?path=/kø-ny.odt', ODT('ny'))).json.id;
      expect((await thumb(ny)).statusCode).toBe(404);
      await thumbs.tom();
      expect((await thumb(ny)).statusCode).toBe(200);
      const r = await thumb(ids[3]);
      expect(r.statusCode).toBe(200);
      // Fra motoren (rød side), ikke reserven (hvit side).
      const { dominant } = await sharp(r.rawPayload).stats();
      expect(dominant.r).toBeGreaterThan(150);
      expect(dominant.g).toBeLessThan(100);
    } finally {
      thumbs.motor = null;
      thumbs.ventMs = vent;
    }
  });

  it('blank side fra Kontor erstattes med ekte tekst fra docx og pptx', async () => {
    const thumbs = t.app.ctx.thumbs;
    thumbs.motor = async () => png('#ffffff');
    try {
      for (const [navn, data] of [['rapport.docx', DOCX], ['møte.pptx', PPTX]] as const) {
        const up = await t.put('/api/files/upload?path=/blank-' + navn, data);
        await thumbs.tom();
        const r = await thumb(up.json.id);
        expect(r.statusCode).toBe(200);
        expect(r.headers.etag).toContain('s3-');
        const { channels } = await sharp(r.rawPayload).stats();
        expect(channels[0].min).toBeLessThan(180);
        // Samme innhold som tekstreserven uten motor.
        const motor = thumbs.motor;
        thumbs.motor = null;
        const ref = await t.put('/api/files/upload?path=/tekst-' + navn, data);
        await thumbs.tom();
        expect(r.rawPayload.equals((await thumb(ref.json.id)).rawPayload)).toBe(true);
        thumbs.motor = motor;
      }
    } finally {
      thumbs.motor = null;
    }
  });

  it('viser innebygd lysbilde og første bildereferanse selv når Kontor svarer blankt', async () => {
    const thumbs = t.app.ctx.thumbs;
    const forside = await sharp({ create: { width: 640, height: 360, channels: 3, background: '#ce2030' } }).png().toBuffer();
    const slide = Buffer.from('<p:sld><p:pic><a:blip r:embed="bilde1"/><a:off x="0" y="0"/><a:ext cx="1600" cy="900"/></p:pic></p:sld>');
    thumbs.motor = async () => png('#ffffff');
    try {
      for (const innebygd of [true, false]) {
        const data = zip([
          { navn: 'ppt/presentation.xml', data: Buffer.from('<p:sldSz cx="1600" cy="900"/>') },
          { navn: 'ppt/slides/slide4.xml', data: slide },
          { navn: 'ppt/slides/_rels/slide4.xml.rels', data: Buffer.from('<Relationship Id="bilde1" Target="../media/foto.png"/>') },
          { navn: innebygd ? 'docProps/thumbnail.png' : 'ppt/media/foto.png', data: innebygd ? forside : await png('#ce2030') },
        ]);
        const up = await t.put('/api/files/upload?path=/visning-' + innebygd + '.pptx', data);
        await thumbs.tom();
        const r = await thumb(up.json.id);
        expect(r.statusCode).toBe(200);
        expect(await sharp(r.rawPayload).metadata()).toMatchObject({ width: 256, height: 144 });
        const { dominant } = await sharp(r.rawPayload).stats();
        expect(dominant.r).toBeGreaterThan(180);
        expect(dominant.g).toBeLessThan(60);
      }
    } finally { thumbs.motor = null; }
  });

  it('tom fil viser filtypen uten å kalle motoren', async () => {
    const thumbs = t.app.ctx.thumbs;
    const kall: string[] = [];
    thumbs.motor = async (_abs, navn) => {
      kall.push(navn);
      return null;
    };
    try {
      for (const navn of ['tomt.docx', 'tomt.xlsx', 'tomt.pptx', 'tomt.odt']) {
        const up = await t.put(`/api/files/upload?path=/${navn}`, '');
        expect(up.json).toMatchObject({ size: 0, has_thumb: true });
        await thumbs.tom();
        const r = await thumb(up.json.id);
        expect(r.statusCode).toBe(200);
        const { dominant, channels } = await sharp(r.rawPayload).stats();
        expect(channels[0].min).toBeLessThan(100);
        expect(Math.min(dominant.r, dominant.g, dominant.b)).toBeGreaterThan(230);
      }
      expect(kall).toEqual([]);
    } finally {
      thumbs.motor = null;
    }
  });

  it('feilmerket utløper: en fil som feilet, prøves igjen senere', async () => {
    const thumbs = t.app.ctx.thumbs;
    const g = await t.put('/api/files/upload?path=/gammel-igjen.doc', 'binært innhold');
    await thumbs.tom();
    expect((await thumb(g.json.id)).statusCode).toBe(404);
    const feil = filer(g.json.id).filter((f) => f.endsWith('.feil'));
    expect(feil.length).toBeGreaterThan(0);
    // Motoren svarer nå, men merket er ferskt: fortsatt 404.
    thumbs.motor = async () => png('#8e44ad');
    try {
      expect((await thumb(g.json.id)).statusCode).toBe(404);
      const gammel = new Date(Date.now() - 7 * 60 * 60_000);
      for (const f of feil) utimesSync(join(t.app.ctx.config.dataDir, 'cache', 'thumbs', g.json.id.slice(0, 2), f), gammel, gammel);
      const vent = thumbs.ventMs;
      thumbs.ventMs = 5_000;
      try {
        expect((await thumb(g.json.id)).statusCode).toBe(200);
      } finally {
        thumbs.ventMs = vent;
      }
      expect(filer(g.json.id).some((f) => f.endsWith('-256-s3-' + g.json.etag.slice(0, 16) + '.webp.feil'))).toBe(false);
    } finally {
      thumbs.motor = null;
    }
  });

  it('PDF uten pdftoppm-resultat går til motoren', async () => {
    const thumbs = t.app.ctx.thumbs;
    thumbs.motor = async () => png('#2e86de');
    try {
      const up = await t.put('/api/files/upload?path=/skannet.pdf', 'ikke en ordentlig pdf');
      await thumbs.tom();
      expect((await thumb(up.json.id)).statusCode).toBe(200);
    } finally {
      thumbs.motor = null;
    }
  });
});

describe('Skjold Kontor lager miniatyren (convert-to)', () => {
  it('poster fila til /cool/convert-to/png og bruker svaret', async () => {
    const t = await makeApp({ env: { KONTOR_URL: 'https://kontor.eksempel.no', KONTOR_INTERN_URL: 'http://skjold-kontor:9980', KONTOR_WOPI_URL: 'http://skjold-drive:8484' } });
    const sendt: { url: string; navn?: string; størrelse?: number }[] = [];
    const svar = await png('#27ae60');
    (t.app.ctx as { fetch: typeof fetch }).fetch = (async (url: string, init?: RequestInit) => {
      const fil = (init?.body as FormData | undefined)?.get('data') as File | undefined;
      sendt.push({ url: String(url), navn: fil?.name, størrelse: fil?.size });
      return new Response(new Uint8Array(svar), { status: 200, headers: { 'content-type': 'image/png' } });
    }) as typeof fetch;
    try {
      await setupAdmin(t);
      const up = await t.put('/api/files/upload?path=/Budsjett.xlsx', XLSX);
      await t.app.ctx.thumbs.tom();
      expect(sendt).toEqual([{ url: 'http://skjold-kontor:9980/cool/convert-to/png', navn: 'Budsjett.xlsx', størrelse: XLSX.length }]);
      const r = await t.app.f.inject({ method: 'GET', url: `/api/files/${up.json.id}/thumbnail?w=1024`, headers: { authorization: `Bearer ${t.token}` } });
      expect(r.statusCode).toBe(200);
      expect((await sharp(r.rawPayload).stats()).dominant.g).toBeGreaterThan(150);
    } finally {
      await t.stop();
    }
  });

  it('403 fra motoren (ikke i net.post_allow): null og pause, reserven tar over', async () => {
    const t = await makeApp({ env: { KONTOR_URL: 'https://kontor.eksempel.no', KONTOR_INTERN_URL: 'http://skjold-kontor:9980', KONTOR_WOPI_URL: 'http://skjold-drive:8484' } });
    let n = 0;
    (t.app.ctx as { fetch: typeof fetch }).fetch = (async () => {
      n++;
      return new Response('nei', { status: 403 });
    }) as typeof fetch;
    try {
      await setupAdmin(t);
      const up = await t.put('/api/files/upload?path=/a.odt', ODT());
      await t.app.ctx.thumbs.tom();
      expect(n).toBe(1);
      expect((await t.app.f.inject({ method: 'GET', url: `/api/files/${up.json.id}/thumbnail`, headers: { authorization: `Bearer ${t.token}` } })).statusCode).toBe(200);
      // Pause: neste fil spør ikke motoren.
      expect(await kontorMiniatyr(t.app.ctx, join(t.app.ctx.config.filesDir, 'kari', 'a.odt'), 'a.odt')).toBeNull();
      expect(n).toBe(1);
    } finally {
      await t.stop();
    }
  });

  it('KONTOR_MINIATYRER=false slår av motoren', async () => {
    const t = await makeApp({ env: { KONTOR_URL: 'https://kontor.eksempel.no', KONTOR_MINIATYRER: 'false' } });
    try {
      expect(t.app.ctx.thumbs.motor).toBeNull();
    } finally {
      await t.stop();
    }
  });
});
