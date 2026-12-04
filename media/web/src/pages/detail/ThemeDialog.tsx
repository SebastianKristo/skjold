// «Legg til temasang …» / «Bytt temasang …» (bare administratorer, docs/API.md «Temamusikk»): last opp en lydfil (dra og
// slipp eller velg) eller lim inn en direkte lenke, lytt først, lagre eller fjern. Sangen lagres som theme.<endelse> i
// mappen til serien eller filmen (sesonger og episoder bruker serien), og siden spiller den med en gang (themeChanged).
// Skjold henter aldri fra YouTube eller andre tjenester: bare filer du har, eller en direkte lenke til selve lydfilen.
import { useEffect, useId, useRef, useState, type DragEvent } from 'react';
import { api } from '../../api/endpoints';
import { mediaUrl } from '../../api/client';
import type { ItemDetail, ThemeChange, ThemeInfo } from '../../api/types';
import { Spinner } from '../../components/Feedback';
import { Icon } from '../../components/Icon';
import { Modal } from '../../components/Modal';
import { useToast } from '../../components/Toast';
import { stopTheme } from '../../player/themeMusic';
import { formatBytes } from '../../utils/format';
import { errorMessage } from '../../utils/hooks';
import { THEME_ACCEPT, THEME_FORMATS, THEME_MAX_MB, themeFileProblem, themeUrlProblem } from '../../utils/themeUpload';
import { themeChanged } from './ThemeMusic';

type Pick = { type: 'file'; file: File; src: string } | { type: 'url'; url: string };

/** Lytt-knapp: én lyd om gangen i dialogen, og temamusikken på siden tones ut mens du lytter. */
function usePreview() {
  const el = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const stop = () => {
    el.current?.pause();
    setPlaying(null);
  };
  const toggle = (src: string) => {
    if (playing === src) return stop();
    el.current?.pause();
    const a = new Audio(src);
    a.volume = 0.6;
    el.current = a;
    setFailed(null);
    a.addEventListener('ended', () => setPlaying(null));
    a.addEventListener('error', () => {
      setPlaying(null);
      setFailed(src);
    });
    stopTheme(300);
    a.play().then(
      () => setPlaying(src),
      () => setFailed(src),
    );
  };
  useEffect(() => () => el.current?.pause(), []);
  return { playing, failed, toggle, stop };
}

export function ThemeDialog({ item, info, onClose }: { item: ItemDetail; info: ThemeInfo | null; onClose: () => void }) {
  const notify = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const urlId = useId();
  const [state, setState] = useState<ThemeInfo | null>(info?.admin ? info : null);
  const [pick, setPick] = useState<Pick | null>(null);
  const [url, setUrl] = useState('');
  const [drag, setDrag] = useState(false);
  const [busy, setBusy] = useState<null | 'save' | 'remove'>(null);
  const [error, setError] = useState<string | null>(null);
  const preview = usePreview();

  // Ferske tall (mappen, filen, om Skjold kan skrive) når dialogen åpnes
  useEffect(() => {
    const ctrl = new AbortController();
    api.theme(item.id, ctrl.signal, true).then(setState, (e) => (e as Error).name !== 'AbortError' && setError(errorMessage(e)));
    return () => ctrl.abort();
  }, [item.id]);
  useEffect(() => () => void (pick?.type === 'file' && URL.revokeObjectURL(pick.src)), [pick]);

  const admin = state?.admin ?? null;
  const has = !!state?.available || !!admin?.file;
  const isShow = admin ? admin.ownerType === 'show' : item.type !== 'movie';
  const ownerTitle = admin?.ownerTitle ?? (item.type === 'season' || item.type === 'episode' ? item.showTitle : item.title) ?? item.title;
  const kind = isShow ? 'serien' : 'filmen';
  const blocked = !!admin && !admin.canEdit;

  const takeFile = (f: File | null | undefined) => {
    if (!f) return;
    const bad = themeFileProblem(f);
    if (bad) return setError(bad);
    setError(null);
    preview.stop();
    setPick({ type: 'file', file: f, src: URL.createObjectURL(f) });
    setUrl('');
  };
  const takeUrl = (raw: string) => {
    const bad = themeUrlProblem(raw);
    if (bad) return setError(bad);
    setError(null);
    preview.stop();
    setPick({ type: 'url', url: raw.trim() });
  };
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDrag(false);
    const f = e.dataTransfer.files?.[0];
    if (f) return takeFile(f);
    const u = e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain');
    if (u) {
      setUrl(u.trim());
      takeUrl(u);
    }
  };

  const done = (r: ThemeChange, msg: string) => {
    themeChanged(r.pending);
    notify(r.pending ? `${msg} – Jellyfin oppdaterer, sangen starter om litt` : msg, 'success');
    onClose();
  };

  const save = async () => {
    const chosen: Pick | null = pick ?? (url.trim() && !themeUrlProblem(url) ? { type: 'url', url: url.trim() } : null);
    if (!chosen) return setError(url.trim() ? themeUrlProblem(url) : 'Velg en lydfil eller lim inn en lenke');
    setBusy('save');
    setError(null);
    preview.stop();
    try {
      const r = chosen.type === 'file' ? await api.uploadTheme(item.id, chosen.file) : await api.themeFromUrl(item.id, chosen.url);
      done(r, has ? 'Temasangen er byttet' : 'Temasangen er lagt til');
    } catch (e) {
      setError(errorMessage(e));
      setBusy(null);
    }
  };

  const remove = async () => {
    if (!window.confirm(`Fjerne temasangen fra mappen til ${kind}? Filen ${admin?.file ?? 'theme.mp3'} slettes.`)) return;
    setBusy('remove');
    setError(null);
    preview.stop();
    try {
      done(await api.removeTheme(item.id), 'Temasangen er fjernet');
    } catch (e) {
      setError(errorMessage(e));
      setBusy(null);
    }
  };

  const currentSrc = state?.available && state.url ? mediaUrl(state.url) : null;
  const pickSrc = pick ? (pick.type === 'file' ? pick.src : pick.url) : null;
  const footer = (
    <>
      {admin?.file && (
        <button type="button" className="btn btn--ghost theme-dlg__remove" onClick={remove} disabled={!!busy || blocked} data-nav>
          {busy === 'remove' ? <Spinner size={16} /> : <Icon name="trash" size={16} />} Fjern temasang
        </button>
      )}
      <button type="button" className="btn btn--secondary" onClick={onClose} disabled={!!busy} data-nav>
        Avbryt
      </button>
      <button type="button" className="btn btn--primary" onClick={save} disabled={!!busy || blocked || (!pick && !url.trim())} data-nav>
        {busy === 'save' ? <Spinner size={16} /> : null} Lagre
      </button>
    </>
  );

  return (
    <Modal title={has ? 'Bytt temasang' : 'Legg til temasang'} icon="music" onClose={onClose} size="md" footer={footer} className="theme-dlg">
      <p className="theme-dlg__for">
        For {kind} <strong>«{ownerTitle}»</strong>
        {(item.type === 'season' || item.type === 'episode') && ' – gjelder hele serien, også sesonger og episoder.'}
      </p>

      {state?.available && (
        <div className="theme-dlg__now">
          <button type="button" className="theme-dlg__play" onClick={() => currentSrc && preview.toggle(currentSrc)} aria-label={preview.playing === currentSrc ? 'Stopp' : 'Lytt til temasangen nå'} data-nav>
            <Icon name={preview.playing === currentSrc ? 'pause' : 'play'} size={16} />
          </button>
          <div className="theme-dlg__now-text">
            <span className="theme-dlg__label">Nå</span>
            <span className="theme-dlg__file">{admin?.file ?? 'Temasang fra Jellyfin'}</span>
          </div>
        </div>
      )}
      {!state?.available && admin?.reason && <p className="theme-dlg__reason">{admin.reason}</p>}

      {blocked ? (
        <p className="theme-dlg__error" role="alert">
          <Icon name="info" size={16} /> {admin!.problem}
        </p>
      ) : (
        <>
          <div
            className={`theme-drop ${drag ? 'is-drag' : ''} ${pick?.type === 'file' ? 'has-file' : ''}`}
            onDragOver={(e) => {
              e.preventDefault();
              setDrag(true);
            }}
            onDragLeave={(e) => e.currentTarget === e.target && setDrag(false)}
            onDrop={onDrop}
          >
            {pick?.type === 'file' ? (
              <div className="theme-pick">
                <button type="button" className="theme-dlg__play" onClick={() => preview.toggle(pick.src)} aria-label={preview.playing === pick.src ? 'Stopp' : 'Lytt'} data-nav>
                  <Icon name={preview.playing === pick.src ? 'pause' : 'play'} size={16} />
                </button>
                <div className="theme-pick__text">
                  <span className="theme-pick__name">{pick.file.name}</span>
                  <span className="theme-pick__meta">{formatBytes(pick.file.size)}</span>
                </div>
                <button type="button" className="btn btn--icon btn--ghost" onClick={() => (preview.stop(), setPick(null))} aria-label="Fjern valgt fil" data-nav>
                  <Icon name="close" size={16} />
                </button>
              </div>
            ) : (
              <>
                <Icon name="upload" size={26} className="theme-drop__icon" />
                <p className="theme-drop__title">Dra og slipp en lydfil her</p>
                <button type="button" className="btn btn--sm btn--secondary" onClick={() => fileRef.current?.click()} data-nav>
                  Velg fil …
                </button>
                <p className="theme-drop__hint">
                  {THEME_FORMATS} · maks {THEME_MAX_MB} MB
                </p>
              </>
            )}
            <input ref={fileRef} type="file" accept={THEME_ACCEPT} hidden onChange={(e) => (takeFile(e.target.files?.[0]), (e.target.value = ''))} />
          </div>

          <div className="theme-dlg__or" aria-hidden>
            <span>eller</span>
          </div>

          <form
            className="theme-url"
            onSubmit={(e) => {
              e.preventDefault();
              if (url.trim()) takeUrl(url);
            }}
          >
            <label htmlFor={urlId} className="field__label">
              Direkte lenke til lydfilen
            </label>
            <div className="theme-url__row">
              <span className="theme-url__icon" aria-hidden>
                <Icon name="link" size={16} />
              </span>
              <input
                id={urlId}
                className={`input ${error && pick?.type !== 'file' && url ? 'is-invalid' : ''}`}
                type="url"
                inputMode="url"
                placeholder="https://…/temasang.mp3"
                value={url}
                onChange={(e) => {
                  setUrl(e.target.value);
                  if (pick?.type === 'url') setPick(null);
                }}
                onBlur={() => url.trim() && !pick && !themeUrlProblem(url) && takeUrl(url)}
              />
              {pick?.type === 'url' && pickSrc && (
                <button type="button" className="theme-dlg__play" onClick={() => preview.toggle(pickSrc)} aria-label={preview.playing === pickSrc ? 'Stopp' : 'Lytt til lenken'} data-nav>
                  <Icon name={preview.playing === pickSrc ? 'pause' : 'play'} size={16} />
                </button>
              )}
            </div>
            <span className="field__hint">Bare musikk du har rett til å bruke. Skjold henter ikke fra YouTube eller strømmetjenester.</span>
          </form>
          {preview.failed && preview.failed === pickSrc && <p className="field__hint">Nettleseren kan ikke spille av denne her, men serveren sjekker filen når du lagrer.</p>}
          {has && admin?.file && <p className="field__hint">Den gamle sangen tas vare på som {admin.file}.bak i mappen.</p>}
        </>
      )}

      {error && (
        <p className="theme-dlg__error" role="alert">
          <Icon name="info" size={16} /> {error}
        </p>
      )}
      {admin?.folder && <p className="theme-dlg__folder" title="Mappen til serien eller filmen">{admin.folder}</p>}
    </Modal>
  );
}
