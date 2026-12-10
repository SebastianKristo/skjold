import { readFile } from 'node:fs/promises';
import type { Ctx } from '../context.js';
import { kontorOppsett } from './oppsett.js';

/**
 * Første side av et dokument som PNG, laget av Skjold Kontor (motoren): `POST <intern adresse>/cool/convert-to/png`
 * med fila i feltet `data` (eldre motorer: `/lool/convert-to/png`). Brukes av miniatyrene (thumbs.ts).
 *
 * Motoren godtar convert-to bare fra adressene i `net.post_allow` (coolwsd.xml). Standarden der er de private nettene
 * (10.x, 172.16–31.x, 192.168.x) og 127.0.0.1, så Drive og Kontor på samme Docker-nett virker uten oppsett. Se
 * kontor/README.md («Miniatyrer i Drive»).
 *
 * Svarer ikke motoren, venter vi fem minutter før neste forsøk (reserven i tekstside.ts brukes i mellomtiden).
 */
const pause = new WeakMap<Ctx, number>();
const PAUSE_MS = 5 * 60_000;
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47]);

export async function kontorMiniatyr(ctx: Ctx, absPath: string, navn: string): Promise<Buffer | null> {
  if ((pause.get(ctx) ?? 0) > Date.now()) return null;
  const o = await kontorOppsett(ctx).catch(() => null);
  if (!o) return null;
  const data = await readFile(absPath);
  for (const sti of ['/cool/convert-to/png', '/lool/convert-to/png']) {
    const skjema = new FormData();
    skjema.append('data', new Blob([new Uint8Array(data)]), navn);
    let r: Response;
    try {
      r = await ctx.fetch(`${o.internUrl}${sti}`, { method: 'POST', body: skjema, signal: AbortSignal.timeout(60_000) });
    } catch (e) {
      pause.set(ctx, Date.now() + PAUSE_MS);
      ctx.log.warn(`Skjold Kontor: fikk ikke laget miniatyr (${String(e)}). Prøver igjen om fem minutter.`);
      return null;
    }
    if (r.ok) {
      const b = Buffer.from(await r.arrayBuffer());
      return b.subarray(0, 4).equals(PNG) ? b : null;
    }
    // 404: prøv den gamle adressen. 403: adressen til Drive er ikke i net.post_allow.
    if (r.status === 403) {
      pause.set(ctx, Date.now() + PAUSE_MS);
      ctx.log.warn('Skjold Kontor: motoren nektet convert-to (403). Legg adressen til Drive i net.post_allow (se kontor/README.md).');
      return null;
    }
    if (r.status !== 404) return null;
  }
  return null;
}
