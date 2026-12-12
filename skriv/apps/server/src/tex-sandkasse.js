// Kjører TeX-programmene (latexmk, latex, xelatex, dvisvgm, synctex) låst inne.
//
// Dokumentet er skrevet av brukeren, og TeX kan lese filer (\input{/etc/passwd}) og LuaLaTeX kan kjøre Lua
// (\directlua{os.getenv(…)}, io.open). Derfor:
// - Shell-escape er av (-no-shell-escape i kallene, og shell_escape=f her).
// - openin_any=p og openout_any=p: TeX leser og skriver bare i arbeidsmappen (ingen absolutte stier, ingen «..»).
// - Et lite miljø uten serverens hemmeligheter (passord, nøkler, tokens i process.env).
// - Kjører serveren som root (Docker), kjører TeX som en egen bruker (tilfeldig uid per kompilering). Da kan Lua
//   ikke lese datamappen (den låses til root ved oppstart) eller andre kompileringer.
// - Ved tidsavbrudd drepes hele prosessgruppen, ikke bare latexmk.
// SKRIV_TEX_SANDKASSE=av slår av egen bruker (for oppsett der det ikke virker).
import { spawn } from 'node:child_process';
import { chown, readdir, chmod } from 'node:fs/promises';
import { randomInt } from 'node:crypto';
import { join } from 'node:path';

const BEHOLD = /^(PATH|LANG|LANGUAGE|LC_[A-Z]+|TZ|TEXMF[A-Z]*|SOURCE_DATE_EPOCH)$/;

/** Miljøet TeX får: bare det som trengs, og ingen hemmeligheter. */
export function texMiljø(dir, kilde = process.env) {
  const env = {};
  for (const [k, v] of Object.entries(kilde)) if (BEHOLD.test(k) && v !== undefined) env[k] = v;
  if (!env.PATH) env.PATH = '/usr/local/bin:/usr/bin:/bin';
  return { ...env, HOME: dir, TMPDIR: dir, openin_any: 'p', openout_any: 'p', shell_escape: 'f' };
}

/** Egen bruker for TeX når serveren er root, ellers null. */
export function sandkasseBruker(env = process.env) {
  if (String(env.SKRIV_TEX_SANDKASSE || '').toLowerCase() === 'av') return null;
  if (typeof process.getuid !== 'function' || process.getuid() !== 0) return null;
  const id = randomInt(200000, 260000);
  return { uid: id, gid: id };
}

/** Gir arbeidsmappen (og alt i den) til TeX-brukeren, så \include kan skrive .aux i undermapper. */
export async function giTil(dir, bruker) {
  if (!bruker) return;
  await chown(dir, bruker.uid, bruker.gid);
  await chmod(dir, 0o700);
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) await giTil(p, bruker);
    else if (e.isFile()) await chown(p, bruker.uid, bruker.gid);
  }
}

/** Kjører et TeX-program i dir. → { code, out } */
export function kjørTex(cmd, args, dir, timeoutMs, bruker = null) {
  return new Promise(res => {
    let out = '', p;
    try {
      p = spawn(cmd, args, { cwd: dir, env: texMiljø(dir), detached: true, ...(bruker ? { uid: bruker.uid, gid: bruker.gid } : {}) });
    } catch (e) { return res({ code: -1, out: String(e) }) }
    const t = setTimeout(() => { try { process.kill(-p.pid, 'SIGKILL') } catch { try { p.kill('SIGKILL') } catch { /* borte */ } } }, timeoutMs);
    p.stdout.on('data', d => out += d); p.stderr.on('data', d => out += d);
    p.on('error', e => {
      clearTimeout(t);
      // Får ikke serveren bytte bruker (f.eks. uten CAP_SETUID), kjøres TeX som før, men med de andre sperrene.
      if (bruker && e && e.code === 'EPERM') { console.warn('TeX: kunne ikke kjøre som egen bruker, kjører uten'); return res(kjørTex(cmd, args, dir, timeoutMs, null)) }
      res({ code: -1, out: String(e) });
    });
    p.on('close', code => { clearTimeout(t); res({ code, out }) });
  });
}
