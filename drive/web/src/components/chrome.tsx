import { useEffect, useState } from 'preact/hooks';
import { api, type Entry } from '../api';
import { bytes, collator, folderColor } from '../format';
import { useDrive } from '../ctx';
import { folderUrl, navigate, searchUrl, type Route } from '../router';
import { Icon } from './icons';
import { Avatar } from './ui';
import { AppTileArt } from './art';
import { DiskNav, useDisks } from '../views/Disk';

const go = (to: string) => (e: Event) => {
  e.preventDefault();
  navigate(to);
};

function NavLink({ to, icon, label, active, onDrop, fill, children, badge }: {
  to: string; icon: string; label: string; active: boolean; onDrop?: (e: DragEvent) => void; fill?: string; children?: preact.ComponentChildren; badge?: string;
}) {
  const [over, setOver] = useState(false);
  return (
    <a href={to} class={`nav${active ? ' aktiv' : ''}${over ? ' over' : ''}`} onClick={go(to)} aria-current={active ? 'page' : undefined}
      onDragOver={onDrop ? (e) => { e.preventDefault(); setOver(true); } : undefined} onDragLeave={() => setOver(false)}
      onDrop={onDrop ? (e) => { setOver(false); onDrop(e); } : undefined}>
      {children}
      <Icon name={icon} fill={Boolean(fill)} color={fill} /> <span>{label}</span>
      {badge && <small class="nav-merke mono">{badge}</small>}
    </a>
  );
}

/** Mappetreet under Min Drive. Barna hentes når man folder ut. */
function Tree({ parent, depth, current }: { parent: string; depth: number; current: string | null }) {
  const { tick, drop } = useDrive();
  const [folders, setFolders] = useState<Entry[] | null>(null);
  useEffect(() => {
    api.list(parent).then((r) => setFolders(r.entries.filter((e) => e.type === 'folder').sort((a, b) => collator.compare(a.name, b.name)))).catch(() => setFolders([]));
  }, [parent, tick]);
  if (!folders) return null;
  if (!folders.length) return depth > 0 ? null : <div class="tre-tom dempet">Ingen mapper</div>;
  return (
    <ul class="tre" role="group">
      {folders.map((f) => <TreeNode key={f.id} f={f} depth={depth} current={current} drop={drop} />)}
    </ul>
  );
}

function TreeNode({ f, depth, current, drop }: { f: Entry; depth: number; current: string | null; drop: (e: DragEvent, id: string) => void }) {
  const [open, setOpen] = useState(false);
  const [over, setOver] = useState(false);
  return (
    <li role="treeitem" aria-expanded={open}>
      <a href={folderUrl(f.id)} class={`tre-rad${current === f.id ? ' aktiv' : ''}${over ? ' over' : ''}`} style={{ paddingLeft: 10 + depth * 14 }} onClick={go(folderUrl(f.id))}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { setOver(false); drop(e, f.id); }}>
        <button class={`pil${open ? ' apen' : ''}`} aria-label={open ? 'Fold sammen' : 'Fold ut'} onClick={(e) => { e.preventDefault(); e.stopPropagation(); setOpen(!open); }}>
          <Icon name="chevron" size={14} />
        </button>
        <Icon name="drive" size={17} fill color={folderColor(f)} />
        <span class="navn">{f.name}</span>
      </a>
      {open && <Tree parent={f.id} depth={depth + 1} current={current} />}
    </li>
  );
}

export function Sidebar({ route, folderOwner, currentFolder, onNew }: { route: Route; folderOwner: boolean; currentFolder: string | null; onNew: (ev: MouseEvent) => void }) {
  const { me, labels, drop, tick } = useDrive();
  const [treeOpen, setTreeOpen] = useState(false);
  const { disks } = useDisks(tick);
  const usage = me.used_bytes;
  const v = route.view;
  const inMine = v === 'mappe' && !folderOwner;
  return (
    <aside class="sidestolpe" aria-label="Navigasjon">
      <a class="side-topp" href="/" onClick={go('/')}>
        <img src="/favicon.svg" width={34} height={34} alt="" />
        <span class="merke-tekst"><small>SKJOLD</small><b>Drive</b></span>
      </a>
      <button class="ny-knapp" onClick={onNew} aria-haspopup="menu"><Icon name="plus" size={22} /> Ny</button>
      <nav>
        <NavLink to="/" icon="home" label="Hjem" active={v === 'hjem'} />
        <NavLink to="/aktivitet" icon="bell" label="Aktivitet" active={v === 'aktivitet'} />
        <NavLink to="/prosjekter" icon="project" label="Prosjekter" active={v === 'prosjekter' || v === 'prosjekt'} />
        <hr />
        <div class="nav-med-pil">
          <button class={`pil${treeOpen ? ' apen' : ''}`} aria-label={treeOpen ? 'Skjul mappetreet' : 'Vis mappetreet'} aria-expanded={treeOpen} onClick={() => setTreeOpen(!treeOpen)}>
            <Icon name="chevron" size={14} />
          </button>
          <NavLink to="/min-drive" icon="drive" label="Min Drive" active={inMine && (currentFolder === 'root' || !treeOpen)} onDrop={(e) => drop(e, 'root')} />
        </div>
        {treeOpen && <Tree parent="root" depth={1} current={currentFolder} />}
        <NavLink to="/delt-av-meg" icon="sharedDrive" label="Delte mapper" active={v === 'delt-av-meg'} />
        {disks.length > 0 && <hr />}
        <DiskNav disks={disks} current={v === 'disk' ? route.id : null} />
        <hr />
        <NavLink to="/delt-med-meg" icon="people" label="Delt med meg" active={v === 'delt' || (v === 'mappe' && folderOwner)} />
        <NavLink to="/nylige" icon="recent" label="Nylige" active={v === 'nylige'} />
        <NavLink to="/stjernemerket" icon="star" label="Stjernemerket" active={v === 'stjerne'} />
        <hr />
        <div class="nav-overskrift mono">ETIKETTER</div>
        <div class="etikett-liste">
          {labels.map((l) => (
            <a key={l.key} href={`/etikett/${l.key}`} class={`nav liten${v === 'etikett' && route.key === l.key ? ' aktiv' : ''}`} onClick={go(`/etikett/${l.key}`)}>
              <i class="etikett-prikk" style={{ background: l.color }} /> <span>{l.name}</span>
              {l.count > 0 && <small class="nav-merke mono">{l.count}</small>}
            </a>
          ))}
        </div>
        <hr />
        <NavLink to="/papirkurv" icon="trash" label="Papirkurv" active={v === 'papirkurv'} />
        <NavLink to="/lagring" icon="cloud" label="Lagring" active={v === 'lagring'} />
      </nav>
      <a class="lagring" href="/lagring" onClick={go('/lagring')} title="Se hva som tar plass">
        {me.quota_bytes ? (
          <>
            <div class="maaler"><i style={{ width: `${Math.min(100, (usage / me.quota_bytes) * 100)}%` }} /></div>
            <small>{bytes(usage)} av {bytes(me.quota_bytes)} brukt</small>
          </>
        ) : me.disk_total_bytes ? (() => {
          // Uten grense: hele disken, med din del i aksentfarge og resten av det som er brukt (andre, andre tjenester) dempet.
          const total = me.disk_total_bytes, brukt = Math.max(0, total - (me.disk_free_bytes ?? 0));
          const din = Math.min(100, (usage / total) * 100), andre = Math.max(0, Math.min(100, (brukt / total) * 100) - din);
          return (
            <>
              <div class="maaler delt"><i style={{ width: `${Math.max(din, usage ? 1 : 0)}%` }} /><i class="andre" style={{ width: `${andre}%` }} /></div>
              <small>{bytes(brukt)} av {bytes(total)} brukt på disken</small>
              <small class="din">Du bruker {bytes(usage)}</small>
            </>
          );
        })() : (
          <small>{bytes(usage)} brukt</small>
        )}
      </a>
    </aside>
  );
}

export function Topbar({ q, setQ, onMenu, onFilters, onHelp }: { q: string; setQ: (s: string) => void; onMenu: () => void; onFilters: () => void; onHelp: () => void }) {
  const { me, reloadMe } = useDrive();
  const [apps, setApps] = useState(false);
  return (
    <header class="toppfelt">
      <button class="ikonknapp meny-knapp" onClick={onMenu} aria-label="Meny"><Icon name="menu" /></button>
      <form class="sok" role="search" onSubmit={(e) => { e.preventDefault(); if (q.trim()) navigate(searchUrl({ q: q.trim() })); }}>
        <Icon name="search" size={19} />
        <input type="search" placeholder="Søk i Drive" aria-label="Søk i Drive" value={q} onInput={(e) => setQ((e.target as HTMLInputElement).value)} />
        <button type="button" class="ikonknapp" onClick={onFilters} title="Søkefiltre" aria-label="Søkefiltre"><Icon name="filter" size={19} /></button>
      </form>
      <div class="topp-ikoner">
        <button class="ikonknapp skjul-smal" onClick={onHelp} title="Hjelp" aria-label="Hjelp"><Icon name="help" /></button>
        <InnstillingerKnapp />
        <button class={`ikonknapp${apps ? ' pa' : ''}`} onClick={() => setApps(!apps)} title="Skjold-tjenestene" aria-label="Skjold-tjenestene" aria-expanded={apps}><Icon name="apps" size={22} /></button>
        <ProfileButton me={me} onChange={reloadMe} />
      </div>
      {apps && <AppPicker onClose={() => setApps(false)} />}
    </header>
  );
}

/** Tannhjulet: rett til Innstillinger, eller (for admin) en liten meny med Innstillinger og Administrasjon. */
function InnstillingerKnapp() {
  const { me, showMenu } = useDrive();
  return (
    <button class="ikonknapp skjul-smal" title="Innstillinger" aria-label="Innstillinger" aria-haspopup={me.role === 'admin' ? 'menu' : undefined}
      onClick={(e) => {
        if (me.role !== 'admin') return navigate('/innstillinger');
        const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
        showMenu(r.right - 220, r.bottom + 8, [
          { label: 'Innstillinger', icon: 'settings', onClick: () => navigate('/innstillinger') },
          { label: 'Administrasjon', icon: 'admin', onClick: () => navigate('/admin') },
        ]);
      }}><Icon name="settings" /></button>
  );
}

function AppPicker({ onClose }: { onClose: () => void }) {
  const { apps, cloudUrl, me } = useDrive();
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    const c = (e: MouseEvent) => !(e.target as HTMLElement).closest('.appvelger, [aria-label="Skjold-tjenestene"]') && onClose();
    window.addEventListener('keydown', k);
    window.addEventListener('mousedown', c);
    return () => {
      window.removeEventListener('keydown', k);
      window.removeEventListener('mousedown', c);
    };
  }, []);
  return (
    <div class="appvelger" role="dialog" aria-label="Skjold-tjenestene">
      <div class="appvelger-topp">
        <span class="skjold-prikk" />
        <div><b>Skjold-tjenestene</b><small class="dempet">{cloudUrl ? 'Åpnes gjennom Skjold Cloud' : 'Standardlisten'}</small></div>
      </div>
      <div class="app-rutenett">
        {apps.map((a) => {
          const inner = (<><AppTileArt id={a.id} color={a.color} /><span>{a.name}</span></>);
          if (!a.url) return <span key={a.id} class="app-flis av" title={`${a.description} – koble Drive til Skjold Cloud for å åpne`}>{inner}</span>;
          // Lenkene åpnes i samme fane. Adresser i Drive selv («/», «/kontor/ny») går gjennom ruteren.
          const intern = a.url.startsWith('/');
          return (
            <a key={a.id} class={`app-flis${a.her ? ' her' : ''}`} href={a.url} title={a.description} aria-current={a.her ? 'page' : undefined}
              onClick={intern ? (e) => { e.preventDefault(); onClose(); navigate(a.url!); } : undefined}>{inner}</a>
          );
        })}
      </div>
      {!cloudUrl && (
        <p class="appvelger-fot dempet">
          Koble Drive til Skjold Cloud for å åpne de andre tjenestene herfra.
          {me.role === 'admin' && <> <a href="/admin" onClick={(e) => { e.preventDefault(); onClose(); navigate('/admin'); }}>Koble til</a></>}
        </p>
      )}
    </div>
  );
}

function ProfileButton({ me, onChange }: { me: import('../api').Me; onChange: () => void }) {
  const { showMenu } = useDrive();
  const dark = document.documentElement.dataset.theme ? document.documentElement.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  const theme = () => {
    const next = dark ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem('drive-tema', next === 'light' ? 'lys' : 'mork');
    } catch {
      /* ingen lagring */
    }
    onChange();
  };
  return (
    <button class="profil" aria-label="Konto" onClick={(e) => {
      const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
      showMenu(r.right - 240, r.bottom + 8, [
        { label: `${me.name} (${me.username})`, icon: 'users', onClick: () => navigate('/innstillinger') },
        { label: 'Innstillinger', icon: 'settings', onClick: () => navigate('/innstillinger') },
        ...(me.role === 'admin' ? [{ label: 'Administrasjon', icon: 'admin', onClick: () => navigate('/admin') }] : []),
        { label: dark ? 'Lyst tema' : 'Mørkt tema', icon: dark ? 'sun' : 'moon', onClick: theme },
        'skille',
        { label: 'Logg ut', icon: 'logout', onClick: () => void api.post('/api/auth/logout').then(() => location.assign('/')) },
      ]);
    }}>
      <Avatar name={me.name} url={me.avatar_url} ring={me.ring} px={36} />
    </button>
  );
}
