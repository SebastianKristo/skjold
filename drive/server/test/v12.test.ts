import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addUser, enc, makeApp, setupAdmin, type TestApp } from './helpers.js';

// v1.2: mappefarger, etiketter, Aktivitet, Hjem, festede, prosjekter og appvelgeren.
describe('v1.2', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await makeApp();
    await setupAdmin(t);
  });
  afterAll(async () => t.stop());

  it('mapper får farge ved oppretting og med PATCH, og fargen følger med i Entry og ved kopi', async () => {
    const m = await t.api('POST', '/api/files/folder', { path: '/[01] Prosjekter', color: '#E0705A' });
    expect(m.status).toBe(200);
    expect(m.json).toMatchObject({ type: 'folder', color: '#e0705a', parent_id: null, labels: [], link_shared: false });
    expect(typeof m.json.created_at).toBe('number');
    const p = await t.api('PATCH', '/api/files', { id: m.json.id, color: '#5fb3a1' });
    expect(p.json.color).toBe('#5fb3a1');
    expect((await t.api('PATCH', '/api/files', { id: m.json.id, color: 'rød' })).status).toBe(400);
    const cp = await t.api('POST', '/api/files/copy', { id: m.json.id, parent_id: 'root', name: 'Kopi' });
    expect(cp.json.color).toBe('#5fb3a1');
    // Filer har ikke farge.
    const fil = await t.put(`/api/files/upload?path=${enc('/[01] Prosjekter/notat.txt')}`, 'hei');
    expect(fil.json).toMatchObject({ color: null, parent_id: m.json.id });
    expect((await t.api('PATCH', '/api/files', { id: fil.json.id, color: '#123456' })).status).toBe(400);
    // Fjern fargen igjen.
    expect((await t.api('PATCH', '/api/files', { id: m.json.id, color: null })).json.color).toBeNull();
  });

  it('sorterer «[01] Navn» naturlig', async () => {
    for (const n of ['[10] Hjem', '[02] Skole', 'Arkiv', '[9] Ni']) await t.api('POST', '/api/files/folder', { path: `/${n}` });
    const names = (await t.api('GET', '/api/files?path=/')).json.entries.filter((e: any) => e.type === 'folder').map((e: any) => e.name);
    expect(names.indexOf('[01] Prosjekter')).toBeLessThan(names.indexOf('[02] Skole'));
    expect(names.indexOf('[02] Skole')).toBeLessThan(names.indexOf('[9] Ni'));
    expect(names.indexOf('[9] Ni')).toBeLessThan(names.indexOf('[10] Hjem'));
  });

  it('etiketter på filer og mapper, telling og søk etter etikett', async () => {
    const fil = await t.put(`/api/files/upload?path=${enc('/rapport.pdf')}`, '%PDF-1.4 test');
    const e = await t.api('PATCH', '/api/files', { id: fil.json.id, labels: ['gul', 'rod'] });
    expect(e.json.labels).toEqual(['rod', 'gul']);
    expect((await t.api('PATCH', '/api/files', { id: fil.json.id, labels: ['lilla'] })).status).toBe(400);
    const counts = (await t.api('GET', '/api/labels')).json.labels;
    expect(counts.find((l: any) => l.key === 'rod')).toMatchObject({ name: 'Rød', count: 1 });
    expect(counts).toHaveLength(5);
    const s = await t.api('GET', '/api/search?label=gul');
    expect(s.json.entries.map((x: any) => x.name)).toEqual(['rapport.pdf']);
  });

  it('søk med kilde og endret etter', async () => {
    const ola = await addUser(t, 'ola');
    await t.put(`/api/files/upload?path=${enc('/olas-rapport.txt')}`, 'ola', {}, ola.token);
    const id = (await t.api('GET', `/api/files/info?path=${enc('/olas-rapport.txt')}`, undefined, ola.token)).json.id;
    await t.api('POST', '/api/shares', { id, kind: 'user', username: 'kari', email: 'kari@eksempel.no', role: 'viewer' }, ola.token);
    const shared = await t.api('GET', '/api/search?q=rapport&source=shared');
    expect(shared.json.entries.map((x: any) => x.name)).toEqual(['olas-rapport.txt']);
    expect(shared.json.entries[0].owner).toMatchObject({ username: 'ola', ring: false });
    const all = await t.api('GET', '/api/search?q=rapport&source=all');
    expect(all.json.entries.map((x: any) => x.name).sort()).toEqual(['olas-rapport.txt', 'rapport.pdf']);
    const future = await t.api('GET', `/api/search?q=rapport&modified_after=${Date.now() + 60_000}`);
    expect(future.json.entries).toEqual([]);
  });

  it('aktivitet fra endringsloggen og delinger, med sammenslåing', async () => {
    await t.api('POST', '/api/files/folder', { path: '/Ferie' });
    for (let i = 0; i < 5; i++) await t.put(`/api/files/upload?path=${enc(`/Ferie/bilde-${i}.txt`)}`, `bilde ${i}`);
    await t.put(`/api/files/upload?path=${enc('/Ferie/bilde-0.txt')}`, 'endret');
    await t.api('POST', '/api/files/rename', { path: '/Ferie/bilde-1.txt', name: 'strand.txt' });
    const del = await t.api('GET', `/api/files/info?path=${enc('/Ferie/bilde-2.txt')}`);
    await t.api('DELETE', `/api/files?id=${del.json.id}`);
    await t.api('POST', '/api/shares', { path: '/Ferie', kind: 'link' });
    const a = await t.api('GET', '/api/activity?limit=20');
    expect(a.status).toBe(200);
    const types = a.json.items.map((i: any) => i.type);
    // Samme millisekund kan gi begge rekkefølger for de to første.
    expect(types.slice(0, 2).sort()).toEqual(['shared_link', 'trashed']);
    expect(types.slice(2, 4)).toEqual(['renamed', 'edited']);
    const created = a.json.items.find((i: any) => i.type === 'created' && i.path.startsWith('/Ferie/'));
    expect(created.count).toBe(5);
    expect(created.entries.length).toBeGreaterThan(0);
    expect(a.json.items.find((i: any) => i.type === 'shared_with_you')).toMatchObject({ name: 'olas-rapport.txt', actor: { username: 'ola' } });
    expect(a.json.items[0].actor).toMatchObject({ username: 'kari' });
    // Bare én fil.
    const one = await t.api('GET', `/api/activity?id=${a.json.items[3].entry.id}`);
    expect(one.json.items.every((i: any) => i.entry?.id === a.json.items[3].entry.id)).toBe(true);
    // Uten innlogging: nei.
    expect((await t.api('GET', '/api/activity', undefined, '')).status).toBe(401);
  });

  it('Hjem: foreslåtte filer (åpnet), mapper, festede og lagring per kategori', async () => {
    const info = await t.api('GET', `/api/files/info?path=${enc('/rapport.pdf')}`);
    await t.api('GET', `/api/files/download?id=${info.json.id}&inline=1`);
    const pin = await t.api('POST', '/api/pins', { id: info.json.id });
    expect(pin.json.entries.map((e: any) => e.name)).toEqual(['rapport.pdf']);
    const h = await t.api('GET', '/api/home');
    expect(h.status).toBe(200);
    expect(h.json.files[0]).toMatchObject({ name: 'rapport.pdf', reason: 'opened' });
    expect(h.json.folders.length).toBeGreaterThan(0);
    expect(h.json.folders[0]).toHaveProperty('last_activity');
    expect(h.json.pins.map((e: any) => e.name)).toEqual(['rapport.pdf']);
    expect(h.json.storage.by_type.pdf).toMatchObject({ count: 1 });
    expect((await t.api('GET', `/api/files/info?id=${info.json.id}`)).json.pinned).toBe(true);
    await t.api('DELETE', `/api/pins/${info.json.id}`);
    expect((await t.api('GET', '/api/pins')).json.entries).toEqual([]);
  });

  it('prosjekter: lag, legg til filer (en fil i flere), endre, fjern og slett', async () => {
    const a = (await t.api('GET', `/api/files/info?path=${enc('/rapport.pdf')}`)).json;
    const b = (await t.api('GET', `/api/files/info?path=${enc('/[01] Prosjekter/notat.txt')}`)).json;
    const p1 = await t.api('POST', '/api/projects', { name: 'Hytteboka', description: 'Alt om hytta', color: '#f0c46a', ids: [a.id] });
    expect(p1.status).toBe(200);
    expect(p1.json).toMatchObject({ name: 'Hytteboka', file_count: 1, color: '#f0c46a' });
    const p2 = await t.api('POST', '/api/projects', { name: 'Skole' });
    expect((await t.api('POST', `/api/projects/${p2.json.id}/files`, { ids: [a.id, b.id] })).json).toMatchObject({ added: 2, file_count: 2 });
    expect((await t.api('POST', `/api/projects/${p2.json.id}/files`, { ids: [a.id] })).json.added).toBe(0);
    expect((await t.api('POST', '/api/projects', { name: '' })).status).toBe(400);
    const list = await t.api('GET', '/api/projects');
    expect(list.json.projects.map((p: any) => p.name).sort()).toEqual(['Hytteboka', 'Skole']);
    const info = await t.api('GET', `/api/files/info?id=${a.id}`);
    expect(info.json.projects.map((p: any) => p.name)).toEqual(['Hytteboka', 'Skole']);
    const one = await t.api('GET', `/api/projects/${p2.json.id}`);
    expect(one.json.entries).toHaveLength(2);
    expect((await t.api('PATCH', `/api/projects/${p2.json.id}`, { name: 'Skole 2026' })).json.name).toBe('Skole 2026');
    expect((await t.api('DELETE', `/api/projects/${p2.json.id}/files`, { ids: [b.id] })).json).toMatchObject({ removed: 1, file_count: 1 });
    // Filer i papirkurven vises ikke i prosjektet.
    await t.api('DELETE', `/api/files?id=${a.id}`);
    expect((await t.api('GET', `/api/projects/${p1.json.id}/files`)).json.entries).toEqual([]);
    expect((await t.api('DELETE', `/api/projects/${p1.json.id}`)).status).toBe(200);
    expect((await t.api('GET', `/api/projects/${p1.json.id}`)).status).toBe(404);
    // Andres prosjekter: nei.
    const ola = await addUser(t, 'per');
    expect((await t.api('GET', `/api/projects/${p2.json.id}`, undefined, ola.token)).status).toBe(404);
  });

  it('appvelgeren gir standardlisten uten Skjold Cloud', async () => {
    const r = await t.api('GET', '/api/apps');
    expect(r.json).toMatchObject({ source: 'standard', cloud_url: null });
    expect(r.json.apps.map((a: any) => a.id)).toEqual(['musikk', 'media', 'bilder', 'drive', 'kontor', 'skriv', 'notat', 'glimt', 'torden', 'stack', 'backup', 'lab', 'kalender', 'huske', 'cloud', 'konto']);
    expect(r.json.apps.find((a: any) => a.id === 'drive')).toMatchObject({ url: '/', her: true });
    expect(r.json.apps.find((a: any) => a.id === 'musikk').url).toBeNull();
    expect(r.json.apps.find((a: any) => a.id === 'kontor').url).toBe('/kontor/ny');
  });

  it('appvelgeren lenker rett til naboene i Skjold Cloud', async () => {
    const ekte = t.app.ctx.fetch;
    (t.app.ctx as { fetch: typeof fetch }).fetch = (async (url: string) => {
      if (String(url).includes('/naboer')) {
        return Response.json({ servers: [
          { server_id: 'srv_m', kind: 'skjold-musikk', urls: { remote: 'https://musikk.eksempel.no', local: ['http://192.168.1.20:4747'] } },
          { server_id: 'srv_n', kind: 'skjold-notat', urls: { remote: null, local: ['http://192.168.1.20:3000'] } },
        ] });
      }
      throw new Error('uventet');
    }) as typeof fetch;
    t.app.ctx.db.setSetting('cloud', { url: 'https://hjem.eksempel.no', server_id: 'srv_abc', server_secret: 'sks_hemmelig', oidc: null, paired_at: '', auto: true });
    try {
      const r = (await t.api('GET', '/api/apps')).json;
      const a = (id: string) => r.apps.find((x: any) => x.id === id);
      expect(r.cloud_url).toBe('https://hjem.eksempel.no');
      expect(a('musikk').url).toBe('https://musikk.eksempel.no');
      expect(a('notat')).toMatchObject({ url: 'http://192.168.1.20:3000', snarvei: { ny: false } });
      expect(a('cloud').url).toBe('https://hjem.eksempel.no/konto/?side=cloud');
      expect(a('konto').url).toBe('https://hjem.eksempel.no/konto/');
      expect(a('media').url).toBeNull();
      expect(a('drive').her).toBe(true);
    } finally {
      (t.app.ctx as { fetch: typeof fetch }).fetch = ekte;
      t.app.ctx.db.setSetting('cloud', null);
    }
  });
});
