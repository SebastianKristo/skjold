import { SetupEntry } from './pages/SetupEntry';
import { lazy, Suspense, useEffect, useState } from 'react';
import { CrashBoundary } from './components/CrashBoundary';
import { BrowserRouter, Navigate, Link, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './auth/AuthContext';
import { AppShell } from './components/AppShell';
import { EmptyState, PageLoader } from './components/Feedback';
import { LaunchSplash } from './components/LaunchSplash';
import { ToastProvider } from './components/Toast';
import { AppAuthPage, AuthCallbackPage, LoginPage, SetupPage, UnreachablePage } from './pages/AuthPages';
import { AppHandoffPage, wantsHandoff } from './pages/AppHandoffPage';
import { DetailPage } from './pages/detail/DetailPage';
import { HomePage } from './pages/HomePage';
import { LibraryPage, LibraryRoute } from './pages/LibraryPage';
import { CollectionPage, CollectionsPage } from './pages/CollectionsPages';
import { SearchPage } from './pages/SearchPage';
import { installSpatialNav } from './utils/spatialNav';
import { ProfilesProvider } from './components/ProfilePicker';
import { AdminRedirect } from './pages/settings/redirects';
import { PlayerHostProvider, PlayerHostView, PlayRoute } from './player/PlayerHost';

// Heavier, less frequently used screens are split out (player pulls in hls.js on demand).
import Remote, {RemoteProvider} from './player/Remote'
const LibraryTools = lazy(()=>import('./libraryTools/LibraryTools'));
const KinoPage = lazy(() => import('./kino/Live'));
const PartyPage = lazy(() => import('./pages/PartyPage').then((m) => ({ default: m.PartyPage })));
const SettingsPage = lazy(() => import('./pages/settings/SettingsPage').then((m) => ({ default: m.SettingsPage })));
const LiveTvPage = lazy(() => import('./pages/LiveTvPage').then((m) => ({ default: m.LiveTvPage })));
const LivePlayerPage = lazy(() => import('./player/LivePlayer').then((m) => ({ default: m.LivePlayerPage })));
const FreeFilmsPage = lazy(() => import('./pages/FreeFilmsPages').then((m) => ({ default: m.FreeFilmsPage })));
const FreeDetailPage = lazy(() => import('./pages/FreeFilmsPages').then((m) => ({ default: m.FreeDetailPage })));
const FreePlayerPage = lazy(() => import('./pages/FreeFilmsPages').then((m) => ({ default: m.FreePlayerPage })));
// Sider som sjelden er den første du åpner, lastes også først når de trengs (mindre å laste ned ved oppstart).
const LinkDevicePage = lazy(() => import('./pages/LinkDevicePage').then((m) => ({ default: m.LinkDevicePage })));
const DownloadsPage = lazy(() => import('./pages/DownloadsPage').then((m) => ({ default: m.DownloadsPage })));
const ForYouPage = lazy(() => import('./pages/DiscoverPages').then((m) => ({ default: m.ForYouPage })));
const FavoritesPage = lazy(() => import('./pages/DiscoverPages').then((m) => ({ default: m.FavoritesPage })));
const PersonPage = lazy(() => import('./pages/PersonPage').then((m) => ({ default: m.PersonPage })));
const CalendarPage = lazy(() => import('./pages/CalendarPage').then((m) => ({ default: m.CalendarPage })));
const ArrSearchPage = lazy(() => import('./pages/ArrSearchPage').then((m) => ({ default: m.ArrSearchPage })));
const ServerSetupWizard = lazy(() => import('./pages/ServerSetupWizard').then((m) => ({ default: m.ServerSetupWizard })));
const SubtitleEditorPage = lazy(() => import('./pages/SubtitleEditorPage').then((m) => ({ default: m.SubtitleEditorPage })));

const Invite=lazy(()=>import('./pages/settings/MediaPlus').then(m=>({default:m.Invite})));
function Gate() {
  const { status, user } = useAuth();
  const { pathname, search } = useLocation();
  const [inBrowser, setInBrowser] = useState(false);
  useEffect(() => installSpatialNav(), []);

  if (status === 'loading') return <PageLoader />;
  if (status === 'unreachable') return <UnreachablePage />;
  // Browser sign-in for apps and the return from «Logg inn med Skjold» work signed in or not.
  if (pathname === '/auth/app') return <AppAuthPage />;
  if (pathname === '/auth/callback') return <AuthCallbackPage />;
  // QR-koden fra en TV skannet med kameraet på mobilen: tilby å godkjenne i appen (innlogget eller ikke).
  const handoff = inBrowser ? null : wantsHandoff(pathname, search);
  if (handoff) return <AppHandoffPage code={handoff.code} platform={handoff.platform} onContinue={() => setInBrowser(true)} />;
  if (status === 'setup') return <SetupPage />;
  if (status === 'login' && /^#invitasjon=[a-f0-9]{64}$/.test(location.hash)) return <Suspense fallback={<PageLoader />}><Invite /></Suspense>;
  if (status === 'login') return <LoginPage />;

  return (
    <PlayerHostProvider><RemoteProvider>
    <CrashBoundary resetKey={pathname}>
    <Suspense fallback={<PageLoader />}>
      <Routes>
        <Route path="/kino" element={<KinoPage />} />
        <Route path="/play/:id" element={<PlayRoute />} />
        <Route path="/tv/play/:channelId" element={<LivePlayerPage />} />
        <Route path="/gratis/:source/:id/spill" element={<FreePlayerPage />} />
        <Route path="/admin/*" element={<AdminRedirect />} />
        <Route path="/oppsett" element={user?.isAdmin ? <ServerSetupWizard /> : <Navigate to="/" replace />} />
        <Route element={<SetupEntry key={user?.id} />}>
          <Route element={<AppShell />}>
            <Route index element={<HomePage />} />
          </Route>
        </Route>
        <Route element={<AppShell />}>
          <Route path="movies" element={<LibraryPage key="movie" kind="movie" />} />
          <Route path="shows" element={<LibraryPage key="show" kind="show" />} />
          <Route path="library/:id" element={<LibraryRoute />} />
          <Route path="discover" element={<ForYouPage />} />
          <Route path="favorites" element={<FavoritesPage />} />
          <Route path="collections" element={<CollectionsPage />} />
          <Route path="collections/:id" element={<CollectionPage />} />
          <Route path="fjernkontroll" element={<Remote/>}/>
          <Route path="verktoy" element={<LibraryTools />} />
          <Route path="search" element={<SearchPage />} />
          <Route path="downloads" element={<DownloadsPage />} />
          <Route path="calendar" element={<CalendarPage />} />
          <Route path="tv/egne" element={<LiveTvPage />} />
          <Route path="tv" element={<LiveTvPage />} />
          <Route path="tv/guide" element={<LiveTvPage />} />
          <Route path="tv/opptak" element={<LiveTvPage />} />
          <Route path="request" element={<ArrSearchPage />} />
          <Route path="gratis" element={<FreeFilmsPage />} />
          <Route path="gratis/:source/:id" element={<FreeDetailPage />} />
          <Route path="settings/*" element={<SettingsPage />} />
          <Route path="link" element={<LinkDevicePage />} />
          <Route path="se-sammen" element={<PartyPage />} />
          <Route path="se-sammen/:code" element={<PartyPage />} />
          <Route path="item/:id" element={<DetailPage />} />
          <Route path="person/:id" element={<PersonPage />} />
          <Route path="subtitles/:id/edit" element={<SubtitleEditorPage />} />
          <Route
            path="*"
            element={
              <div className="page page--padded-top">
                <EmptyState icon="info" title="Siden finnes ikke" action={<Link to="/" className="btn btn--primary" data-nav>Til forsiden</Link>} />
              </div>
            }
          />
        </Route>
      </Routes>
    </Suspense>
    </CrashBoundary>
    {/* Full screen on /play/:id, the mini player everywhere else (survives navigation) */}
    <PlayerHostView />
    </RemoteProvider></PlayerHostProvider>
  );
}

/** «Vifte» ved sideinnlasting; tones over i appen når innloggingsstatusen er kjent. Ikke i nettleserinnloggingen for apper. */
function Splash() {
  const { status } = useAuth();
  const { pathname } = useLocation();
  const [skip] = useState(() => pathname.startsWith('/auth/'));
  return <LaunchSplash ready={status !== 'loading'} skip={skip} />;
}

export function App() {
  return (
    <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <AuthProvider>
        <ToastProvider>
          <ProfilesProvider>
            <Gate />
            <Splash />
          </ProfilesProvider>
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
