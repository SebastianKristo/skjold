// YouTube-lyd rett til telefonen. Telefonen slår opp sangen selv i stedet for å gå via serveren.
// Eget arbeid. Klientnavnet og feltene er de samme som yt-dlp bruker på serveren (server/scripts/yt_arbeider.py).
// Adressen gjelder bare for nettet telefonen er på. Derfor brukes den aldri til høyttalere, og den lagres aldri.
// Sier YouTube nei, tar serveren over. Vi prøver ikke å komme rundt en avvisning.
// Ren logikk uten React Native, så den kan testes i Node (test/ytDirekte.test.ts).

export type Lydadresse = { uri: string; headers: Record<string, string>; type: 'hls' | 'm4a'; utloper: number };
type Hent = (url: string, o: RequestInit) => Promise<Response>;

const OPPSLAG = 'https://youtubei.googleapis.com/youtubei/v1/player?prettyPrint=false';
const AGENT = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 15_7_3) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15';
type Klient = { navn: string; nummer: string; versjon: string; agent: string; felt?: Record<string, string | number> };
const vision = (versjon: string): Klient => ({ navn: 'VISIONOS', nummer: '101', versjon, agent: AGENT });
/** Den andre spørres bare når YouTube ikke godtar den første (HTTP 400). */
const VERSJONER = [vision('0.1'), vision('1.02')];
/** Spørres når den første svarer, men ikke har lyd for sangen. Aldri når YouTube ber om innlogging eller robotsjekk. */
const RESERVE: Klient = {
  navn: 'IOS', nummer: '5', versjon: '20.10.4', agent: 'com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)',
  felt: { deviceMake: 'Apple', deviceModel: 'iPhone16,2', osName: 'iPhone', osVersion: '18.3.2.22D82' },
};
/** Rekkefølgen klientene spørres i. */
const KLIENTER = [VERSJONER, [RESERVE]];
/** Har den første ikke svart innen dette, spørres neste samtidig. Det første brukbare svaret vinner. */
const PARALLELL_MS = 1200;
const OPPSLAG_FRIST = 5000;
const PROVE_FRIST = 3000;
const TILLIT_MS = 10 * 60_000;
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

type Format = { mimeType?: string; url?: string; bitrate?: number | string; approxDurationMs?: number | string; audioTrack?: { audioIsDefault?: boolean } };
type Svar = {
  responseContext?: { visitorData?: unknown };
  playabilityStatus?: { status?: string; reason?: string };
  videoDetails?: { videoId?: string; isLive?: boolean; lengthSeconds?: number | string };
  streamingData?: { hlsManifestUrl?: string; expiresInSeconds?: string; adaptiveFormats?: Format[] };
};

/** Noen svar inneholder bare en smakebit av sangen. Den er mye kortere enn sangen skal være. */
const smakebit = (f: Format, sek: number) => sek >= 90 && Number(f.approxDurationMs) > 0 && Number(f.approxDurationMs) <= Math.min(90, sek * 0.9) * 1000;

/** Beste vanlige m4a (AAC) i svaret. `sek` er sangens lengde når den er kjent. */
export function m4aLyd(formater: Format[] = [], sek = 0): string | null {
  const f = formater.filter((x) => /^audio\/mp4/.test(x.mimeType ?? '') && /mp4a\.40\.2/.test(x.mimeType ?? '') && erLydvert(x.url) && x.audioTrack?.audioIsDefault !== false && !smakebit(x, sek));
  f.sort((a, b) => Number(b.bitrate ?? 0) - Number(a.bitrate ?? 0));
  return f[0]?.url ?? null;
}

export function lagYtDirekte(o: { hent: Hent; hls: boolean; paa: () => boolean; logg?: (tekst: string) => void; naa?: () => number; parallell?: number }) {
  const naa = o.naa ?? Date.now;
  const logg = o.logg ?? (() => undefined);
  const lager = new Map<string, Lydadresse>();
  const underveis = new Map<string, Promise<Lydadresse | null>>();
  /** Sanger som ikke lot seg spille direkte: de går via serveren resten av økta. */
  const feilet = new Set<string>();
  /** Sanger som har fått én ny adresse etter en feil. Feiler den også, tar serveren over. */
  const fornyet = new Set<string>();
  /**
   * Besøks-ID-en YouTube selv deler ut i hvert svar. Vanlige klienter sender den med i neste spørsmål.
   * Uten den svarer YouTube «bekreft at du ikke er en robot» på de fleste sanger. Den ligger bare i minnet og logges aldri.
   */
  let besok: string | null = null;
  const lesBesok = (svar: Svar | null) => {
    const v = svar?.responseContext?.visitorData;
    return typeof v === 'string' && /^[\w%=-]{16,2000}$/.test(v) ? v : null;
  };
  const avvist = (svar: Svar | null) => !!svar && (svar.playabilityStatus?.status === 'LOGIN_REQUIRED' || /sign in|\bbot\b/i.test(svar.playabilityStatus?.reason ?? ''));
  /** Etter en bestått prøve spilles adressene uten ny prøve en stund. Enhver feil opphever det. */
  let tillitTil = 0;
  let nei = 0;
  let pauseTil = 0;
  /** Avspillinger på rad som ikke startet. YouTube kan svare på oppslaget og likevel nekte lyden. */
  let stumme = 0;

  async function medFrist<T>(jobb: (signal: AbortSignal) => Promise<T>, frist = OPPSLAG_FRIST): Promise<T> {
    const stopp = new AbortController();
    const t = setTimeout(() => stopp.abort(), frist);
    try { return await jobb(stopp.signal); } finally { clearTimeout(t); }
  }

  const spor = async (id: string, k: Klient) => {
    const send = (med: string | null) => medFrist(async (signal) => {
      const r = await o.hent(OPPSLAG, {
        method: 'POST', signal, credentials: 'omit',
        headers: { 'Content-Type': 'application/json', 'User-Agent': k.agent, 'X-YouTube-Client-Name': k.nummer, 'X-YouTube-Client-Version': k.versjon, ...(med ? { 'X-Goog-Visitor-Id': med } : {}) },
        body: JSON.stringify({ videoId: id, context: { client: { clientName: k.navn, clientVersion: k.versjon, hl: 'en', userAgent: k.agent, ...(med ? { visitorData: med } : {}), ...k.felt } } }),
      });
      return { status: r.status, svar: r.ok ? await r.json() as Svar : null, vent: r.status === 429 ? Number(r.headers?.get?.('retry-after')) || 0 : 0 };
    });
    const sendt = besok;
    let r = await send(sendt);
    const ny = lesBesok(r.svar);
    if (!sendt) {
      besok ??= ny;
      // Første spørsmål i økta har ingen besøks-ID. Da spør vi én gang til med den vi nettopp fikk.
      if (ny && avvist(r.svar)) { logg('direkte oppslag: spør på nytt med besøks-ID'); r = await send(ny); }
    } else if (avvist(r.svar) && besok === sendt) {
      // Avvist også med besøks-ID: da gir vi oss. Neste økt begynner på nytt.
      besok = null;
    }
    return r;
  };

  type Forsok = { uri: string; type: 'hls' | 'm4a'; levetid: number } | { hvorfor: string; stopp?: boolean; nektet?: boolean };
  async function lyd(id: string, klient: Klient, { status: http, svar, vent }: { status: number; svar: Svar | null; vent?: number }): Promise<Forsok> {
    if (http === 429) {
      // YouTube ber oss vente. Da spør vi ikke om noe mer før tiden er ute.
      pauseTil = Math.max(pauseTil, naa() + Math.min(PAUSE_MS, Math.max(30_000, (vent ?? 0) * 1000)));
      logg('direkte oppslag: YouTube ber oss vente');
    }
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
      if (uri) {
        // YouTube kan dele ut en adresse og likevel nekte lyden. Da blir spilleren stående stille uten feilmelding.
        if (naa() >= tillitTil && !(await hlsSvarer(uri, klient))) return { hvorfor: 'lyden ble nektet', nektet: true };
        tillitTil = naa() + TILLIT_MS;
        return { uri, type: 'hls', levetid };
      }
    }
    // Mangler HLS-lista, spiller iPhone også m4a.
    const uri = m4aLyd(d?.adaptiveFormats, Number(svar.videoDetails.lengthSeconds) || 0);
    if (!uri) return { hvorfor: 'fant ikke lyd' };
    // Reserven gir noen ganger en adresse der bare starten kan hentes. Prøv midt i fila før sangen starter.
    if (klient === RESERVE && !(await heleFila(uri, klient))) return { hvorfor: 'bare starten av lyden kan hentes' };
    return { uri, type: 'm4a', levetid };
  }

  /** Hent spillelista og første lydbit. Et klart nei betyr at lyden ikke kan spilles. Alt annet regnes som greit. */
  async function hlsSvarer(uri: string, klient: Klient): Promise<boolean> {
    const nei = (status: number) => [401, 403, 404, 410].includes(status);
    try {
      const hode = { signal: undefined as AbortSignal | undefined, credentials: 'omit' as const, headers: { 'User-Agent': klient.agent } };
      const liste = await medFrist(async (signal) => {
        const r = await o.hent(uri, { ...hode, signal });
        return { status: r.status, tekst: r.ok ? await r.text() : '' };
      }, PROVE_FRIST);
      if (nei(liste.status)) return false;
      const bit = liste.tekst.split(/\r?\n/).find((l) => l && !l.startsWith('#'));
      if (!bit || !liste.tekst.startsWith('#EXTM3U')) return true;
      // YouTube skriver hele adressen til hver bit. Ser den annerledes ut, prøver vi ikke.
      const adresse = bit.trim();
      if (!erLydvert(adresse)) return true;
      return !nei((await medFrist((signal) => o.hent(adresse, { ...hode, signal }), PROVE_FRIST)).status);
    } catch { return true; }
  }

  /** Én byte midt i fila. Blir den nektet, stopper sangen etter en stund. Annet enn et klart nei regnes som greit. */
  async function heleFila(uri: string, klient: Klient): Promise<boolean> {
    const lengde = Number(/[?&]clen=(\d+)/.exec(uri)?.[1]);
    if (!(lengde > 2 * 1024 * 1024)) return true;
    const midt = Math.floor(lengde / 2);
    try {
      const r = await medFrist((signal) => o.hent(uri, { signal, credentials: 'omit', headers: { 'User-Agent': klient.agent, Range: `bytes=${midt}-${midt}` } }), 2500);
      return ![401, 403, 404, 410].includes(r.status);
    } catch { return true; }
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

  /** Hele musikkvideoen (bilde og lyd) som HLS. Samme regler som for lyd: sier YouTube nei, gir vi oss. */
  async function video(id: string): Promise<{ uri: string; headers: Record<string, string> } | null> {
    if (!/^[\w-]{11}$/.test(id) || !o.paa() || naa() < pauseTil) return null;
    try {
      const k = VERSJONER[0]!;
      const { svar } = await spor(id, k);
      if (!svar || avvist(svar) || svar.playabilityStatus?.status !== 'OK' || svar.videoDetails?.videoId !== id || svar.videoDetails.isLive) return null;
      const liste = svar.streamingData?.hlsManifestUrl;
      return erLydvert(liste) ? { uri: liste, headers: { 'User-Agent': k.agent } } : null;
    } catch { return null; }
  }

  type Svart = { f: Forsok; klient: Klient };
  /** Én klient. Den første har to versjoner: den andre spørres bare når YouTube ikke godtar den første (HTTP 400). */
  async function spor1(id: string, versjoner: Klient[]): Promise<Svart> {
    let klient = versjoner[0]!;
    try {
      let r = await spor(id, klient);
      if (r.status === 400 && versjoner[1]) r = await spor(id, klient = versjoner[1]);
      let f = await lyd(id, klient, r);
      // Nektes lyden, er det som regel besøks-ID-en YouTube ikke godtar. Spør én gang til med en ny.
      if ('nektet' in f && f.nektet && besok) {
        besok = null;
        logg('direkte oppslag: lyden ble nektet, spør på nytt med ny besøks-ID');
        f = await lyd(id, klient, await spor(id, klient));
      }
      return { f, klient };
    } catch (e) {
      // Uten forbindelse er det ingen vits i å spørre en klient til.
      return { f: (e as Error).name === 'AbortError' ? { hvorfor: 'svarte ikke i tide' } : { hvorfor: 'ingen forbindelse', stopp: true }, klient };
    }
  }

  async function slaaOpp(id: string): Promise<Lydadresse | null> {
    const start = naa();
    const rekke = [...KLIENTER.keys()];
    let hvorfor = 'ukjent';
    const vunnet = await new Promise<(Svart & { nr: number }) | null>((ferdig) => {
      let neste = 0, ute = 0, slutt = false;
      let ur: ReturnType<typeof setTimeout> | undefined;
      const avslutt = (v: (Svart & { nr: number }) | null) => { if (!slutt) { slutt = true; clearTimeout(ur); ferdig(v); } };
      const send = () => {
        clearTimeout(ur);
        if (slutt || neste >= rekke.length) return;
        const nr = rekke[neste++]!;
        ute++;
        // En treg klient skal ikke holde igjen: spør neste samtidig.
        if (neste < rekke.length) ur = setTimeout(send, o.parallell ?? PARALLELL_MS);
        void spor1(id, KLIENTER[nr]!).then((svar) => {
          ute--;
          if (slutt) return;
          if ('uri' in svar.f) return avslutt({ ...svar, nr });
          hvorfor = svar.f.hvorfor;
          // Innlogging eller robotsjekk: gi oss, også om en annen klient er spurt.
          if (svar.f.stopp) return avslutt(null);
          if (neste < rekke.length) { logg(`direkte oppslag: ${svar.f.hvorfor}, spør på nytt`); send(); }
          else if (!ute) avslutt(null);
        });
      };
      send();
    });
    if (vunnet && 'uri' in vunnet.f) {
      nei = 0;
      logg(`direkte oppslag: ${naa() - start} ms (${vunnet.f.type}${vunnet.nr ? ', reserve' : ''})`);
      return { uri: vunnet.f.uri, headers: { 'User-Agent': vunnet.klient.agent }, type: vunnet.f.type, utloper: start + vunnet.f.levetid * 1000 };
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
    video,
    /** Vent på oppslaget, men aldri lenger enn fristen. */
    async klar(sporId: string, vent = VENT_MS, tving = false) {
      let t: ReturnType<typeof setTimeout> | undefined;
      const frist = new Promise<null>((r) => { t = setTimeout(() => r(null), vent); });
      try { return await Promise.race([finn(sporId, tving), frist]); } finally { clearTimeout(t); }
    },
    /**
     * Lyden lot seg ikke spille direkte. Første gang hentes en ny adresse: den gamle kan være utløpt eller høre til et annet nett.
     * Sann når sangen kan slås opp på nytt. Ellers brukes serveren for denne sangen.
     */
    meldFeil(sporId: string): boolean {
      const id = videoId(sporId);
      if (!id) return false;
      lager.delete(id);
      // Adressen ble delt ut, men lyden kom ikke: begynn med ny besøks-ID og prøv adressene igjen.
      besok = null;
      tillitTil = 0;
      if (!fornyet.has(id) && naa() >= pauseTil) {
        fornyet.add(id);
        if (fornyet.size > 200) fornyet.delete(fornyet.values().next().value!);
        logg('direkte avspilling feilet, henter ny adresse');
        return true;
      }
      feilet.add(id);
      logg('direkte avspilling feilet, serveren brukes');
      if (++stumme >= MAKS_STUMME) {
        stumme = 0;
        pauseTil = naa() + PAUSE_MS;
        lager.clear();
        logg('direkte avspilling: pause i 10 minutter');
      }
      return false;
    },
    /** Telefonen har byttet nett. Adressene gjelder bare for nettet de ble hentet på. */
    nyttNett() { if (lager.size) logg('nytt nett: adressene hentes på nytt'); lager.clear(); tillitTil = 0; },
    /** Lyden kom i gang rett fra YouTube. */
    meldLyd() { stumme = 0; },
    /** Valget er endret: begynn på nytt. */
    nullstill() { lager.clear(); feilet.clear(); fornyet.clear(); besok = null; tillitTil = 0; nei = 0; stumme = 0; pauseTil = 0; },
  };
}
