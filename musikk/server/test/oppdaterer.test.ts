// Oppdatering fra web-appen: Skjold Oppdaterer (Docker), reserven med filer (Proxmox), og beskjeden når ingen finnes.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { mkdtempSync, mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildApp } from '../src/app.js';
import { Db } from '../src/db.js';
import { tilAppStatus, type OppdatererStatus } from '../src/oppdaterer.js';

const URL_ = 'http://skjold-oppdaterer:8099';
const kall: string[] = [];
let svar: 'ok' | 'nei' | 'borte' = 'ok';
let jobb: OppdatererStatus['jobb'] = null;

const status = (): OppdatererStatus => ({
  container: 'skjold-musikk',
  image: 'ghcr.io/sebastiankristo/skjold/musikk:latest',
  naa: { digest: 'sha256:aaaaaaaaaaaaaaaa', id: 'sha256:1', opprettet: '2026-11-20T10:00:00Z', revisjon: 'abc1234def', versjon: null },
  nyeste: { digest: 'sha256:bbbbbbbbbbbbbbbb' },
  oppdateringTilgjengelig: true,
  sistSjekket: '2026-11-30T08:00:00Z',
  sjekkFeil: null,
  jobb,
});

const falskFetch = (async (input: string | URL | Request, init?: RequestInit) => {
  const url = String(input);
  kall.push(`${init?.method ?? 'GET'} ${url.replace(URL_, '')}`);
  if (svar === 'borte') throw new TypeError('fetch failed');
  const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { 'content-type': 'application/json' } });
  if (svar === 'nei') return json({ feil: 'Vet ikke hvilken container du er.' }, 403);
  if (url.startsWith(`${URL_}/status/meg`)) return json(status());
  if (url === `${URL_}/logg/meg`) return new Response('08:00:01 Henter …\n08:00:09 Ferdig');
  if (url === `${URL_}/oppdater/meg` && init?.method === 'POST') {
    jobb = { tilstand: 'henter', startet: new Date().toISOString(), ferdig: null, feil: null, melding: null };
    return json({ ok: true }, 202);
  }
  return json({ feil: 'Finnes ikke' }, 404);
}) as typeof fetch;

async function lagApp(oppdatererUrl: string, dataDir: string, iDocker = true) {
  const { app } = await buildApp({
    config: { port: 0, host: '127.0.0.1', dataDir, password: 'klang', ytmusicSearch: false, oppdatererUrl, oppdatererContainer: 'meg' },
    db: new Db(':memory:'),
    oppdatererFetch: falskFetch,
    iDocker,
  });
  await app.ready();
  const token = (await app.inject({ method: 'POST', url: '/api/auth/login', payload: { password: 'klang', device: 'test' } })).json().token;
  return { app, h: { authorization: `Bearer ${token}` } };
}

describe('oppdatering med Skjold Oppdaterer', () => {
  let app: FastifyInstance;
  let h: Record<string, string>;
  let dir: string;
  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), 'klang-oppd-'));
    ({ app, h } = await lagApp(URL_, dir));
  });
  afterAll(() => app.close());

  it('viser versjonen, at en ny finnes og loggen', async () => {
    svar = 'ok';
    const r = (await app.inject({ url: '/api/system/update', headers: h })).json();
    expect(r).toMatchObject({ installed: true, mode: 'docker', docker: true, pending: false });
    expect(r.status).toMatchObject({ state: 'idle', behind: 1, current: { hash: 'abc1234', date: '2026-11-20T10:00:00Z' }, container: 'skjold-musikk', latest: 'bbbbbbbbbbbb' });
    expect(r.log).toContain('Ferdig');
    expect(kall).toContain('GET /status/meg');
  });

  it('«Se etter oppdateringer» spør registeret på nytt', async () => {
    kall.length = 0;
    const r = await app.inject({ method: 'POST', url: '/api/system/update', headers: h, payload: { action: 'check' } });
    expect(r.statusCode).toBe(200);
    expect(kall).toEqual(['GET /status/meg?sjekk=1']);
  });

  it('«Oppdater nå» ber oppdatereren bytte ut containeren', async () => {
    kall.length = 0;
    const r = await app.inject({ method: 'POST', url: '/api/system/update', headers: h, payload: { action: 'update' } });
    expect(r.statusCode).toBe(202);
    expect(kall).toContain('POST /oppdater/meg');
    const st = (await app.inject({ url: '/api/system/update', headers: h })).json();
    expect(st.status.state).toBe('updating');
    // Ingen filer til Proxmox-skriptet.
    expect(existsSync(join(dir, 'updater', 'update.request'))).toBe(false);
  });

  it('bare admin får se og oppdatere', async () => {
    expect((await app.inject({ url: '/api/system/update' })).statusCode).toBe(401);
  });

  it('viser hva oppdatereren sier når den nekter', async () => {
    svar = 'nei';
    const r = (await app.inject({ url: '/api/system/update', headers: h })).json();
    expect(r.installed).toBe(false);
    expect(r.problem).toContain('Vet ikke hvilken container du er');
    const p = await app.inject({ method: 'POST', url: '/api/system/update', headers: h, payload: { action: 'update' } });
    expect(p.statusCode).toBe(502);
    expect(p.json().error ?? p.json().message).toContain('Skjold Oppdaterer');
    svar = 'ok';
  });
});

describe('uten Skjold Oppdaterer', () => {
  it('bruker filene til Proxmox-skriptet når de finnes', async () => {
    svar = 'borte';
    const dir = mkdtempSync(join(tmpdir(), 'klang-oppd-'));
    mkdirSync(join(dir, 'updater'));
    writeFileSync(join(dir, 'updater', 'status.json'), JSON.stringify({ state: 'idle', behind: 0, current: { hash: 'x' }, commits: [] }));
    const { app, h } = await lagApp(URL_, dir, false);
    const r = (await app.inject({ url: '/api/system/update', headers: h })).json();
    expect(r).toMatchObject({ installed: true, mode: 'fil' });
    const p = await app.inject({ method: 'POST', url: '/api/system/update', headers: h, payload: { action: 'update' } });
    expect(p.statusCode).toBe(200);
    expect(existsSync(join(dir, 'updater', 'update.request'))).toBe(true);
    await app.close();
  });

  it('sier at Skjold Oppdaterer må installeres i Unraid når ingen finnes', async () => {
    svar = 'borte';
    const { app, h } = await lagApp(URL_, mkdtempSync(join(tmpdir(), 'klang-oppd-')), true);
    const r = (await app.inject({ url: '/api/system/update', headers: h })).json();
    expect(r).toMatchObject({ installed: false, mode: null, docker: true });
    const p = await app.inject({ method: 'POST', url: '/api/system/update', headers: h, payload: { action: 'update' } });
    expect(p.statusCode).toBe(409);
    expect(JSON.stringify(p.json())).toContain('Installer Skjold Oppdaterer i Unraid');
    await app.close();
  });
});

describe('tilAppStatus', () => {
  const t0 = Date.parse('2026-11-30T12:00:00Z');
  const med = (j: Partial<NonNullable<OppdatererStatus['jobb']>>) => ({ ...status(), jobb: { tilstand: 'ferdig', startet: '', ferdig: null, feil: null, melding: null, ...j } as OppdatererStatus['jobb'] });
  it('oversetter tilstandene', () => {
    expect(tilAppStatus(med({ tilstand: 'henter' }), t0).state).toBe('updating');
    expect(tilAppStatus(med({ tilstand: 'bytter' }), t0).state).toBe('building');
    expect(tilAppStatus(med({ tilstand: 'starter' }), t0).state).toBe('building');
    expect(tilAppStatus(med({ tilstand: 'ferdig', ferdig: '2026-11-30T11:55:00Z' }), t0).state).toBe('done');
    expect(tilAppStatus(med({ tilstand: 'ferdig', ferdig: '2026-11-30T10:00:00Z' }), t0).state).toBe('idle');
    const f = tilAppStatus(med({ tilstand: 'rullet-tilbake', ferdig: '2026-11-30T11:00:00Z', feil: 'usunn' }), t0);
    expect(f).toMatchObject({ state: 'failed', error: 'usunn' });
  });
});
