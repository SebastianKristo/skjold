import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addUser, enc, makeApp, setupAdmin, type TestApp } from './helpers.js';

// Felles mapper per bolig (src/bolig.ts): /Bolig/<navn> hos eieren, delt med alle medlemmene, synket som en vanlig mappe.

describe('bolig: felles mappe for husstanden', () => {
  let t: TestApp;
  let ola: { token: string; user: any };
  let per: { token: string; user: any };
  let lise: { token: string; user: any };
  let bolig: any;

  beforeAll(async () => {
    t = await makeApp({ env: { SKANN_TESSERACT: '/finnes/ikke/tesseract' } });
    await setupAdmin(t);
    ola = await addUser(t, 'ola');
    per = await addUser(t, 'per');
    lise = await addUser(t, 'lise');
  });
  afterAll(() => t.stop());

  const stier = (r: any) => r.json.changes.map((c: any) => `${c.op} ${c.path}`);

  it('administratoren lager en bolig med medlemmer; bare administratorer kan', async () => {
    expect((await t.api('POST', '/api/admin/boliger', { navn: 'Hjemme', medlemmer: [] }, ola.token)).status).toBe(403);
    // Lise har allerede en egen mappe med samme navn: den flyttes til side når hun blir medlem senere.
    await t.api('POST', '/api/files/folder', { path: '/Bolig/Hjemme' }, lise.token);
    await t.put('/api/files/upload?path=/Bolig/Hjemme/egen.txt', 'min', {}, lise.token);
    const r = await t.api('POST', '/api/admin/boliger', { navn: 'Hjemme', medlemmer: ['ola', per.user.id] });
    expect(r.status).toBe(200);
    bolig = r.json;
    expect(bolig.sti).toBe('/Bolig/Hjemme');
    expect(bolig.eier.username).toBe('kari');
    expect(bolig.medlemmer.map((m: any) => m.username).sort()).toEqual(['kari', 'ola', 'per']);
    expect(bolig.mappe_id).toBeTruthy();
    expect((await t.api('POST', '/api/admin/boliger', { navn: 'hjemme', medlemmer: [] })).status).toBe(409);
    expect((await t.api('POST', '/api/admin/boliger', { navn: 'Hytta', medlemmer: ['finnes-ikke'] })).status).toBe(404);
    expect((await t.api('POST', '/api/admin/boliger', { navn: '../x', medlemmer: [] })).status).toBe(400);
  });

  it('medlemmene ser mappa i sin egen /Bolig og kan legge filer der (de havner hos eieren)', async () => {
    const mine = await t.api('GET', '/api/boliger', undefined, ola.token);
    expect(mine.json.boliger.map((b: any) => b.navn)).toEqual(['Hjemme']);
    expect(mine.json.boliger[0].er_eier).toBe(false);
    const l = await t.api('GET', `/api/files?path=${enc('/Bolig')}`, undefined, ola.token);
    expect(l.status).toBe(200);
    const hjemme = l.json.entries.find((e: any) => e.name === 'Hjemme');
    expect(hjemme.path).toBe('/Bolig/Hjemme');
    expect(hjemme.owner.username).toBe('kari');
    const up = await t.put(`/api/files/upload?path=${enc('/Bolig/Hjemme/Handleliste.txt')}`, 'melk', {}, ola.token);
    expect(up.status).toBe(200);
    expect(up.json.owner.username).toBe('kari');
    // Per og eieren ser den samme fila på samme sti.
    const dl = await t.app.f.inject({ method: 'GET', url: `/api/files/download?path=${enc('/Bolig/Hjemme/Handleliste.txt')}`, headers: { authorization: `Bearer ${per.token}` } });
    expect(dl.body).toBe('melk');
    expect((await t.api('GET', `/api/files/info?path=${enc('/Bolig/Hjemme/Handleliste.txt')}`)).json.id).toBe(up.json.id);
    // Undermapper og flytting inne i boligen virker også.
    expect((await t.api('POST', '/api/files/folder', { path: '/Bolig/Hjemme/Regninger' }, per.token)).status).toBe(200);
    expect((await t.api('POST', '/api/files/move', { from: '/Bolig/Hjemme/Handleliste.txt', to: '/Bolig/Hjemme/Regninger/Handleliste.txt' }, per.token)).status).toBe(200);
    // Ikke-medlemmer får ikke noe.
    expect((await t.api('GET', `/api/files?path=${enc('/Bolig/Hjemme')}`, undefined, lise.token)).json.entries.map((e: any) => e.name)).toEqual(['egen.txt']);
  });

  it('bolig-mappa kan ikke flyttes, gis nytt navn eller slettes fra Drive, og delingen kan ikke fjernes', async () => {
    expect((await t.api('DELETE', `/api/files?path=${enc('/Bolig/Hjemme')}`, undefined, ola.token)).status).toBe(400);
    expect((await t.api('POST', '/api/files/rename', { path: '/Bolig/Hjemme', name: 'Annet' })).status).toBe(400);
    expect((await t.api('POST', '/api/files/move', { from: '/Bolig', to: '/Gammelt' })).status).toBe(400);
    expect((await t.api('POST', '/api/files/folder', { path: '/Bolig/Hjemme' }, ola.token)).status).toBe(409);
    const s = (await t.api('GET', `/api/shares?path=${enc('/Bolig/Hjemme')}`)).json.shares;
    expect(s.length).toBe(2);
    expect(s.every((x: any) => x.bolig_id === bolig.id && x.role === 'editor')).toBe(true);
    expect((await t.api('DELETE', `/api/shares/${s[0].id}`)).status).toBe(400);
  });

  it('synk: medlemmet får bolig-mappa og endringene i den, men ikke resten av eierens filer', async () => {
    const full = await t.api('GET', '/api/changes?cursor=0', undefined, ola.token);
    expect(stier(full)).toEqual(expect.arrayContaining(['upsert /Bolig', 'upsert /Bolig/Hjemme', 'upsert /Bolig/Hjemme/Regninger', 'upsert /Bolig/Hjemme/Regninger/Handleliste.txt']));
    const c = full.json.cursor;
    await t.put('/api/files/upload?path=/privat.txt', 'bare kari');
    await t.put(`/api/files/upload?path=${enc('/Bolig/Hjemme/Ny.txt')}`, 'ny', {}, per.token);
    await t.api('POST', '/api/files/rename', { path: '/Bolig/Hjemme/Ny.txt', name: 'Nyere.txt' }, per.token);
    const inc = await t.api('GET', `/api/changes?cursor=${c}`, undefined, ola.token);
    expect(inc.json.reset).toBe(false);
    expect(stier(inc)).toEqual(['upsert /Bolig/Hjemme/Ny.txt', 'move /Bolig/Hjemme/Nyere.txt']);
    expect(inc.json.changes[1].from_path).toBe('/Bolig/Hjemme/Ny.txt');
    expect(inc.json.changes[0].entry.owner.username).toBe('kari');
    // Flyttet ut av boligen (hos eieren): en sletting for medlemmet.
    await t.api('POST', '/api/files/move', { from: '/Bolig/Hjemme/Nyere.txt', to: '/Nyere.txt' });
    const ut = await t.api('GET', `/api/changes?cursor=${inc.json.cursor}`, undefined, ola.token);
    expect(stier(ut)).toEqual(['delete /Bolig/Hjemme/Nyere.txt']);
    expect((await t.api('GET', `/api/changes?cursor=${ut.json.cursor}`, undefined, ola.token)).json.changes).toEqual([]);
  });

  it('long-poll våkner når noe endres i boligen', async () => {
    const c = (await t.api('GET', '/api/changes?cursor=0', undefined, ola.token)).json.cursor;
    const vent = t.api('GET', `/api/changes/wait?cursor=${c}&timeout=3`, undefined, ola.token);
    await new Promise((r) => setTimeout(r, 50));
    await t.put(`/api/files/upload?path=${enc('/Bolig/Hjemme/Vekk.txt')}`, 'v', {}, per.token);
    const v = await vent;
    expect(v.json.changed).toBe(true);
    expect(v.json.cursor).toBeGreaterThan(c);
  });

  it('nytt medlem får tilgang med en gang, og klientene får hele treet på nytt', async () => {
    const før = (await t.api('GET', '/api/changes?cursor=0', undefined, lise.token)).json.cursor;
    const p = await t.api('PATCH', `/api/admin/boliger/${bolig.id}`, { legg_til: ['lise'] });
    expect(p.status).toBe(200);
    expect(p.json.medlemmer.map((m: any) => m.username)).toContain('lise');
    // Lises egen mappe ble flyttet til side.
    const l = (await t.api('GET', `/api/files?path=${enc('/Bolig')}`, undefined, lise.token)).json.entries.map((e: any) => e.name).sort();
    expect(l).toEqual(['Hjemme', 'Hjemme (egen)']);
    expect((await t.api('GET', `/api/files?path=${enc('/Bolig/Hjemme (egen)')}`, undefined, lise.token)).json.entries.map((e: any) => e.name)).toEqual(['egen.txt']);
    const r = await t.api('GET', `/api/changes?cursor=${før}`, undefined, lise.token);
    expect(r.json.reset).toBe(true);
    expect(stier(r)).toEqual(expect.arrayContaining(['upsert /Bolig/Hjemme', 'upsert /Bolig/Hjemme/Regninger/Handleliste.txt', 'upsert /Bolig/Hjemme (egen)/egen.txt']));
    expect(stier(r)).not.toContain('upsert /Bolig/Hjemme/egen.txt');
  });

  it('skanne-innboksen kan legge dokumenter rett i bolig-mappa', async () => {
    const n = (await t.api('POST', '/api/skann', undefined, ola.token)).json;
    await t.put(`/api/skann/${n.id}/sider/1`, await sharp({ create: { width: 100, height: 140, channels: 3, background: '#fff' } }).jpeg().toBuffer(), {}, ola.token);
    const r = await t.api('POST', `/api/skann/${n.id}/ferdig`, { mappe: '/Bolig/Hjemme/Post', tittel: 'Brev fra kommunen' }, ola.token);
    expect(r.status).toBe(200);
    expect(r.json.fil.owner.username).toBe('kari');
    expect(r.json.fil.path).toMatch(/^\/Bolig\/Hjemme\/Post\/\d{4}-\d\d-\d\d - Brev fra kommunen\.pdf$/);
  });

  it('fjernet medlem mister tilgangen; boligen kan få nytt navn og slettes uten at filene forsvinner', async () => {
    const c = (await t.api('GET', '/api/changes?cursor=0', undefined, per.token)).json.cursor;
    const p = await t.api('PATCH', `/api/admin/boliger/${bolig.id}`, { medlemmer: ['ola', 'lise'] });
    expect(p.json.medlemmer.map((m: any) => m.username).sort()).toEqual(['kari', 'lise', 'ola']);
    expect((await t.api('GET', `/api/files?path=${enc('/Bolig/Hjemme')}`, undefined, per.token)).status).toBe(404);
    expect((await t.api('GET', '/api/boliger', undefined, per.token)).json.boliger).toEqual([]);
    const r = await t.api('GET', `/api/changes?cursor=${c}`, undefined, per.token);
    expect(r.json.reset).toBe(true);
    expect(stier(r).some((s: string) => s.includes('/Bolig/Hjemme'))).toBe(false);
    // Nytt navn: mappa flyttes hos eieren, og medlemmene finner den på den nye stien.
    const nytt = await t.api('PATCH', `/api/admin/boliger/${bolig.id}`, { navn: 'Huset' });
    expect(nytt.json.sti).toBe('/Bolig/Huset');
    expect((await t.api('GET', `/api/files?path=${enc('/Bolig/Huset/Regninger')}`, undefined, ola.token)).json.entries.map((e: any) => e.name)).toEqual(['Handleliste.txt']);
    expect((await t.api('PATCH', `/api/admin/boliger/${bolig.id}`, { fjern: ['kari'] })).status).toBe(400);
    expect((await t.api('GET', '/api/admin/boliger')).json.boliger.length).toBe(1);
    // Slettet: delingene er borte, mappa ligger igjen hos eieren.
    const d = await t.api('DELETE', `/api/admin/boliger/${bolig.id}`);
    expect(d.json).toEqual({ ok: true, mappe: '/Bolig/Huset' });
    expect((await t.api('GET', `/api/files?path=${enc('/Bolig/Huset')}`, undefined, ola.token)).status).toBe(404);
    expect((await t.api('GET', `/api/files?path=${enc('/Bolig/Huset')}`)).status).toBe(200);
    expect((await t.api('GET', `/api/shares?path=${enc('/Bolig/Huset')}`)).json.shares).toEqual([]);
    // Nå kan eieren rydde selv.
    expect((await t.api('POST', '/api/files/rename', { path: '/Bolig/Huset', name: 'Arkiv' })).status).toBe(200);
  });
});
