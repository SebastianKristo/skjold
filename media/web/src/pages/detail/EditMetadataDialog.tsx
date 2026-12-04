/**
 * «Rediger <tittel>»: stor dialog med seksjoner til venstre (øverst på mobil) og skjema til høyre.
 * Låser per felt (låst = overskrives ikke når metadata oppdateres; endrer du et felt, låses det), sjangre/stikkord,
 * bilder fra metadata-kildene / disk / adresse, filinfo og avanserte valg. Lagres samlet med «Lagre endringer».
 */
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { api } from '../../api/endpoints';
import type { EditImageKind, ItemDetail, MetadataEditorInfo, MetadataField, MetadataPatch } from '../../api/types';
import { ErrorState, Spinner } from '../../components/Feedback';
import { Icon, type IconName } from '../../components/Icon';
import { Modal } from '../../components/Modal';
import { useToast } from '../../components/Toast';
import { errorMessage, useAsync } from '../../utils/hooks';
import { ChipInput, FieldRow, ImagePicker, MediaInfo, StarRating, useObjectUrlCleanup, type CandidateState, type PendingImage } from './metadataEditorParts';
import '../../styles/metaeditor.css';

type SectionId = 'general' | 'tags' | EditImageKind | 'info' | 'advanced';
type Values = Record<MetadataField, string | string[] | number | null>;

const LABEL: Record<MetadataField, string> = {
  title: 'Tittel',
  sortTitle: 'Sorteringstittel',
  originalTitle: 'Originaltittel',
  premiereDate: 'Først tilgjengelig',
  year: 'År',
  officialRating: 'Aldersgrense',
  rating: 'Vurdering',
  studios: 'Studio',
  tagline: 'Slagord',
  overview: 'Handling',
  genres: 'Sjangre',
  tags: 'Stikkord',
};

const IMAGE_LABEL: Record<EditImageKind, string> = { poster: 'Plakat', backdrop: 'Bakgrunn', logo: 'Logo', thumb: 'Stillbilde' };
const IMAGE_ICON: Record<EditImageKind, IconName> = { poster: 'image', backdrop: 'image', logo: 'sparkles', thumb: 'image' };
const LIST_FIELDS: MetadataField[] = ['genres', 'tags', 'studios'];

function same(a: unknown, b: unknown) {
  if (Array.isArray(a) || Array.isArray(b)) return JSON.stringify(a ?? []) === JSON.stringify(b ?? []);
  const n = (v: unknown) => (v === '' || v === undefined ? null : v);
  return n(a) === n(b);
}

export function EditMetadataDialog({
  item,
  info,
  onClose,
  onDone,
  onIdentify,
}: {
  item: ItemDetail;
  /** Ferdig hentet (blyanten på kortene): dialogen åpnes rett i skjemaet, uten «Henter metadata» først. */
  info?: MetadataEditorInfo;
  onClose: () => void;
  onDone: (d: ItemDetail) => void;
  /** «Fiks treff …» (bare filmer og serier). */
  onIdentify?: () => void;
}) {
  if (info) return <Editor key={item.id} title={`Rediger ${item.title}`} info={info} item={item} onClose={onClose} onDone={onDone} onIdentify={onIdentify} />;
  return <FetchingEditMetadataDialog item={item} onClose={onClose} onDone={onDone} onIdentify={onIdentify} />;
}

function FetchingEditMetadataDialog({
  item,
  onClose,
  onDone,
  onIdentify,
}: {
  item: ItemDetail;
  onClose: () => void;
  onDone: (d: ItemDetail) => void;
  onIdentify?: () => void;
}) {
  const info = useAsync((signal) => api.metadataEditor(item.id, signal), [item.id]);
  return (
    <EditorShell title={`Rediger ${item.title}`} info={info.data} loading={info.loading} error={info.error} onRetry={info.reload} item={item} onClose={onClose} onDone={onDone} onIdentify={onIdentify} />
  );
}

function EditorShell({
  title,
  info,
  loading,
  error,
  onRetry,
  item,
  onClose,
  onDone,
  onIdentify,
}: {
  title: string;
  info: MetadataEditorInfo | null | undefined;
  loading: boolean;
  error: unknown;
  onRetry: () => void;
  item: ItemDetail;
  onClose: () => void;
  onDone: (d: ItemDetail) => void;
  onIdentify?: () => void;
}) {
  // Blinket (eieren 4.12.2026): før åpnet blyanten først en dialog med «Henter metadata» og så skjemaet. Det var to
  // dialoger etter hverandre, så bakgrunnen tonet inn to ganger og siden under blinket. Nå vises ingenting de første
  // 600 ms (skjemaet er nesten alltid klart da). Kom «Henter metadata» likevel, tar skjemaet over uten ny inntoning.
  const [slow, setSlow] = useState(false);
  const spinnerShown = useRef(false);
  useEffect(() => {
    const t = window.setTimeout(() => setSlow(true), 600);
    return () => window.clearTimeout(t);
  }, []);
  if (!info) {
    if (!error && !slow) return null;
    spinnerShown.current = true;
    return (
      <Modal title={title} icon="pencil" size="xl" className="meta-modal" onClose={onClose}>
        <div className="meta-loading">{error ? <ErrorState error={error} onRetry={onRetry} /> : loading ? <Spinner label="Henter metadata" /> : null}</div>
      </Modal>
    );
  }
  return <Editor key={item.id} title={title} info={info} item={item} onClose={onClose} onDone={onDone} onIdentify={onIdentify} instant={spinnerShown.current} />;
}

function Editor({
  title,
  info,
  item,
  onClose,
  onDone,
  onIdentify,
  instant = false,
}: {
  title: string;
  info: MetadataEditorInfo;
  item: ItemDetail;
  onClose: () => void;
  onDone: (d: ItemDetail) => void;
  onIdentify?: () => void;
  /** Tar over etter «Henter metadata»: ingen ny inntoning av bakgrunn og ark. */
  instant?: boolean;
}) {
  const notify = useToast();
  const has = useCallback((f: MetadataField) => info.fields.includes(f), [info.fields]);
  const initial = useMemo(() => {
    const v = {} as Values;
    for (const f of info.fields) {
      const raw = info.values[f];
      v[f] = LIST_FIELDS.includes(f) ? (Array.isArray(raw) ? raw : []) : f === 'rating' ? (typeof raw === 'number' ? raw : null) : raw == null ? '' : String(raw);
    }
    return v;
  }, [info]);
  const [values, setValues] = useState<Values>(initial);
  const [locks, setLocks] = useState<Set<string>>(() => new Set(info.lockedFields));
  const [lockAll, setLockAll] = useState<boolean>(!!info.lockAll);
  const [images, setImages] = useState<Partial<Record<EditImageKind, PendingImage | null>>>({});
  const [cands, setCands] = useState<Partial<Record<EditImageKind, CandidateState>>>({});
  const [busy, setBusy] = useState<null | 'save' | 'refresh'>(null);
  useObjectUrlCleanup(images);

  const sections = useMemo(() => {
    const list: { id: SectionId; label: string; icon: IconName }[] = [{ id: 'general', label: 'Generelt', icon: 'pencil' }];
    if (has('genres') || has('tags')) list.push({ id: 'tags', label: has('tags') ? 'Stikkord og sjangre' : 'Sjangre', icon: 'tag' });
    for (const k of info.imageKinds) list.push({ id: k, label: IMAGE_LABEL[k], icon: IMAGE_ICON[k] });
    list.push({ id: 'info', label: 'Info', icon: 'info' });
    list.push({ id: 'advanced', label: 'Avansert', icon: 'wrench' });
    return list;
  }, [has, info.imageKinds]);
  const [section, setSection] = useState<SectionId>('general');
  const paneRef = useRef<HTMLDivElement>(null);
  const navRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    paneRef.current?.scrollTo({ top: 0 });
    // På mobil er seksjonene en vannrett liste: hold den valgte synlig
    navRef.current?.querySelector<HTMLElement>(`[data-section="${section}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [section]);

  // ----- endringer -----
  const changed = useMemo(() => info.fields.filter((f) => !same(values[f], initial[f])), [info.fields, values, initial]);
  const initialLocks = useMemo(() => new Set(info.lockedFields), [info.lockedFields]);
  const lockChanged = info.fields.some((f) => locks.has(f) !== initialLocks.has(f) && !(changed.includes(f) && locks.has(f)));
  const imageChanges = Object.entries(images).filter(([, p]) => p) as [EditImageKind, PendingImage][];
  const dirty = changed.length > 0 || lockChanged || lockAll !== !!info.lockAll || imageChanges.length > 0;
  const sectionDirty = (id: SectionId) =>
    id === 'general'
      ? changed.some((f) => !['genres', 'tags'].includes(f)) || info.fields.some((f) => !['genres', 'tags'].includes(f) && locks.has(f) !== initialLocks.has(f))
      : id === 'tags'
        ? changed.some((f) => f === 'genres' || f === 'tags') || ['genres', 'tags'].some((f) => locks.has(f) !== initialLocks.has(f))
        : id === 'advanced'
          ? lockAll !== !!info.lockAll
          : id === 'info'
            ? false
            : !!images[id as EditImageKind];

  const set = (f: MetadataField, v: Values[MetadataField]) => {
    setValues((s) => ({ ...s, [f]: v }));
    // Endrer du et felt, låses det (kan låses opp igjen før du lagrer)
    setLocks((l) => (l.has(f) ? l : new Set(l).add(f)));
  };
  const toggleLock = (f: MetadataField) =>
    setLocks((l) => {
      const n = new Set(l);
      if (n.has(f)) n.delete(f);
      else n.add(f);
      return n;
    });
  const lockProps = (f: MetadataField) => ({ locked: locks.has(f) || lockAll, onToggle: () => toggleLock(f), disabled: lockAll });
  const str = (f: MetadataField) => (values[f] as string) ?? '';
  const list = (f: MetadataField) => (values[f] as string[]) ?? [];

  // ----- bilder -----
  const loadCandidates = useCallback(
    (kind: EditImageKind) => {
      setCands((c) => ({ ...c, [kind]: { loading: true, error: null, list: c[kind]?.list ?? [] } }));
      api.imageCandidates(item.id, kind).then(
        (r) => setCands((c) => ({ ...c, [kind]: { loading: false, error: null, list: r.candidates } })),
        (e) => setCands((c) => ({ ...c, [kind]: { loading: false, error: errorMessage(e), list: [] } })),
      );
    },
    [item.id],
  );
  useEffect(() => {
    if ((info.imageKinds as string[]).includes(section) && !cands[section as EditImageKind]) loadCandidates(section as EditImageKind);
  }, [section, info.imageKinds, cands, loadCandidates]);
  const currentImage = (k: EditImageKind) => (k === 'poster' ? item.posterUrl : k === 'backdrop' ? item.backdropUrl : k === 'logo' ? item.logoUrl : item.thumbUrl);

  // ----- lagre -----
  const close = () => {
    if (busy) return;
    if (dirty && !window.confirm('Forkaste endringene du ikke har lagret?')) return;
    onClose();
  };

  const save = async () => {
    if (!dirty) return onClose();
    const patch: MetadataPatch = {};
    for (const f of changed) {
      const v = values[f];
      (patch as Record<string, unknown>)[f] = typeof v === 'string' ? (v.trim() === '' ? null : v.trim()) : v;
    }
    if (patch.title === null) {
      setSection('general');
      return notify('Tittel kan ikke være tom', 'error');
    }
    if (patch.year !== undefined && patch.year !== null) {
      const y = Number(patch.year);
      if (!Number.isInteger(y)) return notify('Skriv året med fire sifre', 'error');
      patch.year = y;
    }
    // Ny dato gir nytt år, med mindre året er endret for hånd
    if ('premiereDate' in patch && has('year') && !('year' in patch) && patch.premiereDate) patch.year = Number(String(patch.premiereDate).slice(0, 4));
    const lock = info.fields.filter((f) => locks.has(f) && !initialLocks.has(f) && !changed.includes(f));
    const unlock = info.fields.filter((f) => !locks.has(f) && (initialLocks.has(f) || changed.includes(f)));
    if (lock.length) patch.lock = lock;
    if (unlock.length) patch.unlock = unlock;
    if (info.lockAll !== null && lockAll !== !!info.lockAll) patch.lockAll = lockAll;

    setBusy('save');
    try {
      let d: ItemDetail | null = Object.keys(patch).length ? await api.patchItem(item.id, patch) : null;
      const urls: Partial<Record<EditImageKind, string | null>> = {};
      for (const [kind, p] of imageChanges) {
        try {
          const r = p.type === 'file' ? await api.uploadImage(item.id, kind, p.file) : await api.setImageFromUrl(item.id, kind, p.url);
          urls[kind] = r.url;
        } catch (e) {
          throw new Error(`${IMAGE_LABEL[kind]}: ${errorMessage(e)}`);
        }
      }
      if (!d) d = await api.item(item.id);
      // Nye bildeadresser (med versjon) så detaljsiden ikke viser de gamle fra nettleserens hurtigbuffer
      if (urls.poster) d = { ...d, posterUrl: urls.poster };
      if (urls.backdrop) d = { ...d, backdropUrl: urls.backdrop };
      if (urls.logo) d = { ...d, logoUrl: urls.logo };
      if (urls.thumb) d = { ...d, thumbUrl: urls.thumb };
      notify('Endringene er lagret', 'success');
      onDone(d);
    } catch (e) {
      notify(errorMessage(e), 'error');
      setBusy(null);
    }
  };

  const refreshNow = async () => {
    if (dirty && !window.confirm('Endringer du ikke har lagret, forsvinner. Oppdatere metadata likevel?')) return;
    setBusy('refresh');
    try {
      const d = await api.refresh(item.id);
      notify('Metadata er oppdatert. Låste felt er beholdt.', 'success');
      onDone(d);
    } catch (e) {
      notify(errorMessage(e), 'error');
      setBusy(null);
    }
  };

  // ----- tastatur i seksjonslisten -----
  const navKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const keys: Record<string, number> = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 };
    let i = sections.findIndex((s) => s.id === section);
    if (e.key in keys) i = (i + keys[e.key] + sections.length) % sections.length;
    else if (e.key === 'Home') i = 0;
    else if (e.key === 'End') i = sections.length - 1;
    else return;
    e.preventDefault();
    setSection(sections[i].id);
    e.currentTarget.querySelector<HTMLElement>(`[data-section="${sections[i].id}"]`)?.focus();
  };

  const isEpisode = item.type === 'episode';
  const fid = (f: string) => `meta-${f}`;

  return (
    <Modal
      title={title}
      icon="pencil"
      size="xl"
      className={`meta-modal${instant ? ' modal--instant' : ''}`}
      onClose={close}
      footer={
        <>
          <p className="meta-foot">
            <Icon name="lock" size={14} /> Låste felt overskrives ikke når metadata oppdateres.
          </p>
          <button type="button" className="btn btn--secondary" onClick={close} disabled={!!busy}>
            Avbryt
          </button>
          <button type="button" className="btn btn--primary" onClick={save} disabled={!!busy || !dirty}>
            {busy === 'save' ? <Spinner size={18} label="Lagrer" /> : 'Lagre endringer'}
          </button>
        </>
      }
    >
      <div className="meta-ed">
        <div className="meta-ed__nav" ref={navRef} role="tablist" aria-label="Seksjoner" aria-orientation="vertical" onKeyDown={navKey}>
          {sections.map((s) => (
            <button
              key={s.id}
              type="button"
              role="tab"
              id={`meta-tab-${s.id}`}
              data-section={s.id}
              aria-selected={section === s.id}
              aria-controls="meta-pane"
              tabIndex={section === s.id ? 0 : -1}
              className={`meta-ed__tab ${section === s.id ? 'is-active' : ''}`}
              onClick={() => setSection(s.id)}
            >
              <Icon name={s.icon} size={18} />
              <span>{s.label}</span>
              {sectionDirty(s.id) && <span className="meta-ed__dot" aria-label="endret" />}
            </button>
          ))}
        </div>

        <div className="meta-ed__pane" id="meta-pane" role="tabpanel" aria-labelledby={`meta-tab-${section}`} ref={paneRef} tabIndex={-1}>
          {section === 'general' && (
            <div className="meta-section">
              <h3 className="meta-section__title">Generelt</h3>
              {lockAll && <p className="meta-note">Alle felt er låst under «Avansert». Lås dem opp der for å låse enkeltfelt.</p>}
              {has('title') && (
                <FieldRow label={LABEL.title} htmlFor={fid('title')} lock={lockProps('title')}>
                  <input id={fid('title')} className="input" value={str('title')} onChange={(e) => set('title', e.target.value)} required />
                </FieldRow>
              )}
              {isEpisode && (
                <FieldRow label="Sesong og episode">
                  <p className="meta-readonly">
                    Sesong {item.seasonNumber ?? '–'} · Episode {item.episodeNumber ?? '–'}
                    {item.episodeEnd ? `–${item.episodeEnd}` : ''}
                    <span className="muted"> · settes av filnavnet</span>
                  </p>
                </FieldRow>
              )}
              {has('sortTitle') && (
                <FieldRow label={LABEL.sortTitle} htmlFor={fid('sortTitle')} lock={lockProps('sortTitle')} hint="Tom = sorteres etter tittelen.">
                  <input id={fid('sortTitle')} className="input" value={str('sortTitle')} placeholder={str('title')} onChange={(e) => set('sortTitle', e.target.value)} />
                </FieldRow>
              )}
              {has('originalTitle') && (
                <FieldRow label={LABEL.originalTitle} htmlFor={fid('originalTitle')} lock={lockProps('originalTitle')}>
                  <input id={fid('originalTitle')} className="input" value={str('originalTitle')} onChange={(e) => set('originalTitle', e.target.value)} />
                </FieldRow>
              )}
              {has('premiereDate') && (
                <FieldRow
                  label={isEpisode ? 'Sendt dato' : item.type === 'show' ? 'Først sendt' : LABEL.premiereDate}
                  htmlFor={fid('premiereDate')}
                  lock={lockProps('premiereDate')}
                  hint={has('year') && !str('premiereDate') && str('year') ? `Bare året er kjent: ${str('year')}.` : undefined}
                >
                  <input id={fid('premiereDate')} className="input meta-input--date" type="date" value={str('premiereDate')} onChange={(e) => set('premiereDate', e.target.value)} />
                </FieldRow>
              )}
              {has('officialRating') && (
                <FieldRow label={LABEL.officialRating} htmlFor={fid('officialRating')} lock={lockProps('officialRating')}>
                  <input
                    id={fid('officialRating')}
                    className="input meta-input--short"
                    list={info.ratingOptions.length ? 'meta-ratings' : undefined}
                    value={str('officialRating')}
                    placeholder="F.eks. 12"
                    onChange={(e) => set('officialRating', e.target.value)}
                  />
                  {info.ratingOptions.length > 0 && (
                    <datalist id="meta-ratings">
                      {info.ratingOptions.map((r) => (
                        <option key={r} value={r} />
                      ))}
                    </datalist>
                  )}
                </FieldRow>
              )}
              {has('rating') && (
                <FieldRow label={LABEL.rating} htmlFor={fid('rating')} lock={lockProps('rating')} hint="Vurderingen fra metadata-kildene som vises på siden (ikke din egen).">
                  <StarRating id={fid('rating')} value={values.rating as number | null} onChange={(v) => set('rating', v)} />
                </FieldRow>
              )}
              {has('studios') && (
                <FieldRow label={item.type === 'show' ? 'Kanal / studio' : LABEL.studios} htmlFor={fid('studios')} lock={lockProps('studios')}>
                  <ChipInput id={fid('studios')} label={LABEL.studios} values={list('studios')} onChange={(v) => set('studios', v)} placeholder="Legg til studio" />
                </FieldRow>
              )}
              {has('tagline') && (
                <FieldRow label={LABEL.tagline} htmlFor={fid('tagline')} lock={lockProps('tagline')}>
                  <input id={fid('tagline')} className="input" value={str('tagline')} onChange={(e) => set('tagline', e.target.value)} />
                </FieldRow>
              )}
              {has('overview') && (
                <FieldRow label={LABEL.overview} htmlFor={fid('overview')} lock={lockProps('overview')}>
                  <textarea id={fid('overview')} className="input textarea" rows={7} value={str('overview')} onChange={(e) => set('overview', e.target.value)} />
                </FieldRow>
              )}
            </div>
          )}

          {section === 'tags' && (
            <div className="meta-section">
              <h3 className="meta-section__title">{has('tags') ? 'Stikkord og sjangre' : 'Sjangre'}</h3>
              {has('genres') && (
                <FieldRow label={LABEL.genres} htmlFor={fid('genres')} lock={lockProps('genres')} hint="Enter eller komma legger til. Sjangrene brukes i filtrene og radene på Hjem.">
                  <ChipInput id={fid('genres')} label={LABEL.genres} values={list('genres')} onChange={(v) => set('genres', v)} placeholder="Legg til sjanger" />
                </FieldRow>
              )}
              {has('tags') && (
                <FieldRow label={LABEL.tags} htmlFor={fid('tags')} lock={lockProps('tags')} hint="Egne stikkord, for eksempel «julefilm» eller «4K-remaster».">
                  <ChipInput id={fid('tags')} label={LABEL.tags} values={list('tags')} onChange={(v) => set('tags', v)} placeholder="Legg til stikkord" />
                </FieldRow>
              )}
            </div>
          )}

          {(info.imageKinds as string[]).includes(section) && (
            <div className="meta-section">
              <h3 className="meta-section__title">{IMAGE_LABEL[section as EditImageKind]}</h3>
              <ImagePicker
                key={section}
                kind={section as EditImageKind}
                label={IMAGE_LABEL[section as EditImageKind]}
                current={currentImage(section as EditImageKind)}
                pending={images[section as EditImageKind] ?? null}
                candidates={cands[section as EditImageKind]}
                onPick={(p) => setImages((s) => ({ ...s, [section]: p }))}
                onReload={() => loadCandidates(section as EditImageKind)}
                onError={(m) => notify(m, 'error')}
              />
            </div>
          )}

          {section === 'info' && (
            <div className="meta-section">
              <h3 className="meta-section__title">Info</h3>
              <MediaInfo item={item} />
            </div>
          )}

          {section === 'advanced' && (
            <div className="meta-section">
              <h3 className="meta-section__title">Avansert</h3>
              {info.lockAll !== null && (
                <div className="meta-option">
                  <div>
                    <b>Lås alle felt</b>
                    <p className="muted">Medie-motoren endrer ingen felt på dette elementet når metadata oppdateres, heller ikke de ulåste.</p>
                  </div>
                  <button type="button" role="switch" aria-checked={lockAll} aria-label="Lås alle felt" className={`switch ${lockAll ? 'is-on' : ''}`} onClick={() => setLockAll(!lockAll)}>
                    <span className="switch__knob" />
                  </button>
                </div>
              )}
              <div className="meta-option">
                <div>
                  <b>Lås opp alle felt</b>
                  <p className="muted">Fjerner låsene på alle feltene når du lagrer, så de kan oppdateres fra metadata-kildene igjen.</p>
                </div>
                <button type="button" className="btn btn--sm btn--secondary" onClick={() => setLocks(new Set())} disabled={!info.fields.some((f) => locks.has(f))}>
                  Lås opp
                </button>
              </div>
              <div className="meta-option">
                <div>
                  <b>Oppdater metadata nå</b>
                  <p className="muted">Henter tekst og bilder på nytt fra metadata-kildene. Låste felt beholdes.</p>
                </div>
                <button type="button" className="btn btn--sm btn--secondary" onClick={refreshNow} disabled={!!busy}>
                  {busy === 'refresh' ? <Spinner size={16} label="Oppdaterer" /> : <Icon name="refresh" size={16} />} Oppdater
                </button>
              </div>
              {onIdentify && (item.type === 'movie' || item.type === 'show') && (
                <div className="meta-option">
                  <div>
                    <b>Fiks treff</b>
                    <p className="muted">Feil film eller serie? Søk opp riktig treff hos metadata-kildene.</p>
                  </div>
                  <button
                    type="button"
                    className="btn btn--sm btn--secondary"
                    onClick={() => {
                      if (dirty && !window.confirm('Endringer du ikke har lagret, forsvinner. Gå videre?')) return;
                      onIdentify();
                    }}
                    disabled={!!busy}
                  >
                    <Icon name="link" size={16} /> Fiks treff …
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
