import test from 'node:test';
import assert from 'node:assert/strict';
import { lesSlipp } from '../src/backup/slipp.ts';

const file = (name: string) => ({ isFile: true, isDirectory: false, file: (ok: (f: File) => void) => ok(new File([], name)) });
const folder = (...batches: unknown[][]) => ({
  isDirectory: true,
  createReader: () => ({ readEntries: (ok: (batch: unknown[]) => void) => ok(batches.shift() ?? []) }),
});

test('Leser undermapper, alle mapperesultater og enkeltfiler fra samme slipp', async () => {
  const roots = [folder([file('a.jpg'), folder([file('b.png')])], [file('c.mp4')]), file('d.webp')];
  const data = { items: roots.map((root) => ({ kind: 'file', webkitGetAsEntry: () => root })) } as unknown as DataTransfer;
  const result = lesSlipp(data);
  Array.from(data.items).forEach(i => { i.webkitGetAsEntry = () => null; });
  assert.deepEqual(
    (await result).map((f) => f.name),
    ['a.jpg', 'b.png', 'c.mp4', 'd.webp'],
  );
});

test('Bruker vanlige filer når nettleseren mangler mappegrensesnittet', async () => {
  const files = [new File([], 'test.heic')];
  assert.deepEqual(await lesSlipp({ files } as unknown as DataTransfer), files);
});
