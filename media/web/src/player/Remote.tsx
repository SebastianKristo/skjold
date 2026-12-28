import './remote.css';
import { useRef, createContext, useContext, useState, useEffect, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { request } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { usePlayerHost } from './PlayerHost';
type Peer = { id: string; name: string; title: string; position: number; itemId: string; paused: boolean };
type Reply = { devices: Peer[]; command: null | { action: string; itemId: string; position: number } };
const id =
  sessionStorage.getItem('skjold.peer') ||
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (v) => v.toString(16).padStart(2, '0')).join('');
sessionStorage.setItem('skjold.peer', id);
const Context = createContext<{ devices: Peer[]; enabled: boolean; toggle: () => void; error: string }>({
  devices: [],
  enabled: false,
  toggle: () => {},
  error: '',
});
export function RemoteProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth(),
    { session } = usePlayerHost(),
    navigate = useNavigate();
  const key = 'remote:' + user?.id;
  const [active, set] = useState(() => (localStorage.getItem(key) === 'yes' ? key : ''));
  const enabled = active === key;
  const [devices, update] = useState<Peer[]>([]),
    [error, fail] = useState('');
  useEffect(() => {
    update([]);
    fail('');
    if (!enabled || !user || session?.party || session?.channel) return;
    let live = true,
      timer = 0;
    async function tick() {
      let delay = 2000;
      const video = document.querySelector<HTMLVideoElement>('video[data-skjold]');
      try {
        const { devices, command: c } = await request<Reply>('/api/me/remote', {
          method: 'POST',
          body: {
            id,
            name: window.innerWidth < 700 ? 'Mobilnettleser' : 'Nettleser',
            itemId: session?.itemId || '',
            title: video?.dataset.skjold || '',
            position: video?.currentTime || 0,
            paused: !video || video.paused || video.readyState < 2,
          },
        });
        if (!live) return;
        update(devices);
        fail('');
        if (c?.action === 'open') navigate('/play/' + encodeURIComponent(c.itemId) + '?t=' + c.position);
        else if (c && video && c.itemId === session?.itemId) {
          // Rapporter ny posisjon før neste vanlige oppdatering.
          delay = 200;
          if (c.action === 'pause') video.pause();
          if (c.action === 'play') await video.play();
          if (c.action === 'seek') video.currentTime = c.position;
        }
      } catch {
        if (live) {
          update([]);
          fail('Kunne ikke styre spilleren. Kontroller forbindelsen og tillat avspilling.');
        }
      }
      if (live) timer = window.setTimeout(tick, delay);
    }
    void tick();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [enabled, user?.id, session?.itemId, session?.party, session?.channel, navigate]);
  return (
    <Context.Provider
      value={{
        devices,
        enabled,
        error,
        toggle: () => {
          localStorage.setItem(key, enabled ? 'no' : 'yes');
          set(enabled ? '' : key);
        },
      }}
    >
      {children}
    </Context.Provider>
  );
}
export default function Remote() {
  const { devices, enabled, toggle, error } = useContext(Context);
  const [msg, show] = useState('');
  const send = (target: string, action: string, position = 0, source?: string) =>
    request('/api/me/remote/control', { method: 'POST', body: { target, action, position, source } }).then(
      () => {
        show(action === 'move' ? 'Trykk Spill på mottakeren dersom nettleseren krever det.' : '');
        if (action === 'move') setTimeout(() => show(''), 10000);
      },
      () => show('Enheten eller filmen er utilgjengelig.'),
    );
  const [choice, choose] = useState('');
  const start = useRef<{ x: number; y: number; id: string } | null>(null);
  const d = choice
    ? devices.find((p) => p.id === choice)
    : (devices.find((p) => p.id !== id && p.itemId) ??
      devices.find((p) => p.itemId) ??
      devices.find((p) => p.id !== id));
  useEffect(() => {
    if (enabled && !choice && d?.itemId) choose(d.id);
  }, [enabled, choice, d?.id, d?.itemId]);
  const name = (p: Peer) => p.name + (p.id === id ? ' · her' : '');
  const seek = (n: number) => d && send(d.id, 'seek', Math.max(0, d.position + n));
  const play = () => d && send(d.id, d.paused ? 'play' : 'pause');
  const targets = devices.filter((p) => p.id !== d?.id);
  return (
    <main className="rc">
      <header>
        <h1>Fjernkontroll</h1>
        <button
          className="btn"
          aria-pressed={enabled}
          onClick={() => {
            toggle();
            choose('');
            show('');
          }}
        >
          {enabled ? 'Slå av' : 'Slå på fjernstyring'}
        </button>
      </header>
      {enabled && devices.length > 0 && (
        <select
          className="rc-select"
          aria-label="Velg enhet"
          value={d?.id ?? ''}
          onChange={(e) => {
            choose(e.target.value);
            show('');
          }}
        >
          <option value="" disabled>
            Velg enhet
          </option>
          {devices.map((p) => (
            <option key={p.id} value={p.id}>
              {name(p)}
              {p.title && p.id !== d?.id ? ' · ' + p.title : ''}
            </option>
          ))}
        </select>
      )}
      {(error || msg) && <p role="status">{error || msg}</p>}
      {enabled && d?.itemId ? (
        <>
          <div>
            <h2>{d.title || 'Avspilling'}</h2>
            <span>
              {d.paused ? 'Pauset' : 'Spiller'} · {Math.floor(d.position / 60)}:
              {String(Math.floor(d.position % 60)).padStart(2, '0')}
            </span>
          </div>
          <div
            className="rc-pad"
            aria-hidden="true"
            onPointerDown={(e) => {
              if (e.isPrimary && e.button === 0) {
                e.currentTarget.setPointerCapture(e.pointerId);
                start.current = { x: e.clientX, y: e.clientY, id: d.id };
              }
            }}
            onPointerCancel={() => {
              start.current = null;
            }}
            onPointerUp={(e) => {
              const a = start.current;
              if (!a || a.id !== d.id || !e.isPrimary) return;
              start.current = null;
              const x = e.clientX - a.x,
                y = e.clientY - a.y;
              if (Math.abs(x) > 32 && Math.abs(x) > Math.abs(y)) seek(x > 0 ? 15 : -15);
              else if (Math.hypot(x, y) < 12) play();
            }}
          >
            <svg
              viewBox="0 0 64 24"
              width="68"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M10 5l-7 7 7 7M3 12h58M54 5l7 7-7 7" />
            </svg>
            <strong>Sveip for å spole</strong>
            <span>Trykk for å spille eller pause</span>
          </div>
          <div className="rc-keys">
            <button onClick={() => seek(-15)} aria-label="15 sekunder tilbake">
              −15 s
            </button>
            <button onClick={play} aria-label={d.paused ? 'Spill' : 'Pause'}>
              <svg width="32" height="32" viewBox="0 0 24 24" fill="currentColor">
                <path d={d.paused ? 'M6 3L21 12L6 21Z' : 'M5 4h5v16H5zM14 4h5v16h-5z'} />
              </svg>
            </button>
            <button onClick={() => seek(15)} aria-label="15 sekunder frem">
              +15 s
            </button>
          </div>
          <select
            aria-label="Flytt avspilling"
            className="rc-select"
            disabled={!targets.length}
            value=""
            onChange={(e) => send(e.target.value, 'move', 0, d.id)}
          >
            <option value="" disabled>
              Flytt avspilling
            </option>
            {targets.map((t) => (
              <option key={t.id} value={t.id}>
                Flytt til {name(t)}
              </option>
            ))}
          </select>
        </>
      ) : (
        <div className="rc-wait">
          <h2>{enabled ? 'Venter på avspilling' : 'Styr en annen skjerm'}</h2>
          <p>
            Slå på fjernstyring på begge enheter med samme profil. Hold appen åpen og start en film eller
            episode utenfor Se sammen.
          </p>
        </div>
      )}
    </main>
  );
}
