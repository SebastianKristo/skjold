// Android-oppdateringer: skjold (musikk-android-latest, offentlig) først, skjold-klang (android-latest) som reserve.
import { beforeEach, describe, expect, it } from 'vitest';
import { androidKilder, downloadAndroid, glemAndroid, latestAndroid } from '../src/androidApp.js';

type Kall = { url: string; auth: string | null };

const utgivelse = (bygg: number, repo: string) => ({
  name: `Skjold Musikk for Android (bygg ${bygg})`,
  published_at: '2026-12-11T15:00:00Z',
  assets: [{ name: 'SkjoldMusikk.apk', size: 1000, url: `https://api.github.com/repos/${repo}/releases/assets/1` }],
});

const falsk = (svar: Record<string, number | object>) => {
  const kall: Kall[] = [];
  const f = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const h = (init?.headers ?? {}) as Record<string, string>;
    kall.push({ url, auth: h.Authorization ?? null });
    const s = Object.entries(svar).find(([k]) => url.endsWith(k))?.[1];
    if (s === undefined) return new Response('{}', { status: 404 });
    if (typeof s === 'number') return new Response('{}', { status: s });
    return Response.json(s);
  }) as typeof fetch;
  return { f, kall };
};

const SKJOLD = '/repos/SebastianKristo/skjold/releases/tags/musikk-android-latest';
const KLANG = '/repos/SebastianKristo/skjold-klang/releases/tags/android-latest';

describe('androidApp', () => {
  beforeEach(() => glemAndroid());

  it('kildene: skjold først, skjold-klang som reserve', () => {
    expect(androidKilder({})).toEqual([
      { repo: 'SebastianKristo/skjold', tag: 'musikk-android-latest', trengerNokkel: false },
      { repo: 'SebastianKristo/skjold-klang', tag: 'android-latest', trengerNokkel: true },
    ]);
    // Et annet repo: ingen reserve, og taggen er android-latest.
    expect(androidKilder({ KLANG_APP_REPO: 'eksempel/musikk' })).toEqual([{ repo: 'eksempel/musikk', tag: 'android-latest', trengerNokkel: false }]);
    // Ugyldige verdier ignoreres.
    expect(androidKilder({ KLANG_APP_REPO: '../x', KLANG_APP_TAG: 'a b' })[0]).toEqual({ repo: 'SebastianKristo/skjold', tag: 'musikk-android-latest', trengerNokkel: false });
  });

  it('henter fra skjold uten nøkkel', async () => {
    const { f, kall } = falsk({ [SKJOLD]: utgivelse(3652743, 'SebastianKristo/skjold') });
    const r = await latestAndroid(undefined, f, {});
    expect(r?.versionCode).toBe(3652743);
    expect(r?.repo).toBe('SebastianKristo/skjold');
    expect(kall).toHaveLength(1);
    expect(kall[0].auth).toBeNull();
  });

  it('bruker skjold-klang som reserve bare med nøkkel', async () => {
    const { f, kall } = falsk({ [KLANG]: utgivelse(81, 'SebastianKristo/skjold-klang') });
    expect(await latestAndroid(null, f, {})).toBeNull();
    expect(kall.map((k) => k.url)).toEqual([`https://api.github.com${SKJOLD}`]);
    glemAndroid();
    const r = await latestAndroid('nokkel', f, {});
    expect(r?.versionCode).toBe(81);
    expect(kall.at(-1)?.auth).toBe('Bearer nokkel');
  });

  it('feiler skjold, prøves reserven; feiler alt, meldes feilen', async () => {
    const { f } = falsk({ [SKJOLD]: 500, [KLANG]: utgivelse(81, 'SebastianKristo/skjold-klang') });
    expect((await latestAndroid('nokkel', f, {}))?.versionCode).toBe(81);
    glemAndroid();
    const { f: f2 } = falsk({ [SKJOLD]: 500 });
    await expect(latestAndroid(null, f2, {})).rejects.toThrow('GitHub svarte 500');
  });

  it('sender nøkkelen bare til det gamle repoet når APK-en lastes ned', async () => {
    const { f, kall } = falsk({ '/assets/1': { ok: true } });
    await downloadAndroid('nokkel', 'https://api.github.com/repos/SebastianKristo/skjold/releases/assets/1', f);
    await downloadAndroid('nokkel', 'https://api.github.com/repos/SebastianKristo/skjold-klang/releases/assets/1', f);
    expect(kall.map((k) => k.auth)).toEqual([null, 'Bearer nokkel']);
  });
});
