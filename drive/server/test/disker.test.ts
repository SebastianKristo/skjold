// Eksterne disker: den ekte Lager-klienten (drive/lager) mot den ekte serveren, med en midlertidig mappe som «TrueNAS».
import { generateKeyPairSync, sign } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addUser, enc, makeApp, setupAdmin, type TestApp } from './helpers.js';
// @ts-ignore – Lager er ren JavaScript uten typer
import { Klient } from '../../lager/src/klient.js';
// @ts-ignore
import { Lager } from '../../lager/src/lager.js';

const vent = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function ventPå<T>(fn: () => Promise<T | false | undefined | null>, ms = 10_000): Promise<T> {
  const slutt = Date.now() + ms;
  while (Date.now() < slutt) {
    const v = await fn();
    if (v) return v;
    await vent(50);
  }
  throw new Error('tidsavbrudd');
}

describe('eksterne disker (Skjold Drive Lager)', () => {
  let t: TestApp;
  let base: string;
  let ola: string;
  let dir: string;
  let rot: string;
  let klient: any;
  let diskId: string;
  const logg: string[] = [];

  const startKlient = async (kode: string, configFil = join(dir, 'config', 'lager.json')) => {
    const lager = new Lager({ rot });
    await lager.init();
    const k = new Klient({ driveUrl: base, kode, configFil, lager, versjon: '0.1.0', logg: (m: string) => logg.push(m), pauseMs: 200 });
    k.start().catch((e: unknown) => logg.push(`start feilet: ${String(e)}`));
    return k;
  };

  beforeAll(async () => {
    t = await makeApp({ env: { LAGER_POLL_MS: '300', LAGER_BIT: '1024' } });
    await setupAdmin(t);
    ola = (await addUser(t, 'ola')).token;
    await t.app.f.listen({ port: 0, host: '127.0.0.1' });
    const a = t.app.f.server.address() as { port: number };
    base = `http://127.0.0.1:${a.port}`;
    dir = mkdtempSync(join(tmpdir(), 'lager-truenas-'));
    rot = join(dir, 'disk');
    mkdirSync(join(rot, 'Bilder'), { recursive: true });
    mkdirSync(join(dir, 'config'));
    writeFileSync(join(rot, 'Bilder', 'notat.txt'), 'hei fra TrueNAS');
    writeFileSync(join(rot, 'stor.bin'), Buffer.alloc(3000, 7));
    await sharp({ create: { width: 40, height: 30, channels: 3, background: '#d9a441' } }).png().toFile(join(rot, 'Bilder', 'gull.png'));
  });

  afterAll(async () => {
    klient?.stop();
    await t.stop();
    rmSync(dir, { recursive: true, force: true });
  });

  it('koder: bare innlogget bruker, én gang, og feil kode avvises', async () => {
    expect((await t.api('POST', '/api/disks/pair', {}, '')).status).toBe(401);
    const r = await t.api('POST', '/api/lager/pair', { code: 'AAAA-BBBB' }, '');
    expect(r.status).toBe(404);
    const k = await t.api('POST', '/api/disks/pair', { name: 'PC-disk (TrueNAS)' }, ola);
    expect(k.status).toBe(200);
    expect(k.json.code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    expect(k.json.drive_url).toMatch(/^http/);
    klient = await startKlient(k.json.code);
    const d = await ventPå(async () => (await t.api('GET', '/api/disks', undefined, ola)).json.disks.find((x: any) => x.online));
    expect(d.name).toBe('PC-disk (TrueNAS)');
    expect(d.root_id).toBe(`disk:${d.id}:/`);
    expect(d.total_bytes).toBeGreaterThan(0);
    diskId = d.id;
    // Koden er brukt opp.
    expect((await t.api('POST', '/api/lager/pair', { code: k.json.code }, '')).status).toBe(404);
    // Kari (admin) ser ikke disken til Ola.
    expect((await t.api('GET', '/api/disks')).json.disks).toEqual([]);
    expect((await t.api('GET', `/api/disks/${diskId}/files?path=/`)).status).toBe(404);
    expect((await t.api('GET', `/api/files/info?id=${enc(`disk:${diskId}:/`)}`)).status).toBe(404);
    // Lager-nøkkelen gir ikke innlogging i resten av Drive.
    const cfg = JSON.parse(readFileSync(join(dir, 'config', 'lager.json'), 'utf8'));
    expect(cfg.token).toMatch(/^lgr_/);
    expect((await t.api('GET', '/api/me', undefined, cfg.token)).status).toBe(401);
    expect((await t.api('GET', '/api/files?path=/', undefined, cfg.token)).status).toBe(401);
  });

  it('liste, info og nedlasting med område (i biter)', async () => {
    const l = await t.api('GET', `/api/disks/${diskId}/files?path=/`, undefined, ola);
    expect(l.status).toBe(200);
    expect(l.json.folder.name).toBe('PC-disk (TrueNAS)');
    expect(l.json.entries.map((e: any) => e.name)).toEqual(['Bilder', 'stor.bin']);
    const b = await t.api('GET', `/api/disks/${diskId}/files?path=/Bilder`, undefined, ola);
    const notat = b.json.entries.find((e: any) => e.name === 'notat.txt');
    expect(notat.id).toBe(`disk:${diskId}:/Bilder/notat.txt`);
    expect(notat.parent_id).toBe(`disk:${diskId}:/Bilder`);
    expect(b.json.entries.find((e: any) => e.name === 'gull.png').has_thumb).toBe(true);
    const info = await t.api('GET', `/api/files/info?id=${enc(notat.id)}`, undefined, ola);
    expect(info.json.ancestors.map((a: any) => a.name)).toEqual(['PC-disk (TrueNAS)', 'Bilder']);
    const dl = await t.api('GET', `/api/files/download?id=${enc(notat.id)}`, undefined, ola);
    expect(dl.body).toBe('hei fra TrueNAS');
    // 3000 byte leses i biter på 1024 (LAGER_BIT).
    const stor = await t.api('GET', `/api/disks/${diskId}/download?path=/stor.bin`, undefined, ola);
    expect(stor.headers['content-length']).toBe('3000');
    expect(Buffer.from(stor.body, 'latin1').length).toBe(3000);
    const del = await t.api('GET', `/api/disks/${diskId}/download?path=/stor.bin`, undefined, ola, { range: 'bytes=1000-2100' });
    expect(del.status).toBe(206);
    expect(del.headers['content-range']).toBe('bytes 1000-2100/3000');
    expect(del.body.length).toBe(1101);
  });

  it('miniatyr av et bilde', async () => {
    const r = await t.app.f.inject({ method: 'GET', url: `/api/thumb?id=${enc(`disk:${diskId}:/Bilder/gull.png`)}&size=256`, headers: { authorization: `Bearer ${ola}` } });
    expect(r.statusCode).toBe(200);
    expect(r.rawPayload.subarray(8, 12).toString()).toBe('WEBP');
  });

  it('opplasting, i biter, ny mappe, flytt, søk og slett', async () => {
    const up = await t.put(`/api/disks/${diskId}/upload?path=${enc('/Bilder/ny.txt')}&mtime=1700000000000`, 'ny fil', {}, ola);
    expect(up.status).toBe(200);
    expect(up.json.name).toBe('ny.txt');
    expect(readFileSync(join(rot, 'Bilder', 'ny.txt'), 'utf8')).toBe('ny fil');
    const a = await t.put(`/api/disks/${diskId}/upload?path=/del.txt&offset=0&total=6`, 'abc', {}, ola);
    expect(a.json).toEqual({ offset: 3, size: 6, done: false });
    const feil = await t.put(`/api/disks/${diskId}/upload?path=/del.txt&offset=1&total=6`, 'x', {}, ola);
    expect(feil.status).toBe(409);
    expect(feil.json.offset).toBe(3);
    const b = await t.put(`/api/disks/${diskId}/upload?path=/del.txt&offset=3&total=6`, 'def', {}, ola);
    expect(b.json.size).toBe(6);
    expect(readFileSync(join(rot, 'del.txt'), 'utf8')).toBe('abcdef');
    expect((await t.api('POST', `/api/disks/${diskId}/folder`, { path: '/Arkiv' }, ola)).status).toBe(200);
    expect((await t.api('POST', `/api/disks/${diskId}/folder`, { path: '/Arkiv' }, ola)).status).toBe(409);
    const extra = await t.api('POST', `/api/disks/${diskId}/folder`, { path: '/Arkiv', conflict: 'rename' }, ola);
    expect(extra.json.path).toBe('/Arkiv (1)');
    const m = await t.api('POST', `/api/disks/${diskId}/move`, { from: '/del.txt', to: '/Arkiv/del.txt' }, ola);
    expect(m.json.path).toBe('/Arkiv/del.txt');
    const rn = await t.api('POST', `/api/disks/${diskId}/move`, { from: '/Arkiv/del.txt', name: 'omdøpt.txt' }, ola);
    expect(rn.json.path).toBe('/Arkiv/omdøpt.txt');
    const s = await t.api('GET', `/api/disks/${diskId}/search?q=omdøpt`, undefined, ola);
    expect(s.json.entries.map((e: any) => e.path)).toEqual(['/Arkiv/omdøpt.txt']);
    expect((await t.api('DELETE', `/api/disks/${diskId}/files?path=${enc('/Arkiv')}`, undefined, ola)).status).toBe(200);
    expect(existsSync(join(rot, 'Arkiv'))).toBe(false);
    expect(existsSync(join(rot, '.skjold-papirkurv'))).toBe(true);
    expect((await t.api('GET', `/api/disks/${diskId}/files?path=${enc('/../')}`, undefined, ola)).status).toBe(400);
    expect((await t.api('GET', `/api/disks/${diskId}/files?path=${enc('/.skjold-papirkurv')}`, undefined, ola)).status).toBe(403);
  });

  it('kopier til Min Drive (teller i kvoten), og disken teller ikke', async () => {
    const before = (await t.api('GET', '/api/me', undefined, ola)).json.used_bytes;
    expect(before).toBe(0);
    const c = await t.api('POST', `/api/disks/${diskId}/copy-to-drive`, { path: '/Bilder/notat.txt' }, ola);
    expect(c.status).toBe(200);
    expect(c.json.path).toBe('/notat.txt');
    expect((await t.api('GET', '/api/me', undefined, ola)).json.used_bytes).toBe(15);
  });

  it('en ondsinnet Lager kan ikke skrive utenfor brukerens mappe med filnavnet (kopier til Min Drive)', async () => {
    const ekte = klient.lager.stat.bind(klient.lager);
    try {
      for (const navn of ['../kari/ond.txt', '../../data/ond.txt', '..', 'a/../../ond.txt']) {
        klient.lager.stat = async (sti: string) => ({ ...(await ekte(sti)), name: navn });
        const c = await t.api('POST', `/api/disks/${diskId}/copy-to-drive`, { path: '/Bilder/notat.txt' }, ola);
        expect(c.status).toBe(400);
      }
    } finally {
      klient.lager.stat = ekte;
    }
    expect(existsSync(join(t.dir, 'filer', 'kari', 'ond.txt'))).toBe(false);
    expect(existsSync(join(t.dir, 'data', 'ond.txt'))).toBe(false);
    expect(existsSync(join(t.dir, 'filer', 'ond.txt'))).toBe(false);
  });

  it('Skjold Backup: bare med bryteren på, bare lesing, og stopper når den slås av', async () => {
    // Drive er koblet til Skjold Cloud (falsk), og Cloud-nøkkelen signerer tjenestetokenene.
    const iss = 'https://cloud.eksempel.no';
    const key = generateKeyPairSync('ec', { namedCurve: 'P-256' });
    t.app.ctx.db.setSetting('cloud', { url: iss, server_id: 'srv_drive', server_secret: 'x', oidc: { issuer: iss, client_id: 'c' }, account: { sub: 'eier-1' }, paired_at: '' });
    const ekte = t.app.ctx.fetch;
    t.app.ctx.fetch = (async (u: any, i: any) =>
      String(u) === `${iss}/.well-known/jwks.json`
        ? new Response(JSON.stringify({ keys: [{ ...key.publicKey.export({ format: 'jwk' }), kid: 'k1' }] }), { headers: { 'content-type': 'application/json' } })
        : ekte(u, i)) as typeof fetch;
    const token = (c: Record<string, unknown>) => {
      const b = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
      const n = Math.floor(Date.now() / 1000);
      const d = `${b({ alg: 'ES256', kid: 'k1' })}.${b({ iss, aud: 'skjold-server:srv_drive', sub: 'skjold-server:srv_backup', typ: 'skjold-tjeneste', kind_fra: 'skjold-backup', konto: 'eier-1', scope: 'backup.les', iat: n, exp: n + 300, ...c })}`;
      return `${d}.${sign('sha256', Buffer.from(d), { key: key.privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64url')}`;
    };
    const tok = token({});
    expect((await t.api('GET', '/api/skjold/lager', undefined, '')).status).toBe(401);
    expect((await t.api('GET', '/api/skjold/lager', undefined, ola)).status).toBe(401);
    expect((await t.api('GET', '/api/skjold/lager', undefined, token({ konto: 'en-annen' }))).status).toBe(401);
    expect((await t.api('GET', '/api/skjold/lager', undefined, token({ scope: 'drive.snarvei' }))).status).toBe(401);
    expect((await t.api('GET', '/api/skjold/lager', undefined, tok)).json.disks).toEqual([]);
    expect((await t.api('GET', `/api/skjold/lager/${diskId}/tre`, undefined, tok)).status).toBe(404);

    // Ola slår på «Ta med i backup».
    const p = await t.api('PATCH', `/api/disks/${diskId}`, { backup: true }, ola);
    expect(p.json.backup).toBe(true);
    // Kari kan ikke slå den på for Ola.
    expect((await t.api('PATCH', `/api/disks/${diskId}`, { backup: true })).status).toBe(404);
    const l = await t.api('GET', '/api/skjold/lager', undefined, tok);
    expect(l.json.disks).toHaveLength(1);
    expect(l.json.disks[0]).toMatchObject({ id: diskId, name: 'PC-disk (TrueNAS)', owner: { username: 'ola' }, online: true });
    const tre = await t.api('GET', `/api/skjold/lager/${diskId}/tre?grense=2`, undefined, tok);
    expect(tre.json.entries).toHaveLength(2);
    expect(tre.json.neste).toBe(tre.json.entries[1][0]);
    const fil = await t.api('GET', `/api/skjold/lager/${diskId}/fil?path=${enc('/Bilder/notat.txt')}`, undefined, tok);
    expect(fil.body).toBe('hei fra TrueNAS');
    // Bare lesing: ingen skriveruter godtar tjenestetokenet.
    expect((await t.put(`/api/disks/${diskId}/upload?path=/x.txt`, 'x', {}, tok)).status).toBe(401);
    expect((await t.api('DELETE', `/api/disks/${diskId}/files?path=/stor.bin`, undefined, tok)).status).toBe(401);
    expect((await t.api('POST', `/api/disks/${diskId}/folder`, { path: '/x' }, tok)).status).toBe(401);
    // Slått av: borte med en gang.
    await t.api('PATCH', `/api/disks/${diskId}`, { backup: false }, ola);
    expect((await t.api('GET', '/api/skjold/lager', undefined, tok)).json.disks).toEqual([]);
    expect((await t.api('GET', `/api/skjold/lager/${diskId}/fil?path=${enc('/Bilder/notat.txt')}`, undefined, tok)).status).toBe(404);
    t.app.ctx.fetch = ekte;
  });

  it('frakoblet disk: «Disken er ikke tilkoblet», resten av Drive virker', async () => {
    klient.stop();
    await ventPå(async () => !(await t.api('GET', '/api/disks', undefined, ola)).json.disks[0].online);
    const r = await t.api('GET', `/api/disks/${diskId}/files?path=/`, undefined, ola);
    expect(r.status).toBe(503);
    expect(r.json).toEqual({ error: 'Disken er ikke tilkoblet', offline: true });
    expect((await t.api('GET', '/api/files?path=/', undefined, ola)).status).toBe(200);
    // Tilbake igjen med samme nøkkel (ingen ny kode).
    klient = await startKlient('');
    await ventPå(async () => (await t.api('GET', '/api/disks', undefined, ola)).json.disks[0].online);
    expect((await t.api('GET', `/api/disks/${diskId}/files?path=/`, undefined, ola)).status).toBe(200);
  });

  it('koblet fra i Drive: Lager får 401 og glemmer nøkkelen', async () => {
    expect((await t.api('DELETE', `/api/disks/${diskId}`, undefined, ola)).status).toBe(200);
    await ventPå(async () => logg.some((m) => m.includes('koblet fra i Drive')));
    // Lager logger før den lagrer config-fila, så vent til nøkkelen faktisk er borte fra fila.
    const token = () => JSON.parse(readFileSync(join(dir, 'config', 'lager.json'), 'utf8')).token;
    await ventPå(async () => { try { return token() === undefined; } catch { return false; } });
    expect(token()).toBeUndefined();
    expect((await t.api('GET', '/api/disks', undefined, ola)).json.disks).toEqual([]);
  });
});
