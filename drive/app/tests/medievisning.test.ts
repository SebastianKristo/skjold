import { expect, it } from 'vitest';
import { bildedato, filmstripe } from '../src/core/medievisning';
import type { Entry } from '../src/core/types';

function fil(id: string, ekstra: Partial<Entry> = {}): Entry {
  return { id, name: id, path: '/Tur/' + id, type: 'file', mime: 'image/jpeg',
    mtime: 1, starred: false, shared: false, size: 12, etag: id, has_thumb: true, ...ekstra };
}
const bilde = fil('tur.jpg');
const video = fil('tur.mov', { mime: 'video/quicktime' });

it('viser bilder og video i samme mappe i listeorden', () => {
  expect(filmstripe(bilde, [video, fil('bok.pdf', { mime: 'application/pdf' }),
    fil('annet.jpg', { path: '/annet.jpg' }), bilde])).toEqual([video, bilde]);
});

it('blander ikke inn filer fra låste mapper, eksterne disker eller andre eiere', () => {
  for (const annen of [fil('privat.jpg', { encrypted: true }), fil('disk:a:x.jpg'),
    fil('delt.jpg', { owner: { id: 'a' } }), fil('lest.jpg', { role: 'viewer' })]) {
    expect(filmstripe(annen, [bilde, annen])).toEqual([annen]);
    expect(filmstripe(bilde, [bilde, annen])).toEqual([bilde]);
  }
  expect(filmstripe(bilde, [video])).toEqual([bilde]);
});

it('bruker endringstid når bildet mangler gyldig dato', () => {
  expect(bildedato('ukjent', 456).getTime()).toBe(456);
  expect(bildedato('2026-01-03T00:00:00Z', 1).getUTCDate()).toBe(3);
});
