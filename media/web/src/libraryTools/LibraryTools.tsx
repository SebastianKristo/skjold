import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import type { ItemSummary, ItemDetail, ItemsQuery, MetadataPatch } from '../api/types';
import { api } from '../api/endpoints';
import { request } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { MediaCard } from '../components/MediaCard';
import { PageHeader, posterVars, usePosterSize } from '../components/PageHeader';
import { errorMessage } from '../utils/hooks';
import { itemHref, formatRuntime } from '../utils/format';
import {Storage} from './Automation';
import { TextJobs } from './TextJobs';
import { matchFilm, identity, issues } from './filter';
import './tools.css';

type Row = { id: string; at: string; title: string; seconds: number };
function History() {
  const [month, set] = useState(new Date().toISOString().slice(0, 7)),
    [rows, show] = useState<Row[]>([]),
    [error, fail] = useState('');
  useEffect(() => {
    let active = true;
    fail('');
    show([]);
    if (month)
      request<Row[]>('/api/me/calendar-history', { query: { month } }).then(
        (r) => {
          if (active) show(r);
        },
        (e) => {
          if (active) fail(errorMessage(e));
        },
      );
    return () => {
      active = false;
    };
  }, [month]);
  return (
    <>
      <label>
        Måned (UTC) <input className="input" type="month" value={month} onChange={(e) => set(e.target.value)} />
      </label>
      <p role="status">
        {error ||
          rows.length + ' avspillinger · ' + (formatRuntime(rows.reduce((a, b) => a + b.seconds, 0)) || '0 min')}
      </p>
      {rows.map((r, i) => (
        <div className="btn-row lt-entry" key={i}>
          <time>{r.at.slice(0, 10)}</time>
          <Link to={'/item/' + encodeURIComponent(r.id)}>{r.title}</Link>
          {formatRuntime(r.seconds)}
          <button
            className="btn btn--sm"
            onClick={() =>
              api.hideWatched(r.id).then(
                () => show((a) => a.filter((x) => x.id !== r.id)),
                (e) => fail(errorMessage(e)),
              )
            }
          >
            Skjul tittel
          </button>
        </div>
      ))}
    </>
  );
}
async function catalog(q: ItemsQuery, signal: AbortSignal, report: (n: number) => void) {
  const rows = new Map<string, ItemSummary>();
  for (let offset = 0; ; offset += 200) {
    const { items, total } = await api.items({ ...q, limit: 200, offset, sort: 'title' }, signal);
    items.forEach((i) => rows.set(i.id, i));
    report(rows.size);
    if (offset + 200 >= total || signal.aborted) break;
  }
  return [...rows.values()];
}
function Health({ items }: { items: ItemSummary[] }) {
  const [details, set] = useState(new Map<string, ItemDetail>()),
    [selected, pick] = useState<string[]>([]),
    [status, msg] = useState(''),
    [busy, wait] = useState(false);
  const [action, choose] = useState('refresh'),
    [value, change] = useState(''),
    [limit, more] = useState(50),
    [only, filter] = useState(true);
  const stop = useRef(false);
  useEffect(
    () => () => {
      stop.current = true;
    },
    [],
  );
  const ids = new Map<string, number>();
  for (const item of items) {
    const key = identity(item);
    ids.set(key, 1 + (ids.get(key) || 0));
  }
  const episodes = new Set(ids.keys());
  const rows = items
    .map((i) => ({ i, why: issues(i, ids, episodes, details.get(i.id)) }))
    .filter((x) => !only || x.why.length > 0);
  const targets = rows.filter((x) => selected.includes(x.i.id));
  async function run(mode: string) {
    const list = mode === 'inspect' ? items : targets.map((x) => x.i);
    if (
      mode !== 'inspect' &&
      !confirm('Bruk «' + mode + '» på ' + list.length + ' valgte titler? Eksisterende verdier kan bli erstattet.')
    )
      return;
    const copy = new Map(details);
    stop.current = false;
    wait(true);
    let errors = 0,
      n = 0;
    for (const x of list) {
      if (stop.current) break;
      msg(++n + ' / ' + list.length + ' · ' + x.title);
      try {
        if (mode === 'inspect') copy.set(x.id, await api.item(x.id));
        else if (mode === 'refresh') copy.set(x.id, await api.refresh(x.id));
        else if (mode === 'intro') await api.detectSegments(x.id);
        else {
          const patch: MetadataPatch =
            mode === 'lock'
              ? { lock: ['title', 'overview', 'genres'] }
              : mode === 'unlock'
                ? { unlock: ['title', 'overview', 'genres'] }
                : mode === 'genres'
                  ? {
                      genres: value
                        .split(',')
                        .map((s) => s.trim())
                        .filter(Boolean),
                    }
                  : { officialRating: value.trim() };
          copy.set(x.id, await api.patchItem(x.id, patch));
        }
      } catch {
        errors++;
      }
    }
    set(copy);
    msg(n + ' behandlet · ' + errors + ' feil');
    wait(false);
  }
  return (
    <>
      <nav className="lt-admin" aria-label="Serverinnstillinger">
        <Link to="/settings/server/automatikk">Automatisk vedlikehold</Link>
        <Link to="/settings/server/oppgaver">Planlagte oppgaver</Link>
        <Link to="/settings/status/avspilling">Avspillingsstatus</Link>
      </nav>
      <h2>Filkontroll</h2>
      <div className="btn-row">
        <Link to="/settings/server/biblioteker" className="btn">
          Kontroller filer
        </Link>
        <button className="btn" disabled={busy || !items.length} onClick={() => run('inspect')}>
          Kontroller lyd, bilde og størrelse
        </button>
        <label>
          <input type="checkbox" checked={only} onChange={() => filter(!only)} /> Bare mulige avvik ({rows.length})
        </label>
      </div>
      <Storage details={details}/>
      <details>
        <summary>Masseredigering</summary>
        <div className="btn-row">
          <button className="btn" disabled={busy} onClick={() => pick(rows.slice(0, limit).map((x) => x.i.id))}>
            Velg synlige
          </button>
          <button className="btn" onClick={() => pick([])}>
            Fjern valg
          </button>
          <select className="input" value={action} onChange={(e) => choose(e.target.value)}>
            <option value="refresh">Oppdater metadata</option>
            <option value="genres">Erstatt sjangre</option>
            <option value="age">Aldersgrense</option>
            <option value="lock">Lås tittel, omtale og sjangre</option>
            <option value="unlock">Lås opp</option>
            <option value="intro">Finn intro og rulletekst</option>
          </select>
          {['genres', 'age'].includes(action) && (
            <input className="input" value={value} placeholder="Ny verdi" onChange={(e) => change(e.target.value)} />
          )}
          <button
            className="btn"
            disabled={!targets.length || busy || (['genres', 'age'].includes(action) && !value.trim())}
            onClick={() => run(action)}
          >
            Bruk på {targets.length} valgte
          </button>
        </div>
      </details>
      <p role="status">{status}</p>
      {busy && (
        <button
          className="btn"
          onClick={() => {
            stop.current = true;
          }}
        >
          Stopp
        </button>
      )}
      {rows.slice(0, limit).map(({ i, why }) => (
        <div className="btn-row lt-entry" key={i.id}>
          <input
            type="checkbox"
            aria-label={'Velg ' + i.title}
            checked={selected.includes(i.id)}
            onChange={(e) => pick(e.target.checked ? [...selected, i.id] : selected.filter((id) => id !== i.id))}
          />
          <Link to={itemHref(i)}>
            {i.showTitle} {i.title} {i.year}
          </Link>
          {why.join(' · ')}
        </div>
      ))}
      {rows.length > limit && (
        <button className="btn" onClick={() => more(limit + 50)}>
          Vis flere
        </button>
      )}
    </>
  );
}
const tabs = [
  { id: 'search', label: 'Smart søk' },
  { id: 'pick', label: 'Filmkveld' },
  { id: 'texts', label: 'Undertekster' },
  { id: 'history', label: 'Historikk' },
  { id: 'health', label: 'Bibliotekhelse' },
];
export default function LibraryTools() {
  const { user, updatePreferences } = useAuth();
  const [params, setParams] = useSearchParams();
  const allowed = tabs.filter((t) => t.id !== 'health' || user?.isAdmin);
  const mode = allowed.find((t) => t.id === params.get('tab'))?.id || 'search';
  const query = params.get('q') || '';
  const [input, type] = useState(query),
    [size] = usePosterSize();
  const [items, set] = useState<ItemSummary[]>([]),
    [loading, wait] = useState(false),
    [error, fail] = useState(''),
    [count, report] = useState(0),
    [limit, more] = useState(48);
  const [duration, time] = useState(150),
    [genre, pick] = useState(''),
    [family, kids] = useState(false),
    [unseen, newOnly] = useState(true),
    [seed, shuffle] = useState(0);
  const saved = user?.preferences.smartLists || [];
  const abort = useRef<AbortController>();
  const text = mode === 'texts',
    evening = mode === 'pick';
  const start = (q: string) => setParams({ tab: mode, q });
  useEffect(() => {
    type(query);
    fail('');
    set([]);
    more(48);
    report(0);
    pick('');
    wait(false);
    if (mode === 'history') return;
    const c = (abort.current = new AbortController());
    async function load() {
      wait(true);
      const type: ItemsQuery['type'] = text ? ['movie', 'episode'] : evening ? 'movie' : ['movie', 'show', 'episode'];
      const onlyMissing = /mangler norsk tekst/i.test(query);
      const all = await catalog({ type, missingText: onlyMissing ? 'nor' : undefined }, c.signal, report);
      let missing: Set<string> | undefined;
      if (/norsk tekst/i.test(query))
        missing = new Set(
          (onlyMissing
            ? all
            : await catalog({ type: ['movie', 'episode'], missingText: 'nor' }, c.signal, () => {})
          ).map((x) => x.id),
        );
      const ref = query.match(/(?:ligner på|som ligner på) (.+)/i)?.[1]?.toLowerCase();
      const similar = ref ? all.find((x) => x.title.toLowerCase() === ref) : undefined;
      const actor = query.match(/\bmed\s+(.+)$/i);
      let credits: Set<string> | undefined;
      if (actor && !/^(norsk tekst|dolby|atmos)/i.test(actor[1])) {
        const people = (await api.search(actor[1], c.signal)).people;
        const person = people.find((p) => p.name.toLowerCase() === actor[1].toLowerCase());
        if (person) credits = new Set((await api.person(person.id, c.signal)).items.map((i) => i.id));
      }
      const rule = credits ? query.slice(0, actor?.index) : query;
      const result = all.filter(
        (x) =>
          (!credits || credits.has(x.id)) && (!missing || x.type !== 'show') && matchFilm(x, rule, missing, similar),
      );
      if (!c.signal.aborted) set(result);
    }
    load()
      .catch((e) => {
        if (!c.signal.aborted) fail(errorMessage(e));
      })
      .finally(() => {
        if (!c.signal.aborted) wait(false);
      });
    return () => c.abort();
  }, [mode, query, user?.id]);
  const genres = Array.from(new Set(items.flatMap((i) => i.genres))).sort();
  const choices = items.filter(
    (x) =>
      (!unseen || !x.userData.played) &&
      (!genre || x.genres.includes(genre)) &&
      (!family || x.genres.some((g) => /^(family|familie)$/i.test(g))) &&
      x.runtime &&
      x.runtime <= duration * 60,
  );
  const offset = seed % Math.max(1, choices.length);
  const list = evening ? [...choices.slice(offset), ...choices.slice(0, offset)].slice(0, 3) : items;
  const save = () =>
    updatePreferences({
      smartLists: saved.includes(query) ? saved.filter((s) => s !== query) : [...saved, query],
    }).catch((e) => fail(errorMessage(e)));
  return (
    <div className="page lib-grid lt" style={posterVars(size)}>
      <PageHeader title="Bibliotekverktøy" tabs={allowed} tab={mode} onTab={(tab) => setParams({ tab })} />
      {mode === 'history' ? (
        <History />
      ) : (
        <>
          {!evening && (
            <form
              className="btn-row"
              onSubmit={(e) => {
                e.preventDefault();
                start(input.trim());
              }}
            >
              <input
                className="input"
                type="search"
                maxLength={180}
                aria-label="Filter"
                placeholder={mode==='health'?'Filtrer utvalget etter tittel eller år':'Filmer under 120 minutter'}
                value={input}
                onChange={(e) => type(e.target.value)}
              />
              <button className="btn btn--primary">Søk</button>
              {mode === 'search' && query && (
                <button type="button" className="btn" onClick={save}>
                  {saved.includes(query) ? 'Fjern lagret søk' : 'Lagre som smart samling'}
                </button>
              )}
              {text && (
                <button className="btn" type="button" onClick={() => start(query ? '' : 'Mangler norsk tekst')}>
                  {query ? 'Vis alle' : 'Mangler norsk tekst'}
                </button>
              )}
            </form>
          )}
          {mode === 'search' && (
            <>
              <div className="btn-row">
                {[
                  'Filmer jeg ikke har sett med norsk tekst',
                  '4K-filmer med Dolby Atmos',
                  'Vurdering over 8',
                  'Filmer under 90 minutter',
                  'Filmer med Tom Hanks',
                ].map((s) => (
                  <button key={s} className="btn btn--sm" onClick={() => start(s)}>
                    {s}
                  </button>
                ))}
              </div>
              {saved.length > 0 && (
                <div className="btn-row">
                  <strong>Mine samlinger</strong>
                  {saved.map((s) => (
                    <button key={s} className="btn btn--sm" onClick={() => start(s)}>
                      {s}
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
          {evening && (
            <div className="btn-row">
              <select aria-label="Sjanger" className="input" value={genre} onChange={(e) => pick(e.target.value)}>
                <option value="">Alle sjangre</option>
                {genres.map((g) => (
                  <option key={g}>{g}</option>
                ))}
              </select>
              <label>
                Opptil {duration} min{' '}
                <input
                  type="range"
                  value={duration}
                  min={45}
                  max={300}
                  step={15}
                  onChange={(e) => time(+e.target.value)}
                />
              </label>
              <label>
                <input type="checkbox" checked={family} onChange={() => kids(!family)} /> Familiesjanger
              </label>
              <label>
                <input type="checkbox" checked={unseen} onChange={() => newOnly(!unseen)} /> Usett
              </label>
              <button
                className="btn"
                onClick={() => shuffle(seed + 1 + Math.floor(Math.random() * Math.max(1, choices.length - 1)))}
              >
                Tre nye forslag
              </button>
            </div>
          )}
          {loading ? (
            <button
              className="btn"
              onClick={() => {
                abort.current?.abort();
                wait(false);
                fail('Avbrutt');
              }}
            >
              Avbryt · {count} titler
            </button>
          ) : (
            <p role="status">{error || list.length + ' treff'}</p>
          )}
          {!loading &&
            (text ? (
              <TextJobs items={items} />
            ) : mode === 'health' && user?.isAdmin ? (
              <Health items={items} />
            ) : (
              <>
                <div className="poster-grid">
                  {list.slice(0, limit).map((i) => (
                    <MediaCard key={i.id} item={i} />
                  ))}
                </div>
                {list.length > limit && (
                  <button className="btn" onClick={() => more(limit + 48)}>
                    Vis flere
                  </button>
                )}
              </>
            ))}
        </>
      )}
    </div>
  );
}
