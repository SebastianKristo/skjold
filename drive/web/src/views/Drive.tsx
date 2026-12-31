import { bekreft } from '../components/bekreft';
import { useEffect, useRef, useState } from 'preact/hooks';
import { api, ApiError, uploadFile, type AppTile, type Entry, type Info, type Label, type Me, type UploadJob } from '../api';
import { canPreview, KIND_NAME, LABEL_COLORS, SNARVEI, snarveiApp, trygUrl, type SnarveiApp } from '../format';
import { Ctx, useDrive as useContextDrive, type DriveCtx, type Menu } from '../ctx';
import { Icon } from '../components/icons';
import { ContextMenu, Prompt, toast } from '../components/ui';
import { Sidebar, Topbar } from '../components/chrome';
import { EmptyArt } from '../components/art';
import { folderUrl, navigate, parse, searchUrl, usePath, type Route } from '../router';
import { visBilde } from './Bildeverktoy';
import { Preview } from './Preview';
import { ShareDialog } from './ShareDialog';
import { VersionsDialog } from './VersionsDialog';
import { MoveDialog } from './MoveDialog';
import { Settings } from './Settings';
import { Admin } from './Admin';
import { GodkjennVarsel, useGodkjenn } from './Godkjenn';
import { Browser } from './Browser';
import { Home } from './Home';
import { Activity } from './Activity';
import { Projects, ProjectView } from './Projects';
import { Storage } from './Storage';
import { Details } from './Details';
import { DiskView } from './Disk';
import { kanÅpnes, kontorUrl, SLAG, useKontor } from '../kontor';
import { SmbImportDialog, SmbJobbPanel, aktiv, useSmb, type SmbDeling, type SmbJobb } from './SmbImport';
import { ColorDialog, HelpDialog, LabelsDialog, ProjectForm, ProjectPicker, SearchFilters } from './dialogs';
import { EndrePassordArk, FjernLaasArk, LaasMappeArk, LaasOppArk, LaastLinje, type LaastInfo } from './Laast';

type Dialog =
  | { kind: 'mappe'; target: string }
  | { kind: 'nytt-dokument'; app: SnarveiApp; url: string; target?: string }
  | { kind: 'navn'; e: Entry }
  | { kind: 'farge'; items: Entry[] }
  | { kind: 'etiketter'; items: Entry[] }
  | { kind: 'prosjekt'; items: Entry[] }
  | { kind: 'nytt-prosjekt'; ids?: string[] }
  | { kind: 'hjelp' }
  | { kind: 'filtre' }
  | { kind: 'smb'; deling?: SmbDeling; mappe: { id: string; name: string } | null }
  | { kind: 'laas-opp'; mappe: LaastInfo; etter?: () => void }
  | { kind: 'laas-mappe'; e?: Entry; target?: string }
  | { kind: 'laas-passord'; mappe: LaastInfo }
  | { kind: 'laas-fjern'; mappe: LaastInfo };

export function Drive({ me, reloadMe }: { me: Me; reloadMe: () => void }) {
  const [godkjenn, oppdaterGodkjenn] = useGodkjenn();
  const path = usePath();
  const route = parse(path);
  const routeKey = JSON.stringify(route);
  const [tick, setTick] = useState(0);
  const [menu, setMenu] = useState<{ x: number; y: number; items: Menu } | null>(null);
  const [preview, setPreview] = useState<{ e: Entry; list: Entry[] } | null>(null);
  const [sharing, setSharing] = useState<Entry | null>(null);
  const [versions, setVersions] = useState<Entry | null>(null);
  const [moving, setMoving] = useState<{ items: Entry[]; copy: boolean } | null>(null);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [uploads, setUploads] = useState<UploadJob[]>([]);
  const smb = useSmb();
  const [smbJobb, setSmbJobb] = useState<SmbJobb | null>(null);
  // En import som allerede går (f.eks. etter at siden ble lastet på nytt), vises med en gang.
  useEffect(() => {
    if (!smb?.tillatt) return;
    void api.get<{ jobber: SmbJobb[] }>('/api/smb/jobber').then((r) => {
      const a = r.jobber.find(aktiv);
      if (a) setSmbJobb(a);
    }).catch(() => undefined);
  }, [smb?.tillatt]);
  const [sideOpen, setSideOpen] = useState(false);
  const [details, setDetails] = useState(() => {
    try {
      return localStorage.getItem('drive-detaljer') === '1' && innerWidth > 1100;
    } catch {
      return false;
    }
  });
  const [focus, setFocus] = useState<Entry | null>(null);
  const [q, setQ] = useState(route.view === 'sok' ? route.q : '');
  const [pins, setPins] = useState<Set<string>>(new Set());
  const [labels, setLabels] = useState<Label[]>(Object.entries(LABEL_COLORS).map(([key, l]) => ({ key: key as Label['key'], ...l, count: 0 })));
  const [apps, setApps] = useState<{ apps: AppTile[]; cloud_url: string | null }>({ apps: [], cloud_url: null });
  const [folderInfo, setFolder] = useState<Info | null>(null);
  const folder = route.view === 'mappe' && route.id === folderInfo?.id ? folderInfo : null;
  const kontor = useKontor();
  const uploadTarget = useRef('root');
  const fileInput = useRef<HTMLInputElement>(null);
  const dirInput = useRef<HTMLInputElement>(null);

  const refresh = () => {
    setTick((t) => t + 1);
    reloadMe();
  };

  useEffect(() => {
    setSideOpen(false);
    setFocus(null);
    if (route.view !== 'sok') setQ('');
  }, [routeKey]);

  // Mappa man står i (tittel, smuler, rolle).
  useEffect(() => {
    const controller = new AbortController();
    if (route.view === 'mappe' && route.id !== 'root') {
      void api.fileInfo(route.id, controller.signal)
        .then(info => { if (!controller.signal.aborted) setFolder(info); })
        .catch(() => { if (!controller.signal.aborted) setFolder(null); });
    } else setFolder(null);
    return () => controller.abort();
  }, [routeKey, tick]);

  useEffect(() => {
    void api.pins().then((r) => setPins(new Set(r.entries.map((e) => e.id)))).catch(() => undefined);
    void api.labels().then((r) => setLabels(r.labels)).catch(() => undefined);
  }, [tick]);
  useEffect(() => void api.apps().then(setApps).catch(() => undefined), []);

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

  const fail = (e: unknown, fallback = 'Noe gikk galt') => toast(e instanceof ApiError ? e.message : fallback, { error: true });

  // ---------- handlinger ----------
  const lukkBilde = useRef<(() => void) | undefined>(undefined);
  useEffect(() => () => lukkBilde.current?.(), []);

  const open = (e: Entry, list: Entry[] = []) => {
    if (e.trashed_at) return;
    if (e.type === 'folder') navigate(folderUrl(e.id));
    else if (kanÅpnes(kontor, e)) navigate(kontorUrl(e.id));
    else if (snarveiApp(e)) void openSnarvei(e);
    else if (canPreview(e)) {
      if (window.SkjoldPhoto) {
        lukkBilde.current = visBilde(e, list, {
          share: setSharing,
          link: file => void copyLink(file),
          project: file => setDialog({ kind: 'prosjekt', items: [file] }),
          move: file => setMoving({ items: [file], copy: false }),
          copy: file => setMoving({ items: [file], copy: true }),
          rename: file => setDialog({ kind: 'navn', e: file }),
          favorite: async (file, next) => {
            try {
              const saved = await api.star(file.id, next);
              refresh();
              return saved.starred;
            } catch (err) {
              fail(err);
              return !next;
            }
          },
          trash: file => void trash([file]),
          upload: (file, target) => void startUploads([{ file, rel: file.name }], target),
          close: () => { lukkBilde.current = undefined; },
        });
        if (lukkBilde.current) return;
      }
      setPreview({ e, list: list.filter((x) => x.type === 'file' && canPreview(x)) });
    }
    else download([e]);
  };

  /** Snarvei til Skriv eller Notat: åpne dokumentet i appen (ny fane), som Google Dokumenter fra Google Disk. */
  const openSnarvei = async (e: Entry) => {
    // Fanen åpnes med en gang (mens klikket fortsatt gjelder), ellers stopper nettleseren den.
    const w = window.open('', '_blank');
    try {
      const s = await api.snarvei(e.id);
      const url = trygUrl(s.url);
      if (!url) throw new Error('Snarveien har en ugyldig adresse');
      if (!s.kjent && !await bekreft(`Åpne ${new URL(url).host}? Adressen er ikke en ${s.produkt}-server som Drive kjenner.`, 'Åpne lenken', false)) {
        w?.close();
        return;
      }
      if (w) {
        w.opener = null;
        w.location.href = url;
      } else location.href = url;
    } catch (err) {
      w?.close();
      fail(err, 'Kunne ikke åpne dokumentet');
    }
  };

  /** «Ny → Skriv-dokument / Notat-side»: appen lager dokumentet og sender snarveien tilbake til mappa. */
  const newDocument = (app: SnarveiApp, base: string, tittel: string, target?: string) => {
    const u = new URL(`${base.replace(/\/+$/, '')}/`);
    u.searchParams.set('ny', '1');
    if (tittel) u.searchParams.set('tittel', tittel);
    if (target) u.searchParams.set('drive_mappe', target);
    u.searchParams.set('drive', location.origin);
    if (!window.open(u.href, '_blank')) location.href = u.href;
    toast(`${SNARVEI[app].produkt} åpnes i en ny fane. Snarveien kommer hit når dokumentet er laget.`);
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

  const trash = async (items: Entry[]) => {
    try {
      await api.trash(items.map((e) => e.id));
      toast(items.length === 1 ? `«${items[0]!.name}» er lagt i papirkurven` : `${items.length} elementer er lagt i papirkurven`, {
        action: { label: 'Angre', run: () => void restore(items) },
      });
      refresh();
    } catch (e) {
      fail(e, 'Kunne ikke slette');
    }
  };

  const restore = async (items: Entry[]) => {
    try { await api.post('/api/trash/restore', { ids: items.map((e) => e.id) }); }
    catch (err) { fail(err, 'Kunne ikke gjenopprette'); return; }
    toast(items.length === 1 ? `«${items[0]!.name}» er gjenopprettet` : `${items.length} elementer er gjenopprettet`);
    refresh();
  };

  const purge = async (items?: Entry[]) => {
    const msg = items ? `Slette ${items.length === 1 ? `«${items[0]!.name}»` : `${items.length} elementer`} for godt? Det kan ikke angres.` : 'Tømme papirkurven? Alt i den slettes for godt.';
    if (!await bekreft(msg, 'Slett permanent')) return;
    await api.del('/api/trash', items ? { ids: items.map((e) => e.id) } : {}).catch(fail);
    refresh();
  };

  const copyLink = async (e: Entry) => {
    try {
      const info = await api.fileInfo(e.id);
      const existing = info.shares.find((s) => s.kind === 'link' && !s.has_password && (!s.expires_at || s.expires_at > Date.now()));
      const s = existing ?? (await api.post<{ url: string }>('/api/shares', { id: e.id, kind: 'link' }));
      await navigator.clipboard.writeText(s.url!);
      toast('Lenken er kopiert');
      refresh();
    } catch (err) {
      fail(err, 'Kunne ikke kopiere lenken');
    }
  };

  const setStar = (items: Entry[], on: boolean) => void Promise.all(items.map((e) => api.star(e.id, on))).then(refresh).catch(fail);
  const setPin = (e: Entry, on: boolean) => void api.pin(e.id, on).then((r) => { setPins(new Set(r.entries.map((x) => x.id))); refresh(); toast(on ? `«${e.name}» er festet på Hjem` : 'Ikke festet lenger'); }).catch(fail);

  const entryMenu: DriveCtx['entryMenu'] = (e, selection, opts = {}) => {
    const items = selection.length ? selection : [e];
    const many = items.length > 1;
    const done = () => opts.onChange?.();
    if (opts.trash || e.trashed_at) {
      return [
        { label: 'Gjenopprett', icon: 'restore', onClick: () => void restore(items).then(done) },
        { label: 'Slett for godt', icon: 'trash', danger: true, onClick: () => void purge(items).then(done) },
      ];
    }
    const own = items.every((x) => !x.owner);
    const editor = own || items.every((x) => x.role === 'editor') || folder?.role === 'editor';
    const folders = items.every((x) => x.type === 'folder');
    const starred = items.every((x) => x.starred);
    // Låste mapper (og det som ligger i dem) kan ikke deles, kopieres som mappe eller åpnes i Kontor.
    const laast = items.some((x) => x.locked || x.encrypted);
    const kanLåses = !many && own && e.type === 'folder' && !e.locked && !e.encrypted && !e.shared && !e.id.startsWith('disk:');
    return [
      { label: e.type === 'folder' ? 'Åpne' : snarveiApp(e) ? `Åpne i ${SNARVEI[snarveiApp(e)!].produkt}` : 'Forhåndsvis', icon: e.type === 'folder' ? 'drive' : snarveiApp(e) ? 'edit' : 'image', onClick: () => open(e), hidden: many || kanÅpnes(kontor, e) },
      { label: 'Åpne i Skjold Kontor', icon: 'edit', onClick: () => navigate(kontorUrl(e.id)), hidden: many || !kanÅpnes(kontor, e) || laast },
      { label: many ? `Last ned ${items.length}` : e.type === 'folder' ? 'Last ned som zip' : 'Last ned', icon: 'download', onClick: () => download(items) },
      'skille',
      { label: 'Del', icon: 'share', onClick: () => setSharing(e), hidden: many || !own || laast },
      { label: 'Kopier lenke', icon: 'link', hidden: many || !own || laast, onClick: () => void copyLink(e) },
      'skille',
      { label: 'Lås mappe …', icon: 'lock', hidden: !kanLåses, onClick: () => setDialog({ kind: 'laas-mappe', e }) },
      { label: 'Lås nå', icon: 'lock', hidden: many || !e.locked, onClick: () => void api.post(`/api/laast/${encodeURIComponent(e.id)}/laas`).then(() => { toast(`«${e.name}» er låst`); refresh(); }).catch(fail) },
      { label: 'Endre passord …', icon: 'key', hidden: many || !e.locked, onClick: () => setDialog({ kind: 'laas-passord', mappe: e }) },
      { label: 'Fjern lås …', icon: 'unlock', hidden: many || !e.locked, onClick: () => setDialog({ kind: 'laas-fjern', mappe: e }) },
      { label: 'Gi nytt navn', icon: 'edit', onClick: () => setDialog({ kind: 'navn', e }), hidden: many || !editor },
      { label: 'Endre farge', icon: 'palette', onClick: () => setDialog({ kind: 'farge', items }), hidden: !folders || !editor },
      { label: 'Etiketter', icon: 'tag', onClick: () => setDialog({ kind: 'etiketter', items }), hidden: !editor },
      { label: starred ? 'Fjern stjerne' : 'Stjernemerk', icon: 'star', onClick: () => setStar(items, !starred), hidden: !own },
      { label: pins.has(e.id) ? 'Løsne fra Hjem' : 'Fest på Hjem', icon: 'pin', onClick: () => setPin(e, !pins.has(e.id)), hidden: many },
      { label: 'Legg i prosjekt …', icon: 'project', onClick: () => setDialog({ kind: 'prosjekt', items }) },
      ...(opts.project ? [{ label: 'Fjern fra prosjektet', icon: 'close', onClick: () => void api.removeFromProject(opts.project!.id, items.map((x) => x.id)).then(() => { done(); refresh(); }).catch(fail) }] : []),
      'skille',
      { label: 'Flytt til …', icon: 'move', onClick: () => setMoving({ items, copy: false }), hidden: !editor },
      { label: 'Lag en kopi i …', icon: 'copy', onClick: () => setMoving({ items, copy: true }), hidden: items.some((x) => x.locked) },
      { label: 'Versjoner', icon: 'history', onClick: () => setVersions(e), hidden: many || e.type === 'folder' },
      { label: 'Detaljer', icon: 'info', onClick: () => { setFocus(e); setDetails(true); }, hidden: many },
      'skille',
      { label: 'Legg i papirkurven', icon: 'trash', danger: true, onClick: () => void trash(items).then(done), hidden: !editor },
    ];
  };

  // ---------- opplasting ----------
  const startUploads = async (files: { file: File; rel: string }[], target: string) => {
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
    void startUploads(files, uploadTarget.current);
  };
  const pickFiles = (target: string) => {
    uploadTarget.current = target;
    fileInput.current?.click();
  };
  const pickFolder = (target: string) => {
    uploadTarget.current = target;
    dirInput.current?.click();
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

  const drop = async (e: DragEvent, target: string | null) => {
    e.preventDefault();
    e.stopPropagation();
    const dt = e.dataTransfer;
    if (!dt || !target) return;
    const ids = dt.getData('application/x-skjold-drive');
    if (ids) {
      let n = 0;
      for (const id of ids.split(',')) if (id !== target) await api.move(id, target).then(() => n++).catch((err) => fail(err));
      if (n) toast(n === 1 ? 'Flyttet' : `${n} elementer er flyttet`);
      refresh();
      return;
    }
    const out: { file: File; rel: string }[] = [];
    const items = Array.from(dt.items ?? []);
    const fsEntries = items.map((i) => i.webkitGetAsEntry?.()).filter((x): x is FileSystemEntry => Boolean(x));
    if (fsEntries.length) for (const en of fsEntries) await readEntry(en, '', out);
    else for (const f of Array.from(dt.files)) out.push({ file: f, rel: f.name });
    void startUploads(out, target);
  };

  const currentTarget = route.view === 'mappe' && (route.id === 'root' || (folder && folder.role !== 'viewer')) ? route.id : 'root';
  /** Mappa brukeren står i (forslag til mål for importen). */
  const importerSmb = (deling?: SmbDeling, mål?: string) => {
    const id = mål ?? currentTarget;
    const mappe = id === 'root' ? { id: 'root', name: 'Min Drive' } : folder && folder.id === id ? { id, name: folder.name } : null;
    setDialog({ kind: 'smb', deling, mappe });
  };
  const newMenu = (target: string | null): Menu => {
    const t = target ?? currentTarget;
    // Snarveien legges i mappa du står i. Fra Hjem og andre sider: i «Skjold Skriv»/«Skjold Notat».
    const mappe = target ?? (route.view === 'mappe' ? currentTarget : undefined);
    const skriv = apps.apps.find((a) => a.id === 'skriv' && a.url && a.snarvei?.ny);
    const notat = apps.apps.find((a) => a.id === 'notat' && a.url && a.snarvei?.ny);
    return [
      { label: 'Ny mappe', icon: 'folderPlus', onClick: () => setDialog({ kind: 'mappe', target: t }) },
      { label: 'Ny låst mappe', icon: 'lock', hidden: Boolean(folder && (folder.locked || folder.encrypted || folder.owner || folder.shared) && folder.id === t),
        onClick: () => setDialog({ kind: 'laas-mappe', target: t }) },
      'skille',
      { label: 'Last opp filer', icon: 'upload', onClick: () => pickFiles(t) },
      { label: 'Last opp mappe', icon: 'upload', onClick: () => pickFolder(t) },
      'skille',
      // Skjold Kontor: bare når Kontor er satt opp.
      ...kontor.ny.map((slag) => ({
        label: SLAG[slag].navn, icon: SLAG[slag].ikon,
        // Startvinduet: velg en mal (eller tom), så lages filen i mappa du står i.
        onClick: () => navigate(`/kontor/ny?slag=${slag}&mappe=${encodeURIComponent(t)}`),
      })),
      ...(kontor.ny.length ? ['skille' as const] : []),
      { label: 'Nytt prosjekt', icon: 'project', onClick: () => setDialog({ kind: 'nytt-prosjekt' }) },
      { label: 'Importer fra nettverksdeling (SMB)', icon: 'nettverk', hidden: !smb?.tilgjengelig || !smb.tillatt, onClick: () => importerSmb(undefined, t) },
      ...(skriv || notat ? ['skille' as const] : []),
      { label: 'Skriv-dokument', icon: 'text', hidden: !skriv, onClick: () => setDialog({ kind: 'nytt-dokument', app: 'skriv', url: skriv!.url!, target: mappe }) },
      { label: 'Notat-side', icon: 'edit', hidden: !notat, onClick: () => setDialog({ kind: 'nytt-dokument', app: 'notat', url: notat!.url!, target: mappe }) },
    ];
  };

  const ctx: DriveCtx = {
    me, reloadMe, tick, refresh, pins, labels, apps: apps.apps, cloudUrl: apps.cloud_url,
    open, showMenu: (x, y, items) => setMenu({ x, y, items }), entryMenu, newMenu,
    download, trash, restore, purge, share: setSharing, copyLink, move: (items, copy) => setMoving({ items, copy }),
    drop: (ev, t) => void drop(ev, t), pickFiles, newProject: (ids) => setDialog({ kind: 'nytt-prosjekt', ids }),
    details, toggleDetails: (on) => setDetails((d) => {
      const v = on ?? !d;
      try {
        localStorage.setItem('drive-detaljer', v ? '1' : '0');
      } catch {
        /* ingen lagring */
      }
      return v;
    }),
    focus, setFocus, godkjenn, oppdaterGodkjenn, importerSmb: (d) => importerSmb(d),
    laasOpp: (mappe, etter) => setDialog({ kind: 'laas-opp', mappe, etter }),
  };

  return (
    <Ctx.Provider value={ctx}>
      <GodkjennVarsel data={godkjenn} oppdater={oppdaterGodkjenn} />
      <div class={`skall${sideOpen ? ' side-apen' : ''}${details ? ' med-detaljer' : ''}`}>
        <Sidebar route={route} folderOwner={Boolean(route.view === 'mappe' && folder?.owner)} currentFolder={route.view === 'mappe' ? route.id : null}
          onNew={(ev) => {
            const r = (ev.currentTarget as HTMLElement).getBoundingClientRect();
            setMenu({ x: r.left, y: r.bottom + 6, items: newMenu(null) });
          }} />
        <div class="side-slor" onClick={() => setSideOpen(false)} />
        <div class="hovedfelt">
          <Topbar q={q} setQ={setQ} onMenu={() => setSideOpen(true)} onFilters={() => setDialog({ kind: 'filtre' })} onHelp={() => setDialog({ kind: 'hjelp' })} />
          <div class="arbeidsflate">
            <View route={route} folder={folder} setDialog={setDialog} />
            {details && (
              <Details entry={focus} onClose={() => ctx.toggleDetails(false)} onVersions={setVersions} onLabels={(e) => setDialog({ kind: 'etiketter', items: [e] })} />
            )}
          </div>
        </div>

        <input ref={fileInput} type="file" multiple hidden onChange={onPick} />
        <input ref={dirInput} type="file" hidden onChange={onPick} {...{ webkitdirectory: true }} />

        {smbJobb && <SmbJobbPanel jobb={smbJobb} onClose={() => setSmbJobb(null)} onFerdig={refresh} />}
        {dialog?.kind === 'smb' && <SmbImportDialog deling={dialog.deling} mappe={dialog.mappe} onClose={() => setDialog(null)} onStartet={setSmbJobb} />}
        {uploads.length > 0 && <UploadPanel jobs={uploads} onClose={() => setUploads([])} />}
        {menu && <ContextMenu {...menu} onClose={() => setMenu(null)} />}
        {preview && <Preview entry={preview.e} list={preview.list} onClose={() => { setPreview(null); refresh(); }} onShare={(e) => { setPreview(null); setSharing(e); }} />}
        {sharing && <ShareDialog entry={sharing} onClose={() => { setSharing(null); refresh(); }} />}
        {versions && <VersionsDialog entry={versions} onClose={() => { setVersions(null); refresh(); }} />}
        {moving && <MoveDialog items={moving.items} copy={moving.copy} onClose={() => setMoving(null)} onDone={() => { setMoving(null); refresh(); }} />}
        {dialog?.kind === 'mappe' && (
          <Prompt title="Ny mappe" label="Navn" initial="Ny mappe" okLabel="Lag mappe" onClose={() => setDialog(null)}
            onOk={(name) => void api.newFolder(dialog.target, name).then((folder) => {
              setDialog(null);
              refresh();
              if (folder.name !== name) toast(`Mappen «${folder.name}» er laget`);
            }).catch(fail)} />
        )}
        {dialog?.kind === 'nytt-dokument' && (
          <Prompt title={dialog.app === 'skriv' ? 'Nytt Skriv-dokument' : 'Ny Notat-side'} label="Tittel" initial="Uten tittel"
            okLabel={`Lag i ${SNARVEI[dialog.app].produkt}`} onClose={() => setDialog(null)}
            onOk={(name) => { newDocument(dialog.app, dialog.url, name.trim(), dialog.target); setDialog(null); }} />
        )}
        {dialog?.kind === 'navn' && (
          <Prompt title="Gi nytt navn" label="Navn" initial={dialog.e.name} okLabel="Lagre" onClose={() => setDialog(null)}
            select={[0, dialog.e.type === 'file' && dialog.e.name.lastIndexOf('.') > 0 ? dialog.e.name.lastIndexOf('.') : dialog.e.name.length]}
            onOk={(name) => void api.rename(dialog.e.id, name).then(() => { setDialog(null); refresh(); }).catch(fail)} />
        )}
        {dialog?.kind === 'farge' && (
          <ColorDialog title={dialog.items.length === 1 ? `Farge på «${dialog.items[0]!.name}»` : `Farge på ${dialog.items.length} mapper`}
            current={dialog.items.length === 1 ? dialog.items[0]!.color : null} onClose={() => setDialog(null)}
            onPick={(c) => void Promise.all(dialog.items.map((e) => api.patch(e.id, { color: c }))).then(() => { setDialog(null); refresh(); }).catch(fail)} />
        )}
        {dialog?.kind === 'etiketter' && <LabelsDialog items={dialog.items} onClose={() => { setDialog(null); refresh(); }} onDone={() => undefined} />}
        {dialog?.kind === 'prosjekt' && <ProjectPicker items={dialog.items} onClose={() => { setDialog(null); refresh(); }} onNew={() => setDialog({ kind: 'nytt-prosjekt', ids: dialog.items.map((e) => e.id) })} />}
        {dialog?.kind === 'nytt-prosjekt' && (
          <ProjectForm ids={dialog.ids} onClose={() => setDialog(null)} onDone={(p) => { setDialog(null); refresh(); navigate(`/prosjekt/${p.id}`); }} />
        )}
        {dialog?.kind === 'hjelp' && <HelpDialog onClose={() => setDialog(null)} />}
        {dialog?.kind === 'laas-opp' && (
          <LaasOppArk mappe={dialog.mappe} onClose={() => setDialog(null)} onApen={() => { const etter = dialog.etter; setDialog(null); etter?.(); refresh(); }} />
        )}
        {dialog?.kind === 'laas-mappe' && (
          <LaasMappeArk e={dialog.e} target={dialog.target} onClose={() => setDialog(null)} onFerdig={(m) => { setDialog(null); refresh(); toast(`«${m.name}» er låst`); }} />
        )}
        {dialog?.kind === 'laas-passord' && <EndrePassordArk mappe={dialog.mappe} onClose={() => setDialog(null)} />}
        {dialog?.kind === 'laas-fjern' && <FjernLaasArk mappe={dialog.mappe} onClose={() => setDialog(null)} onFerdig={() => { setDialog(null); refresh(); }} />}
        {dialog?.kind === 'filtre' && (
          <SearchFilters initial={route.view === 'sok' ? route : { q, type: '', source: '', after: 0, label: '' }} onClose={() => setDialog(null)} />
        )}
      </div>
    </Ctx.Provider>
  );
}

const go = (to: string) => (e: Event) => {
  e.preventDefault();
  navigate(to);
};

/** Innholdet for ruten. */
function View({ route, folder, setDialog }: { route: Route; folder: Info | null; setDialog: (d: Dialog) => void }) {
  const ctx = useContextDrive();
  const { me, newMenu, showMenu, entryMenu, pickFiles, drop } = ctx;
  switch (route.view) {
    case 'hjem': return <Home />;
    case 'aktivitet': return <Activity />;
    case 'prosjekter': return <Projects />;
    case 'prosjekt': return <ProjectView id={route.id} />;
    case 'lagring': return <Storage />;
    case 'disk': return <DiskView key={route.id} id={route.id} path={route.path} />;
    case 'innstillinger': return <Settings me={me} onChange={ctx.reloadMe} />;
    case 'admin': return me.role === 'admin' ? <Admin me={me} /> : <Settings me={me} onChange={ctx.reloadMe} />;
    case 'mappe': {
      const root = route.id === 'root';
      const canWrite = root || (folder != null && folder.role !== 'viewer');
      const shared = Boolean(folder?.owner);
      const titleMenu = (ev: MouseEvent) => {
        const r = (ev.currentTarget as HTMLElement).getBoundingClientRect();
        const items: Menu = root || !folder ? newMenu('root') : [
          ...(canWrite ? newMenu(folder.id).filter((i) => i === 'skille' || ['Ny mappe', 'Last opp filer', 'Last opp mappe', 'Dokument', 'Regneark', 'Presentasjon', 'Skriv-dokument', 'Notat-side'].includes(i.label)) : []),
          'skille',
          ...entryMenu(folder, [folder]).filter((i) => i === 'skille' || !['Åpne', 'Detaljer'].includes(i.label)),
        ];
        showMenu(r.left, r.bottom + 6, items);
      };
      const title = (
        <nav class="smuler" aria-label="Plassering">
          {!root && (
            <>
              <a href={shared ? '/delt-med-meg' : '/min-drive'} onClick={go(shared ? '/delt-med-meg' : '/min-drive')}
                onDragOver={(e) => !shared && e.preventDefault()} onDrop={(e) => !shared && drop(e, 'root')}>{shared ? 'Delt med meg' : 'Min Drive'}</a>
              {folder?.ancestors.map((a) => (
                <span key={a.id} class="smule">
                  <Icon name="chevron" size={16} />
                  <a href={folderUrl(a.id)} onClick={go(folderUrl(a.id))} onDragOver={(e) => e.preventDefault()} onDrop={(e) => drop(e, a.id)}>{a.name}</a>
                </span>
              ))}
              <Icon name="chevron" size={16} />
            </>
          )}
          <button class="smule-meny" onClick={titleMenu} aria-haspopup="menu">
            <h1 class="sidetittel">{root ? 'Min Drive' : folder?.name ?? ''}</h1>
            <Icon name="caret" size={20} />
          </button>
        </nav>
      );
      return (
        <Browser
          id={`mappe:${route.id}`}
          title={title}
          load={() => api.list(route.id).then((r) => r.entries)}
          target={canWrite ? route.id : null}
          folder={folder}
          filters={['type', 'people', 'modified']}
          info={folder && (folder.locked || folder.encrypted) ? (
            <LaastLinje path={folder.path} tick={ctx.tick} onLast={ctx.refresh}
              onEndre={(m) => setDialog({ kind: 'laas-passord', mappe: m })} onFjern={(m) => setDialog({ kind: 'laas-fjern', mappe: m })} />
          ) : undefined}
          empty={{
            title: 'Mappa er tom',
            text: canWrite ? 'Dra filer hit, eller last opp med «Ny».' : 'Det er ingenting her ennå.',
            action: canWrite ? <button class="knapp hoved" onClick={() => pickFiles(route.id)}><Icon name="upload" size={18} /> Last opp</button> : undefined,
          }}
        />
      );
    }
    case 'delt':
      return (
        <Browser id="delt" title={<h1 class="sidetittel">Delt med meg</h1>} load={() => api.get<{ entries: Entry[] }>('/api/shared-with-me').then((r) => r.entries)}
          filters={['type', 'people', 'modified']} groupTime={(e) => e.shared_at ?? e.mtime} foldersFirst={false}
          empty={{ title: 'Ingenting er delt med deg', text: 'Når noen deler en fil eller mappe med deg, kommer den her.' }} />
      );
    case 'delt-av-meg':
      return (
        <Browser id="delt-av-meg" title={<h1 class="sidetittel">Delte mapper</h1>}
          load={async (signal, previous) => {
            const r = await api.get<{ shares: { file_id: string }[] }>('/api/shares');
            const ids = [...new Set(r.shares.map((s) => s.file_id))];
            // Behold rekkefølgen og stopp køen når brukeren forlater siden.
            // Ved «Prøv igjen» beholdes vellykkede oppslag som fortsatt er delt.
            const known = new Map(previous.map(e => [e.id, e]));
            const infos: Entry[] = [];
            let next = 0;
            async function worker() {
              while (!signal.aborted && next < ids.length) {
                const i = next++;
                try { infos[i] = known.get(ids[i]!) ?? await api.fileInfo(ids[i]!, signal); }
                catch { /* Manglende filer telles under. */ }
              }
            }
            await Promise.all(Array.from({ length: Math.min(6, ids.length) }, worker));
            const entries = infos.filter(Boolean);
            return { entries, missing: ids.length - entries.length };
          }}
          filters={['type', 'modified']}
          info={<p class="dempet info-linje">Alt du har delt med andre, med lenke eller med utvalgte personer.</p>}
          empty={{ title: 'Du har ikke delt noe ennå', text: 'Del en mappe med familien, eller lag en lenke. Det du deler, samles her.' }} />
      );
    case 'nylige':
      return (
        <Browser id="nylige" title={<h1 class="sidetittel">Nylige</h1>} load={() => api.get<{ entries: Entry[] }>('/api/recent').then((r) => r.entries)}
          filters={['type', 'modified']} groupTime={(e) => e.mtime} foldersFirst={false}
          empty={{ title: 'Ingen nylige filer', text: 'Filer du laster opp eller endrer, kommer her.' }} />
      );
    case 'stjerne':
      return (
        <Browser id="stjerne" title={<h1 class="sidetittel">Stjernemerket</h1>} load={() => api.get<{ entries: Entry[] }>('/api/starred').then((r) => r.entries)}
          filters={['type', 'modified']}
          empty={{ title: 'Ingen stjernemerkede', text: 'Stjernemerk det du bruker ofte, så finner du det her.' }} />
      );
    case 'etikett': {
      const l = LABEL_COLORS[route.key];
      return (
        <Browser id={`etikett:${route.key}`}
          title={<h1 class="sidetittel med-prikk"><i class="etikett-prikk stor" style={{ background: l?.color }} /> {l?.name ?? route.key}</h1>}
          load={() => api.search({ label: route.key, source: 'all' }).then((r) => r.entries)}
          filters={['type', 'people', 'modified']}
          empty={{ title: 'Ingenting har denne etiketten', text: 'Høyreklikk en fil eller mappe og velg «Etiketter».' }} />
      );
    }
    case 'papirkurv':
      return (
        <Browser id="papirkurv" title={<h1 class="sidetittel">Papirkurv</h1>} load={() => api.get<{ entries: Entry[] }>('/api/trash').then((r) => r.entries)} trash
          filters={['type']}
          info={<p class="dempet info-linje">Det som ligger i papirkurven, slettes for godt etter 30 dager.</p>}
          actions={<button class="knapp kontur liten" onClick={() => void ctx.purge()}><Icon name="trash" size={16} /> Tøm papirkurven</button>}
          empty={{ title: 'Papirkurven er tom', text: 'Det du sletter, ligger her i 30 dager.', art: <EmptyArt icon="trash" /> }} />
      );
    case 'sok': {
      const r = route;
      const label = [r.q && `«${r.q}»`, r.type && KIND_NAME[r.type as keyof typeof KIND_NAME], r.label && LABEL_COLORS[r.label]?.name].filter(Boolean).join(' · ');
      return (
        <Browser id={`sok:${JSON.stringify(r)}`} title={<h1 class="sidetittel">Søk{label ? `: ${label}` : ''}</h1>}
          load={() => api.search({ q: r.q, type: r.type, source: r.source || undefined, modified_after: r.after || undefined, label: r.label || undefined }).then((x) => x.entries)}
          filters={['type', 'people', 'modified', 'source']}
          source={{ value: r.source, onPick: (v) => navigate(searchUrl({ ...r, source: v })) }}
          actions={<button class="knapp kontur liten" onClick={() => setDialog({ kind: 'filtre' })}><Icon name="filter" size={16} /> Flere filtre</button>}
          empty={{ title: 'Ingen treff', text: 'Prøv et annet ord, en del av filnavnet, eller søk i Delt med meg med «Kilde».' }} />
      );
    }
  }
}


function UploadPanel({ jobs, onClose }: { jobs: UploadJob[]; onClose: () => void }) {
  const [small, setSmall] = useState(false);
  const active = jobs.filter((j) => j.state === 'laster' || j.state === 'venter');
  const failed = jobs.filter((j) => j.state === 'feil');
  const total = jobs.reduce((n, j) => n + j.size, 0) || 1;
  const done = jobs.reduce((n, j) => n + Math.min(j.done, j.size), 0);
  const head = active.length ? `Laster opp ${active.length} ${active.length === 1 ? 'fil' : 'filer'} · ${Math.round((done / total) * 100)} %` : failed.length ? `${failed.length} feilet` : 'Opplastingen er ferdig';
  return (
    <div class="opplasting" role="status">
      <header>
        <strong>{head}</strong>
        <button class="ikonknapp" onClick={() => setSmall(!small)} aria-label="Vis/skjul"><Icon name="caret" size={18} /></button>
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

export { KIND_NAME };
