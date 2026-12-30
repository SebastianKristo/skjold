/**
 * De åtte søkene fra bestillingen, mot et oppdiktet bibliotek med forvekslingsbilder og to kontoer.
 * CLIP er en enkel tabell her, ikke en ekte modell. Testen viser at søket setter sammen person, farge, tid, sted, tekst,
 * tale og motiv riktig. Hvor godt modellene kjenner igjen ekte bilder, måles i ml/tests/test_ekte_modeller.py.
 */
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
vi.hoisted(() => { process.env.BILDER_OCR = '1'; }); // som i Docker-imaget
import { finnTid, former, lagPlan } from '../src/sokeplan.js';
import { makeApp, setupAdmin, type TestApp } from './helpers.js';

const BEGREP = ['bil', 'strand', 'hund', 'fjell', 'snø', 'himmel', 'solnedgang', 'kvittering', 'katt', 'sort'];
const vektor = (t: string) => {
  const v = BEGREP.map((b) => (t.toLowerCase().includes(b) || (b === 'snø' && /snø/.test(t)) ? 1 : 0));
  return v.some(Boolean) ? v : [...v.map(() => 0).slice(1), -1];
};
let t: TestApp, meg: string, annen: string, annenToken: string;
const forrige = process.env.BILDER_TALE_URL;
const sql = (s: string, p: unknown[] = []) => t.ctx.sql.query<any>(s, p);
let nr = 0;
async function bilde(eier: string, navn: string, o: { type?: string; by?: string; land?: string; tid?: string; ser?: string; ting?: [string, string | null][]; ocr?: string; tale?: string; folk?: string[]; merker?: string[] } = {}) {
  const [a] = await sql(`INSERT INTO assets(owner_id,type,original_path,original_name,city,country,checksum,taken_at,local_taken_at,camera_model)
    VALUES($1,$2,'/test',$3,$4,$5,$6,$7::timestamp,$7::timestamp,'Kamera') RETURNING id`, [eier, o.type ?? 'image', navn, o.by ?? null, o.land ?? null, 'k' + nr++, o.tid ?? '2023-02-03']);
  const id = a!.id as string;
  for (const [l, c] of o.ting ?? []) await sql('INSERT INTO objects(asset_id,label,label_en,score,x1,y1,x2,y2,color) VALUES($1,$2,$2,.9,0,0,1,1,$3)', [id, l, c]);
  if (o.ser) await sql('INSERT INTO clip_embeddings(asset_id,embedding) VALUES($1,$2::vector)', [id, JSON.stringify(vektor(o.ser))]);
  for (const m of o.merker ?? []) await sql('INSERT INTO clip_motiv(asset_id,label) VALUES($1,$2)', [id, m]);
  if (o.ocr) await sql("INSERT INTO asset_ocr VALUES($1,$2,'[]')", [id, o.ocr]);
  if (o.tale) await sql("INSERT INTO video_tekst VALUES($1,'tale',42000,$2)", [id, o.tale]);
  for (const p of o.folk ?? []) await sql('INSERT INTO faces(owner_id,asset_id,person_id,x1,y1,x2,y2) VALUES($1,$2,$3,0,0,1,1)', [eier, id, p]);
  return id;
}
const sok = async (q: string, token?: string) =>
  (await t.api('POST', '/api/glimt/sok', { q, tolk: false }, token)).json.items as { id: string; title: string; why: string; at?: number }[];
const navn = async (q: string, token?: string) => (await sok(q, token)).map((r) => r.title).sort();

beforeAll(async () => {
  process.env.BILDER_TALE_URL = 'http://127.0.0.1:3004';
  t = await makeApp({ mlUrl: 'http://127.0.0.1:3003' });
  vi.spyOn(t.ctx.ml, 'clipText').mockImplementation(async (s) => vektor(s));
  meg = (await setupAdmin(t)).user.id;
  annen = (await t.api('POST', '/api/admin/users', { name: 'Annen', email: 'annen@eksempel.no', password: 'test-passord' })).json.id;
  annenToken = (await t.api('POST', '/api/auth/login', { email: 'annen@eksempel.no', password: 'test-passord' }, '')).json.token;
  await t.api('POST', '/api/analyse', { tale: true });
  await t.api('POST', '/api/analyse', { tale: true }, annenToken);
  const sommer = new Date().getFullYear() - 1 + '-07-10';
  for (const eier of [meg, annen]) {
    const p = async (n: string) => (await sql('INSERT INTO people(owner_id,name) VALUES($1,$2) RETURNING id', [eier, n]))[0].id as string;
    const osk = await p('Oskar'), jonas = await p('Jonas');
    // Den andre kontoen har samme slags bilder. De skal aldri dukke opp hos meg, og omvendt.
    const m = eier === meg ? '' : 'annen-';
    await bilde(eier, m + 'osk-sort-bil', { folk: [osk], ting: [['person', null], ['bil', 'svart']], ser: 'sort bil' });
    await bilde(eier, m + 'osk-rød-bil', { folk: [osk], ting: [['bil', 'rød']], ser: 'bil sort' });
    await bilde(eier, m + 'jonas-sort-bil', { folk: [jonas], ting: [['bil', 'svart']], ser: 'sort bil' });
    await bilde(eier, m + 'island-sol', { land: 'Island', by: 'Reykjavik', ser: 'solnedgang', merker: ['solnedgang'] });
    await bilde(eier, m + 'island-fjell', { land: 'Island', ser: 'fjell', merker: ['fjell'] });
    await bilde(eier, m + 'norge-sol', { land: 'Norge', ser: 'solnedgang', merker: ['solnedgang'] });
    await bilde(eier, m + 'oslo-sommer', { by: 'Oslo', land: 'Norge', tid: sommer });
    await bilde(eier, m + 'oslo-vinter', { by: 'Oslo', land: 'Norge', tid: '2022-01-10' });
    await bilde(eier, m + 'molde-sommer', { by: 'Molde', land: 'Norge', tid: sommer });
    await bilde(eier, m + 'hund-strand', { ting: [['hund', 'brun']], ser: 'hund strand', merker: ['strand'] });
    await bilde(eier, m + 'hund-stue', { ting: [['hund', 'brun']], ser: 'hund' });
    await bilde(eier, m + 'tom-strand', { ser: 'strand', merker: ['strand'] });
    await bilde(eier, m + 'tale-bergen', { type: 'video', tale: 'I morgen reiser vi til Bergen med toget' });
    await bilde(eier, m + 'video-i-bergen', { type: 'video', by: 'Bergen', land: 'Norge', tale: 'Hei på deg' });
    await bilde(eier, m + 'jonas-fjell', { folk: [jonas], ser: 'fjell', merker: ['fjell'] });
    await bilde(eier, m + 'jonas-stue', { folk: [jonas], ser: 'katt' });
    await bilde(eier, m + 'Skjermbilde 1.png', { ocr: 'Kvittering\nSum 249,00', ser: 'kvittering' });
    await bilde(eier, m + 'Skjermbilde 2.png', { ocr: 'Værmelding' });
    await bilde(eier, m + 'kvittering-foto', { ocr: 'Kvittering Sum 99', ser: 'kvittering' });
    await bilde(eier, m + 'himmel-snø', { ser: 'himmel snø', merker: ['snø'] });
    await bilde(eier, m + 'mobil', { ting: [['mobiltelefon', 'svart']], ser: 'katt' });
  }
}, 60000);
afterAll(async () => {
  if (forrige === undefined) delete process.env.BILDER_TALE_URL; else process.env.BILDER_TALE_URL = forrige;
  await t.stop();
});

it.each([
  ['Oskar ved en sort bil', ['osk-sort-bil']],
  ['Solnedgang på Island', ['island-sol']],
  ['Bilder fra Oslo i fjor sommer', ['oslo-sommer']],
  ['Bilder av hunden på stranden', ['hund-strand']],
  ['Videoen hvor noen snakker om Bergen', ['tale-bergen']],
  ['Bilder av Jonas på fjellet', ['jonas-fjell']],
  ['Skjermbildet med en kvittering', ['Skjermbilde 1.png']],
  ['Bilder med blå himmel og snø', ['himmel-snø']],
])('%s', async (q, fasit) => {
  expect(await navn(q)).toEqual(fasit);
  // Den andre kontoen får sitt eget bilde, aldri mitt.
  expect(await navn(q, annenToken)).toEqual(fasit.map((f) => 'annen-' + f));
});

it('video åpnes der ordene blir sagt, og grunnen er riktig', async () => {
  expect((await sok('Videoen hvor noen snakker om Bergen'))[0]).toMatchObject({ why: 'tale', at: 42 });
  expect((await sok('Skjermbildet med en kvittering'))[0]).toMatchObject({ why: 'tekst' });
  expect((await sok('Jonas'))[0]).toMatchObject({ why: 'person' });
});

it('uten CLIP blir det bare sikre treff, aldri tilfeldige', async () => {
  const spy = vi.spyOn(t.ctx.ml, 'clipText').mockRejectedValue(new Error('nede'));
  expect(await navn('Bilder av hunden på stranden')).toEqual(['hund-strand']);
  expect(await navn('Bilder med blå himmel og snø')).toEqual([]);
  expect(await navn('sort bil')).toEqual(['jonas-sort-bil', 'osk-sort-bil']);
  spy.mockImplementation(async (s) => vektor(s));
});

it('et navn eller sted som ikke finnes, gir ingen treff i stedet for noe som ligner', async () => {
  expect(await navn('Bilder av Frida på fjellet')).toEqual([]);
  expect(await navn('Solnedgang på Madeira')).toEqual([]);
});

it('leser tidspunkt fra vanlig norsk', () => {
  const naa = new Date(2026, 11, 26);
  const tid = (q: string) => { const r = finnTid(q, naa); return r.dato && [r.dato.fra, r.dato.til, r.rest]; };
  expect(tid('Oslo i fjor sommer')).toEqual(['2025-06-01', '2025-09-01', 'Oslo']);
  expect(tid('sommeren 2024 i Bodø')).toEqual(['2024-06-01', '2024-09-01', 'i Bodø']);
  expect(tid('hund i juli')).toEqual(['2026-07-01', '2026-08-01', 'hund']);
  expect(tid('snø forrige vinter')).toEqual(['2025-12-01', '2026-03-01', 'snø']);
  expect(tid('snø i vinter')).toEqual(['2026-12-01', '2027-03-01', 'snø']);
  expect(tid('i går')).toEqual(['2026-12-25', '2026-12-26', '']);
  expect(tid('hytta i desember 2024')?.slice(0, 2)).toEqual(['2024-12-01', '2025-01-01']);
  expect(tid('forrige måned')?.slice(0, 2)).toEqual(['2026-11-01', '2026-12-01']);
  expect(tid('forrige uke')?.slice(0, 2)).toEqual(['2026-12-14', '2026-12-21']);
  expect(tid('IMG_2024.jpg')).toBeNull();
  expect(tid('IMG 2041')).toBeNull();
  expect(tid('hund')).toBeNull();
});

it('kjenner bøyde ord og egennavn', () => {
  expect(former('stranden')).toContain('strand');
  expect(former('fjellet')).toContain('fjell');
  expect(former('hyttene')).toContain('hytte');
  expect(former('hundene')).toContain('hund');
  const plan = lagPlan('Bilder av Frida på fjellet', [], new Set());
  expect(plan.ord.map((o) => [o.ord, o.strengt])).toEqual([['frida', true], ['fjellet', false]]);
  expect(plan.motiv).not.toContain('frida');
});
