// Direkte-TV-spilleren: samme utseende og kontroller som filmspilleren (player.css), men i direktemodus – ingen
// tidslinje å spole i, «DIREKTE»-merke, kanal opp/ned, «Til direkte» når man har pauset, og en TV-guide-rute med
// det som går nå på de andre kanalene. Kanaler med H.264 + AAC spilles direkte via Skjold (kringkasterens HLS gjennom
// Skjold-serveren, uten omkoding); feiler det, eller kommer det ikke bilde innen 8 s, åpner Jellyfin strømmen og leverer
// HLS gjennom Skjold som før (docs/DIREKTE-TV.md).
import type HlsType from 'hls.js';
import { loadHlsFull as loadHls } from './hlsLoader';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { mediaUrl, imageUrl } from '../api/client';
import { channelMark, clock, livetvApi, progressOf, span, type LiveChannel } from '../api/livetv';
import { useAuth } from '../auth/AuthContext';
import { RecordActions } from '../pages/Recordings';
import { Spinner } from '../components/Feedback';
import { Icon } from '../components/Icon';
import { errorMessage, useDocumentTitle, useInterval } from '../utils/hooks';
import { clientLog } from '../utils/webPrefs';
import { buildDeviceProfile, preferNativeHls, preferredQuality } from './deviceProfile';
import { usePlayerHost } from './PlayerHost';
import '../styles/livetv.css';

const HIDE_AFTER_MS = 3000;
/** Direkte via Skjold: kommer det ikke bilde innen så lenge, faller spilleren tilbake til Jellyfin */
const DIRECT_PICTURE_MS = 8000;
const VOLUME_KEY = 'skjold.volume';

function readVolume(): number {
  try {
    const v = parseFloat(localStorage.getItem(VOLUME_KEY) ?? '1');
    return isFinite(v) ? Math.min(1, Math.max(0, v)) : 1;
  } catch {
    return 1;
  }
}

export function LivePlayerPage() {
  const { channelId = '' } = useParams();
  const navigate = useNavigate();
  const { user, system } = useAuth();
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<HlsType | null>(null);
  const sessionRef = useRef<string | null>(null);

  const [channels, setChannels] = useState<LiveChannel[] | null>(null);
  /** Strømmen som spilles: direkte via Skjold eller Jellyfins HLS */
  const [stream, setStream] = useState<{ url: string; direct: boolean } | null>(null);
  /** Direkte avspilling feilet: hent Jellyfin-strømmen (satt av effekten som starter kanalen) */
  const fallbackRef = useRef<((why: string) => void) | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [playing, setPlaying] = useState(false);
  const [behind, setBehind] = useState(false);
  const [controls, setControls] = useState(true);
  const [guide, setGuide] = useState(false);
  // «Ta opp» i spilleren: programmet som går nå (eller serien)
  const [recOpen, setRecOpen] = useState(false);
  const [recMark, setRecMark] = useState<Record<string, 'program' | 'series'>>({});
  const [volume, setVolume] = useState(readVolume);
  const [muted, setMuted] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const hideTimer = useRef<number | undefined>(undefined);
  // En film/episode i miniavspilleren stoppes – ikke to lydkilder samtidig
  const host = usePlayerHost();
  useEffect(() => {
    if (host.session) host.close();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const channel = channels?.find((c) => c.id === channelId) ?? null;
  const index = channels?.findIndex((c) => c.id === channelId) ?? -1;
  useDocumentTitle(channel ? `${channel.name} – direkte` : 'Direkte-TV');

  const loadChannels = useCallback(() => {
    livetvApi.channels().then(setChannels, () => setChannels((c) => c ?? []));
  }, []);
  useEffect(loadChannels, [loadChannels]);
  // nå/neste og fremdriften oppdateres jevnlig
  useInterval(loadChannels, 60_000);
  useInterval(() => setNow(Date.now()), 15_000);

  // ---- strømmen
  useEffect(() => {
    if (!channelId) return;
    let cancelled = false;
    let fellBack = false;
    setError(null);
    setLoading(true);
    setStream(null);
    setBehind(false);
    const open = (direct: boolean, fallbackReason?: string) =>
      livetvApi
        .play(channelId, { quality: preferredQuality(user?.preferences, !!system?.isRemote), device: buildDeviceProfile(), direct, fallbackReason })
        .then((r) => {
          if (cancelled) {
            if (r.sessionId) void livetvApi.stop(r.sessionId).catch(() => undefined);
            return;
          }
          sessionRef.current = r.sessionId;
          if (r.method === 'direct') clientLog.info('direkte-TV: spilles direkte via Skjold', r.directPlay?.codecs.join(', ') ?? '');
          else clientLog.info('direkte-TV: spilles via Jellyfin', r.method);
          setStream({ url: r.url, direct: r.method === 'direct' });
        })
        .catch((e) => {
          if (cancelled) return;
          setError(errorMessage(e));
          setLoading(false);
        });
    fallbackRef.current = (why) => {
      if (cancelled || fellBack) return;
      fellBack = true;
      clientLog.warn('direkte-TV: direkte avspilling feilet – bytter til Jellyfin', why);
      setStream(null);
      setLoading(true);
      void open(false, why);
    };
    void open(true);
    return () => {
      cancelled = true;
      fallbackRef.current = null;
      const sid = sessionRef.current;
      sessionRef.current = null;
      if (sid) void livetvApi.stop(sid).catch(() => undefined);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [channelId]);

  useEffect(() => {
    const video = videoRef.current;
    if (!stream || !video) return;
    let disposed = false;
    const src = mediaUrl(stream.url)!;
    const fallBack = (why: string) => {
      if (disposed || !stream.direct) return false;
      fallbackRef.current?.(why);
      return true;
    };
    // Direkte via Skjold: bilde innen 8 s, ellers Jellyfin (autoplay-sperre teller ikke – da er bildet lastet likevel)
    const watchdog = stream.direct
      ? window.setTimeout(() => {
          if (disposed) return;
          if (video.videoWidth === 0 || video.readyState < 2) fallBack('ingen bilde etter 8 s');
        }, DIRECT_PICTURE_MS)
      : undefined;
    const tryPlay = () =>
      video.play().then(
        () => setAutoplayBlocked(false),
        (err: DOMException) => !disposed && err.name === 'NotAllowedError' && setAutoplayBlocked(true),
      );
    const onNativeError = () => {
      if (!fallBack(`innebygd HLS: ${video.error?.message || `feil ${video.error?.code ?? ''}`}`)) {
        if (!disposed) setError('Sendingen stoppet. Kanalen kan være sperret utenfor sitt land, eller ikke sende akkurat nå.');
      }
    };
    (async () => {
      if (!preferNativeHls(video)) {
        const Hls = await loadHls();
        if (disposed) return;
        if (Hls.isSupported()) {
          let retries = 0;
          // Jellyfin starter ffmpeg for direktestrømmen – første segment kan ta noen sekunder. Direkte via Skjold er raskt.
          const wait = stream.direct ? { ttfb: 10_000, load: 20_000 } : { ttfb: 60_000, load: 90_000 };
          const hls = new Hls({
            enableWebVTT: false,
            liveSyncDurationCount: 3,
            liveMaxLatencyDurationCount: 10,
            backBufferLength: 120,
            manifestLoadPolicy: { default: { maxTimeToFirstByteMs: wait.ttfb, maxLoadTimeMs: wait.load, timeoutRetry: { maxNumRetry: 2, retryDelayMs: 0, maxRetryDelayMs: 0 }, errorRetry: { maxNumRetry: stream.direct ? 1 : 4, retryDelayMs: 1500, maxRetryDelayMs: 6000 } } },
            fragLoadPolicy: { default: { maxTimeToFirstByteMs: wait.ttfb, maxLoadTimeMs: stream.direct ? 30_000 : 120_000, timeoutRetry: { maxNumRetry: 2, retryDelayMs: 0, maxRetryDelayMs: 0 }, errorRetry: { maxNumRetry: 4, retryDelayMs: 1000, maxRetryDelayMs: 4000 } } },
          });
          hlsRef.current = hls;
          hls.on(Hls.Events.ERROR, (_e, data) => {
            if (!data.fatal || disposed) return;
            // Direkte via Skjold: en fatal feil før bildet kom betyr Jellyfin med en gang
            if (stream.direct && (video.videoWidth === 0 || data.type !== Hls.ErrorTypes.NETWORK_ERROR || retries >= 3)) {
              fallBack(`hls.js: ${data.type} ${data.details}`);
              return;
            }
            if (data.type === Hls.ErrorTypes.NETWORK_ERROR && retries < 3) {
              retries++;
              window.setTimeout(() => !disposed && hls.startLoad(-1), 1500 * retries);
            } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR && retries < 3) {
              retries++;
              hls.recoverMediaError();
            } else {
              setError('Sendingen stoppet. Kanalen kan være sperret utenfor sitt land, eller ikke sende akkurat nå.');
            }
          });
          hls.on(Hls.Events.MANIFEST_PARSED, () => {
            setLoading(false);
            void tryPlay();
          });
          hls.attachMedia(video);
          hls.loadSource(src);
          return;
        }
        // Verken hls.js (MSE) eller innebygd HLS: prøv Jellyfin
        if (fallBack('nettleseren har ikke HLS')) return;
      }
      video.addEventListener('error', onNativeError);
      video.addEventListener(
        'loadedmetadata',
        () => {
          setLoading(false);
          void tryPlay();
        },
        { once: true },
      );
      video.src = src;
      video.load();
    })();
    return () => {
      disposed = true;
      window.clearTimeout(watchdog);
      video.removeEventListener('error', onNativeError);
      hlsRef.current?.destroy();
      hlsRef.current = null;
      video.removeAttribute('src');
      video.load();
    };
  }, [stream]);

  // ---- kontroller
  const poke = useCallback(() => {
    setControls(true);
    window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => setControls(false), HIDE_AFTER_MS);
  }, []);
  useEffect(() => {
    poke();
    return () => window.clearTimeout(hideTimer.current);
  }, [poke]);

  const togglePlay = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) void v.play().catch(() => undefined);
    else v.pause();
  }, []);

  /** Tilbake til direktepunktet etter pause. */
  const goLive = useCallback(() => {
    const v = videoRef.current;
    const hls = hlsRef.current as unknown as { liveSyncPosition?: number | null } | null;
    if (!v) return;
    const edge = hls?.liveSyncPosition ?? (v.seekable.length ? v.seekable.end(v.seekable.length - 1) - 3 : null);
    if (edge != null && isFinite(edge)) v.currentTime = edge;
    void v.play().catch(() => undefined);
    setBehind(false);
  }, []);

  const zap = useCallback(
    (dir: 1 | -1) => {
      if (!channels?.length) return;
      const i = index < 0 ? 0 : (index + dir + channels.length) % channels.length;
      navigate(`/tv/play/${encodeURIComponent(channels[i]!.id)}`, { replace: true });
    },
    [channels, index, navigate],
  );

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    else void containerRef.current?.requestFullscreen?.().catch(() => undefined);
  }, []);
  useEffect(() => {
    const f = () => setFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', f);
    return () => document.removeEventListener('fullscreenchange', f);
  }, []);

  const exit = useCallback(() => {
    if (window.history.length > 1) navigate(-1);
    else navigate('/tv');
  }, [navigate]);

  const setVol = (v: number) => {
    const video = videoRef.current;
    if (!video) return;
    video.volume = v;
    video.muted = v === 0;
    try {
      localStorage.setItem(VOLUME_KEY, String(v));
    } catch {
      /* ingen lagring */
    }
  };
  useEffect(() => {
    if (videoRef.current) videoRef.current.volume = volume;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest('input, textarea')) return;
      poke();
      switch (e.key) {
        case ' ':
        case 'k':
          e.preventDefault();
          togglePlay();
          break;
        case 'ArrowUp':
        case 'PageUp':
        case 'ChannelUp':
          e.preventDefault();
          zap(1);
          break;
        case 'ArrowDown':
        case 'PageDown':
        case 'ChannelDown':
          e.preventDefault();
          zap(-1);
          break;
        case 'g':
          setGuide((g) => !g);
          break;
        case 'f':
          toggleFullscreen();
          break;
        case 'm':
          if (videoRef.current) videoRef.current.muted = !videoRef.current.muted;
          break;
        case 'Escape':
          if (guide) setGuide(false);
          else if (!document.fullscreenElement) exit();
          break;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [poke, togglePlay, zap, toggleFullscreen, exit, guide]);

  const current0 = channel?.now ?? null;
  const current = current0 && recMark[current0.id] ? { ...current0, recording: recMark[current0.id] } : current0;
  function programStart() {
    const ranges = videoRef.current?.seekable;
    if (!current || current.placeholder || !ranges?.length) return null;
    const last = ranges.length - 1;
    const target = ranges.end(last) - (Date.now() - Date.parse(current.start)) / 1000;
    return target >= ranges.start(last) && target <= ranges.end(last) ? target : null;
  }
  const next = channel?.next ?? null;
  const pct = progressOf(current, now) * 100;
  const volIcon = muted || volume === 0 ? 'mute' : volume < 0.5 ? 'volumeLow' : 'volume';
  const show = controls || guide || !playing || !!error;
  const sorted = useMemo(() => channels ?? [], [channels]);

  return (
    <div
      ref={containerRef}
      className={`player live-player ${show ? 'show-controls' : 'hide-controls'}`}
      onPointerMove={poke}
      onPointerDown={poke}
    >
      <video
        ref={videoRef}
        className="player__video"
        playsInline
        crossOrigin="anonymous"
        autoPlay
        onPlay={() => setPlaying(true)}
        onPlaying={() => {
          setPlaying(true);
          setLoading(false);
        }}
        onPause={() => {
          setPlaying(false);
          setBehind(true);
        }}
        onWaiting={() => setLoading(true)}
        onCanPlay={() => setLoading(false)}
        onVolumeChange={(e) => {
          setVolume(e.currentTarget.volume);
          setMuted(e.currentTarget.muted);
        }}
      />
      <div className="player__click" onClick={() => (guide ? setGuide(false) : togglePlay())} onDoubleClick={toggleFullscreen} />

      {loading && !error && !autoplayBlocked && (
        <div className="player__spinner" aria-live="polite">
          <Spinner size={56} label={channel ? `Åpner ${channel.name}` : 'Åpner kanalen'} />
        </div>
      )}
      {autoplayBlocked && !playing && !error && (
        <button className="player__bigplay" onClick={togglePlay} aria-label="Spill av" autoFocus>
          <Icon name="play" size={44} />
        </button>
      )}

      <header className="player__top">
        <button className="ptop__btn" onClick={exit} aria-label="Lukk direkte-TV" title="Tilbake (Esc)">
          <Icon name="chevronDown" size={22} />
        </button>
        <div className="live-top__id">
          {channel && <ChannelChip channel={channel} size={30} />}
          <span className="live-top__name">{channel ? `${channel.number ?? ''} ${channel.name}`.trim() : 'Direkte-TV'}</span>
          <span className={`live-badge ${behind ? 'is-behind' : ''}`} title={behind ? 'Du ser litt etter sendingen' : 'Du ser sendingen direkte'}>
            <span className="live-badge__dot" aria-hidden />
            DIREKTE
          </span>
          {channel?.geoLabel && <span className="live-pill">{channel.geoLabel}</span>}
        </div>
        <button className="ptop__btn" onClick={toggleFullscreen} aria-label={fullscreen ? 'Avslutt fullskjerm' : 'Fullskjerm'} title="Fullskjerm (f)">
          <Icon name={fullscreen ? 'minimize' : 'maximize'} size={20} />
        </button>
      </header>

      <div className="player__bottom">
        {/* Programmets fremdrift – ikke en tidslinje man kan spole i */}
        <div className="live-progress" role="progressbar" aria-label="Programmets fremdrift" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
          <span style={{ width: `${pct}%` }} />
        </div>
        <div className="pbar">
          <div className="pbar__info">
            <div className="pbar__title">{current?.title ?? channel?.name ?? ''}</div>
            <div className="pbar__line tabular">{current ? `${span(current)}${current.episodeTitle ? ` · ${current.episodeTitle}` : ''}` : 'Ingen programinformasjon'}</div>
            {next && <div className="pbar__line">Neste {clock(next.start)}: {next.title}</div>}
          </div>
          <div className="pbar__transport">
            <button className="pbtn" onClick={() => zap(-1)} disabled={sorted.length < 2} aria-label="Forrige kanal" title="Forrige kanal (↓)">
              <Icon name="chevronDown" size={22} />
            </button>
            <button className="pbtn pbtn--play" onClick={togglePlay} aria-label={playing ? 'Pause' : 'Spill av'} title={playing ? 'Pause (mellomrom)' : 'Spill av (mellomrom)'}>
              <Icon name={playing ? 'pause' : 'play'} size={20} />
            </button>
            <button className="pbtn" onClick={() => zap(1)} disabled={sorted.length < 2} aria-label="Neste kanal" title="Neste kanal (↑)">
              <Icon name="chevronUp" size={22} />
            </button>
            {behind && (
              <button className="live-golive" onClick={goLive} title="Hopp til direktesendingen">
                Til direkte
              </button>
            )}
          </div>
          <div className="pbar__extra">
            {programStart() !== null && <button className="live-golive" onClick={() => {
              const target = programStart();
              if (target !== null && videoRef.current) videoRef.current.currentTime = target;
            }}>Fra start</button>}
            {current && !current.placeholder && !user?.isKid && (
              <div className="live-rec">
                <button
                  className={`pbtn ${recOpen ? 'is-on' : ''} ${current.recording ? 'is-rec' : ''}`}
                  onClick={() => setRecOpen((o) => !o)}
                  aria-label={current.recording ? 'Tas opp' : 'Ta opp'}
                  title={current.recording ? 'Tas opp' : 'Ta opp (r)'}
                  aria-expanded={recOpen}
                >
                  <Icon name="record" size={20} />
                </button>
                {recOpen && (
                  <div className="live-rec__pop glass" role="dialog" aria-label="Ta opp">
                    <div className="live-rec__title">{current.title}</div>
                    <div className="live-rec__time tabular">{span(current)}</div>
                    <RecordActions program={current} compact onChanged={(p) => setRecMark((m) => ({ ...m, [p.id]: p.recording! }))} />
                  </div>
                )}
              </div>
            )}
            <button className={`pbtn ${guide ? 'is-on' : ''}`} onClick={() => setGuide((g) => !g)} aria-label="TV-guide" title="TV-guide (g)" aria-expanded={guide}>
              <Icon name="list" size={20} />
            </button>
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
              <button className="pbtn" onClick={() => videoRef.current && (videoRef.current.muted = !videoRef.current.muted)} aria-label={muted ? 'Slå på lyd' : 'Demp'} title="Demp (m)">
                <Icon name={volIcon} size={20} />
              </button>
            </div>
          </div>
        </div>
      </div>

      {guide && (
        <aside className="live-guide glass" aria-label="TV-guide">
          <div className="live-guide__head">
            <b>Nå på TV</b>
            <button className="pbtn" onClick={() => setGuide(false)} aria-label="Lukk TV-guiden">
              <Icon name="close" size={18} />
            </button>
          </div>
          <ul className="live-guide__list">
            {sorted.map((c) => (
              <li key={c.id}>
                <button className={`live-guide__row ${c.id === channelId ? 'is-current' : ''}`} onClick={() => navigate(`/tv/play/${encodeURIComponent(c.id)}`, { replace: true })}>
                  <span className="live-guide__num tabular">{c.number ?? ''}</span>
                  <ChannelChip channel={c} size={34} />
                  <span className="live-guide__text">
                    <span className="live-guide__name">{c.now?.title ?? c.name}</span>
                    <span className="live-guide__sub">{c.now ? `${c.name} · ${span(c.now)}` : c.name}</span>
                    <span className="live-guide__bar">
                      <span style={{ width: `${progressOf(c.now, now) * 100}%` }} />
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </aside>
      )}

      {error && (
        <div className="player__error">
          <div className="player__error-card glass">
            <h2 className="title">Kan ikke vise kanalen</h2>
            <p className="muted">{error}</p>
            <div className="btn-row">
              <button className="btn btn--secondary" onClick={exit}>
                Tilbake
              </button>
              {sorted.length > 1 && (
                <button className="btn btn--secondary" onClick={() => zap(1)}>
                  Neste kanal
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Kanalbrikke: kanalens egen logo (hentet av serveren og levert gjennom bildeproxyen) på bakgrunnen serveren har
 * valgt – lys brikke, kanalfargen eller logoens egen bakgrunn – så lyse logoer er lesbare. Uten logo (eller hvis den
 * ikke lastes) vises kanalnavnet på kanalens farge.
 */
export function ChannelChip({ channel, size = 40 }: { channel: Pick<LiveChannel, 'name' | 'color' | 'logoUrl'> & { logoBackground?: string | null }; size?: number }) {
  const [broken, setBroken] = useState<string | null>(null);
  if (channel.logoUrl && broken !== channel.logoUrl) {
    const url = channel.logoUrl;
    return (
      <span
        className="live-chip live-chip--logo"
        style={{ height: size, width: Math.round(size * 1.6), background: channel.logoBackground ?? undefined, padding: Math.max(3, Math.round(size * 0.12)) }}
        title={channel.name}
      >
        <img src={imageUrl(url, 160) ?? undefined} alt={channel.name} loading="lazy" onError={() => setBroken(url)} />
      </span>
    );
  }
  const mark = channelMark(channel.name);
  return (
    <span
      className="live-chip"
      style={{ height: size, width: Math.round(size * 1.6), background: channel.color ?? 'var(--fill-hover)', fontSize: Math.max(10, Math.round(size * (mark.length > 4 ? 0.28 : 0.36))) }}
      aria-hidden
    >
      {mark}
    </span>
  );
}
