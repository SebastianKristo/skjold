import { describe, expect, it } from 'vitest';
import { DriveClient } from '../src/core/client';

// Skanne-innboksen i klienten: riktige kall, og svaret gjort om til SkannResultat.

describe('klienten: skanne-innboks', () => {
  it('starter, gir adressen til sidene, og leser svaret fra «ferdig»', async () => {
    const kall: string[] = [];
    const fetch = (async (url: string, init: RequestInit) => {
      kall.push(`${init.method} ${url.replace('http://192.168.1.20:8484', '')} ${init.body ?? ''}`);
      const svar = url.endsWith('/api/skann')
        ? { id: 'abc', maks_sider: 5, maks_byte: 1 }
        : url.endsWith('/ferdig')
          ? { fil: { id: 'f1', name: '2026-11-03 - Faktura - Nord AS.pdf', path: '/Økonomi/Fakturaer/2026-11-03 - Faktura - Nord AS.pdf', type: 'file', size: 10, mtime: 1, etag: 'e' }, mappe: '/Økonomi/Fakturaer', type: 'Faktura', dato: '2026-11-03', avsender: 'Nord AS', ocr: 'ok' }
          : { ok: true };
      return new Response(JSON.stringify(svar), { status: 200 });
    }) as unknown as typeof globalThis.fetch;
    const c = new DriveClient({ base: 'http://192.168.1.20:8484', token: 't', fetch });
    expect(await c.skannStart()).toEqual({ id: 'abc', maks_sider: 5 });
    expect(c.skannSideUrl('abc', 2)).toBe('http://192.168.1.20:8484/api/skann/abc/sider/2');
    const r = await c.skannFerdig('abc', { tittel: 'Strøm' });
    expect(r.fil.name).toBe('2026-11-03 - Faktura - Nord AS.pdf');
    expect(r).toMatchObject({ mappe: '/Økonomi/Fakturaer', type: 'Faktura', dato: '2026-11-03', avsender: 'Nord AS', ocr: 'ok' });
    await c.skannAvbryt('abc');
    expect(kall).toEqual(['POST /api/skann {}', 'POST /api/skann/abc/ferdig {"tittel":"Strøm"}', 'DELETE /api/skann/abc ']);
  });
});
