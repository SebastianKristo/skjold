import { spawn, type ChildProcess } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chunkPlan } from '../src/core/chunks';
import { ApiError, DriveClient, ROOT_ID } from '../src/core/client';
import { addPin, emptyOffline, planSync, type OfflineState } from '../src/core/offline';

// Kontrakten (v1 + v1.1) mot en server. Samme test kjører mot tre slags servere:
//
//   npm test                                         → den falske serveren (scripts/falsk-server.mjs), tom
//   DRIVE_TEST_SERVER=ekte npm test                  → den ekte serveren (drive/server/dist, bygg den først med
//                                                      `cd ../server && npm ci && npm run build`), med midlertidige mapper
//   DRIVE_TEST_URL=http://localhost:8484 npm test    → en server som allerede kjører. Er den satt opp, logger testen inn
//                                                      med DRIVE_TEST_USER og DRIVE_TEST_PASSWORD
//
// Testen lager alt den trenger i en egen mappe (/kontrakt-…), så den kan kjøres mot en server med andre filer.

const MODE = process.env.DRIVE_TEST_URL ? 'url' : process.env.DRIVE_TEST_SERVER === 'ekte' ? 'ekte' : 'falsk';
const PORT = 20000 + Math.floor(Math.random() * 2000);
let BASE = process.env.DRIVE_TEST_URL?.replace(/\/+$/, '') ?? `http://localhost:${PORT}`;
const USER = process.env.DRIVE_TEST_USER ?? 'testadmin';
const PASSWORD = process.env.DRIVE_TEST_PASSWORD ?? 'skjold-test-123';
const DIR = `/kontrakt-${randomBytes(3).toString('hex')}`;

let srv: ChildProcess | undefined;
let tmp: string | undefined;
let c: DriveClient;

function waitFor(p: ChildProcess, text: RegExp) {
  return new Promise<void>((ok, bad) => {
    const t = setTimeout(() => bad(new Error('serveren startet ikke')), 15000);
    const on = (d: Buffer) => { if (text.test(String(d))) { clearTimeout(t); ok(); } };
    p.stdout?.on('data', on);
    p.stderr?.on('data', on);
    p.on('exit', (code) => { clearTimeout(t); bad(new Error(`serveren stoppet (${code})`)); });
  });
}

beforeAll(async () => {
  if (MODE === 'falsk') {
    srv = spawn(process.execPath, [join(__dirname, '..', 'scripts', 'falsk-server.mjs')], { env: { ...process.env, PORT: String(PORT), FALSK_TOM: '1', FALSK_CHUNK: '65536' }, stdio: 'pipe' });
    await waitFor(srv, /Falsk/);
  } else if (MODE === 'ekte') {
    const entry = join(__dirname, '..', '..', 'server', 'dist', 'index.js');
    if (!existsSync(entry)) throw new Error('Bygg serveren først: cd drive/server && npm ci && npm run build');
    tmp = mkdtempSync(join(tmpdir(), 'skjold-drive-test-'));
    srv = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', entry], {
      env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR: join(tmp, 'data'), FILES_DIR: join(tmp, 'filer'), SKJOLD_CLOUD_REMOTE: 'false', CHUNK_SIZE: '65536', WATCH: 'false', SCAN_MINUTES: '0' },
      stdio: 'pipe',
    });
    await waitFor(srv, /kjører på port/);
    // Vent til den svarer.
    for (let i = 0; i < 50; i++) { try { await fetch(`${BASE}/api/system/info`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  }
  c = new DriveClient({ deviceName: 'test' });
  const st = await c.setupStatus(BASE);
  const r = st.needsAdmin
    ? await c.setup(BASE, { username: USER, email: `${USER}@eksempel.no`, password: PASSWORD })
    : await c.login(BASE, USER, PASSWORD);
  if (!r) throw new Error('fikk ikke logget inn');
  c.base = BASE;
  c.token = r.token;
  await c.mkdir(DIR);
}, 30000);

afterAll(async () => {
  try { if (c?.token) { await c.remove(DIR); } } catch { /* uansett */ }
  srv?.kill();
  if (tmp) rmSync(tmp, { recursive: true, force: true });
});

const P = (p: string) => `${DIR}${p}`;
const names = async (p: string) => (await c.list(p)).entries.map((x) => x.name);

describe(`kontrakten mot ${MODE === 'falsk' ? 'den falske serveren' : 'den ekte serveren'}`, () => {
  it('system, oppsett og meg', async () => {
    const info = await new DriveClient().systemInfo(BASE);
    expect(info.name).toBe('Skjold Drive');
    expect(info.webdav).toBe('/dav');
    expect((await c.setupStatus(BASE)).needsAdmin).toBe(false);
    await expect(new DriveClient().login(BASE, USER, 'feil-passord')).rejects.toMatchObject({ status: 401 });
    const me = await c.me();
    expect(me.username).toBe(USER);
    expect(me.ring).toBe(false);
  });

  it('Skjold-oppsettet har feltene fra kontrakten', async () => {
    const cfg = await new DriveClient().skjoldConfig(BASE);
    expect(typeof cfg.enabled).toBe('boolean');
    if (cfg.enabled) {
      expect(cfg.clientId).toBeTruthy();
      expect(cfg.authorizationEndpoint).toMatch(/^https?:\/\//);
      expect(cfg.appRedirectUris).toContain('skjolddrive://auth');
    }
  });

  it('rotmappa har id «root»', async () => {
    const a = await c.list('/');
    expect(a.folder.id).toBe(ROOT_ID);
    const b = await c.list({ id: ROOT_ID });
    expect(b.entries.map((x) => x.name)).toEqual(a.entries.map((x) => x.name));
    expect(a.entries.map((x) => x.name)).toContain(DIR.slice(1));
  });

  it('mappe, opplasting, nytt navn, flytt med overwrite, kopi, stjerne, slett flere og gjenopprett', async () => {
    await c.mkdir(P('/A'));
    const up = await c.upload(P('/A/hei.txt'), 'Hei på deg', { mime: 'text/plain' });
    expect(up.size).toBe(Buffer.byteLength('Hei på deg'));
    expect(up.etag).toBe(createHash('sha256').update('Hei på deg').digest('hex'));
    expect((await c.text(P('/A/hei.txt'))).text).toBe('Hei på deg');
    await expect(c.upload(P('/A/hei.txt'), 'ny', { ifMatch: 'feil' })).rejects.toMatchObject({ status: 412 });
    const kopi = await c.upload(P('/A/hei.txt'), 'ny', { ifMatch: 'feil', conflict: 'rename' });
    expect(kopi.name).toMatch(/konflikt fra/);

    const r = await c.rename(P('/A/hei.txt'), 'hallo.txt');
    expect(r.path).toBe(P('/A/hallo.txt'));
    expect(r.id).toBe(up.id);

    await c.upload(P('/A/annen.txt'), 'annen');
    await expect(c.move(P('/A/annen.txt'), P('/A/hallo.txt'))).rejects.toMatchObject({ status: 409 });
    const over = await c.move({ id: (await c.info(P('/A/annen.txt'))).id }, P('/A/hallo.txt'), { overwrite: true });
    expect(over.name).toBe('hallo.txt');
    expect((await c.text(P('/A/hallo.txt'))).text).toBe('annen');

    const dir = await c.mkdir(P('/B'));
    const cp = await c.copy(P('/A/hallo.txt'), { parent_id: dir.id, name: 'kopi.txt' });
    expect(cp.path).toBe(P('/B/kopi.txt'));
    await c.star({ id: cp.id }, true);
    expect((await c.info(P('/B/kopi.txt'))).starred).toBe(true);
    expect((await c.starred()).map((x) => x.id)).toContain(cp.id);

    const ids = (await c.list(P('/A'))).entries.map((x) => x.id);
    await c.remove(ids);
    expect(await names(P('/A'))).toEqual([]);
    const trash = await c.trash();
    const t = trash.find((x) => x.id === cp.id) ?? trash.find((x) => x.name === 'hallo.txt')!;
    expect(t.trashed_at).toBeTruthy();
    await c.restoreTrash([t.id]);
    expect((await names(P('/A'))).length + (await names(P('/B'))).length).toBeGreaterThan(0);
  });

  it('opplasting i biter og fortsett etter brudd', async () => {
    const data = randomBytes(200_000);
    const { id, chunk_size } = await c.startUpload(P('/stor.bin'), data.length, 1_700_000_000_000);
    expect(chunk_size).toBe(65536);
    const plan = chunkPlan(data.length, chunk_size);
    await c.putChunk(id, plan[0].offset, data.subarray(0, plan[0].length));
    const offset = await c.uploadOffset(id);
    expect(offset).toBe(65536);
    for (const p of chunkPlan(data.length, chunk_size, offset)) await c.putChunk(id, p.offset, data.subarray(p.offset, p.offset + p.length));
    const e = await c.finishUpload(id, createHash('sha256').update(data).digest('hex'));
    expect(e.size).toBe(200_000);
    expect(e.etag).toBe(createHash('sha256').update(data).digest('hex'));
    expect(e.mtime).toBe(1_700_000_000_000);
  });

  it('del-lenke og offentlig tilgang', async () => {
    await c.upload(P('/delt.txt'), 'delt innhold');
    const s = await c.createLink(P('/delt.txt'));
    expect(s.url).toMatch(/\/s\//);
    expect((await c.shares(P('/delt.txt'))).map((x) => x.id)).toContain(s.id);
    if (MODE !== 'falsk') {
      const pub = await fetch(`${BASE}/api/public/${s.token}`).then((r) => r.json());
      expect(pub.entry.name).toBe('delt.txt');
      const dl = await fetch(`${BASE}/api/public/${s.token}/download?path=/`).then((r) => r.text());
      expect(dl).toBe('delt innhold');
    }
    await c.deleteShare(s.id);
    expect((await c.shares(P('/delt.txt'))).map((x) => x.id)).not.toContain(s.id);
  });

  it('endringslogg: full, flytt og sletting av mapper, entry null, reset', async () => {
    await c.mkdir(P('/Synk/Under'));
    await c.upload(P('/Synk/a.txt'), 'a');
    await c.upload(P('/Synk/Under/b.txt'), 'b');
    const full = await c.changes(0);
    expect(full.more).toBe(false);
    const mine = full.changes.filter((x) => x.path.startsWith(P('/Synk')));
    expect(mine.map((x) => x.path).sort()).toEqual([P('/Synk'), P('/Synk/Under'), P('/Synk/Under/b.txt'), P('/Synk/a.txt')]);
    expect(mine.every((x) => x.op === 'upsert' && x.entry)).toBe(true);

    // Offline: merk mappa og «last ned».
    let state: OfflineState = addPin(emptyOffline(), P('/Synk'));
    let plan = planSync(state, full.changes, full.cursor, { full: true });
    expect(plan.download.map((f) => f.name).sort()).toEqual(['a.txt', 'b.txt']);
    state = { ...plan.state, files: Object.fromEntries(Object.entries(plan.state.files).map(([k, f]) => [k, { ...f, local: `file:///${k}` }])) };

    // Flytt mappa: én move-linje, filene under følger med.
    await c.move(P('/Synk'), P('/Synket'));
    let page = await c.changes(state.cursor!);
    const moves = page.changes.filter((x) => x.op === 'move');
    expect(moves).toHaveLength(1);
    expect(moves[0].from_path).toBe(P('/Synk'));
    expect(moves[0].path).toBe(P('/Synket'));
    plan = planSync(state, page.changes, page.cursor);
    expect(plan.remove).toHaveLength(0);
    expect(plan.download).toHaveLength(0);
    expect(Object.values(plan.state.files).map((f) => f.path).sort()).toEqual([P('/Synket/Under/b.txt'), P('/Synket/a.txt')]);
    state = plan.state;

    // Ny fil, så slettes den: upsert-linjen får entry null, delete-linjen har entry null.
    const borte = await c.upload(P('/Synket/borte.txt'), 'x');
    await c.remove({ id: borte.id });
    page = await c.changes(state.cursor!);
    const lines = page.changes.filter((x) => x.path === P('/Synket/borte.txt'));
    expect(lines.map((x) => x.op)).toEqual(['upsert', 'delete']);
    expect(lines.every((x) => x.entry === null)).toBe(true);

    // Slett mappa: én delete-linje gjelder alt under.
    await c.remove(P('/Synket'));
    page = await c.changes(page.cursor);
    expect(page.changes.map((x) => [x.op, x.path])).toEqual([['delete', P('/Synket')]]);
    plan = planSync(state, page.changes, page.cursor);
    expect(plan.remove.map((f) => f.name).sort()).toEqual(['a.txt', 'b.txt']);
    expect(plan.state.pins).toEqual([]);

    // Ukjent cursor: reset og hele treet.
    const reset = await c.changes(page.cursor + 100_000);
    expect(reset.reset).toBe(true);
    expect(reset.cursor).toBe(page.cursor);
    expect(reset.changes.every((x) => x.op === 'upsert')).toBe(true);
    expect(reset.changes.map((x) => x.path)).toContain(DIR);
    // Full synk etter reset fjerner det som ikke finnes lenger.
    const gammel: OfflineState = { pins: [DIR], cursor: 1, files: { x: { id: 'x', path: P('/finnes-ikke.txt'), name: 'finnes-ikke.txt', size: 1, mime: 'text/plain', etag: 'e', mtime: 1, local: 'file:///x' } } };
    expect(planSync(gammel, reset.changes, reset.cursor, { full: true }).remove.map((f) => f.id)).toEqual(['x']);
  });

  it('long-poll: cursor=-1, timeout og vekking', async () => {
    const now = await c.waitChanges(-1);
    expect(now.cursor).toBeGreaterThan(0);
    const t0 = Date.now();
    const idle = await c.waitChanges(now.cursor, 1);
    expect(idle.changed).toBe(false);
    expect(Date.now() - t0).toBeLessThan(5000);
    // Gammel cursor: svar med en gang.
    expect((await c.waitChanges(now.cursor - 1, 30)).changed).toBe(true);
    const waiting = c.waitChanges(now.cursor, 20);
    await new Promise((r) => setTimeout(r, 300));
    await c.upload(P('/vekk.txt'), 'vekk');
    const woke = await waiting;
    expect(woke.changed).toBe(true);
    expect(woke.cursor).toBeGreaterThan(now.cursor);
  });

  it('feil gir ApiError med norsk melding', async () => {
    const e = await c.info(P('/finnes-ikke')).catch((x) => x);
    expect(e).toBeInstanceOf(ApiError);
    expect(e.status).toBe(404);
    expect(e.message.length).toBeGreaterThan(3);
  });
});
