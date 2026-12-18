import { mkdtemp, mkdir, rm, writeFile, lstat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import type { AppConfig } from '../src/config.js';
import { Db } from '../src/db.js';
import { Store } from '../src/store.js';

vi.mock('node:fs/promises', async (importOriginal) => {
  const fs = await importOriginal<typeof import('node:fs/promises')>();
  return { ...fs, lstat: vi.fn(fs.lstat) };
});

it('bevarer undermappen og endringsloggen ved lesefeil, men registrerer reell sletting', async () => {
  const filesDir = await mkdtemp(join(tmpdir(), 'drive-skanning-'));
  const db = new Db(':memory:');
  try {
    db.run("INSERT INTO users (id, username, created_at) VALUES ('u', 'kari', 1)");
    const store = new Store(db, { filesDir } as AppConfig);
    const mappe = join(filesDir, 'kari', 'Album');
    await mkdir(mappe, { recursive: true });
    await writeFile(join(mappe, 'foto.jpg'), 'original');
    await store.scan('u');
    const fil = store.byPath('u', '/Album/foto.jpg')!;
    expect(fil).toBeDefined();
    const cursor = store.cursor('u');

    vi.mocked(lstat).mockRejectedValueOnce(Object.assign(new Error('Lesefeil'), { code: 'EIO' }));
    expect((await store.scan('u')).removed).toBe(0);
    expect(store.byPath('u', '/Album/foto.jpg')).toEqual(fil);
    expect(store.cursor('u')).toBe(cursor);
    expect(await store.scan('u')).toEqual({ added: 0, changed: 0, removed: 0 });

    await rm(mappe, { recursive: true });
    expect((await store.scan('u')).removed).toBe(1);
    expect(store.byPath('u', '/Album/foto.jpg')).toBeFalsy();
    expect(store.cursor('u')).toBeGreaterThan(cursor);
  } finally {
    db.close();
    await rm(filesDir, { recursive: true, force: true });
  }
});
