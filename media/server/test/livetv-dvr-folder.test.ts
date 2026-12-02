// Opptaksmappen: norske forklaringer når den ikke kan brukes (skrivebeskyttet, mangler, lenke til ingenting), og
// reservemappen i datamappen så opptakene ikke feiler.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.SKJOLD_LIVETV_LOGOS = 'off';
process.env.SKJOLD_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'skjold-dvrmappe-'));
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'skjold-mappe-'));
// En fil der en mappe skulle vært: kan ikke lages, heller ikke som root
const FILE = path.join(TMP, 'fil');
fs.writeFileSync(FILE, 'x');
process.env.SKJOLD_RECORDINGS_DIR = path.join(FILE, 'opptak');

const D = await import('../src/livetv/dvr.js');

describe('recordings folder', () => {
  test('read-only mount: longest mount point wins', () => {
    const mounts = [
      { at: '/', ro: false },
      { at: '/media', ro: true },
      { at: '/media/opptak', ro: false },
    ];
    assert.equal(D.mountedReadOnly('/media/movies', mounts), true);
    assert.equal(D.mountedReadOnly('/media', mounts), true);
    assert.equal(D.mountedReadOnly('/media/opptak/x', mounts), false);
    assert.equal(D.mountedReadOnly('/mediafiler', mounts), false);
  });

  test('missing folder under a read-only /media tells how to add the path', () => {
    const ro = path.join(TMP, 'ro');
    fs.mkdirSync(ro);
    const msg = D.explainFolderError(path.join(ro, 'opptak'), Object.assign(new Error('x'), { code: 'ENOENT' }), [{ at: ro, ro: true }]);
    assert.match(msg, /finnes ikke, og Skjold kan ikke lage den fordi .* er skrivebeskyttet/);
    assert.match(msg, /Opptak \(Direkte-TV\)/);
    assert.match(msg, /MEDIA_OPPTAK_DIR/);
  });

  test('dangling symlink is named', () => {
    const link = path.join(TMP, 'lenke');
    fs.symlinkSync(path.join(TMP, 'borte'), link);
    assert.match(D.explainFolderError(link, Object.assign(new Error('x'), { code: 'ENOENT' }), []), /er en lenke til .*borte, som ikke finnes/);
  });

  test('no permission and full disk', () => {
    const dir = path.join(TMP, 'egen');
    fs.mkdirSync(dir);
    assert.match(D.explainFolderError(dir, Object.assign(new Error('x'), { code: 'EACCES' }), []), /ikke skrivetilgang til/);
    assert.match(D.explainFolderError(dir, Object.assign(new Error('x'), { code: 'ENOSPC' }), []), /ikke mer plass/);
  });

  test('checkFolder throws the explanation; a working folder is returned', () => {
    assert.throws(() => D.checkFolder(path.join(FILE, 'opptak')), /finnes ikke, og Skjold får ikke lage den|Skjold får ikke skrive/);
    const ok = path.join(TMP, 'ny', 'opptak');
    assert.equal(D.checkFolder(ok), ok);
    assert.ok(fs.statSync(ok).isDirectory());
  });

  test('unusable folder: recordings go to <data>/opptak, and the status says why', async () => {
    const free = fs.statfsSync(process.env.SKJOLD_DATA_DIR!);
    const enough = free.bavail * free.bsize >= 5 * 1024 ** 3;
    const f = D.recordingsFolder(true);
    assert.equal(f.configured, path.join(FILE, 'opptak'));
    assert.ok(f.problem);
    if (enough) {
      assert.equal(f.fallback, true);
      assert.equal(f.folder, path.join(process.env.SKJOLD_DATA_DIR!, 'opptak'));
      const st = await D.dvrStatus();
      assert.equal(st.folder, f.folder);
      assert.equal(st.folderFallback, true);
      assert.equal(st.configuredFolder, f.configured);
      assert.ok(st.disk);
    } else {
      assert.equal(f.fallback, false);
    }
    // Når mappen virker igjen, brukes den
    D.setDvrSettings({ folder: path.join(TMP, 'virker') });
    const g = D.recordingsFolder(true);
    assert.deepEqual([g.fallback, g.problem, g.folder], [false, null, path.join(TMP, 'virker')]);
  });
});
