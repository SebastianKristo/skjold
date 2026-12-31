import { nyMappe } from '../src/nyMappe';
import { it, expect } from 'vitest';
import { DriveClient } from '../src/core/client';
import { nyDemo } from '../src/core/demo';

it('bruker vanlige filoperasjoner i en isolert økt', async () => {
  const start = () => new DriveClient({base:'https://demo.invalid',fetch:nyDemo().lokal});
  const c=start();
  expect((await c.list('/Fjelltur')).entries).toHaveLength(2);
  expect((await c.text('/Fjelltur/Rute.txt')).text).toContain('stasjonen');
  await c.mkdir('/Mine ting');
  await c.rename('/Mine ting','Prøve');
  await c.star('/Prøve',true);
  expect((await c.starred()).some(r=>r.name==='Prøve')).toBe(true);
  await c.remove('/Prøve');
  const x=(await c.trash()).find(r=>r.name==='Prøve')!;
  await c.restoreTrash([x.id]);
  expect(await c.search('Prøve')).toHaveLength(1);
  expect(await start().search('Prøve')).toHaveLength(0);
});

it('velger neste ledige mappenavn også uten serverstøtte', async () => {
  const c = new DriveClient({ base: 'https://demo.invalid', fetch: nyDemo().lokal });
  const first = await nyMappe(c, '/Fjelltur', 'Ny mappe');
  expect(first.path).toBe('/Fjelltur/Ny mappe');
  expect((await nyMappe(c, '/Fjelltur', 'Ny mappe')).name).toBe('Ny mappe (1)');
  expect((await nyMappe(c, '/Fjelltur', 'Ny mappe (1)')).name).toBe('Ny mappe (2)');
  expect((await nyMappe(c, '/Fjelltur', 'Rute.txt')).name).toBe('Rute.txt (1)');
  expect((await c.list(first.path)).folder.id).toBe(first.id);
});
