// YouTube-lyd rett til telefonen. Telefonen slår opp sangen selv i stedet for å gå via serveren.
// Eget arbeid. Klientnavnet og feltene er de samme som yt-dlp bruker på serveren (server/scripts/yt_arbeider.py).
// Adressen gjelder bare for nettet telefonen er på. Derfor brukes den aldri til høyttalere, og den lagres aldri.
// Sier YouTube nei, tar serveren over. Vi prøver ikke å komme rundt en avvisning.
// Ren logikk uten React Native, så den kan testes i Node (test/ytDirekte.test.ts).

export type Lydadresse = { uri: string; headers: Record<string, string>; type: 'hls' | 'm4a'; utloper: number };
type Hent = (url: string, o: RequestInit) => Promise<Response>;

const OPPSLAG = 'https://youtubei.googleapis.com/youtubei/v1/player?prettyPrint=false';
const AGENT = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 15_7_3) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15';
type Klient = { navn: string; nummer: string; versjon: string; agent: string; felt?: Record<string, string> };
const vision = (versjon: string): Klient => ({ navn: 'VISIONOS', nummer: '101', versjon, agent: AGENT });
/** Den andre spørres bare når YouTube ikke godtar den første (HTTP 400). */
const VERSJONER = [vision('0.1'), vision('1.02')];
/** Spørres når den første svarer, men ikke har lyd for sangen. Aldri når YouTube ber om innlogging eller robotsjekk. */
const RESERVE: Klient = {
  navn: 'IOS', nummer: '5', versjon: '20.10.4', agent: 'com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)',
  felt: { deviceMake: 'Apple', deviceModel: 'iPhone16,2', osName: 'iPhone', osVersion: '18.3.2.22D82' },
};
const OPPSLAG_FRIST = 5000;
/** Så lenge venter et trykk på telefonens eget oppslag før serveren brukes. Serveren er som regel tregere. */
export const VENT_MS = 4000;
/** Etter så mange avvisninger på rad brukes bare serveren en stund. */
const MAKS_NEI = 3;
/** Etter så mange sanger på rad uten lyd gjelder det samme. Hver av dem koster ventetid. */
const MAKS_STUMME = 2;
const PAUSE_MS = 10 * 60_000;
/** Ikke bruk en adresse som går ut mens sangen spilles. */
const MARGIN_MS = 30 * 60_000;

export const videoId = (sporId: string) => /^youtube:([\w-]{11})$/.exec(sporId)?.[1] ?? null;

/** Bare YouTubes egne lydservere over https. Alt annet i svaret overses. */
export function erLydvert(url: unknown): url is string {
  return typeof url === 'string' && /^https:\/\/([a-z0-9-]+\.)+googlevideo\.com\//i.test(url);
}

/** Lydsporet i en HLS-liste. 234 er vanlig AAC, 233 er lav kvalitet. Originalen går foran dubbede spor. */
export function hlsLyd(liste: string): string | null {
  const spor = liste.split(/\r?\n/).filter((l) => l.startsWith('#EXT-X-MEDIA:') && /[:,]TYPE=AUDIO(,|$)/.test(l)).map((l) => ({
    uri: /[:,]URI="([^"]+)"/.exec(l)?.[1],
    gruppe: /[:,]GROUP-ID="([^"]+)"/.exec(l)?.[1],
    standard: /[:,]DEFAULT=YES/.test(l),
  })).filter((s) => erLydvert(s.uri));
  spor.sort((a, b) => Number(b.gruppe === '234') - Number(a.gruppe === '234') || Number(b.standard) - Number(a.standard));
  return spor[0]?.uri ?? null;
}

type Format = { mimeType?: string; url?: string; bitrate?: number | string; audioTrack?: { audioIsDefault?: boolean } };
type Svar = {
  playabilityStatus?: { status?: string; reason?: string };
  videoDetails?: { videoId?: string; isLive?: boolean };
  streamingData?: { hlsManifestUrl?: string; expiresInSeconds?: string; adaptiveFormats?: Format[] };
};

/** Beste vanlige m4a (AAC) i svaret. */
export function m4aLyd(formater: Format[] = []): string | null {
  const f = formater.filter((x) => /^audio\/mp4/.test(x.mimeType ?? '') && /mp4a\.40\.2/.test(x.mimeType ?? '') && erLydvert(x.url) && x.audioTrack?.audioIsDefault !== false);
  f.sort((a, b) => Number(b.bitrate ?? 0) - Number(a.bitrate ?? 0));
  return f[0]?.url ?? null;
}

export function lagYtDirekte(o: { hent: Hent; hls: boolean; paa: () => boolean; logg?: (tekst: string) => void; naa?: () => number }) {
  const naa = o.naa ?? Date.now;
  const logg = o.logg ?? (() => undefined);
  const lager = new Map<string, Lydadresse>();
  const underveis = new Map<string, Promise<Lydadresse | null>>();
  /** Sanger som ikke lot seg spille direkte: de går via serveren resten av økta. */
  const feilet = new Set<string>();
  let nei = 0;
  let pauseTil = 0;
  /** Avspillinger på rad som ikke startet. YouTube kan svare på oppslaget og likevel nekte lyden. */
  let stumme = 0;

  async function medFrist<T>(jobb: (signal: AbortSignal) => Promise<T>): Promise<T> {
    const stopp = new AbortController();
    const t = setTimeout(() => stopp.abort(), OPPSLAG_FRIST);
    try { return await jobb(stopp.signal); } finally { clearTimeout(t); }
  }

  const spor = (id: string, k: Klient) => medFrist(async (signal) => {
    const r = await o.hent(OPPSLAG, {
      method: 'POST', signal, credentials: 'omit',
      headers: { 'Content-Type': 'application/json', 'User-Agent': k.agent, 'X-YouTube-Client-Name': k.nummer, 'X-YouTube-Client-Version': k.versjon },
      body: JSON.stringify({ videoId: id, context: { client: { clientName: k.navn, clientVersion: k.versjon, hl: 'en', userAgent: k.agent, ...k.felt } } }),
    });
    return { status: r.status, svar: r.ok ? await r.json() as Svar : null };
  });

  type Forsok = { uri: string; type: 'hls' | 'm4a'; levetid: number } | { hvorfor: string; stopp?: boolean };
  async function lyd(id: string, klient: Klient, { status: http, svar }: { status: number; svar: Svar | null }): Promise<Forsok> {
    if (!svar) return { hvorfor: `HTTP ${http}`, stopp: true };
    const { status, reason } = svar.playabilityStatus ?? {};
    if (status !== 'OK') return { hvorfor: String(status), stopp: status === 'LOGIN_REQUIRED' || /sign in|\bbot\b/i.test(reason ?? '') };
    if (svar.videoDetails?.videoId !== id) return { hvorfor: 'feil sang i svaret', stopp: true };
    if (svar.videoDetails.isLive) return { hvorfor: 'direktesending', stopp: true };
    const d = svar.streamingData;
    const levetid = Number(d?.expiresInSeconds) || 3600;
    const master = d?.hlsManifestUrl;
    if (o.hls && erLydvert(master)) {
      const uri = hlsLyd(await medFrist(async (signal) => {
        const l = await o.hent(master, { signal, credentials: 'omit', headers: { 'User-Agent': klient.agent } });
        return l.ok ? l.text() : '';
      }));
      if (uri) return { uri, type: 'hls', levetid };
    }
    // Mangler HLS-lista, spiller iPhone også m4a.
    const uri = m4aLyd(d?.adaptiveFormats);
    return uri ? { uri, type: 'm4a', levetid } : { hvorfor: 'fant ikke lyd' };
  }

  /** Hele sangen som én fil (m4a), til nedlasting. HLS kan ikke lagres slik. */
  async function fil(sporId: string): Promise<{ uri: string; headers: Record<string, string> } | null> {
    const id = videoId(sporId);
    if (!id || !o.paa()) return null;
    for (const k of [VERSJONER[0]!, RESERVE]) {
      const { svar } = await spor(id, k);
      if (!svar) return null;
      const { status, reason } = svar.playabilityStatus ?? {};
      if (status === 'LOGIN_REQUIRED' || /sign in|\bbot\b/i.test(reason ?? '')) return null;
      const uri = status === 'OK' && svar.videoDetails?.videoId === id && !svar.videoDetails.isLive ? m4aLyd(svar.streamingData?.adaptiveFormats) : null;
      if (uri) return { uri, headers: { 'User-Agent': k.agent } };
    }
    return null;
  }

  async function slaaOpp(id: string): Promise<Lydadresse | null> {
    const start = naa();
    let hvorfor = 'ukjent';
    try {
      let klient = VERSJONER[0]!;
      let r = await spor(id, klient);
      if (r.status === 400) r = await spor(id, klient = VERSJONER[1]!);
      let f = await lyd(id, klient, r);
      if ('hvorfor' in f && !f.stopp) {
        logg(`direkte oppslag: ${f.hvorfor}, spør på nytt`);
        klient = RESERVE;
        f = await lyd(id, klient, await spor(id, klient));
      }
      if ('uri' in f) {
        nei = 0;
        logg(`direkte oppslag: ${naa() - start} ms (${f.type}${klient === RESERVE ? ', reserve' : ''})`);
        return { uri: f.uri, headers: { 'User-Agent': klient.agent }, type: f.type, utloper: start + f.levetid * 1000 };
      }
      hvorfor = f.hvorfor;
    } catch (e) {
      hvorfor = (e as Error).name === 'AbortError' ? 'svarte ikke i tide' : 'ingen forbindelse';
    }
    logg(`direkte oppslag: nei etter ${naa() - start} ms (${hvorfor})`);
    if (++nei >= MAKS_NEI) {
      nei = 0;
      pauseTil = naa() + PAUSE_MS;
      logg('direkte oppslag: pause i 10 minutter');
    }
    return null;
  }

  const gyldig = (id: string) => {
    const a = lager.get(id);
    if (a && a.utloper - naa() > MARGIN_MS) return a;
    lager.delete(id);
    return null;
  };

  /** Adressen vi alt har, eller null (da brukes serveren). */
  const adresse = (sporId: string) => {
    const id = videoId(sporId);
    return id && o.paa() && !feilet.has(id) ? gyldig(id) : null;
  };

  /** Slå opp sangen. Flere som spør samtidig, deler samme oppslag. */
  function finn(sporId: string, tving = false): Promise<Lydadresse | null> {
    const id = videoId(sporId);
    // Uten server er dette den eneste veien: prøv selv om sangen feilet sist, og selv om vi har pause.
    if (id && tving) feilet.delete(id);
    if (!id || !o.paa() || feilet.has(id)) return Promise.resolve(null);
    const har = gyldig(id);
    if (har) return Promise.resolve(har);
    const alt = underveis.get(id);
    if (alt) return alt;
    if (!tving && naa() < pauseTil) return Promise.resolve(null);
    const p = slaaOpp(id).then((a) => {
      if (a) {
        lager.set(id, a);
        if (lager.size > 50) lager.delete(lager.keys().next().value!);
      }
      return a;
    }).finally(() => underveis.delete(id));
    underveis.set(id, p);
    return p;
  }

  return {
    adresse,
    finn,
    fil,
    /** Vent på oppslaget, men aldri lenger enn fristen. */
    async klar(sporId: string, vent = VENT_MS, tving = false) {
      let t: ReturnType<typeof setTimeout> | undefined;
      const frist = new Promise<null>((r) => { t = setTimeout(() => r(null), vent); });
      try { return await Promise.race([finn(sporId, tving), frist]); } finally { clearTimeout(t); }
    },
    /** Lyden lot seg ikke spille direkte: bruk serveren for denne sangen. */
    meldFeil(sporId: string) {
      const id = videoId(sporId);
      if (!id) return;
      feilet.add(id);
      lager.delete(id);
      logg('direkte avspilling feilet, serveren brukes');
      if (++stumme >= MAKS_STUMME) {
        stumme = 0;
        pauseTil = naa() + PAUSE_MS;
        lager.clear();
        logg('direkte avspilling: pause i 10 minutter');
      }
    },
    /** Lyden kom i gang rett fra YouTube. */
    meldLyd() { stumme = 0; },
    /** Valget er endret: begynn på nytt. */
    nullstill() { lager.clear(); feilet.clear(); nei = 0; stumme = 0; pauseTil = 0; },
  };
}
