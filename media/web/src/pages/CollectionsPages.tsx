// Samlinger: flisene («Samlinger»-fanen i biblioteket og /collections) og én samling (/collections/:id).
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { collections } from '../api/collections';
import type { CollectionDetail, CollectionSummary, CollectionsResponse, ItemSummary } from '../api/types';
import { NewCollectionDialog } from '../components/CollectionPicker';
import { EmptyState, ErrorState, PageLoader, Spinner } from '../components/Feedback';
import { Icon } from '../components/Icon';
import { Img } from '../components/Img';
import { MediaCard } from '../components/MediaCard';
import { Modal } from '../components/Modal';
import { posterVars, usePosterSize } from '../components/PageHeader';
import { playHref } from '../components/PlayContext';
import { useToast } from '../components/Toast';
import { playableItems, setQueue, shuffled } from '../player/queue';
import { errorMessage, useDocumentTitle } from '../utils/hooks';
import '../styles/library.css';

/** «BIBLIOTEK / FILMER» øverst til venstre på biblioteksidene. */
export function Breadcrumb({ parts }: { parts: string[] }) {
  return (
    <nav className="lib-crumb" aria-label="Plassering">
      {parts.map((p, i) => (
        <span key={i} className="lib-crumb__part" aria-current={i === parts.length - 1 ? 'page' : undefined}>
          {i > 0 && (
            <span className="lib-crumb__sep" aria-hidden>
              /
            </span>
          )}
          {p}
        </span>
      ))}
    </nav>
  );
}

const countText = (n: number) => `${n.toLocaleString('nb-NO')} ${n === 1 ? 'tittel' : 'titler'}`;

function CollectionTile({ c }: { c: CollectionSummary }) {
  const posters = c.posters.length ? c.posters : c.posterUrl ? [c.posterUrl] : [];
  return (
    <Link to={`/collections/${encodeURIComponent(c.id)}`} className="coll-tile" data-nav aria-label={`${c.name}, ${countText(c.count)}`}>
      <div className={`coll-tile__art ${posters.length >= 4 ? 'is-mosaic' : ''}`}>
        {posters.length >= 4 ? (
          posters.slice(0, 4).map((p, i) => <Img key={i} src={p} title={c.name} width={220} showTitle={false} />)
        ) : (
          <Img src={posters[0] ?? null} title={c.name} width={342} />
        )}
        <span className={`coll-tile__kind ${c.kind === 'server' ? 'is-server' : ''}`}>{c.kind === 'server' ? 'Server' : 'Personlig'}</span>
      </div>
      <div className="coll-tile__name">{c.name}</div>
      <div className="coll-tile__sub">{countText(c.count)}</div>
    </Link>
  );
}

/** «Samlinger»: tittel, «Dine og serverens.», «+ Ny samling» og flisene. */
export function CollectionsView() {
  const navigate = useNavigate();
  const [data, setData] = useState<CollectionsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const load = useCallback(() => {
    setError(null);
    collections
      .list()
      .then(setData)
      .catch((e) => setError(errorMessage(e)));
  }, []);
  useEffect(load, [load]);

  return (
    <section className="coll-view" aria-labelledby="coll-title">
      <header className="coll-view__head">
        <div>
          <h2 id="coll-title" className="coll-view__title">
            Samlinger
          </h2>
          <p className="coll-view__sub">Dine og serverens.</p>
        </div>
        <button className="btn btn--white btn--pill coll-view__new" onClick={() => setCreating(true)} data-nav>
          <Icon name="plus" size={18} strokeWidth={2.4} />
          Ny samling
        </button>
      </header>
      {error && <ErrorState error={error} onRetry={load} />}
      {!data && !error && <PageLoader />}
      {data && data.collections.length === 0 && <p className="coll-view__empty">Det finnes ingen samlinger ennå.</p>}
      {data && data.collections.length > 0 && (
        <div className="coll-grid">
          {data.collections.map((c) => (
            <CollectionTile key={c.id} c={c} />
          ))}
        </div>
      )}
      {creating && (
        <NewCollectionDialog serverAllowed={!!data?.server.canEdit} onClose={() => setCreating(false)} onCreated={(c) => navigate(`/collections/${encodeURIComponent(c.id)}`)} />
      )}
    </section>
  );
}

/** `/collections` */
export function CollectionsPage() {
  useDocumentTitle('Samlinger');
  const [size] = usePosterSize();
  return (
    <div className="library page" style={posterVars(size)}>
      <div className="lib-head">
        <Breadcrumb parts={['Bibliotek', 'Samlinger']} />
      </div>
      <CollectionsView />
    </div>
  );
}

/** «Spill alle» / «Bland»: filmer spilles som de er, serier blir episodene sine. */
async function playAll(items: ItemSummary[], shuffle: boolean): Promise<ItemSummary[]> {
  const order = shuffle ? shuffled(items) : items;
  const lists: ItemSummary[][] = [];
  for (const it of order) lists.push(await playableItems(it).catch(() => []));
  return lists.flat();
}

/** `/collections/:id` */
export function CollectionPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const notify = useToast();
  const [size] = usePosterSize();
  const [data, setData] = useState<CollectionDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [starting, setStarting] = useState(false);
  useDocumentTitle(data?.name ?? 'Samling');

  const load = useCallback(() => {
    setError(null);
    collections
      .get(id)
      .then(setData)
      .catch((e) => setError(errorMessage(e)));
  }, [id]);
  useEffect(load, [load]);

  if (error) return <div className="page page--padded-top"><ErrorState error={error} onRetry={load} /></div>;
  if (!data) return <PageLoader />;

  const start = async (shuffle: boolean) => {
    setStarting(true);
    try {
      const list = await playAll(data.items, shuffle);
      if (!list.length) return notify('Fant ingenting å spille av', 'error');
      setQueue(list.slice(1));
      navigate(playHref(list[0]!.id, { t: 0 }));
    } finally {
      setStarting(false);
    }
  };
  const removeItem = async (item: ItemSummary) => {
    try {
      setData(await collections.removeItems(data.id, [item.id]));
      notify(`Fjernet «${item.title}» fra samlingen`, 'success');
    } catch (e) {
      notify(errorMessage(e), 'error');
    }
  };
  const remove = async () => {
    if (!window.confirm(`Slette samlingen «${data.name}»? Titlene blir værende i biblioteket.`)) return;
    try {
      await collections.remove(data.id);
      notify('Samlingen er slettet', 'success');
      navigate('/collections');
    } catch (e) {
      notify(errorMessage(e), 'error');
    }
  };

  return (
    <div className="library page coll-page" style={posterVars(size)}>
      <div className="lib-head">
        <Breadcrumb parts={['Bibliotek', 'Samlinger', data.name]} />
      </div>
      <header className="coll-hero">
        <div className={`coll-hero__art ${data.posters.length >= 4 ? 'is-mosaic' : ''}`} aria-hidden>
          {data.posters.length >= 4 ? (
            data.posters.slice(0, 4).map((p, i) => <Img key={i} src={p} title={data.name} width={220} showTitle={false} />)
          ) : (
            <Img src={data.posterUrl} title={data.name} width={342} />
          )}
        </div>
        <div className="coll-hero__text">
          <span className={`coll-tile__kind coll-tile__kind--inline ${data.kind === 'server' ? 'is-server' : ''}`}>{data.kind === 'server' ? 'Serverens samling' : 'Personlig samling'}</span>
          <h1 className="coll-hero__title">{data.name}</h1>
          <p className="coll-hero__count">{countText(data.count)}</p>
          {data.description && <p className="coll-hero__desc">{data.description}</p>}
          <div className="coll-hero__actions">
            <button className="btn btn--white btn--pill" onClick={() => void start(false)} disabled={!data.items.length || starting} data-nav>
              {starting ? <Spinner size={18} /> : <Icon name="play" size={18} />}
              Spill alle
            </button>
            <button className="btn btn--secondary btn--pill" onClick={() => void start(true)} disabled={!data.items.length || starting} data-nav>
              <Icon name="shuffle" size={18} />
              Bland
            </button>
            {data.canEdit && (
              <>
                <button className={`btn btn--secondary btn--pill ${editing ? 'is-on' : ''}`} onClick={() => setEditing((e) => !e)} aria-pressed={editing} disabled={!data.items.length} data-nav>
                  <Icon name={editing ? 'check' : 'pencil'} size={18} />
                  {editing ? 'Ferdig' : 'Fjern titler'}
                </button>
                <button className="phead__icon" onClick={() => setRenaming(true)} aria-label="Gi nytt navn" title="Gi nytt navn" data-nav>
                  <Icon name="edit" size={19} />
                </button>
                <button className="phead__icon coll-hero__delete" onClick={() => void remove()} aria-label="Slett samlingen" title="Slett samlingen" data-nav>
                  <Icon name="trash" size={19} />
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      {data.items.length === 0 ? (
        <EmptyState icon="stack" title="Samlingen er tom">
          Legg til titler fra kortmenyen (⋮ › «Legg til i samling …»).
        </EmptyState>
      ) : (
        <div className={`poster-grid coll-items ${editing ? 'is-editing' : ''}`}>
          {data.items.map((it) => (
            <div key={it.id} className="coll-items__cell">
              <MediaCard item={it} />
              {editing && (
                <button className="coll-items__remove" onClick={() => void removeItem(it)} aria-label={`Fjern ${it.title} fra samlingen`} title="Fjern fra samlingen" data-nav>
                  <Icon name="close" size={16} strokeWidth={2.6} />
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {renaming && <RenameDialog c={data} onClose={() => setRenaming(false)} onSaved={(c) => (setData(c), setRenaming(false))} />}
    </div>
  );
}

function RenameDialog({ c, onClose, onSaved }: { c: CollectionDetail; onClose: () => void; onSaved: (c: CollectionDetail) => void }) {
  const [name, setName] = useState(c.name);
  const [description, setDescription] = useState(c.description ?? '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      onSaved(await collections.update(c.id, { name: name.trim(), description: description.trim() || null }));
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };
  return (
    <Modal
      title="Endre samlingen"
      onClose={onClose}
      size="sm"
      footer={
        <>
          <button type="button" className="btn btn--secondary" onClick={onClose} data-nav>
            Avbryt
          </button>
          <button type="submit" form="rename-collection" className="btn btn--white btn--pill" disabled={busy || !name.trim()} data-nav>
            Lagre
          </button>
        </>
      }
    >
      <form id="rename-collection" className="coll-form" onSubmit={save}>
        <label className="field">
          <span className="field__label">Navn</span>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} autoFocus />
        </label>
        <label className="field">
          <span className="field__label">Beskrivelse</span>
          <textarea className="input textarea" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={2000} />
        </label>
        {error && <p className="form__error">{error}</p>}
      </form>
    </Modal>
  );
}
