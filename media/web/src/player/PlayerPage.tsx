import { localChannels } from '../api/localChannels';
import { lazy, Suspense } from 'react';
const Report = lazy(() => import('../pages/settings/MediaPlus').then(m => ({default:m.Report})));
import {trickplayStyle} from './Scrubber';
import {request as channelRequest} from '../api/client';
import type HlsType from 'hls.js';
import { useSound } from './useSound';
import { consumeQueue, useQueue } from './queue';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { imageUrl, mediaUrl } from '../api/client';
import { api } from '../api/endpoints';
import type { ItemDetail, ItemSummary, MediaSegment, PlaybackInfo, QualityId, SubtitleTrack } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { Spinner } from '../components/Feedback';
import { Icon } from '../components/Icon';
import { Modal } from '../components/Modal';
import { SubtitleSearchPanel, SubtitleUploadForm } from '../components/SubtitleTools';
import { clamp, episodeCode, formatClock, subtitleLabel } from '../utils/format';
import { episodeName } from '../utils/episodeTitle';
import { errorMessage, useInterval } from '../utils/hooks';
import { airplaySupported, castControls, castItem, castTime, chromecastSupported, endCastSession, isCasting, useCast } from './cast';
import { rememberedVersion } from '../utils/versions';
import { loadHls } from './hlsLoader';
import { buildDeviceProfile, isCellular, preferNativeHls, preferredQuality } from './deviceProfile';
import { NextEpisodeCard } from './NextEpisodeCard';
import { clientLog, getWebPrefs, setWebPrefs, STEP_DOWN, useWebPrefs } from '../utils/webPrefs';
import { subtitleStyle, cueLine, SUB_BG, SUB_SIZE } from '../pages/settings/subtitleStyle';
import { Scrubber } from './Scrubber';
import { PlaybackSettings, rateLabel } from './PlaybackSettings';
import { usePlayerHost, type PlayerSession } from './PlayerHost';
import { usePartySync } from '../party/usePartySync';
import { PartyChip } from '../party/PartyChip';
import { PartyReactionLayer } from '../party/PartyTalk';
import { Img } from '../components/Img';
import {
  activeSkipSegment,
  comfortPrefs,
  creditsRunToEnd,
  creditsSegment,
  rewindAfterPause,
  SKIP_WORD,
  skipModeFor,
} from './comfort';
import { playerTitleLinks, type TitleLink } from './titleLinks';
import { autoNextMode, noteAutoAdvance, noteUserInput, type AutoNextMode } from './autoNext';
import '../styles/miniplayer.css';

/** «settings» = Avspillingsinnstillinger (sliders), «more» = the ⋮ menu. */
type PanelKind = 'settings' | 'more';

const VOLUME_KEY = 'skjold.volume';
const METHOD_LABEL: Record<PlaybackInfo['method'], string> = {
  direct: 'Direkte avspilling',
  remux: 'Direkte strøm (remux)',
  transcode: 'Omkoding',
};
const HIDE_AFTER_MS = 3000;

/** Rendered by PlayerHostView (PlayerHost.tsx), keyed per item so the next episode starts from a clean slate. */
export function HostedPlayer({ session }: { session: PlayerSession }) {
  return <Player session={session} />;
}

interface StreamOptions {
  /** null: bare sammen med `resume` – serveren starter fra den lagrede posisjonen */
  startPosition: number | null;
  quality: QualityId;
  audioIndex?: number;
  subtitleId?: string | null;
  burn?: boolean;
  mediaSourceId?: string;
  /** Første start: serveren regner ut startposisjonen (docs/API.md «Playback»), så vi slipper å vente på elementet. */
  resume?: { rewind: number; party?: boolean };
  /** En feil vises først når dette er ferdig (elementet kan vise seg å være en serie som åpner neste episode). */
  gate?: Promise<unknown>;
}

/** Ligger `t` i det som allerede er bufret (da er spolingen umiddelbar)? */
function isBuffered(v: HTMLVideoElement, t: number): boolean {
  const b = v.buffered;
  for (let i = 0; i < b.length; i++) if (b.start(i) <= t && t < b.end(i) - 0.5) return true;
  return false;
}

/** Måling til «Vis avspillingsstatistikk» og klientloggen (performance.now()). */
interface Timing {
  open: number;
  answer?: number;
  firstFrame?: number;
  seekAt?: number;
  lastSeekMs?: number;
}

const secs = (ms: number) => `${(ms / 1000).toFixed(2).replace('.', ',')} s`;

function readVolume(): number {
  try {
    const v = parseFloat(localStorage.getItem(VOLUME_KEY) ?? '1');
    return isFinite(v) ? clamp(v, 0, 1) : 1;
  } catch {
    return 1;
  }
}

function Player({ session }: { session: PlayerSession }) {
  const itemId = session.itemId;
  const mini = session.mode === 'mini';
  const host = usePlayerHost();
  const { user, qualities, system, updatePreferences } = useAuth();
  const prefs = user?.preferences;
  // «Hopp over» og «Fortsett» (Innstillinger › Denne nettleseren › Avspilling) – med standardverdier mot en eldre server
  const comfort = useMemo(() => comfortPrefs(prefs), [prefs]);
  const navigate = useNavigate();
  /** Another item in this player (next episode, the room moved on) – stays full screen or mini. */
  const openItem = useCallback(
    (id: string, t?: number | null) => {
      host.open(id, { t: t ?? null, mode: session.mode, party: session.party });
      if (session.mode === 'full') navigate(`/play/${encodeURIComponent(id)}`, { replace: true });
    },
    [host, session.mode, session.party, navigate],
  );
  const partyRef = useRef<ReturnType<typeof usePartySync> | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const trackRef = useRef<HTMLTrackElement>(null);
  const hlsRef = useRef<HlsType | null>(null);

  const [item, setItem] = useState<ItemDetail | null>(null);
  const [info, setInfo] = useState<PlaybackInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadingStream, setLoadingStream] = useState(true);
  const cellular = useMemo(isCellular, []);
  const remote = !!system?.isRemote;
  // Skjold Web › Kvalitet: explicit browser choice, else («Auto») the account preference for home / away
  const webPrefs = useWebPrefs();
  const NEXT_COUNTDOWN = webPrefs.nextCountdown || 10;
  const [quality, setQuality] = useState<QualityId>(() => {
    const w = getWebPrefs();
    const pick = remote || cellular ? w.qualityAway : w.qualityHome;
    if (pick !== 'auto') return pick;
    const preferred = preferredQuality(prefs, remote);
    try {
      if (localStorage.getItem('media.autoBandwidth') === '1') {
        const connection = (navigator as Navigator & {connection?: {downlink?: number}}).connection;
        const speed = connection?.downlink || (Date.now() - Number(sessionStorage.getItem('media.measuredAt')) < 600000
          ? Number(sessionStorage.getItem('media.mbps')) : 0);
        if (speed > 0 && Number.isFinite(speed)) {
          const budget = Math.min(speed * .7, preferred === 'original' ? Infinity : Number(preferred.split('-')[1]));
          if (budget >= 25) return preferred;
          const choices: QualityId[] = ['1080p-20','1080p-8','1080p-4','720p-3','720p-2','720p-1.5','480p-1'];
          return choices.find(q => Number(q.split('-')[1]) <= budget) ?? '360p-0.5';
        }
      }
    } catch { /* Storage may be blocked. */ }
    return preferred;
  });
  const [subTracks, setSubTracks] = useState<SubtitleTrack[]>([]);
  const [subtitleId, setSubtitleId] = useState<string | null>(null);

  const [playing, setPlaying] = useState(false);
  const [waiting, setWaiting] = useState(true);
  const [time, setTime] = useState(0);
  const [mediaDuration, setMediaDuration] = useState(0);
  const [buffered, setBuffered] = useState(0);
  const [volume, setVolume] = useState(readVolume);
  const [muted, setMuted] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [pip, setPip] = useState(false);
  const [controls, setControls] = useState(true);
  const [panel, setPanel] = useState<PanelKind | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [nextDismissed, setNextDismissed] = useState(false);
  const [countdown, setCountdown] = useState<number | null>(null);
  /** Hva kortet «Neste episode» gjør, bestemt når det vises (null = kortet vises ikke). */
  const [nextMode, setNextMode] = useState<AutoNextMode | null>(null);
  const [scrubbing, setScrubbing] = useState(false);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [rate, setRate] = useState(1);
  const [prevEpisode, setPrevEpisode] = useState<ItemSummary | null>(null);
  /** «Hoppet over intro · Angre» (automatisk hopp, ~5 s) */
  const [undo, setUndo] = useState<{ text: string; run: () => void } | null>(null);
  /** Filmen (eller siste episode) er ferdig: «Hva nå?» */
  const [finished, setFinished] = useState(false);
  const [moreLikeThis, setMoreLikeThis] = useState<ItemSummary[]>([]);
  const panelRef = useRef<HTMLDivElement>(null);
  const swallowClickRef = useRef(false);

  const sessionRef = useRef<{ id: string; isHls: boolean } | null>(null);
  const requestRef = useRef(0);
  const startedRef = useRef(false);
  // Automatic fallback when the browser can't play what the server chose: 0 = normal, 1 = no direct play (HLS remux /
  // transcode), 2 = full transcode to H.264 / AAC. Each step is taken at most once per item, then the error is shown.
  const fallbackRef = useRef<0 | 1 | 2>(0);
  const autoRequestsRef = useRef<number[]>([]);
  const skippedRef = useRef(new Set<string>());
  const lastPosRef = useRef(0);
  const pendingStartRef = useRef<number | null>(null);
  const hideTimer = useRef<number | undefined>(undefined);
  const noticeTimer = useRef<number | undefined>(undefined);
  const undoTimer = useRef<number | undefined>(undefined);
  const pausedAtRef = useRef<number | null>(null);
  const offsetTimer = useRef<number | undefined>(undefined);
  const lastSubRef = useRef<string | null>(null);
  const timingRef = useRef<Timing>({ open: performance.now() });
  /** Flere trykk på ±10 s rett etter hverandre i en HLS-strøm blir én spoling (se seekBy). */
  const seekBurstRef = useRef<{ target: number; until: number; timer?: number } | null>(null);

  const duration = info?.duration || mediaDuration || 0;
  const segments: MediaSegment[] = info?.segments?.length ? info.segments : item?.segments ?? [];
  // The play queue («Spill neste», «Legg til i kø», «Spill alle», «Bland») goes before the show's next episode.
  const queue = useQueue();
  useEffect(() => consumeQueue(itemId), [itemId]);
  const queued = queue.find((x) => x.id !== itemId) ?? null;
  const next = session.channel ? null : queued ?? info?.nextEpisode ?? null;
  // Never render a subtitle client side when the server burned it into the picture.
  const activeSub = subTracks.find((t) => t.id === subtitleId && t.textBased && t.url && !(info?.subtitleBurnedIn && t.id === info.selectedSubtitleId)) ?? null;
  // Nettleseren tegner spor nummer to øverst. Valget følger bare denne avspillingen.
  const [reportOpen,setReport]=useState(false);
  const soundControls = useSound(videoRef);
  const extraRef = useRef<HTMLTrackElement>(null);
  const [extraId, setExtraId] = useState('');
  useEffect(() => setExtraId(''), [itemId, subtitleId]);
  const extraOptions = subTracks.filter(t => activeSub && t.id !== activeSub.id && t.textBased && t.url);
  const extra = extraOptions.find(t => t.id === extraId);
  const extraSrc = extra?.url ? mediaUrl(extra.url, { offsetMs: extra.offsetMs }) : null;
  const subSrc = activeSub ? mediaUrl(activeSub.url, { offsetMs: activeSub.offsetMs }) : null;
  const burned = !!info && (info.subtitleBurnedIn ?? subTracks.some((t) => t.id === info.selectedSubtitleId && !t.textBased));

  const showNotice = useCallback((text: string) => {
    setUndo(null);
    setNotice(text);
    clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => setNotice(null), 2800);
  }, []);
  /** Melding med «Angre» i fem sekunder (automatisk hopp over). */
  const showUndo = useCallback((text: string, run: () => void) => {
    setNotice(null);
    setUndo({ text, run });
    clearTimeout(undoTimer.current);
    undoTimer.current = window.setTimeout(() => setUndo(null), 5000);
  }, []);

  // ---------------------------------------------------------------- stream setup
  const startStream = useCallback(
    async (o: StreamOptions) => {
      const req = ++requestRef.current;
      setLoadingStream(true);
      setError(null);
      pendingStartRef.current = o.startPosition;
      try {
        const res = await api.playback(itemId, {
          mediaSourceId: o.mediaSourceId,
          quality: o.quality,
          startPosition: o.startPosition ?? undefined,
          resume: o.resume,
          audioIndex: o.audioIndex,
          subtitleId: o.subtitleId,
          burnSubtitles: o.burn || undefined,
          device: buildDeviceProfile(),
          noDirectPlay: fallbackRef.current >= 1 || undefined,
          forceTranscode: fallbackRef.current >= 2 || undefined,
        });
        if (req !== requestRef.current) {
          if (res.isHls) api.stopHls(res.sessionId).catch(() => undefined);
          return;
        }
        const prev = sessionRef.current;
        if (prev && prev.id !== res.sessionId && prev.isHls) api.stopHls(prev.id).catch(() => undefined);
        sessionRef.current = { id: res.sessionId, isHls: res.isHls };
        pendingStartRef.current = res.startPosition ?? o.startPosition;
        if (o.resume) lastPosRef.current = res.startPosition ?? o.startPosition ?? 0;
        timingRef.current.answer = performance.now();
        setSubTracks(res.subtitleTracks);
        setSubtitleId(res.selectedSubtitleId);
        setQuality(res.quality);
        setInfo(res);
      } catch (e) {
        if (o.gate) await o.gate.catch(() => undefined);
        if (req !== requestRef.current) return;
        setError(errorMessage(e));
        setLoadingStream(false);
      }
    },
    [itemId],
  );

  // Avspillingen og elementet hentes samtidig. Før ventet spilleren på elementet (for den lagrede posisjonen) og spurte
  // først så om avspilling – nå regner serveren ut startposisjonen (`resume`), og elementet gir bare tittel og plakat.
  useEffect(() => {
    let cancelled = false;
    timingRef.current = { open: performance.now() };
    const v = videoRef.current;
    if (!v || !preferNativeHls(v)) loadHls().catch(() => undefined);
    const gate = api
      .item(itemId)
      .then((it) => {
        if (cancelled) return;
        if (it.type === 'show' || it.type === 'season') {
          // Ikke en episode: glem avspillingssvaret (startStream stopper økten) og åpne neste episode
          requestRef.current++;
          if (it.nextUp) openItem(it.nextUp.id);
          else (setError('Fant ingen episode å spille av'), setLoadingStream(false));
          return;
        }
        setItem(it);
      })
      .catch((e) => clientLog.warn('kunne ikke hente elementet', errorMessage(e)));
    const sub = session.sub;
    // ?sub=off → explicitly no subtitles; ?sub=<id> → that track; absent → server picks from preferences.
    // «Versjon» valgt på detaljsiden (utils/versions.ts); finnes ikke kilden lenger, spiller serveren den første.
    // «Spol tilbake når du fortsetter» og ?t= regnes ut på serveren med samme regler som resumeStart (comfort.ts).
    void startStream({
      startPosition: session.t,
      resume: { rewind: comfort.resumeRewind, party: !!session.party },
      quality,
      subtitleId: sub === 'off' ? null : sub ?? undefined,
      mediaSourceId: rememberedVersion(itemId),
      gate,
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itemId]);

  // «Forrige»: the episode before this one in the same season (the API only gives the next one).
  useEffect(() => {
    if (item?.type !== 'episode' || !item.seasonId) return;
    const ac = new AbortController();
    api
      .children(item.seasonId, ac.signal)
      .then((list) => {
        const eps = list.filter((x) => x.type === 'episode').sort((a, b) => (a.episodeNumber ?? 0) - (b.episodeNumber ?? 0));
        const i = eps.findIndex((x) => x.id === item.id);
        setPrevEpisode(i > 0 ? eps[i - 1] : null);
      })
      .catch(() => undefined);
    return () => ac.abort();
  }, [item?.id, item?.type, item?.seasonId]);

  // Attach the source whenever PlaybackInfo changes.
  useEffect(() => {
    const video = videoRef.current;
    if (!info || !video) return;
    let disposed = false;
    const url = mediaUrl(info.url)!;
    const start = info.startPosition || 0;

    const tryPlay = () => {
      video.play().then(
        () => setAutoplayBlocked(false),
        (err: DOMException) => {
          if (!disposed && err.name === 'NotAllowedError') setAutoplayBlocked(true);
        },
      );
    };

    (async () => {
      if (info.isHls && !preferNativeHls(video)) {
        const Hls = await loadHls();
        if (disposed) return;
        if (Hls.isSupported()) {
          let mediaRecovered = false;
          let netRetries = 0;
          const hls = new Hls({
            startPosition: start,
            enableWebVTT: false,
            enableIMSC1: false,
            enableCEA708Captions: false,
            backBufferLength: 90,
            maxBufferLength: 30,
            // The server starts / restarts ffmpeg for a segment (seconds on a NAS) – hls.js' 10 s first-byte timeout
            // aborted those requests and asked again in a loop. A failing segment (5xx) is retried twice, not six times.
            fragLoadPolicy: {
              default: {
                maxTimeToFirstByteMs: 60_000,
                maxLoadTimeMs: 180_000,
                timeoutRetry: { maxNumRetry: 2, retryDelayMs: 0, maxRetryDelayMs: 0 },
                errorRetry: { maxNumRetry: 2, retryDelayMs: 1000, maxRetryDelayMs: 4000 },
              },
            },
          });
          hlsRef.current = hls;
          hls.on(Hls.Events.ERROR, (_e, data) => {
            if (!data.fatal || disposed) return;
            const code = (data.response as { code?: number } | undefined)?.code ?? 0;
            clientLog.warn('hls.js', data.type, data.details, code || '');
            if (data.type === Hls.ErrorTypes.MEDIA_ERROR && !mediaRecovered) {
              mediaRecovered = true;
              hls.recoverMediaError();
            } else if (data.type === Hls.ErrorTypes.NETWORK_ERROR && code < 500 && netRetries < 3) {
              // Connection trouble: try again from the current position. A 5xx means the server's encoder failed.
              netRetries++;
              window.setTimeout(() => !disposed && hls.startLoad(lastPosRef.current), 1000 * netRetries);
            } else if (!fallBack(code >= 500 ? 'Omkodingen feilet – prøver enklere omkoding' : 'Nettleseren kan ikke spille strømmen – omkoder')) {
              setError(code >= 500 ? 'Omkodingen feilet på serveren (se serverloggen)' : `Avspillingen stoppet (${data.details})`);
            }
          });
          hls.on(Hls.Events.MANIFEST_PARSED, () => {
            setLoadingStream(false);
            tryPlay();
          });
          hls.attachMedia(video);
          hls.loadSource(url);
          return;
        }
      }
      // Direct file or native HLS (Safari / iOS).
      const onMeta = () => {
        if (start > 0 && Math.abs(video.currentTime - start) > 1) video.currentTime = start;
        setLoadingStream(false);
        tryPlay();
      };
      video.addEventListener('loadedmetadata', onMeta, { once: true });
      // #t=: nettleseren (også Safaris innebygde HLS) begynner å hente ved startposisjonen i stedet for ved 0 og så
      // spole – en omkoding startes da én gang, ikke to. onMeta spoler fortsatt hvis nettleseren ikke støtter det.
      video.src = start > 0 ? `${url}#t=${start.toFixed(1)}` : url;
      video.load();
    })();

    return () => {
      disposed = true;
      hlsRef.current?.destroy();
      hlsRef.current = null;
      video.removeAttribute('src');
      video.load();
    };
  }, [info]);

  const restart = useCallback(
    (patch: Partial<StreamOptions>) => {
      const pos = lastPosRef.current;
      void startStream({
        startPosition: pos,
        quality: patch.quality ?? quality,
        audioIndex: patch.audioIndex ?? info?.selectedAudioIndex ?? undefined,
        subtitleId: patch.subtitleId !== undefined ? patch.subtitleId : subtitleId,
        burn: patch.burn ?? burned,
        mediaSourceId: info?.mediaSourceId,
      });
    },
    [startStream, quality, info, subtitleId, burned],
  );

  /**
   * The browser failed on the current answer: ask the server once for HLS instead of the direct file, and once for a
   * full transcode (H.264 / AAC) instead of a remux. Returns false when there is nothing left to try – show the error.
   * Never more than 4 automatic /playback calls in 20 s (no loop, whatever the browser reports).
   */
  const fallBack = useCallback(
    (notice: string): boolean => {
      if (!info) return false;
      const stage = fallbackRef.current;
      const next: 1 | 2 | null = info.method === 'direct' && stage < 1 ? 1 : stage < 2 ? 2 : null;
      if (!next) return false;
      const t = Date.now();
      autoRequestsRef.current = [...autoRequestsRef.current.filter((x) => t - x < 20_000), t];
      if (autoRequestsRef.current.length > 4) return false;
      fallbackRef.current = next;
      clientLog.warn('avspilling feilet', info.method, '→', next === 1 ? 'uten direkteavspilling' : 'full omkoding');
      showNotice(notice);
      restart({});
      return true;
    },
    [info, restart, showNotice],
  );

  // Black picture / no sound: time runs but the browser decodes no video (a codec MSE claims but can't decode), or – in
  // Chrome, which plays an MKV whose audio codec it lacks without a word – no audio from a file that has audio → fall back.
  useEffect(() => {
    if (!info || !playing) return;
    const t = window.setTimeout(() => {
      const v = videoRef.current as (HTMLVideoElement & { webkitAudioDecodedByteCount?: number }) | null;
      if (!v || v.paused || v.currentTime <= 0 || v.readyState < 2) return;
      if (v.videoWidth === 0) {
        if (!fallBack('Ingen video fra strømmen – omkoder')) setError('Nettleseren viser ikke noe bilde fra denne videoen');
      } else if (info.audioTracks.length > 0 && v.webkitAudioDecodedByteCount === 0 && !v.muted) {
        clientLog.warn('ingen lyd dekodet', info.method);
        fallBack('Ingen lyd fra filen – omkoder lyden');
      }
    }, 5000);
    return () => window.clearTimeout(t);
  }, [info, playing, fallBack]);

  // ---------------------------------------------------------------- progress reporting
  // «stop» is reported once per playback: at the end, on ■ / closing the tab – never when the player is minimised.
  const stoppedRef = useRef(false);
  const report = useCallback(
    (event?: 'start' | 'progress' | 'stop', keepalive = false) => {
      const s = sessionRef.current;
      const v = videoRef.current;
      if (!s) return;
      if (event === 'stop') {
        if (stoppedRef.current) return;
        stoppedRef.current = true;
      } else if (stoppedRef.current) return;
      api
        .progress({ itemId, sessionId: s.id, position: lastPosRef.current, paused: event === 'stop' ? true : v?.paused ?? true, event }, keepalive)
        .then((r) => {
          // An admin pressed «Stopp» on Aktivitet / Dashbord
          const res = r as { stopped?: boolean; message?: string } | undefined;
          if (res?.stopped) {
            videoRef.current?.pause();
            setError(res.message ?? 'Avspillingen ble stoppet av administratoren');
          }
        })
        .catch(() => undefined);
    },
    [itemId],
  );

  useInterval(() => report('progress'), playing ? 10_000 : null);

  useEffect(() => {
    const onHide = () => {
      report('stop', true);
      const s = sessionRef.current;
      if (s?.isHls) api.stopHls(s.id, true).catch(() => undefined);
    };
    window.addEventListener('pagehide', onHide);
    return () => {
      window.removeEventListener('pagehide', onHide);
      onHide();
      sessionRef.current = null;
      requestRef.current++;
    };
  }, [report]);

  // ---------------------------------------------------------------- subtitles
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    const apply = () => {
      const mine = trackRef.current?.track;
      for (const tt of Array.from(v.textTracks)) tt.mode = tt === mine || tt === extraRef.current?.track ? 'showing' : 'disabled';
    };
    apply();
    const el = trackRef.current;
    const second = extraRef.current;
    const placeExtra = () => {
      for (const cue of Array.from(second?.track.cues ?? [])) {
        if ('line' in cue) (cue as VTTCue).line = webPrefs.subtitlePosition === 'top' ? -5 : 1;
      }
    };
    placeExtra();
    second?.addEventListener('load', placeExtra);
    el?.addEventListener('load', apply);
    v.textTracks.addEventListener('addtrack', apply);
    return () => {
      second?.removeEventListener('load', placeExtra);
      el?.removeEventListener('load', apply);
      v.textTracks.removeEventListener('addtrack', apply);
    };
  }, [subSrc, extraSrc, webPrefs.subtitlePosition]);

  const showControls = controls || !playing || !!panel || scrubbing || !!error;

  // Lift cues above the control bar while it is visible.
  useEffect(() => {
    const track = trackRef.current?.track;
    if (!track) return;
    const place = () => {
      const cues = track.cues;
      if (!cues) return;
      for (const c of Array.from(cues)) {
        const vc = c as VTTCue;
        if ('line' in vc) vc.line = cueLine(webPrefs.subtitlePosition, showControls);
      }
    };
    place();
    const el = trackRef.current;
    el?.addEventListener('load', place);
    return () => el?.removeEventListener('load', place);
  }, [showControls, subSrc, webPrefs.subtitlePosition]);

  // ---------------------------------------------------------------- «Juster automatisk på tregt nett»
  const stallsRef = useRef<number[]>([]);
  const lastStepRef = useRef(0);
  const onStall = () => {
    setWaiting(true);
    const v = videoRef.current;
    if (!webPrefs.autoAdjustSlow || !v || v.seeking || !startedRef.current || scrubbing) return;
    const t = Date.now();
    stallsRef.current = [...stallsRef.current.filter((x) => t - x < 60_000), t];
    const next = STEP_DOWN[quality];
    if (stallsRef.current.length >= 3 && next && t - lastStepRef.current > 30_000) {
      lastStepRef.current = t;
      stallsRef.current = [];
      clientLog.info('tregt nett – går ned til', next);
      setQuality(next);
      showNotice(`Tregt nett – bytter til ${qualities.find((q) => q.id === next)?.label ?? next}`);
      restart({ quality: next });
    }
  };

  // ---------------------------------------------------------------- «Vis avspillingsstatistikk»
  const [stats, setStats] = useState<Record<string, string> | null>(null);
  useInterval(() => {
    const v = videoRef.current;
    if (!v || !info) return;
    const q = v.getVideoPlaybackQuality?.();
    let ahead = 0;
    for (let i = 0; i < v.buffered.length; i++) if (v.buffered.start(i) <= v.currentTime && v.buffered.end(i) >= v.currentTime) ahead = v.buffered.end(i) - v.currentTime;
    const bw = (hlsRef.current as unknown as { bandwidthEstimate?: number } | null)?.bandwidthEstimate;
    setStats({
      Metode: { direct: 'Direkte', remux: 'Remuks', transcode: 'Transkoding' }[info.method] ?? info.method,
      Kvalitet: qualities.find((x) => x.id === quality)?.label ?? quality,
      Oppløsning: v.videoWidth ? `${v.videoWidth}×${v.videoHeight}` : '–',
      Buffer: `${ahead.toFixed(1)} s`,
      Båndbredde: bw ? `${(bw / 1e6).toFixed(1)} Mbps` : '–',
      'Tapte bilder': q ? `${q.droppedVideoFrames} / ${q.totalVideoFrames}` : '–',
      Spiller: hlsRef.current ? 'hls.js' : info.isHls ? 'Innebygd HLS' : 'Direkte fil',
      // Fra spilleren åpnet til første bilde (i parentes: da serveren svarte), og siste spoling til bildet var tilbake
      Oppstart: timingRef.current.firstFrame
        ? `${secs(timingRef.current.firstFrame - timingRef.current.open)}${timingRef.current.answer ? ` (server ${secs(timingRef.current.answer - timingRef.current.open)})` : ''}`
        : '–',
      Spoling: timingRef.current.lastSeekMs !== undefined ? secs(timingRef.current.lastSeekMs) : '–',
      Økt: info.sessionId.slice(0, 8),
      ...(info.transcodeReasons?.length ? { Årsak: info.transcodeReasons.join(', ') } : {}),
    });
  }, webPrefs.showStats ? 1000 : null);

  if (subtitleId) lastSubRef.current = subtitleId;

  const selectSubtitle = (id: string | null) => {
    const t = subTracks.find((x) => x.id === id);
    const needsBurn = !!t && !t.textBased;
    setSubtitleId(id);
    if (needsBurn || burned) restart({ subtitleId: id, burn: needsBurn });
  };

  const changeOffset = (nextMs: number) => {
    if (!activeSub) return;
    const value = clamp(Math.round(nextMs / 100) * 100, -600_000, 600_000);
    const id = activeSub.id;
    setSubTracks((ts) => ts.map((t) => (t.id === id ? { ...t, offsetMs: value } : t)));
    clearTimeout(offsetTimer.current);
    offsetTimer.current = window.setTimeout(() => {
      api.patchSubtitle(id, { offsetMs: value }).catch(() => showNotice('Kunne ikke lagre forskyvningen'));
    }, 700);
  };

  // ---------------------------------------------------------------- controls
  const poke = useCallback(() => {
    setControls(true);
    clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => setControls(false), HIDE_AFTER_MS);
  }, []);

  useEffect(() => () => {
    clearTimeout(hideTimer.current);
    clearTimeout(noticeTimer.current);
    clearTimeout(undoTimer.current);
    clearTimeout(offsetTimer.current);
    clearTimeout(seekBurstRef.current?.timer);
  }, []);

  const togglePlay = useCallback(() => {
    if (isCasting()) return castControls.playPause();
    const v = videoRef.current;
    if (!v) return;
    if (partyRef.current?.beforeToggle()) return;
    if (v.paused || v.ended) v.play().catch(() => undefined);
    else v.pause();
  }, []);

  const seek = useCallback(
    (t: number, fromBurst = false) => {
      if (isCasting()) return castControls.seek(Math.max(0, t));
      const v = videoRef.current;
      if (!v) return;
      if (!fromBurst && seekBurstRef.current) {
        clearTimeout(seekBurstRef.current.timer);
        seekBurstRef.current = null;
      }
      const target = clamp(t, 0, Math.max(0, duration - 0.5));
      if (partyRef.current?.beforeSeek(target)) return;
      v.currentTime = target;
      lastPosRef.current = target;
      setTime(target);
    },
    [duration],
  );
  /**
   * ±10 / +30 s. Første trykk spoler med en gang. Flere trykk rett etter hverandre til et sted som ikke er bufret i en
   * HLS-strøm samles: tidslinjen flytter seg for hvert trykk, men spilleren spoler først når trykkene stopper (300 ms).
   * Ellers ba hvert trykk serveren om et nytt segment – og en omkoding startet på nytt for hvert av dem.
   */
  const seekBy = (d: number) => {
    if (isCasting()) return seek(castTime() + d);
    const v = videoRef.current;
    if (!v) return;
    const now = performance.now();
    const burst = seekBurstRef.current && seekBurstRef.current.until > now ? seekBurstRef.current : null;
    const target = clamp((burst ? burst.target : v.currentTime) + d, 0, Math.max(0, duration - 0.5));
    if (!burst || !sessionRef.current?.isHls || isBuffered(v, target)) {
      if (burst) clearTimeout(burst.timer);
      seek(target, true);
      seekBurstRef.current = { target, until: now + 600 };
      return;
    }
    clearTimeout(burst.timer);
    burst.target = target;
    burst.until = now + 600;
    lastPosRef.current = target;
    setTime(target);
    burst.timer = window.setTimeout(() => {
      burst.timer = undefined;
      seek(target, true);
    }, 300);
  };

  const setVol = (v: number) => {
    const video = videoRef.current;
    const value = clamp(v, 0, 1);
    if (video) {
      video.volume = value;
      video.muted = value === 0;
    }
    try {
      localStorage.setItem(VOLUME_KEY, String(value));
    } catch {
      /* ignore */
    }
  };
  const toggleMute = () => {
    const v = videoRef.current;
    if (v) v.muted = !v.muted;
  };

  useEffect(() => {
    if (videoRef.current) videoRef.current.volume = volume;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Avspillingshastighet: defaultPlaybackRate survives a reloaded source (quality / audio switch).
  const changeRate = (r: number) => {
    const v = videoRef.current;
    if (v) {
      v.defaultPlaybackRate = r;
      v.playbackRate = r;
    }
    setRate(r);
    showNotice(`Hastighet ${rateLabel(r)}`);
  };

  const toggleFullscreen = useCallback(() => {
    const el = containerRef.current;
    const v = videoRef.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
    if (document.fullscreenElement) document.exitFullscreen().catch(() => undefined);
    else if (el?.requestFullscreen) el.requestFullscreen().catch(() => undefined);
    else v?.webkitEnterFullscreen?.();
  }, []);

  useEffect(() => {
    const on = () => setFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', on);
    return () => document.removeEventListener('fullscreenchange', on);
  }, []);

  const pipSupported = typeof document !== 'undefined' && 'pictureInPictureEnabled' in document && document.pictureInPictureEnabled;

  // ---------------------------------------------------------------- casting (Chromecast / AirPlay)
  const cast = useCast();
  const canChromecast = useMemo(chromecastSupported, []);
  const canAirplay = useMemo(airplaySupported, []);
  const casting = cast.state === 'connected' && !!cast.itemId;
  const startCasting = useCallback(async () => {
    if (!item) return;
    videoRef.current?.pause();
    const ok = await castItem(item, lastPosRef.current, subtitleId);
    if (!ok && cast.state === 'connected') showNotice('Kunne ikke spille av på TV-en');
  }, [item, subtitleId, cast.state, showNotice]);
  // A device was picked elsewhere (top bar) while the player is open → hand this item over.
  useEffect(() => {
    if (cast.state === 'connected' && !cast.itemId && item) void startCasting();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cast.state, cast.itemId, item?.id]);
  useEffect(() => {
    if (casting) videoRef.current?.pause();
  }, [casting]);

  // ---------------------------------------------------------------- «Se sammen»
  const partySync = usePartySync({
    code: session.party,
    itemId,
    videoRef,
    ready: !!info && !loadingStream && !error,
    casting,
    notice: showNotice,
    openItem: (id, t) => openItem(id, t),
    onGone: (reason) => {
      showNotice(reason);
      host.setParty(null);
    },
  });
  partyRef.current = session.party ? partySync : null;
  const follower = partySync.follower;
  const showAirplayPicker = () => {
    const v = videoRef.current as (HTMLVideoElement & { webkitShowPlaybackTargetPicker?: () => void }) | null;
    v?.webkitShowPlaybackTargetPicker?.();
  };
  const togglePip = async () => {
    const v = videoRef.current;
    if (!v) return;
    try {
      if (document.pictureInPictureElement) await document.exitPictureInPicture();
      else await v.requestPictureInPicture();
    } catch {
      showNotice('Bilde-i-bilde er ikke tilgjengelig');
    }
  };

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    const enter = () => setPip(true);
    const leave = () => setPip(false);
    v.addEventListener('enterpictureinpicture', enter);
    v.addEventListener('leavepictureinpicture', leave);
    return () => {
      v.removeEventListener('enterpictureinpicture', enter);
      v.removeEventListener('leavepictureinpicture', leave);
    };
  }, []);

  const exit = useCallback(() => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => undefined);
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
    if (idx > 0) navigate(-1);
    else navigate(item?.type === 'episode' && item.showId ? `/item/${encodeURIComponent(item.showId)}` : `/item/${encodeURIComponent(itemId)}`, { replace: true });
  }, [navigate, item, itemId]);

  // In a «Se sammen» room the host moves the whole room; members follow the host and have no next / previous.
  const goNext = useCallback(() => {
    if (!next || partySync.follower) return;
    if (partySync.active && partySync.isHost) void partySync.announceItem(next.id);
    else openItem(next.id);
  }, [openItem, next, partySync]);

  const goPrev = useCallback(() => {
    if (!prevEpisode || partySync.follower) return;
    if (partySync.active && partySync.isHost) void partySync.announceItem(prevEpisode.id);
    else openItem(prevEpisode.id);
  }, [openItem, prevEpisode, partySync]);

  /** «Stopp»: stop and close the player (the unmount reports the position and ends the session). */
  const stopPlayback = useCallback(() => {
    if (isCasting()) endCastSession();
    videoRef.current?.pause();
    if (session.mode === 'full') exit();
    host.close();
  }, [exit, host, session.mode]);

  /** Mini player → full screen again (same <video>, nothing restarts). */
  const expand = useCallback(() => navigate(`/play/${encodeURIComponent(itemId)}`), [navigate, itemId]);

  // Clicking anywhere outside an open panel closes it (and that click does nothing else).
  useEffect(() => {
    if (!panel) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Element | null;
      if (!t || panelRef.current?.contains(t) || t.closest(`[data-panel-toggle="${panel}"]`)) return;
      setPanel(null);
      if (t.closest('.player__click')) swallowClickRef.current = true;
    };
    document.addEventListener('pointerdown', onDown, true);
    return () => document.removeEventListener('pointerdown', onDown, true);
  }, [panel]);

  // ---------------------------------------------------------------- segments & next episode
  // «Se sammen»: den som følger verten hopper aldri over av seg selv – vertens hopp flytter rommet. I et rom der alle
  // kan styre, vises knappene også for de andre.
  const canSkip = !follower || !!partySync.room?.canControl;
  const skipSeg = activeSkipSegment(segments, time, comfort);
  const skipMode = skipSeg ? skipModeFor(skipSeg.type, comfort) : 'off';

  // «Automatisk»: hopp over intro / sammendrag / reklame med «Angre» i fem sekunder.
  useEffect(() => {
    if (!skipSeg || skipMode !== 'auto' || follower || scrubbing || skippedRef.current.has(skipSeg.id)) return;
    skippedRef.current.add(skipSeg.id);
    const from = Math.max(skipSeg.start, lastPosRef.current);
    seek(skipSeg.end);
    showUndo(`Hoppet over ${SKIP_WORD[skipSeg.type] ?? ''}`, () => {
      setUndo(null);
      seek(from);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [skipSeg?.id, skipMode]);

  const skipSegment = () => {
    if (!skipSeg) return;
    skippedRef.current.add(skipSeg.id);
    seek(skipSeg.end);
  };

  const credits = creditsSegment(segments);
  const creditsMode = session.channel ? 'off' : comfort.skipCredits;
  const inCredits = !!credits && time >= credits.start;
  const creditsPlaying = !!credits && time > 0 && time >= credits.start && time < credits.end - 0.5;
  const nearEnd = duration > 60 && duration - time <= 30;
  // Rulletekst «Av»: neste-episode-kortet kommer først de siste 30 sekundene.
  const showNext = !!next && !nextDismissed && !error && !finished && time > 0 && ((inCredits && creditsMode !== 'off') || nearEnd);
  const autoNext = prefs?.autoPlayNext !== false && !follower;
  /** Nedtelling, bare «Spill av neste» (etter AUTO_NEXT_LIMIT episoder på rad av seg selv) eller av – se autoNext.ts. */
  const liveNextMode = () => autoNextMode({ autoPlayNext: prefs?.autoPlayNext !== false, follower });
  // «Hopp over rulletekst» for filmer og siste episode (ellers er neste-episode-kortet knappen).
  const creditsPill = !!credits && !next && creditsPlaying && canSkip && !finished && (creditsMode === 'ask' || skippedRef.current.has(credits.id) || follower);

  /** Ferdig med tittelen: meld «stop» (merkes som sett) og vis «Hva nå?» – eller lukk spilleren. */
  const finish = useCallback(
    (showEnd: boolean) => {
      videoRef.current?.pause();
      lastPosRef.current = Math.max(lastPosRef.current, duration);
      report('stop');
      if (showEnd && !mini) setFinished(true);
      else stopPlayback();
    },
    [duration, report, mini, stopPlayback],
  );

  /** Neste episode av seg selv (nedtellingen nådde 0, eller rulletekst «Automatisk»): teller med i autoNext.ts. */
  const autoAdvance = useCallback(() => {
    if (!next || follower) return;
    noteAutoAdvance(next.id);
    goNext();
  }, [next, follower, goNext]);

  /** «Spill av nå» / «Spill av neste»: brukeren valgte selv. */
  const playNextNow = () => {
    noteUserInput();
    goNext();
  };

  const skipCredits = () => {
    if (!credits) return;
    skippedRef.current.add(credits.id);
    if (creditsRunToEnd(credits, duration)) finish(true);
    else seek(credits.end);
  };

  // Rulletekst «Automatisk»: episoder går rett til neste (eller til kortet når neste ikke starter av seg selv); filmer
  // og siste episode slutter. Kommer det en scene etter rulleteksten, hopper vi bare til den.
  useEffect(() => {
    if (!creditsPlaying || !credits || creditsMode !== 'auto' || follower || scrubbing || skippedRef.current.has(credits.id)) return;
    skippedRef.current.add(credits.id);
    if (!creditsRunToEnd(credits, duration)) {
      const from = Math.max(credits.start, lastPosRef.current);
      seek(credits.end);
      showUndo('Hoppet over rulletekst', () => {
        setUndo(null);
        seek(from);
      });
    } else if (next && liveNextMode() === 'countdown') autoAdvance();
    // Etter tre på rad (eller valget er av): til slutten, der kortet venter på «Spill av neste».
    else if (next) seek(duration);
    else finish(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [creditsPlaying, credits?.id, creditsMode]);

  // Kortet bestemmer seg når det kommer: et klikk mens «Spill av neste» står fremme starter ikke en nedtelling.
  useEffect(() => {
    const m = showNext ? liveNextMode() : null;
    setNextMode(m);
    setCountdown(m === 'countdown' ? NEXT_COUNTDOWN : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showNext, autoNext]);

  useInterval(() => setCountdown((c) => (c == null ? c : c - 1)), countdown != null && countdown > 0 && playing && !panel ? 1000 : null);

  useEffect(() => {
    if (countdown != null && countdown <= 0) autoAdvance();
  }, [countdown, autoAdvance]);

  // «Hva nå?»: noen titler som ligner (for en episode: serien).
  useEffect(() => {
    if (!finished || !item) return;
    const ac = new AbortController();
    api
      .similar(item.type === 'episode' && item.showId ? item.showId : item.id, ac.signal)
      .then((list) => setMoreLikeThis(list.slice(0, 4)))
      .catch(() => undefined);
    return () => ac.abort();
  }, [finished, item]);

  const watchAgain = () => {
    setFinished(false);
    skippedRef.current.clear();
    seek(0);
    videoRef.current?.play().catch(() => undefined);
  };
  const openDetail = (id: string) => {
    host.close();
    navigate(`/item/${encodeURIComponent(id)}`, { replace: session.mode === 'full' });
  };

  // ---------------------------------------------------------------- media session
  useEffect(() => {
    if (!item || !('mediaSession' in navigator)) return;
    const art = imageUrl(item.thumbUrl ?? item.backdropUrl ?? item.posterUrl, 512);
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: item.title,
        artist: item.type === 'episode' ? [item.showTitle, episodeCode(item)].filter(Boolean).join(' · ') : item.year ? String(item.year) : '',
        artwork: art ? [{ src: art, sizes: '512x288' }] : [],
      });
      // Medietaster og hodetelefoner er også noe brukeren gjør («Neste episode»-telleren nullstilles).
      const user = (fn: () => void) => () => {
        noteUserInput();
        fn();
      };
      navigator.mediaSession.setActionHandler('seekbackward', user(() => seekBy(-10)));
      navigator.mediaSession.setActionHandler('seekforward', user(() => seekBy(10)));
      navigator.mediaSession.setActionHandler('nexttrack', next ? user(goNext) : null);
      navigator.mediaSession.setActionHandler('previoustrack', prevEpisode ? user(goPrev) : null);
    } catch {
      /* unsupported action */
    }
    return () => {
      try {
        navigator.mediaSession.metadata = null;
        navigator.mediaSession.setActionHandler('seekbackward', null);
        navigator.mediaSession.setActionHandler('seekforward', null);
        navigator.mediaSession.setActionHandler('nexttrack', null);
        navigator.mediaSession.setActionHandler('previoustrack', null);
      } catch {
        /* ignore */
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item, next, prevEpisode]);

  // ---------------------------------------------------------------- keyboard
  const keyHandler = useRef<(e: KeyboardEvent) => void>(() => undefined);
  keyHandler.current = (e: KeyboardEvent) => {
    // The mini player leaves the keyboard to the page (its buttons work with Tab / Enter as usual).
    if (mini) return;
    if (document.body.classList.contains('has-modal')) return;
    if (finished) return; // kortet har egne knapper (Tab / Enter / mellomrom)
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target as HTMLElement | null;
    const inField = !!t && ((t.tagName === 'INPUT' && (t as HTMLInputElement).type !== 'range') || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT');
    // Esc still closes the settings panel from one of its dropdowns / the checkbox.
    if (inField && !(panel && e.key === 'Escape')) return;
    if (panel && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', ' ', 'Tab'].includes(e.key)) {
      poke();
      return; // spatial nav / native buttons inside the panel
    }
    switch (e.key) {
      case ' ':
      case 'k':
      case 'MediaPlayPause':
        togglePlay();
        break;
      case 'ArrowLeft':
      case 'j':
        seekBy(-10);
        break;
      case 'ArrowRight':
      case 'l':
        seekBy(10);
        break;
      case 'ArrowUp':
        setVol((videoRef.current?.volume ?? 1) + 0.05);
        break;
      case 'ArrowDown':
        setVol((videoRef.current?.volume ?? 1) - 0.05);
        break;
      case 'f':
        toggleFullscreen();
        break;
      case 'm':
        toggleMute();
        break;
      case 's':
        if (skipSeg) skipSegment();
        else if (creditsPill) skipCredits();
        else if (showNext) goNext();
        else return;
        break;
      case 'c':
        selectSubtitle(subtitleId ? null : lastSubRef.current ?? subTracks.find((x) => x.textBased)?.id ?? null);
        break;
      case 'N':
        if (next) goNext();
        break;
      case 'P':
        if (prevEpisode) goPrev();
        break;
      case 'Escape':
        if (document.querySelector('.pchip__panel')) return; // the «Se sammen» chip closes itself first
        if (panel) setPanel(null);
        else if (!document.fullscreenElement) exit();
        break;
      default:
        return;
    }
    e.preventDefault();
    e.stopPropagation();
    poke();
  };
  useEffect(() => {
    const on = (e: KeyboardEvent) => keyHandler.current(e);
    window.addEventListener('keydown', on, true);
    return () => window.removeEventListener('keydown', on, true);
  }, []);

  useEffect(() => {
    if (mini) return;
    document.body.classList.add('is-player');
    return () => document.body.classList.remove('is-player');
  }, [mini]);
  // Shrinking to the mini player: close panels, leave full screen, and save the position right away (also when a link
  // in the title opens the series or the episode).
  useEffect(() => {
    if (!mini) return;
    setPanel(null);
    if (document.fullscreenElement) document.exitFullscreen().catch(() => undefined);
    if (startedRef.current && pendingStartRef.current == null && !videoRef.current?.ended) report('progress');
    // eslint-disable-next-line react-hooks/exhaustive-deps -- bare når spilleren krymper, ikke når `report` lages på nytt
  }, [mini]);

  // ---------------------------------------------------------------- video events
  const onTimeUpdate = () => {
    const v = videoRef.current;
    if (!v) return;
    const pending = pendingStartRef.current;
    if (pending != null) {
      // Ignore transient 0-positions while a (re)loaded stream seeks to its start position.
      if (Math.abs(v.currentTime - pending) > 5) return;
      pendingStartRef.current = null;
    }
    // Spoling som venter på flere trykk (seekBy): tidslinjen viser målet
    if (seekBurstRef.current?.timer !== undefined) return;
    lastPosRef.current = v.currentTime;
    setTime(v.currentTime);
    updateBuffered();
  };
  /** Tid fra spolingen startet til bildet er der igjen (statistikken «Spoling»). */
  const noteSeekDone = () => {
    const tm = timingRef.current;
    if (tm.seekAt === undefined) return;
    tm.lastSeekMs = performance.now() - tm.seekAt;
    tm.seekAt = undefined;
  };
  const updateBuffered = () => {
    const v = videoRef.current;
    if (!v) return;
    const b = v.buffered;
    let end = 0;
    for (let i = 0; i < b.length; i++) if (b.start(i) <= v.currentTime + 1 && b.end(i) >= v.currentTime) end = b.end(i);
    setBuffered(end);
  };
  const onPlaying = () => {
    const v = videoRef.current;
    if (v && v.playbackRate !== rate) v.playbackRate = rate;
    const tm = timingRef.current;
    if (tm.firstFrame === undefined) {
      tm.firstFrame = performance.now();
      clientLog.info('første bilde etter', Math.round(tm.firstFrame - tm.open), 'ms', '(serveren svarte etter', tm.answer ? Math.round(tm.answer - tm.open) : '?', 'ms)', info?.method ?? '');
    }
    noteSeekDone();
    setPlaying(true);
    setWaiting(false);
    setLoadingStream(false);
    if (!startedRef.current || stoppedRef.current) {
      startedRef.current = true;
      stoppedRef.current = false;
      report('start');
    }
    poke();
  };
  const onPause = () => {
    setPlaying(false);
    if (startedRef.current && !videoRef.current?.ended) pausedAtRef.current = Date.now();
    if (startedRef.current && pendingStartRef.current == null && !videoRef.current?.ended) report('progress');
  };
  /** «Spol tilbake når du fortsetter»: etter mer enn 10 minutters pause starter vi litt før (ikke i «Se sammen»). */
  const onPlay = () => {
    setPlaying(true);
    const at = pausedAtRef.current;
    pausedAtRef.current = null;
    const v = videoRef.current;
    if (at == null || !v || partySync.active || casting) return;
    const to = rewindAfterPause(v.currentTime, Date.now() - at, comfort.resumeRewind);
    if (to != null && to < v.currentTime) {
      seek(to);
      showNotice(`Spolte ${comfort.resumeRewind} sekunder tilbake`);
    }
  };
  const channelAbort = useRef<AbortController | null>(null);
  useEffect(() => () => channelAbort.current?.abort(), [session.nonce]);
  const onEnded = () => {
    setPlaying(false);
    report('stop');
    if (session.channel && !session.party) {
      const channel = session.channel;
      channelAbort.current?.abort();
      const controller = channelAbort.current = new AbortController();
      const schedule = channel.startsWith('local-')
        ? Promise.resolve().then(() => localChannels(user?.id).list())
        : channelRequest<{ id: string; order: string[] }[]>('/api/me/channels', { signal: controller.signal });
      schedule.then(rows => {
        if (controller.signal.aborted) return;
        const order = rows.find(row => row.id === channel)?.order ?? [];
        const id = order[(order.indexOf(itemId) + 1) % order.length];
        if (!id) return stopPlayback();
        if (mini) host.open(id, { t: 0, mode: 'mini', channel });
        else navigate('/play/' + encodeURIComponent(id) + '?channel=' + encodeURIComponent(channel) + '&t=0&cycle=' + Date.now(), { replace: true });
      }).catch(() => { if (!controller.signal.aborted) setError('Kunne ikke hente neste program.'); });
      return;
    }
    // Etter tre episoder på rad av seg selv (eller med valget av) stopper vi her, og kortet venter på «Spill av neste».
    if (next && (nextMode ?? liveNextMode()) === 'countdown') autoAdvance();
    // Rulletekst «Spør»: «Hva nå?» når filmen er ferdig; ellers lukkes spilleren som før.
    else if (!next && !follower) {
      if (creditsMode === 'ask' && !mini) setFinished(true);
      else stopPlayback();
    }
  };
  const onVideoError = () => {
    const v = videoRef.current;
    if (!v || hlsRef.current || !v.getAttribute('src') || !info) return;
    clientLog.warn('videofeil', v.error?.code, v.error?.message, info.method);
    if (fallBack(info.isHls ? 'Nettleseren kan ikke spille strømmen – omkoder' : 'Nettleseren kan ikke spille filen direkte – bytter til omkoding')) return;
    setError(v.error?.code === 4 ? 'Formatet støttes ikke av nettleseren' : 'Avspillingsfeil');
  };

  // ---------------------------------------------------------------- render
  const title = item?.type === 'episode' ? item.showTitle ?? item.title : item?.title ?? '';
  // «S1 · E5 — Episodetittel» (episodes only)
  // Generisk navn («Episode 5») vises ikke: koden har allerede nummeret
  const episodeLine = item?.type === 'episode' ? [episodeCode(item), episodeName(item)].filter(Boolean).join(' — ') : '';
  // Tittelfeltet er lenker: serie/film, «S3» og «E9» åpner hver sin side. Å forlate /play krymper spilleren til
  // minispilleren nederst, så avspillingen fortsetter (se PlayerHost).
  const links = item ? playerTitleLinks(item, item.type === 'episode' ? episodeName(item) : null) : null;
  const leaveFullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => undefined);
  };
  const titlePart = (l: TitleLink | null) =>
    !l ? null : l.to ? (
      <Link className="pbar__link" to={l.to} onClick={leaveFullscreen} aria-label={l.aria} title={l.aria}>
        {l.label}
      </Link>
    ) : (
      <span>{l.label}</span>
    );
  const volIcon = muted || volume === 0 ? 'mute' : volume < 0.5 ? 'volumeLow' : 'volume';
  const shownTime = casting ? cast.time : time;
  const shownDuration = casting ? cast.duration || duration : duration;
  const isPlaying = casting ? cast.playing : playing;

  // Shared by the full player bar and the mini player.
  const moreButton = (
    <div className="pmore">
      <button
        className={`pbtn ${panel === 'more' ? 'is-active' : ''}`}
        onClick={() => setPanel(panel === 'more' ? null : 'more')}
        aria-label="Mer"
        title="Mer"
        aria-haspopup="menu"
        aria-expanded={panel === 'more'}
        data-panel-toggle="more"
      >
        <Icon name="moreVertical" size={20} />
      </button>
      {panel === 'more' && (
        <div className="pmore__menu glass" role="menu" aria-label="Mer" ref={panelRef} data-nav-scope>
          {pipSupported && (
            <button className="menu__item" role="menuitem" onClick={() => (setPanel(null), void togglePip())} data-nav>
              <Icon name="pip" size={18} />
              <span>{pip ? 'Avslutt bilde i bilde' : 'Bilde i bilde'}</span>
            </button>
          )}
          {canAirplay && (
            <button className="menu__item" role="menuitem" onClick={() => (setPanel(null), showAirplayPicker())} data-nav>
              <Icon name="airplay" size={18} />
              <span>AirPlay</span>
            </button>
          )}
          {canChromecast && (
            <button className="menu__item" role="menuitem" onClick={() => (setPanel(null), casting ? endCastSession() : void startCasting())} data-nav>
              <Icon name="cast" size={18} />
              <span>{casting ? `Slutt å spille av på ${cast.device ?? 'TV'}` : 'Spill av på TV'}</span>
            </button>
          )}
          {/* Samme gruppering som de andre menyene (docs/DESIGN.md «Menyer»): avspilling, så undertekster med overskrift */}
          <div className={`menu__section ${pipSupported || canAirplay || canChromecast ? '' : 'is-first'}`} role="presentation">
            Undertekster
          </div>
          <button
            className="menu__item"
            role="menuitem"
            onClick={() => {
              setPanel(null);
              videoRef.current?.pause();
              if (mini) expand();
              setSearchOpen(true);
            }}
            data-nav
          >
            <Icon name="search" size={18} />
            <span>{user?.isAdmin ? 'Søk eller last opp undertekster …' : 'Søk etter undertekster …'}</span>
          </button>
          {soundControls}
          {!user?.isKid&&!session.channel&&<button className="menu__item" onClick={()=>{setPanel(null);videoRef.current?.pause();setReport(true)}}>Rapporter feil</button>}
          {item?.mediaSources.find(s=>s.id===info?.mediaSourceId)?.chapters?.filter(ch=>Number.isFinite(ch.start)&&ch.start>=0&&ch.start<1e7).map((ch,i)=><button key={i} className="menu__item" onClick={()=>{seek(ch.start);setPanel(null)}}>
           {info?.trickplay&&<span style={{...trickplayStyle(info.trickplay,ch.start,.45),flexShrink:0}}/>}{ch.title||'Kapittel '+(i+1)} · {new Date(ch.start*1000).toISOString().slice(11,19)}
          </button>)}
          {item?.showId&&<button className="menu__item" onClick={()=>{
            const track=subTracks.find(t=>t.id===subtitleId)
            if(track&&!track.language){showNotice('Sporet mangler språk');return}
            void import('../api/client').then(({request})=>request('/api/me/series-subtitles',{method:'PUT',body:{series:item.showId,language:track?.language||'',forced:!!track?.forced,hearingImpaired:!!track?.hearingImpaired}})).then(()=>showNotice(track?'Lagret for serien':'Serievalg fjernet'),()=>showNotice('Kunne ikke lagre valget'))
          }}>{subtitleId?'Bruk dette tekstsporet for serien':'Fjern tekstvalg for serien'}</button>}
          {extraOptions.length > 0 && (
            <label className="menu__item">
              Ekstra tekstspor
              <select data-nav value={extra?.id ?? ''} onChange={e => setExtraId(e.target.value)}>
                <option value="">Av</option>
                {extraOptions.map(t => <option key={t.id} value={t.id}>{subtitleLabel(t)}</option>)}
              </select>
            </label>
          )}
          {activeSub && (
            <button className="menu__item" role="menuitem" onClick={() => navigate(`/subtitles/${encodeURIComponent(activeSub.id)}/edit?item=${encodeURIComponent(itemId)}`)} data-nav>
              <Icon name="edit" size={18} />
              <span>Rediger undertekst …</span>
            </button>
          )}
          {info && (
            <>
              <div className="menu__section" role="presentation">
                Avspillingsinfo
              </div>
              <div className="pmore__info">
                <div>
                  {METHOD_LABEL[info.method]}
                  {cellular ? ' · mobildata' : remote ? ' · ekstern tilkobling' : ''}
                </div>
                {(info.transcodeReasons ?? []).map((r) => (
                  <div key={r} className="pmore__reason">
                    {r}
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
  const settingsButton = (
    <button
      className={`pbtn ${panel === 'settings' ? 'is-on' : ''}`}
      onClick={() => setPanel(panel === 'settings' ? null : 'settings')}
      aria-label="Avspillingsinnstillinger"
      title="Avspillingsinnstillinger"
      aria-expanded={panel === 'settings'}
      data-panel-toggle="settings"
    >
      <Icon name="sliders" size={20} />
    </button>
  );
  const volumeControl = (
    <div className="player__volume">
      <input
        type="range"
        className="volume-slider"
        min={0}
        max={1}
        step={0.01}
        value={muted ? 0 : volume}
        onChange={(e) => setVol(Number(e.target.value))}
        aria-label="Volum"
        style={{ ['--val' as string]: `${(muted ? 0 : volume) * 100}%` }}
      />
      <button className="pbtn" onClick={toggleMute} aria-label={muted ? 'Slå på lyd' : 'Demp'} title="Demp (m)">
        <Icon name={volIcon} size={20} />
      </button>
    </div>
  );
  const miniLine = item?.type === 'episode' ? [episodeCode(item), item.title].filter(Boolean).join(' · ') : item?.year ? String(item.year) : '';
  const progressPct = shownDuration > 0 ? Math.min(100, (shownTime / shownDuration) * 100) : 0;
  const partyChip =
    partySync.room && session.party ? (
      <PartyChip room={partySync.room} state={partySync.state} onRoom={() => navigate(`/se-sammen/${session.party}`)} onStopFollowing={() => host.setParty(null)} />
    ) : null;

  return (
    <div
      ref={containerRef}
      className={mini ? 'player player--mini' : `player ${showControls ? 'show-controls' : 'hide-controls'}`}
      onPointerMove={mini ? undefined : poke}
      onPointerDown={mini ? undefined : poke}
      role={mini ? 'region' : undefined}
      aria-label={mini ? 'Miniavspiller' : undefined}
    >
      {/* The <video> stays the first child in both modes so React never re-creates it (playback continues). */}
      <video data-skjold={item?.title||''}
        ref={videoRef}
        className="player__video"
        playsInline
        x-webkit-airplay="allow"
        crossOrigin="anonymous"
        preload="auto"
        poster={imageUrl(item?.backdropUrl ?? item?.thumbUrl, 1280) ?? undefined}
        onPlay={onPlay}
        onPlaying={onPlaying}
        onPause={onPause}
        onWaiting={onStall}
        onCanPlay={() => setWaiting(false)}
        onSeeking={() => {
          setWaiting(true);
          if (startedRef.current) timingRef.current.seekAt ??= performance.now();
        }}
        onSeeked={() => {
          setWaiting(false);
          noteSeekDone();
        }}
        onTimeUpdate={onTimeUpdate}
        onProgress={updateBuffered}
        onDurationChange={(e) => {
          const d = e.currentTarget.duration;
          if (isFinite(d) && d > 0) setMediaDuration(d);
        }}
        onVolumeChange={(e) => {
          setVolume(e.currentTarget.volume);
          setMuted(e.currentTarget.muted);
        }}
        onEnded={onEnded}
        onError={onVideoError}
      >
        {activeSub && subSrc && (
          <track key={subSrc} ref={trackRef} kind="subtitles" src={subSrc} srcLang={activeSub.language ?? 'und'} label={subtitleLabel(activeSub)} default />
        )}
        {extra && extraSrc && (
          <track key={'ekstra-' + extraSrc} ref={extraRef} kind="subtitles" src={extraSrc} srcLang={extra.language ?? 'und'} label={subtitleLabel(extra)} />
        )}
      </video>
      {reportOpen && <Suspense fallback={null}><Report id={itemId} close={() => setReport(false)} /></Suspense>}

      {!mini && (
        <>
      <div
        className="player__click"
        onClick={(e) => {
          if (swallowClickRef.current) {
            swallowClickRef.current = false;
            return;
          }
          if (panel) return setPanel(null);
          if ((e.nativeEvent as PointerEvent).pointerType === 'touch') return;
          togglePlay();
        }}
        onDoubleClick={toggleFullscreen}
      />

      {casting && (
        <div className="player__casting" role="status">
          <Icon name="cast" size={44} />
          <div className="player__casting-label">Spilles på {cast.device ?? 'TV'}</div>
          {cast.title && <div className="player__casting-title">{cast.title}</div>}
        </div>
      )}

      {(waiting || loadingStream) && !error && !autoplayBlocked && !casting && (
        <div className="player__spinner" aria-live="polite">
          <Spinner size={56} label="Laster video" />
        </div>
      )}

      {autoplayBlocked && !playing && !error && (
        <button className="player__bigplay" onClick={togglePlay} aria-label="Spill av" autoFocus>
          <Icon name="play" size={44} />
        </button>
      )}

      {partySync.room && session.party && <PartyReactionLayer code={session.party} />}
      <header className="player__top">
        <button className="ptop__btn" onClick={exit} aria-label="Minimer spilleren" title="Minimer – avspillingen fortsetter (Esc)">
          <Icon name="chevronDown" size={22} />
        </button>
        {partyChip}
        <button className="ptop__btn" onClick={toggleFullscreen} aria-label={fullscreen ? 'Avslutt fullskjerm' : 'Fullskjerm'} title={fullscreen ? 'Avslutt fullskjerm (f)' : 'Fullskjerm (f)'}>
          <Icon name={fullscreen ? 'minimize' : 'maximize'} size={20} />
        </button>
      </header>

      <div className="player__bottom">
        <Scrubber
          current={shownTime}
          duration={shownDuration}
          buffered={casting ? 0 : buffered}
          segments={segments}
          onSeek={casting ? castControls.seek : seek}
          onScrubbing={setScrubbing}
          trickplay={info?.trickplay ?? null}
        />
        <div className="pbar">
          <div className="pbar__info">
            <div className="pbar__title">{links ? titlePart(links.title) : title}</div>
            {episodeLine && (
              <div className="pbar__line">
                {links && (links.season || links.episode) ? (
                  <>
                    {titlePart(links.season)}
                    {links.season && links.episode && ' · '}
                    {titlePart(links.episode)}
                    {links.name && (
                      <>
                        {' — '}
                        {titlePart(links.name)}
                      </>
                    )}
                  </>
                ) : (
                  episodeLine
                )}
              </div>
            )}
            <div className="pbar__line tabular">
              {formatClock(shownTime)} / {formatClock(shownDuration)}
            </div>
          </div>

          <div className="pbar__transport">
            <button className="pbtn" onClick={goPrev} disabled={!prevEpisode || follower} aria-label="Forrige episode" title="Forrige episode (Shift+P)">
              <Icon name="previous" size={18} />
            </button>
            <button className="pbtn" onClick={() => (casting ? castControls.seek(Math.max(0, cast.time - 10)) : seekBy(-10))} aria-label="Tilbake 10 sekunder" title="−10 s (←)">
              <Icon name="replay10" size={22} />
            </button>
            <button
              className="pbtn pbtn--play"
              onClick={casting ? castControls.playPause : togglePlay}
              aria-label={isPlaying ? 'Pause' : 'Spill av'}
              title={isPlaying ? 'Pause (mellomrom)' : 'Spill av (mellomrom)'}
            >
              <Icon name={isPlaying ? 'pause' : 'play'} size={20} />
            </button>
            <button className="pbtn" onClick={() => (casting ? castControls.seek(cast.time + 30) : seekBy(30))} aria-label="Frem 30 sekunder" title="+30 s">
              <Icon name="forward30" size={22} />
            </button>
            <button className="pbtn" onClick={goNext} disabled={!next || follower} aria-label="Neste episode" title="Neste episode (Shift+N)">
              <Icon name="next" size={18} />
            </button>
            <button className="pbtn" onClick={stopPlayback} aria-label="Stopp" title="Stopp">
              <Icon name="stop" size={18} />
            </button>
          </div>

          <div className="pbar__extra">
            {moreButton}
            {settingsButton}
            {volumeControl}
          </div>
        </div>
      </div>
        </>
      )}

      {mini && (
        <div className="mini">
          <div className="mini__progress" aria-hidden>
            <span style={{ width: `${progressPct}%` }} />
          </div>
          <button className="mini__thumb" onClick={expand} aria-label={`Åpne spilleren: ${title}`} title="Åpne spilleren" />
          <button className="mini__info" onClick={expand} title="Åpne spilleren">
            <span className="mini__title">{title || 'Laster …'}</span>
            {miniLine && <span className="mini__line">{miniLine}</span>}
            <span className="mini__line tabular">{error ? error : `${formatClock(shownTime)} / ${formatClock(shownDuration)}`}</span>
          </button>
          <div className="mini__transport">
            <button className="pbtn mini__opt" onClick={goPrev} disabled={!prevEpisode || follower} aria-label="Forrige episode" title="Forrige episode">
              <Icon name="previous" size={18} />
            </button>
            <button className="pbtn mini__opt" onClick={() => (casting ? castControls.seek(Math.max(0, cast.time - 10)) : seekBy(-10))} aria-label="Tilbake 10 sekunder" title="−10 s">
              <Icon name="replay10" size={22} />
            </button>
            <button className="pbtn pbtn--play" onClick={casting ? castControls.playPause : togglePlay} aria-label={isPlaying ? 'Pause' : 'Spill av'} title={isPlaying ? 'Pause' : 'Spill av'}>
              <Icon name={isPlaying ? 'pause' : 'play'} size={20} />
            </button>
            <button className="pbtn mini__opt" onClick={() => (casting ? castControls.seek(cast.time + 30) : seekBy(30))} aria-label="Frem 30 sekunder" title="+30 s">
              <Icon name="forward30" size={22} />
            </button>
            <button className="pbtn mini__opt" onClick={goNext} disabled={!next || follower} aria-label="Neste episode" title="Neste episode">
              <Icon name="next" size={18} />
            </button>
            <button className="pbtn" onClick={stopPlayback} aria-label="Stopp og lukk" title="Stopp">
              <Icon name="stop" size={18} />
            </button>
          </div>
          <div className="mini__extra">
            {partyChip}
            {moreButton}
            {settingsButton}
            {volumeControl}
          </div>
        </div>
      )}

      {panel === 'settings' && (
        <PlaybackSettings
          ref={panelRef}
          qualities={qualities}
          quality={quality}
          onQuality={(q) => {
            if (q === quality) return;
            setQuality(q);
            restart({ quality: q });
          }}
          rate={rate}
          onRate={changeRate}
          info={info}
          onAudio={(i) => {
            if (info && i !== info.selectedAudioIndex) restart({ audioIndex: i });
          }}
          subTracks={subTracks}
          subtitleId={subtitleId}
          onSubtitle={selectSubtitle}
          activeSub={activeSub}
          offsetMs={activeSub?.offsetMs ?? 0}
          onOffset={changeOffset}
          webPrefs={webPrefs}
          onWebPrefs={setWebPrefs}
          autoPlayNext={autoNext}
          onAutoPlayNext={(on) => void updatePreferences({ autoPlayNext: on }).catch(() => showNotice('Kunne ikke lagre innstillingen'))}
          isEpisode={item?.type === 'episode'}
          casting={casting}
        />
      )}

      {/* Skjules mens en meny eller et panel er åpent – ellers la knappen seg over menyen (1.12.2026) */}
      {!mini && !panel && skipSeg && canSkip && !scrubbing && !finished && (skipMode === 'ask' || follower || skippedRef.current.has(skipSeg.id)) && (
        <button className={`skip-pill glass ${skipSeg.type === 'commercial' ? 'skip-pill--ad' : ''}`} onClick={skipSegment} autoFocus>
          Hopp over {SKIP_WORD[skipSeg.type]}
          <Icon name="skip" size={16} />
        </button>
      )}

      {!mini && !panel && creditsPill && !scrubbing && (
        <button className="skip-pill glass" onClick={skipCredits} autoFocus>
          Hopp over rulletekst
          <Icon name="skip" size={16} />
        </button>
      )}

      {!mini && !panel && showNext && next && (
        <NextEpisodeCard
          episode={next}
          mode={nextMode ?? 'off'}
          countdown={countdown}
          total={NEXT_COUNTDOWN}
          onPlay={playNextNow}
          onDismiss={() => setNextDismissed(true)}
        />
      )}

      {undo ? (
        <div className="player__notice player__notice--undo glass" role="status">
          <span>{undo.text}</span>
          <span className="player__notice-dot" aria-hidden>
            ·
          </span>
          <button className="player__undo" onClick={undo.run}>
            Angre
          </button>
        </div>
      ) : (
        notice && (
          <div className="player__notice glass" role="status">
            {notice}
          </div>
        )
      )}

      {finished && !mini && (
        <div className="still still--end" role="dialog" aria-modal="true" aria-labelledby="end-title">
          <div className="still__card">
            <div className="still__label">Ferdig</div>
            <h2 id="end-title" className="still__title">
              {title}
            </h2>
            {episodeLine && <p className="still__text">{episodeLine}</p>}
            <div className="still__actions">
              <button className="btn btn--play" onClick={watchAgain} autoFocus>
                <Icon name="play" size={16} />
                <span>Se igjen</span>
              </button>
              <button className="btn btn--glass" onClick={stopPlayback}>
                Lukk
              </button>
            </div>
            {moreLikeThis.length > 0 && (
              <>
                <div className="still__label still__label--more">Mer som dette</div>
                <div className="still__row">
                  {moreLikeThis.map((x) => (
                    <button key={x.id} className="still__poster" onClick={() => openDetail(x.id)} title={x.title}>
                      <Img src={x.posterUrl} title={x.title} width={240} />
                      <span>{x.title}</span>
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Skjold Web › Spiller: subtitle size / background */}
      <style>{`.player__video::cue{font-family:${subtitleStyle(webPrefs).fontFamily};color:${subtitleStyle(webPrefs).color};font-size:calc(clamp(18px,2.6vw,42px) * ${SUB_SIZE[webPrefs.subtitleSize]});background:${SUB_BG[webPrefs.subtitleBackground].bg};text-shadow:${SUB_BG[webPrefs.subtitleBackground].shadow}}`}</style>
      {!mini && webPrefs.showStats && stats && (
        <div className="player__stats" aria-label="Avspillingsstatistikk">
          {Object.entries(stats).map(([k, v]) => (
            <div key={k}>
              <span>{k}</span> {v}
            </div>
          ))}
        </div>
      )}
      {error && !mini && (
        <div className="player__error">
          <div className="player__error-card glass">
            <h2 className="title">Kan ikke spille av</h2>
            <p className="muted">{error}</p>
            <div className="btn-row">
              <button className="btn btn--secondary" onClick={stopPlayback}>
                Tilbake
              </button>
              {item && (
                <button
                  className="btn btn--primary"
                  onClick={() => {
                    setError(null);
                    restart({});
                  }}
                  autoFocus
                >
                  Prøv igjen
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {searchOpen && !mini && (
        <Modal title="Undertekster" onClose={() => setSearchOpen(false)} size="lg" container={containerRef.current}>
          <h3 className="group__title">Søk på nett</h3>
          <SubtitleSearchPanel
            itemId={itemId}
            onAdded={(t) => {
              setSubTracks((ts) => [...ts.filter((x) => x.id !== t.id), t]);
              setSubtitleId(t.id);
              setSearchOpen(false);
              showNotice(`Viser ${subtitleLabel(t)}`);
            }}
          />
          <h3 className="group__title">Last opp egen fil</h3>
          <SubtitleUploadForm
            itemId={itemId}
            onAdded={(t) => {
              setSubTracks((ts) => [...ts.filter((x) => x.id !== t.id), t]);
              setSubtitleId(t.id);
              setSearchOpen(false);
            }}
          />
        </Modal>
      )}
    </div>
  );
}
