// «Topp treff» under søkefeltet i toppfeltet (eierens valg 30.11.2026): mens du skriver vises de beste treffene –
// filmer, serier, episoder og personer – med plakat eller portrett, type og bibliotek. Enter eller «Vis flere
// resultater» åpner hele søkesiden. Piltastene flytter markeringen, Escape lukker.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api/endpoints';
import type { ItemSummary, Library, Person, SearchResponse } from '../api/types';
import { episodeCode, itemHref } from '../utils/format';
import { Icon } from './Icon';
import { Img } from './Img';
import { usePlay } from './PlayContext';

type Hit = { kind: 'item'; item: ItemSummary; score: number } | { kind: 'person'; person: Person; score: number };

const MAX = 8;

/** How well a name matches the query: exact 4, starts with 3, a word starts with 2, contains 1 (testable). */
export function matchScore(name: string, q: string): number {
  const n = name.toLocaleLowerCase('nb').normalize('NFKD').replace(/[̀-ͯ']/g, '');
  const s = q.toLocaleLowerCase('nb').normalize('NFKD').replace(/[̀-ͯ']/g, '').trim();
  if (!s) return 0;
  if (n === s) return 4;
  if (n.startsWith(s)) return 3;
  if (n.split(/[\s:–-]+/).some((w) => w.startsWith(s))) return 2;
  return n.includes(s) ? 1 : 0;
}

/** Films and shows before episodes, people mixed in by how well their name matches. */
export function topHits(r: SearchResponse, q: string): Hit[] {
  const items: Hit[] = [
    ...r.movies.map((item) => ({ kind: 'item' as const, item, score: matchScore(item.title, q) + 0.3 })),
    ...r.shows.map((item) => ({ kind: 'item' as const, item, score: matchScore(item.title, q) + 0.35 })),
    ...r.episodes.map((item) => ({ kind: 'item' as const, item, score: Math.max(matchScore(item.title, q), matchScore(item.showTitle ?? '', q)) - 0.2 })),
    ...r.people.map((person) => ({ kind: 'person' as const, person, score: matchScore(person.name, q) })),
  ];
  // stable: keeps the server's order within the same score
  return items.map((h, i) => ({ h, i })).sort((a, b) => b.h.score - a.h.score || a.i - b.i).map((x) => x.h).slice(0, MAX);
}

let librariesCache: Promise<Library[]> | null = null;
/** Library name per kind when there is exactly one library of that kind (the summaries carry no library id). */
function useLibraryNames() {
  const [names, setNames] = useState<{ movies?: string; shows?: string }>({});
  useEffect(() => {
    librariesCache ??= api.libraries().catch(() => [] as Library[]);
    let live = true;
    const one = (libs: Library[], t: Library['type']) => {
      const l = libs.filter((x) => x.type === t);
      return l.length === 1 ? l[0]!.name : undefined;
    };
    void librariesCache.then((libs) => live && setNames({ movies: one(libs, 'movies'), shows: one(libs, 'shows') }));
    return () => {
      live = false;
    };
  }, []);
  return names;
}

const TYPE: Record<string, string> = { movie: 'Film', show: 'Serie', season: 'Sesong', episode: 'Episode' };

interface Props {
  query: string;
  /** Moves the highlight; Enter on a highlighted hit opens it (the parent owns the input). */
  active: number;
  onActive: (i: number) => void;
  onCount: (n: number) => void;
  onPick: () => void;
  /** Registers the function that opens the highlighted hit. */
  openRef: React.MutableRefObject<(() => boolean) | null>;
}

export function SearchDropdown({ query, active, onActive, onCount, onPick, openRef }: Props) {
  const navigate = useNavigate();
  const { play } = usePlay();
  const libraries = useLibraryNames();
  const [res, setRes] = useState<{ q: string; hits: Hit[] } | null>(null);
  const [loading, setLoading] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const q = query.trim();

  useEffect(() => {
    if (q.length < 2) {
      setRes(null);
      return;
    }
    const ctrl = new AbortController();
    setLoading(true);
    const t = setTimeout(() => {
      api
        .search(q, ctrl.signal)
        .then((r) => setRes({ q, hits: topHits(r, q) }))
        .catch(() => undefined)
        .finally(() => setLoading(false));
    }, 180);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [q]);

  const hits = useMemo(() => res?.hits ?? [], [res]);
  useEffect(() => onCount(hits.length), [hits.length, onCount]);

  const hrefOf = (h: Hit) => (h.kind === 'item' ? itemHref(h.item) : `/person/${encodeURIComponent(h.person.id)}`);
  openRef.current = () => {
    const h = hits[active];
    if (!h) return false;
    navigate(hrefOf(h));
    onPick();
    return true;
  };

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-hit="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  if (q.length < 2) return null;
  const more = `/search?q=${encodeURIComponent(q)}`;

  return (
    <div className="sdrop" role="listbox" aria-label={`Topp treff for ${q}`} onMouseDown={(e) => e.preventDefault()}>
      <div className="sdrop__head">Topp treff for «{q}»</div>
      <div className="sdrop__list" ref={listRef}>
        {hits.length === 0 ? (
          <div className="sdrop__empty">{loading || res?.q !== q ? 'Søker …' : 'Ingen treff.'}</div>
        ) : (
          hits.map((h, i) => {
            const on = i === active;
            if (h.kind === 'person') {
              return (
                <Link key={'p' + h.person.id} to={hrefOf(h)} className={`sdrop__row ${on ? 'is-active' : ''}`} data-hit={i} role="option" aria-selected={on} onMouseEnter={() => onActive(i)} onClick={onPick}>
                  <Img src={h.person.profileUrl} title={h.person.name} width={120} round className="sdrop__face" showTitle={false} />
                  <span className="sdrop__text">
                    <b>{h.person.name}</b>
                    <span>{h.person.knownFor || 'Person'}</span>
                  </span>
                </Link>
              );
            }
            const it = h.item;
            const code = it.type === 'episode' ? episodeCode(it) : null;
            const sub = it.type === 'episode' ? [it.showTitle, code].filter(Boolean).join(' · ') : [TYPE[it.type] ?? '', it.year].filter(Boolean).join(' · ');
            const lib = it.type === 'movie' ? libraries.movies : libraries.shows;
            return (
              <div key={'i' + it.id} className={`sdrop__row ${on ? 'is-active' : ''}`} data-hit={i} role="option" aria-selected={on} onMouseEnter={() => onActive(i)}>
                <Link to={hrefOf(h)} className="sdrop__main" onClick={onPick} tabIndex={-1}>
                  <Img src={it.type === 'episode' ? it.thumbUrl ?? it.posterUrl : it.posterUrl} title={it.title} width={120} className={`sdrop__art ${it.type === 'episode' ? 'is-wide' : ''}`} showTitle={false} />
                  <span className="sdrop__text">
                    <b>{it.title}</b>
                    <span>{sub}</span>
                    {lib && <em>{lib}</em>}
                  </span>
                </Link>
                <button
                  type="button"
                  className="sdrop__play"
                  aria-label={`Spill av ${it.title}`}
                  tabIndex={-1}
                  onClick={() => {
                    play(it);
                    onPick();
                  }}
                >
                  <Icon name="play" size={18} />
                </button>
              </div>
            );
          })
        )}
      </div>
      <div className="sdrop__foot">
        <Link to={more} className="sdrop__more" onClick={onPick} tabIndex={-1}>
          Vis flere resultater
        </Link>
      </div>
    </div>
  );
}
