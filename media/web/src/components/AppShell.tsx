// App shell, laid out like Plex Web: full-width top bar (menu, logo, back, wide search capsule, tools, avatar)
// over a near-black canvas, a rounded sidebar panel on the left and the content column on the right.
// ≥1100 px: full sidebar (hamburger → icon rail) · 861–1099: icon rail (hamburger → overlay) · ≤860: drawer.
// The «minimer» button hides the sidebar entirely (compact layout).
import { getToken } from '../api/client';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, Outlet, useLocation, useNavigate, useNavigationType } from 'react-router-dom';
import { api } from '../api/endpoints';
import type { Library, PlaybackSession, Task } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { airplaySupported, chromecastSupported, endCastSession, loadCast, requestCastSession, useCast } from '../player/cast';
import { announceLibraryChanged, onActivityPoke } from '../utils/activity';
import { useInterval, useMediaQuery, usePageVisible } from '../utils/hooks';
import { readLocal, writeLocal } from '../utils/storage';
import { ADMIN_HREF } from './adminLink';
import { SETTINGS_HREF } from '../pages/settings/nav';
import { CollectionPickerHost } from './CollectionPicker';
import { Spinner } from './Feedback';
import { Icon, Wordmark, type IconName } from './Icon';
import { SearchDropdown } from './SearchDropdown';
import { Menu, type MenuEntry } from './Menu';
import { PlayProvider } from './PlayContext';
import { SelectionProvider } from './Selection';
import { libraryHref, ShellDataProvider, useShellData } from './ShellData';
import { UserAvatar } from './UserAvatar';
import { useToast } from './Toast';
import { Appvelger } from './Appvelger';
import { useLibraryMenuEntries } from './LibraryMenu';
import { useSidebarLibraries } from './sidebarPrefs';
import { useProfiles } from './ProfilePicker';
import { freeFilmsVisible } from '../api/free';
import { NyheterVert, visAlleNyheter } from '../nyheter/NyheterVert';
import { arrApi } from '../api/arr';
import { livetvApi } from '../api/livetv';

const IS_MAC = typeof navigator !== 'undefined' && /mac|iphone|ipad/i.test(navigator.platform || navigator.userAgent);
const LAST_SEEN_KEY = 'skjold.newItemsSeenAt';

export function AppShell() {
  return (
    <ShellDataProvider>
      <PlayProvider>
        <SelectionProvider>
          <Shell />
        </SelectionProvider>
      </PlayProvider>
    </ShellDataProvider>
  );
}

function Shell() {
  const loc = useLocation();
  const [collapsed, setCollapsed] = useState(() => readLocal('skjold.sidebarCollapsed', false));
  const [minimized, setMinimized] = useState(() => readLocal('skjold.compactLayout', false));
  const [drawer, setDrawer] = useState(false);
  const wide = useMediaQuery('(min-width: 1100px)');
  // In /settings the settings sidebar replaces the main one (like Plex); the hamburger opens it as a drawer.
  const inSettings = loc.pathname.startsWith('/settings');

  useEffect(() => {
    window.scrollTo(0, 0);
    setDrawer(false);
  }, [loc.pathname]);

  useEffect(() => {
    if (!drawer) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setDrawer(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawer]);

  const toggleSidebar = () => {
    if (inSettings) {
      setDrawer((p) => !p);
      return;
    }
    if (!wide || minimized) {
      if (minimized && wide) {
        setMinimized(false);
        writeLocal('skjold.compactLayout', false);
        return;
      }
      setDrawer((p) => !p);
      return;
    }
    setCollapsed((c) => {
      writeLocal('skjold.sidebarCollapsed', !c);
      return !c;
    });
  };
  const toggleMinimized = () =>
    setMinimized((m) => {
      writeLocal('skjold.compactLayout', !m);
      return !m;
    });

  const cls = ['shell', collapsed && 'shell--collapsed', minimized && 'shell--minimized', inSettings && 'shell--settings', drawer && 'shell--drawer'].filter(Boolean).join(' ');

  return (
    <div className={cls}>
      <a href="#main" className="skip-link">
        Hopp til innhold
      </a>
      <TopBar onToggleSidebar={toggleSidebar} sidebarOpen={drawer || (wide && !collapsed && !minimized && !inSettings)} minimized={minimized} onToggleMinimized={toggleMinimized} />
      <Sidebar />
      {drawer && <div className="sidebar-scrim" onClick={() => setDrawer(false)} aria-hidden />}
      <main id="main" className="main">
        <RouteView pathname={loc.pathname}>
          <Outlet />
        </RouteView>
      </main>
      <CollectionPickerHost />
      {/* «Hva er nytt» etter en oppdatering (nyheter/nyheter.ts) */}
      <NyheterVert />
    </div>
  );
}

/** Which «page» a path belongs to. Settings has its own menu and animates its content itself, and one detail page
 *  leading to another is handled by the detail page (its content rises in when the new item has loaded). */
function routeKey(pathname: string): string {
  if (pathname.startsWith('/settings')) return '/settings';
  if (pathname.startsWith('/item/')) return '/item';
  return pathname;
}

/** Sideskift: the content area fades in and rises 8 px when the page changes – not on query-only changes and not on
 *  re-renders. The class is removed when the animation ends, so no transform lingers on the content. */
function RouteView({ pathname, children }: { pathname: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const key = routeKey(pathname);
  const first = useRef(true);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    // The first page is revealed by the launch splash.
    if (first.current) {
      first.current = false;
      return;
    }
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    el.classList.remove('is-entering');
    void el.offsetWidth; // restart the animation
    el.classList.add('is-entering');
  }, [key]);
  return (
    <div ref={ref} className="route-view" onAnimationEnd={(e) => e.target === e.currentTarget && e.currentTarget.classList.remove('is-entering')}>
      {children}
    </div>
  );
}

/* ───────────────────────────── Top bar */

function TopBar({
  onToggleSidebar,
  sidebarOpen,
  minimized,
  onToggleMinimized,
}: {
  onToggleSidebar: () => void;
  sidebarOpen: boolean;
  minimized: boolean;
  onToggleMinimized: () => void;
}) {
  const { user, logout } = useAuth();
  const { device, openPicker } = useProfiles();
  const navigate = useNavigate();
  const loc = useLocation();
  const navType = useNavigationType();
  const [canBack, setCanBack] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  useEffect(() => {
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
    setCanBack(idx > 0);
  }, [loc.key, navType]);
  useEffect(() => setSearchOpen(false), [loc.pathname]);

  const newCount = useNewItemsCount();

  return (
    <header className={`topbar ${searchOpen ? 'topbar--search-open' : ''}`}>
      <div className="topbar__inner">
        <div className="topbar__left">
          <button className="topbar__icon topbar__hamburger" onClick={onToggleSidebar} aria-label={sidebarOpen ? 'Skjul sidemeny' : 'Vis sidemeny'} title="Sidemeny" aria-expanded={sidebarOpen}>
            <Icon name="menu" size={24} />
          </button>
          <Link to="/" className="topbar__brand" aria-label="Skjold Media – hjem">
            <Wordmark size={20} />
          </Link>
          {getToken() !== 'studio-session' && (
            <button className="topbar__icon topbar__back" onClick={() => (canBack ? navigate(-1) : navigate('/'))} disabled={!canBack && loc.pathname === '/'} aria-label="Tilbake" title="Tilbake">
              <Icon name="arrowLeft" size={22} />
            </button>
          )}
        </div>
        <TopSearch open={searchOpen} onClose={() => setSearchOpen(false)} />
        <div className="topbar__right">
          <button className="topbar__icon topbar__search-toggle" onClick={() => setSearchOpen(true)} aria-label="Søk" title="Søk">
            <Icon name="search" size={22} />
          </button>
          <DownloadChip />
          <div className="topbar__tools">
            <button
              className={`topbar__icon topbar__minimize ${minimized ? 'is-on' : ''}`}
              onClick={onToggleMinimized}
              aria-pressed={minimized}
              aria-label={minimized ? 'Vis sidemeny igjen' : 'Kompakt visning'}
              title={minimized ? 'Vis sidemeny igjen' : 'Kompakt visning'}
            >
              <Icon name={minimized ? 'maximize' : 'minimize'} size={21} />
            </button>
            {user?.isAdmin && <ActivityButton />}
            {user?.isAdmin && (
              <Link to={ADMIN_HREF} className="topbar__icon topbar__wrench" aria-label="Administrer server" title="Administrer server">
                <Icon name="wrench" size={21} />
              </Link>
            )}
            <CastButton />
            <Appvelger />
          </div>
          <Menu
            label={`Konto: ${user?.displayName || user?.username || ''}`}
            heading={newCount > 0 ? `${user?.displayName || user?.username} · ${newCount} nye titler` : user?.displayName || user?.username}
            buttonClassName="topbar__avatar-btn"
            dataNav={false}
            tooltip={false}
            trigger={
              <span className="topbar__avatar topbar__avatar--ring" onClick={() => markNewItemsSeen()}>
                <UserAvatar user={user} bg="var(--topbar-bg, var(--bg, #0b0b0c))" />
                {newCount > 0 && (
                  <span className="topbar__badge" aria-label={`${newCount} nye titler`}>
                    {newCount > 99 ? '99+' : newCount}
                  </span>
                )}
              </span>
            }
            // Kontoen først, så «Server» med overskrift for administratorer (samme mål som skiftenøkkelen), så Logg ut
            items={[
              { label: 'Bytt profil', icon: 'users', onSelect: () => openPicker(), hidden: !device?.householdDevice },
              { label: 'Konto og innstillinger', icon: 'settings', onSelect: () => navigate(SETTINGS_HREF.account) },
              { label: 'Koble til en enhet', icon: 'link', onSelect: () => navigate('/link') },
              { label: 'Hva er nytt', icon: 'sparkles', onSelect: () => visAlleNyheter() },
              { section: 'Server', hidden: !user?.isAdmin },
              { label: 'Administrer server', icon: 'wrench', onSelect: () => navigate(ADMIN_HREF), hidden: !user?.isAdmin },
              { label: 'Dashbord', icon: 'activity', onSelect: () => navigate(SETTINGS_HREF.dashboard), hidden: !user?.isAdmin },
              'separator',
              { label: 'Logg ut', icon: 'logout', danger: true, onSelect: () => void logout() },
            ]}
          />
        </div>
      </div>
    </header>
  );
}

/** Titles added since the account menu was last opened (badge on the avatar). */
let seenListeners: (() => void)[] = [];
function markNewItemsSeen() {
  writeLocal(LAST_SEEN_KEY, new Date().toISOString());
  seenListeners.forEach((fn) => fn());
}
function useNewItemsCount(): number {
  const [count, setCount] = useState(0);
  const load = () => {
    const since = readLocal<string | null>(LAST_SEEN_KEY, null);
    if (!since) {
      // First visit: start counting from now.
      writeLocal(LAST_SEEN_KEY, new Date().toISOString());
      setCount(0);
      return;
    }
    api
      .items({ type: ['movie', 'show'], sort: 'added', order: 'desc', limit: 100 })
      .then((r) => setCount(r.items.filter((i) => i.addedAt && i.addedAt > since).length))
      .catch(() => setCount(0));
  };
  useEffect(() => {
    load();
    const fn = () => setCount(0);
    seenListeners.push(fn);
    return () => {
      seenListeners = seenListeners.filter((f) => f !== fn);
    };
  }, []);
  // Ikke mens fanen er skjult
  const visible = usePageVisible();
  useInterval(load, visible ? 5 * 60_000 : null);
  return count;
}

/**
 * Nedlastingsbrikken i toppfeltet: «2 · 64 %» med en tynn stolpe mens noe lastes ned for bruk uten nett, ellers skjult.
 * Trykk går til Nedlastinger.
 */
function DownloadChip() {
  const { activeDownloads, downloadProgress } = useShellData();
  if (activeDownloads <= 0) return null;
  const pct = downloadProgress != null ? Math.round(downloadProgress * 100) : null;
  const label = `${activeDownloads} ${activeDownloads === 1 ? 'nedlasting' : 'nedlastinger'}${pct != null ? `, ${pct} % ferdig` : ', i kø'}`;
  return (
    <Link to="/downloads" className="topbar__dlchip" aria-label={label} title={label}>
      <Icon name="download" size={18} />
      <span className="topbar__dlchip-text num">
        {activeDownloads}
        {pct != null && (
          <>
            <i aria-hidden> · </i>
            {pct} %
          </>
        )}
      </span>
      <span className="topbar__dlchip-bar" aria-hidden>
        <i style={{ width: `${pct ?? 0}%` }} />
      </span>
    </Link>
  );
}

function TopSearch({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate();
  const loc = useLocation();
  const onSearch = loc.pathname === '/search';
  const urlQ = onSearch ? new URLSearchParams(loc.search).get('q') ?? '' : '';
  const [value, setValue] = useState(urlQ);
  // «Topp treff» under the field (not on the search page itself, which already lists everything)
  const [dropOpen, setDropOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [count, setCount] = useState(0);
  const openHit = useRef<(() => boolean) | null>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!onSearch) setValue('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onSearch]);
  useEffect(() => {
    if (onSearch && document.activeElement !== input.current) setValue(urlQ);
  }, [onSearch, urlQ]);
  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);
  useEffect(() => setDropOpen(false), [loc.pathname]);
  useEffect(() => setActive(-1), [value]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        const el = input.current;
        if (el && el.offsetParent !== null) {
          el.focus();
          el.select();
        } else navigate('/search');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [navigate]);

  const go = (v: string) => {
    const q = v.trim();
    navigate(q ? `/search?q=${encodeURIComponent(q)}` : '/search', { replace: window.location.pathname === '/search' });
  };
  const closeDrop = () => {
    setDropOpen(false);
    input.current?.blur();
  };
  const showDrop = dropOpen && !onSearch && value.trim().length >= 2;

  return (
    <form
      className={`topsearch ${open ? 'is-open' : ''} ${showDrop ? 'has-drop' : ''}`}
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        if (showDrop && active >= 0 && openHit.current?.()) return;
        setDropOpen(false);
        go(value);
      }}
    >
      <Icon name="search" size={20} className="topsearch__icon" />
      <input
        ref={input}
        type="search"
        className="topsearch__input"
        placeholder="Søk i filmer, serier og personer"
        aria-label="Søk i filmer, serier og personer"
        aria-expanded={showDrop}
        aria-autocomplete="list"
        value={value}
        onChange={(e) => {
          setValue(e.target.value);
          if (onSearch) go(e.target.value);
          else setDropOpen(true);
        }}
        onFocus={() => !onSearch && setDropOpen(true)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' && showDrop) {
            e.preventDefault();
            setActive((a) => Math.min(count - 1, a + 1));
          } else if (e.key === 'ArrowUp' && showDrop) {
            e.preventDefault();
            setActive((a) => Math.max(-1, a - 1));
          } else if (e.key === 'Escape') {
            if (showDrop) {
              setDropOpen(false);
              return;
            }
            setValue('');
            input.current?.blur();
            onClose();
          }
        }}
        onBlur={() => {
          setDropOpen(false);
          if (!value) onClose();
        }}
      />
      {value ? (
        <>
          <button type="button" className="topsearch__tool" onMouseDown={(e) => e.preventDefault()} onClick={() => (setDropOpen(false), go(value))} aria-label="Alle resultater og filtre" title="Alle resultater og filtre">
            <Icon name="sliders" size={18} />
          </button>
          <button
            type="button"
            className="topsearch__tool"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              setValue('');
              if (onSearch) go('');
              input.current?.focus();
            }}
            aria-label="Tøm søket"
            title="Tøm søket"
          >
            <Icon name="close" size={18} />
          </button>
        </>
      ) : (
        <kbd className="topsearch__kbd" aria-hidden>
          {IS_MAC ? '⌘K' : 'Ctrl K'}
        </kbd>
      )}
      <button type="button" className="topsearch__cancel" onClick={onClose} aria-label="Lukk søk">
        <Icon name="close" size={20} />
      </button>
      {showDrop && <SearchDropdown query={value} active={active} onActive={setActive} onCount={setCount} onPick={closeDrop} openRef={openHit} />}
    </form>
  );
}

/* ───────────────────────────── Popovers (activity, cast) */

function usePopover() {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);
  return { open, setOpen, wrap };
}

/** Oppgaver som har en etikett fra serveren (GET /api/tasks: label/item); eldre servere gir bare tittelen. */
const taskLabel = (t: Task) => t.label ?? t.title;
const isRunning = (t: Task) => t.status === 'running';
const isWaiting = (t: Task) => t.status === 'queued' || t.status === 'pending';

/**
 * Fremdriftsring (SVG). Med `value` (0–1): en bue som fyller seg; uten: en bue som går rundt. `size` er hele ringen.
 * Brukes rundt aktivitetsikonet i toppfeltet og som liten indikator per oppgave i lista.
 */
export function ProgressRing({ value, size = 18, stroke = 2.5, className = '' }: { value?: number | null; size?: number; stroke?: number; className?: string }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const known = typeof value === 'number' && value > 0;
  const v = known ? Math.min(1, Math.max(0.02, value!)) : 0.28;
  return (
    <svg className={`pring ${known ? '' : 'pring--spin'} ${className}`} width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden>
      <circle className="pring__track" cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke} fill="none" />
      <circle
        className="pring__bar"
        cx={size / 2}
        cy={size / 2}
        r={r}
        strokeWidth={stroke}
        fill="none"
        strokeLinecap="round"
        strokeDasharray={`${c} ${c}`}
        strokeDashoffset={c * (1 - v)}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
      />
    </svg>
  );
}

/** Ferdige skanninger vises så lenge i lista («Serier: 3 nye (…)»). */
const RECENT_SCAN_MS = 10 * 60_000;
const isScan = (t: Task) => t.kind === 'scan';
const isFinishedScan = (t: Task) => isScan(t) && (t.status === 'done' || t.status === 'failed') && !!t.result;

/**
 * Aktivitet i toppfeltet (administratorer): en ring rundt ikonet mens serveren jobber (fylles etter fremdriften, går
 * rundt når den ikke er kjent), en prikk når noe spilles. Lista viser hver oppgave som «Skanner Serier:» med det som
 * behandles under («Fant: The Blacklist · S11 E3») og en liten ring til høyre, og ferdige skanninger med resultatet
 * («Serier: 3 nye (…)»). Når en skanning blir ferdig, kommer resultatet også som melding, og fant den noe, lastes Hjem
 * og biblioteket på nytt. Spør hvert 20. sekund, hvert 4. mens noe skannes og hvert 3. når lista er åpen; «Skann» i
 * menyene ber den spørre med en gang (pokeActivity).
 */
function ActivityButton() {
  const { system } = useAuth();
  const notify = useToast();
  const { open, setOpen, wrap } = usePopover();
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const [sessions, setSessions] = useState<PlaybackSession[] | null>(null);
  /** Ferdige skanninger vi allerede har vist (null = første svar, da vises ikke gamle resultater). */
  const seen = useRef<Set<string> | null>(null);

  const onTasks = (list: Task[]) => {
    setTasks(list);
    const finished = list.filter(isFinishedScan);
    if (!seen.current) {
      seen.current = new Set(finished.map((t) => t.id));
      return;
    }
    for (const t of finished) {
      if (seen.current.has(t.id)) continue;
      seen.current.add(t.id);
      notify(t.result!, t.status === 'failed' ? 'error' : (t.newItems ?? 0) > 0 ? 'success' : 'info');
      if ((t.newItems ?? 0) > 0) announceLibraryChanged();
    }
  };
  const loadTasks = () => api.tasks().then(onTasks).catch(() => setTasks((t) => t ?? []));
  const load = () => {
    void loadTasks();
    api.sessions().then(setSessions).catch(() => setSessions((s) => s ?? []));
  };
  useEffect(load, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  // «Skann» trykket: hent med en gang (raden finnes allerede på serveren)
  useEffect(() => onActivityPoke(() => void loadTasks()), []); // eslint-disable-line react-hooks/exhaustive-deps

  const running = tasks?.filter(isRunning) ?? [];
  const waiting = tasks?.filter(isWaiting) ?? [];
  const scanning = running.some(isScan);
  // Aktivitetsmenyen: ingen spørringer mens fanen er skjult; hentes med en gang når den vises igjen
  const visible = usePageVisible();
  const wasVisible = useRef(visible);
  useEffect(() => {
    if (visible && !wasVisible.current) load();
    wasVisible.current = visible;
  }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps
  useInterval(load, visible ? (open ? 3000 : scanning ? 4000 : 20000) : null);
  const playing = sessions?.filter((s) => s.active !== false) ?? [];
  // Ringen: snittet av oppgavene som har en kjent fremdrift; går rundt når ingen har det ennå
  const known = running.filter((t) => t.progress > 0 && t.progress < 1);
  const ring = running.length ? (known.length ? known.reduce((a, t) => a + t.progress, 0) / known.length : null) : undefined;
  const busyText = running.length ? `${running.length} ${running.length === 1 ? 'oppgave kjører' : 'oppgaver kjører'}` : '';
  const recent = (tasks ?? []).filter((t) => isFinishedScan(t) && t.finishedAt && Date.now() - Date.parse(t.finishedAt) < RECENT_SCAN_MS).slice(0, 2);
  const list = [...running, ...waiting].slice(0, 8);

  return (
    <div className={`popover-wrap popover-wrap--activity ${running.length ? 'is-busy' : ''}`} ref={wrap}>
      <button
        className={`topbar__icon topbar__activity ${open ? 'is-open' : ''} ${running.length ? 'is-busy' : ''}`}
        onClick={() => setOpen((o) => !o)}
        aria-label={busyText ? `Aktivitet – ${busyText}` : 'Aktivitet'}
        title={busyText ? `Aktivitet – ${busyText}` : 'Aktivitet'}
        aria-expanded={open}
        aria-haspopup="dialog"
      >
        {ring !== undefined && <ProgressRing value={ring} size={34} stroke={2.5} className="topbar__ring" />}
        <Icon name="activity" size={ring !== undefined ? 18 : 22} />
        {playing.length > 0 && <span className="topbar__dot" aria-label={`${playing.length} spilles nå`} />}
      </button>
      {open && (
        <div className="popover activity" role="dialog" aria-label="Aktivitet">
          <div className="activity__head">
            <span className="activity__server">{system?.name ?? 'Server'}</span>
            <Link to={SETTINGS_HREF.dashboard} className="activity__link" onClick={() => setOpen(false)}>
              Dashbord
            </Link>
          </div>
          {!tasks && <div className="popover__empty"><Spinner size={18} /></div>}
          {tasks && list.length === 0 && recent.length === 0 && <div className="popover__empty">Ingenting kjører akkurat nå.</div>}
          {list.map((t) => (
            <div key={t.id} className="popover__row activity__task">
              <div className="popover__main">
                {t.item ? (
                  <>
                    <div className="activity__label">{taskLabel(t)}:</div>
                    <div className="popover__title">{t.item}</div>
                  </>
                ) : (
                  <div className="popover__title">{taskLabel(t)}</div>
                )}
                {isWaiting(t) && <div className="popover__sub">I kø</div>}
              </div>
              {isRunning(t) && (
                <span className="activity__ring" title={t.progress > 0 ? `${Math.round(t.progress * 100)} %` : 'Kjører'}>
                  {t.progress > 0 && <span className="activity__pct num">{Math.round(t.progress * 100)} %</span>}
                  <ProgressRing value={t.progress} size={20} stroke={2.5} />
                </span>
              )}
            </div>
          ))}
          {recent.map((t) => (
            <div key={t.id} className={`popover__row activity__task activity__task--done ${t.status === 'failed' ? 'is-failed' : ''}`}>
              <div className="popover__main">
                <div className="activity__label">{taskLabel(t)}:</div>
                <div className="popover__title">{t.result}</div>
              </div>
              <Icon name={t.status === 'failed' ? 'close' : 'check'} size={16} className="activity__done" />
            </div>
          ))}
          {playing.length > 0 && <div className="popover__head">Spilles nå</div>}
          {playing.map((s) => (
            <Link key={s.id} to={`/item/${encodeURIComponent(s.itemId)}`} className="popover__row" onClick={() => setOpen(false)}>
              <Icon name="play" size={14} />
              <div className="popover__main">
                <div className="popover__title">{s.title ?? 'Ukjent'}</div>
                <div className="popover__sub">
                  {[s.user, s.device, s.method === 'direct' ? 'Direkte' : s.method === 'remux' ? 'Remuks' : 'Transkoding'].filter(Boolean).join(' · ')}
                </div>
              </div>
            </Link>
          ))}
          <Link to={SETTINGS_HREF.tasks} className="popover__more" onClick={() => setOpen(false)}>
            Vis all aktivitet
          </Link>
        </div>
      )}
    </div>
  );
}

/** «Spill av på»: Chromecast (Chrome/Edge, Cast SDK) and AirPlay (Safari). Hidden when neither is available. */
function CastButton() {
  const chromecast = useMemo(chromecastSupported, []);
  const airplay = useMemo(airplaySupported, []);
  const cast = useCast();
  const { open, setOpen, wrap } = usePopover();
  useEffect(() => {
    if (open && chromecast) void loadCast();
  }, [open, chromecast]);
  if (!chromecast && !airplay) return null;
  const connected = cast.state === 'connected';

  return (
    <div className="popover-wrap" ref={wrap}>
      <button
        className={`topbar__icon ${open ? 'is-open' : ''} ${connected ? 'is-casting' : ''}`}
        onClick={() => setOpen((o) => !o)}
        aria-label={connected ? `Spilles på ${cast.device ?? 'TV'}` : 'Spill av på'}
        title={connected ? `Spilles på ${cast.device ?? 'TV'}` : 'Spill av på'}
        aria-expanded={open}
        aria-haspopup="dialog"
      >
        <Icon name="cast" size={22} />
      </button>
      {open && (
        <div className="popover cast-pop" role="dialog" aria-label="Spill av på">
          <div className="popover__head">Spill av på</div>
          <div className={`popover__row ${!connected ? 'is-current' : ''}`}>
            <Icon name="tv" size={16} />
            <div className="popover__main">
              <div className="popover__title">Denne nettleseren</div>
            </div>
            {!connected && <Icon name="check" size={16} className="popover__check" />}
          </div>
          {chromecast && (
            <>
              {connected ? (
                <>
                  <div className="popover__row is-current">
                    <Icon name="cast" size={16} />
                    <div className="popover__main">
                      <div className="popover__title">{cast.device ?? 'Chromecast'}</div>
                      <div className="popover__sub">{cast.title ? `Spiller ${cast.title}` : 'Tilkoblet'}</div>
                    </div>
                    <Icon name="check" size={16} className="popover__check" />
                  </div>
                  <button className="popover__row popover__row--btn" onClick={() => (endCastSession(), setOpen(false))}>
                    <Icon name="close" size={16} />
                    <div className="popover__main">
                      <div className="popover__title">Koble fra</div>
                    </div>
                  </button>
                </>
              ) : (
                <button className="popover__row popover__row--btn" onClick={() => (void requestCastSession(), setOpen(false))} disabled={cast.state === 'loading'}>
                  <Icon name="cast" size={16} />
                  <div className="popover__main">
                    <div className="popover__title">Chromecast</div>
                    <div className="popover__sub">{cast.state === 'loading' ? 'Ser etter enheter …' : cast.state === 'connecting' ? 'Kobler til …' : 'Velg en enhet i nærheten'}</div>
                  </div>
                </button>
              )}
            </>
          )}
          {airplay && (
            <div className="popover__row">
              <Icon name="airplay" size={16} />
              <div className="popover__main">
                <div className="popover__title">AirPlay</div>
                <div className="popover__sub">Start avspilling og trykk AirPlay i spilleren</div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* ───────────────────────────── Sidebar */

const LIB_ICON: Record<string, IconName> = { movies: 'film', shows: 'tv', music: 'music' };

function Sidebar() {
  const { libraries, activeDownloads } = useShellData();
  const { user, system } = useAuth();
  const loc = useLocation();
  const tab = new URLSearchParams(loc.search).get('tab');
  const moreRoutes = ['/search', '/favorites', '/discover', '/se-sammen'];
  const side = useSidebarLibraries(libraries);
  // Gratis filmer (docs/GRATIS-FILMER.md): bare når modulen er på og brukeren har tilgang
  const showFree = freeFilmsVisible(system, user);
  const onMore = side.unpinned.some((l) => loc.pathname === `/library/${encodeURIComponent(l.id)}`) || moreRoutes.includes(loc.pathname) || loc.pathname.startsWith('/se-sammen') || (showFree && loc.pathname.startsWith('/gratis')) || loc.pathname.startsWith('/collections') || loc.pathname.startsWith('/settings') || tab === 'categories';
  const [moreOpen, setMoreOpen] = useState(() => readLocal('skjold.sidebarMore', false) || onMore);
  useEffect(() => {
    if (onMore) setMoreOpen(true);
  }, [onMore]);

  const [reorder, setReorder] = useState(false);
  const libActive = (lib: Library) => loc.pathname === `/library/${encodeURIComponent(lib.id)}` || loc.pathname === `/library/${lib.id}`;

  const recording = useActiveRecordings((system?.liveTv?.channels ?? 0) > 0 && !user?.isKid);
  const today = useTodayCount();

  const genreTarget = useMemo(() => {
    const first = libraries?.find((l) => l.type === 'movies') ?? libraries?.[0];
    return first ? libraryHref(first, 'categories') : '/movies?tab=categories';
  }, [libraries]);

  return (
    <aside className="sidebar" aria-label="Sidemeny">
      <nav className="sidebar__nav" aria-label="Hovedmeny">
        <SideLink to="/" icon="home" label="Hjem" active={loc.pathname === '/'} />
        {reorder ? (
          <ReorderLibraries libraries={side.pinned} onDone={(ids) => (side.setOrder(ids), setReorder(false))} onCancel={() => setReorder(false)} />
        ) : (
          side.pinned.map((lib: Library) => <LibraryLink key={lib.id} lib={lib} active={libActive(lib)} onReorder={() => setReorder(true)} />)
        )}
        {libraries && libraries.length === 0 && (
          <>
            <SideLink to="/movies" icon="film" label="Filmer" active={loc.pathname === '/movies'} />
            <SideLink to="/shows" icon="tv" label="Serier" active={loc.pathname === '/shows'} />
          </>
        )}
        <SideLink to="/downloads" icon="download" label="Nedlastinger" active={loc.pathname === '/downloads'} badge={activeDownloads > 0 ? activeDownloads : undefined} />
        {(system?.liveTv?.channels ?? 0) > 0 && <SideLink to="/tv" icon="tv" label="Direkte-TV" active={loc.pathname === '/tv' || (loc.pathname.startsWith('/tv/') && !loc.pathname.startsWith('/tv/opptak'))} />}
        {(system?.liveTv?.channels ?? 0) > 0 && !user?.isKid && (
          <SideLink
            to="/tv/opptak"
            icon="record"
            label="Opptak"
            active={loc.pathname.startsWith('/tv/opptak')}
            badge={system?.liveTv?.failedRecordings || undefined}
            status={recording > 0 ? <span className="sidebar__rec" aria-label={`${recording} opptak pågår`}>REC</span> : undefined}
          />
        )}
        <SideLink
          to="/calendar"
          icon="calendar"
          label="Kalender"
          active={loc.pathname === '/calendar'}
          status={today > 0 ? <span className="sidebar__count" aria-label={`${today} i dag`}>{today} I DAG</span> : undefined}
        />
        <button
          className={`sidebar__link sidebar__more ${moreOpen ? 'is-open' : ''}`}
          aria-expanded={moreOpen}
          onClick={() =>
            setMoreOpen((o) => {
              writeLocal('skjold.sidebarMore', !o);
              return !o;
            })
          }
          title="Mer"
          data-nav
        >
          <Icon name="dots" size={24} className="sidebar__icon" />
          <span className="sidebar__text">Mer</span>
          <Icon name="chevronRight" size={18} className="sidebar__chev" />
        </button>
        {moreOpen && (
          <div className="sidebar__sub">
            {side.unpinned.map((lib) => (
              <LibraryLink key={lib.id} lib={lib} active={libActive(lib)} />
            ))}
            <SideLink to="/search" icon="search" label="Søk" active={loc.pathname === '/search'} />
            <SideLink to={genreTarget} icon="tag" label="Sjangre" active={false} />
            <SideLink to="/favorites" icon="bookmark" label="Favoritter" active={loc.pathname === '/favorites'} />
            <SideLink to="/collections" icon="stack" label="Samlinger" active={loc.pathname.startsWith('/collections')} />
            <SideLink to="/discover" icon="sparkles" label="For deg" active={loc.pathname === '/discover'} />
            <SideLink to="/se-sammen" icon="users" label="Se sammen" active={loc.pathname.startsWith('/se-sammen')} />
            {showFree && <SideLink to="/gratis" icon="filmReel" label="Gratis filmer" active={loc.pathname.startsWith('/gratis')} />}
            <SideLink to="/settings" icon="settings" label="Innstillinger" active={loc.pathname.startsWith('/settings')} />
          </div>
        )}
      </nav>
    </aside>
  );
}

/** Antall opptak som pågår nå («REC» ved Opptak). Spør hvert minutt mens fanen er synlig. */
function useActiveRecordings(enabled: boolean): number {
  const [count, setCount] = useState(0);
  const load = () => {
    if (!enabled) return setCount(0);
    livetvApi.recordings
      .list()
      .then((o) => setCount(o.recordings.filter((r) => r.status === 'recording').length))
      .catch(() => setCount(0));
  };
  useEffect(load, [enabled]); // eslint-disable-line react-hooks/exhaustive-deps
  const visible = usePageVisible();
  useInterval(load, visible && enabled ? 60_000 : null);
  return count;
}

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Det som kommer i dag i kalenderen («3 I DAG» ved Kalender), med samme valg (Følger / Alle) som kalendersiden. */
function useTodayCount(): number {
  const [count, setCount] = useState(0);
  const load = () => {
    const day = ymd(new Date());
    const scope = readLocal<'mine' | 'all'>('skjold.calendarScope', 'all');
    arrApi
      .calendar(day, day, scope)
      .then((r) => setCount(r.days.find((d) => d.date === day)?.items.length ?? 0))
      .catch(() => setCount(0));
  };
  useEffect(load, []); // eslint-disable-line react-hooks/exhaustive-deps
  const visible = usePageVisible();
  useInterval(load, visible ? 30 * 60_000 : null);
  return count;
}

function SideLink({
  to,
  icon,
  label,
  active,
  badge,
  leading,
  status,
}: {
  to: string;
  icon?: IconName;
  label: string;
  active: boolean;
  badge?: number;
  leading?: ReactNode;
  /** Liten status til høyre i mono («REC», «3 I DAG»); skjules i ikonskinnen */
  status?: ReactNode;
}) {
  return (
    <Link to={to} className={`sidebar__link ${active ? 'is-active' : ''}`} aria-current={active ? 'page' : undefined} title={label} data-nav>
      {leading ?? (icon && <Icon name={icon} size={24} className="sidebar__icon" />)}
      <span className="sidebar__text">{label}</span>
      {status}
      {badge != null && (
        <span className="sidebar__badge" aria-label={`${badge} aktive`}>
          {badge}
        </span>
      )}
    </Link>
  );
}

/** Et bibliotek i sidepanelet med «⋮» til høyre (vises når pekeren eller fokus er på raden). */
function LibraryLink({ lib, active, onReorder }: { lib: Library; active: boolean; onReorder?: () => void }) {
  const items = useLibraryMenuEntries(lib, { onReorder });
  const [open, setOpen] = useState(false);
  const group = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const loc = useLocation();
  useEffect(() => setOpen(false), [loc.key]);
  useEffect(() => {
    if (!open) return;
    const outside = (e: Event) => {
      if (!group.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('click', outside, true);
    return () => document.removeEventListener('click', outside, true);
  }, [open]);

  function close() {
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  }

  return (
    <div ref={group} onKeyDown={(e) => {
      if (open && e.key === 'Escape') {
        e.stopPropagation();
        close();
      }
    }}>
      <div className={`sidebar__row ${active ? 'is-active' : ''}`}>
        <SideLink to={libraryHref(lib)} icon={LIB_ICON[lib.type] ?? 'library'} label={lib.name} active={active} />
        <div className="sidebar__row-menu">
          <button ref={trigger} className="sidebar__row-btn" aria-label={`Valg for ${lib.name}`} aria-expanded={open} onClick={() => setOpen(!open)}>
            <Icon name="moreVertical" size={18} />
          </button>
        </div>
      </div>
      <LibraryActions items={items} open={open} close={close} />
    </div>
  );
}

function LibraryActions({ items, open, close }: { items: MenuEntry[]; open: boolean; close: () => void }) {
  const [expanded, setExpanded] = useState(false);
  const parent = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (!open) setExpanded(false); }, [open]);
  return (
    <div className="sidebar__actions" aria-hidden={!open} ref={(node) => { if (node) node.inert = !open; }} onKeyDown={(e) => {
      if (expanded && e.key === 'Escape') {
        e.stopPropagation();
        setExpanded(false);
        parent.current?.focus();
      }
    }}>
      <div>
        {items.map((item, i) => {
          if (item === 'separator') return <hr key={i} />;
          if (item.hidden) return null;
          if ('section' in item) return <div key={i} className="sidebar__section">{item.section}</div>;
          return (
            <div key={item.label}>
              <button
                ref={item.submenu ? parent : undefined}
                aria-expanded={item.submenu ? expanded : undefined}
                className={item.danger ? 'is-danger' : undefined}
                data-nav
                onClick={() => {
                  if (item.submenu) return setExpanded(!expanded);
                  close();
                  item.onSelect();
                }}
              >
                {item.icon && <Icon name={item.icon} size={20} />}
                {item.label}
                {item.submenu && <Icon name="chevronRight" size={16} className="sidebar__chev" />}
              </button>
              {item.submenu && <LibraryActions open={open && expanded} items={item.submenu} close={close} />}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * «Endre rekkefølge»: håndtak til å dra, pil opp/ned (også med tastaturet: Alt + pil), «Ferdig» lagrer og «Avbryt»
 * forkaster. Lagres per bruker (sidebarPrefs.ts).
 */
function ReorderLibraries({ libraries, onDone, onCancel }: { libraries: Library[]; onDone: (ids: string[]) => void; onCancel: () => void }) {
  const [ids, setIds] = useState(() => libraries.map((l) => l.id));
  const [drag, setDrag] = useState<string | null>(null);
  const byId = new Map(libraries.map((l) => [l.id, l]));
  const box = useRef<HTMLDivElement>(null);
  // tastaturet: fokus på første flytteknapp når redigeringen starter
  useEffect(() => box.current?.querySelector<HTMLElement>('.sidebar__reorder-btn:not(:disabled)')?.focus(), []);
  const move = (from: number, to: number) => {
    if (to < 0 || to >= ids.length || from === to) return;
    const next = [...ids];
    const [x] = next.splice(from, 1);
    next.splice(to, 0, x!);
    setIds(next);
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onCancel();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel]);
  return (
    <div className="sidebar__reorder" role="group" aria-label="Endre rekkefølge på bibliotekene" ref={box}>
      <ul className="sidebar__reorder-list">
        {ids.map((id, i) => {
          const lib = byId.get(id);
          if (!lib) return null;
          return (
            <li
              key={id}
              className={`sidebar__reorder-row ${drag === id ? 'is-dragging' : ''}`}
              draggable
              onDragStart={() => setDrag(id)}
              onDragOver={(e) => {
                e.preventDefault();
                if (drag && drag !== id) move(ids.indexOf(drag), i);
              }}
              onDragEnd={() => setDrag(null)}
            >
              <Icon name="grip" size={18} className="sidebar__grip" />
              <Icon name={LIB_ICON[lib.type] ?? 'library'} size={20} className="sidebar__icon" />
              <span className="sidebar__text">{lib.name}</span>
              <button
                type="button"
                className="sidebar__reorder-btn"
                aria-label={`Flytt ${lib.name} opp`}
                disabled={i === 0}
                onClick={() => move(i, i - 1)}
                onKeyDown={(e) => e.altKey && e.key === 'ArrowUp' && (e.preventDefault(), move(i, i - 1))}
              >
                <Icon name="chevronUp" size={16} />
              </button>
              <button
                type="button"
                className="sidebar__reorder-btn"
                aria-label={`Flytt ${lib.name} ned`}
                disabled={i === ids.length - 1}
                onClick={() => move(i, i + 1)}
                onKeyDown={(e) => e.altKey && e.key === 'ArrowDown' && (e.preventDefault(), move(i, i + 1))}
              >
                <Icon name="chevronDown" size={16} />
              </button>
            </li>
          );
        })}
      </ul>
      <div className="sidebar__reorder-actions">
        <button type="button" className="btn btn--sm btn--ghost" onClick={onCancel}>
          Avbryt
        </button>
        <button type="button" className="btn btn--sm btn--primary" onClick={() => onDone(ids)}>
          Ferdig
        </button>
      </div>
    </div>
  );
}
