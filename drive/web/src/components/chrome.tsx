import { useEffect, useRef, useState } from 'preact/hooks';
import { api, type AppTile, type Entry } from '../api';
import { bytes, collator, folderColor } from '../format';
import { useDrive } from '../ctx';
import { folderUrl, navigate, type Route } from '../router';
import { Icon } from './icons';
import { DriveSearch } from './DriveSearch';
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
        <span class="merke-tekst">Skjold <b>Drive</b></span>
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
  const { me, reloadMe, newMenu, showMenu } = useDrive();
  const [apps, setApps] = useState(false);
  return (
    <header class="toppfelt">
      <button class="ikonknapp meny-knapp" onClick={onMenu} aria-label="Meny"><Icon name="menu" /></button>
      <DriveSearch q={q} setQ={setQ} onFilters={onFilters} />
      <div class="topp-ikoner">
        <button class="drive-lastopp" aria-label="Last opp" aria-haspopup="menu" onClick={e => {
          const r = e.currentTarget.getBoundingClientRect();
          showMenu(r.left, r.bottom + 6, newMenu(null).filter(item => item !== 'skille' && item.icon === 'upload'));
        }}><Icon name="upload" size={21}/><span>Last opp</span></button>
        <button class="ikonknapp" onClick={() => navigate('/aktivitet')} title="Varsler og aktivitet" aria-label="Varsler og aktivitet"><Icon name="bell"/></button>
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

// Favorittene i appvelgeren: samme nøkkel og regler som den felles web-velgeren (scripts/appvelger/skjold-appvelger.mal.js).
const FAVORITT_NØKKEL = 'skjold-appvelger-favoritter';
const ANTALL_STANDARD = 6;
type AppFlis = AppTile;

function lesFavoritter(): string[] | null {
  try {
    const v = JSON.parse(localStorage.getItem(FAVORITT_NØKKEL) || 'null');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : null;
  } catch {
    return null;
  }
}

function lagreFavoritter(liste: string[] | null) {
  try {
    if (liste) localStorage.setItem(FAVORITT_NØKKEL, JSON.stringify(liste));
    else localStorage.removeItem(FAVORITT_NØKKEL);
  } catch {
    /* privat modus: valget gjelder til panelet lukkes */
  }
}

/** Favorittene i valgt rekkefølge (standard: de seks første som kan åpnes), og resten i vanlig rekkefølge. */
export function delFavoritter(apps: AppFlis[], valgte: string[] | null) {
  const kan = apps.filter((a) => a.url || a.her);
  const ider = valgte ?? [...kan, ...apps.filter((a) => !kan.includes(a))].slice(0, ANTALL_STANDARD).map((a) => a.id);
  const favoritter = ider.map((id) => apps.find((a) => a.id === id)).filter((a): a is AppFlis => Boolean(a));
  return { favoritter, resten: apps.filter((a) => !favoritter.includes(a)) };
}

const Blyant = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4z" /><path d="M13.5 6.5l4 4" />
  </svg>
);
const Hake = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
);
const Pil = ({ v }: { v: boolean }) => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={v ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'} /></svg>
);

function AppPicker({ onClose }: { onClose: () => void }) {
  const { apps, cloudUrl, me } = useDrive();
  const [valgte, setValgte] = useState<string[] | null>(lesFavoritter);
  const [redigerer, setRedigerer] = useState(false);
  const [melding, setMelding] = useState('');
  const [fokus, setFokus] = useState<string | null>(null);
  const [dra, setDra] = useState<string | null>(null);
  const rot = useRef<HTMLDivElement>(null);
  const redigererRef = useRef(false);
  redigererRef.current = redigerer;
  useEffect(() => {
    // Første Esc avslutter redigeringen, neste lukker panelet.
    const k = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (redigererRef.current) { setRedigerer(false); setMelding('Favorittene er lagret.'); setFokus('blyant'); } else onClose();
    };
    const c = (e: MouseEvent) => !(e.target as HTMLElement).closest('.appvelger, [aria-label="Skjold-tjenestene"]') && onClose();
    window.addEventListener('keydown', k);
    window.addEventListener('mousedown', c);
    return () => {
      window.removeEventListener('keydown', k);
      window.removeEventListener('mousedown', c);
    };
  }, []);
  useEffect(() => {
    if (!fokus) return;
    const mål = rot.current?.querySelector<HTMLButtonElement>(`[data-fokus="${fokus}"]`);
    (mål && !mål.disabled ? mål : rot.current?.querySelector<HTMLButtonElement>('[data-fokus="blyant"]'))?.focus();
    setFokus(null);
  }, [fokus, valgte, redigerer]);
  const lab = apps.find(a => a.id === 'lab')?.url;
  const { favoritter, resten } = delFavoritter(apps, valgte);
  const ider = favoritter.map((a) => a.id);
  const endre = (liste: string[] | null, tekst: string, f: string | null) => {
    setValgte(liste);
    lagreFavoritter(liste);
    setMelding(tekst);
    setFokus(f);
  };
  const flytt = (a: AppFlis, fra: number, til: number) => {
    const ny = ider.filter((x) => x !== a.id);
    ny.splice(til, 0, a.id);
    const side = til < fra ? (til === 0 ? 'hoyre' : 'venstre') : til === ider.length - 1 ? 'venstre' : 'hoyre';
    endre(ny, `${a.name} er flyttet ${til < fra ? 'fram' : 'bak'}, plass ${til + 1} av ${ider.length}.`, `${side}:${a.id}`);
  };
  const lenke = (a: AppFlis) => {
    const inner = (<><AppTileArt id={a.id} color={a.color} /><span>{a.name}</span></>);
    if (!a.url) return <span class="app-flis av" title={`${a.description} – koble Drive til Skjold Cloud for å åpne`}>{inner}</span>;
    // Lenkene åpnes i samme fane. Adresser i Drive selv («/», «/kontor/ny») går gjennom ruteren.
    const intern = a.url.startsWith('/');
    return (
      <a class={`app-flis${a.her ? ' her' : ''}`} href={a.url} title={a.description} aria-current={a.her ? 'page' : undefined}
        onClick={intern ? (e) => { e.preventDefault(); onClose(); navigate(a.url!); } : undefined}>{inner}</a>
    );
  };
  return (
    <div ref={rot} class={`appvelger${redigerer ? ' rediger' : ''}`} role="dialog" aria-label="Skjold-tjenestene">
      <div class="appvelger-topp">
        <span class="skjold-prikk" />
        <div><b>Skjold-tjenestene</b><small class="dempet">{cloudUrl ? 'Åpnes gjennom Skjold Cloud' : 'Standardlisten'}</small></div>
      </div>
      <section class="app-fav" aria-labelledby="app-fav-tittel">
        <div class="app-fav-topp">
          <h2 id="app-fav-tittel">Favoritter{redigerer && <small>Trykk for å fjerne eller legge til. Flytt med pilene eller dra.</small>}</h2>
          {redigerer && valgte && (
            <button type="button" class="app-fav-lite" data-fokus="standard" title="Tilbake til standardfavorittene"
              onClick={() => endre(null, 'Standardfavorittene er tilbake.', 'blyant')}>Standard</button>
          )}
          <button type="button" class="app-fav-rund" data-fokus="blyant" aria-pressed={redigerer}
            aria-label={redigerer ? 'Ferdig med å redigere favorittene' : 'Rediger favorittene'} title={redigerer ? 'Ferdig' : 'Rediger'}
            onClick={() => { setRedigerer(!redigerer); setMelding(redigerer ? 'Favorittene er lagret.' : 'Redigerer favorittene.'); setFokus('blyant'); }}>
            {redigerer ? <Hake /> : <Blyant />}
          </button>
        </div>
        {favoritter.length ? (
          <div class="app-rutenett" role="list">
            {favoritter.map((a, i) => (
              <div key={a.id} role="listitem" class={`app-celle${dra === a.id ? ' dra' : ''}`} draggable={redigerer}
                onDragStart={(e) => { e.dataTransfer?.setData('text/plain', a.id); setDra(a.id); }}
                onDragEnd={() => setDra(null)}
                onDragOver={(e) => redigerer && e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const id = e.dataTransfer?.getData('text/plain');
                  setDra(null);
                  if (!id || id === a.id || !ider.includes(id)) return;
                  const ny = ider.filter((x) => x !== id);
                  ny.splice(ny.indexOf(a.id) + (ider.indexOf(id) < i ? 1 : 0), 0, id);
                  endre(ny, `${apps.find((x) => x.id === id)?.name ?? id} er flyttet.`, `fjern:${id}`);
                }}>
                {redigerer ? (
                  <>
                    <button type="button" class={`app-flis${a.url ? '' : ' av'}`} data-fokus={`fjern:${a.id}`} aria-label={`Fjern ${a.name} fra favorittene`}
                      onClick={() => endre(ider.filter((x) => x !== a.id), `${a.name} er fjernet fra favorittene.`, `legg:${a.id}`)}>
                      <AppTileArt id={a.id} color={a.color} /><span>{a.name}</span><b class="app-merke fjern" aria-hidden="true">−</b>
                    </button>
                    <div class="app-flytt">
                      <button type="button" class="app-pil" data-fokus={`venstre:${a.id}`} aria-label={`Flytt ${a.name} fram`} disabled={i === 0} onClick={() => flytt(a, i, i - 1)}><Pil v /></button>
                      <button type="button" class="app-pil" data-fokus={`hoyre:${a.id}`} aria-label={`Flytt ${a.name} bak`} disabled={i === ider.length - 1} onClick={() => flytt(a, i, i + 1)}><Pil v={false} /></button>
                    </div>
                  </>
                ) : lenke(a)}
              </div>
            ))}
          </div>
        ) : (
          <p class="app-fav-tom dempet">{redigerer ? 'Trykk på en tjeneste under for å legge den til.' : 'Ingen favoritter ennå. Trykk på blyanten for å velge.'}</p>
        )}
      </section>
      {resten.length > 0 && (
        <section class="app-resten" aria-labelledby="app-resten-tittel">
          <h2 id="app-resten-tittel" class="app-del">{redigerer ? 'Legg til' : 'Flere tjenester'}</h2>
          <div class="app-rutenett" role="list">
            {resten.map((a) => (
              <div key={a.id} role="listitem" class="app-celle">
                {redigerer ? (
                  <button type="button" class={`app-flis${a.url ? '' : ' av'}`} data-fokus={`legg:${a.id}`} aria-label={`Legg ${a.name} til i favorittene`}
                    onClick={() => endre([...ider, a.id], `${a.name} er lagt til i favorittene.`, `fjern:${a.id}`)}>
                    <AppTileArt id={a.id} color={a.color} /><span>{a.name}</span><b class="app-merke legg" aria-hidden="true">+</b>
                  </button>
                ) : lenke(a)}
              </div>
            ))}
          </div>
        </section>
      )}
      {lab?.startsWith('https://') && <p class="appvelger-fot"><a href={new URL('/oppdater/drive', lab).href} target="_blank" rel="noopener noreferrer">Oppdater Drive-serveren i Skjoldlab</a></p>}
      {!cloudUrl && (
        <p class="appvelger-fot dempet">
          Koble Drive til Skjold Cloud for å åpne de andre tjenestene herfra.
          {me.role === 'admin' && <> <a href="/admin" onClick={(e) => { e.preventDefault(); onClose(); navigate('/admin'); }}>Koble til</a></>}
        </p>
      )}
      <p class="app-skjermleser" role="status" aria-live="polite">{melding}</p>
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
