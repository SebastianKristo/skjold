import { it, expect } from 'vitest';
import { createServer } from 'node:http';
import { spawnSync } from 'node:child_process';
import { Db } from '../src/db.js';
import { buildApp } from '../src/app.js';
import { vokalfilter } from '../src/karaoke.js';
import { wavHode } from '../src/lyrionSpoling.js';

it('avviser ugyldige nivåer', () => {
  for (const v of [-1, NaN, 0.5, 100]) expect(() => vokalfilter(v)).toThrow();
});

it('krever innlogging og avviser ugyldig vokalnivå før behandling', async () => {
  const db = new Db(':memory:');
  db.upsertSource({ id: 'nd', kind: 'navidrome', name: 'Navidrome', url: 'http://127.0.0.1', enabled: true, priority: 30, username: 'lytter', password: 'x' });
  const { app } = await buildApp({
    config: { port: 4747, host: '127.0.0.1', dataDir: ':memory:', password: 'klang', ytmusicSearch: false },
    db, lyrionFinn: false, cloud: { localUrls: [], schedule: () => () => undefined },
  });
  try {
    const url = '/api/karaoke/nd:s?vokal=0';
    expect((await app.inject({ url })).statusCode).toBe(401);
    const token = (await app.inject({ method: 'POST', url: '/api/auth/login', payload: { password: 'klang' } })).json().token;
    const headers = { authorization: 'Bearer ' + token };
    expect((await app.inject({ url: url + 'x', headers })).statusCode).toBe(400);
    expect((await app.inject({ url: '/api/karaoke/ukjent:s', headers })).statusCode).toBe(404);
  } finally { await app.close(); }
});

const harVerktøy = ['KLANG_FFMPEG', 'KLANG_FFPROBE'].every(k => spawnSync(process.env[k] || k.slice(6).toLowerCase(), ['-version']).status === 0);
it.skipIf(!harVerktøy)('demper midten, beholder bass og side, og kan spole i WAV', async () => {
  const data = Buffer.alloc(44100 * 4 * 2);
  for (let i = 0; i < data.length / 4; i++) {
    const tone = (hz: number) => 5000 * Math.sin(i * hz * 2 * Math.PI / 44100);
    const midt = tone(440) + tone(60);
    data.writeInt16LE(midt + tone(1100), i * 4);
    data.writeInt16LE(midt, i * 4 + 2);
  }
  const fil = Buffer.concat([wavHode(data.length), data]);
  const server = createServer((req, res) => {
    const start = Number(req.headers.range?.match(/bytes=(\d+)/)?.[1] ?? 0);
    if (req.headers.range) res.writeHead(206, { 'Content-Range': `bytes ${start}-${fil.length - 1}/${fil.length}`, 'Content-Length': fil.length - start });
    res.end(fil.subarray(start));
  });
  await new Promise<void>(ok => server.listen(0, '127.0.0.1', ok));
  const sted = server.address();
  if (!sted || typeof sted === 'string') throw Error();
  const db = new Db(':memory:');
  db.upsertSource({ id: 'nd', kind: 'navidrome', name: 'Navidrome', url: 'http://127.0.0.1:' + sted.port, enabled: true, priority: 30, username: 'lytter', password: 'x' });
  const { app } = await buildApp({
    config: { port: 4747, host: '127.0.0.1', dataDir: ':memory:', password: 'klang', ytmusicSearch: false },
    db, lyrionFinn: false, cloud: { localUrls: [], schedule: () => () => undefined },
  });
  try {
    const token = (await app.inject({ method: 'POST', url: '/api/auth/login', payload: { password: 'klang' } })).json().token;
    const url = '/api/karaoke/nd:s?t=' + encodeURIComponent(token);
    expect((await app.inject({ url })).json()).toEqual({ stereo: true });
    for (const nivå of [0, 50]) {
      const svar = await app.inject({ url: url + '&vokal=' + nivå, headers: { range: 'bytes=88244-264643' } });
      expect(svar.statusCode).toBe(206);
      expect(svar.rawPayload.length).toBe(176400);
      function styrke(hz: number) {
        let x = 0, y = 0;
        for (let i = 4410; i < 39690; i++) {
          const v = svar.rawPayload.readInt16LE(4 * i);
          const fase = 2 * Math.PI * i * hz / 44100;
          x += v * Math.cos(fase);
          y += v * Math.sin(fase);
        }
        return Math.hypot(x, y) / 17640;
      }
      expect(styrke(60)).toBeGreaterThan(4400);
      expect(styrke(1100)).toBeGreaterThan(4400);
      expect(Math.abs(styrke(440) - 50 * nivå)).toBeLessThan(300);
    }
  } finally { server.close(); await app.close(); }
});
