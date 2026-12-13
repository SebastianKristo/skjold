import { afterEach, describe, expect, it } from 'vitest';
import { cpSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import { Db } from '../src/db.js';
import { readToken, signLydToken, tokenGrunn } from '../src/auth.js';
import { HoppVakt, lydFeilmelding } from '../src/hoppVakt.js';
import { alleKandidater, erLokal, lydKandidater, lyrionPlass, prøvdTekst, testLyd, velgLydBase } from '../src/lydadresse.js';
import { sjekkSelv } from '../src/egenAdresse.js';
import { samleSkjold, type SkjoldKilde } from '../src/outputs.js';

// «Sangene spoler bare videre til neste»: Lyrion fikk ikke hentet lydadressen og hoppet gjennom køen.
// Falsk Lyrion som oppfører seg som den ekte: henter adressen den får (via appen når adressen er en den når),
// og hopper til neste sang når den ikke får hentet den.

const json = (b: unknown) => new Response(JSON.stringify(b), { headers: { 'content-type': 'application/json' } });
const OFFENTLIG = 'https://musikk.eksempel.no';
const LOKAL = 'http://192.168.1.20:4747';

/** Spillerne: en Skjold-enhet (squeezelite) og en vanlig Squeezebox. */
const SPILLERE = [
  { playerid: 'aa:bb:cc:00:00:01', name: 'squeezelite', model: 'squeezelite', connected: 1, ip: '192.168.1.30:41234' },
  { playerid: '00:04:20:12:34:56', name: 'Kjøkken', modelname: 'Squeezebox Radio', connected: 1, ip: '192.168.1.31:41234' },
];

interface Spiller { kø: string[]; index: number; tid: number; mode: string }

function falskLyrion(når: (url: string) => boolean, appen: () => FastifyInstance) {
  const kall: string[][] = [];
  const spillere = new Map<string, Spiller>();
  const henting: Promise<unknown>[] = [];
  const spiller = (p: string) => { let s = spillere.get(p); if (!s) { s = { kø: [], index: 0, tid: 0, mode: 'stop' }; spillere.set(p, s); } return s; };
  /** Lyrion prøver sangen den står på: får den hentet den, spiller den. Ellers neste. */
  const prøv = async (s: Spiller) => {
    const url = s.kø[s.index];
    if (!url) { s.mode = 'stop'; return; }
    if (!når(url)) { s.tid = 0; return; }
    const u = new URL(url);
    const r = await appen().inject({ url: u.pathname + u.search, headers: { 'user-agent': 'Lyrion Music Server/9.0.2' } });
    if (r.statusCode < 400) { s.mode = 'play'; s.tid = 1.2; } else s.tid = 0;
  };
  const f = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    if (!url.startsWith('http://192.168.1.20:9000/jsonrpc.js')) throw new TypeError('fetch failed');
    const [player, cmd] = JSON.parse(String(init?.body)).params as [string, string[]];
    kall.push([player, ...cmd]);
    const s = spiller(player);
    switch (cmd[0]) {
      case 'serverstatus': return json({ result: { version: '9.0.2', ip: '192.168.1.20', httpport: '9000' } });
      case 'players': return json({ result: { players_loop: SPILLERE } });
      case 'status': {
        // Fikk ikke hentet sangen: hopp til neste (som Lyrion gjør), og prøv den.
        if (s.mode === 'play' && s.tid === 0 && s.index < s.kø.length - 1) { s.index++; const p = prøv(s); henting.push(p); await p; }
        return json({ result: { mode: s.mode, time: s.tid, duration: 200, playlist_cur_index: String(s.index), playlist_tracks: s.kø.length, 'mixer volume': 40 } });
      }
      case 'playlist':
        if (cmd[1] === 'play') { s.kø = [cmd[2]!]; s.index = 0; s.mode = 'play'; s.tid = 0; const p = prøv(s); henting.push(p); await p; }
        if (cmd[1] === 'add') s.kø.push(cmd[2]!);
        if (cmd[1] === 'clear') s.kø = [];
        return json({ result: {} });
      case 'stop': s.mode = 'stop'; return json({ result: {} });
      default: return json({ result: {} });
    }
  }) as typeof fetch;
  return { f, kall, spiller };
}

const åpne: FastifyInstance[] = [];
afterEach(async () => { for (const a of åpne.splice(0)) await a.close(); });

async function server(o: { når?: (url: string) => boolean; svarer?: (url: string) => Promise<boolean>; publicUrl?: string; db?: Db; streamBase?: string; docker?: { navn: string[]; ip: string[] }; skjoldKilder?: SkjoldKilde[] } = {}) {
  let app!: FastifyInstance;
  const lyrion = falskLyrion(o.når ?? ((u) => u.startsWith(LOKAL)), () => app);
  const db = o.db ?? new Db(':memory:');
  const built = await buildApp({
    config: { port: 4747, host: '127.0.0.1', dataDir: ':memory:', password: 'klang', ytmusicSearch: false, publicUrl: o.publicUrl ?? OFFENTLIG },
    db,
    outputsFetch: lyrion.f,
    lyrionFinn: false,
    // Serveren «svarer» bare på den lokale adressen (som når den står på hjemmenettet).
    lyd: { svarer: o.svarer ?? (async (u) => u === LOKAL), vaktMs: 5, testMs: 300, provMs: 300, docker: o.docker ?? null, lan: [] },
    cloud: { localUrls: [], schedule: () => () => undefined },
    ...(o.skjoldKilder ? { skjoldKilder: o.skjoldKilder } : {}),
  });
  app = built.app;
  åpne.push(app);
  await app.ready();
  const token = (await app.inject({ method: 'POST', url: '/api/auth/login', payload: { password: 'klang' } })).json().token as string;
  const headers = { authorization: `Bearer ${token}` };
  await app.inject({ method: 'PUT', url: '/api/outputs/settings', headers, payload: { lmsUrl: '192.168.1.20:9000', ...(o.streamBase !== undefined ? { streamBase: o.streamBase } : {}) } });
  return { app, db, headers, lyrion, token };
}

const sanger = [
  { id: 'navidrome:s-1', title: 'Min Hemmelighet', artist: 'Åse' },
  { id: 'navidrome:s-2', title: 'Mormor' },
  { id: 'navidrome:s-3', title: 'Romeo og Julie' },
  { id: 'navidrome:s-4', title: 'Fire' },
];
const spillePå = (s: Awaited<ReturnType<typeof server>>, id: string) =>
  s.app.inject({ method: 'POST', url: `/api/outputs/lms:${id}/play`, headers: s.headers, payload: { tracks: sanger, index: 0 } });
const lydadresse = (s: Awaited<ReturnType<typeof server>>, player: string) => s.lyrion.kall.find((c) => c[0] === player && c[1] === 'playlist' && c[2] === 'play')![3]!;
/** Siste sang (ikke testlyd) spilleren fikk. */
const sisteSang = (s: Awaited<ReturnType<typeof server>>, player: string) =>
  s.lyrion.kall.filter((c) => c[0] === player && c[1] === 'playlist' && c[2] === 'play' && c[3]!.includes('/api/stream/')).at(-1)?.[3] ?? '';
const vent = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('adressen Lyrion henter lyden fra', () => {
  it('årsaken: før fikk Lyrion den offentlige adressen, og innstillingene la den inn for godt', () => {
    // Slik valgte serveren før: streamBase || publicUrl || appens adresse.
    const før = (streamBase: string | null, publicUrl?: string) => (streamBase || publicUrl || 'http://appens-adresse').replace(/\/+$/, '');
    expect(før(null, OFFENTLIG)).toBe(OFFENTLIG);
    // GET /api/outputs/settings viste streamBase || publicUrl, og «Lagre og finn enheter» sendte feltet tilbake.
    const vist = null || OFFENTLIG;
    expect(før(vist, OFFENTLIG)).toBe(OFFENTLIG);
    // Nå: den lokale adressen som svarer.
    expect(lydKandidater({ publicUrl: OFFENTLIG, port: 4747, lyrionIp: '192.168.1.20' })).toEqual([{ url: LOKAL, kilde: 'lyrion-maskin' }]);
  });

  it.each([
    ['en Skjold-enhet', 'aa:bb:cc:00:00:01'],
    ['en vanlig Lyrion-spiller (Squeezebox)', '00:04:20:12:34:56'],
  ])('%s får serverens adresse på hjemmenettet, ikke den offentlige, og spiller', async (_navn, player) => {
    const s = await server();
    const r = await spillePå(s, player);
    expect(r.statusCode).toBe(200);
    const url = lydadresse(s, player);
    expect(url.startsWith(`${LOKAL}/api/stream/navidrome%3As-1?t=`)).toBe(true);
    expect(url).not.toContain('eksempel.no');
    // Lyrion hentet testlyden/sangen: lydtokenet godtas (kilden finnes ikke i testen, så bare ikke 401).
    const inn = (await s.app.inject({ url: '/api/outputs/settings', headers: s.headers })).json();
    expect(inn.streamBase).toBeNull();
    expect(inn.streamBaseAuto).toMatchObject({ url: LOKAL, kilde: 'lyrion-maskin', sjekket: true });
  });

  it('bruker den offentlige adressen bare når ingen lokal adresse svarer (f.eks. når en hytte leder)', async () => {
    const s = await server({ svarer: async () => false });
    await spillePå(s, '00:04:20:12:34:56');
    expect(lydadresse(s, '00:04:20:12:34:56').startsWith(`${OFFENTLIG}/api/stream/`)).toBe(true);
  });

  it('streamBase overstyrer, og en gammel offentlig streamBase ryddes bort ved oppstart', async () => {
    const egen = await server({ streamBase: 'http://musikk.lan:4747' });
    await spillePå(egen, '00:04:20:12:34:56');
    expect(lydadresse(egen, '00:04:20:12:34:56').startsWith('http://musikk.lan:4747/api/stream/')).toBe(true);
    expect((await egen.app.inject({ method: 'PUT', url: '/api/outputs/settings', headers: egen.headers, payload: { streamBase: 'http://x/sti' } })).statusCode).toBe(400);

    const db = new Db(':memory:');
    db.setSetting('streamBase', OFFENTLIG); // lagret av de gamle innstillingene
    const s = await server({ db });
    expect(db.getSetting('streamBase')).toBe('');
    await spillePå(s, 'aa:bb:cc:00:00:01');
    expect(lydadresse(s, 'aa:bb:cc:00:00:01').startsWith(LOKAL)).toBe(true);
  });

  it('kjenner igjen lokale adresser', () => {
    for (const h of ['192.168.1.20', '10.0.0.5', '172.20.1.1', 'musikk.lan', 'nas.local', 'nas', 'fd00::1']) expect(erLokal(h), h).toBe(true);
    for (const h of ['musikk.eksempel.no', '8.8.8.8', '100.101.1.2']) expect(erLokal(h), h).toBe(false);
  });

  it('velger den første kandidaten som svarer', async () => {
    const v = await velgLydBase({ port: 4747, lokale: ['http://a.lan:4747'], lyrionIp: '192.168.1.20', publicUrl: OFFENTLIG }, async (u) => u === LOKAL);
    expect(v).toMatchObject({ url: LOKAL, kilde: 'lyrion-maskin', sjekket: true });
    expect(v.prøvd?.[0]).toMatchObject({ url: 'http://a.lan:4747', ok: false });
  });
});

describe('lydtokenet i klyngen (hypotese 1)', () => {
  it('virker på alle stedene: hemmeligheten ligger i databasen, som kopieres', () => {
    const a = mkdtempSync(join(tmpdir(), 'lyd-a-'));
    const b = mkdtempSync(join(tmpdir(), 'lyd-b-'));
    try {
      const dbA = new Db(a);
      const t = signLydToken(dbA.secret(), 1, 3);
      // Som klyngen: en konsistent kopi av hele databasen (her: filene, også WAL).
      for (const f of readdirSync(a)) if (f.startsWith('klang.db')) cpSync(join(a, f), join(b, f));
      const dbB = new Db(b);
      expect(readToken(dbB.secret(), t)).toMatchObject({ uid: 1, tv: 3, sc: 'lyd' });
      // Et sted med egen database (ingen kopi) godtar det ikke, og loggen sier hvorfor.
      expect(tokenGrunn(new Db(':memory:').secret(), t)).toMatch(/feil signatur/);
    } finally {
      rmSync(a, { recursive: true, force: true });
      rmSync(b, { recursive: true, force: true });
    }
  });
});

describe('hoppvakten', () => {
  it('slår til når to sanger på rad hoppes over uten å spille, ikke når du hopper selv', () => {
    const v = new HoppVakt();
    expect(v.mat({ index: 0, positionSec: 0 }, 0)).toBe(false);
    expect(v.mat({ index: 1, positionSec: 0 }, 1000)).toBe(false);
    expect(v.mat({ index: 2, positionSec: 0 }, 2000)).toBe(true);
    const m = new HoppVakt();
    m.mat({ index: 0, positionSec: 30 }, 0);
    expect(m.mat({ index: 1, positionSec: 0 }, 1000)).toBe(false);
    m.manuell();
    m.mat({ index: 1, positionSec: 0 }, 1500);
    m.manuell();
    expect(m.mat({ index: 2, positionSec: 0 }, 2000)).toBe(false);
  });

  it('stopper en vanlig Lyrion-spiller som hopper gjennom køen, og appen får feilen med årsak og råd', async () => {
    // Lyrion når ikke adressen (som den offentlige bak Cloudflare): hver sang hoppes over.
    const s = await server({ når: () => false, svarer: async () => false });
    await spillePå(s, '00:04:20:12:34:56');
    for (let i = 0; i < 4; i++) {
      await s.app.inject({ method: 'POST', url: '/api/outputs/lms:00:04:20:12:34:56/add', headers: s.headers, payload: { track: sanger[i] } });
    }
    let st: Record<string, any> = {};
    for (let i = 0; i < 100 && !st.feil; i++) { await vent(10); st = (await s.app.inject({ url: '/api/outputs/lms:00:04:20:12:34:56/status', headers: s.headers })).json(); }
    expect(st.feil).toMatchObject({ melding: 'Enheten fikk ikke hentet sangen fra Skjold Musikk' });
    expect(st.feil.årsak).toContain(`kom ikke fram til Skjold Musikk på ${OFFENTLIG}`);
    expect(st.feil.råd).toMatch(/192\.168\.1\.20:4747/);
    // Feilen sier hvilke adresser som ble prøvd og hvorfor, og appen viser «Åpne innstillingen».
    expect(st.feil.innstilling).toBe(true);
    expect(st.feil.prøvd.join('\n')).toContain(`${LOKAL} (samme maskin som Lyrion): Lyrion kom ikke fram (serveren selv: serveren svarte ikke på adressen)`);
    expect(st.feil.prøvd.join('\n')).toContain(`${OFFENTLIG} (den offentlige adressen): Lyrion kom ikke fram`);
    expect(s.lyrion.kall.some((c) => c[0] === '00:04:20:12:34:56' && c[1] === 'stop')).toBe(true);
    expect(s.lyrion.spiller('00:04:20:12:34:56').mode).toBe('stop');
  });

  it('sier at serveren avviste adressen når lydtokenet ikke godtas (og logger hvorfor, uten tokenet)', async () => {
    const s = await server();
    const siden = Date.now();
    const fremmed = signLydToken('en-annen-hemmelighet', 1, 1);
    const r = await s.app.inject({ url: `/api/stream/navidrome%3As-1?t=${encodeURIComponent(fremmed)}`, headers: { 'user-agent': 'Lyrion Music Server/9.0.2' } });
    expect(r.statusCode).toBe(401);
    const f = (await s.app.inject({ url: `/api/outputs/lydfeil?siden=${siden}`, headers: s.headers })).json();
    expect(f.årsak).toMatch(/avviste lydadressen \(feil signatur/);
  });
});

describe('«Test avspilling på enheten»', () => {
  it('lykkes når Lyrion henter og spiller testlyden', async () => {
    const s = await server();
    const r = (await s.app.inject({ method: 'POST', url: '/api/outputs/lms:00:04:20:12:34:56/test', headers: s.headers })).json();
    expect(r).toMatchObject({ ok: true, hentet: true, spilte: true, base: LOKAL, kilde: 'lyrion-maskin' });
    // Spilleren går tilbake til det den holdt på med.
    expect(s.lyrion.kall.at(-1)?.slice(1)).toEqual(['playlist', 'clear']);
  });

  it('forklarer når Lyrion ikke kommer fram', async () => {
    const s = await server({ når: () => false, svarer: async () => false });
    const r = (await s.app.inject({ method: 'POST', url: '/api/outputs/lms:aa:bb:cc:00:00:01/test', headers: s.headers })).json();
    expect(r).toMatchObject({ ok: false, hentet: false, base: OFFENTLIG, melding: 'Enheten fikk ikke hentet sangen fra Skjold Musikk' });
    expect(r.årsak).toContain('kom ikke fram');
    expect(r.årsak).toContain('Ingen av adressene virket');
    expect(r.innstilling).toBe(true);
    expect(r.prøvd).toEqual([`${OFFENTLIG} (den offentlige adressen): Lyrion kom ikke fram`, `${LOKAL} (samme maskin som Lyrion): Lyrion kom ikke fram (serveren selv: serveren svarte ikke på adressen)`]);
  });

  it('testlyden er en gyldig WAV', () => {
    const w = testLyd(1);
    expect(w.subarray(0, 4).toString()).toBe('RIFF');
    expect(w.subarray(8, 12).toString()).toBe('WAVE');
    expect(w.length).toBe(44 + 22050 * 2);
  });
});

describe('feilmeldingen', () => {
  it('skiller mellom avvist, feil fra kilden, hentet men ikke spilt, og ingen kontakt', () => {
    const t = 1000;
    expect(lydFeilmelding([{ at: t, sti: '/api/stream/x', status: 401, grunn: 'utløpt' }], 0).årsak).toMatch(/avviste/);
    expect(lydFeilmelding([{ at: t, sti: '/api/stream/x', status: 502 }], 0).årsak).toMatch(/kilden/);
    expect(lydFeilmelding([{ at: t, sti: '/api/stream/x', status: 200 }], 0).årsak).toMatch(/klarte ikke å spille/);
    expect(lydFeilmelding([], 0, LOKAL).årsak).toBe(`Lyrion kom ikke fram til Skjold Musikk på ${LOKAL}.`);
  });
});

// Oppfølging av #600: hos eieren (Docker på Unraid) svarte ingen lokal adresse, og feltet «Adressen Lyrion henter
// musikk fra» inneholdt fortsatt den offentlige adressen.
describe('Docker, gamle innstillinger og testlyden som bevis', () => {
  it('årsaken: oppryddingen krevde nøyaktig publicUrl(), og satte flagget selv når den ikke slo til', async () => {
    // Eget domene (eller Skjold-adressen ukjent ved oppstart): før ble det stående.
    const db = new Db(':memory:');
    db.setSetting('streamBase', 'https://Musikk.eksempel.no/');
    db.setSetting('streamBaseRyddet', '1'); // den første oppryddingen hadde «kjørt»
    const s = await server({ db, publicUrl: 'https://skjold.eksempel.no' });
    expect(db.getSetting('streamBase')).toBe('');
    expect(db.getSetting('streamBaseFjernet')).toBe('https://Musikk.eksempel.no/');
    await spillePå(s, '00:04:20:12:34:56');
    expect(lydadresse(s, '00:04:20:12:34:56').startsWith(LOKAL)).toBe(true);
    const inn = (await s.app.inject({ url: '/api/outputs/settings', headers: s.headers })).json();
    expect(inn).toMatchObject({ streamBase: null, streamBaseFjernet: 'https://Musikk.eksempel.no/' });
  });

  it('en offentlig adresse i feltet brukes ikke blindt: de lokale prøves først', async () => {
    expect(lydKandidater({ streamBase: OFFENTLIG, port: 4747, lyrionIp: '192.168.1.20' })).toEqual([
      { url: LOKAL, kilde: 'lyrion-maskin' },
      { url: OFFENTLIG, kilde: 'innstilling-offentlig' },
    ]);
    // Det andre feltet (Skjold-enhetene) er en kandidat, men overstyrer ikke.
    expect(lydKandidater({ annen: 'http://192.168.1.21:4747', port: 4747, lyrionIp: '192.168.1.20' })).toEqual([
      { url: 'http://192.168.1.21:4747', kilde: 'annen-innstilling' },
      { url: LOKAL, kilde: 'lyrion-maskin' },
    ]);
    // En lokal adresse er admins valg, og brukes alene.
    expect(lydKandidater({ streamBase: 'http://192.168.1.21:4747/', port: 4747, lyrionIp: '192.168.1.20' })).toEqual([{ url: 'http://192.168.1.21:4747', kilde: 'innstilling' }]);
    const db = new Db(':memory:');
    db.setSetting('streamBaseRyddet2', '1');
    db.setSetting('streamBase', OFFENTLIG);
    const s = await server({ db });
    await spillePå(s, '00:04:20:12:34:56');
    expect(lydadresse(s, '00:04:20:12:34:56').startsWith(LOKAL)).toBe(true);
  });

  it('lagrer ikke den offentlige adressen når appen sender den tilbake, og sier fra om andre offentlige', async () => {
    const s = await server();
    const r = (await s.app.inject({ method: 'PUT', url: '/api/outputs/settings', headers: s.headers, payload: { streamBase: `${OFFENTLIG}/` } })).json();
    expect(r.merknad).toMatch(/offentlige adressen lagres ikke/);
    expect(s.db.getSetting('streamBase')).toBe('');
    const r2 = (await s.app.inject({ method: 'PUT', url: '/api/outputs/settings', headers: s.headers, payload: { streamBase: 'https://annen.eksempel.no' } })).json();
    expect(r2.merknad).toMatch(/ikke på hjemmenettet/);
  });

  it('Docker: containernavnet når Lyrion står i samme nett, containerens IP og localhost når Lyrion står på verten', () => {
    const docker = { dockerNavn: ['skjold-musikk'], containerIp: ['172.18.0.5'] };
    expect(lyrionPlass({ lyrionVert: 'lyrion', lyrionIp: '172.18.0.3' })).toBe('docker-nett');
    expect(lydKandidater({ port: 4747, lyrionVert: 'lyrion', lyrionIp: '172.18.0.3', ...docker })).toEqual([{ url: 'http://skjold-musikk:4747', kilde: 'docker-nett' }]);
    // Lyrion med network_mode: host (stacken og Unraid-malen): funnet på host.docker.internal, rapporterer vertens IP.
    expect(lyrionPlass({ lyrionVert: 'host.docker.internal', lyrionIp: '192.168.1.20' })).toBe('vert');
    expect(lydKandidater({ port: 4747, vertsport: 14747, lyrionVert: 'host.docker.internal', lyrionIp: '192.168.1.20', ...docker })).toEqual([
      { url: 'http://192.168.1.20:14747', kilde: 'lyrion-maskin' },
      { url: 'http://172.18.0.5:4747', kilde: 'container-ip' },
      { url: 'http://127.0.0.1:14747', kilde: 'vert' },
    ]);
    // Gatewayen er verten, ikke en annen container.
    expect(lyrionPlass({ lyrionVert: '172.17.0.1', lyrionIp: '172.17.0.1' })).toBe('vert');
    // Lyrion på en annen maskin: ingen Docker-adresser.
    expect(lydKandidater({ port: 4747, lyrionVert: '192.168.1.40', lyrionIp: '192.168.1.40', ...docker })).toEqual([{ url: 'http://192.168.1.40:4747', kilde: 'lyrion-maskin' }]);
    // Alle kandidatene for testen, med den offentlige sist.
    expect(alleKandidater({ port: 4747, lyrionIp: '192.168.1.20', publicUrl: OFFENTLIG }).map((k) => k.kilde)).toEqual(['lyrion-maskin', 'offentlig']);
  });

  it('første gang en avspilling feiler: Lyrion prøver adressene, køen spilles igjen fra den som virker, og den huskes', async () => {
    // Selvsjekken feiler overalt (hårnålsruting i containeren), men Lyrion når den lokale adressen.
    const s = await server({ svarer: async () => false });
    await spillePå(s, '00:04:20:12:34:56');
    expect(lydadresse(s, '00:04:20:12:34:56').startsWith(OFFENTLIG)).toBe(true);
    const sang = () => sisteSang(s, '00:04:20:12:34:56');
    for (let i = 0; i < 200 && !sang().startsWith(LOKAL); i++) await vent(10);
    expect(sang().startsWith(`${LOKAL}/api/stream/navidrome%3As-1?t=`)).toBe(true);
    expect(s.db.getSetting('lydBaseBekreftet')).toBe(LOKAL);
    const st = (await s.app.inject({ url: '/api/outputs/lms:00:04:20:12:34:56/status', headers: s.headers })).json();
    expect(st.feil).toBeUndefined();
    const inn = (await s.app.inject({ url: '/api/outputs/settings', headers: s.headers })).json();
    expect(inn.streamBaseAuto).toMatchObject({ url: LOKAL, kilde: 'bekreftet', sjekket: true });
  });

  it('testen prøver de andre adressene når Lyrion ikke kommer fram, og lagrer den første som virker', async () => {
    const s = await server({ svarer: async () => false });
    const r = (await s.app.inject({ method: 'POST', url: '/api/outputs/lms:00:04:20:12:34:56/test', headers: s.headers })).json();
    expect(r).toMatchObject({ ok: true, byttet: true, base: LOKAL, kilde: 'bekreftet' });
    expect(r.melding).toContain(`Lyrion kom ikke fram til ${OFFENTLIG}`);
    expect(r.prøvd[0]).toBe(`${OFFENTLIG} (den offentlige adressen): Lyrion kom ikke fram`);
    expect(s.db.getSetting('lydBaseBekreftet')).toBe(LOKAL);
    await spillePå(s, '00:04:20:12:34:56');
    expect(sisteSang(s, '00:04:20:12:34:56').startsWith(LOKAL)).toBe(true);
  });

  it('en lokal adresse i feltet som ikke virker: testen sier hvilken som virker, og ber deg tømme feltet', async () => {
    const s = await server({ streamBase: 'http://192.168.1.99:4747' });
    const r = (await s.app.inject({ method: 'POST', url: '/api/outputs/lms:00:04:20:12:34:56/test', headers: s.headers })).json();
    expect(r).toMatchObject({ ok: false, funnet: LOKAL, innstilling: true });
    expect(r.råd).toContain('Tøm feltet');
    expect(s.db.getSetting('streamBase')).toBe('http://192.168.1.99:4747');
  });

  it('to felt: Lyrion og Skjold-enhetene har hver sin adresse, og den ene overstyrer ikke den andre', async () => {
    // En Skjold-enhet fra en annen kilde (som Skjold Cloud vil gjøre): samme form som de andre kildene.
    const skjoldKilder: SkjoldKilde[] = [async () => [{ base: 'http://192.168.1.30:8765', name: 'Stue', lyrionPlayer: 'aa:bb:cc:00:00:01', kilde: 'cloud' }]];
    const s = await server({ skjoldKilder });
    await s.app.inject({ method: 'PUT', url: '/api/outputs/settings', headers: s.headers, payload: { streamBaseEnhet: 'http://192.168.1.21:4747' } });
    const inn = (await s.app.inject({ url: '/api/outputs/settings', headers: s.headers })).json();
    expect(inn).toMatchObject({ streamBase: null, streamBaseEnhet: 'http://192.168.1.21:4747' });
    expect(inn.streamBaseAuto).toMatchObject({ url: LOKAL, kilde: 'lyrion-maskin' });
    expect(inn.streamBaseEnhetAuto).toMatchObject({ url: 'http://192.168.1.21:4747', kilde: 'innstilling' });
    await spillePå(s, 'aa:bb:cc:00:00:01');
    await spillePå(s, '00:04:20:12:34:56');
    expect(lydadresse(s, 'aa:bb:cc:00:00:01').startsWith('http://192.168.1.21:4747/api/stream/')).toBe(true);
    expect(lydadresse(s, '00:04:20:12:34:56').startsWith(`${LOKAL}/api/stream/`)).toBe(true);
    const lb = (await s.app.inject({ url: '/api/outputs/lydbase?for=enhet', headers: s.headers })).json();
    expect(lb).toMatchObject({ url: 'http://192.168.1.21:4747', kilde: 'innstilling' });
    const outs = (await s.app.inject({ url: '/api/outputs', headers: s.headers })).json();
    expect(outs.outputs.find((o: { id: string }) => o.id === 'lms:aa:bb:cc:00:00:01')).toMatchObject({ kind: 'skjold', name: 'Stue' });
  });

  it('samleSkjold slår sammen enhetene fra flere kilder', () => {
    const ut = samleSkjold([
      [{ base: 'http://192.168.1.30:8765', name: 'Stue', kilde: 'innstilling' }],
      [{ base: 'http://192.168.1.30:8765/', name: 'Stue (sky)', lyrionPlayer: 'aa:bb', kilde: 'cloud' }, { base: 'http://192.168.1.31:8765', name: 'Kjøkken', kilde: 'cloud' }],
    ]);
    expect(ut).toEqual([
      { base: 'http://192.168.1.30:8765', name: 'Stue', kilde: 'innstilling', lyrionPlayer: 'aa:bb' },
      { base: 'http://192.168.1.31:8765', name: 'Kjøkken', kilde: 'cloud' },
    ]);
  });

  it('selvsjekken sier hvorfor en adresse ikke svarer', async () => {
    const nekt = (async () => { throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED' } }); }) as unknown as typeof fetch;
    expect(await sjekkSelv(LOKAL, nekt)).toEqual({ ok: false, grunn: 'ingen svarer på porten' });
    const annen = (async () => json({ instans: 'noe-annet' })) as unknown as typeof fetch;
    expect(await sjekkSelv(LOKAL, annen)).toEqual({ ok: false, grunn: 'en annen server svarte' });
    expect(prøvdTekst([{ url: LOKAL, kilde: 'lan', ok: false, grunn: 'ingen svarer på porten' }])).toEqual([`${LOKAL} (serverens adresse på hjemmenettet): ingen svarer på porten`]);
  });
});
