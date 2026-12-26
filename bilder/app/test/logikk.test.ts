// Tester for ren logikk i appen (uten React Native): album-lista, nylige søk og datoene i tidslinjen.
// Kjøres med Node sin egen testløper: npm test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { albumSubtitle, filterAlbums } from '../src/albumList.ts';
import { dateRangeLabel, describeSearch, pushRecent } from '../src/recentList.ts';
import { dayLabel, monthHeading } from '../src/format.ts';
import type { Album } from '../src/types.ts';

const album = (p: Partial<Album>): Album => ({ id: p.name ?? 'a', name: 'A', count: 1, ...p });
const albums: Album[] = [
  album({ id: '1', name: 'Frankrike – 2022', count: 233, role: 'owner', updatedAt: '2026-11-01T10:00:00Z', endDate: '2022-08-01' }),
  album({ id: '2', name: 'Rjukan – 2022', count: 106, role: 'owner', updatedAt: '2026-11-20T10:00:00Z', endDate: '2022-03-01', shared: true }),
  album({ id: '3', name: 'Turer med Ola', count: 20, role: 'viewer', ownerName: 'Ola', updatedAt: '2026-10-01T10:00:00Z', endDate: '2025-06-01' }),
  album({ id: '4', name: 'Bakgrunner', count: 5, updatedAt: '2026-09-01T10:00:00Z', endDate: '2026-01-01' }),
];
const ids = (l: Album[]) => l.map((a) => a.id);

test('album: filter, søk og sortering', () => {
  assert.deepEqual(ids(filterAlbums(albums, {})), ['2', '1', '3', '4']);
  assert.deepEqual(ids(filterAlbums(albums, { filter: 'shared' })), ['3']);
  assert.deepEqual(ids(filterAlbums(albums, { filter: 'mine' })), ['2', '1', '4']);
  assert.deepEqual(ids(filterAlbums(albums, { q: 'RJUKAN' })), ['2']);
  assert.deepEqual(ids(filterAlbums(albums, { sort: 'name' })), ['4', '1', '2', '3']);
  assert.deepEqual(ids(filterAlbums(albums, { sort: 'count' })), ['1', '2', '3', '4']);
  assert.deepEqual(ids(filterAlbums(albums, { sort: 'newest' })), ['4', '3', '1', '2']);
});

test('album: undertekst', () => {
  assert.equal(albumSubtitle(albums[0]), '233 elementer · Eier');
  assert.equal(albumSubtitle(albums[1]), '106 elementer · Eier · Delt');
  assert.equal(albumSubtitle(albums[2]), '20 elementer · Delt av Ola');
  assert.equal(albumSubtitle(album({ count: 1, role: 'owner' })), '1 element · Eier');
  assert.equal(albumSubtitle(album({ count: 12345, role: 'owner' })), '12 345 elementer · Eier');
});

test('nylige søk: type, navn og rekkefølge', () => {
  assert.equal(describeSearch({}), null);
  assert.deepEqual(describeSearch({ q: 'Skjermbilder' })?.kind, 'screenshot');
  const p = describeSearch({ person: 'p1,p2' }, (id) => ({ p1: 'Nora', p2: 'Jonas' })[id] ?? '?');
  assert.deepEqual([p?.kind, p?.label], ['person', 'Nora og Jonas']);
  assert.equal(describeSearch({ place: 'Oslo' })?.kind, 'place');
  assert.equal(describeSearch({ kamera: 'X100V' })?.kind, 'camera');
  assert.equal(describeSearch({ from: '2022-11-01', to: '2022-11-30' })?.label, 'november 2022');
  let list = pushRecent([], describeSearch({ q: 'hund' })!);
  list = pushRecent(list, describeSearch({ place: 'Oslo' })!);
  list = pushRecent(list, describeSearch({ q: 'hund' })!);
  assert.deepEqual(list.map((r) => r.label), ['hund', 'Oslo']);
  for (let i = 0; i < 20; i++) list = pushRecent(list, describeSearch({ q: `s${i}` })!);
  assert.equal(list.length, 8);
});

test('datoer: år, måned og vilkårlige perioder', () => {
  assert.equal(dateRangeLabel('2024-01-01', '2024-12-31'), '2024');
  assert.equal(dateRangeLabel('2024-02-01', '2024-02-29'), 'februar 2024');
  assert.equal(dateRangeLabel('2024-02-03', undefined), '3.2.2024 – …');
});

test('tidslinjen: måned og dag', () => {
  assert.equal(monthHeading('2026-11', new Date(2026, 10, 30)), 'November');
  assert.equal(monthHeading('2025-11', new Date(2026, 10, 30)), 'November 2025');
  assert.equal(dayLabel('2026-11-30'), 'man. 30. nov. 2026');
  assert.equal(dayLabel('2026-11-29'), 'søn. 29. nov. 2026');
});
