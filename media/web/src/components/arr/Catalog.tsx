import { useState } from 'react';
import { request } from '../../api/client';
import { arrApi, type ArrMovieHit, type ArrShowHit, type ArrShowDetail } from '../../api/arr';
import { useAuth } from '../../auth/AuthContext';
import { useAsync, useInterval, errorMessage } from '../../utils/hooks';
import { formatBytes as bytes, formatRuntime, formatDate } from '../../utils/format';
import { Modal } from '../Modal';
import { Img } from '../Img';
import { Spinner } from '../Feedback';
import { Shelf } from '../Shelf';
import { EpisodeState, useArr, useArrRequest } from './ArrBits';
import './catalog.css';

type Hit = (ArrMovieHit | ArrShowHit) & { genres?: string[]; rating?: number; runtime?: number | null };
type Release = { id: string; title: string; quality: string; indexer: string; size: number; seeders?: number; leechers?: number; rejected: boolean };
type Rate = { progress: number; down: number; up: number };
type Torrent = Rate & { hash: string; name: string; size: number; state: string; ratio: number; seeds: number; peers: number; eta: number | null };
type Details = { files: { name: string; size: number; progress: number }[]; peers: (Rate & { country: string; client: string })[] };
const post = <T,>(url: string, body = {}) => request<T>('/api/arr/' + url, { method: 'POST', body });
const percent = (n: number) => Math.round(n * 100) + ' %';
const rate = (r: Rate) => percent(r.progress) + ' · ↓ ' + bytes(r.down) + '/s  ↑ ' + bytes(r.up) + '/s';
function label(h: Hit) {
  if (h.status === 'available') return 'Lastet ned';
  if (h.status === 'downloading') return 'Lastes ned';
  if ('episodeFileCount' in h && h.episodeFileCount) return 'Delvis lastet ned';
  return h.status === 'requested' ? 'Forespurt' : 'Ikke lastet ned';
}

export function Catalog({ q, empty }: { q: string; empty: boolean }) {
  const [hit, select] = useState<Hit>();
  const result = useAsync(signal => arrApi.search(q, 'all', signal), [q]);
  const hits = [...(result.data?.shows ?? []), ...(result.data?.movies ?? [])];
  if (result.loading) return <Spinner />;
  if (result.error) return <p>{errorMessage(result.error)}</p>;
  return <>
    {result.data?.errors?.map(e => <p key={e.kind}>{e.error}</p>)}
    {!hits.length && empty && <p>Ingen treff for «{q}»</p>}
    {!!hits.length && <Shelf title="I katalogen">
      {hits.map(h => <button className="cat-card" key={'tvdbId' in h ? 's' + h.tvdbId : 'm' + h.tmdbId} onClick={() => select(h)}>
        <Img src={h.posterUrl} title={h.title} width={360} />
        <strong>{h.title}</strong><small>{h.year} · {label(h)}</small>
      </button>)}
    </Shelf>}
    {hit && <CatalogTitle h={hit} close={() => select(undefined)} />}
  </>;
}

export function CatalogTitle({ h, close }: { h: Hit; close: () => void }) {
  const tv = 'tvdbId' in h ? h.tvdbId : undefined;
  const [season, choose] = useState<number>();
  const [scope, setScope] = useState<{ episode?: number }>();
  const [message, setMessage] = useState('');
  const show = useAsync(signal => tv ? request<ArrShowDetail>('/api/arr/show/' + tv, { query: { season: season ?? -1 }, signal }) : Promise.resolve(null), [tv, season]);
  const current = show.data?.seasons.find(s => s.seasonNumber === season);
  const prepare = async () => {
    try {
      await post('show/' + tv + '/prepare');
      setMessage('Sonarr henter episodene. Oppdater om litt.');
      show.reload();
    } catch (e) { setMessage(errorMessage(e)); }
  };
  return <Modal title={h.title} onClose={close} size="lg">
    <div className="cat-body">
      <Img src={h.fanartUrl ?? h.posterUrl} title={h.title} width={1200} className="cat-art" />
      <h2>{h.title}</h2>
      <p>{[h.year, h.runtime && formatRuntime(h.runtime), h.genres?.join(', '), h.officialRating, h.rating && '★ ' + h.rating].filter(Boolean).join(' · ')}</p>
      <div className="cat-line"><strong>{label(h)}</strong>
        {tv ? <button onClick={() => choose(show.data?.seasons[0]?.seasonNumber)}>Velg sesong</button>
          : ['notRequested', 'missing'].includes(h.status) && <button onClick={() => setScope({})}>Last ned</button>}
      </div>
      <TorrentButton />
      <p>{h.overview}</p>
      {show.error && <p>{errorMessage(show.error)}</p>}
      {show.data && <>
        <h3>{show.data.seasons.length} sesonger</h3>
        <div className="cat-rail">{show.data.seasons.map(s =>
          <button key={s.seasonNumber} aria-pressed={s.seasonNumber === season} onClick={() => { choose(s.seasonNumber); setMessage(''); }}>
            <Img src={h.posterUrl} title={h.title} width={240} />{s.title}
          </button>)}</div>
      </>}
      {show.loading ? <Spinner /> : current && <>
        <div className="cat-line"><b>{current.title}</b>
          {(!current.episodes.length || current.missingCount > 0) && <button onClick={() => setScope({})}>Last ned sesongen</button>}
        </div>
        {!current.episodes.length && <><p>{message}</p><button className="btn" onClick={message ? show.reload : prepare}>{message ? 'Oppdater' : 'Legg til i Sonarr og hent episoder'}</button></>}
        {current.episodes.map(ep => <div className="cat-line" key={ep.episode}>
          <details><summary>E{ep.episode} · {ep.title} <EpisodeState status={ep.status} /></summary>
            {ep.airDateUtc && formatDate(ep.airDateUtc)}<p>{ep.overview}</p>
          </details>
          {['missing', 'unmonitored'].includes(ep.status) && <button onClick={() => setScope({ episode: ep.episode })}>Last ned</button>}
        </div>)}
      </>}
      {scope && <Options id={tv ?? h.tmdbId!} season={season} episode={scope.episode} close={() => setScope(undefined)} />}
    </div>
  </Modal>;
}

function Options({ id, season, episode, close }: { id: number; season?: number; episode?: number; close: () => void }) {
  const { send, busy } = useArrRequest();
  const [results, setResults] = useState<Release[]>();
  const [working, setWorking] = useState(false);
  const [message, setMessage] = useState('');
  const [chosen, select] = useState<Release>();
  const run = async (mode: 'auto' | 'search' | 'grab') => {
    setWorking(true);
    setMessage('');
    try {
      if (mode === 'auto') {
        const res = await send('catalog', season == null ? { kind: 'movie', tmdbId: id } : episode ?
          { kind: 'episodes', tvdbId: id, episodes: [{ season, episode }] } : { kind: 'show', tvdbId: id, seasons: [season] });
        if (res) close();
      } else if (mode === 'search') {
        select(undefined);
        setResults(await post<Release[]>('releases', { kind: season == null ? 'radarr' : 'sonarr', externalId: id, season, episode }));
      } else {
        await post('releases/' + chosen!.id);
        close();
      }
    } catch (e) { setMessage(errorMessage(e)); } finally { setWorking(false); }
  };
  return <Modal title={season == null ? 'Last ned film' : 'Sesong ' + season + (episode ? ' · Episode ' + episode : '')} onClose={close}>
    <div className="cat-actions">
      <button disabled={working || !!busy} onClick={() => run('auto')}>Automatisk søk</button>
      <button disabled={working} onClick={() => run('search')}>Interaktivt søk</button>
      <small>Interaktivt søk legger til tittelen ved behov. Du velger utgivelsen selv.</small>
      {working && <Spinner />}{message}
      {results?.length === 0 && 'Ingen utgivelser funnet'}
      {results?.map(r => <button disabled={r.rejected || working} key={r.id} onClick={() => select(r)}>
        {r.title}<small>{r.quality} · {r.indexer} · {bytes(r.size)} · {r.seeders ?? 0} seedere · {r.leechers ?? 0} leechere {r.rejected && '· Avvist'}</small>
      </button>)}
      {chosen && <Modal title="Last ned utgivelsen?" onClose={() => select(undefined)}>
        <p>{chosen.title}</p><button className="btn" disabled={working} onClick={() => { select(undefined); void run('grab'); }}>Last ned</button>
      </Modal>}
    </div>
  </Modal>;
}

export function TorrentButton() {
  const [open, setOpen] = useState(false);
  const arr = useArr();
  if (!arr.any) return null;
  return <><button className="btn" onClick={() => setOpen(true)}>↓ Nedlastinger · qBittorrent</button>
    {open && <Modal title="Nedlastinger" size="lg" onClose={() => setOpen(false)}><Transfers /></Modal>}</>;
}

function Transfers() {
  const { user } = useAuth();
  const [hash, select] = useState('');
  const [error, fail] = useState('');
  const list = useAsync(signal => request<Torrent[]>('/api/arr/torrents', { signal }), []);
  const details = useAsync(signal => hash ? request<Details>('/api/arr/torrents/' + hash, { signal }) : Promise.resolve(null), [hash]);
  useInterval(() => { if (!list.loading) list.reload(); if (hash && !details.loading) details.reload(); }, 5000);
  const toggle = async (start: boolean) => {
    try { await post('torrents/' + hash + (start ? '/start' : '/stop')); fail(''); list.reload(); }
    catch (e) { fail(errorMessage(e)); }
  };
  return <div className="cat-actions">
    {error}{list.error && errorMessage(list.error)}
    {!list.data && list.loading && <Spinner />}{list.data?.length === 0 && 'Ingen torrenter'}
    {list.data?.map(t => {
      const stopped = /^(paused|stopped)/.test(t.state);
      return <div key={t.hash}>
        <button onClick={() => select(hash === t.hash ? '' : t.hash)}>{t.name}
          <progress value={t.progress} max={1} />
          <small>{t.state} · {bytes(t.size)} · {rate(t)} {t.eta != null && ' · ' + Math.ceil(t.eta / 60) + ' min igjen'}</small>
          <small>{t.seeds} seedere · {t.peers} peers · Ratio {t.ratio.toFixed(2)}</small>
        </button>
        {hash === t.hash && <>
          {user?.isAdmin && <button onClick={() => toggle(stopped)}>{stopped ? 'Fortsett' : 'Pause'}</button>}
          {details.error && errorMessage(details.error)}
          {details.data && !details.loading && <>
            <h4>Peers ({details.data.peers.length})</h4>
            {details.data.peers.map((p, i) => <p key={i}>{p.country} · {p.client} · {rate(p)}</p>)}
            <h4>Filer</h4>{details.data.files.map(f => <p key={f.name}>{f.name} · {bytes(f.size)} · {percent(f.progress)}</p>)}
          </>}
        </>}
      </div>;
    })}
  </div>;
}
