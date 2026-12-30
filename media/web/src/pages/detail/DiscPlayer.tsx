import { useEffect, useRef, useState } from 'react';
import { API_BASE, getToken, request } from '../../api/client';
import './disc.css';

const keys: Record<string, string> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  Enter: 'enter',
  m: 'root',
};
const controls = [
  ['root', 'Meny'],
  ['title', 'Titler'],
  ['audio', 'Lyd'],
  ['subtitles', 'Tekst'],
  ['left', '←'],
  ['up', '↑'],
  ['enter', 'OK'],
  ['down', '↓'],
  ['right', '→'],
];
export function DiscPlayer({ item, source, close }: { item: string; source: string; close: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null),
    modal = useRef<HTMLDialogElement>(null);
  const [session] = useState(() =>
    Array.from(crypto.getRandomValues(new Uint8Array(16)), (v) => v.toString(16).padStart(2, '0')).join('')
  );
  const [status, setStatus] = useState('Åpner DVD …'),
    [paused, pause] = useState(false);
  const control = (action: string, x?: number, y?: number) =>
    request('/api/dvd/' + session + '/control', { method: 'POST', body: { action, x, y } }).catch(() =>
      setStatus('DVD-økten er avsluttet.')
    );
  useEffect(() => {
    const abort = new AbortController(),
      ctx = new AudioContext(),
      dialog = modal.current!;
    dialog.showModal();
    canvas.current?.focus();
    let next = 0,
      ready = false;
    async function read() {
      const res = await fetch(API_BASE + '/api/items/' + encodeURIComponent(item) + '/dvd', {
        method: 'POST',
        signal: abort.signal,
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + getToken() },
        body: JSON.stringify({ session, sourceId: source }),
      });
      if (!res.ok || !res.body) throw Error();
      const stream = res.body.getReader();
      let buffer: Uint8Array = new Uint8Array();
      while (!abort.signal.aborted) {
        const { value, done } = await stream.read();
        if (done) break;
        const data = new Uint8Array(buffer.length + value.length);
        data.set(buffer);
        data.set(value, buffer.length);
        let offset = 0;
        while (offset + 5 <= data.length) {
          const kind = data[offset],
            len = new DataView(data.buffer, offset + 1, 4).getUint32(0);
          if (len > 4000000) throw Error();
          if (offset + 5 + len > data.length) break;
          const frame = data.slice(offset + 5, offset + 5 + len);
          offset += 5 + len;
          if (kind === 1) {
            const image = await createImageBitmap(new Blob([frame], { type: 'image/jpeg' }));
            const c = canvas.current;
            if (c && !abort.signal.aborted) {
              if (c.width !== image.width || c.height !== image.height) {
                c.width = image.width;
                c.height = image.height;
                c.style.width = 'min(100cqw, ' + (100 * image.width) / image.height + 'cqh)';
              }
              c.getContext('2d')?.drawImage(image, 0, 0);
              if (!ready) {
                setStatus('');
                ready = true;
              }
            }
            image.close();
          } else if (kind === 2 && len % 4 === 0 && len) {
            const audio = ctx.createBuffer(2, len / 4, 48000),
              pcm = new Int16Array(frame.buffer);
            for (let ch = 0; ch < 2; ch++) {
              const samples = audio.getChannelData(ch);
              for (let i = 0; i < samples.length; i++) samples[i] = pcm[2 * i + ch] / 32768;
            }
            const play = ctx.createBufferSource();
            play.buffer = audio;
            play.connect(ctx.destination);
            if (next < ctx.currentTime || next > ctx.currentTime + 0.5) next = ctx.currentTime + 0.04;
            play.start(next);
            next += audio.duration;
          }
        }
        buffer = data.slice(offset);
      }
      if (!abort.signal.aborted)
        setStatus(ready ? 'DVD-en er avsluttet.' : 'Kan ikke åpne platen. Kontroller DVD-formatet og serverens DVD-støtte.');
    }
    void read().catch(() => {
      if (!abort.signal.aborted) setStatus('DVD-en kunne ikke spilles av.');
    });
    return () => {
      abort.abort();
      void ctx.close();
      dialog.close();
    };
  }, [item, source, session]);
  return (
    <dialog ref={modal} className="disc" aria-label="DVD-spiller" onCancel={close}>
      <div className="disc-stage">
        <canvas
          tabIndex={0}
          ref={canvas}
          aria-label="DVD-meny. Bruk piltastene og Enter eller klikk direkte i bildet."
          onKeyDown={(e) => {
            if (keys[e.key]) {
              e.preventDefault();
              e.stopPropagation();
              void control(keys[e.key]);
            }
          }}
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            void control('click', (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
          }}
        />
        {status && <p role="status">{status}</p>}
      </div>
      <div className="disc-controls">
        {controls.map(([action, label]) => (
          <button
            key={action}
            onClick={() => {
              void control(action);
              canvas.current?.focus();
            }}
          >
            {label}
          </button>
        ))}
        <button
          onClick={() => {
            void control(paused ? 'play' : 'pause');
            pause(!paused);
          }}
        >
          {paused ? 'Fortsett' : 'Pause'}
        </button>
        <button onClick={() => void modal.current?.requestFullscreen?.()}>Fullskjerm</button>
        <button onClick={close}>Lukk</button>
      </div>
    </dialog>
  );
}
