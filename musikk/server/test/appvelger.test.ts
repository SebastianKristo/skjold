import { describe, expect, it } from 'vitest';
import { byggListe, lagAppvelger, naboAdresse } from '../src/appvelger.js';

const NABOER = [
  { server_id: 'srv_m', kind: 'skjold-musikk', navn: 'Musikk', urls: { remote: 'https://musikk.eksempel.no/', local: ['http://192.168.1.20:4747'] } },
  { server_id: 'srv_b', kind: 'skjold-bilder', navn: 'Bilder', urls: { remote: null, local: ['http://192.168.1.20:2283'] } },
  { server_id: 'srv_d', kind: 'skjold-drive', navn: 'Drive', urls: { remote: 'https://drive.eksempel.no', local: [] } },
];
const KOBLING = { url: 'https://hjem.eksempel.no/', server_id: 'srv_x', server_secret: 'sks_hemmelig' };
const app = (l: { apps: { id: string }[] }, id: string) => l.apps.find((a) => a.id === id) as any;

describe('appvelgeren', () => {
  it('naboer gir den offentlige adressen, ellers den første lokale', () => {
    expect(naboAdresse(NABOER[0]!)).toBe('https://musikk.eksempel.no');
    expect(naboAdresse(NABOER[1]!)).toBe('http://192.168.1.20:2283');
    expect(naboAdresse({ urls: { remote: '', local: [] } })).toBeNull();
  });

  it('lenker rett til tjenestene, Kontor gjennom Drive, Cloud og Konto til Skjold Cloud', () => {
    const l = byggListe('bilder', 'https://hjem.eksempel.no/', NABOER);
    expect(app(l, 'musikk').url).toBe('https://musikk.eksempel.no');
    expect(app(l, 'kontor').url).toBe('https://drive.eksempel.no/kontor/ny');
    expect(app(l, 'cloud').url).toBe('https://hjem.eksempel.no/konto/?side=cloud');
    expect(app(l, 'konto').url).toBe('https://hjem.eksempel.no/konto/');
    expect(app(l, 'media').url).toBeNull();
    // Tjenesten man står i
    expect(app(l, 'bilder')).toMatchObject({ url: '/', her: true });
    expect(l.apps.filter((a: any) => a.her).map((a) => a.id)).toEqual(['bilder']);
  });

  it('henter naboene med Basic og husker dem; ingen kobling gir null', async () => {
    const kall: { url: string; auth: string }[] = [];
    const f = (async (url: string, init?: RequestInit) => {
      kall.push({ url, auth: String((init?.headers as Record<string, string>).authorization) });
      return Response.json({ servers: NABOER });
    }) as unknown as typeof fetch;
    let k: typeof KOBLING | null = KOBLING;
    const v = lagAppvelger({ her: 'musikk', kobling: () => k, fetch: f });
    const a = await v.liste();
    await v.liste();
    expect(kall).toHaveLength(1);
    expect(kall[0]!.url).toBe('https://hjem.eksempel.no/api/cloud/servers/srv_x/naboer');
    expect(kall[0]!.auth).toBe(`Basic ${Buffer.from('srv_x:sks_hemmelig').toString('base64')}`);
    expect(app(a, 'bilder').url).toBe('http://192.168.1.20:2283');
    expect(app(a, 'kontor').url).toBe('https://drive.eksempel.no/kontor/ny');
    expect(app(a, 'musikk')).toMatchObject({ url: '/', her: true });
    expect(app(a, 'drive').url).toBe('https://drive.eksempel.no');
    k = null;
    const b = await v.liste();
    expect(b.cloud_url).toBeNull();
    expect(app(b, 'bilder').url).toBeNull();
    expect(app(b, 'musikk').her).toBe(true);
    expect(app(b, 'cloud').url).toBeNull();
  });
});


describe('appvelgeren: Glimt, Lab og Kalender', () => {
  it('står i lista, og Kalender faller tilbake til {lab}/kalender/', () => {
    const lab = { server_id: 'srv_l', kind: 'skjold-lab', urls: { remote: 'https://lab.eksempel.no', local: [] } };
    const kal = { server_id: 'srv_k', kind: 'skjold-kalender', urls: { remote: 'https://kalender.eksempel.no/kalender/', local: [] } };
    const glimt = { server_id: 'srv_g', kind: 'skjold-glimt', urls: { remote: '', local: ['http://192.168.1.20:8686'] } };
    const ider = byggListe('musikk', null, []).apps.map((a) => a.id);
    expect(ider).toEqual(expect.arrayContaining(['glimt', 'lab', 'kalender']));
    const l = byggListe('musikk', 'https://hjem.eksempel.no', [lab, kal, glimt]);
    expect(app(l, 'kalender').url).toBe('https://kalender.eksempel.no/kalender');
    expect(app(l, 'lab').url).toBe('https://lab.eksempel.no');
    expect(app(l, 'glimt').url).toBe('http://192.168.1.20:8686');
    // Kalender er slått av som egen tjeneste i Skjoldlab: den ligger fortsatt på Lab-serveren.
    expect(app(byggListe('musikk', 'https://hjem.eksempel.no', [lab]), 'kalender').url).toBe('https://lab.eksempel.no/kalender/');
    expect(app(byggListe('musikk', 'https://hjem.eksempel.no', []), 'kalender').url).toBeNull();
  });
});
