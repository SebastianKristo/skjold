import { useEffect, useRef, useState } from 'react';
import { livetvApi, type LiveChannel, type LiveProgram } from '../api/livetv';
import { mediaUrl } from '../api/client';
import { buildDeviceProfile, preferNativeHls } from './deviceProfile';
import { loadHlsFull } from './hlsLoader';

function Screen({ id, audible, listen }: { id: string; audible: boolean; listen: () => void }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [error, fail] = useState('');
  const [retry, again] = useState(0);
  useEffect(() => {
    const v = ref.current!;
    let disposed = false,
      sid: string | null = null,
      release = () => {};
    fail('');
    async function play() {
      const r = await livetvApi.play(id, { device: buildDeviceProfile(), direct: retry === 0 });
      if (disposed) {
        if (r.sessionId) await livetvApi.stop(r.sessionId);
        return;
      }
      sid = r.sessionId;
      const url = mediaUrl(r.url)!;
      if (!preferNativeHls(v)) {
        const Hls = await loadHlsFull();
        if (disposed) return;
        if (Hls.isSupported()) {
          const h = new Hls({ backBufferLength: 15, maxBufferLength: 12, capLevelToPlayerSize: true });
          release = () => h.destroy();
          h.on(Hls.Events.ERROR, (_, data) => {
            if (data.fatal && !disposed) fail('Strømmen stoppet.');
          });
          h.loadSource(url);
          h.attachMedia(v);
          return;
        }
      }
      v.src = url;
    }
    play().catch(() => {
      if (!disposed) fail('Kanalen kunne ikke åpnes.');
    });
    return () => {
      disposed = true;
      release();
      v.pause();
      v.removeAttribute('src');
      v.load();
      if (sid) void livetvApi.stop(sid).catch(() => {});
    };
  }, [id, retry]);
  return (
    <>
      <video
        aria-label="Direktesending"
        ref={ref}
        playsInline
        autoPlay
        muted={!audible}
        style={{ width: '100%', aspectRatio: '16/9', background: 'black' }}
        onError={() => {
          if (ref.current?.currentSrc) fail('Ingen avspilling.');
        }}
      />
      <button
        className="btn btn--sm"
        aria-pressed={audible}
        onClick={() => {
          listen();
          void ref.current?.play().catch(() => fail('Avspilling blokkert.'));
        }}
      >
        {audible ? 'Demp' : 'Lytt'}
      </button>
      {error && (
        <button className="btn btn--sm" onClick={() => again((x) => x + 1)}>
          {error} Prøv igjen
        </button>
      )}
    </>
  );
}
function Grid() {
  const [channels, set] = useState<LiveChannel[]>([]);
  const [ids, pick] = useState(['', '', '', '']);
  const [sound, listen] = useState(-1);
  const [error, fail] = useState('');
  useEffect(() => {
    const c = new AbortController();
    livetvApi.channels(c.signal).then(set, () => {
      if (!c.signal.aborted) fail('Kunne ikke hente kanaler.');
    });
    return () => c.abort();
  }, []);
  return (
    <>
      {error}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%, max(310px,45%)),1fr))',
          gap: 14,
          marginBlock: 20,
        }}
      >
        {ids.map((id, i) => (
          <div key={i}>
            <select
              className="btn"
              style={{ maxWidth: '100%' }}
              aria-label={'Kanal ' + (i + 1)}
              value={id}
              onChange={(e) => {
                if (i === sound) listen(-1);
                pick(ids.map((old, j) => (i === j ? e.target.value : old)));
              }}
            >
              <option value="">Velg kanal {i + 1}</option>
              {channels.map((c) => (
                <option key={c.id} value={c.id} disabled={ids.includes(c.id) && id !== c.id}>
                  {c.name} {c.now?.title}
                </option>
              ))}
            </select>
            {id && <Screen key={id} id={id} audible={i === sound} listen={() => listen(i === sound ? -1 : i)} />}
          </div>
        ))}
      </div>
    </>
  );
}
export function MultiTV() {
  const [open, show] = useState(false);
  return (
    <>
      <button className="btn btn--sm" aria-expanded={open} onClick={() => show(!open)}>
        {open ? 'Stopp flervisning' : 'Se flere kanaler'}
      </button>
      {open && <Grid />}
    </>
  );
}

const timers = new Map<string, number>();
export function Reminder({ program: p }: { program: LiveProgram }) {
  const [saved, save] = useState(timers.has(p.id));
  const [error, fail] = useState('');
  if (Date.parse(p.start) <= Date.now() || p.placeholder) return null;
  async function change() {
    if (saved) {
      clearTimeout(timers.get(p.id));
      timers.delete(p.id);
      save(false);
      return;
    }
    try {
      if (!('Notification' in window) || (await Notification.requestPermission()) !== 'granted') {
        fail('Nettleseren tillater ikke varsler.');
        return;
      }
      const schedule = () => {
        const left = Date.parse(p.start) - Date.now() - 60000;
        if (left > 0) timers.set(p.id, window.setTimeout(schedule, Math.min(left, 86400000)));
        else {
          timers.delete(p.id);
          save(false);
          new Notification('Skjold · Starter snart', { body: p.title });
        }
      };
      save(true);
      schedule();
    } catch {
      fail('Varsling støttes ikke her.');
    }
  }
  return (
    <>
      <button className="btn btn--sm" onClick={() => void change()}>
        {saved ? 'Avbryt påminnelse' : 'Minn meg på i denne fanen'}
      </button>
      {error}
    </>
  );
}
