import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { aliasCover, aliasId, initAliases, saveAliases } from '../src/aliases.js';
import { buildAliases, type NdCatalog, type NdSong } from '../src/cluster/navidrome.js';

describe('id-oversetting mellom stedene', () => {
  const foreign: NdCatalog = [
    ['h1', 'hal1', 'har1', 'BTR/BTR/01 Any Kind of Guy.flac', 'Big Time Rush', 'Any Kind of Guy'],
    ['same', 'alS', 'arS', 'X/Y/02.flac', 'X', 'Same'],
    ['h3', 'hal3', 'har3', 'gammel/sti.mp3', 'Gloria Gaynor', 'I Will Survive'],
    ['h4', 'hal4', 'har4', 'finnes/ikke.mp3', 'Ingen', 'Ingenting'],
  ];
  const local: NdSong[] = [
    { id: 'c1', albumId: 'cal1', artistId: 'car1', path: 'BTR/BTR/01 Any Kind of Guy.flac', artist: 'Big Time Rush', title: 'Any Kind of Guy' },
    { id: 'same', albumId: 'alS', artistId: 'arS', path: 'X/Y/02.flac', artist: 'X', title: 'Same' },
    { id: 'c3', albumId: 'cal3', artistId: 'car3', path: 'ny/sti.mp3', artist: 'Gloria Gaynor', title: 'I Will Survive (Remaster)' },
  ];

  it('finner samme fil på sti, ellers på artist og tittel', () => {
    const a = buildAliases(foreign, local);
    expect(a).toMatchObject({ h1: 'c1', hal1: 'cal1', har1: 'car1', h3: 'c3', hal3: 'cal3' });
    expect(a.same).toBeUndefined();
    expect(a.h4).toBeUndefined();
  });

  it('oversetter sang-, album- og omslags-id-er', () => {
    const dir = mkdtempSync(join(tmpdir(), 'alias-'));
    mkdirSync(join(dir, 'cluster'));
    initAliases(dir);
    saveAliases(dir, buildAliases(foreign, local));
    expect(aliasId('h1')).toBe('c1');
    expect(aliasId('c1')).toBe('c1');
    expect(aliasCover('al-hal1_6744a0b2')).toBe('al-cal1');
    expect(aliasCover('mf-h1_0')).toBe('mf-c1');
    expect(aliasCover('al-ukjent_123')).toBe('al-ukjent_123');
  });
});
