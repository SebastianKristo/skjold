import { useEffect, useState } from 'preact/hooks';
import { api, type Entry } from '../api';
import { bytes, full, kind } from '../format';
import { Icon } from '../components/icons';

/**
 * Forhåndsvisning i fullskjerm: bilde, video, lyd, PDF og tekst. Piltaster blar i mappa.
 * `urls` kan byttes ut (delte lenker bruker /api/public/...).
 */
export function Preview({ entry, list, onClose, onShare, urls }: {
  entry: Entry;
  list: Entry[];
  onClose: () => void;
  onShare?: (e: Entry) => void;
  urls?: { inline: (e: Entry) => string; download: (e: Entry) => string; thumb: (e: Entry) => string };
}) {
  const [cur, setCur] = useState(entry);
  const [text, setText] = useState<string | null>(null);
  const u = urls ?? { inline: (e: Entry) => api.inline(e.id), download: (e: Entry) => api.download(e.id), thumb: (e: Entry) => api.thumb(e, 1024) };
  const k = kind(cur);
  const i = list.findIndex((e) => e.id === cur.id);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight' && i >= 0 && i < list.length - 1) setCur(list[i + 1]!);
      if (e.key === 'ArrowLeft' && i > 0) setCur(list[i - 1]!);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [i, list]);

  useEffect(() => {
    setText(null);
    if (k !== 'text') return;
    if (cur.size > 2 * 1024 * 1024) {
      setText('Filen er for stor til å vises her. Last den ned for å se den.');
      return;
    }
    fetch(u.inline(cur), { credentials: 'same-origin' }).then((r) => r.text()).then(setText).catch(() => setText('Kunne ikke lese filen.'));
  }, [cur.id]);

  return (
    <div class="forhandsvisning" role="dialog" aria-label={cur.name}>
      <header>
        <button class="ikonknapp" onClick={onClose} aria-label="Lukk"><Icon name="back" /></button>
        <div class="tittel">
          <strong>{cur.name}</strong>
          <small class="mono">{bytes(cur.size)} · {full(cur.mtime)}</small>
        </div>
        {onShare && !cur.owner && <button class="knapp" onClick={() => onShare(cur)}><Icon name="share" size={18} /> Del</button>}
        <a class="knapp" href={u.download(cur)} download><Icon name="download" size={18} /> Last ned</a>
      </header>
      <div class="scene" onClick={(e) => e.target === e.currentTarget && onClose()}>
        {i > 0 && <button class="bla venstre" onClick={() => setCur(list[i - 1]!)} aria-label="Forrige"><Icon name="back" size={28} /></button>}
        {k === 'image' && <img src={cur.mime === 'image/heic' || cur.mime === 'image/tiff' ? u.thumb(cur) : u.inline(cur)} alt={cur.name} />}
        {k === 'video' && <video src={u.inline(cur)} controls autoPlay playsInline poster={cur.has_thumb ? u.thumb(cur) : undefined} />}
        {k === 'audio' && (
          <div class="lyd">
            <Icon name="audio" size={64} color="#5fb3a1" />
            <audio src={u.inline(cur)} controls autoPlay />
          </div>
        )}
        {k === 'pdf' && <iframe src={u.inline(cur)} title={cur.name} />}
        {k === 'text' && <pre class="tekst">{text ?? 'Laster …'}</pre>}
        {i >= 0 && i < list.length - 1 && <button class="bla hoyre" onClick={() => setCur(list[i + 1]!)} aria-label="Neste"><Icon name="chevron" size={28} /></button>}
      </div>
    </div>
  );
}
