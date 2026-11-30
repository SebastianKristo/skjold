/** Byggeklosser for «Rediger …» (EditMetadataDialog): lås, brikker, stjerner, bildevelger og filinfo. */
import { useEffect, useId, useRef, useState, type DragEvent, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import type { EditImageKind, ImageCandidate, ItemDetail } from '../../api/types';
import { imageUrl } from '../../api/client';
import { Spinner } from '../../components/Feedback';
import { Icon } from '../../components/Icon';
import { audioTrackLabel, formatBytes, formatRuntime, languageName, subtitleLabel } from '../../utils/format';

// ───────────── Lås

/** Hengelås foran et felt. Låst = feltet overskrives ikke når metadata oppdateres. */
export function LockToggle({ locked, label, onToggle, disabled }: { locked: boolean; label: string; onToggle: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      className={`meta-lock ${locked ? 'is-locked' : ''}`}
      aria-pressed={locked}
      aria-label={locked ? `${label} er låst – klikk for å låse opp` : `Lås ${label}`}
      title={locked ? 'Låst: overskrives ikke ved oppdatering. Klikk for å låse opp.' : 'Ulåst: kan oppdateres fra metadata-kildene. Klikk for å låse.'}
      onClick={onToggle}
      disabled={disabled}
    >
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="5" y="11" width="14" height="10" rx="2" fill={locked ? 'currentColor' : 'none'} />
        <path d={locked ? 'M8.5 11V8a3.5 3.5 0 0 1 7 0v3' : 'M8.5 11V8a3.5 3.5 0 0 1 6.6-1.6'} />
      </svg>
    </button>
  );
}

/** Én rad i skjemaet: lås til venstre, etikett og felt til høyre. */
export function FieldRow({
  label,
  htmlFor,
  lock,
  hint,
  children,
}: {
  label: string;
  htmlFor?: string;
  lock?: { locked: boolean; onToggle: () => void; disabled?: boolean };
  hint?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="meta-row">
      <div className="meta-row__lock">{lock ? <LockToggle label={label} {...lock} /> : <span className="meta-lock meta-lock--none" aria-hidden="true" />}</div>
      <div className="meta-row__body">
        {htmlFor ? (
          <label className="meta-row__label" htmlFor={htmlFor}>
            {label}
          </label>
        ) : (
          <span className="meta-row__label">{label}</span>
        )}
        {children}
        {hint && <p className="meta-row__hint">{hint}</p>}
      </div>
    </div>
  );
}

// ───────────── Brikker (sjangre, stikkord, studio)

export function ChipInput({ id, values, onChange, placeholder, label }: { id: string; values: string[]; onChange: (v: string[]) => void; placeholder: string; label: string }) {
  const [draft, setDraft] = useState('');
  const add = (raw: string) => {
    const parts = raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (!parts.length) return;
    const lower = new Set(values.map((v) => v.toLowerCase()));
    const next = [...values];
    for (const p of parts) if (!lower.has(p.toLowerCase())) (next.push(p), lower.add(p.toLowerCase()));
    onChange(next);
    setDraft('');
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      add(draft);
    } else if (e.key === 'Backspace' && !draft && values.length) {
      onChange(values.slice(0, -1));
    }
  };
  return (
    <div className="meta-chips" onClick={(e) => e.currentTarget === e.target && document.getElementById(id)?.focus()}>
      {values.map((v) => (
        <span key={v} className="meta-chip">
          {v}
          <button type="button" className="meta-chip__x" aria-label={`Fjern ${v}`} onClick={() => onChange(values.filter((x) => x !== v))}>
            <Icon name="close" size={12} />
          </button>
        </span>
      ))}
      <input
        id={id}
        className="meta-chips__input"
        value={draft}
        placeholder={values.length ? 'Legg til …' : placeholder}
        aria-label={`Legg til ${label.toLowerCase()}`}
        onChange={(e) => (e.target.value.includes(',') ? add(e.target.value) : setDraft(e.target.value))}
        onKeyDown={onKey}
        onBlur={() => add(draft)}
      />
    </div>
  );
}

// ───────────── Vurdering (0–10 lagret, vist som 0–5 stjerner med halve)

export function StarRating({ id, value, onChange }: { id: string; value: number | null; onChange: (v: number | null) => void }) {
  const stars = value == null ? 0 : value / 2;
  const set = (s: number) => onChange(Math.max(0, Math.min(10, Math.round(s * 2))));
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const step: Record<string, number> = { ArrowRight: 0.5, ArrowUp: 0.5, ArrowLeft: -0.5, ArrowDown: -0.5 };
    if (e.key in step) {
      e.preventDefault();
      set(Math.max(0, Math.min(5, stars + step[e.key])));
    } else if (e.key === 'Home') {
      e.preventDefault();
      set(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      set(5);
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      onChange(null);
    }
  };
  const fromPointer = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
    set(Math.ceil(x * 10) / 2);
  };
  const text = value == null ? 'Ingen vurdering' : `${stars.toLocaleString('nb-NO')} av 5 stjerner (${(value).toLocaleString('nb-NO', { maximumFractionDigits: 1 })} av 10)`;
  return (
    <div className="meta-stars-wrap">
      <div
        id={id}
        className="meta-stars"
        role="slider"
        tabIndex={0}
        aria-valuemin={0}
        aria-valuemax={5}
        aria-valuenow={stars}
        aria-valuetext={text}
        aria-label="Vurdering"
        onKeyDown={onKey}
        onPointerDown={fromPointer}
      >
        <span className="meta-stars__row" aria-hidden="true">
          {[0, 1, 2, 3, 4].map((i) => (
            <Icon key={i} name="star" size={24} />
          ))}
        </span>
        <span className="meta-stars__row meta-stars__row--on" style={{ width: `${Math.floor(stars) * 28 + (stars % 1) * 24}px` }} aria-hidden="true">
          {[0, 1, 2, 3, 4].map((i) => (
            <Icon key={i} name="star" size={24} filled />
          ))}
        </span>
      </div>
      <span className="meta-stars__value">{value == null ? '–' : `${value.toLocaleString('nb-NO', { maximumFractionDigits: 1 })} / 10`}</span>
      {value != null && (
        <button type="button" className="btn btn--sm btn--secondary" onClick={() => onChange(null)}>
          Fjern
        </button>
      )}
    </div>
  );
}

// ───────────── Bilder

export type PendingImage =
  | { type: 'candidate'; url: string; preview: string }
  | { type: 'url'; url: string; preview: string }
  | { type: 'file'; file: File; preview: string };

export interface CandidateState {
  loading: boolean;
  error: string | null;
  list: ImageCandidate[];
}

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const MAX_UPLOAD = 20 * 1024 * 1024;

export function ImagePicker({
  kind,
  label,
  current,
  pending,
  candidates,
  onPick,
  onReload,
  onError,
}: {
  kind: EditImageKind;
  label: string;
  current: string | null;
  pending: PendingImage | null;
  candidates: CandidateState | undefined;
  onPick: (p: PendingImage | null) => void;
  onReload: () => void;
  onError: (msg: string) => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const urlId = useId();
  const [url, setUrl] = useState('');
  const [drag, setDrag] = useState(false);

  const takeFile = (f: File | undefined | null) => {
    if (!f) return;
    if (!IMAGE_TYPES.includes(f.type)) return onError('Velg et JPEG-, PNG-, WebP- eller GIF-bilde');
    if (f.size > MAX_UPLOAD) return onError('Bildet er for stort (maks 20 MB)');
    onPick({ type: 'file', file: f, preview: URL.createObjectURL(f) });
  };
  const takeUrl = () => {
    const u = url.trim();
    if (!/^https?:\/\/[^\s/]+\.[^\s]+/i.test(u)) return onError('Skriv inn en hel adresse som begynner med https://');
    onPick({ type: 'url', url: u, preview: u });
    setUrl('');
  };
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDrag(false);
    const f = e.dataTransfer.files?.[0];
    if (f) return takeFile(f);
    const u = e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain');
    if (/^https?:\/\//i.test(u)) onPick({ type: 'url', url: u.trim(), preview: u.trim() });
  };
  const list = candidates?.list ?? [];
  const custom = pending && pending.type !== 'candidate' ? pending : null;

  return (
    <div
      className={`meta-img meta-img--${kind} ${drag ? 'is-drag' : ''}`}
      onDragOver={(e) => {
        e.preventDefault();
        setDrag(true);
      }}
      onDragLeave={(e) => e.currentTarget === e.target && setDrag(false)}
      onDrop={onDrop}
    >
      <div className="meta-img__bar">
        <div className="meta-img__how">
          <button type="button" className="btn btn--sm btn--secondary" onClick={() => fileRef.current?.click()}>
            <Icon name="upload" size={16} /> Last opp
          </button>
          <span className="meta-img__or">
            Velg et bilde · dra og slipp · skriv inn en URL
          </span>
        </div>
        <form
          className="meta-img__url"
          onSubmit={(e) => {
            e.preventDefault();
            takeUrl();
          }}
        >
          <label htmlFor={urlId} className="sr-only">
            Bildeadresse
          </label>
          <span className="meta-img__url-icon" aria-hidden="true">
            <Icon name="link" size={16} />
          </span>
          <input id={urlId} className="input input--sm" type="url" inputMode="url" placeholder="https://…" value={url} onChange={(e) => setUrl(e.target.value)} />
          <button type="submit" className="btn btn--sm btn--secondary" disabled={!url.trim()}>
            Bruk
          </button>
        </form>
        <input ref={fileRef} type="file" accept={IMAGE_TYPES.join(',')} hidden onChange={(e) => (takeFile(e.target.files?.[0]), (e.target.value = ''))} />
      </div>

      <div className="meta-img__grid" role="listbox" aria-label={`${label}: velg bilde`}>
        <Tile label="Nåværende" selected={!pending} onSelect={() => onPick(null)} src={current ? imageUrl(current, 400) : null} empty={`Ingen ${label.toLowerCase()}`} badge="Nå" />
        {custom && (
          <Tile
            label={custom.type === 'file' ? 'Fra disk' : 'Fra adresse'}
            selected
            onSelect={() => undefined}
            src={custom.preview}
            meta={custom.type === 'file' ? `${custom.file.name} · ${formatBytes(custom.file.size)}` : hostOf(custom.url)}
          />
        )}
        {list.map((c) => (
          <Tile
            key={c.url}
            label={c.provider ?? 'Kandidat'}
            selected={pending?.type === 'candidate' && pending.url === c.url}
            onSelect={() => onPick({ type: 'candidate', url: c.url, preview: c.thumbUrl })}
            src={imageUrl(c.thumbUrl)}
            meta={[c.width && c.height ? `${c.width}×${c.height}` : null, c.language ? languageName(c.language) : 'Uten tekst'].filter(Boolean).join(' · ')}
          />
        ))}
        {candidates?.loading &&
          Array.from({ length: 6 }, (_, i) => (
            <div key={`s${i}`} className="meta-tile meta-tile--skeleton" aria-hidden="true">
              <div className="meta-tile__img" />
            </div>
          ))}
      </div>
      {candidates?.loading && (
        <p className="meta-img__status" role="status">
          <Spinner size={16} label="Henter bilder" /> Henter bilder fra metadata-kildene …
        </p>
      )}
      {candidates && !candidates.loading && candidates.error && (
        <p className="meta-img__status meta-img__status--error" role="alert">
          {candidates.error}{' '}
          <button type="button" className="link-btn" onClick={onReload}>
            Prøv igjen
          </button>
        </p>
      )}
      {candidates && !candidates.loading && !candidates.error && !list.length && <p className="meta-img__status">Metadata-kildene har ingen andre bilder av denne typen.</p>}
    </div>
  );
}

function Tile({ label, selected, onSelect, src, meta, empty, badge }: { label: string; selected: boolean; onSelect: () => void; src: string | null; meta?: string; empty?: string; badge?: string }) {
  const [broken, setBroken] = useState(false);
  return (
    <button type="button" role="option" aria-selected={selected} className={`meta-tile ${selected ? 'is-selected' : ''}`} onClick={onSelect} title={[label, meta].filter(Boolean).join(' · ')}>
      <span className="meta-tile__img">
        {src && !broken ? <img src={src} alt="" loading="lazy" decoding="async" draggable={false} onError={() => setBroken(true)} /> : <span className="meta-tile__empty">{empty ?? 'Kan ikke vises'}</span>}
        {badge && <span className="meta-tile__badge">{badge}</span>}
        {selected && (
          <span className="meta-tile__check" aria-hidden="true">
            <Icon name="check" size={14} />
          </span>
        )}
      </span>
      <span className="meta-tile__label">{label}</span>
      {meta && <span className="meta-tile__meta">{meta}</span>}
    </button>
  );
}

function hostOf(u: string) {
  try {
    return new URL(u).hostname;
  } catch {
    return u;
  }
}

/** Frigjør forhåndsvisninger av filer når de byttes ut eller dialogen lukkes. */
export function useObjectUrlCleanup(images: Partial<Record<EditImageKind, PendingImage | null>>) {
  const seen = useRef(new Set<string>());
  useEffect(() => {
    const live = new Set(Object.values(images).flatMap((p) => (p?.type === 'file' ? [p.preview] : [])));
    for (const u of seen.current) if (!live.has(u)) (URL.revokeObjectURL(u), seen.current.delete(u));
    for (const u of live) seen.current.add(u);
  }, [images]);
  useEffect(() => () => seen.current.forEach((u) => URL.revokeObjectURL(u)), []);
}

// ───────────── Info (fil og strømmer, som på detaljsiden)

export function MediaInfo({ item }: { item: ItemDetail }) {
  const ids = item.externalIds;
  const idRows = [ids.tmdb ? `TMDB ${ids.tmdb}` : null, ids.imdb ? `IMDb ${ids.imdb}` : null, ids.tvdb ? `TVDB ${ids.tvdb}` : null].filter(Boolean);
  return (
    <div className="meta-info">
      {!item.mediaSources.length && (
        <dl className="meta-dl">
          <Row label="Mappe">{item.path ? <code>{item.path}</code> : '–'}</Row>
          {idRows.length > 0 && <Row label="Kilder">{idRows.join(' · ')}</Row>}
        </dl>
      )}
      {item.mediaSources.map((src, i) => {
        const v = src.video;
        return (
          <section key={src.id} className="meta-info__source" aria-label={item.mediaSources.length > 1 ? `Versjon ${i + 1}` : 'Fil'}>
            {item.mediaSources.length > 1 && <h3 className="meta-section__sub">Versjon {i + 1}</h3>}
            <dl className="meta-dl">
              <Row label="Fil">
                <code>{src.path}</code>
              </Row>
              <Row label="Størrelse">{formatBytes(src.size)}</Row>
              <Row label="Beholder">{src.container.toUpperCase() || '–'}</Row>
              <Row label="Varighet">{formatRuntime(src.duration) ?? '–'}</Row>
              <Row label="Bitrate">{src.bitrate ? `${(src.bitrate / 1_000_000).toLocaleString('nb-NO', { maximumFractionDigits: 1 })} Mbit/s` : '–'}</Row>
              {i === 0 && idRows.length > 0 && <Row label="Kilder">{idRows.join(' · ')}</Row>}
            </dl>
            <h3 className="meta-section__sub">Video</h3>
            {v ? (
              <dl className="meta-dl">
                <Row label="Kodek">{[v.codec.toUpperCase(), v.profile].filter(Boolean).join(' ')}</Row>
                <Row label="Oppløsning">{`${v.width}×${v.height}`}</Row>
                <Row label="Dynamikk">{v.hdr === 'SDR' ? 'SDR' : v.hdr === 'DV' ? 'Dolby Vision' : v.hdr}</Row>
                <Row label="Fargedybde">{`${v.bitDepth} bit`}</Row>
              </dl>
            ) : (
              <p className="muted">Ingen videostrøm.</p>
            )}
            <h3 className="meta-section__sub">Lyd ({src.audioTracks.length})</h3>
            {src.audioTracks.length ? (
              <ul className="meta-streams">
                {src.audioTracks.map((a) => (
                  <li key={a.index}>
                    {a.title && a.language ? `${languageName(a.language)} · ` : ''}
                    {audioTrackLabel(a)}
                    {a.default && <span className="meta-pill">Standard</span>}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted">Ingen lydspor.</p>
            )}
            <h3 className="meta-section__sub">Undertekster ({src.subtitleTracks.length})</h3>
            {src.subtitleTracks.length ? (
              <ul className="meta-streams">
                {src.subtitleTracks.map((t) => (
                  <li key={t.id}>
                    {subtitleLabel(t)} <span className="muted">· {t.format.toUpperCase()} · {SOURCE[t.source] ?? t.source}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted">Ingen undertekster.</p>
            )}
          </section>
        );
      })}
    </div>
  );
}

const SOURCE: Record<string, string> = { embedded: 'innebygd', external: 'egen fil', downloaded: 'lastet ned', uploaded: 'lastet opp' };

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="meta-dl__row">
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}
