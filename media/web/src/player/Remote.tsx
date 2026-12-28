import { createContext, useContext, useState, useEffect, type ReactNode } from 'react';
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
      if (live) timer = window.setTimeout(tick, 2000);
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
  return (
    <main style={{ padding: '4vw' }}>
      <h1>Fjernkontroll</h1>
      <p>Slå på på begge enhetene med samme profil. Hold appen åpen. Gjelder film og episoder utenfor Se sammen.</p>
      <button className="btn" aria-pressed={enabled} onClick={toggle}>
        {enabled ? 'Slå av fjernstyring' : 'Slå på fjernstyring'}
      </button>
      <p role="status">{error || msg}</p>
      {enabled &&
        devices.map((d) => (
          <section key={d.id} style={{ marginBlock: 24 }}>
            <h2>
              {d.name} {d.id === id ? '· denne enheten' : ''}
            </h2>
            <p>
              {d.itemId
                ? (d.title || 'Spiller') +
                  ' · ' +
                  Math.floor(d.position / 60) +
                  ':' +
                  String(Math.floor(d.position % 60)).padStart(2, '0')
                : 'Klar'}
            </p>
            {d.itemId && (
              <div className="btn-row">
                <button className="btn" onClick={() => send(d.id, 'seek', Math.max(0, d.position - 15))}>
                  −15 s
                </button>
                <button className="btn" onClick={() => send(d.id, d.paused ? 'play' : 'pause')}>
                  {d.paused ? 'Spill' : 'Pause'}
                </button>
                <button className="btn" onClick={() => send(d.id, 'seek', d.position + 15)}>
                  +15 s
                </button>
                {devices
                  .filter((t) => t.id !== d.id)
                  .map((t) => (
                    <button key={t.id} className="btn" onClick={() => send(t.id, 'move', 0, d.id)}>
                      Flytt til {t.name}
                      {t.id === id ? ' her' : ''}
                    </button>
                  ))}
              </div>
            )}
          </section>
        ))}
    </main>
  );
}
