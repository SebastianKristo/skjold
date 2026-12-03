// Åpen XMLTV-reserve (epgshare01) for SVT uten nøkkel og for DR og de danske kanalene.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { gzipSync } from 'node:zlib';

process.env.SKJOLD_LIVETV_LOGOS = 'off';
process.env.SKJOLD_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'skjold-openguide-'));

const og = await import('../src/livetv/openguide.js');
const { presetProgrammes } = await import('../src/livetv/feeds.js');
const { PRESETS } = await import('../src/livetv/presets.js');
const { xmltvTime } = await import('../src/livetv/xmltv.js');

const NOW = Date.UTC(2026, 11, 3, 12);
const H = 3600_000;

const prog = (ch: string, start: number, title: string, cat = '') =>
  `<programme channel="${ch}" start="${xmltvTime(start)}" stop="${xmltvTime(start + H)}"><title lang="sv">${title}</title>${cat ? `<category>${cat}</category>` : ''}</programme>`;

const SE = `<?xml version="1.0" encoding="UTF-8"?><tv>
<channel id="SVT1.se"><display-name>SVT 1 HD</display-name></channel>
<channel id="SVTB.se"><display-name>SVT Barn</display-name></channel>
<channel id="TV4.se"><display-name>TV4</display-name></channel>
${prog('SVT1.se', NOW, 'Rapport', 'Nyheter')}
${prog('SVT1.se', NOW + H, 'Agenda')}
${prog('SVT1.se', NOW + 30 * 24 * H, 'Langt fram')}
${prog('SVTB.se', NOW, 'Bolibompa')}
${prog('TV4.se', NOW, 'Nyheterna')}
</tv>`;

const DK = `<?xml version="1.0" encoding="UTF-8"?><tv>
<channel id="DR1.dk"><display-name>DR1</display-name></channel>
<channel id="DRRamasjang.dk"><display-name>DR Ramasjang</display-name></channel>
${prog('DR1.dk', NOW, 'TV Avisen')}
${prog('DRRamasjang.dk', NOW, 'Motor Mille')}
</tv>`;

const row = (preset: string) => ({ id: preset, source_id: 'presets', preset_id: preset, tvg_id: `skjold.${preset}`, name: PRESETS.find((p) => p.id === preset)!.name, number: 1, enabled: 1 }) as any;

describe('åpen tablå', () => {
  test('navn sammenlignes uten mellomrom, «HD» og landendelse', () => {
    assert.equal(og.normChannelName('SVT 1 HD'), 'svt1');
    assert.equal(og.normChannelName('SVT1.se'), 'svt1');
    assert.equal(og.normChannelName('DR Ramasjang'), 'drramasjang');
    assert.equal(og.normChannelName('TV 2/Bornholm'), 'tv2bornholm');
  });

  test('SVT og DR har reserve; nye danske kanaler finnes', () => {
    for (const id of ['svt1', 'svt2', 'svtbarn', 'kunskapskanalen', 'svt24']) assert.equal(PRESETS.find((p) => p.id === id)!.openGuide?.code, 'SE1', id);
    for (const id of ['dr1', 'dr2', 'drramasjang', 'folketinget', 'tvsyd', 'tv2bornholm']) assert.equal(PRESETS.find((p) => p.id === id)!.openGuide?.code, 'DK1', id);
  });

  test('programmene flyttes til Skjolds kanal-id, begrenses til vinduet og barnekanalen merkes', () => {
    const file = og.indexOpenGuide(SE);
    const r = og.openGuideProgrammes(file, [{ names: ['SVT1.se'], tvgId: 'skjold.svt1', kids: false }, { names: ['Finnes ikke'], tvgId: 'x', kids: false }], NOW - 24 * H, NOW + 7 * 24 * H);
    assert.deepEqual(r.programmes.map((p) => p.title), ['Rapport', 'Agenda']);
    assert.ok(r.programmes.every((p) => p.channel === 'skjold.svt1'));
    assert.deepEqual(r.missing, ['Finnes ikke']);
    const kids = og.openGuideProgrammes(file, [{ names: ['SVTBarn.se', 'SVT Barn'], tvgId: 'b', kids: true }], 0, Infinity);
    assert.deepEqual(kids.programmes[0]!.kinds, ['kids']);
  });

  test('navn som begynner likt finnes, men SVT2 finner ikke SVT24', () => {
    const file = og.indexOpenGuide(`<tv>
<channel id="SVT1.Sverige.se"><display-name>SVT1 Sverige</display-name></channel>
<channel id="SVT24.se"><display-name>SVT24 HD</display-name></channel>
<channel id="SVT1Tolk.se"><display-name>SVT1 Teckentolkat</display-name></channel>
</tv>`);
    assert.equal(og.findOpenGuideChannel(file, ['SVT1.se', 'SVT1', 'SVT 1']), 'SVT1.Sverige.se');
    assert.equal(og.findOpenGuideChannel(file, ['SVT2.se', 'SVT2', 'SVT 2']), null);
    assert.equal(og.findOpenGuideChannel(file, ['SVT24']), 'SVT24.se');
    assert.deepEqual(og.similarChannels(file, 'SVT 2'), ['SVT1.Sverige.se («SVT1 Sverige»)', 'SVT24.se («SVT24 HD»)', 'SVT1Tolk.se («SVT1 Teckentolkat»)']);
    const r = og.openGuideProgrammes(file, [{ names: ['SVT1.se'], tvgId: 'x', kids: false }], 0, Infinity);
    assert.deepEqual(r.problems, ['SVT1.se finnes som SVT1.Sverige.se, men uten programmer nå']);
  });

  test('bare programmene for kanalene vi har pakkes ut (store landfiler)', () => {
    const file = og.indexOpenGuideBuffer(Buffer.from(SE), [['SVT1.se'], ['SVT Barn']]);
    assert.equal(file.channels.length, 3, 'hele kanallisten beholdes');
    assert.deepEqual([...file.byChannel.keys()].sort(), ['SVT1.se', 'SVTB.se']);
    assert.equal(file.byChannel.get('SVT1.se')!.length, 3);
    assert.equal(file.byChannel.get('SVT1.se')![0]!.categories![0], 'Nyheter');
  });

  test('presetProgrammes bruker den åpne kilden for SVT uten nøkkel og for DR (gzip), plassholdere for resten', async () => {
    const asked: string[] = [];
    const fetchOpen = async (url: string) => {
      asked.push(url);
      if (url.includes('SE1')) return gzipSync(Buffer.from(SE));
      if (url.includes('DK1')) return Buffer.from(DK);
      throw new Error('ukjent');
    };
    og.forgetOpenGuide();
    const rows = ['svt1', 'svtbarn', 'svt2', 'dr1', 'drramasjang'].map(row);
    const g = await presetProgrammes(rows, NOW, fetchOpen);
    assert.deepEqual(asked.sort(), [og.openGuideUrl('DK1'), og.openGuideUrl('SE1')]);
    const titles = (id: string) => g.programmes.filter((p) => p.channel === `skjold.${id}`).map((p) => p.title);
    assert.deepEqual(titles('svt1'), ['Rapport', 'Agenda']);
    assert.deepEqual(titles('svtbarn'), ['Bolibompa']);
    assert.deepEqual(titles('dr1'), ['TV Avisen']);
    assert.deepEqual(titles('drramasjang'), ['Motor Mille']);
    assert.ok(titles('svt2').length > 10, 'SVT2 finnes ikke i filen – plassholdere');
    assert.equal(g.withGuide, 4);
    assert.equal(g.errors.length, 1);
    assert.match(g.errors[0]!, /SE1, 3 kanaler i filen.*fant ikke SVT2\.se \(lignende i filen: SVT1\.se \(«SVT 1 HD»\), SVTB\.se \(«SVT Barn»\)\)/);

    // Bufret: ingen ny henting
    await presetProgrammes(rows, NOW + H, fetchOpen);
    assert.equal(asked.length, 2);
  });

  test('feil hos kilden gir plassholdere og en feilmelding', async () => {
    og.forgetOpenGuide();
    const g = await presetProgrammes([row('dr2')], NOW, async () => {
      throw new Error('HTTP 503');
    });
    assert.match(g.errors.join(), /DK1.*HTTP 503/);
    assert.equal(g.withGuide, 0);
    assert.ok(g.programmes.length > 0);
  });
});
