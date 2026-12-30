import { lazy, Suspense } from 'react';
const MediaPlus = lazy(() => import('./MediaPlus').then(m => ({ default: m.MediaPlus })));
const Books = lazy(() => import('./MediaPlus').then(m => ({ default: m.Books })));
import {Services,MailPreferences} from './Services';
// /settings – one settings area laid out like Plex Web: a narrow sidebar with plain text groups
// («<brukernavn>», «Denne nettleseren», «<servernavn> ▾» med underoverskrifter, «Status») and one page at a time on the right.
// On phones the sidebar is a list that pushes into the pages.
import { useEffect, useMemo, useRef, useState, type ComponentType } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { UserAvatar } from '../../components/UserAvatar';
import { useMediaQuery } from '../../utils/hooks';
import { readLocal, writeLocal } from '../../utils/storage';
import { GROUP_LABEL, joinTarget, LEGACY_SETTINGS, LEGACY_TABS, movedTarget, PAGES, pageFor, searchPages, SERVER_SECTIONS, type GroupId, type SettingsPageDef } from './nav';
import { AdvancedProvider, AIcon, Dot, PageTile, useAdminSystem } from './ui';
import { AccountPage, DevicesPage, LoginSecurityPage, ProfilesPage } from './AccountPages';
import { WebGeneralPage, WebPlaybackPage, WebSubtitlesPage } from './WebPages';
import { AnalysisPage } from './AnalysisPage';
import { AdvancedPage, RemoteAccessPage, ScheduledTasksPage, ServerGeneralPage, TranscodingPage } from './ServerPages';
import { LibrariesPage } from './LibrariesPage';
import { DisplayPage } from './DisplayPage';
import { UsersPage } from './UsersPage';
import { MetadataPage } from './MetadataPage';
import { DownloadersPage } from './DownloadersPage';
import { ActivityPage, DashboardPage, HistoryPage, LogsPage, RequestsPage } from './StatusPages';
import { StatsPage } from './StatsPage';
import { LiveTvSettingsPage } from './LiveTvSettingsPage';
import { FreeFilmsSettingsPage } from './FreeFilmsSettingsPage';
import { PlexSyncPage } from './PlexSyncPage';
import '../../styles/settings.css';
import { Automation } from '../../libraryTools/Automation';

const COMPONENTS: Record<string, ComponentType> = {
  epost: MailPreferences,
  'server/utseende':()=> <Services title="Utseende på serveren" category="style"/>,
  'server/sprak':()=> <Services title="Språk og undertekster" category="lang"/>,
  'server/nedlastinger':()=> <Services title="Nedlastinger" category="download"/>,
  'server/noder':()=> <Services title="Strømmingsnoder" category="nodes"/>,
  'server/tv-guide':()=> <Services title="TV-guide" category="live"/>,
  'server/ki':()=> <Services title="KI-tjenester" category="ai"/>,
  'server/epost':()=> <Services title="E-post" category="mail"/>,
  'server/automatikk': Automation,
  'status/avspilling': () => <Automation playback />,
  meldinger: MediaPlus,
  boker: Books,
  konto: AccountPage,
  innlogging: LoginSecurityPage,
  enheter: DevicesPage,
  profiler: ProfilesPage,
  'web/generelt': WebGeneralPage,
  'web/avspilling': WebPlaybackPage,
  'web/undertekster': WebSubtitlesPage,
  'server/generelt': ServerGeneralPage,
  'server/biblioteker': LibrariesPage,
  'server/visning': DisplayPage,
  'server/intro': AnalysisPage,
  'server/fjerntilgang': RemoteAccessPage,
  'server/brukere': UsersPage,
  'server/transkoding': TranscodingPage,
  'server/nedlastere': DownloadersPage,
  'server/direkte-tv': LiveTvSettingsPage,
  'server/gratis-filmer': FreeFilmsSettingsPage,
  'server/plex-synk': PlexSyncPage,
  'server/metadata': MetadataPage,
  'server/oppgaver': ScheduledTasksPage,
  'server/avansert': AdvancedPage,
  'status/dashbord': DashboardPage,
  'status/statistikk': StatsPage,
  'status/aktivitet': ActivityPage,
  'status/historikk': HistoryPage,
  'status/foresporsler': RequestsPage,
  'status/logger': LogsPage,
};

export function SettingsPage() {
  const { user } = useAuth();
  const loc = useLocation();
  const mobile = useMediaQuery('(max-width: 900px)');
  const [adv, setAdv] = useState<Record<string, boolean>>({});
  const path = loc.pathname.replace(/^\/settings\/?/, '').replace(/\/$/, '');
  const page = pageFor(path);

  if (!user) return null;
  // Old links: ?tab=…, the previous /settings/<a>/<b> paths
  const tab = new URLSearchParams(loc.search).get('tab');
  if (tab) return <Navigate to={joinTarget(LEGACY_TABS[tab] ?? 'konto', loc.search, loc.hash)} replace />;
  if (path && !page) return <Navigate to={LEGACY_SETTINGS[path] ? joinTarget(LEGACY_SETTINGS[path]!, loc.search, loc.hash) : '/settings'} replace />;
  if (page?.admin && !user.isAdmin) return <Navigate to="/settings/konto" replace />;
  // Innstillinger som er flyttet til en annen side (gamle bokmerker med #anker eller ?vis=)
  const moved = page ? movedTarget(page.path, loc.search, loc.hash) : null;
  if (moved) return <Navigate to={moved} replace />;
  if (!page && !mobile) return <Navigate to="/settings/konto" replace />;

  const Body = page ? COMPONENTS[page.path] : undefined;
  return (
    <div className={`set ${page ? 'has-page' : ''}`}>
      <Sidebar current={page} />
      <main className="set-main">
        {page && (
          <Link to="/settings" className="set-back">
            <AIcon name="chevronLeft" size={16} /> Innstillinger
          </Link>
        )}
        {page && Body && (
          <AdvancedProvider open={!!adv[page.path]} toggle={() => setAdv((a) => ({ ...a, [page.path]: !a[page.path] }))}>
            <Suspense fallback={<p>Laster …</p>}><Body key={user.id + page.path + user.isAdmin} /></Suspense>
          </AdvancedProvider>
        )}
      </main>
    </div>
  );
}

const SIDE_SCROLL = 'skjold.settings.sideScroll';
const LIST_SCROLL = 'skjold.settings.listScroll';

function Sidebar({ current }: { current: SettingsPageDef | undefined }) {
  const { user, system } = useAuth();
  const navigate = useNavigate();
  const nav = useRef<HTMLElement>(null);
  const mobile = useMediaQuery('(max-width: 900px)');

  // Keep the menu where it was: restore its own scroll position (it can remount, e.g. after a reload) and only
  // bring the active page into view if it is outside the visible part of the menu.
  useEffect(() => {
    const el = nav.current;
    if (!el || mobile) return;
    try {
      const saved = Number(sessionStorage.getItem(SIDE_SCROLL) ?? '');
      if (Number.isFinite(saved) && saved > 0) el.scrollTop = saved;
    } catch {
      /* no storage */
    }
    const onScroll = () => {
      try {
        sessionStorage.setItem(SIDE_SCROLL, String(Math.round(el.scrollTop)));
      } catch {
        /* no storage */
      }
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => el.removeEventListener('scroll', onScroll);
  }, [mobile]);
  useEffect(() => {
    if (mobile || !current) return;
    const active = nav.current?.querySelector<HTMLElement>('.set-link.is-active');
    active?.scrollIntoView({ block: 'nearest' });
  }, [current?.path, mobile]);

  // Phones: the menu is its own page – remember where you were in the list and come back to the same place
  useEffect(() => {
    if (!mobile) return;
    if (current) return;
    let saved = 0;
    try {
      saved = Number(sessionStorage.getItem(LIST_SCROLL) ?? '0') || 0;
    } catch {
      saved = 0;
    }
    // after AppShell's scroll-to-top on navigation (parent effects run after this one)
    const id = requestAnimationFrame(() => window.scrollTo(0, saved));
    const onScroll = () => {
      try {
        sessionStorage.setItem(LIST_SCROLL, String(Math.round(window.scrollY)));
      } catch {
        /* no storage */
      }
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(id);
      window.removeEventListener('scroll', onScroll);
    };
  }, [mobile, current]);
  const [q, setQ] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const hits = useMemo(() => searchPages(q, !!user?.isAdmin), [q, user?.isAdmin]);
  const [serverOpen, setServerOpen] = useState(() => readLocal('skjold.settings.serverOpen', true));
  const sys = useAdminSystem(!!user?.isAdmin);
  const engineBad = sys?.engine.mode === 'jellyfin' && !sys.engine.ready;

  useEffect(() => {
    if (current?.group === 'server' && !serverOpen) setServerOpen(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?.group]);

  const go = (p: SettingsPageDef, find?: string | null) => {
    setQ('');
    navigate(`/settings/${p.path}${find ? `?finn=${encodeURIComponent(find)}` : ''}`);
  };
  const items = (g: GroupId) => PAGES.filter((p) => p.group === g && !p.section).map((p) => <SideLink key={p.path} p={p} active={current?.path === p.path} />);
  const [sections, expand] = useState<Record<string,boolean>>({});
  useEffect(() => {
    const section=current?.section;
    if(section) expand(old=>({...old,[section]:true}));
  },[current?.path]);
  const serverSections = SERVER_SECTIONS.map((sec) => (
    <div key={sec} className="set-sub" role="group" aria-label={sec}>
      <button className="set-sub__head" aria-expanded={sections[sec] ?? current?.section === sec} onClick={()=>expand(old=>({...old,[sec]:!(old[sec] ?? current?.section === sec)}))}>{sec}<AIcon name="chevronDown" size={15}/></button>
      {(sections[sec] ?? current?.section === sec) && PAGES.filter((p) => p.group === 'server' && p.section === sec).map((p) => (
        <SideLink key={p.path} p={p} active={current?.path === p.path} />
      ))}
    </div>
  ));

  return (
    <nav className="set-side" aria-label="Innstillinger" ref={nav}>
      <div className="set-search" role="search">
        <AIcon name="search" size={15} />
        <input
          ref={input}
          type="search"
          placeholder="Søk i innstillinger"
          aria-label="Søk i innstillinger"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && hits[0]) go(hits[0].page, hits[0].match);
            if (e.key === 'Escape') setQ('');
          }}
        />
      </div>
      {q ? (
        <div className="set-results">
          {hits.length === 0 && <div className="set-results__none">Ingen treff</div>}
          {hits.map((h) => (
            <button key={h.page.path + (h.match ?? '')} className="set-link" onClick={() => go(h.page, h.match)}>
              <PageTile page={h.page} />
              <span>
                {h.page.label}
                <small>{h.match ?? [GROUP_LABEL[h.page.group], h.page.section].filter(Boolean).join(' › ')}</small>
              </span>
            </button>
          ))}
        </div>
      ) : (
        <>
          <div className="set-group">
            <div className="set-group__head set-group__head--user">
              <UserAvatar user={user} small />
              <span>{user?.displayName || user?.username}</span>
            </div>
            {items('user')}
          </div>
          <div className="set-group">
            <div className="set-group__head">Denne nettleseren</div>
            {items('web')}
          </div>
          {user?.isAdmin && (
            <>
              <div className="set-group">
                <button
                  type="button"
                  className="set-group__head set-group__head--btn"
                  aria-expanded={serverOpen}
                  onClick={() =>
                    setServerOpen((o) => {
                      writeLocal('skjold.settings.serverOpen', !o);
                      return !o;
                    })
                  }
                >
                  <Dot tone={sys ? (engineBad ? 'red' : 'green') : undefined} />
                  <span>{system?.name ?? 'Server'}</span>
                  <AIcon name="chevronDown" size={14} className="set-group__chev" />
                </button>
                {serverOpen && (
                  <>
                    {items('server')}
                    {serverSections}
                  </>
                )}
              </div>
              <div className="set-group">
                <div className="set-group__head">Serverstatus</div>
                {items('status')}
              </div>
            </>
          )}
        </>
      )}
    </nav>
  );
}


function SideLink({ p, active }: { p: SettingsPageDef; active: boolean }) {
  return (
    <Link to={`/settings/${p.path}`} className={`set-link ${active ? 'is-active' : ''}`} aria-current={active ? 'page' : undefined} data-nav>
      <PageTile page={p} />
      <span>{p.label}</span>
      <AIcon name="chevron" size={14} className="set-link__chev" />
    </Link>
  );
}
