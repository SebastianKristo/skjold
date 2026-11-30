import { describe, expect, it } from 'vitest';
import { chunkPlan, progressOf, useChunks, CHUNK_THRESHOLD } from '../src/core/chunks';
import { canPreview, kindOf } from '../src/core/filetype';
import { formatBytes, formatDate, usageFraction } from '../src/core/format';
import * as N from '../src/core/normalize';
import { baseName, breadcrumbs, cleanPath, extension, isInside, joinPath, nameError, parentPath, rebase } from '../src/core/paths';
import { ringArcs, ringMetrics } from '../src/core/ring';
import { sortEntries } from '../src/core/sort';
import type { Entry } from '../src/core/types';

const e = (name: string, o: Partial<Entry> = {}): Entry => ({ id: name, name, path: '/' + name, type: 'file', size: 0, mime: '', mtime: 0, etag: '', starred: false, shared: false, has_thumb: false, ...o });

describe('stier', () => {
  it('rydder og slår sammen', () => {
    expect(cleanPath('')).toBe('/');
    expect(cleanPath('Dokumenter//rapport.pdf/')).toBe('/Dokumenter/rapport.pdf');
    expect(cleanPath('/a/./b/../c')).toBe('/a/c');
    expect(joinPath('/', 'a')).toBe('/a');
    expect(joinPath('/a/', '/b')).toBe('/a/b');
    expect(parentPath('/a/b')).toBe('/a');
    expect(parentPath('/a')).toBe('/');
    expect(parentPath('/')).toBe('/');
    expect(baseName('/a/b.txt')).toBe('b.txt');
    expect(extension('Rapport.PDF')).toBe('pdf');
    expect(extension('.skjult')).toBe('');
  });
  it('vet hva som ligger inni', () => {
    expect(isInside('/a/b', '/a')).toBe(true);
    expect(isInside('/a', '/a')).toBe(true);
    expect(isInside('/ab', '/a')).toBe(false);
    expect(isInside('/x', '/')).toBe(true);
    expect(rebase('/a/b/c.txt', '/a/b', '/z')).toBe('/z/c.txt');
    expect(rebase('/a/bc', '/a/b', '/z')).toBe('/a/bc');
  });
  it('lager brødsmuler', () => {
    expect(breadcrumbs('/Dokumenter/Kvitteringer')).toEqual([
      { name: 'Min Drive', path: '/' }, { name: 'Dokumenter', path: '/Dokumenter' }, { name: 'Kvitteringer', path: '/Dokumenter/Kvitteringer' },
    ]);
  });
  it('sjekker navn', () => {
    expect(nameError('')).toMatch(/tomt/);
    expect(nameError('a/b')).toMatch(/\//);
    expect(nameError('..')).toBeTruthy();
    expect(nameError('Rapport.pdf')).toBeNull();
  });
});

describe('format', () => {
  it('byte på norsk', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(1536)).toBe('1,5 kB');
    expect(formatBytes(15e9)).toBe('15 GB');
    expect(formatBytes(999)).toBe('999 B');
  });
  it('datoer', () => {
    const now = new Date(2026, 10, 30, 12, 0);
    expect(formatDate(new Date(2026, 10, 30, 9, 5), now)).toBe('i dag 09:05');
    expect(formatDate(new Date(2026, 10, 29, 22, 0), now)).toBe('i går 22:00');
    expect(formatDate(new Date(2026, 2, 3), now)).toBe('3. mars');
    expect(formatDate(new Date(2024, 2, 3), now)).toBe('3. mars 2024');
    expect(formatDate(null)).toBe('');
  });
  it('lagringsmåler', () => {
    expect(usageFraction(5, 10)).toBe(0.5);
    expect(usageFraction(20, 10)).toBe(1);
    expect(usageFraction(5, null)).toBeNull();
  });
});

describe('filtyper', () => {
  it('kjenner igjen typer', () => {
    expect(kindOf({ type: 'folder', name: 'x', mime: '' })).toBe('folder');
    expect(kindOf({ type: 'file', name: 'a.pdf', mime: '' })).toBe('pdf');
    expect(kindOf({ type: 'file', name: 'a', mime: 'image/heic' })).toBe('image');
    expect(kindOf({ type: 'file', name: 'a.mov', mime: '' })).toBe('video');
    expect(kindOf({ type: 'file', name: 'a.flac', mime: '' })).toBe('audio');
    expect(kindOf({ type: 'file', name: 'a.md', mime: '' })).toBe('text');
    expect(kindOf({ type: 'file', name: 'a.ts', mime: 'text/plain' })).toBe('code');
    expect(kindOf({ type: 'file', name: 'a.xlsx', mime: '' })).toBe('sheet');
    expect(kindOf({ type: 'file', name: 'a.bin', mime: 'application/octet-stream' })).toBe('other');
    expect(canPreview('pdf')).toBe(true);
    expect(canPreview('archive')).toBe(false);
  });
});

describe('sortering', () => {
  const list = [e('b.txt', { size: 5, mtime: 3 }), e('Mappe', { type: 'folder' }), e('a10.txt', { size: 1, mtime: 9 }), e('a2.txt', { size: 9, mtime: 1 })];
  it('mapper først, naturlig navnesortering', () => {
    expect(sortEntries(list, 'name', 'asc').map((x) => x.name)).toEqual(['Mappe', 'a2.txt', 'a10.txt', 'b.txt']);
  });
  it('etter størrelse og dato', () => {
    expect(sortEntries(list, 'size', 'desc').map((x) => x.name)).toEqual(['Mappe', 'a2.txt', 'b.txt', 'a10.txt']);
    expect(sortEntries(list, 'mtime', 'asc').map((x) => x.name)).toEqual(['Mappe', 'a2.txt', 'b.txt', 'a10.txt']);
  });
});

describe('Skjold-ringen', () => {
  it('mål etter regelen', () => {
    expect(ringMetrics(36)).toEqual({ thick: 2, air: 1.5, pad: 3.5, inner: 29 });
    expect(ringMetrics(72)).toEqual({ thick: 4, air: 3, pad: 7, inner: 58 });
    expect(ringMetrics(120).thick).toBe(7);
  });
  it('fem buer, første sentrert øverst, 72° per bue', () => {
    const a = ringArcs(72);
    expect(a.map((x) => x.color)).toEqual(['#f0c46a', '#e0705a', '#b04a9a', '#7a8cff', '#5fb3a1']);
    expect(a[0].rotate + 65 / 2).toBe(-90);
    expect(a[1].rotate - a[0].rotate).toBe(72);
    const [arc, rest] = a[0].dash.split(' ').map(Number);
    expect((arc / (arc + rest)) * 360).toBeCloseTo(65);
  });
});

describe('biter', () => {
  it('bare store filer deles opp', () => {
    expect(useChunks(CHUNK_THRESHOLD)).toBe(false);
    expect(useChunks(CHUNK_THRESHOLD + 1)).toBe(true);
  });
  it('planen dekker hele filen og fortsetter fra offset', () => {
    expect(chunkPlan(10, 4)).toEqual([{ offset: 0, length: 4 }, { offset: 4, length: 4 }, { offset: 8, length: 2 }]);
    expect(chunkPlan(10, 4, 8)).toEqual([{ offset: 8, length: 2 }]);
    expect(chunkPlan(10, 4, 10)).toEqual([]);
    expect(progressOf(10, 4, 1)).toBeCloseTo(0.5);
  });
});

describe('normalisering', () => {
  it('tåler ISO-datoer, sekunder og manglende felt', () => {
    const x = N.entry({ id: 1, path: 'Dokumenter/a.pdf', type: 'file', mtime: '2026-01-02T03:04:05Z', starred: 1 });
    expect(x.name).toBe('a.pdf');
    expect(x.path).toBe('/Dokumenter/a.pdf');
    expect(x.mtime).toBe(Date.parse('2026-01-02T03:04:05Z'));
    expect(x.starred).toBe(true);
    expect(N.ms(1700000000)).toBe(1700000000000);
    expect(N.entries({ entries: [{ id: 'a' }] })).toHaveLength(1);
    expect(N.entries([{ id: 'a' }, { id: 'b' }])).toHaveLength(2);
    expect(N.me({ ring: true, quota_bytes: null }).ring).toBe(true);
  });
});

import { base64url } from '../src/core/pkce';
describe('PKCE', () => {
  it('base64url er lik Node sin', () => {
    for (const n of [0, 1, 2, 3, 31, 32, 33]) {
      const b = new Uint8Array(Array.from({ length: n }, (_, i) => (i * 37 + 11) & 255));
      expect(base64url(b)).toBe(Buffer.from(b).toString('base64url'));
    }
  });
});

describe('v1.2: mappefarge og aktivitet', () => {
  it('leser fargen på mapper og godtar bare #rrggbb', () => {
    expect(N.entry({ id: 'a', name: 'A', path: '/A', type: 'folder', color: '#E0705A' }).color).toBe('#E0705A');
    expect(N.entry({ id: 'a', name: 'A', path: '/A', type: 'folder', color: 'rød' }).color).toBeNull();
    expect(N.entry({ id: 'a', name: 'A', path: '/A', type: 'folder' }).color).toBeNull();
  });
  it('leser aktivitet og hopper over ukjente typer', () => {
    const list = N.activity({ items: [
      { id: 'c1', type: 'created', at: 1_700_000_000_000, actor: { id: 'u', name: 'Kari' }, entry: { id: 'f', name: 'a.jpg', path: '/Ferie/a.jpg', type: 'file' }, name: 'a.jpg', path: '/Ferie/a.jpg', count: 3, entries: [] },
      { id: 'x', type: 'noe-nytt', at: 1 },
    ] });
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ type: 'created', count: 3, actor: { name: 'Kari' }, entry: { name: 'a.jpg' } });
  });
});

describe('snarveier til Skriv og Notat', () => {
  it('kjenner igjen endelsen og MIME-typen og viser navnet uten endelse', async () => {
    const { snarveiApp, visNavn } = await import('../src/core/snarvei');
    expect(snarveiApp(e('Rapport.skjold-skriv'))).toBe('skriv');
    expect(snarveiApp(e('x', { mime: 'application/vnd.skjold.notat+json' }))).toBe('notat');
    expect(snarveiApp(e('Mappe.skjold-notat', { type: 'folder' }))).toBeNull();
    expect(snarveiApp(e('rapport.pdf'))).toBeNull();
    expect(visNavn(e('Møtenotat.skjold-notat'))).toBe('Møtenotat');
    expect(visNavn(e('rapport.pdf'))).toBe('rapport.pdf');
  });
  it('åpner bare http(s)-adresser', async () => {
    const { lesSnarveiSvar } = await import('../src/core/snarvei');
    expect(lesSnarveiSvar({ app: 'skriv', url: 'https://skriv.eksempel.no/?doc=1', tittel: 'R', kjent: true })).toMatchObject({ app: 'skriv', kjent: true, produkt: 'Skjold Skriv' });
    expect(lesSnarveiSvar({ app: 'skriv', url: 'javascript:alert(1)' })).toBeNull();
    expect(lesSnarveiSvar({ app: 'notat', url: 'https://a:b@notat.eksempel.no/' })).toBeNull();
    expect(lesSnarveiSvar({ app: 'regneark', url: 'https://x.eksempel.no/' })).toBeNull();
    expect(lesSnarveiSvar(null)).toBeNull();
  });
});
