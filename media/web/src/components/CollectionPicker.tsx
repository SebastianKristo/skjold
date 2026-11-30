// Samlinger: «Ny samling»-dialogen og «Legg til i samling …» fra kortmenyen.
// Kortet kaller openCollectionPicker(item); <CollectionPickerHost /> (i AppShell) viser velgeren.
import { useEffect, useState, useSyncExternalStore, type FormEvent } from 'react';
import { collections } from '../api/collections';
import type { CollectionDetail, CollectionSummary, CollectionsResponse, ItemSummary } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { errorMessage } from '../utils/hooks';
import { Spinner } from './Feedback';
import { Icon } from './Icon';
import { Img } from './Img';
import { Modal } from './Modal';
import { useToast } from './Toast';
import '../styles/library.css';

// ───────────── Ny samling

interface NewProps {
  onClose: () => void;
  onCreated: (c: CollectionDetail) => void;
  /** Titler som legges i den nye samlingen med én gang. */
  itemIds?: string[];
  /** Admin + Jellyfin: tilby «Serverens». */
  serverAllowed: boolean;
}

export function NewCollectionDialog({ onClose, onCreated, itemIds, serverAllowed }: NewProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [kind, setKind] = useState<'personal' | 'server'>('personal');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setError('Gi samlingen et navn');
    setBusy(true);
    setError(null);
    try {
      onCreated(await collections.create({ name: name.trim(), description: description.trim() || null, kind, itemIds }));
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <Modal
      title="Ny samling"
      onClose={onClose}
      size="sm"
      footer={
        <>
          <button type="button" className="btn btn--secondary" onClick={onClose} data-nav>
            Avbryt
          </button>
          <button type="submit" form="new-collection" className="btn btn--white btn--pill" disabled={busy} data-nav>
            {busy ? <Spinner size={18} /> : 'Lag samling'}
          </button>
        </>
      }
    >
      <form id="new-collection" className="coll-form" onSubmit={submit}>
        <label className="field">
          <span className="field__label">Navn</span>
          <input className={`input ${error && !name.trim() ? 'is-invalid' : ''}`} value={name} onChange={(e) => setName(e.target.value)} maxLength={120} placeholder="F.eks. Søndagsfilmer" autoFocus />
        </label>
        <label className="field">
          <span className="field__label">Beskrivelse (valgfritt)</span>
          <textarea className="input textarea" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={2000} />
        </label>
        {serverAllowed && (
          <fieldset className="field">
            <legend className="field__label">Hvem ser den?</legend>
            <div className="segmented coll-form__kind" role="radiogroup">
              <button type="button" role="radio" aria-checked={kind === 'personal'} className={kind === 'personal' ? 'is-active' : ''} onClick={() => setKind('personal')} data-nav>
                Personlig
              </button>
              <button type="button" role="radio" aria-checked={kind === 'server'} className={kind === 'server' ? 'is-active' : ''} onClick={() => setKind('server')} data-nav>
                Serverens
              </button>
            </div>
            <span className="field__hint">{kind === 'personal' ? 'Bare du ser den.' : 'Alle på serveren ser den. Bare administratorer kan endre den.'}</span>
          </fieldset>
        )}
        {error && (
          <p className="form__error" role="alert">
            {error}
          </p>
        )}
      </form>
    </Modal>
  );
}

// ───────────── Velgeren («Legg til i samling …»)

let current: ItemSummary | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

/** Åpner velgeren for en tittel (fra kortmenyen). */
export function openCollectionPicker(item: ItemSummary) {
  current = item;
  emit();
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function CollectionPickerHost() {
  const item = useSyncExternalStore(subscribe, () => current);
  if (!item) return null;
  return (
    <CollectionPicker
      key={item.id}
      item={item}
      onClose={() => {
        current = null;
        emit();
      }}
    />
  );
}

function CollectionPicker({ item, onClose }: { item: ItemSummary; onClose: () => void }) {
  const { user } = useAuth();
  const notify = useToast();
  const [data, setData] = useState<CollectionsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    const ctrl = new AbortController();
    collections
      .list(item.id, ctrl.signal)
      .then(setData)
      .catch((e) => !ctrl.signal.aborted && setError(errorMessage(e)));
    return () => ctrl.abort();
  }, [item.id]);

  const toggle = async (c: CollectionSummary) => {
    setBusy(c.id);
    try {
      const next = c.contains ? await collections.removeItems(c.id, [item.id]) : await collections.addItems(c.id, [item.id]);
      setData((d) => d && { ...d, collections: d.collections.map((x) => (x.id === c.id ? { ...x, contains: !c.contains, count: next.count } : x)) });
      notify(c.contains ? `Fjernet fra «${c.name}»` : `Lagt til i «${c.name}»`, 'success');
    } catch (e) {
      notify(errorMessage(e), 'error');
    } finally {
      setBusy(null);
    }
  };

  if (creating) {
    return (
      <NewCollectionDialog
        itemIds={[item.id]}
        serverAllowed={!!data?.server.canEdit}
        onClose={() => setCreating(false)}
        onCreated={(c) => {
          notify(`Lagt til i den nye samlingen «${c.name}»`, 'success');
          onClose();
        }}
      />
    );
  }

  const list = (data?.collections ?? []).filter((c) => c.canEdit);
  const title = item.type === 'episode' && item.showTitle ? `${item.showTitle}: ${item.title}` : item.title;

  return (
    <Modal title="Legg til i samling" onClose={onClose} size="sm">
      <p className="coll-pick__for">{title}</p>
      {error && <p className="form__error">{error}</p>}
      {!data && !error && (
        <div className="coll-pick__loading">
          <Spinner />
        </div>
      )}
      {data && (
        <ul className="coll-pick" role="list">
          <li>
            <button className="coll-pick__row coll-pick__row--new" onClick={() => setCreating(true)} data-nav>
              <span className="coll-pick__art coll-pick__art--new" aria-hidden>
                <Icon name="plus" size={20} />
              </span>
              <span className="coll-pick__name">Ny samling</span>
            </button>
          </li>
          {list.map((c) => (
            <li key={c.id}>
              <button className={`coll-pick__row ${c.contains ? 'is-on' : ''}`} onClick={() => void toggle(c)} disabled={busy === c.id} aria-pressed={!!c.contains} data-nav>
                <span className="coll-pick__art" aria-hidden>
                  <Img src={c.posterUrl} title={c.name} width={120} showTitle={false} />
                </span>
                <span className="coll-pick__name">
                  {c.name}
                  <span className="coll-pick__meta">
                    {c.kind === 'server' ? 'Serverens' : 'Personlig'} · {c.count} {c.count === 1 ? 'tittel' : 'titler'}
                  </span>
                </span>
                <span className="coll-pick__check" aria-hidden>
                  {busy === c.id ? <Spinner size={16} /> : c.contains ? <Icon name="check" size={16} strokeWidth={3} /> : null}
                </span>
              </button>
            </li>
          ))}
          {!list.length && <li className="coll-pick__empty">Du har ingen samlinger ennå.</li>}
        </ul>
      )}
      {user?.isAdmin && data && !data.server.supported && <p className="coll-pick__hint">{data.server.reason}</p>}
    </Modal>
  );
}
