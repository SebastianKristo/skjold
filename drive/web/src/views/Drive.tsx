import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { api, ApiError, uploadFile, type Entry, type Info, type Me, type UploadJob } from '../api';
import { bytes, canPreview, kind, KIND_COLOR, KIND_NAME, when } from '../format';
import { Icon, kindIcon } from '../components/icons';
import { Avatar, ContextMenu, Prompt, toast, Wordmark, type MenuItem } from '../components/ui';
import { folderUrl, navigate, parse, usePath, type Route } from '../router';
import { Preview } from './Preview';
import { ShareDialog } from './ShareDialog';
import { VersionsDialog } from './VersionsDialog';
import { MoveDialog } from './MoveDialog';
import { Settings } from './Settings';

type Mode = 'rutenett' | 'liste';
const store = {
  get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* ingen lagring */ } },
};

const TITLES: Record<string, string> = { delt: 'Delt med meg', nylige: 'Nylige', stjerne: 'Stjernemerket', papirkurv: 'Papirkurv', innstillinger: 'Innstillinger' };

export function Drive({ me, reloadMe }: { me: Me; reloadMe: () => void }) {
  const path = usePath();
  const route = parse(path);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [folder, setFolder] = useState<Info | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [mode, setMode] = useState<Mode>((store.get('drive-visning') as Mode) || 'rutenett');
  const [sort, setSort] = useState<{ by: 'name' | 'mtime' | 'size'; order: 'asc' | 'desc' }>({ by: 'name', order: 'asc' });
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [menu, setMenu] = useState<{ x: number; y: number; items: (MenuItem | 'skille')[] } | null>(null);
  const [preview, setPreview] = useState<Entry | null>(null);
  const [sharing, setSharing] = useState<Entry | null>(null);
  const [versions, setVersions] = useState<Entry | null>(null);
  const [moving, setMoving] = useState<{ items: Entry[]; copy: boolean } | null>(null);
  const [prompt, setPrompt] = useState<{ kind: 'mappe' } | { kind: 'navn'; e: Entry } | null>(null);
  const [uploads, setUploads] = useState<UploadJob[]>([]);
  const [dragOver, setDragOver] = useState(false);
  const [sideOpen, setSideOpen] = useState(false);
  const [q, setQ] = useState(route.view === 'sok' ? route.q : '');
  const [tick, setTick] = useState(0);
  const fileInput = useRef<HTMLInputElement>(null);
  const dirInput = useRef<HTMLInputElement>(null);
  const routeKey = JSON.stringify(route);

  const folderId = route.view === 'mappe' ? route.id : 'root';
  const canWrite = route.view === 'mappe' && (!folder || folder.role !== 'viewer');

  const load = useCallback(async (quiet = false) => {
    if (route.view === 'innstillinger') return;
    if (!quiet) setLoading(true);
    setError('');
    try {
      if (route.view === 'mappe') {
        const [l, info] = await Promise.all([api.list(route.id, sort.by, sort.order), route.id === 'root' ? Promise.resolve(null) : api.fileInfo(route.id)]);
        setEntries(l.entries);
        setFolder(info);
      } else {
        const url = { delt: '/api/shared-with-me', nylige: '/api/recent', stjerne: '/api/starred', papirkurv: '/api/trash', sok: `/api/search?q=${encodeURIComponent((route as { q: string }).q)}` }[route.view];
        const r = await api.get<{ entries: Entry[] }>(url!);
        setEntries(r.entries);
        setFolder(null);
      }
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Fikk ikke kontakt med serveren');
      setEntries([]);
    } finally {
      setLoading(false);
    }
  }, [routeKey, sort.by, sort.order]);

  useEffect(() => {
    setSelected(new Set());
    setSideOpen(false);
    void load();
  }, [load]);

  // Endringer fra andre enheter (synk, WebDAV, mobilen): long-poll og last inn på nytt.
  useEffect(() => {
    let stop = false;
    let cursor = -1;
    (async () => {
      while (!stop) {
        try {
          if (cursor < 0) cursor = (await api.get<{ changed: boolean; cursor: number }>('/api/changes/wait?cursor=-1&timeout=1')).cursor;
          const r = await api.get<{ changed: boolean; cursor: number }>(`/api/changes/wait?cursor=${cursor}`);
          if (stop) break;
          if (r.changed) {
            cursor = r.cursor;
            setTick((t) => t + 1);
          }
        } catch {
          await new Promise((res) => setTimeout(res, 5000));
        }
      }
    })();
    return () => {
      stop = true;
    };
  }, []);
  useEffect(() => {
    if (tick) void load(true);
  }, [tick]);

  const usage = me.used_bytes;
  const refresh = () => {
    void load(true);
    reloadMe();
  };

  const selectedEntries = useMemo(() => entries.filter((e) => selected.has(e.id)), [entries, selected]);

  // ---------- handlinger ----------
  const open = (e: Entry) => {
    if (route.view === 'papirkurv') return;
    if (e.type === 'folder') navigate(folderUrl(e.id));
    else if (canPreview(e)) setPreview(e);
    else window.location.href = api.download(e.id);
  };

  const trash = async (items: Entry[]) => {
    try {
      await api.trash(items.map((e) => e.id));
      toast(items.length === 1 ? `«${items[0]!.name}» er lagt i papirkurven` : `${items.length} elementer er lagt i papirkurven`, {
        action: { label: 'Angre', run: () => void api.post('/api/trash/restore', { ids: items.map((e) => e.id) }).then(refresh) },
      });
      setSelected(new Set());
      refresh();
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Kunne ikke slette', { error: true });
    }
  };

  const star = async (e: Entry) => {
    await api.star(e.id, !e.starred).catch((err) => toast(err.message, { error: true }));
    refresh();
  };

  const restore = async (items: Entry[]) => {
    await api.post('/api/trash/restore', { ids: items.map((e) => e.id) });
    toast(items.length === 1 ? `«${items[0]!.name}» er gjenopprettet` : `${items.length} elementer er gjenopprettet`);
    setSelected(new Set());
    refresh();
  };

  const purge = async (items?: Entry[]) => {
    const msg = items ? `Slette ${items.length === 1 ? `«${items[0]!.name}»` : `${items.length} elementer`} for godt? Det kan ikke angres.` : 'Tømme papirkurven? Alt i den slettes for godt.';
    if (!confirm(msg)) return;
    await api.del('/api/trash', items ? { ids: items.map((e) => e.id) } : {});
    setSelected(new Set());
    refresh();
  };

  const download = (items: Entry[]) => {
    for (const e of items) {
      const a = document.createElement('a');
      a.href = e.type === 'folder' ? api.zip(e.id) : api.download(e.id);
      a.download = '';
      document.body.appendChild(a);
      a.click();
      a.remove();
    }
  };

  const menuFor = (e: Entry): (MenuItem | 'skille')[] => {
    const items = selected.has(e.id) && selected.size > 1 ? selectedEntries : [e];
    const many = items.length > 1;
    if (route.view === 'papirkurv') {
      return [
        { label: 'Gjenopprett', icon: 'restore', onClick: () => void restore(items) },
        { label: 'Slett for godt', icon: 'trash', danger: true, onClick: () => void purge(items) },
      ];
    }
    const own = !e.owner;
    const editor = own || e.role === 'editor' || folder?.role === 'editor';
    return [
      { label: e.type === 'folder' ? 'Åpne' : 'Forhåndsvis', icon: e.type === 'folder' ? 'drive' : 'image', onClick: () => open(e), hidden: many },
      { label: many ? `Last ned ${items.length}` : e.type === 'folder' ? 'Last ned som zip' : 'Last ned', icon: 'download', onClick: () => download(items) },
      'skille',
      { label: 'Del', icon: 'share', onClick: () => setSharing(e), hidden: many || !own },
      { label: 'Kopier lenke', icon: 'link', hidden: many || !own, onClick: () => void quickLink(e) },
      { label: e.starred ? 'Fjern stjerne' : 'Stjernemerk', icon: 'star', onClick: () => void star(e), hidden: many || !own },
      'skille',
      { label: 'Gi nytt navn', icon: 'edit', onClick: () => setPrompt({ kind: 'navn', e }), hidden: many || !editor },
      { label: 'Flytt til …', icon: 'move', onClick: () => setMoving({ items, copy: false }), hidden: !editor },
      { label: 'Lag en kopi i …', icon: 'copy', onClick: () => setMoving({ items, copy: true }) },
      { label: 'Versjoner', icon: 'history', onClick: () => setVersions(e), hidden: many || e.type === 'folder' },
      'skille',
      { label: 'Legg i papirkurven', icon: 'trash', danger: true, onClick: () => void trash(items), hidden: !editor },
    ];
  };

  const quickLink = async (e: Entry) => {
    try {
      const info = await api.fileInfo(e.id);
      const existing = info.shares.find((s) => s.kind === 'link' && !s.has_password && (!s.expires_at || s.expires_at > Date.now()));
      const s = existing ?? (await api.post<{ url: string }>('/api/shares', { id: e.id, kind: 'link' }));
      await navigator.clipboard.writeText(s.url!);
      toast('Lenken er kopiert');
      refresh();
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Kunne ikke kopiere lenken', { error: true });
    }
  };

  // ---------- opplasting ----------
  const startUploads = async (files: { file: File; rel: string }[], target = folderId) => {
    if (!files.length) return;
    const jobs: UploadJob[] = files.map((f, i) => ({ id: `${Date.now()}-${i}`, name: f.rel || f.file.name, size: f.file.size, done: 0, state: 'venter' }));
    setUploads((u) => [...u.filter((j) => j.state === 'laster' || j.state === 'venter'), ...jobs]);
    const bump = () => setUploads((u) => [...u]);
    let next = 0;
    const worker = async () => {
      while (next < files.length) {
        const i = next++;
        const job = jobs[i]!;
        try {
          await uploadFile(files[i]!.file, target, files[i]!.rel || files[i]!.file.name, job, bump);
          job.state = 'ferdig';
          job.done = job.size;
        } catch (e) {
          job.state = e instanceof ApiError && e.status === -1 ? 'avbrutt' : 'feil';
          job.error = e instanceof Error ? e.message : String(e);
        }
        bump();
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    refresh();
  };

  const onPick = (e: Event) => {
    const input = e.target as HTMLInputElement;
    const files = Array.from(input.files ?? []).map((f) => ({ file: f, rel: (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name }));
    input.value = '';
    void startUploads(files);
  };

  const readEntry = async (entry: FileSystemEntry, prefix: string, out: { file: File; rel: string }[]) => {
    if (entry.isFile) {
      const f = await new Promise<File>((res, rej) => (entry as FileSystemFileEntry).file(res, rej));
      out.push({ file: f, rel: prefix + f.name });
    } else if (entry.isDirectory) {
      const reader = (entry as FileSystemDirectoryEntry).createReader();
      for (;;) {
        const batch = await new Promise<FileSystemEntry[]>((res, rej) => reader.readEntries(res, rej));
        if (!batch.length) break;
        for (const c of batch) await readEntry(c, `${prefix}${entry.name}/`, out);
      }
    }
  };

  const onDrop = async (e: DragEvent, target = folderId) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOver(false);
    const dt = e.dataTransfer;
    if (!dt) return;
    const ids = dt.getData('application/x-skjold-drive');
    if (ids) {
      // Flytt innenfor Drive (dratt inn på en mappe).
      for (const id of ids.split(',')) if (id !== target) await api.move(id, target).catch((err) => toast(err.message, { error: true }));
      refresh();
      return;
    }
    if (!canWrite && target === folderId) {
      toast(route.view === 'mappe' ? 'Du har bare lesetilgang her' : 'Åpne en mappe for å laste opp', { error: true });
      return;
    }
    const out: { file: File; rel: string }[] = [];
    const items = Array.from(dt.items ?? []);
    const fsEntries = items.map((i) => i.webkitGetAsEntry?.()).filter((x): x is FileSystemEntry => Boolean(x));
    if (fsEntries.length) for (const en of fsEntries) await readEntry(en, '', out);
    else for (const f of Array.from(dt.files)) out.push({ file: f, rel: f.name });
    void startUploads(out, target);
  };

  // ---------- tastatur ----------
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || preview || sharing || versions || moving || prompt) return;
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedEntries.length && route.view !== 'papirkurv') {
        e.preventDefault();
        void trash(selectedEntries);
      } else if (e.key === 'Enter' && selectedEntries.length === 1) open(selectedEntries[0]!);
      else if (e.key === 'a' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setSelected(new Set(entries.map((x) => x.id)));
      } else if (e.key === 'Escape') setSelected(new Set());
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });

  const select = (e: Entry, ev: MouseEvent) => {
    const s = new Set(ev.metaKey || ev.ctrlKey ? selected : []);
    if (ev.shiftKey && selected.size) {
      const ids = entries.map((x) => x.id);
      const last = ids.indexOf([...selected].pop()!);
      const cur = ids.indexOf(e.id);
      for (let i = Math.min(last, cur); i <= Math.max(last, cur); i++) s.add(ids[i]!);
    } else if (s.has(e.id) && (ev.metaKey || ev.ctrlKey)) s.delete(e.id);
    else s.add(e.id);
    setSelected(s);
  };

  const onContext = (e: Entry, ev: MouseEvent) => {
    ev.preventDefault();
    if (!selected.has(e.id)) setSelected(new Set([e.id]));
    setMenu({ x: ev.clientX, y: ev.clientY, items: menuFor(e) });
  };

  const newMenu = (ev: MouseEvent) => {
    const r = (ev.currentTarget as HTMLElement).getBoundingClientRect();
    setMenu({
      x: r.left,
      y: r.bottom + 6,
      items: [
        { label: 'Ny mappe', icon: 'folderPlus', onClick: () => setPrompt({ kind: 'mappe' }) },
        'skille',
        { label: 'Last opp filer', icon: 'upload', onClick: () => fileInput.current?.click() },
        { label: 'Last opp mappe', icon: 'upload', onClick: () => dirInput.current?.click() },
      ],
    });
  };

  const sortBy = (by: 'name' | 'mtime' | 'size') => setSort((s) => ({ by, order: s.by === by && s.order === 'asc' ? 'desc' : 'asc' }));
  const setModeSaved = (m: Mode) => {
    setMode(m);
    store.set('drive-visning', m);
  };

  const title = route.view === 'mappe' ? (route.id === 'root' ? 'Min Drive' : folder?.name ?? '') : route.view === 'sok' ? `Søk: «${route.q}»` : TITLES[route.view]!;

  return (
    <div class={`skall${sideOpen ? ' side-apen' : ''}`}>
      <aside class="sidestolpe">
        <div class="side-topp">
          <a href="/" onClick={(e) => { e.preventDefault(); navigate('/'); }}><Wordmark /></a>
        </div>
        <button class="knapp ny" onClick={newMenu} disabled={!canWrite} title={canWrite ? '' : 'Åpne en mappe du kan skrive i'}>
          <Icon name="plus" /> Ny
        </button>
        <nav>
          <NavLink to="/" icon="drive" label="Min Drive" active={route.view === 'mappe' && (route.id === 'root' || !folder?.owner)} onDrop={(e) => onDrop(e, 'root')} />
          <NavLink to="/delt-med-meg" icon="shared" label="Delt med meg" active={route.view === 'delt' || (route.view === 'mappe' && Boolean(folder?.owner))} />
          <NavLink to="/nylige" icon="recent" label="Nylige" active={route.view === 'nylige'} />
          <NavLink to="/stjernemerket" icon="star" label="Stjernemerket" active={route.view === 'stjerne'} />
          <NavLink to="/papirkurv" icon="trash" label="Papirkurv" active={route.view === 'papirkurv'} />
        </nav>
        <div class="lagring">
          <div class="lagring-tittel"><Icon name="storage" size={16} /> Lagring</div>
          {me.quota_bytes ? (
            <>
              <div class="maaler"><i style={{ width: `${Math.min(100, (usage / me.quota_bytes) * 100)}%` }} /></div>
              <small>{bytes(usage)} av {bytes(me.quota_bytes)} brukt</small>
            </>
          ) : (
            <small>{bytes(usage)} brukt</small>
          )}
        </div>
        <NavLink to="/innstillinger" icon="settings" label="Innstillinger" active={route.view === 'innstillinger'} />
      </aside>
      <div class="side-slor" onClick={() => setSideOpen(false)} />

      <div class="hovedfelt">
        <header class="toppfelt">
          <button class="ikonknapp meny-knapp" onClick={() => setSideOpen(true)} aria-label="Meny"><Icon name="menu" /></button>
          <form class="sok" onSubmit={(e) => { e.preventDefault(); if (q.trim()) navigate(`/sok?q=${encodeURIComponent(q.trim())}`); }}>
            <Icon name="search" size={18} />
            <input type="search" placeholder="Søk i Drive" value={q} onInput={(e) => setQ((e.target as HTMLInputElement).value)} />
          </form>
          <ProfileButton me={me} onChange={reloadMe} />
        </header>

        {route.view === 'innstillinger' ? (
          <Settings me={me} onChange={reloadMe} />
        ) : (
          <main
            class={`innhold${dragOver ? ' slipp' : ''}`}
            onDragOver={(e) => {
              if (e.dataTransfer?.types.includes('Files')) {
                e.preventDefault();
                setDragOver(true);
              }
            }}
            onDragLeave={(e) => {
              if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node)) setDragOver(false);
            }}
            onDrop={(e) => void onDrop(e)}
            onClick={(e) => e.target === e.currentTarget && setSelected(new Set())}
            onContextMenu={(e) => {
              if (e.target !== e.currentTarget || !canWrite) return;
              e.preventDefault();
              setMenu({ x: e.clientX, y: e.clientY, items: [
                { label: 'Ny mappe', icon: 'folderPlus', onClick: () => setPrompt({ kind: 'mappe' }) },
                { label: 'Last opp filer', icon: 'upload', onClick: () => fileInput.current?.click() },
              ] });
            }}
          >
            <div class="tittelrad">
              <Crumbs route={route} folder={folder} title={title} onDrop={onDrop} />
              <div class="verktoy">
                {selected.size > 0 && route.view !== 'papirkurv' && (
                  <span class="valgt-verktoy">
                    <span class="mono">{selected.size} VALGT</span>
                    <button class="ikonknapp" title="Last ned" onClick={() => download(selectedEntries)}><Icon name="download" /></button>
                    <button class="ikonknapp" title="Flytt" onClick={() => setMoving({ items: selectedEntries, copy: false })}><Icon name="move" /></button>
                    <button class="ikonknapp" title="Legg i papirkurven" onClick={() => void trash(selectedEntries)}><Icon name="trash" /></button>
                  </span>
                )}
                {route.view === 'papirkurv' && entries.length > 0 && <button class="knapp" onClick={() => void purge()}>Tøm papirkurven</button>}
                <div class="bryter" role="group" aria-label="Visning">
                  <button class={mode === 'rutenett' ? 'pa' : ''} onClick={() => setModeSaved('rutenett')} title="Rutenett"><Icon name="grid" size={18} /></button>
                  <button class={mode === 'liste' ? 'pa' : ''} onClick={() => setModeSaved('liste')} title="Liste"><Icon name="list" size={18} /></button>
                </div>
              </div>
            </div>
            {route.view === 'papirkurv' && <p class="dempet info-linje">Det som ligger i papirkurven, slettes for godt etter 30 dager.</p>}

            {loading ? (
              <div class="tomt"><span class="spinner" /></div>
            ) : error ? (
              <div class="tomt"><p class="feilmelding">{error}</p><button class="knapp" onClick={() => void load()}>Prøv igjen</button></div>
            ) : entries.length === 0 ? (
              <Empty route={route} canWrite={canWrite} onUpload={() => fileInput.current?.click()} />
            ) : mode === 'rutenett' ? (
              <Grid entries={entries} selected={selected} onSelect={select} onOpen={open} onContext={onContext} onDropInto={(e, id) => void onDrop(e, id)} />
            ) : (
              <List entries={entries} selected={selected} onSelect={select} onOpen={open} onContext={onContext} sort={sort} sortBy={sortBy} trash={route.view === 'papirkurv'} onDropInto={(e, id) => void onDrop(e, id)} />
            )}
            {dragOver && <div class="slipp-hint"><Icon name="upload" size={28} /> Slipp for å laste opp til {title || 'Min Drive'}</div>}
          </main>
        )}
      </div>

      <input ref={fileInput} type="file" multiple hidden onChange={onPick} />
      <input ref={dirInput} type="file" hidden onChange={onPick} {...{ webkitdirectory: '' }} />

      {uploads.length > 0 && <UploadPanel jobs={uploads} onClose={() => setUploads([])} />}
      {menu && <ContextMenu {...menu} onClose={() => setMenu(null)} />}
      {preview && <Preview entry={preview} list={entries.filter((e) => e.type === 'file' && canPreview(e))} onClose={() => setPreview(null)} onShare={(e) => { setPreview(null); setSharing(e); }} />}
      {sharing && <ShareDialog entry={sharing} onClose={() => { setSharing(null); refresh(); }} />}
      {versions && <VersionsDialog entry={versions} onClose={() => { setVersions(null); refresh(); }} />}
      {moving && <MoveDialog items={moving.items} copy={moving.copy} onClose={() => setMoving(null)} onDone={() => { setMoving(null); setSelected(new Set()); refresh(); }} />}
      {prompt?.kind === 'mappe' && (
        <Prompt title="Ny mappe" label="Navn" initial="Ny mappe" okLabel="Lag mappe" onClose={() => setPrompt(null)}
          onOk={(name) => void api.mkdir(folderId, name).then(() => { setPrompt(null); refresh(); }).catch((e) => toast(e.message, { error: true }))} />
      )}
      {prompt?.kind === 'navn' && (
        <Prompt title="Gi nytt navn" label="Navn" initial={prompt.e.name} okLabel="Lagre" onClose={() => setPrompt(null)}
          select={[0, prompt.e.type === 'file' && prompt.e.name.lastIndexOf('.') > 0 ? prompt.e.name.lastIndexOf('.') : prompt.e.name.length]}
          onOk={(name) => void api.rename(prompt.e.id, name).then(() => { setPrompt(null); refresh(); }).catch((e) => toast(e.message, { error: true }))} />
      )}
    </div>
  );
}

function NavLink({ to, icon, label, active, onDrop }: { to: string; icon: string; label: string; active: boolean; onDrop?: (e: DragEvent) => void }) {
  const [over, setOver] = useState(false);
  return (
    <a href={to} class={`nav${active ? ' aktiv' : ''}${over ? ' over' : ''}`} onClick={(e) => { e.preventDefault(); navigate(to); }}
      onDragOver={onDrop ? (e) => { e.preventDefault(); setOver(true); } : undefined} onDragLeave={() => setOver(false)}
      onDrop={onDrop ? (e) => { setOver(false); onDrop(e); } : undefined}>
      <Icon name={icon} /> <span>{label}</span>
    </a>
  );
}

function Crumbs({ route, folder, title, onDrop }: { route: Route; folder: Info | null; title: string; onDrop: (e: DragEvent, id: string) => void }) {
  if (route.view !== 'mappe' || route.id === 'root' || !folder) return <h1 class="sidetittel">{title}</h1>;
  const shared = Boolean(folder.owner);
  const first = shared ? { label: 'Delt med meg', to: '/delt-med-meg', id: '' } : { label: 'Min Drive', to: '/', id: 'root' };
  return (
    <nav class="smuler" aria-label="Plassering">
      <a href={first.to} onClick={(e) => { e.preventDefault(); navigate(first.to); }} onDragOver={(e) => first.id && e.preventDefault()} onDrop={(e) => first.id && onDrop(e, first.id)}>{first.label}</a>
      {folder.ancestors.map((a) => (
        <span key={a.id} class="smule">
          <Icon name="chevron" size={14} />
          <a href={folderUrl(a.id)} onClick={(e) => { e.preventDefault(); navigate(folderUrl(a.id)); }} onDragOver={(e) => e.preventDefault()} onDrop={(e) => onDrop(e, a.id)}>{a.name}</a>
        </span>
      ))}
      <span class="smule"><Icon name="chevron" size={14} /><h1 class="sidetittel">{title}</h1></span>
    </nav>
  );
}

function Empty({ route, canWrite, onUpload }: { route: Route; canWrite: boolean; onUpload: () => void }) {
  const text: Record<string, [string, string]> = {
    mappe: ['Mappa er tom', canWrite ? 'Dra filer hit, eller last opp med «Ny».' : 'Det er ingenting her ennå.'],
    delt: ['Ingenting er delt med deg', 'Når noen deler en fil eller mappe med deg, kommer den her.'],
    nylige: ['Ingen nylige filer', 'Filer du laster opp eller endrer, kommer her.'],
    stjerne: ['Ingen stjernemerkede', 'Stjernemerk det du bruker ofte, så finner du det her.'],
    papirkurv: ['Papirkurven er tom', 'Det du sletter, ligger her i 30 dager.'],
    sok: ['Ingen treff', 'Prøv et annet ord, eller en del av filnavnet.'],
  };
  const [h, p] = text[route.view] ?? text.mappe!;
  return (
    <div class="tomt">
      <div class="tomt-ikon"><Icon name={route.view === 'papirkurv' ? 'trash' : route.view === 'sok' ? 'search' : 'drive'} size={36} /></div>
      <h2>{h}</h2>
      <p class="dempet">{p}</p>
      {route.view === 'mappe' && canWrite && <button class="knapp hoved" onClick={onUpload}><Icon name="upload" size={18} /> Last opp</button>}
    </div>
  );
}

interface ViewProps {
  entries: Entry[];
  selected: Set<string>;
  onSelect: (e: Entry, ev: MouseEvent) => void;
  onOpen: (e: Entry) => void;
  onContext: (e: Entry, ev: MouseEvent) => void;
  onDropInto: (ev: DragEvent, id: string) => void;
}

/** Dra elementer (internt) for å flytte dem inn i en mappe. */
function dragProps(e: Entry, p: ViewProps) {
  return {
    draggable: !e.trashed_at,
    onDragStart: (ev: DragEvent) => {
      const ids = p.selected.has(e.id) ? [...p.selected] : [e.id];
      ev.dataTransfer?.setData('application/x-skjold-drive', ids.join(','));
      if (ev.dataTransfer) ev.dataTransfer.effectAllowed = 'move';
    },
    ...(e.type === 'folder'
      ? {
          onDragOver: (ev: DragEvent) => {
            ev.preventDefault();
            (ev.currentTarget as HTMLElement).classList.add('over');
          },
          onDragLeave: (ev: DragEvent) => (ev.currentTarget as HTMLElement).classList.remove('over'),
          onDrop: (ev: DragEvent) => {
            (ev.currentTarget as HTMLElement).classList.remove('over');
            p.onDropInto(ev, e.id);
          },
        }
      : {}),
  };
}

function Thumb({ e, size = 256 }: { e: Entry; size?: number }) {
  const [bad, setBad] = useState(false);
  const k = kind(e);
  if (e.has_thumb && !bad) return <img class="miniatyr" src={api.thumb(e, size)} alt="" loading="lazy" onError={() => setBad(true)} />;
  return (
    <span class="fil-ikon" style={{ color: KIND_COLOR[k] }}>
      <Icon name={kindIcon(k)} size={size > 100 ? 44 : 22} fill={k === 'folder'} color={k === 'folder' ? KIND_COLOR.folder : undefined} />
    </span>
  );
}

function Grid(p: ViewProps) {
  const folders = p.entries.filter((e) => e.type === 'folder');
  const files = p.entries.filter((e) => e.type === 'file');
  const cell = (e: Entry) => (
    <div key={e.id} class={`celle ${e.type}${p.selected.has(e.id) ? ' valgt' : ''}`} tabIndex={0}
      onClick={(ev) => p.onSelect(e, ev)} onDblClick={() => p.onOpen(e)} onContextMenu={(ev) => p.onContext(e, ev)}
      onKeyDown={(ev) => ev.key === 'Enter' && p.onOpen(e)} {...dragProps(e, p)}>
      {e.type === 'folder' ? (
        <div class="mappe-rad">
          <Icon name="drive" fill color={KIND_COLOR.folder} />
          <span class="navn" title={e.name}>{e.name}</span>
          {e.shared && <Icon name="shared" size={16} />}
          {e.starred && <Icon name="star" size={16} fill color="#f0c46a" />}
        </div>
      ) : (
        <>
          <div class="forhand"><Thumb e={e} /></div>
          <div class="fil-rad">
            <span class="navn" title={e.name}>{e.name}</span>
            {e.shared && <Icon name="shared" size={15} />}
            {e.starred && <Icon name="star" size={15} fill color="#f0c46a" />}
          </div>
          <div class="meta mono">{e.owner ? e.owner.name : when(e.mtime)} · {bytes(e.size)}</div>
        </>
      )}
      <button class="ikonknapp mer" aria-label="Mer" onClick={(ev) => { ev.stopPropagation(); p.onContext(e, ev); }}><Icon name="more" size={18} /></button>
    </div>
  );
  return (
    <div class="rutenett-vis">
      {folders.length > 0 && <><h3 class="gruppe mono">MAPPER</h3><div class="mapper">{folders.map(cell)}</div></>}
      {files.length > 0 && <><h3 class="gruppe mono">FILER</h3><div class="filer">{files.map(cell)}</div></>}
    </div>
  );
}

function List(p: ViewProps & { sort: { by: string; order: string }; sortBy: (b: 'name' | 'mtime' | 'size') => void; trash: boolean }) {
  const arrow = (b: string) => (p.sort.by === b ? (p.sort.order === 'asc' ? ' ↑' : ' ↓') : '');
  return (
    <div class="liste-vis" role="table">
      <div class="liste-rad hode" role="row">
        <button onClick={() => p.sortBy('name')}>Navn{arrow('name')}</button>
        <span class="skjul-smal">Eier</span>
        <button class="skjul-smal" onClick={() => p.sortBy('mtime')}>{p.trash ? 'Slettet' : 'Endret'}{arrow('mtime')}</button>
        <button onClick={() => p.sortBy('size')}>Størrelse{arrow('size')}</button>
        <span />
      </div>
      {p.entries.map((e) => (
        <div key={e.id} role="row" class={`liste-rad${p.selected.has(e.id) ? ' valgt' : ''}`} tabIndex={0}
          onClick={(ev) => p.onSelect(e, ev)} onDblClick={() => p.onOpen(e)} onContextMenu={(ev) => p.onContext(e, ev)}
          onKeyDown={(ev) => ev.key === 'Enter' && p.onOpen(e)} {...dragProps(e, p)}>
          <span class="navn-celle">
            <Thumb e={e} size={64} />
            <span class="navn" title={e.path}>{e.name}</span>
            {e.shared && <Icon name="shared" size={15} />}
            {e.starred && <Icon name="star" size={15} fill color="#f0c46a" />}
          </span>
          <span class="dempet skjul-smal">{e.owner ? e.owner.name : 'meg'}</span>
          <span class="dempet skjul-smal">{when(p.trash ? e.trashed_at : e.mtime)}</span>
          <span class="dempet mono">{e.type === 'folder' ? '–' : bytes(e.size)}</span>
          <button class="ikonknapp" aria-label="Mer" onClick={(ev) => { ev.stopPropagation(); p.onContext(e, ev); }}><Icon name="more" size={18} /></button>
        </div>
      ))}
    </div>
  );
}

function UploadPanel({ jobs, onClose }: { jobs: UploadJob[]; onClose: () => void }) {
  const [small, setSmall] = useState(false);
  const active = jobs.filter((j) => j.state === 'laster' || j.state === 'venter');
  const failed = jobs.filter((j) => j.state === 'feil');
  const total = jobs.reduce((n, j) => n + j.size, 0) || 1;
  const done = jobs.reduce((n, j) => n + Math.min(j.done, j.size), 0);
  const head = active.length ? `Laster opp ${active.length} ${active.length === 1 ? 'fil' : 'filer'} · ${Math.round((done / total) * 100)} %` : failed.length ? `${failed.length} feilet` : 'Opplastingen er ferdig';
  return (
    <div class="opplasting">
      <header>
        <strong>{head}</strong>
        <button class="ikonknapp" onClick={() => setSmall(!small)} aria-label="Vis/skjul"><Icon name="chevron" size={18} /></button>
        {!active.length && <button class="ikonknapp" onClick={onClose} aria-label="Lukk"><Icon name="close" size={18} /></button>}
      </header>
      <div class="maaler"><i style={{ width: `${(done / total) * 100}%` }} /></div>
      {!small && (
        <ul>
          {jobs.map((j) => (
            <li key={j.id} class={j.state}>
              <span class="navn" title={j.error ?? j.name}>{j.name}</span>
              <span class="mono dempet">
                {j.state === 'laster' ? `${Math.round((j.done / (j.size || 1)) * 100)} %` : j.state === 'ferdig' ? <Icon name="check" size={16} color="#5fb3a1" /> : j.state === 'feil' ? 'feil' : j.state === 'avbrutt' ? 'avbrutt' : 'venter'}
              </span>
              {j.state === 'laster' && j.abort && <button class="ikonknapp" onClick={() => j.abort?.()} aria-label="Avbryt"><Icon name="close" size={14} /></button>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ProfileButton({ me, onChange }: { me: Me; onChange: () => void }) {
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const dark = document.documentElement.dataset.theme ? document.documentElement.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  const theme = () => {
    const next = dark ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    store.set('drive-tema', next === 'light' ? 'lys' : 'mork');
    onChange();
  };
  return (
    <>
      <button class="profil" onClick={(e) => { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); setMenu({ x: r.right - 220, y: r.bottom + 8 }); }} aria-label="Konto">
        <Avatar name={me.name} url={me.avatar_url} ring={me.ring} px={36} />
      </button>
      {menu && (
        <ContextMenu x={menu.x} y={menu.y} onClose={() => setMenu(null)} items={[
          { label: `${me.name} (${me.username})`, icon: 'users', onClick: () => navigate('/innstillinger') },
          { label: 'Innstillinger', icon: 'settings', onClick: () => navigate('/innstillinger') },
          { label: dark ? 'Lyst tema' : 'Mørkt tema', icon: dark ? 'sun' : 'moon', onClick: theme },
          'skille',
          { label: 'Logg ut', icon: 'logout', onClick: () => void api.post('/api/auth/logout').then(() => location.assign('/')) },
        ]} />
      )}
    </>
  );
}

export { KIND_NAME };
