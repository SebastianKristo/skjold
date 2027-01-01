import { describe, expect, it, vi } from 'vitest';
import { lagUnison, lesUnison } from '../src/unison.js';
import { LyricsService } from '../src/lyrics.js';

const data = { videoId: '0123456789a', submitter: { keyId: 'abc', displayName: 'Liv' }, format: 'ttml',
  lyrics: '<tt><body><div><p begin="0:01.000"><span begin="1s" end="1.4s">Hei</span> <span begin="1400ms" end="00:00:02.050">du</span></p></div></body></tt>' };
const svar = { success: true, data };
const q = { title: 'En sang', artist: 'Liv', durationMs: 153000 };

describe('Unison', () => {
  it('leser ord, mellomrom, start, slutt og kreditering', () => {
    expect(lesUnison(svar)).toEqual({ provider: 'unison', synced: true, unison: { videoId: data.videoId, ...data.submitter },
      lines: [{ startMs: 1000, text: 'Hei du', words: [{ startMs: 1000, endMs: 1400, text: 'Hei ' }, { startMs: 1400, endMs: 2050, text: 'du' }] }] });
  });
  it('holder to stavelser på samme linje og beholder hele ordets varighet', () => {
    const lyrics = data.lyrics.replace('</span> <span', '</span><span');
    const resultat = lesUnison({ success: true, data: { ...data, lyrics } });
    expect(resultat?.lines[0].words).toEqual([{ startMs: 1000, endMs: 2050, text: 'Heidu', parts: [{startMs:1000,endMs:1400,length:3},{startMs:1400,endMs:2050,length:2}] }]);
  });
  it('avviser feil format, manglende kreditering og tom tekst', () => {
    for (const feil of [{ format: 'plain' }, { submitter: null }, { lyrics: '<tt/>' }, { lyrics: '<!DOCTYPE tt>' }])
      expect(lesUnison({ success: true, data: { ...data, ...feil } })).toBeNull();
  });
  it('deler samtidige oppslag og skiller ulike innspillinger', async () => {
    const hent = vi.fn(async (_url: string) => Response.json(svar));
    const slåOpp = lagUnison(hent as typeof fetch);
    await Promise.all([slåOpp('lokal:1', q), slåOpp('lokal:2', q)]);
    expect(hent).toHaveBeenCalledTimes(1);
    expect(hent.mock.calls[0][0]).toContain('song=En+sang&artist=Liv&duration=153');
    await slåOpp('lokal:3', { ...q, durationMs: 181000 });
    expect(hent).toHaveBeenCalledTimes(2);
    expect(await slåOpp('youtube:abcdefghijk', { ...q, durationMs: undefined })).toBeNull();
    expect(hent.mock.calls[2][0]).toContain('?v=abcdefghijk');
    expect(hent).toHaveBeenCalledTimes(3);
  });
  it('finner YouTube-sangen på tittel og lengde når nummeret er ukjent', async () => {
    const hent = vi.fn(async (url: string) => url.includes('?v=') ? new Response('', { status: 404 }) : Response.json(svar));
    expect((await lagUnison(hent as typeof fetch)('youtube:abcdefghijk', q))?.lines[0].text).toBe('Hei du');
    expect(hent.mock.calls.map(c => c[0].split('?')[1].split('=')[0])).toEqual(['v', 'song']);
  });
  it('bruker Unison før LRCLIB og faller tilbake ved feil', async () => {
    const reserve = vi.fn(async () => ({ synced: false, lines: [{ text: 'Hei du' }] }));
    const db = { getLyrics: () => undefined, saveLyrics: vi.fn() };
    const kilde = { enabled: () => [] };
    const hent = vi.fn().mockResolvedValueOnce(Response.json(svar)).mockRejectedValueOnce(new Error());
    const tekst = new LyricsService(db as never, kilde as never, reserve, lagUnison(hent));
    expect((await tekst.forTrack('lokal:1', q, true))?.provider).toBe('unison');
    expect(reserve).not.toHaveBeenCalled();
    expect((await tekst.forTrack('lokal:1', q))?.provider).toBe('lrclib');
    expect(hent).toHaveBeenCalledTimes(1);
    expect((await tekst.forTrack('lokal:2', { ...q, title: 'Neste' }, true))?.provider).toBe('lrclib');
  });
  it('venter ikke på fristen for hver sang når tjenesten er nede', async () => {
    const hent = vi.fn(async () => { throw new Error('nede'); });
    const slåOpp = lagUnison(hent as never);
    expect(await slåOpp('lokal:1', q)).toBeNull();
    expect(await slåOpp('lokal:2', { ...q, title: 'Neste' })).toBeNull();
    expect(hent).toHaveBeenCalledTimes(1);
  });
});

describe('Prioritering i spilleren', () => {
  const linjer = { synced: true, lines: [{ startMs: 1000, text: 'Lokalt' }] };
  const ord = { synced: true, lines: [{ startMs: 1000, text: '<00:01.00>Hei <00:01.40>du<00:02.05>' }] };
  function oppsett(lokal: typeof linjer | null, ekstern: unknown, lagret?: typeof linjer) {
    const kilde = { enabled: () => [{ config: { id: 'nd' }, lyrics: async () => lokal }] };
    const db = { getLyrics: () => lagret && ({ lyrics: { ...lagret, provider: 'lrclib' } }), saveLyrics: vi.fn() };
    const reserve = vi.fn(async () => linjer);
    const hent = vi.fn(async () => Response.json(ekstern));
    const tjeneste = new LyricsService(db as never, kilde as never, reserve, lagUnison(hent));
    return { hent, reserve, les: (på = true) => tjeneste.forTrack('nd:1', q, på) };
  }

  it('velger Unison-ord foran både lokale ord, linjer og lagret LRCLIB', async () => {
    for (const lokal of [linjer, ord]) {
      const t = oppsett(lokal, svar, linjer);
      expect(await t.les()).toMatchObject({ provider: 'unison', lines: [{ words: [{ startMs: 1000 }, { startMs: 1400 }] }] });
      expect(t.reserve).not.toHaveBeenCalled();
    }
  });
  it('velger lokale ord foran Unison med bare linjer', async () => {
    const t = oppsett(ord, { success: true, data: { ...data, lyrics: '<tt><body><p begin="1s">Hei du</p></body></tt>' } });
    expect(await t.les()).toEqual({ provider: 'kilde', synced: true, lines: [{ startMs: 1000, text: 'Hei du',
      words: [{ startMs: 1000, endMs: 1400, text: 'Hei ' }, { startMs: 1400, endMs: 2050, text: 'du' }] }] });
  });
  it('beholder lokale linjer ved manglende Unison og lar eldre klienter slippe oppslag', async () => {
    const t = oppsett(linjer, {}, linjer);
    expect((await t.les(false))?.provider).toBe('kilde');
    expect(t.hent).not.toHaveBeenCalled();
    expect((await t.les())?.provider).toBe('kilde');
    expect(t.hent).toHaveBeenCalledTimes(1);
    expect(t.reserve).not.toHaveBeenCalled();
  });
  it('lar ufullstendige ordtider bli lesbar linjetekst', async () => {
    const t = oppsett({ synced: true, lines: [{ startMs: 1000, text: 'Hei <00:01.40>du' }] }, {});
    expect((await t.les())?.lines).toEqual([{ startMs: 1000, text: 'Hei du' }]);
  });
  it('velger synkronisert LRCLIB foran ren tekst og gjenbruker lagrede treff', async () => {
    const vanlig = { synced: false, lines: [{ startMs: 0, text: 'Hei' }] };
    const t = oppsett(vanlig, {});
    expect((await t.les())?.provider).toBe('lrclib');
    expect(t.reserve).toHaveBeenCalledTimes(1);
    const cache = oppsett(vanlig, {}, linjer);
    expect((await cache.les())?.provider).toBe('lrclib');
    expect(cache.reserve).not.toHaveBeenCalled();
  });
});

it('beholder kor uten å blande det inn i hovedstemmen', () => {
  const lyrics=data.lyrics.replace('</p>','<span role="x-bg"><span begin="1s" end="2s">Kor</span></span></p>');
  expect(lesUnison({success:true,data:{...data,lyrics}})?.lines[0]).toMatchObject({text:'Hei du',backing:'Kor'});
});

import { egenTekst } from '../src/lyrics.js';
it('egen LRC-fil har egne ordtider, også med ren tekst som reserve',()=>{
  expect(egenTekst('[00:01]<00:01>Hei <00:02>du<00:03>')?.lines[0].words?.[1]).toEqual({startMs:2000,endMs:3000,text:'du'});
  expect(egenTekst('Prøve')?.synced).toBe(false);
  expect(egenTekst('')).toBeNull();
});
it('manuelle valg henter kun den valgte kilden', async()=>{
  const lrclib=vi.fn(async()=>({synced:false,lines:[{text:'Test'}]}));
  const uni=vi.fn(async()=>null);
  const lokal=vi.fn(async()=>({synced:false,lines:[{text:'Lokalt'}]}));
  const service=new LyricsService({getLyrics:()=>undefined,saveLyrics:vi.fn()} as never,{enabled:()=>[{config:{id:'n'},lyrics:lokal}]} as never,lrclib,uni);
  await service.forTrack('n:1',q,true,'unison');
  expect(lokal).not.toHaveBeenCalled();
  expect(lrclib).not.toHaveBeenCalled();
  expect((await service.forTrack('n:1',q,true,'kilde'))?.provider).toBe('kilde');
  expect((await service.forTrack('n:1',q,true,'lrclib'))?.provider).toBe('lrclib');
  for (const f of [uni,lokal,lrclib]) expect(f).toHaveBeenCalledTimes(1);
});

it('prøver ordtider før lokal linjetekst bare når spilleren ber om det', async () => {
  const linje = { synced: true, lines: [{ startMs: 1000, text: 'Hei du' }] };
  const ord = lesUnison(svar)!;
  const lyrics = vi.fn().mockResolvedValue(linje);
  const kilde = { enabled: () => [{ config: { id: 'lokal' }, lyrics }] };
  const unison = vi.fn().mockResolvedValueOnce(ord).mockRejectedValueOnce(new Error('frakoblet')).mockResolvedValue(null);
  const tekst = new LyricsService({} as never, kilde as never, undefined, unison);
  expect((await tekst.forTrack('lokal:1', q))?.provider).toBe('kilde');
  expect(unison).not.toHaveBeenCalled();
  expect(await tekst.forTrack('lokal:1', q, true)).toEqual(ord);
  expect(await tekst.forTrack('lokal:1', q, true)).toEqual({ ...linje, provider: 'kilde' });
  lyrics.mockResolvedValue({ synced: true, lines: ord.lines });
  expect((await tekst.forTrack('lokal:1', q, true))?.provider).toBe('kilde');
  // Unison går foran lokale ordtider, så den spørres også her.
  expect(unison).toHaveBeenCalledTimes(3);
});
