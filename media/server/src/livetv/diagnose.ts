/**
 * «Test kanalen» (Innstillinger › Direkte-TV): henter strømmen fra Skjold-serveren slik Jellyfin/ffmpeg gjør det, og
 * forteller hva som finnes i den – variantene og kodekene, hvilken variant Skjold gir Jellyfin, om lyden ligger i et
 * eget spor, om segmentene er MPEG-TS eller fMP4, om de er kryptert (DRM), og om det faktisk finnes et bildespor.
 * AES-128 (vanlig HLS-kryptering, ikke DRM): nøkkelen hentes som en spiller gjør (uten og med Origin/Referer), og
 * segmentet fra live-kanten dekrypteres før sporene leses. Selve nøkkelen og tokens i adressene vises aldri.
 * Laget for svart bilde på NRK: neste forsøk hos eieren viser årsaken. For Pluto TV viser den reklameavbruddene:
 * hvor mange skjøter (#EXT-X-DISCONTINUITY) medielisten har, og om delene mellom dem har ulike kodeker. Henter bare det kringkasteren selv tilbyr –
 * ingen omgåelse av geosperre eller DRM.
 */
import { parseMasterPlaylist, pickVariant } from './m3u.js';
import {
  LIVE_EDGE_SEGMENTS, decryptAes128, defaultFetcher, fetchKey, hostOf, isPlainAes, ivFor, maskUrl, parseMediaPlaylist, plutoErrorClip,
  type Fetcher, type KeyAttempt,
} from './hls.js';
import type { PresetChannel } from './presets.js';

export { parseMediaPlaylist };
export type { Fetched, Fetcher } from './hls.js';

export interface SegmentInfo {
  format: 'ts' | 'fmp4' | 'aac' | 'ukjent';
  /** Bildekodeken (h264, hevc …), null når segmentet ikke har bilde */
  video: string | null;
  audio: string[];
  /** Kryptert innhold (SAMPLE-AES / CENC) – kan ikke spilles i Jellyfin */
  encrypted: boolean;
}

export interface DiagnosisVariant {
  bandwidth: number;
  resolution: string | null;
  codecs: string;
  audioOnly: boolean;
  separateAudio: boolean;
  chosen: boolean;
}

export interface StreamDiagnosis {
  /** Fant en strøm med både bilde og lyd som ffmpeg kan lese */
  ok: boolean;
  /** Hvor strømmen kom fra (f.eks. «NRK muxed», «NRK psapi», «egen adresse») */
  source: string;
  /** Adressen uten spørrestreng (nøklene vises ikke) */
  address: string;
  steps: { label: string; ok: boolean; detail: string }[];
  variants: DiagnosisVariant[];
  audioTracks: { name: string; language: string | null; chosen: boolean }[];
  segment: SegmentInfo | null;
  /** true/false når et segment ble lest, null når det ikke kom så langt */
  hasVideo: boolean | null;
  /** Medielisten: type (EVENT/VOD/null = vanlig direkte), første sekvensnummer, antall segmenter */
  playlist: {
    type: 'EVENT' | 'VOD' | null;
    mediaSequence: number;
    segments: number;
    targetDuration: number | null;
    live: boolean;
    event: boolean;
    /** Antall #EXT-X-DISCONTINUITY i listen (reklameavbrudd hos Pluto) */
    discontinuities: number;
  } | null;
  /** Skjøtene: de siste delene av listen (mellom #EXT-X-DISCONTINUITY) og kodekene i dem */
  discontinuity: {
    count: number;
    parts: { index: number; segments: number; seconds: number; format: string; video: string | null; audio: string[] }[];
    /** Delene har ulike kodeker (bilde eller lyd) – det som kan stoppe ffmpeg i Jellyfin */
    differentCodecs: boolean;
  } | null;
  /** AES-128-nøkkelen (aldri selve nøkkelen; adressen er maskert) */
  key: {
    method: string;
    host: string;
    address: string;
    /** «fra taggen» eller «sekvensnummeret» */
    iv: string;
    attempts: KeyAttempt[];
    /** Overskriftsettet som virket, null når ingen virket */
    works: string | null;
    error: string | null;
  } | null;
  /** Kort konklusjon på norsk */
  verdict: string;
}

const strip = (u: string) => {
  try {
    const x = new URL(u);
    return `${x.origin}${x.pathname}`;
  } catch {
    return u.replace(/\?.*$/, '');
  }
};
const abs = (u: string, base: string) => {
  try {
    return new URL(u, base).toString();
  } catch {
    return u;
  }
};
const mbit = (bw: number) => (bw ? `${(bw / 1_000_000).toFixed(1).replace('.', ',')} Mbit/s` : 'ukjent bitrate');

// ---------------------------------------------------------------- segmentene (rene – testet)

const TS_STREAM: Record<number, { kind: 'video' | 'audio' | 'enc'; codec: string }> = {
  0x01: { kind: 'video', codec: 'mpeg1' },
  0x02: { kind: 'video', codec: 'mpeg2' },
  0x1b: { kind: 'video', codec: 'h264' },
  0x24: { kind: 'video', codec: 'hevc' },
  0x33: { kind: 'video', codec: 'vvc' },
  0x03: { kind: 'audio', codec: 'mp3' },
  0x04: { kind: 'audio', codec: 'mp3' },
  0x0f: { kind: 'audio', codec: 'aac' },
  0x11: { kind: 'audio', codec: 'aac-latm' },
  0x81: { kind: 'audio', codec: 'ac3' },
  0x87: { kind: 'audio', codec: 'eac3' },
  // SAMPLE-AES (Apple) – kryptert bilde/lyd
  0xdb: { kind: 'enc', codec: 'h264 (kryptert)' },
  0xcf: { kind: 'enc', codec: 'aac (kryptert)' },
  0xc1: { kind: 'enc', codec: 'ac3 (kryptert)' },
  0xc2: { kind: 'enc', codec: 'eac3 (kryptert)' },
};

/** MPEG-TS: les PAT → PMT og finn strømtypene. */
function inspectTs(b: Buffer): SegmentInfo {
  const out: SegmentInfo = { format: 'ts', video: null, audio: [], encrypted: false };
  let start = 0;
  while (start < 188 && start < b.length && !(b[start] === 0x47 && (start + 188 >= b.length || b[start + 188] === 0x47))) start++;
  const pmtPids = new Set<number>();
  let pmtSeen = false;
  for (let off = start; off + 188 <= b.length && !pmtSeen; off += 188) {
    if (b[off] !== 0x47) continue;
    const pusi = (b[off + 1]! & 0x40) !== 0;
    const pid = ((b[off + 1]! & 0x1f) << 8) | b[off + 2]!;
    const afc = (b[off + 3]! >> 4) & 0x3;
    if (!pusi || (afc !== 1 && afc !== 3)) continue;
    let p = off + 4;
    if (afc === 3) p += 1 + b[p]!;
    if (p >= off + 188) continue;
    p += 1 + b[p]!; // pointer_field
    const tableId = b[p];
    const sectionLen = ((b[p + 1]! & 0x0f) << 8) | b[p + 2]!;
    const end = Math.min(p + 3 + sectionLen - 4, off + 188);
    if (pid === 0 && tableId === 0x00) {
      for (let q = p + 8; q + 4 <= end; q += 4) {
        const program = (b[q]! << 8) | b[q + 1]!;
        const pmt = ((b[q + 2]! & 0x1f) << 8) | b[q + 3]!;
        if (program !== 0) pmtPids.add(pmt);
      }
    } else if (pmtPids.has(pid) && tableId === 0x02) {
      const infoLen = ((b[p + 10]! & 0x0f) << 8) | b[p + 11]!;
      for (let q = p + 12 + infoLen; q + 5 <= end; ) {
        const type = b[q]!;
        const esInfo = ((b[q + 3]! & 0x0f) << 8) | b[q + 4]!;
        const s = TS_STREAM[type];
        if (s?.kind === 'video') out.video ??= s.codec;
        else if (s?.kind === 'audio') out.audio.push(s.codec);
        else if (s?.kind === 'enc') {
          out.encrypted = true;
          if (/h264/.test(s.codec)) out.video ??= s.codec;
          else out.audio.push(s.codec);
        }
        q += 5 + esInfo;
      }
      pmtSeen = true;
    }
  }
  if (!pmtSeen) out.format = 'ukjent';
  return out;
}

const FMP4_VIDEO: Record<string, string> = { avc1: 'h264', avc3: 'h264', hvc1: 'hevc', hev1: 'hevc', dvh1: 'hevc (Dolby Vision)', dvhe: 'hevc (Dolby Vision)', av01: 'av1', vp09: 'vp9' };
const FMP4_AUDIO: Record<string, string> = { mp4a: 'aac', 'ac-3': 'ac3', 'ec-3': 'eac3', Opus: 'opus', fLaC: 'flac' };

/** fMP4/CMAF: finn sporene (hdlr vide/soun), prøveoppføringene (avc1, mp4a …) og kryptering (encv/enca, pssh). */
function inspectMp4(b: Buffer): SegmentInfo {
  const out: SegmentInfo = { format: 'fmp4', video: null, audio: [], encrypted: false };
  const s = b.toString('latin1');
  let hasVide = false;
  for (let i = s.indexOf('hdlr'); i >= 0; i = s.indexOf('hdlr', i + 4)) {
    const h = s.slice(i + 12, i + 16);
    if (h === 'vide') hasVide = true;
  }
  for (const [box, codec] of Object.entries(FMP4_VIDEO)) if (s.includes(box)) out.video ??= codec;
  for (const [box, codec] of Object.entries(FMP4_AUDIO)) if (s.includes(box) && !out.audio.includes(codec)) out.audio.push(codec);
  if (s.includes('encv') || s.includes('enca') || s.includes('pssh')) out.encrypted = true;
  if (s.includes('encv')) out.video ??= 'kryptert';
  if (!out.video && hasVide) out.video = 'ukjent';
  return out;
}

/** Ren: hva slags segment (eller init-segment) dette er, og hvilke spor det har. */
export function inspectSegment(b: Buffer): SegmentInfo {
  const sync = b.indexOf(0x47);
  if (b.length >= 188 && sync >= 0 && sync < 188) {
    const ts = inspectTs(b);
    if (ts.format === 'ts') return ts;
  }
  const head = b.subarray(0, 64).toString('latin1');
  if (/ftyp|styp|moov|moof/.test(head)) return inspectMp4(b);
  if (head.startsWith('ID3') || (b[0] === 0xff && (b[1]! & 0xf6) === 0xf0)) return { format: 'aac', video: null, audio: ['aac'], encrypted: false };
  return { format: 'ukjent', video: null, audio: [], encrypted: false };
}

// ---------------------------------------------------------------- selve testen

/**
 * Går gjennom strømmen: hovedlisten → varianten Skjold velger (samme valg som feeden til Jellyfin) → medielisten →
 * første segment (eller init-segmentet for fMP4). Kaster aldri; alt havner i `steps` og `verdict`.
 */
export async function diagnoseStream(
  url: string,
  opts: { source: string; userAgent?: string | null; fetcher?: Fetcher; preset?: PresetChannel | null } = { source: 'egen adresse' },
): Promise<StreamDiagnosis> {
  const get = opts.fetcher ?? defaultFetcher;
  const d: StreamDiagnosis = {
    ok: false, source: opts.source, address: strip(url), steps: [], variants: [], audioTracks: [], segment: null, hasVideo: null, playlist: null, discontinuity: null, key: null, verdict: '',
  };
  const step = (label: string, ok: boolean, detail: string) => d.steps.push({ label, ok, detail });
  const fail = (verdict: string) => ((d.verdict = verdict), d);
  const load = async (label: string, u: string, maxBytes?: number) => {
    try {
      const r = await get(u, { maxBytes, userAgent: opts.userAgent });
      if (r.status >= 400) {
        step(label, false, `${strip(r.url)} svarte ${r.status}${r.status === 403 ? ' (sperret – geosperre eller utløpt nøkkel)' : ''}`);
        return null;
      }
      return r;
    } catch (e: any) {
      step(label, false, e?.name === 'TimeoutError' ? `${strip(u)} svarte ikke i tide` : `får ikke kontakt med ${strip(u)} (${String(e?.message ?? e)})`);
      return null;
    }
  };

  const top = await load('Spillelisten', url);
  if (!top) return fail('Får ikke hentet strømmen fra serveren. Er kanalen sperret utenfor landet, eller er adressen død?');
  const text = top.body.toString('utf8');
  if (!text.trimStart().startsWith('#EXTM3U')) {
    // Ikke HLS: kan være en ren TS-strøm
    const seg = inspectSegment(top.body);
    d.segment = seg;
    d.hasVideo = !!seg.video;
    step('Spillelisten', seg.format !== 'ukjent', seg.format === 'ukjent' ? `svaret var ikke HLS (${top.type || 'ukjent type'})` : `ikke HLS, men en ${seg.format}-strøm`);
    d.ok = !!seg.video && seg.audio.length > 0 && !seg.encrypted;
    return fail(d.ok ? 'Strømmen har bilde og lyd.' : seg.format === 'ukjent' ? 'Svaret var ikke en videostrøm.' : describeMissing(seg));
  }

  const master = parseMasterPlaylist(text);
  let mediaUrl = top.url;
  let mediaText = text;
  if (master.variants.length) {
    const pick = pickVariant(master);
    d.variants = master.variants.map((v) => ({
      bandwidth: v.bandwidth,
      resolution: v.resolution,
      codecs: v.codecs.join(', ') || 'ikke oppgitt',
      audioOnly: v.audioOnly,
      separateAudio: v.separateAudio,
      chosen: v === pick?.variant,
    }));
    d.audioTracks = master.renditions
      .filter((r) => r.type === 'AUDIO' && r.uri)
      .map((r) => ({ name: r.name ?? r.group, language: r.language, chosen: r === pick?.audio }));
    const videoCount = master.variants.filter((v) => v.hasVideo).length;
    step('Hovedlisten', !!pick, `${master.variants.length} varianter (${videoCount} med bilde${master.variants.some((v) => v.audioOnly) ? ', minst én bare lyd' : ''})`);
    if (!pick) return fail('Strømmen har bare lydvarianter – ingen variant med bilde. Det gir svart bilde.');
    const v = pick.variant;
    step(
      'Valgt variant',
      true,
      `${v.resolution ?? 'ukjent oppløsning'}, ${mbit(v.bandwidth)}, ${v.codecs.join(', ') || 'kodeker ikke oppgitt'}${v.separateAudio ? `, lyd i eget spor${pick.audio ? ` (${pick.audio.name ?? pick.audio.language ?? 'ukjent'})` : ''}` : ', lyd i samme spor'}`,
    );
    if (!v.h264 && v.videoCodecs.length) step('Bildekodek', false, `${v.videoCodecs.join(', ')} – ikke H.264; Jellyfin må omkode bildet`);
    if (pick.audio?.uri) {
      const a = await load('Lydsporet', abs(pick.audio.uri, top.url));
      if (a) step('Lydsporet', true, `${strip(a.url)} svarer`);
    }
    const m = await load('Medielisten', abs(v.uri, top.url));
    if (!m) return fail('Hovedlisten svarer, men varianten gjør det ikke (ffmpeg får da ikke bilde). Ofte en nøkkel som bare gjelder hovedlisten.');
    mediaUrl = m.url;
    mediaText = m.body.toString('utf8');
  }

  if (plutoErrorClip(mediaText)) {
    step('Pluto', false, 'segmentene er Plutos feilklipp («plutotv_error»), ikke sendingen');
    return fail('Pluto TV sender bare feilklippet sitt (ikke sendingen). Pluto godtar ikke økten fra serveren, eller kanalen sendes ikke i landet serveren (eller noden) står i. Skjold prøver tre måter å be om økten på (korte adresser, som nettleseren og den gamle stitcheren), og husker den som virker.');
  }
  const media = parseMediaPlaylist(mediaText, mediaUrl);
  d.playlist = {
    type: media.playlistType,
    mediaSequence: media.mediaSequence,
    segments: media.segments.length,
    targetDuration: media.targetDuration,
    live: media.live,
    event: media.playlistType === 'EVENT',
    discontinuities: media.discontinuities,
  };
  step(
    'Medielisten',
    media.segments.length > 0,
    `${media.segments.length} segmenter${media.targetDuration ? ` à ${media.targetDuration} s` : ''}${media.init ? ', fMP4 (CMAF)' : ''}${media.live ? ', direkte' : ', ikke direkte (ENDLIST)'}${media.encryption ? `, kryptert (${media.encryption})` : ''}` +
      ` · type ${media.playlistType ?? 'vanlig direkte-liste'}${media.playlistType === 'EVENT' ? ' (EVENT-liste: vokser fra start)' : ''} · sekvens fra ${media.mediaSequence}`,
  );
  if (media.drm) return fail('Strømmen er DRM-beskyttet. Den kan ikke spilles i Jellyfin, og Skjold omgår ikke DRM.');
  if (!media.segments.length) return fail('Medielisten har ingen segmenter.');
  const longList = media.live && media.segments.length > LIVE_EDGE_SEGMENTS;
  if (longList) {
    const secs = media.entries.reduce((n, e) => n + (e.duration || media.targetDuration || 0), 0);
    step(
      'Lang liste',
      true,
      `${media.segments.length} segmenter${secs ? ` ≈ ${hours(secs)} tidsforskyvning` : ''} – Skjold gir Jellyfin bare de siste ${LIVE_EDGE_SEGMENTS} (live-kanten)`,
    );
  }

  // Live-kanten: det siste segmentet (der ffmpeg starter). fMP4: sporene står i init-segmentet.
  const entry = media.entries.at(-1)!;
  const aes = isPlainAes(entry.key) ? entry.key! : null;
  let key: Buffer | null = null;
  if (aes) {
    const kr = await fetchKey(aes.uri!, { preset: opts.preset, fetcher: get, userAgent: opts.userAgent, all: true });
    key = kr.key;
    d.key = {
      method: aes.method,
      host: hostOf(aes.uri!),
      address: maskUrl(aes.uri!),
      iv: aes.iv ? 'fra taggen' : 'sekvensnummeret',
      attempts: kr.attempts,
      works: kr.via,
      error: kr.error,
    };
    step(
      'Nøkkelen',
      !!key,
      `${d.key.address} · ${kr.attempts
        .map((a) => `${a.label}: ${a.status ?? a.error ?? 'feil'}${a.status != null && a.status < 400 ? `, ${a.bytes} byte` : ''}${a.ok ? ' ✓' : ''}`)
        .join(' · ')} · IV ${aes.iv ? 'fra taggen' : `fra sekvensnummeret (${entry.seq})`}`,
    );
    if (!key) return fail(`${kr.error}. Uten nøkkelen blir segmentene uleselige for ffmpeg i Jellyfin, og bildet blir svart.`);
  }

  const segUrl = media.init ?? entry.uri;
  const seg = await load(media.init ? 'Init-segmentet' : 'Segment', segUrl, media.init ? 256 * 1024 : 512 * 1024);
  if (!seg) return fail('Listene svarer, men segmentene gjør det ikke (sperret eller utløpt nøkkel).');
  let info = inspectSegment(seg.body);
  let decrypted = false;
  // Hele segmentet er kryptert med AES-128 (init-segmentet bare når det ikke kan leses som det er)
  if (key && aes && (!media.init || info.format === 'ukjent')) {
    info = inspectSegment(decryptAes128(seg.body, key, ivFor(aes, media.init ? media.mediaSequence : entry.seq)));
    decrypted = true;
  }
  d.segment = info;
  d.hasVideo = !!info.video;
  step(
    `${media.init ? 'Init-segmentet' : 'Segment'}${decrypted ? ' (dekryptert)' : ''}`,
    !!info.video && !info.encrypted,
    `${info.format === 'fmp4' ? 'fMP4' : info.format === 'ts' ? 'MPEG-TS' : info.format}: bilde ${info.video ?? 'MANGLER'}, lyd ${info.audio.join(', ') || (d.audioTracks.some((a) => a.chosen) ? 'i eget spor' : 'mangler')}${info.encrypted ? ', kryptert' : ''}`,
  );
  if (info.encrypted) return fail('Segmentene er kryptert (DRM). De kan ikke spilles i Jellyfin.');
  if (decrypted && info.format === 'ukjent') {
    return fail('Nøkkelen ble hentet, men segmentet ble ikke lesbart etter dekryptering (feil nøkkel eller IV). Da blir bildet svart.');
  }
  const hasAudio = info.audio.length > 0 || d.audioTracks.some((a) => a.chosen);
  d.ok = !!info.video && hasAudio;
  if (!info.video) return fail(describeMissing(info));
  if (!hasAudio) return fail('Strømmen har bilde, men ingen lyd.');
  const fixes: string[] = [];
  if (d.key) {
    fixes.push(
      d.key.works === d.key.attempts[0]?.label
        ? 'nøkkelen hentes av Skjold-serveren (den virker uten overskrifter)'
        : `nøkkelen virker bare ${d.key.works} – de sender ikke ffmpeg i Jellyfin, så Skjold-serveren henter den nå`,
    );
  }
  if (longList) fixes.push(`Jellyfin får bare de siste ${LIVE_EDGE_SEGMENTS} segmentene`);
  if (media.discontinuities) {
    d.discontinuity = await inspectParts(media, key, (u) => get(u, { maxBytes: 256 * 1024, userAgent: opts.userAgent }).then((r) => (r.status < 400 ? r : null), () => null));
    const dc = d.discontinuity;
    step(
      'Reklameavbrudd',
      !dc.differentCodecs,
      `${dc.count} ${dc.count === 1 ? 'skjøt' : 'skjøter'} (#EXT-X-DISCONTINUITY) i listen · ` +
        dc.parts.map((p) => `del ${p.index + 1}: ${p.segments} segm. ≈ ${Math.round(p.seconds)} s, ${p.video ?? 'uten bilde'}/${p.audio.join('+') || 'uten lyd'}`).join(' · ') +
        (dc.differentCodecs ? ' · ULIKE kodeker mellom delene' : ' · samme kodeker i delene'),
    );
    fixes.push(
      dc.differentCodecs
        ? 'skjøtene (reklamen) har ulike kodeker – direkte avspilling (hls.js) tåler det; i Jellyfin-veien kan ffmpeg stoppe ved en skjøt'
        : `skjøtene (${dc.count}) står urørt i listene, og Jellyfin-tuneren har «Ignore DTS» på`,
    );
  }
  return fail(
    `Strømmen har bilde (${info.video}) og lyd${decrypted ? ' etter dekryptering' : ''}.` +
      (fixes.length ? ` Skjold retter det som kan gi svart bilde: ${fixes.join(', og ')}.` : '') +
      ' Er bildet likevel svart, ligger feilen i omkodingen: se Logger › Varsler, ' +
      'og prøv Transkoding › Maskinvareakselerasjon = Av for å se om maskinvarekodingen er årsaken.',
  );
}

const hours = (secs: number) => (secs >= 3600 ? `${(secs / 3600).toFixed(1).replace('.', ',')} t` : `${Math.round(secs / 60)} min`);

function describeMissing(s: SegmentInfo): string {
  if (s.encrypted) return 'Segmentene er kryptert (DRM). De kan ikke spilles i Jellyfin.';
  return `Segmentene har ikke noe bildespor (bare ${s.audio.join(', ') || 'ukjent innhold'}). Det gir svart bilde med lyd.`;
}

type Media = ReturnType<typeof parseMediaPlaylist>;

/** De siste (opptil tre) delene mellom skjøtene: første segment i hver leses, så kodekene kan sammenlignes. */
export async function inspectParts(
  media: Media,
  key: Buffer | null,
  load: (url: string) => Promise<{ body: Buffer } | null>,
): Promise<NonNullable<StreamDiagnosis['discontinuity']>> {
  const byPart = new Map<number, Media['entries']>();
  for (const e of media.entries) byPart.set(e.part, [...(byPart.get(e.part) ?? []), e]);
  const parts: NonNullable<StreamDiagnosis['discontinuity']>['parts'] = [];
  for (const [index, entries] of [...byPart].slice(-3)) {
    const first = entries[0]!;
    const r = media.init ? null : await load(first.uri);
    let info: SegmentInfo = { format: 'ukjent', video: null, audio: [], encrypted: false };
    if (r) {
      info = inspectSegment(r.body);
      if (info.format === 'ukjent' && key && isPlainAes(first.key)) info = inspectSegment(decryptAes128(r.body, key, ivFor(first.key!, first.seq)));
    }
    parts.push({
      index,
      segments: entries.length,
      seconds: entries.reduce((n, e) => n + (e.duration || media.targetDuration || 0), 0),
      format: info.format,
      video: info.video,
      audio: info.audio,
    });
  }
  const read = parts.filter((p) => p.format !== 'ukjent');
  const sig = new Set(read.map((p) => `${p.video}|${[...p.audio].sort().join(',')}`));
  return { count: media.discontinuities, parts, differentCodecs: sig.size > 1 };
}
