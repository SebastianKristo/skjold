import { useEffect, useRef, useState } from 'preact/hooks';
import { api, ApiError, type Entry } from '../api';
import { bytes, canPreview, kind, KIND_COLOR, when } from '../format';
import { Icon, kindIcon } from '../components/icons';
import { Avatar, toast, Wordmark } from '../components/ui';
import { Preview } from './Preview';
import { filtype } from '../kontor';
import { GjestLinje } from './Gjest';

interface PublicData {
  share: { role: string; allow_upload: boolean; expires_at: number | null; needs_password: boolean; owner: { name: string; avatar_url: string | null; ring: boolean }; gjest?: { navn: string } | null };
  entry: Entry | null;
  entries: Entry[];
}

/** /s/<token>: det som er delt med lenke. Forhåndsvisning, nedlasting og (hvis lov) opplasting. Uten innlogging. */
export function PublicShare({ token }: { token: string }) {
  const [data, setData] = useState<PublicData | null>(null);
  const [error, setError] = useState('');
  const [access, setAccess] = useState(() => {
    try {
      return sessionStorage.getItem(`drive-tilgang-${token}`) ?? '';
    } catch {
      return '';
    }
  });
  const [pw, setPw] = useState('');
  // Miniatyrer som ikke finnes (ennå): ikonet vises i stedet.
  const [utenBilde, setUtenBilde] = useState<Set<string>>(() => new Set());
  const [dir, setDir] = useState('/');
  const [entries, setEntries] = useState<Entry[]>([]);
  const [preview, setPreview] = useState<Entry | null>(null);
  const [busy, setBusy] = useState(0);
  // Skjold Kontor: filtypene som kan åpnes for redigering/visning, når Kontor er satt opp.
  const [kontorTyper, setKontorTyper] = useState<string[]>([]);
  const input = useRef<HTMLInputElement>(null);
  const base = `/api/public/${encodeURIComponent(token)}`;
  const qa = (o: Record<string, string>) => new URLSearchParams({ ...o, ...(access ? { access } : {}) }).toString();

  const load = async () => {
    try {
      const d = await fetch(`${base}?${qa({})}`).then(async (r) => {
        const j = await r.json();
        if (!r.ok) throw new ApiError(r.status, j.needs_guest ? 'Denne lenken er en invitasjon. Åpne lenken i e-posten og skriv inn navnet ditt.' : j.error ?? 'Feil');
        return j as PublicData;
      });
      setData(d);
      setEntries(d.entries);
      setDir('/');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Fikk ikke kontakt med serveren');
    }
  };
  useEffect(() => void load(), [access]);
  useEffect(() => void fetch(`${base}/kontor`).then((r) => (r.ok ? r.json() : null)).then((j) => setKontorTyper(j?.typer ?? [])).catch(() => undefined), []);
  const iKontor = (e: Entry) => e.type === 'file' && kontorTyper.includes(filtype(e.name));
  const åpneKontor = (e: Entry | null) => location.assign(`/s/${encodeURIComponent(token)}/kontor${e && e.path !== '/' ? `?path=${encodeURIComponent(e.path)}` : ''}`);

  const openDir = async (p: string) => {
    const r = await fetch(`${base}/files?${qa({ path: p })}`).then((x) => x.json());
    setEntries(r.entries ?? []);
    setDir(p);
  };

  const unlock = async (e: Event) => {
    e.preventDefault();
    try {
      const r = await fetch(`${base}/access`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: pw }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      try {
        sessionStorage.setItem(`drive-tilgang-${token}`, j.access);
      } catch {
        /* ingen lagring */
      }
      setAccess(j.access);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Feil passord', { error: true });
    }
  };

  const urls = {
    inline: (e: Entry) => `${base}/download?${qa({ path: e.path, inline: '1' })}`,
    download: (e: Entry) => (e.type === 'folder' ? `${base}/zip?${qa({ path: e.path })}` : `${base}/download?${qa({ path: e.path })}`),
    thumb: (e: Entry) => `${base}/thumb?${qa({ path: e.path, size: '1024' })}`,
  };

  const upload = async (files: FileList | null) => {
    if (!files?.length) return;
    for (const f of Array.from(files)) {
      setBusy((b) => b + 1);
      try {
        const r = await fetch(`${base}/upload?${qa({ path: `${dir === '/' ? '' : dir}/${f.name}`, mtime: String(f.lastModified) })}`, { method: 'PUT', body: f, headers: { 'content-type': 'application/octet-stream' } });
        if (!r.ok) throw new Error((await r.json()).error);
        toast(`«${f.name}» er lastet opp`);
      } catch (e) {
        toast(e instanceof Error ? e.message : 'Opplastingen feilet', { error: true });
      } finally {
        setBusy((b) => b - 1);
      }
    }
    void openDir(dir);
  };

  if (error) return <Shell><div class="tomt"><h2>Lenken virker ikke</h2><p class="dempet">{error}</p></div></Shell>;
  if (!data) return <div class="laster-side"><span class="spinner" /></div>;
  const owner = data.share.owner;
  if (data.share.needs_password) {
    return (
      <Shell>
        <form class="innlogging-kort" onSubmit={unlock}>
          <Icon name="lock" size={32} />
          <h1>Beskyttet med passord</h1>
          <p class="dempet">{owner.name} har delt noe med deg. Skriv passordet for å åpne det.</p>
          <label class="felt"><span>Passord</span><input type="password" autoFocus value={pw} onInput={(e) => setPw((e.target as HTMLInputElement).value)} /></label>
          <button class="knapp hoved bred">Åpne</button>
        </form>
      </Shell>
    );
  }
  const root = data.entry!;
  const isFolder = root.type === 'folder';
  const canUpload = isFolder && (data.share.allow_upload || data.share.role === 'editor');
  const parts = dir.split('/').filter(Boolean);
  return (
    <Shell>
      <div class="offentlig">
        {data.share.gjest && <GjestLinje navn={data.share.gjest.navn} />}
        <div class="delt-av">
          <Avatar name={owner.name} url={owner.avatar_url} ring={owner.ring} px={40} />
          <div><small class="dempet">Delt av</small><b>{owner.name}</b></div>
          <span class="flex" />
          {canUpload && <button class="knapp" onClick={() => input.current?.click()} disabled={busy > 0}><Icon name="upload" size={18} /> {busy ? 'Laster opp …' : 'Last opp'}</button>}
          <a class="knapp hoved" href={urls.download(isFolder ? { ...root, path: dir } as Entry : root)}><Icon name="download" size={18} /> {isFolder ? 'Last ned alt' : 'Last ned'}</a>
        </div>
        {isFolder ? (
          <>
            <nav class="smuler">
              <button class="lenkeknapp" onClick={() => void openDir('/')}>{root.name}</button>
              {parts.map((p, i) => (
                <span key={i} class="smule"><Icon name="chevron" size={14} /><button class="lenkeknapp" onClick={() => void openDir('/' + parts.slice(0, i + 1).join('/'))}>{p}</button></span>
              ))}
            </nav>
            {entries.length === 0 ? (
              <div class="tomt"><p class="dempet">Mappa er tom.</p></div>
            ) : (
              <div class="liste-vis">
                {entries.map((e) => {
                  const k = kind(e);
                  return (
                    <div key={e.id} class="liste-rad" tabIndex={0} onClick={() => (e.type === 'folder' ? void openDir(e.path) : iKontor(e) ? åpneKontor(e) : canPreview(e) ? setPreview(e) : location.assign(urls.download(e)))}>
                      <span class="navn-celle">
                        {e.has_thumb && !utenBilde.has(e.id) ? <img class="miniatyr lastet" src={`${base}/thumb?${qa({ path: e.path, size: '256' })}`} alt="" loading="lazy" onError={() => setUtenBilde((s) => new Set(s).add(e.id))} /> : <span class="fil-ikon" style={{ color: KIND_COLOR[k] }}><Icon name={kindIcon(k)} size={22} fill={k === 'folder'} color={k === 'folder' ? KIND_COLOR.folder : undefined} /></span>}
                        <span class="navn">{e.name}</span>
                      </span>
                      <span class="dempet skjul-smal">{when(e.mtime)}</span>
                      <span class="dempet mono">{e.type === 'folder' ? '–' : bytes(e.size)}</span>
                      <a class="ikonknapp" href={urls.download(e)} onClick={(ev) => ev.stopPropagation()} aria-label="Last ned"><Icon name="download" size={18} /></a>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        ) : (
          <div class="enkelt-fil">
            {canPreview(root) ? (
              <button class="forhand stor" onClick={() => setPreview(root)}>
                {root.has_thumb ? <img src={urls.thumb(root)} alt="" /> : <Icon name={kindIcon(kind(root))} size={64} color={KIND_COLOR[kind(root)]} />}
              </button>
            ) : (
              <Icon name={kindIcon(kind(root))} size={64} color={KIND_COLOR[kind(root)]} />
            )}
            <h1>{root.name}</h1>
            {iKontor(root) && (
              <button class="knapp hoved" onClick={() => åpneKontor(null)}>
                <Icon name="edit" size={18} /> {data.share.role === 'editor' ? 'Rediger i Skjold Kontor' : 'Åpne i Skjold Kontor'}
              </button>
            )}
            <p class="dempet mono">{bytes(root.size)} · {when(root.mtime)}</p>
          </div>
        )}
        {data.share.expires_at && <p class="dempet liten">Lenken utløper {new Date(data.share.expires_at).toLocaleDateString('nb-NO')}.</p>}
      </div>
      <input ref={input} type="file" multiple hidden onChange={(e) => void upload((e.target as HTMLInputElement).files)} />
      {preview && <Preview entry={preview} list={entries.length ? entries.filter((e) => e.type === 'file' && canPreview(e)) : [root]} onClose={() => setPreview(null)} urls={urls} />}
    </Shell>
  );
}

function Shell({ children }: { children: preact.ComponentChildren }) {
  return (
    <div class="offentlig-skall">
      <header><a href="/"><Wordmark /></a></header>
      <main>{children}</main>
    </div>
  );
}

export { api };
