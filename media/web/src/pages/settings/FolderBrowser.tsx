import '../../styles/folderBrowser.css';
import { useEffect, useState } from 'react';
import { api } from '../../api/endpoints';
import type { FsListing } from '../../api/types';
import { ErrorState, Spinner } from '../../components/Feedback';
import { Icon } from '../../components/Icon';
import { Modal } from '../../components/Modal';
import { errorMessage } from '../../utils/hooks';

function join(base: string, dir: string): string {
  if (dir.startsWith('/') || /^[A-Za-z]:[\\/]/.test(dir)) return dir;
  const sep = base.includes('\\') && !base.includes('/') ? '\\' : '/';
  return base.endsWith(sep) ? `${base}${dir}` : `${base}${sep}${dir}`;
}

export function FolderBrowser({
  initial,
  shortcuts = [],
  onPick,
  onClose,
}: {
  initial?: string;
  shortcuts?: string[];
  onPick: (path: string) => void;
  onClose: () => void;
}) {
  const [history, setHistory] = useState<{ paths: (string | undefined)[]; at: number }>({ paths: [initial], at: 0 });
  const [listing, setListing] = useState<FsListing | null>(null);
  const [error, setError] = useState('');
  const [manual, setManual] = useState(initial ?? '');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState('');
  const [reverse, setReverse] = useState(false);
  const [places, setPlaces] = useState<string[]>([]);
  const path = history.paths[history.at];
  useEffect(() => {
    let live = true;
    setError('');
    setListing(null);
    setSelected('');
    setQuery('');
    setManual(path ?? '');
    api.fs(path).then(
      (l) => {
        if (!live) return;
        setListing(l);
        setManual((current) => (current === (path ?? '') ? l.path : current));
        if (!l.parent)
          setPlaces(
            l.dirs.filter((n) => ['media', 'mnt', 'srv', 'home', 'volumes', 'data'].includes(n.toLowerCase())).map((n) => join(l.path, n)),
          );
      },
      (e) => {
        if (live) setError(errorMessage(e));
      },
    );
    return () => {
      live = false;
    };
  }, [history]);
  function open(p?: string) {
    setHistory((h) => ({ paths: [...h.paths.slice(0, h.at + 1), p], at: h.at + 1 }));
  }
  const dirs = (listing?.dirs ?? []).filter((n) => n.toLowerCase().includes(query.trim().toLowerCase()));
  if (reverse) dirs.reverse();
  const selectedPath = selected || listing?.path;
  const crumbs = listing?.path.split(/(?<=[/\\])/).filter(Boolean) ?? [];
  const ready = listing && manual === listing.path && selectedPath && (selected || !query.trim());
  return (
    <Modal
      size="xl"
      className="folders"
      title="Velg mappe på serveren"
      onClose={onClose}
      footer={
        <>
          <div className="folders__picked">
            <small>{selected ? 'Valgt mappe' : 'Gjeldende mappe'}</small>
            <div>{selectedPath}</div>
          </div>
          <button className="btn btn--secondary" onClick={onClose}>
            Avbryt
          </button>
          <button className="btn btn--primary" disabled={!ready} onClick={() => selectedPath && onPick(selectedPath)}>
            Velg mappe
          </button>
        </>
      }
    >
      <form
        className="folders__bar"
        onSubmit={(e) => {
          e.preventDefault();
          open(manual.trim() || undefined);
        }}
      >
        <button
          type="button"
          aria-label="Tilbake"
          disabled={history.at === 0}
          onClick={() => setHistory({ ...history, at: history.at - 1 })}
        >
          ←
        </button>
        <button
          type="button"
          aria-label="Frem"
          disabled={history.at === history.paths.length - 1}
          onClick={() => setHistory({ ...history, at: history.at + 1 })}
        >
          →
        </button>
        <button type="button" aria-label="Opp ett nivå" disabled={!listing?.parent} onClick={() => open(listing?.parent ?? undefined)}>
          ↑
        </button>
        <input className="input mono" value={manual} onChange={(e) => setManual(e.target.value)} aria-label="Sti" />
        <button>Gå</button>
      </form>
      <div className="folders__split">
        <div className="folders__places">
          <small>Plasseringer</small>
          <button onClick={() => open()}>Hele serveren</button>
          {[...new Set([...places, ...shortcuts])].map((p) => (
            <button key={p} onClick={() => open(p)}>
              {p}
            </button>
          ))}
        </div>
        <div className="folders__pane">
          <input
            className="input"
            type="search"
            aria-label="Søk i denne mappen"
            placeholder="Søk i denne mappen"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelected('');
            }}
          />
          {error ? (
            <ErrorState error={error} onRetry={() => open(path)} />
          ) : !listing ? (
            <Spinner />
          ) : (
            <>
              <div className="folders__crumbs">
                {crumbs.map((part, j) => (
                  <button key={j} onClick={() => open(crumbs.slice(0, j + 1).join(''))}>
                    {part}
                  </button>
                ))}
              </div>
              <button className="folders__sort" onClick={() => setReverse(!reverse)}>
                Navn {reverse ? '↓' : '↑'} · {dirs.length}
              </button>
              <div className="folders__list" key={listing.path}>
                {!dirs.length && <p>{query ? 'Ingen treff i mappen.' : 'Ingen undermapper.'}</p>}
                {dirs.map((n) => {
                  const target = join(listing.path, n);
                  return (
                    <div key={n} className={selected === target ? 'chosen' : ''}>
                      <button
                        aria-pressed={selected === target}
                        onClick={() => setSelected(target)}
                        onDoubleClick={() => open(target)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            open(target);
                          }
                        }}
                      >
                        <Icon name="folder" size={20} />
                        {n}
                      </button>
                      <button aria-label={'Åpne ' + n} onClick={() => open(target)}>
                        ›
                      </button>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}
