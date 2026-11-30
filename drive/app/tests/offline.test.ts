import { describe, expect, it } from 'vitest';
import { addPin, emptyOffline, isPinned, planPinned, planSync, removePin } from '../src/core/offline';
import type { Change, Entry } from '../src/core/types';

const file = (id: string, path: string, etag = 'e1'): Entry => ({ id, name: path.slice(path.lastIndexOf('/') + 1), path, type: 'file', size: 10, mime: 'text/plain', mtime: 1, etag, starred: false, shared: false, has_thumb: false });
const up = (seq: number, en: Entry): Change => ({ seq, op: 'upsert', path: en.path, from_path: null, entry: en });

describe('offline', () => {
  it('merker mapper og filer', () => {
    let s = addPin(emptyOffline(), '/Dokumenter/a.txt');
    s = addPin(s, '/Dokumenter');
    expect(s.pins).toEqual(['/Dokumenter']);
    expect(isPinned(s, '/Dokumenter/x/y.txt')).toBe(true);
    expect(isPinned(s, '/Bilder/x.png')).toBe(false);
  });

  it('laster ned nye og endrede filer under et merke', () => {
    const s = addPin(emptyOffline(), '/Dokumenter');
    const p1 = planSync(s, [up(1, file('a', '/Dokumenter/a.txt')), up(2, file('b', '/Bilder/b.png'))], 2);
    expect(p1.download.map((f) => f.id)).toEqual(['a']);
    expect(p1.state.cursor).toBe(2);
    // Lastet ned:
    const st = { ...p1.state, files: { a: { ...p1.state.files.a, local: 'file:///a' } } };
    expect(planSync(st, [up(3, file('a', '/Dokumenter/a.txt', 'e1'))], 3).download).toHaveLength(0);
    const p2 = planSync(st, [up(4, file('a', '/Dokumenter/a.txt', 'e2'))], 4);
    expect(p2.download.map((f) => f.etag)).toEqual(['e2']);
    expect(p2.download[0].local).toBe('file:///a');
  });

  it('sletter lokalt når filen slettes eller flyttes ut', () => {
    const s0 = addPin(emptyOffline(), '/Dokumenter');
    const s = planSync(s0, [up(1, file('a', '/Dokumenter/a.txt')), up(2, file('c', '/Dokumenter/c.txt'))], 2).state;
    const del = planSync(s, [{ seq: 3, op: 'delete', path: '/Dokumenter/a.txt', from_path: null, entry: null }], 3);
    expect(del.remove.map((f) => f.id)).toEqual(['a']);
    expect(Object.keys(del.state.files)).toEqual(['c']);
    const moved = planSync(s, [{ seq: 4, op: 'move', path: '/Bilder/c.txt', from_path: '/Dokumenter/c.txt', entry: file('c', '/Bilder/c.txt') }], 4);
    expect(moved.remove.map((f) => f.id)).toEqual(['c']);
  });

  it('merket mappe som flyttes tar med seg filene', () => {
    const s0 = addPin(emptyOffline(), '/Dokumenter');
    const s = planSync(s0, [up(1, file('a', '/Dokumenter/a.txt'))], 1).state;
    const folder: Entry = { ...file('d', '/Arkiv/Dokumenter'), type: 'folder' };
    const p = planSync(s, [{ seq: 2, op: 'move', path: '/Arkiv/Dokumenter', from_path: '/Dokumenter', entry: folder }], 2);
    expect(p.state.pins).toEqual(['/Arkiv/Dokumenter']);
    expect(p.state.files.a.path).toBe('/Arkiv/Dokumenter/a.txt');
    expect(p.remove).toHaveLength(0);
  });

  it('sletting av merket mappe fjerner merket', () => {
    const s0 = addPin(emptyOffline(), '/Dokumenter');
    const s = planSync(s0, [up(1, file('a', '/Dokumenter/a.txt'))], 1).state;
    const p = planSync(s, [{ seq: 2, op: 'delete', path: '/Dokumenter', from_path: null, entry: null }], 2);
    expect(p.state.pins).toEqual([]);
    expect(p.remove.map((f) => f.id)).toEqual(['a']);
  });

  it('fjerner merke og filer', () => {
    const s0 = addPin(addPin(emptyOffline(), '/A'), '/B/x.txt');
    const plan = planPinned(s0, [file('1', '/A/1.txt'), file('2', '/B/x.txt'), file('3', '/C/3.txt')]);
    expect(plan.download.map((f) => f.id)).toEqual(['1', '2']);
    const r = removePin(plan.state, '/A');
    expect(r.remove.map((f) => f.id)).toEqual(['1']);
    expect(r.state.pins).toEqual(['/B/x.txt']);
  });
});
