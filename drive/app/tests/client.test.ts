import { spawn, type ChildProcess } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chunkPlan } from '../src/core/chunks';
import { ApiError, DriveClient } from '../src/core/client';
import { addPin, emptyOffline, planSync } from '../src/core/offline';

// Klienten mot den falske serveren (scripts/falsk-server.mjs), som følger kontrakten.

const PORT = 18000 + Math.floor(Math.random() * 2000);
const BASE = `http://localhost:${PORT}`;
let srv: ChildProcess;
let c: DriveClient;

beforeAll(async () => {
  srv = spawn(process.execPath, [join(__dirname, '..', 'scripts', 'falsk-server.mjs')], { env: { ...process.env, PORT: String(PORT), FALSK_CHUNK: '65536' }, stdio: 'pipe' });
  await new Promise<void>((ok, bad) => {
    const t = setTimeout(() => bad(new Error('serveren startet ikke')), 8000);
    srv.stdout?.on('data', (d) => { if (String(d).includes('Falsk')) { clearTimeout(t); ok(); } });
  });
  c = new DriveClient({ deviceName: 'test' });
  const r = await c.login(BASE, 'ola', 'skjold123');
  c.base = BASE;
  c.token = r.token;
});

afterAll(() => { srv?.kill(); });

describe('klienten', () => {
  it('godkjenn innlogging: passordøkt trenger Skjold, Skjold-økt ser og svarer; skriv inn kode', async () => {
    const g = await c.godkjenn();
    expect(g).toEqual({ ventende: [], trengerNyInnlogging: true, tilgjengelig: true });
    const verifier = randomBytes(32).toString('base64url');
    const challenge = createHash('sha256').update(verifier).digest('base64url');
    const cfg = await new DriveClient().skjoldConfig(BASE);
    const res = await fetch(`${cfg.authorizationEndpoint}?redirect_uri=${encodeURIComponent('skjolddrive://auth')}&state=s9&code_challenge=${challenge}&code_challenge_method=S256`, { redirect: 'manual' });
    const loc = new URL(res.headers.get('location')!.replace('skjolddrive://', 'http://x/'));
    const r = await new DriveClient().skjoldApp(BASE, loc.searchParams.get('code')!, verifier, 'skjolddrive://auth');
    const s = new DriveClient({ deviceName: 'iPhone' });
    s.base = BASE;
    s.token = r.token;
    const v = await s.godkjenn();
    expect(v.trengerNyInnlogging).toBe(false);
    expect(v.ventende[0]).toMatchObject({ rid: 'rid123', valg: [12, 34, 56] });
    expect(await s.godkjennSvar('rid123', 34)).toBe('godkjent');
    await expect(s.godkjennSvar('rid123', 34)).rejects.toBeInstanceOf(ApiError);
    await expect(s.kobleInfo('AAAA-BBBB')).rejects.toBeInstanceOf(ApiError);
    expect((await s.kobleInfo('ABCD-EFGH')).navn).toBe('Media hjemme');
    expect((await s.koble('ABCD-EFGH', true)).status).toBe('koblet');
  });

  it('system og innlogging', async () => {
    const info = await new DriveClient().systemInfo(BASE);
    expect(info.name).toBe('Skjold Drive');
    expect(info.skjold.login).toBe(true);
    await expect(new DriveClient().login(BASE, 'ola', 'feil')).rejects.toBeInstanceOf(ApiError);
    const me = await c.me();
    expect(me.username).toBe('ola');
    expect(me.ring).toBe(false); // vanlig innlogging gir ikke ringen
    expect(me.used_bytes).toBeGreaterThan(0);
  });

  it('PKCE mot den falske Skjold-ID-en gir ring', async () => {
    const verifier = randomBytes(32).toString('base64url');
    const challenge = createHash('sha256').update(verifier).digest('base64url');
    const cfg = await new DriveClient().skjoldConfig(BASE);
    expect(cfg.enabled).toBe(true);
    const res = await fetch(`${cfg.authorizationEndpoint}?redirect_uri=${encodeURIComponent('skjolddrive://auth')}&state=s1&code_challenge=${challenge}&code_challenge_method=S256`, { redirect: 'manual' });
    const loc = new URL(res.headers.get('location')!.replace('skjolddrive://', 'http://x/'));
    expect(loc.searchParams.get('state')).toBe('s1');
    const r = await new DriveClient().skjoldApp(BASE, loc.searchParams.get('code')!, verifier, 'skjolddrive://auth');
    expect(r.user.ring).toBe(true);
    expect(r.user.skjold_session).toBe(true);
  });

  it('lister, sorterer, søker, nylige, stjerne, delt med meg', async () => {
    const root = await c.list('/');
    expect(root.entries.map((x) => x.name)).toContain('Dokumenter');
    expect(root.entries[0].type).toBe('folder');
    const bySize = await c.list('/Dokumenter', 'size', 'desc');
    const files = bySize.entries.filter((x) => x.type === 'file');
    expect(files[0].size).toBeGreaterThanOrEqual(files[files.length - 1].size);
    expect((await c.search('rapport')).map((x) => x.name)).toContain('Rapport 2026.pdf');
    expect((await c.recent()).length).toBeGreaterThan(3);
    expect((await c.starred()).map((x) => x.name)).toContain('Lofoten 2026');
    const shared = await c.sharedWithMe();
    expect(shared[0].owner?.name).toBe('Kari Hansen');
    const inside = await c.list({ id: shared[0].id });
    expect(inside.entries.map((x) => x.name)).toContain('Plan.txt');
    expect((await c.text({ id: inside.entries.find((x) => x.name === 'Plan.txt')!.id })).text).toMatch(/Svolvær/);
  });

  it('mappe, opplasting, gi nytt navn, flytt, stjerne, slett og gjenopprett', async () => {
    await c.mkdir('/Test');
    const up = await c.upload('/Test/hei.txt', 'Hei på deg', { mime: 'text/plain' });
    expect(up.size).toBe(Buffer.byteLength('Hei på deg'));
    expect((await c.text('/Test/hei.txt')).text).toBe('Hei på deg');
    // Konflikt med If-Match
    await expect(c.upload('/Test/hei.txt', 'ny', { ifMatch: 'feil' })).rejects.toMatchObject({ status: 412 });
    const kopi = await c.upload('/Test/hei.txt', 'ny', { ifMatch: 'feil', conflict: 'rename' });
    expect(kopi.name).toMatch(/konflikt fra/);
    await c.move('/Test/hei.txt', '/Test/hallo.txt');
    await c.mkdir('/Test/Under');
    await c.move('/Test/hallo.txt', '/Test/Under/hallo.txt');
    await c.star('/Test/Under/hallo.txt', true);
    expect((await c.info('/Test/Under/hallo.txt')).starred).toBe(true);
    await c.remove('/Test/Under/hallo.txt');
    const trash = await c.trash();
    const t = trash.find((x) => x.name === 'hallo.txt')!;
    expect(t.trashed_at).toBeTruthy();
    await c.restoreTrash([t.id]);
    expect((await c.list('/Test/Under')).entries.map((x) => x.name)).toEqual(['hallo.txt']);
    await c.remove('/Test');
    await c.emptyTrash();
    expect(await c.trash()).toEqual([]);
  });

  it('opplasting i biter og fortsett etter brudd', async () => {
    const data = randomBytes(200_000);
    const { id, chunk_size } = await c.startUpload('/stor.bin', data.length, 1234);
    expect(chunk_size).toBe(65536);
    const plan = chunkPlan(data.length, chunk_size);
    await c.putChunk(id, plan[0].offset, data.subarray(0, plan[0].length));
    // «Brudd»: spør serveren hvor langt den kom, og fortsett derfra.
    const offset = await c.uploadOffset(id);
    expect(offset).toBe(65536);
    for (const p of chunkPlan(data.length, chunk_size, offset)) await c.putChunk(id, p.offset, data.subarray(p.offset, p.offset + p.length));
    const e = await c.finishUpload(id, createHash('sha256').update(data).digest('hex'));
    expect(e.size).toBe(200_000);
    expect(e.etag).toBe(createHash('sha256').update(data).digest('hex'));
  });

  it('v1.2: Hjem, farge, etiketter, festet, prosjekter og mine delinger', async () => {
    await c.mkdir('/Farget');
    const f = await c.patch('/Farget', { color: '#5fb3a1', labels: ['gul', 'rod'] });
    expect(f.color).toBe('#5fb3a1');
    expect(f.labels).toEqual(['rod', 'gul']);
    expect((await c.labels()).find((l) => l.key === 'rod')?.count).toBeGreaterThan(0);
    await c.pin(f.id, true);
    expect((await c.info({ id: f.id })).pinned).toBe(true);
    const h = await c.home();
    expect(h.pins.map((e) => e.id)).toContain(f.id);
    expect(h.folders.length).toBeGreaterThan(0);
    expect(h.storage.used_bytes).toBeGreaterThan(0);
    const p = await c.createProject({ name: 'Test', color: '#7a8cff', ids: [f.id] });
    expect(p.file_count).toBe(1);
    expect((await c.project(p.id)).entries.map((e) => e.id)).toEqual([f.id]);
    expect((await c.removeFromProject(p.id, [f.id])).file_count).toBe(0);
    await c.deleteProject(p.id);
    expect((await c.projects()).find((x) => x.id === p.id)).toBeUndefined();
    const link = await c.createLink('/Farget');
    expect((await c.myShares()).find((x) => x.id === link.id)).toMatchObject({ name: 'Farget', type: 'folder', kind: 'link' });
    await c.pin(f.id, false);
  });

  it('del-lenke', async () => {
    const s = await c.createLink('/Dokumenter/Handleliste.txt');
    expect(s.url).toMatch(/\/s\//);
    expect((await c.shares('/Dokumenter/Handleliste.txt')).map((x) => x.id)).toContain(s.id);
    await c.deleteShare(s.id);
    expect((await c.shares('/Dokumenter/Handleliste.txt')).map((x) => x.id)).not.toContain(s.id);
  });

  it('lagring og endringslogg driver offline-synken', async () => {
    const u = await c.usage();
    expect(u.quota_bytes).toBeGreaterThan(u.used_bytes);
    const full = await c.changes(0);
    let state = addPin(emptyOffline(), '/Hytta');
    let plan = planSync(state, full.changes, full.cursor);
    expect(plan.download.map((f) => f.name)).toEqual(['Nøkkelboks.txt']);
    state = { ...plan.state, files: Object.fromEntries(Object.entries(plan.state.files).map(([k, f]) => [k, { ...f, local: 'file:///x' }])) };
    await c.upload('/Hytta/Nøkkelboks.txt', 'Ny kode');
    await c.upload('/Hytta/Ved.txt', 'Hent ved');
    const page = await c.changes(state.cursor!);
    plan = planSync(state, page.changes, page.cursor);
    expect(plan.download.map((f) => f.name).sort()).toEqual(['Nøkkelboks.txt', 'Ved.txt']);
    expect(plan.state.cursor).toBeGreaterThan(state.cursor!);
  });

  it('eksterne disker: liste med status, mappe på disken og «ikke tilkoblet»', async () => {
    const disks = await c.disks();
    expect(disks.map((d) => [d.name, d.online])).toEqual([['PC-disk (TrueNAS)', true], ['Gammel disk', false]]);
    expect(disks[0]!.root_id).toBe('disk:d1:/');
    const r = await c.diskList('d1', '/');
    expect(r.entries.map((e) => [e.name, e.type])).toEqual([['Bilder', 'folder'], ['notat.txt', 'file']]);
    expect(r.entries[1]!.id).toBe('disk:d1:/notat.txt');
    await expect(c.diskList('d2', '/')).rejects.toMatchObject({ status: 503, message: 'Disken er ikke tilkoblet' });
  });
});
