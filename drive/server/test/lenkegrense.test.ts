// Sikkerhetsgjennomgang 3: økt-token i adressen bare på medierutene, grense for opplasting via delelenke,
// og massevakt-hendelsene i sikkerhetsbufferen.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { tokenIAdressen } from '../src/http.js';
import { addUser, enc, makeApp, setupAdmin, type TestApp } from './helpers.js';

describe('?t= i adressen', () => {
  it('bare GET og HEAD på rutene som gir filer og bilder', () => {
    expect(tokenIAdressen('GET', '/api/files/download?path=/a.txt&t=x')).toBe(true);
    expect(tokenIAdressen('HEAD', '/api/files/download?id=1')).toBe(true);
    expect(tokenIAdressen('GET', '/api/thumb?id=1&size=256')).toBe(true);
    expect(tokenIAdressen('GET', '/api/files/zip?id=1')).toBe(true);
    expect(tokenIAdressen('GET', '/api/files/versions/abc/download')).toBe(true);
    expect(tokenIAdressen('GET', '/api/files/abc/thumbnail')).toBe(true);
    expect(tokenIAdressen('GET', '/api/disks/d1/download?path=/a')).toBe(true);
    expect(tokenIAdressen('POST', '/api/files/download')).toBe(false);
    expect(tokenIAdressen('DELETE', '/api/files?path=/a')).toBe(false);
    expect(tokenIAdressen('GET', '/api/me')).toBe(false);
    expect(tokenIAdressen('GET', '/api/files?path=/')).toBe(false);
    expect(tokenIAdressen('GET', '/api/admin/users')).toBe(false);
    expect(tokenIAdressen('GET', '/api/files/download/../../me')).toBe(false);
  });

  it('virker for nedlasting, men ikke for andre API-kall', async () => {
    const t = await makeApp();
    try {
      await setupAdmin(t);
      await t.put('/api/files/upload?path=/a.txt', 'hei');
      const tok = t.token;
      expect((await t.api('GET', `/api/files/download?path=/a.txt&t=${enc(tok)}`, undefined, '')).body).toBe('hei');
      expect((await t.api('GET', `/api/me?t=${enc(tok)}`, undefined, '')).status).toBe(401);
      expect((await t.api('GET', `/api/files?path=/&t=${enc(tok)}`, undefined, '')).status).toBe(401);
      expect((await t.api('DELETE', `/api/files?path=/a.txt&t=${enc(tok)}`, undefined, '')).status).toBe(401);
      expect((await t.api('GET', '/api/files/download?path=/a.txt')).body).toBe('hei');
    } finally {
      await t.stop();
    }
  });
});

describe('opplasting via delelenke', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await makeApp({ env: { LENKE_OPPLASTING_GB: '0.00001' } }); // 10 000 byte per lenke
    await setupAdmin(t);
    await t.api('POST', '/api/files/folder', { path: '/Inn' });
  });
  afterAll(() => t.stop());

  const lenke = async (token = t.token) => {
    const s = await t.api('POST', '/api/shares', { path: '/Inn', kind: 'link', allow_upload: true }, token);
    expect(s.status).toBe(200);
    return s.json.token as string;
  };

  it('stopper når lenken har nådd grensen (413), og en ny lenke har sin egen grense', async () => {
    const tok = await lenke();
    expect((await t.put(`/api/public/${tok}/upload?path=/a.bin`, Buffer.alloc(6000), {}, '')).status).toBe(200);
    const over = await t.put(`/api/public/${tok}/upload?path=/b.bin`, Buffer.alloc(6000), {}, '');
    expect(over.status).toBe(413);
    expect(over.json.error).toMatch(/grensen/);
    // Det som ble avvist, er ikke lagret.
    const liste = await t.api('GET', '/api/files?path=/Inn');
    expect(liste.json.entries.map((e: any) => e.name)).toEqual(['a.bin']);
    // Litt til får plass.
    expect((await t.put(`/api/public/${tok}/upload?path=/c.bin`, Buffer.alloc(3000), {}, '')).status).toBe(200);
    const ny = await lenke();
    expect((await t.put(`/api/public/${ny}/upload?path=/d.bin`, Buffer.alloc(6000), {}, '')).status).toBe(200);
    // Eieren selv har ingen slik grense.
    expect((await t.put('/api/files/upload?path=/Inn/stor.bin', Buffer.alloc(20000))).status).toBe(200);
  });

  it('når eieren har lagringsgrense, gjelder den i stedet (507)', async () => {
    const ola = await addUser(t, 'ola');
    await t.api('PATCH', `/api/admin/users/${ola.user.id}`, { quota_bytes: 50_000 });
    await t.api('POST', '/api/files/folder', { path: '/Inn' }, ola.token);
    const tok = await lenke(ola.token);
    // Over lenkegrensen, men under kvoten: lov.
    expect((await t.put(`/api/public/${tok}/upload?path=/a.bin`, Buffer.alloc(20000), {}, '')).status).toBe(200);
    expect((await t.put(`/api/public/${tok}/upload?path=/b.bin`, Buffer.alloc(40000), {}, '')).status).toBe(507);
  });

  it('for lite ledig plass på disken gir 507', async () => {
    const t2 = await makeApp({ env: { MIN_LEDIG_GB: '1000000000' } });
    try {
      await setupAdmin(t2);
      await t2.api('POST', '/api/files/folder', { path: '/Inn' });
      const s = await t2.api('POST', '/api/shares', { path: '/Inn', kind: 'link', allow_upload: true });
      const r = await t2.put(`/api/public/${s.json.token}/upload?path=/a.txt`, 'hei', {}, '');
      expect(r.status).toBe(507);
      expect(r.json.error).toMatch(/ledig plass/);
    } finally {
      await t2.stop();
    }
  });
});

describe('sikkerhetsbufferen viser massevakten', () => {
  it('de siste hendelsene er med i GET /api/admin/slettet', async () => {
    const t = await makeApp({ env: { MASSE_GRENSE: '3' } });
    try {
      await setupAdmin(t);
      for (const n of ['a', 'b', 'c']) await t.put(`/api/files/upload?path=/${n}.txt`, n);
      const ids = (await t.api('GET', '/api/files?path=/')).json.entries.map((e: any) => e.id).join(',');
      expect((await t.api('DELETE', `/api/files?ids=${ids}`)).status).toBe(200);
      const r = await t.api('GET', '/api/admin/slettet');
      expect(r.status).toBe(200);
      expect(r.json.massevakt).toHaveLength(1);
      expect(r.json.massevakt[0]).toMatchObject({ antall: 3, owner: { username: 'kari' } });
      expect(r.json.massevakt[0].at).toBeGreaterThan(0);
    } finally {
      await t.stop();
    }
  });
});
