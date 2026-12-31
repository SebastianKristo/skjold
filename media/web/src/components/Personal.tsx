import {useStyle} from '../services';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { localChannels } from '../api/localChannels';
import { ApiError, request } from '../api/client';
import { api } from '../api/endpoints';
import { collections } from '../api/collections';
import type { ItemSummary } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { useAsync, useInterval } from '../utils/hooks';
import { Modal } from './Modal';
import '../styles/personal.css';

type Rank = { name: string; seconds: number };
type Report = {
  year: number;
  seconds: number;
  movies: number;
  episodes: number;
  streak: number;
  days: number;
  marathon: number;
  discoveries: number;
  monthly: Rank[];
  devices: Rank[];
  genres: Rank[];
  series: Rank[];
};
type Recap = { lines: { at: number; text: string }[]; summary?: string };
type Channel = {
  id: string;
  name: string;
  programs: { id: string; title: string; start: number; end: number }[];
  count: number;
  order: string[];
};
const hours = (seconds: number) => Math.floor(seconds / 3600) + ' t ' + Math.floor((seconds % 3600) / 60) + ' min';
const clock = (ms: number) => new Date(ms).toLocaleTimeString('nb-NO', { hour: '2-digit', minute: '2-digit' });
const action = 'btn btn--secondary';

export function PersonalHome({ items }: { items: ItemSummary[] }) {
  const [tab, set] = useState('');
  const close = () => set('');
  return (
    <div className="personal-actions">
      {items.length > 0 && (
        <button className={action} data-nav onClick={() => set('recap')}>
          Hva har skjedd hittil?
        </button>
      )}
      <Link data-nav className={action} to="/tv/egne">
        Egne kanaler
      </Link>
      <button data-nav className={action} onClick={() => set('year')}>
        Mitt år
      </button>
      {tab === 'year' && (
        <Modal title="Mitt år" onClose={close}>
          <Year />
        </Modal>
      )}
      {tab === 'recap' && (
        <Modal title="Hva har skjedd hittil?" onClose={close}>
          <LookBack items={items} />
        </Modal>
      )}
    </div>
  );
}

function Year() {
  const now = new Date().getFullYear();
  const { user } = useAuth();
  const [year, setYear] = useState(now);
  const [server, all] = useState(false);
  const {
    data: r,
    loading,
    error,
  } = useAsync((signal) => request<Report>('/api/me/year', { signal, query: { year, server: server ? 1 : 0 } }), [year, server]);
  return (
    <div className="personal">
      <div className="personal-actions">
        <select className="input" aria-label="År" value={year} onChange={(e) => setYear(+e.target.value)}>
          {Array.from({ length: now - 1999 }, (_, i) => (
            <option key={i}>{now - i}</option>
          ))}
        </select>
        {user?.isAdmin && (
          <label>
            <input type="checkbox" checked={server} onChange={(e) => all(e.target.checked)} /> Hele serveren
          </label>
        )}
      </div>
      {loading ? (
        'Henter året …'
      ) : error ? (
        error.message
      ) : !r?.seconds ? (
        'Ingen registrert seertid dette året.'
      ) : (
        <>
          <h2>
            {hours(r.seconds)} fordelt på {r.days} dager
          </h2>
          <div className="year-bars" aria-label="Seertid per måned">
            {Array.from({ length: 12 }, (_, i) => {
              const secs = r.monthly.find((x) => Number(x.name) === i + 1)?.seconds ?? 0;
              const label = new Date(year, i, 1).toLocaleString('nb-NO', { month: 'short' });
              return (
                <div key={i} title={label + ' · ' + hours(secs)}>
                  <span style={{ height: (secs / Math.max(1, ...r.monthly.map((x) => x.seconds))) * 110 + 'px' }} />
                  {label}
                </div>
              );
            })}
          </div>
          <p>
            {r.movies} filmer og {r.episodes} episoder. {r.discoveries} av dem ble sett for første gang.
          </p>
          <p>
            Lengste maraton var {hours(r.marathon)} med opptil 15 minutter mellom avspillingene. Du så noe {r.streak} dager på
            rad.
          </p>
          {(
            [
              ['Mest sette serier', r.series],
              ['Favorittsjangre blant de 200 mest sette titlene', r.genres],
              ['Enheter', r.devices],
            ] as [string, Rank[]][]
          ).map(
            ([name, list]) =>
              list.length > 0 && (
                <div key={name}>
                  <strong>{name}</strong>
                  <p>{list.map((x) => x.name + ' (' + hours(x.seconds) + ')').join(' · ')}</p>
                </div>
              ),
          )}
        </>
      )}
    </div>
  );
}

async function previous(item: ItemSummary) {
  if (!item.seasonId) return;
  const list = await api.children(item.seasonId);
  const i = list.findIndex((x) => x.id === item.id);
  if (i > 0) return list[i - 1];
  if (i !== 0 || !item.showId) return;
  const seasons = await api.children(item.showId);
  const index = seasons.findIndex((x) => x.id === item.seasonId);
  if (index > 0) return (await api.children(seasons[index - 1].id)).slice(-1)[0];
}

function LookBack({ items }: { items: ItemSummary[] }) {
  const [index, select] = useState(0);
  const item = items[index];
  const {recaps}=useStyle();
  const [ai,setAI]=useState(false);
  const [before, toggle] = useState(false);
  const [keyword, search] = useState('');
  const [value, type] = useState('');
  const { data, loading, error } = useAsync(
    async (signal) => {
      const target = before ? await previous(item) : item;
      if (!target) throw Error('Fant ingen tidligere episode.');
      const result = await request<Recap>('/api/items/' + encodeURIComponent(target.id) + '/recap', {
        signal,
        method: 'POST',
        body: { keyword, ai:ai&&recaps },
      });
      return { target, ...result };
    },
    [item.id, before, keyword,ai,recaps],
  );
  return (
    <div className="personal">
      <select
        aria-label="Fortsett"
        className="input"
        value={index}
        onChange={(e) => {
          select(+e.target.value);
          toggle(false);
          type('');
          search('');
        }}
      >
        {items.map((x, i) => (
          <option key={x.id} value={i}>
            {[x.showTitle, x.title].filter(Boolean).join(' · ')}
          </option>
        ))}
      </select>
      {recaps&&<label><input type="checkbox" checked={ai} onChange={e=>setAI(e.target.checked)}/> Oppsummer med KI</label>}
      {item.seasonId && (
        <label>
          <input type="checkbox" checked={before} onChange={(e) => toggle(e.target.checked)} /> Forrige episode
        </label>
      )}
      <form
        className="personal-actions"
        onSubmit={(e) => {
          e.preventDefault();
          search(value.trim());
        }}
      >
        <input
          className="input"
          aria-label="Navn eller ord"
          placeholder="Søk etter en person eller et ord"
          value={value}
          maxLength={80}
          onChange={(e) => type(e.target.value)}
        />
        <button className={action}>Søk</button>
      </form>
      {loading
        ? 'Henter replikker …'
        : error
          ? error.message
          : data && (
              <>
                <strong>{data.target.title} · Fra teksten du har sett</strong>
                {data.summary && <p>{data.summary}</p>}
                {!data.lines.length
                  ? 'Fant ingen replikker.'
                  : data.lines.map((x, i) => (
                      <Link key={i} to={'/play/' + encodeURIComponent(data.target.id) + '?t=' + Math.floor(x.at)}>
                        {Math.floor(x.at / 60)}:{String(Math.floor(x.at % 60)).padStart(2, '0')}　{x.text}
                      </Link>
                    ))}
              </>
            )}
    </div>
  );
}

const sources = [
  'Usette filmer',
  'Favorittfilmer',
  'Sjanger',
  'Samling',
  'Serie',
  'Skuespiller',
  'År',
  'Aldersgrense',
  'Filmtittel',
];
async function pick(source: string, q: string) {
  if (source === 'Samling') return (await collections.get(q)).items;
  if (source === 'Serie' || source === 'Skuespiller') {
    const result = await api.search(q);
    if (source === 'Skuespiller') return result.people.length ? (await api.person(result.people[0].id)).items : [];
    if (!result.shows.length) return [];
    const episodes: ItemSummary[] = [];
    for (const season of await api.children(result.shows[0].id)) {
      episodes.push(...(await api.children(season.id)));
      if (episodes.length >= 100) break;
    }
    return episodes;
  }
  const filter = source === 'År' || source === 'Aldersgrense';
  const rows: ItemSummary[] = [];
  for (let offset = 0; rows.length < 100;) {
    const page = await api.items({
      type: 'movie',
      sort: filter ? 'title' : 'random',
      favorite: source === 'Favorittfilmer' || undefined,
      unplayed: source === 'Usette filmer' || undefined,
      genre: source === 'Sjanger' ? q : undefined,
      search: source === 'Filmtittel' ? q : undefined,
      limit: 100,
      offset,
    });
    rows.push(
      ...page.items.filter((x) =>
        source === 'År'
          ? x.year === Number(q)
          : source === 'Aldersgrense'
            ? x.officialRating?.toLowerCase() === q.toLowerCase()
            : true,
      ),
    );
    offset += page.items.length;
    if (!filter || !page.items.length || offset >= page.total) break;
  }
  return rows;
}

function Creator({ done, local }: { done: () => void; local: boolean }) {
  const { user } = useAuth();
  const [src, source] = useState(sources[0]);
  const [q, query] = useState('');
  const [name, rename] = useState('');
  const [list, show] = useState<ItemSummary[]>([]);
  const [ids, choose] = useState<string[]>([]);
  const [error, fail] = useState('');
  const [busy, wait] = useState(false);
  const choices = useAsync(
    async () =>
      src === 'Samling'
        ? (await collections.list()).collections
        : src === 'Sjanger'
          ? (await api.genres('movie')).map((g) => ({ name: g.name, id: g.name }))
          : [],
    [src],
  );
  function reset(v: string) {
    query(v);
    show([]);
    choose([]);
    fail('');
  }
  async function run(save: boolean) {
    wait(true);
    fail('');
    try {
      if (save) {
        if (local) localChannels(user?.id).add(name, ids.map(id => {
          const x = list.find(item => item.id === id)!;
          return { id, title: [x.showTitle, x.title].filter(Boolean).join(' · '), runtime: x.runtime ?? 0 };
        }));
        else await request('/api/me/channels', { method: 'POST', body: { name, ids } });
        done();
        return;
      }
      const items = (await pick(src, q.trim())).filter((x) => x.runtime && ['movie', 'episode'].includes(x.type)).slice(0, 100);
      show(items);
      choose(items.map((x) => x.id));
      if (!items.length) fail('Ingen spillbare treff. Prøv et annet utvalg.');
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <div className="personal">
      <input
        aria-label="Kanalnavn"
        className="input"
        value={name}
        maxLength={64}
        placeholder="Kanalnavn"
        onChange={(e) => rename(e.target.value)}
      />
      <select
        className="input"
        aria-label="Utvalg"
        disabled={busy}
        value={src}
        onChange={(e) => {
          source(e.target.value);
          reset('');
        }}
      >
        {sources.map((s) => (
          <option key={s}>{s}</option>
        ))}
      </select>
      {src === 'Samling' || src === 'Sjanger' ? (
        <select
          aria-label={src}
          disabled={busy || choices.loading}
          className="input"
          value={q}
          onChange={(e) => reset(e.target.value)}
        >
          <option value="">Velg {src.toLowerCase()}</option>
          {!choices.loading &&
            choices.data?.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
        </select>
      ) : (
        sources.indexOf(src) > 1 && (
          <input
            aria-label={src}
            className="input"
            placeholder={src}
            value={q}
            disabled={busy}
            onChange={(e) => reset(e.target.value)}
          />
        )
      )}
      <button className={action} disabled={busy || (sources.indexOf(src) > 1 && !q.trim())} onClick={() => run(false)}>
        {busy ? 'Arbeider …' : 'Vis utvalg'}
      </button>
      {(error || choices.error) && <p role="alert">{error || choices.error?.message}</p>}
      {list.length > 0 && (
        <>
          <p>Opptil 100 titler. Utvalget gjentas i samme rekkefølge.</p>
          <div className="personal-list">
            {list.map((x) => (
              <label key={x.id}>
                <input
                  type="checkbox"
                  checked={ids.includes(x.id)}
                  onChange={(e) =>
                    choose(
                      e.target.checked
                        ? list.filter((y) => y.id === x.id || ids.includes(y.id)).map((y) => y.id)
                        : ids.filter((id) => id !== x.id),
                    )
                  }
                />{' '}
                {[x.showTitle, x.title, x.year].filter(Boolean).join(' · ')}
              </label>
            ))}
          </div>
          <button className="btn btn--primary" disabled={busy || !name.trim() || !ids.length} onClick={() => run(true)}>
            Opprett kanal ({ids.length})
          </button>
        </>
      )}
    </div>
  );
}

export function MyChannels() {
  const { user } = useAuth();
  const { data: result, error, reload } = useAsync(async (signal) => {
    const saved = localChannels(user?.id).list();
    try {
      const remote = await request<Channel[]>('/api/me/channels', { signal });
      return { rows: [...remote, ...saved], local: false };
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 404)) throw e;
      return { rows: saved, local: true };
    }
  }, [user?.id]);
  const data = result?.rows;
  useInterval(reload, 30000);
  const [creating, create] = useState(false);
  const [message, fail] = useState('');
  return (
    <section className="personal">
      <div className="personal-actions">
        <button className="btn btn--primary" disabled={!result || !!error} onClick={() => create(true)}>
          Ny kanal
        </button>{' '}
        {data?.length === 0 && 'Lag en kanal med filmer og episoder fra biblioteket ditt.'}
      </div>
      {result?.local && <p>Nye kanaler lagres bare på denne enheten for denne profilen.</p>}
      {creating && result && (
        <Modal title="Ny kanal" onClose={() => create(false)}>
          <Creator local={result.local}
            done={() => {
              create(false);
              reload();
            }}
          />
        </Modal>
      )}
      {(error || message) && <p role="alert">{message || error?.message}</p>}
      {data?.map((c) => {
        const [now, next] = c.programs;
        const url = now ? '/play/' + encodeURIComponent(now.id) + '?channel=' + encodeURIComponent(c.id) + '&t=' : '';
        return (
          <article className="personal-channel" key={c.id}>
            <div>
              <h2>{c.name}</h2>
              {c.id.startsWith('local-') && <small>På denne enheten</small>}
              {now ? (
                <>
                  <p>Nå · {now.title}</p>
                  <p>
                    {clock(next.start)} · {next.title}
                  </p>
                </>
              ) : (
                'Ingen tilgjengelige titler'
              )}
            </div>
            <div className="personal-actions">
              {now && (
                <>
                  <Link className="btn btn--play" to={url + Math.max(0, Math.floor((Date.now() - now.start) / 1000))}>
                    Se nå
                  </Link>
                  <Link className={action} to={url + 0}>
                    Fra start
                  </Link>
                </>
              )}
              <button
                className={action}
                onClick={async () => {
                  if (window.confirm('Slette «' + c.name + '»?'))
                    try {
                      if (c.id.startsWith('local-')) localChannels(user?.id).remove(c.id);
                      else await request('/api/me/channels/' + encodeURIComponent(c.id), { method: 'DELETE' });
                      reload();
                    } catch (e) {
                      fail((e as Error).message);
                    }
                }}
              >
                Slett
              </button>
            </div>
          </article>
        );
      })}
    </section>
  );
}
