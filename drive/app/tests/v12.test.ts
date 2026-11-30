import { describe, expect, it } from 'vitest';
import { CATEGORIES, folderColor, labelColor, shade, sumTypes } from '../src/core/color';
import { greeting, groupByTime, timeGroup } from '../src/core/format';
import * as N from '../src/core/normalize';
import { jpegSize, jpegsToPdf } from '../src/core/pdf';

// Et lite, gyldig JPEG-hode: SOI, APP0 (JFIF), SOF0 med 3×2 piksler og 3 kanaler, EOI.
function fakeJpeg(w: number, h: number): Uint8Array {
  return new Uint8Array([
    0xff, 0xd8,
    0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00,
    0xff, 0xc0, 0x00, 0x11, 0x08, h >> 8, h & 255, w >> 8, w & 255, 0x03, 0x01, 0x22, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01,
    0xff, 0xd9,
  ]);
}

describe('farger', () => {
  it('shade og standardfarger som web-appen', () => {
    expect(shade('#808080', 0)).toBe('#808080');
    expect(shade('#000000', 0.5)).toBe('#808080');
    expect(shade('#ffffff', -0.5)).toBe('#808080');
    expect(folderColor({ color: null })).toBe('#8b8b86');
    expect(folderColor({ color: '#5fb3a1' })).toBe('#5fb3a1');
    expect(labelColor('bla')).toBe('#7a8cff');
  });
  it('summerer kategoriene', () => {
    const by = { document: { count: 2, bytes: 100 }, pdf: { count: 1, bytes: 50 }, image: 30 };
    expect(sumTypes(by, CATEGORIES[0].types)).toEqual({ count: 3, bytes: 150 });
    expect(sumTypes(by, ['image'])).toEqual({ count: 0, bytes: 30 });
  });
});

describe('tid', () => {
  const now = new Date(2026, 10, 26, 12, 0); // torsdag 26. nov.
  it('grupperer', () => {
    expect(timeGroup(new Date(2026, 10, 26, 8).getTime(), now)).toBe('I dag');
    expect(timeGroup(new Date(2026, 10, 25, 8).getTime(), now)).toBe('I går');
    expect(timeGroup(new Date(2026, 10, 23, 8).getTime(), now)).toBe('Denne uken');
    expect(timeGroup(new Date(2026, 10, 22, 8).getTime(), now)).toBe('Denne måneden');
    expect(timeGroup(new Date(2026, 9, 30).getTime(), now)).toBe('Tidligere');
    const g = groupByTime([{ t: new Date(2026, 0, 1).getTime() }, { t: now.getTime() }], (x) => x.t, now);
    expect(g.map((x) => x.title)).toEqual(['I dag', 'Tidligere']);
  });
  it('hilser', () => {
    expect(greeting(new Date(2026, 0, 1, 8))).toBe('God morgen');
    expect(greeting(new Date(2026, 0, 1, 21))).toBe('God kveld');
  });
});

describe('v1.2-svar', () => {
  it('Hjem', () => {
    const h = N.home({
      folders: [{ id: 'f', name: 'Ferie', path: '/Ferie', type: 'folder', color: '#5fb3a1', last_activity: 1700000000000, item_count: 4 }],
      files: [{ id: 'a', name: 'a.pdf', path: '/a.pdf', type: 'file', labels: ['gul', 'rod', 'x'], reason: 'opened', reason_at: '2026-01-01T00:00:00Z' }],
      pins: [{ id: 'p', name: 'p.txt', path: '/p.txt', type: 'file' }],
      storage: { used_bytes: 10, quota_bytes: null, free_bytes: 90, by_type: { image: { count: 2, bytes: 8 } } },
    });
    expect(h.folders[0].color).toBe('#5fb3a1');
    expect(h.folders[0].item_count).toBe(4);
    expect(h.files[0].labels).toEqual(['rod', 'gul']);
    expect(h.files[0].reason_at).toBe(Date.parse('2026-01-01T00:00:00Z'));
    expect(h.pins).toHaveLength(1);
    expect(h.storage.by_type.image).toEqual({ count: 2, bytes: 8 });
  });
  it('prosjekter, etiketter og delinger', () => {
    expect(N.project({ id: '1', name: 'Hytta', color: 'rød', file_count: '3', preview: [{ id: 'x', name: 'x' }] })).toMatchObject({ name: 'Hytta', color: null, file_count: 3 });
    expect(N.labels({ labels: [{ key: 'rod', name: 'Rød', color: '#e0705a', count: 2 }, { key: 'lilla' }] })).toHaveLength(1);
    expect(N.myShare({ id: 's', kind: 'link', token: 't', path: '/a', name: 'a', type: 'folder', user: null })).toMatchObject({ kind: 'link', type: 'folder', name: 'a' });
    expect(N.labelList('gronn,rod')).toEqual(['rod', 'gronn']);
    expect(N.info({ id: 'a', pinned: true, projects: [{ id: 'p', name: 'P' }] })).toMatchObject({ pinned: true, projects: [{ id: 'p', name: 'P', color: null }] });
  });
});

describe('skannet PDF', () => {
  it('leser størrelsen fra JPEG', () => {
    expect(jpegSize(fakeJpeg(3, 2))).toEqual({ width: 3, height: 2, components: 3 });
    expect(() => jpegSize(new Uint8Array([1, 2, 3]))).toThrow();
  });
  it('lager en PDF med én side per bilde og riktig xref', () => {
    const pdf = jpegsToPdf([fakeJpeg(1200, 1600), fakeJpeg(1600, 1200)]);
    const text = Buffer.from(pdf).toString('latin1');
    expect(text.startsWith('%PDF-1.4')).toBe(true);
    expect(text.trimEnd().endsWith('%%EOF')).toBe(true);
    expect(text).toContain('/Count 2');
    expect((text.match(/\/Type \/Page /g) ?? []).length).toBe(2);
    expect(text).toContain('/MediaBox [0 0 841.89 595.28]'); // liggende side for det brede bildet
    // xref-tabellen peker på «n 0 obj».
    const start = Number(/startxref\n(\d+)/.exec(text)![1]);
    expect(text.slice(start, start + 4)).toBe('xref');
    const rows = text.slice(start).split('\n').slice(3, 3 + 8);
    rows.forEach((r, i) => {
      const off = Number(r.slice(0, 10));
      expect(text.slice(off, off + `${i + 1} 0 obj`.length)).toBe(`${i + 1} 0 obj`);
    });
  });
});
