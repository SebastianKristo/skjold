// Delte lenker og e-posten om dem: web-appen leveres for /s/<nøkkel> (siden ligger i bilder/app/app/s/[token].tsx),
// og e-postmalen tåler mørk modus i Outlook, Apple Mail og Gmail (src/epost/mal.ts).
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Fastify from 'fastify';
import { afterAll, describe, expect, it } from 'vitest';
import { registerWeb } from '../src/web.js';
import { FARGER, invitasjonMal } from '../src/epost/mal.js';

describe('delt lenke på web (/s/<nøkkel>)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'bilder-web-'));
  writeFileSync(join(dir, 'index.html'), '<!doctype html><title>Skjold Bilder</title><div id="root"></div>');
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it('gir web-appen for /s/<nøkkel>, så appens delte side åpnes, og JSON-404 for ukjente API-stier', async () => {
    const f = Fastify();
    await registerWeb(f, dir, '0.0.0');
    const r = await f.inject({ method: 'GET', url: '/s/aB3_x-9kLmNoPq' });
    expect(r.statusCode).toBe(200);
    expect(r.headers['content-type']).toContain('text/html');
    expect(r.body).toContain('id="root"');
    const api = await f.inject({ method: 'GET', url: '/api/finnes-ikke' });
    expect(api.statusCode).toBe(404);
    expect(api.json()).toEqual({ error: 'Finnes ikke' });
    await f.close();
  });

  it('uten web-appen får /s/<nøkkel> serverens egen enkle delte side', async () => {
    const f = Fastify();
    await registerWeb(f, undefined, '0.0.0');
    const r = await f.inject({ method: 'GET', url: '/s/aB3_x-9kLmNoPq' });
    expect(r.statusCode).toBe(200);
    expect(r.body).toContain('/api/shared/');
    expect(r.body).toContain('"aB3_x-9kLmNoPq"');
    await f.close();
  });
});

describe('e-postmalen i mørk modus', () => {
  const m = invitasjonMal({ tjeneste: 'Skjold Bilder', avsender: 'Kari', tittel: 'Et bilde', hva: 'et bilde', rettighet: 'se', url: 'https://bilder.eksempel.no/s/abc123' });

  it('sier at den støtter lys og mørk modus', () => {
    expect(m.html).toContain('<meta name="color-scheme" content="light dark">');
    expect(m.html).toContain('<meta name="supported-color-schemes" content="light dark">');
    expect(m.html).toContain(':root{color-scheme:light dark;supported-color-schemes:light dark}');
  });

  it('har faste farger for mørk modus og for Outlook (data-ogsc/data-ogsb)', () => {
    expect(m.html).toMatch(/@media \(prefers-color-scheme:dark\)\{.*\.sk-kort\{background:#151517!important/);
    expect(m.html).toContain('[data-ogsc] .sk-tekst{color:#F2F2F0!important}');
    expect(m.html).toContain('[data-ogsb] .sk-kort{background:#151517!important');
    expect(m.html).toContain('[data-ogsb] .sk-knapp{background:#D9A441!important');
    expect(m.html).toContain('[data-ogsc] .sk-knapptekst{color:#0B0B0C!important}');
  });

  it('knappen er gull med nesten svart tekst, med bgcolor for Outlook, og lenken går til /s/', () => {
    expect(m.html).toContain('<td bgcolor="#D9A441" class="sk-knapp"');
    expect(m.html).toMatch(/href="https:\/\/bilder\.eksempel\.no\/s\/abc123" class="sk-knapptekst" style="[^"]*color:#0B0B0C/);
    expect(m.html).toContain('bgcolor="#FFFFFF" class="kort sk-kort"');
    expect(m.html).toContain('class="sk-stolpe"');
    expect(m.tekst).toContain('Åpne: https://bilder.eksempel.no/s/abc123');
  });

  it('kontrasten holder WCAG AA i både lys og mørk utgave', () => {
    const lum = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const kontrast = (a: string, b: string) => {
      const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
      return (x + 0.05) / (y + 0.05);
    };
    for (const f of [FARGER.lys, FARGER.mork]) {
      for (const farge of [f.tekst, f.dempet, f.gull]) expect(kontrast(farge, f.kort)).toBeGreaterThanOrEqual(4.5);
      expect(kontrast(f.svak, f.bg)).toBeGreaterThanOrEqual(4.5);
    }
    expect(kontrast(FARGER.knappTekst, FARGER.knapp)).toBeGreaterThanOrEqual(7);
  });
});
