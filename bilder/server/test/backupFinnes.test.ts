import { describe, expect, it } from 'vitest';
import { finnesFraFor, lesEtterspurt, TID_SLINGRING_MS } from '../src/backupFinnes.js';

describe('backup: hva har serveren fra før (uten sjekksum)', () => {
  const tatt = Date.parse('2024-07-14T10:30:00.000Z');

  it('leser bare gyldige rader', () => {
    expect(lesEtterspurt([{ id: 'A/L0/001', name: 'IMG_1.HEIC', taken: tatt }, { id: '' }, null, { id: 'B', name: 3, taken: 'x' }])).toEqual([
      { id: 'A/L0/001', name: 'IMG_1.HEIC', taken: tatt },
      { id: 'B', name: null, taken: null },
    ]);
    expect(lesEtterspurt('ikke en liste')).toEqual([]);
  });

  it('kjenner igjen samme id fra telefonen', () => {
    const e = lesEtterspurt([{ id: 'A/L0/001' }, { id: 'B/L0/001' }]);
    expect(finnesFraFor(e, [{ device_asset_id: 'A/L0/001', original_name: null, taken_at: null }])).toEqual(['A/L0/001']);
  });

  it('kjenner igjen samme filnavn og tidspunkt (bilder fra Immich)', () => {
    const e = lesEtterspurt([
      { id: 'A', name: 'IMG_1.HEIC', taken: tatt + 400 },
      { id: 'B', name: 'IMG_1.HEIC', taken: tatt + TID_SLINGRING_MS + 1000 },
      { id: 'C', name: 'IMG_2.HEIC', taken: tatt },
      { id: 'D', name: 'img_3.mov', taken: tatt },
    ]);
    const rader = [
      { device_asset_id: null, original_name: 'IMG_1.HEIC', taken_at: new Date(tatt) },
      { device_asset_id: null, original_name: 'IMG_3.MOV', taken_at: new Date(tatt).toISOString() },
    ];
    expect(finnesFraFor(e, rader)).toEqual(['A', 'D']);
  });
});
