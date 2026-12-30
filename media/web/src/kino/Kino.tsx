import { matches } from './search';
import { useState, useEffect, useRef, type ReactNode } from 'react';
import { Icon as I, type IconName } from '../components/Icon';
import { api } from '../api/endpoints';
import { playHref } from '../components/PlayContext';
import { Tools, TextCenter, PreviewPlayer } from './Tools';
import './kino.css';

export type Film = {
  cast?: { name: string; role: string; pic?: string | null }[];
  versions?: string[];
  id: string;
  title: string;
  back: string;
  poster: string;
  logo?: string | null;
  year: number;
  min: number;
  score: number;
  genre: string;
  about: string;
  progress: number;
  played?: boolean;
  ep: string;
  badges: string[];
  age: string;
  fav: boolean;
  sub?: boolean;
  trailer?: string | null;
};
const nav = ['Hjem', 'Filmer', 'Serier', 'Direkte-TV', 'Min liste'];
const extras = ['Samlinger', 'Hva skal vi se?', 'Se sammen', 'Profil', 'Utseende'];
const admins = ['Undertekster', 'Serveroversikt', 'Bibliotekhelse', 'Metadata', 'Vedlikehold'];
const themes = ['Kino', 'Original', 'OLED', 'Glass', 'Kompakt', 'Lyst'];
const duration = (m: number) =>
  [m >= 60 ? Math.floor(m / 60) + ' t' : '', m % 60 ? (m % 60) + ' min' : ''].filter(Boolean).join(' ');
function Info({ f }: { f: Film }) {
  return (
    <div className="kmeta">
      {!!f.score && (
        <strong>
          <I name="star" size={15} filled /> {f.score.toFixed(1).replace('.', ',')}
        </strong>
      )}
      {[f.year || '', duration(f.min), f.genre.split(' · ')[0]].filter(Boolean).map((s) => (
        <span key={s}>{s}</span>
      ))}
      {[f.age, ...f.badges].filter(Boolean).map((s) => (
        <small key={s}>{s}</small>
      ))}
    </div>
  );
}
function Picture({ src }: { src: string }) {
  return (
    <img
      alt=""
      src={src}
      onError={(e) => {
        if (!e.currentTarget.src.endsWith('fjord.jpg')) e.currentTarget.src = '/fjord.jpg';
      }}
    />
  );
}
function Rail({ title, children, all }: { title: string; children: ReactNode; all: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  return (
    <section className="krail">
      <div className="kline">
        <button onClick={all}>
          <h2>{title}</h2>
          <I name="chevronRight" size={20} />
        </button>
        <div />
        {[-1, 1].map((d) => (
          <button
            key={d}
            aria-label={(d < 0 ? 'Forrige ' : 'Neste ') + title}
            onClick={() =>
              ref.current?.scrollBy({
                left: d * ref.current.clientWidth * 0.85,
                behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'instant' : 'smooth',
              })
            }
          >
            <I name={d < 0 ? 'chevronLeft' : 'chevronRight'} size={20} />
          </button>
        ))}
      </div>
      <div className="kstrip" ref={ref}>
        {children}
      </div>
    </section>
  );
}
function Dialog({ close, children }: { close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label="Skjold"
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div>
        <button className="kclose" aria-label="Lukk" onClick={close}>
          <I name="close" />
        </button>
        {children}
      </div>
    </dialog>
  );
}
function Details({ film }: { film: Film }) {
  return (
    <>
      {film.versions?.length ? <p>Utgaver · {film.versions.join(' / ')}</p> : null}
      {film.cast?.length ? (
        <>
          <h2>Medvirkende</h2>
          <div className="kstrip kcast">
            {film.cast.map((c) => (
              <div key={c.name + c.role}>
                {c.pic ? <img src={c.pic} alt="" /> : <strong>{c.name[0]}</strong>}
                <b>{c.name}</b>
                <span>{c.role}</span>
              </div>
            ))}
          </div>
        </>
      ) : null}
    </>
  );
}
export function Kino({
  initial,
  admin,
  name,
  demo = false,
  recent,
  resume,
}: {
  recent?: string[];
  resume?: string[];
  initial: Film[];
  admin: boolean;
  name: string;
  demo?: boolean;
}) {
  const [films, setFilms] = useState(initial),
    [page, change] = useState('Hjem'),
    [menu, toggle] = useState(false),
    [index, slide] = useState(0),
    [selected, select] = useState<Film>(),
    [mode, setMode] = useState(''),
    [q, query] = useState(''),
    [genre, pick] = useState(''),
    [error, fail] = useState(''),
    [auto, rotate] = useState(false),
    [limit, time] = useState(180),
    [seed, shuffle] = useState(0),
    [rule, setRule] = useState('Høy vurdering'),
    [theme, setTheme] = useState(localStorage.getItem('kino-theme') || 'Kino'),
    [side, pin] = useState(localStorage.getItem('kino-side') === '1');
  const [offset, skip] = useState(0),
    [more, hasMore] = useState(true),
    [loading, load] = useState(false);
  const [results, found] = useState<Film[]>([]);
  const [order, arrange] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('kino-order') || '[]');
    } catch {
      return [];
    }
  });
  const pageSize = 48;
  async function extend() {
    load(true);
    fail('');
    try {
      const data = await api.items({ type: ['movie', 'show', 'episode'], sort: 'title', limit: pageSize, offset });
      const { convert } = await import('./Live');
      setFilms((old) => {
        const known = new Set(old.map((x) => x.id));
        return [...old, ...data.items.filter((x) => !known.has(x.id)).map(convert)];
      });
      skip(offset + data.items.length);
      hasMore(data.items.length > 0 && offset + data.items.length < data.total);
    } catch {
      fail('Kunne ikke laste flere titler.');
    } finally {
      load(false);
    }
  }
  const [heading, setHeading] = useState(''),
    [subset, setSubset] = useState<string[]>([]);
  const features = films.filter((f) => !f.ep || f.ep === 'Serie').slice(0, 5);
  if (!features.length) features.push(films[0]);
  const hero = features[index % features.length];
  const go = (p: string) => {
    change(p);
    toggle(false);
    select(undefined);
    setMode('');
    query('');
    pick('');
    fail('');
    window.scrollTo(0, 0);
  };
  const close = () => {
    select(undefined);
    setMode('');
    toggle(false);
    fail('');
  };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
      if (e.key === '/' && !selected && !(e.target instanceof HTMLInputElement)) {
        e.preventDefault();
        go('Søk');
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [selected]);
  useEffect(() => {
    if (!auto || selected || menu || page !== 'Hjem' || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = setInterval(() => {
      if (!document.hidden) slide((i) => (i + 1) % features.length);
    }, 12000);
    return () => clearInterval(timer);
  }, [auto, page, menu, selected, features.length]);
  useEffect(() => {
    found([]);
    if (demo || page !== 'Søk' || !q.trim()) return;
    const c = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const r = await api.search(q, c.signal);
        const { convert } = await import('./Live');
        if (!c.signal.aborted) found([...r.movies, ...r.shows, ...r.episodes].map(convert));
      } catch {
        if (!c.signal.aborted) fail('Serversøket mislyktes. Viser lokale treff.');
      }
    }, 300);
    return () => {
      clearTimeout(timer);
      c.abort();
    };
  }, [page, q, demo]);
  const update = (f: Film) => {
    const replace = (x: Film) => (x.id === f.id ? f : x);
    setFilms((a) => a.map(replace));
    found((a) => a.map(replace));
    select((x) => x && replace(x));
  };
  const fav = async (f: Film) => {
    try {
      const b = demo ? !f.fav : (await api.setFavorite(f.id, !f.fav)).favorite;
      if (!films.some((x) => x.id === f.id)) setFilms((a) => [...a, f]);
      update({ ...f, fav: b });
    } catch {
      fail('Kunne ikke oppdatere Min liste.');
    }
  };
  function act(f: Film, m = 'info') {
    if (!demo && m === 'play') {
      location.assign(f.ep === 'Serie' ? '/item/' + encodeURIComponent(f.id) : playHref(f.id));
      return;
    }
    select(f);
    setMode(m);
    fail('');
  }
  const button = (s: string, ico: IconName, fn: () => void, css = '') => (
    <button className={css} onClick={fn} title={s} aria-label={s}>
      <I name={ico} size={21} />
      {css !== 'kicon' && s}
    </button>
  );
  const actions = (f: Film) => (
    <div className="kactions">
      {button(
        f.ep === 'Serie' ? 'Episoder' : f.progress ? 'Fortsett' : 'Spill av',
        'play',
        () => act(f, 'play'),
        'kgold',
      )}
      {button(f.fav ? 'I min liste' : 'Min liste', f.fav ? 'check' : 'plus', () => fav(f), 'ksoft')}
      {(demo || (hero.trailer && /^https?:\/\//i.test(hero.trailer))) && f.id === hero.id && (
        <a
          className="ksoft ktrailer"
          target="_blank"
          rel="noreferrer"
          href={
            demo
              ? 'https://www.youtube.com/results?search_query=' + encodeURIComponent(f.title + ' official trailer')
              : hero.trailer && /^https?:\/\//i.test(hero.trailer)
                ? hero.trailer
                : undefined
          }
        >
          <I name="film" size={19} />
          Trailer
        </a>
      )}
      {button('Mer informasjon', 'info', () => act(f), 'kicon')}
    </div>
  );
  function card(f: Film, wide = false) {
    return (
      <article key={f.id} className={wide ? 'kwide' : 'kposter'}>
        <button className="kcard" onClick={() => act(f)}>
          <span className="kpic">
            <Picture src={wide ? f.back : f.poster} />
            {wide && (
              <>
                <span className="kmin">{Math.ceil(f.min * (1 - f.progress))} min igjen</span>
                <i style={{ width: 100 * f.progress + '%' }} />
              </>
            )}
            <span className="khover">{[f.genre.split(' · ')[0], ...f.badges].filter(Boolean).join(' · ')}</span>
          </span>
          <b>{f.title}</b>
          {wide && <em>{f.ep || [f.year, f.genre.split(' · ')[0]].filter(Boolean).join(' · ')}</em>}
        </button>
        <div className="kquick">
          {button('Spill av', 'play', () => act(f, 'play'), 'kicon')}
          {button(f.fav ? 'Fjern fra Min liste' : 'Min liste', f.fav ? 'check' : 'plus', () => fav(f), 'kicon')}
        </div>
      </article>
    );
  }
  const row = (title: string, list: Film[], wide = false) =>
    list.length > 0 && (
      <Rail
        title={title}
        all={() => {
          setHeading(title);
          setSubset(list.map((f) => f.id));
          go('Alle');
        }}
      >
        {list.map((f) => card(f, wide))}
      </Rail>
    );
  const genres = Array.from(new Set(films.flatMap((f) => f.genre.split(' · ')).filter(Boolean)));
  const library = films.filter((f) => !genre || f.genre.split(' · ').includes(genre));
  let list = library.filter((f) =>
    page === 'Min liste'
      ? f.fav
      : page === 'Serier'
        ? f.ep
        : page === 'Filmer'
          ? !f.ep
          : page === 'Alle'
            ? subset.includes(f.id)
            : page === 'Samlinger'
              ? rule === 'Høy vurdering'
                ? f.score >= 8
                : rule === '4K'
                  ? f.badges.includes('4K')
                  : rule === 'Mangler norsk tekst'
                    ? f.sub === false
                    : f.min && f.min < 90
              : matches(f, q),
  );
  if (page === 'Søk') list = [...new Map([...list, ...results].map((f) => [f.id, f])).values()];
  if (page === 'Hva skal vi se?') {
    list = list.filter((f) => !f.played && !f.ep && f.min && f.min <= limit);
    const start = seed % list.length;
    list = [...list.slice(start), ...list.slice(0, start)].slice(0, 3);
  }
  const choose = (items: string[], current: string, fn: (s: string) => void) => (
    <div className="kpills">
      {items.map((s) => (
        <button key={s} aria-pressed={s === current} onClick={() => fn(s)}>
          {s || 'Alle'}
        </button>
      ))}
    </div>
  );
  const byId = new Map(films.map((f) => [f.id, f]));
  const resolve = (ids: string[]) => Array.from(new Set(ids)).flatMap((id) => byId.get(id) || []);
  const cont = resume ? resolve(resume) : films.filter((f) => f.progress > 0 && f.progress < 1);
  useEffect(() => {
    if (demo || !selected || mode !== 'info') return;
    const controller = new AbortController();
    void Promise.all([api.item(selected.id, controller.signal), import('./Live')])
      .then(([d, { convert }]) => {
        if (!controller.signal.aborted) {
          const detail = convert(d);
          select((f) => (f?.id === detail.id ? { ...detail, fav: f.fav } : f));
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) fail('Kunne ikke hente flere detaljer.');
      });
    return () => controller.abort();
  }, [demo, selected?.id, mode]);
  const allowed = [...nav, ...extras, ...(admin ? admins : [])];
  const links = Array.from(new Set([...order.filter((s) => allowed.includes(s)), ...allowed]));
  const move = (from: string, to: string) => {
    if (from === to || !links.includes(from)) return;
    const changed = links.filter((x) => x !== from);
    changed.splice(links.indexOf(to), 0, from);
    arrange(changed);
    localStorage.setItem('kino-order', JSON.stringify(changed));
  };
  const isGrid = ['Alle', 'Filmer', 'Serier', 'Min liste', 'Samlinger', 'Søk', 'Hva skal vi se?'].includes(page);

  return (
    <div className={'kino ' + (side ? 'kpin ' : '') + (page === 'Hjem' ? 'khome' : '')} data-theme={theme}>
      <header>
        <button aria-label="Meny" onClick={() => toggle(!menu)}>
          <I name="menu" size={24} />
        </button>
        <button className="kbrand" onClick={() => go('Hjem')}>
          <img src="/favicon.svg" alt="" />
          SKJOLD
        </button>
        <nav>
          {nav.map((n) => (
            <button key={n} aria-current={page === n ? 'page' : undefined} onClick={() => go(n)}>
              {n}
            </button>
          ))}
        </nav>
        <div className="kright">
          {button('Søk', 'search', () => go('Søk'), 'kicon')}
          {button('Hva skal vi se?', 'wand', () => go('Hva skal vi se?'), 'kicon')}
          <button className="kavatar" aria-label="Profil" onClick={() => go('Profil')}>
            {name[0]?.toUpperCase()}
          </button>
        </div>
      </header>
      {menu && <button className="kveil" aria-label="Lukk meny" onClick={close} />}
      {(menu || side) && (
        <aside className={menu ? 'kopen' : ''}>
          <div className="kline">
            <b>Meny</b>
            <div />
            <button
              aria-label="Lukk meny"
              onClick={() => {
                if (side) {
                  pin(false);
                  localStorage.removeItem('kino-side');
                }
                toggle(false);
              }}
            >
              <I name="close" />
            </button>
          </div>
          {links.map((l) => (
            <button
              draggable
              onDragStart={(e) => e.dataTransfer.setData('text/plain', l)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                move(e.dataTransfer.getData('text/plain'), l);
              }}
              onKeyDown={(e) => {
                if (e.altKey && ['ArrowUp', 'ArrowDown'].includes(e.key)) {
                  e.preventDefault();
                  move(l, links[links.indexOf(l) + (e.key === 'ArrowUp' ? -1 : 1)] || l);
                }
              }}
              key={l}
              aria-current={page === l ? 'page' : undefined}
              onClick={() => go(l)}
            >
              {l}
            </button>
          ))}
          {!demo && <a href="/">Klassisk visning</a>}
        </aside>
      )}
      {page === 'Hjem' ? (
        <>
          <section className="khero">
            <div key={hero.id} className="kback">
              <Picture src={hero.back} />
            </div>
            <div className="kcopy">
              {demo && hero.id === '0' ? (
                <h1 className="kdune" aria-label={hero.title}>
                  <svg viewBox="0 0 455 66" fill="none" stroke="currentColor" strokeWidth="5">
                    <path d="M2 3h30a30 30 0 0 1 0 60H2M128 2v31a30 30 0 0 0 60 0V2M256 63V33a30 30 0 0 1 60 0v30M451 3h-61m0 30h61m0 30h-61" />
                  </svg>
                  <span>PART TWO</span>
                </h1>
              ) : hero.logo ? (
                <h1>
                  <img src={hero.logo} alt={hero.title} />
                </h1>
              ) : (
                <h1>{hero.title}</h1>
              )}
              <Info f={hero} />
              <p>{hero.about}</p>
              {actions(hero)}
            </div>
            {features.length > 1 && (
              <div className="kdots">
                {features.map((f, i) => (
                  <button aria-label={f.title} key={f.id} aria-pressed={hero.id === f.id} onClick={() => slide(i)} />
                ))}
              </div>
            )}
          </section>
          <div className="krows">
            {row('Fortsett å se', cont, true)}
            {row(
              'Anbefalt for deg',
              demo
                ? films.slice(6).concat(films.slice(0, 6))
                : films.filter((f) => !f.played).sort((a, b) => b.score - a.score),
            )}
            {row('Nylig lagt til', recent ? resolve(recent) : films.slice().reverse())}
            {row(
              'Serier',
              films.filter((f) => !!f.ep),
            )}
          </div>
        </>
      ) : (
        <main>
          <h1>{page === 'Alle' ? heading : page}</h1>
          {!demo &&
            (isGrid || page === 'Undertekster' || page === 'Bibliotekhelse' || page === 'Metadata') &&
            page !== 'Alle' && (
              <div className="kactions">
                {films.length} titler i utvalget{' '}
                {more && (
                  <button className="ksoft" onClick={extend} disabled={loading}>
                    {loading ? 'Henter …' : 'Last inn flere fra biblioteket'}
                  </button>
                )}
              </div>
            )}
          {page === 'Søk' && (
            <input
              autoFocus
              type="search"
              placeholder="Søk etter en tittel, 4K eller filmer under 120 minutter"
              value={q}
              onChange={(e) => query(e.target.value)}
            />
          )}
          {page === 'Samlinger' &&
            choose(['Høy vurdering', '4K', 'Under 90 minutter', 'Mangler norsk tekst'], rule, setRule)}
          {page === 'Samlinger' && list.length > 0 && (
            <button
              className="ksoft"
              onClick={async () => {
                if (demo) {
                  setHeading(rule);
                  setSubset(list.map((x) => x.id));
                  go('Alle');
                  return;
                }
                try {
                  const { collections } = await import('../api/collections');
                  const c = await collections.create({
                    name: [rule, genre].filter(Boolean).join(' · '),
                    kind: 'personal',
                    itemIds: list.map((x) => x.id),
                  });
                  location.assign('/collections/' + encodeURIComponent(c.id));
                } catch {
                  fail('Kunne ikke lagre samlingen.');
                }
              }}
            >
              {demo ? 'Vis utvalget' : 'Lagre utvalget som personlig samling'}
            </button>
          )}
          {page === 'Hva skal vi se?' && (
            <>
              <p>Velg sjanger og hvor mye tid du har.</p>
              {choose(
                ['90', '120', '150', '180'].map((s) => s + ' min'),
                limit + ' min',
                (s) => time(parseInt(s)),
              )}
              {button('Nye forslag', 'refresh', () => shuffle(seed + 1), 'ksoft')}
            </>
          )}
          {isGrid ? (
            <>
              {page !== 'Søk' && choose(['', ...genres], genre, pick)}
              {!demo && (
                <p>
                  Viser innlastede titler.{' '}
                  {page === 'Filmer' || page === 'Serier' ? (
                    <a href={page === 'Filmer' ? '/movies' : '/shows'}>Hele biblioteket</a>
                  ) : (
                    <a href="/search">Fullt søk</a>
                  )}
                </p>
              )}
              <div className="kgrid">{list.map((f) => card(f))}</div>
              {!list.length && <p>Ingen treff i utvalget.</p>}
            </>
          ) : page === 'Utseende' ? (
            <>
              <h2>Tema på denne enheten</h2>
              {choose(themes, theme, (s) => {
                setTheme(s);
                localStorage.setItem('kino-theme', s);
              })}
              <label>
                <input
                  type="checkbox"
                  checked={side}
                  onChange={(e) => {
                    pin(e.target.checked);
                    localStorage.setItem('kino-side', e.target.checked ? '1' : '0');
                  }}
                />{' '}
                Fast sidemeny på stor skjerm
              </label>
              <label>
                <input type="checkbox" checked={auto} onChange={(e) => rotate(e.target.checked)} /> Bytt fremhevet film
                automatisk
              </label>
              {row('Forhåndsvisning', films)}
            </>
          ) : page === 'Undertekster' ? (
            <TextCenter {...{ films, update, demo, admin }} />
          ) : (
            <Tools key={page} {...{ page, films, name, demo, admin, go, update, act }} />
          )}
        </main>
      )}
      <footer>
        {demo ? 'Designvisning · Eksempeldata · Bilder fra TMDB' : <a href="/">Klassisk visning</a>}
        <button onClick={() => go('Utseende')}>Utseende</button>
        {admin && <button onClick={() => go('Undertekster')}>Undertekster</button>}
      </footer>
      {error && !selected && <div role="alert">{error}</div>}
      {selected && (
        <Dialog close={close}>
          {mode === 'play' ? (
            <PreviewPlayer f={selected} />
          ) : mode === 'text' ? (
            <div className="kpad">
              <TextCenter films={[selected]} {...{ admin, demo, update }} />
            </div>
          ) : (
            <>
              <div className="kdetail">
                <Picture src={selected.back} />
              </div>
              <div className="kpad">
                <h2>
                  {selected.title} {selected.ep}
                </h2>
                <Info f={selected} />
                <p>{selected.about}</p>
                <div className="kactions">
                  {button('Spill av', 'play', () => act(selected, 'play'), 'kgold')}
                  {button(
                    selected.fav ? 'I min liste' : 'Min liste',
                    selected.fav ? 'check' : 'plus',
                    () => fav(selected),
                    'ksoft',
                  )}
                  {selected.ep !== 'Serie' && button('Undertekster', 'menu', () => setMode('text'), 'ksoft')}
                  {!demo && <a href={'/item/' + encodeURIComponent(selected.id)}>Alle detaljer</a>}
                  {demo ? (
                    <a
                      target="_blank"
                      rel="noreferrer"
                      href={
                        'https://www.youtube.com/results?search_query=' +
                        encodeURIComponent(selected.title + ' official trailer')
                      }
                    >
                      Finn trailer ↗
                    </a>
                  ) : (
                    selected.trailer &&
                    /^https?:\/\//i.test(selected.trailer) && (
                      <a href={selected.trailer} rel="noreferrer" target="_blank">
                        Trailer ↗
                      </a>
                    )
                  )}
                </div>
                <Details film={selected} />
                {row(
                  'Du liker kanskje også',
                  films
                    .filter((x) => x.id !== selected.id)
                    .sort((a, b) => Number(b.genre === selected.genre) - Number(a.genre === selected.genre)),
                )}
              </div>
            </>
          )}
          {error && <p role="alert">{error}</p>}
        </Dialog>
      )}
    </div>
  );
}
