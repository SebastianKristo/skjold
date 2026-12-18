import { afterEach, expect, it, vi } from 'vitest';
import { YubalClient, spillelisteUrl } from '../src/yubal.js';

const basis = 'https://musikk.eksempel.no/api';
const klient = new YubalClient('https://musikk.eksempel.no');
const url = 'https://music.youtube.com/playlist?list=PLeksempel_-123';
const delt = url + '&si=eksempel&dL=1';
const abo = { id: 'liste1', name: 'Min liste', url: delt, enabled: true };
afterEach(() => vi.unstubAllGlobals());

function svar(...data: unknown[]) {
  const kall = vi.fn(async () => {
    const neste = data.shift();
    return neste instanceof Response ? neste : Response.json(neste);
  });
  vi.stubGlobal('fetch', kall);
  return kall;
}

it('rydder delingslenken uten å endre sanglenker', async () => {
  expect(spillelisteUrl('https://youtube.com/watch?v=abc&list=PLtest')).toBeNull();
  expect(spillelisteUrl('https://example.org/playlist?list=PLtest')).toBeNull();
  const kall = svar({ id: 'en' });
  expect(await klient.createJob(delt)).toBe('en');
  expect(kall).toHaveBeenCalledWith(basis + '/jobs', expect.objectContaining({ body: JSON.stringify({ url }) }));
});

it('registrerer listen og starter akkurat den første jobben', async () => {
  const kall = svar({ items: [] }, abo, { jobs: [] }, { job_ids: ['jobb'] });
  expect(await klient.subscribe(delt)).toMatchObject({ jobId: 'jobb', url, finnes: false });
  expect(kall).toHaveBeenNthCalledWith(2, basis + '/subscriptions', expect.objectContaining({ method: 'POST', body: JSON.stringify({ url }) }));
  expect(kall).toHaveBeenLastCalledWith(basis + '/subscriptions/liste1/sync', expect.objectContaining({ method: 'POST' }));
});

it('synker eksisterende abonnement med andre delingsparametere', async () => {
  const kall = svar({ items: [abo] }, { jobs: [{ url, status: 'completed' }] }, { job_ids: ['ny'] });
  expect((await klient.subscribe(url)).jobId).toBe('ny');
  expect(kall).toHaveBeenCalledTimes(3);
});

it('legger ikke en aktiv jobb i kø to ganger', async () => {
  const kall = svar({ items: [abo] }, { jobs: [{ id: 'aktiv', url: delt, status: 'downloading' }] });
  expect(await klient.subscribe(url)).toMatchObject({ jobId: 'aktiv', finnes: true });
  expect(kall).toHaveBeenCalledTimes(2);
});

it('gir tydelig feil når en jobb ikke er bekreftet', async () => {
  svar({ items: [abo] }, { jobs: [] }, { job_ids: [] });
  await expect(klient.subscribe(url)).rejects.toThrow('ingen jobb');
});

it('beholder et pauset abonnement', async () => {
  const kall = svar({ items: [{ ...abo, enabled: false }] });
  await expect(klient.subscribe(url)).rejects.toThrow('pause');
  expect(kall).toHaveBeenCalledTimes(1);
});

it('skiller tom nedlasting fra delvis vellykket synk og filer som allerede finnes', async () => {
  const jobb = { status: 'completed', progress: 100, url };
  svar({ jobs: [
    { ...jobb, download_stats: { success: 0, failed: 1, skipped_by_reason: {} } },
    { ...jobb, download_stats: { success: 4, failed: 1 } },
    { ...jobb, download_stats: { success: 0, failed: 2, skipped_by_reason: { file_exists: 41 } } },
    { ...jobb, download_stats: { success: 0, failed: 0, skipped_by_reason: { file_exists: 45 } } },
    { ...jobb, status: 'downloading', download_stats: { success: 0, failed: 1 } },
    jobb,
  ] });
  expect((await klient.jobs()).map(j => j.status)).toEqual(['failed', 'completed', 'completed', 'completed', 'downloading', 'completed']);
});

it('bruker det aktive abonnementet selv om en pauset kopi står først', async () => {
  const kall = svar({ items: [{ ...abo, id: 'kopi', enabled: false }, abo] }, { jobs: [] }, { job_ids: ['jobb'] });
  expect(await klient.subscribe(url)).toMatchObject({ id: 'liste1', jobId: 'jobb' });
  expect(kall).toHaveBeenLastCalledWith(basis + '/subscriptions/liste1/sync', expect.objectContaining({ method: 'POST' }));
});
