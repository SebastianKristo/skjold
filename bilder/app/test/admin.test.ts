// Administrasjon og Innstillinger: ren logikk (npm test).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SEKSJONER, adminBrukerFra, brukerKilde, byteTekst, diskTekst, filtrerBrukere, jobbInfo, jobbLinje, jobbTilstand,
  lagringTekst, mlTilstand, oppetid, oversiktFra, parseGrense, prosent, sorterJobber, varsler,
} from '../src/adminLogikk.ts';

test('byte som tekst, med tusen som i serveren', () => {
  assert.equal(byteTekst(0), '0 byte');
  assert.equal(byteTekst(1500), '1,5 kB');
  assert.equal(byteTekst(482e9), '482 GB');
  assert.equal(byteTekst(18.2e12), '18 TB');
  assert.equal(byteTekst(7.3e12), '7,3 TB');
  assert.equal(byteTekst(2e9), '2 GB');
  assert.equal(byteTekst(null), '–');
});

test('lagringsgrense fra tekst', () => {
  assert.equal(parseGrense('50 GB'), 50e9);
  assert.equal(parseGrense('1,5 tb'), 1.5e12);
  assert.equal(parseGrense('200'), 200e9);
  assert.equal(parseGrense(''), null);
  assert.equal(parseGrense('ingen'), null);
  assert.equal(parseGrense('mye'), undefined);
});

test('lagring, disk, oppetid og prosent', () => {
  assert.deepEqual(lagringTekst(5e9, 10e9), { tekst: '5 GB av 10 GB', andel: 0.5, full: false });
  assert.equal(lagringTekst(9.8e9, 10e9).full, true);
  assert.deepEqual(lagringTekst(0, null), { tekst: 'Ingenting ennå', andel: null, full: false });
  assert.deepEqual(diskTekst(10e12, 1e12), { tekst: '1 TB ledig av 10 TB', andel: 0.9, lite: true });
  assert.equal(diskTekst(0, 0), null);
  assert.equal(oppetid(90), '2 min');
  assert.equal(oppetid(5 * 3600), '5 t');
  assert.equal(oppetid(3 * 86400), '3 d');
  assert.equal(prosent(996, 1000), 99);
  assert.equal(prosent(0, 0), 100);
});

test('oversikten fra serveren, og varslene øverst', () => {
  const o = oversiktFra({
    version: '0.1.0', uptime_s: 100, disk: { total_bytes: 100, free_bytes: 5 },
    assets: { images: 10, videos: 2, trashed: 1, offline: 3, library: 0, bytes: 50 }, users: { total: 2, admins: 1, disabled: 0 },
    jobs: { pending: 4, running: 1, failed: 2 }, progress: { clip: { done: 5, total: 10 } },
    ml: { configured: true, ok: false }, cloud: { paired: true, account: 'kari@eksempel.no', remote_url: 'https://bilder.eksempel.no', tunnel: 'running' },
  });
  assert.equal(o.assets?.images, 10);
  assert.deepEqual(o.progress.clip, { done: 5, total: 10 });
  assert.equal(o.cloud?.remoteUrl, 'https://bilder.eksempel.no');
  assert.deepEqual(varsler(o).map((v) => v.seksjon), ['jobber', 'tilkoblinger', 'vedlikehold', 'vedlikehold']);
  assert.equal(varsler(o)[0].tekst, '2 jobber har feilet');
  assert.deepEqual(varsler(oversiktFra({ ml: { configured: false } })), []);
  assert.deepEqual(mlTilstand({ configured: false, ok: false }), { tekst: 'Ikke satt opp', tone: 'av' });
  assert.equal(mlTilstand({ configured: true, ok: true }).tone, 'ok');
  assert.equal(jobbLinje({ pending: 1200, running: 4, failed: 0 }), '4 i gang · 1 200 i kø');
  assert.equal(jobbLinje({ pending: 0, running: 0, failed: 0 }), 'Alt er ferdig');
});

test('jobbene: navn, tilstand og rekkefølge', () => {
  assert.equal(jobbInfo('thumbs').navn, 'Miniatyrer');
  assert.equal(jobbInfo('clip').ml, true);
  assert.equal(jobbInfo('ukjent').navn, 'ukjent');
  assert.equal(jobbTilstand({ pending: 2, running: 1, failed: 1 }), 'kjører');
  assert.equal(jobbTilstand({ waiting: 2 }), 'kø');
  assert.equal(jobbTilstand({ failed: 1 }), 'feil');
  assert.equal(jobbTilstand({}), 'ferdig');
  const sortert = sorterJobber([
    { type: 'clip', counts: {} }, { type: 'thumbnail', counts: {} }, { type: 'faces', counts: { running: 1 } }, { type: 'metadata', counts: { failed: 2 } },
  ]);
  assert.deepEqual(sortert.map((j) => j.type), ['metadata', 'faces', 'thumbnail', 'clip']);
});

test('brukere: rad fra serveren, kilde og søk', () => {
  const u = adminBrukerFra({ id: 'u1', email: 'kari@eksempel.no', name: 'Kari', role: 'admin', skjold: true, has_password: false, is_disabled: false, quota_bytes: 5e9, used_bytes: 1e9, asset_count: 12, immich: { immich_id: 'i1', name: 'Kari', email: 'kari@eksempel.no' } });
  assert.equal(u.quota, 5e9);
  assert.equal(u.hasPassword, false);
  assert.equal(brukerKilde(u), 'Skjold + Immich');
  assert.equal(brukerKilde({ skjold: false, immich: null }), 'Lokal');
  const list = [
    { name: 'Ola', email: 'ola@eksempel.no', disabled: true },
    { name: 'Kari', email: 'kari@eksempel.no', disabled: false },
    { name: 'Per', email: 'per@eksempel.no', disabled: false },
  ];
  assert.deepEqual(filtrerBrukere(list, '').map((x) => x.name), ['Kari', 'Per', 'Ola']);
  assert.deepEqual(filtrerBrukere(list, 'KARI').map((x) => x.name), ['Kari']);
  assert.equal(SEKSJONER[0].id, 'oversikt');
  assert.equal(SEKSJONER.find((s) => s.id === 'import')?.rute, '/admin/immich');
});

test('sikkerhetsbufferen: svaret, «fjernes om» og gruppering per eier', async () => {
  const { sletteBufferFra, fjernesTekst, perEier } = await import('../src/adminLogikk.ts');
  const b = sletteBufferFra({
    dager: 7,
    entries: [
      { id: 'a', owner_id: 'u1', owner_name: 'Kari', original_name: 'ferie.jpg', type: 'image', file_size: 1200, taken_at: null, purged_at: 1000, slettes_at: 2000 },
      { id: 'b', owner_id: 'u2', owner_name: 'Ola', original_name: 'film.mov', type: 'video', file_size: 5, purged_at: 1, slettes_at: 2 },
      { id: 'c', owner_id: 'u2', owner_name: 'Ola', original_name: 'x.jpg', type: 'image' },
    ],
    massevakt: [{ at: 5, antall: 500, hva: 'slettet for godt', owner_id: 'u2', owner_name: 'Ola' }],
  });
  assert.equal(b.dager, 7);
  assert.deepEqual(b.entries[0], { id: 'a', ownerId: 'u1', ownerName: 'Kari', name: 'ferie.jpg', type: 'image', size: 1200, takenAt: null, purgedAt: 1000, slettesAt: 2000 });
  assert.equal(b.entries[1]!.type, 'video');
  assert.deepEqual(b.massevakt, [{ at: 5, antall: 500, hva: 'slettet for godt', ownerName: 'Ola' }]);
  assert.deepEqual(perEier(b.entries).map((g) => [g.ownerName, g.entries.length]), [['Ola', 2], ['Kari', 1]]);
  assert.deepEqual(sletteBufferFra(null), { dager: 0, entries: [], massevakt: [] });
  const nå = 10 * 86400_000;
  assert.equal(fjernesTekst(nå + 3.5 * 86400_000, nå), 'Fjernes om 3 dager');
  assert.equal(fjernesTekst(nå + 1.2 * 86400_000, nå), 'Fjernes i morgen');
  assert.equal(fjernesTekst(nå + 3600_000, nå), 'Fjernes i dag');
});
