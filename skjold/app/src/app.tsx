import { SetupWizard } from './screens/setupwiz';
import { signal } from '@preact/signals';
// Skall: telefon (App v2) under 900 px eller i Capacitor, ellers PC (S1 Web v3).
import { t as tr } from './i18n';
import { WhatsNewSheet, checkWhatsNew } from './screens/programs';
import { useEffect, useState } from 'preact/hooks';
import { App as CapApp } from '@capacitor/app';
import { isNative, isRelayBase, hostLabel, utenEnhet, PRODUCT_HW, PRODUCT_LABEL } from './lib/api';
import { aktivEnhet, hjemState, stedId, steder, visSted } from './lib/hjem';
import { lyMaal } from './lib/lytarget';
import { StedPicker } from './screens/hjem';
import { atRoot, closeFull, deviceName, fullPlayer, go, lastError, mode, online, product, queueOpen, route, srcOpen, status, toast, type Page } from './lib/store';
import { Welcome } from './screens/welcome';
import { HomePhone, MiniPhone, FullSheet, RoomsPhone, useRooms, switchRoom } from './screens/phone';
import { PowerMenu } from './screens/powermenu';
import { DeskHome, DeskLibrary, DeskPlayer, DeskRadio } from './screens/desk';
import { kobleTilMusikkWeb, LibraryPage, libBack, libTitle, libUi } from './screens/library';
import { MusikkBla } from './components/musikkbla';
import { ob, obBack } from './screens/onboard';
import { CAT_ALIAS, ICONS } from './lib/settings';
import { MENY, settVises, skjult, vises } from './lib/meny';
import { swLibs } from './lib/subwave';
import { Boundary } from './components/boundary';
import { cats } from './screens/settings';
import { Icon, PRODUCT_ICON, Slider } from './components/ui';
import { EqPage } from './screens/pages';
import { RadioPage } from './screens/radio';
import { GroupsPage, SpeakerButton } from './screens/groups';
import { KassettPage } from './screens/kassett';
import { VinylPage } from './screens/vinyl';
import { AbsPage, QhistPage, QuizPage } from './screens/lyd';
import { IntegrationsPage, PluginsPage, intCount, plugCount } from './screens/integ';
import { MaPage } from './screens/ma';
import { PodPanel } from './screens/podcasts';
import { SettingsPage, CategoryDetail } from './screens/settings';
import { DoorbellOverlay, TalkButton } from './screens/features';
import { Transport, artFor, nowTitle, subLine, visStatus, volum } from './screens/player';
import { openFull } from './lib/store';
import { FindDevice, Setup } from './screens/onboard';
import { RostSetup, rostBack } from './screens/rostsetup';
import { EnhetWifi, enhetWifiBack } from './screens/enhetwifi';
import { showToast, settings } from './lib/store';
import { canSelfUpdate, fetchLatestAppRelease, installedAppVersion, isNewer } from './lib/appUpdate';
import { GodkjennInnlogging } from './screens/godkjenn';
import { LyrionPage } from './screens/lyrion';
import { KontoAvatar } from './screens/kontokort';

function useWide(): boolean {
  const q = '(min-width: 900px)';
  const [w, setW] = useState(() => !isNative && window.matchMedia(q).matches);
  useEffect(() => {
    if (isNative) return;
    const m = window.matchMedia(q); const f = () => setW(m.matches);
    m.addEventListener('change', f); return () => m.removeEventListener('change', f);
  }, []);
  return w;
}

export function App() {
  const wide = useWide();
  useEffect(() => {   // Android tilbakeknapp/-sveip: ett nivå opp i appen, avslutt bare fra Hjem
    if (!isNative) return;
    const h = CapApp.addListener('backButton', () => {
      if (mode.value === 'rost') { rostBack(); return; }
      if (mode.value === 'enhetwifi') { enhetWifiBack(); return; }
      if (mode.value === 'lyrion') { void CapApp.minimizeApp(); return; }
      if (mode.value !== 'app') { if (!obBack()) void CapApp.minimizeApp(); return; }
      if (route.value.page === 'lib' && !fullPlayer.value && libBack()) return;
      if (atRoot()) void CapApp.minimizeApp(); else if (fullPlayer.value) closeFull(); else window.history.back();
    });
    return () => { void h.then((x) => x.remove()); };
  }, []);
  useEffect(() => {   // Android: si fra én gang per oppstart hvis det finnes en nyere app på GitHub
    if (!canSelfUpdate) return;
    void (async () => {
      try {
        const [cur, rel] = await Promise.all([installedAppVersion(), fetchLatestAppRelease(settings.value.updChannel === 1)]);
        if (rel && isNewer(rel, cur)) showToast(`Ny app-versjon ${rel.version} – Innstillinger › Oppdatering`, 6000);
      } catch { /* offline – ikke noe å si fra om */ }
    })();
  }, []);
  useEffect(() => { if (mode.value === 'app') void checkWhatsNew(); }, [mode.value]);
  let body;
  if (mode.value === 'welcome') body = <Welcome />;
  else if (mode.value === 'find') body = <FindDevice />;
  else if (mode.value === 'setup') body = <Setup />;
  else if (mode.value === 'rost') body = <RostSetup />;
  else if (mode.value === 'enhetwifi') body = <EnhetWifi />;
  else if (mode.value === 'lyrion') body = <div style="min-height:100vh;background:#0b0b0c;color:#f2f2ee"><LyrionPage frittstaende /></div>;
  else body = wide ? <Desktop /> : <Phone />;
  return <>{body}<DoorbellOverlay /><GodkjennInnlogging /><WhatsNewSheet /><SetupWizard />{toast.value && <div class="toast fade" role="status">{toast.value}</div>}</>;
}

function Offline() {
  // Les signalene først, så banneret tegnes på nytt når en enhet blir valgt (adressen ligger ikke i et signal)
  const paNett = online.value; void aktivEnhet.value;
  if (utenEnhet()) {
    // Fjernstyringen på hjem.skjold-lab.com/lyd/ før en enhet er valgt: ikke en feil, bare ingenting å styre ennå
    const st = hjemState.value;
    if (st === 'ukjent' || st === 'laster' || st === 'login') return null;
    const tekst = !steder.value.length ? 'Ingen Skjold-hjem på kontoen ennå. Lag et hjem og koble til en enhet.'
      : stedId.value ? 'Ingen Skjold-enhet i dette hjemmet ennå. Koble til en under Rom.' : 'Velg et hjem under Rom for å styre høyttalerne.';
    return (
      <div class="banner warn" data-testid="uten-enhet">
        <span>{tekst}</span>
        <a class="btn sm" href="/">Skjold Cloud</a>
      </div>
    );
  }
  if (paNett) return null;
  return (
    <div class="banner bad" data-testid="offline">
      <span>Får ikke kontakt med {hostLabel()}{lastError.value ? ' (' + lastError.value + ')' : ''}.</span>
      {isNative && <button class="btn sm" onClick={() => { mode.value = 'find'; }}>Finn Skjold</button>}
    </div>
  );
}

const TAB_ICON: Record<string, preact.JSX.Element> = {
  home: <path d="M3 11l9-7 9 7M5 10v10h5v-6h4v6h5V10" />,
  eq: <><path d="M5 4v6M5 14v6M12 4v3M12 11v9M19 4v9M19 17v3" /><circle cx="5" cy="12" r="2" /><circle cx="12" cy="9" r="2" /><circle cx="19" cy="15" r="2" /></>,
  rooms: <path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z" />,
  settings: <><circle cx="12" cy="12" r="3" /><path d={(ICONS.settings ?? '').replace(/^M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z/, '')} /></>
};
const TABS: [Page, string][] = [['home', 'Hjem'], ['eq', 'Lyd'], ['rooms', 'Rom'], ['settings', 'Innstillinger']];

const TITLES: Record<Page, string> = { home: 'Hjem', play: 'Spiller', eq: 'Lyd', radio: 'Radio', rooms: 'Ditt system', settings: 'Innstillinger', lib: 'Bibliotek', grp: 'Grupper og surround', int: 'Integrasjoner', plug: 'Plugins', ma: 'Music Assistant', lms: 'Lyrion', kass: 'Kassetter', vinyl: 'Platesamling', quiz: 'Sanglek', abs: 'Lydbøker', qhist: 'Køhistorikk' };

function Phone() {
  const s = status.value, r = route.value;
  const page = r.page;
  useEffect(() => { if (page === 'play') { go('home'); openFull(); } }, [page]);
  useEffect(() => { if (!fullPlayer.value) { queueOpen.value = false; srcOpen.value = false; } }, [fullPlayer.value]);
  const cat = page === 'settings' ? cats.value.find((c) => c.id === (r.cat ? CAT_ALIAS[r.cat] ?? r.cat : r.cat)) : undefined;
  const tabOf = page === 'radio' || page === 'play' || page === 'lib' || page === 'quiz' || page === 'abs' || page === 'qhist' ? 'home' : page === 'grp' ? 'rooms' : page === 'int' || page === 'plug' || page === 'kass' || page === 'vinyl' ? 'settings' : page === 'ma' || page === 'lms' ? 'home' : page;
  const title = cat ? cat.n : page === 'lib' ? libTitle() : tr(TITLES[page]);
  return (
    <div class="phone">
      {page !== 'home' && <div class="top">{page === 'rooms' && visSted() ? <StedPicker big /> : <span class="title">{title}</span>}</div>}
      <div class="scroll" key={page + (r.cat ?? '')}>
        <Offline />
        <Boundary key={page + (r.cat ?? '')}>
        {page === 'home' && <HomePhone />}
        {page === 'eq' && <EqPage />}
        {page === 'radio' && <RadioTabs phone />}
        {page === 'rooms' && <RoomsPhone />}
        {page === 'settings' && <SettingsPage />}
        {/* YouTube Music er innebygd i Skjold (/api/ytm/*), så biblioteket brukes også når Music Assistant er satt opp */}
        {page === 'lib' && <LibraryPage />}
        {page === 'ma' && <MaPage />}
        {page === 'lms' && <LyrionPage />}
        {page === 'grp' && <GroupsPage />}
        {page === 'int' && <IntegrationsPage />}
        {page === 'kass' && <KassettPage />}
        {page === 'vinyl' && <VinylPage />}
        {page === 'quiz' && <QuizPage />}
        {page === 'abs' && <AbsPage />}
        {page === 'qhist' && <QhistPage />}
        {page === 'plug' && <PluginsPage />}
        </Boundary>
      </div>
      {s && !fullPlayer.value && <MiniPhone />}
      <nav class="tabs">
        {TABS.map(([id, n]) => (
          <button key={id} class={'tab' + (tabOf === id ? ' on' : '')} onClick={() => go(id)}>
            <span class="pill"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">{TAB_ICON[id]}</svg></span>{tr(n)}
          </button>
        ))}
      </nav>
      {fullPlayer.value && <Boundary liten><FullSheet /></Boundary>}
    </div>
  );
}

/** Styr appen i samme tilstander som designfilen (window.__skjoldApp.setState) – brukes til skjermbilder mot fasit. */
interface DesignState { welcome?: boolean; mode?: string; ob?: number; scan?: boolean; net?: number | 'man'; ssid?: string; roomCustom?: boolean; room?: string; tab?: number; sub?: string; lib?: string; libTab?: number; full?: boolean; queueOpen?: boolean; setCat?: number | string }
(window as unknown as { __skjoldApp: unknown }).__skjoldApp = {
  setState(d: DesignState) {
    if (d.welcome) { mode.value = 'welcome'; return; }
    if (d.mode === 'onboard') {
      const n = d.ob ?? 0;
      ob.qr.value = !!d.scan; if (d.net !== undefined) ob.net.value = d.net; if (d.ssid !== undefined) ob.ssid.value = d.ssid;
      if (d.roomCustom !== undefined) ob.custom.value = d.roomCustom; if (d.room !== undefined) ob.room.value = d.room;
      if (n === 0) mode.value = 'find'; else { ob.step.value = n; mode.value = 'setup'; }
      return;
    }
    mode.value = 'app';
    const t = d.tab ?? 0;
    if (t === 0 && d.sub === 'radio') route.value = { page: 'radio' };
    else if (t === 0 && d.sub === 'lib') { route.value = { page: 'lib', cat: d.lib === 'ytm' ? 'ytm' : 'nd' }; libUi.tab.value = d.libTab ?? 0; libUi.pl.value = null; }
    else if (t === 3) { const c = d.setCat === 'RADIO' ? 'radio' : typeof d.setCat === 'number' && d.setCat >= 0 ? cats.value[d.setCat]?.id : undefined; route.value = c ? { page: 'settings', cat: c } : { page: 'settings' }; }
    else route.value = { page: (['home', 'eq', 'rooms', 'settings'] as Page[])[t] ?? 'home' };
    fullPlayer.value = !!d.full; queueOpen.value = !!d.queueOpen;
  }
};

const NAV: [Page, string][] = [['home', 'Hjem'], ['play', 'Spiller'], ['radio', 'Radio'], ['eq', 'Equalizer']];
const SETUP_NAV: ['grp' | 'int' | 'plug' | 'set', string][] = [['grp', 'Grupper og surround'], ['int', 'Integrasjoner'], ['plug', 'Plugins'], ['set', 'Innstillinger']];
const NICON: Record<string, string> = { musikk: 'M12 3l8 3v6c0 4.5-3.4 7.8-8 9-4.6-1.2-8-4.5-8-9V6zM10 9v6l5-3z', lms: 'M3 7h18v12H3zM6 10h7v5H6zM17.5 12.5a1.5 1.5 0 1 0 0 .01M8 4l4 3 4-3', ma: 'M4 6h16M4 12h10M4 18h7M17 14v6M14 17h6', ytm: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM10 8.5v7l6-3.5z', nd: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z', int: 'M9 3v5M15 3v5M7 8h10v4a5 5 0 0 1-10 0zM12 17v4', plug: 'M10 4a2 2 0 1 1 4 0v2h4v4h-2a2 2 0 1 0 0 4h2v4h-4v-2a2 2 0 1 0-4 0v2H6v-4h2a2 2 0 1 0 0-4H6V6h4z', set: 'M12 15a3 3 0 1 0 0-6a3 3 0 1 0 0 6M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z', grp: 'M4 7h6v10H4zM14 7h6v10h-6zM10 12h4', tjenester: 'M9 18V5l12-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM21 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z', lib: 'M9 18V5l12-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM21 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z', home: 'M4 11l8-7 8 7v9H4zM10 20v-5h4v5', play: 'M8 5v14l11-7z', eq: 'M5 4v6M5 14v6M12 4v3M12 11v9M19 4v9M19 17v3M3 12h4M10 9h4M17 15h4', radio: 'M4 9h16v11H4zM8 9l9-5M8 14.5h.01M14 13h4M14 16h4', lyd: 'M4 9h3l5-4v14l-5-4H4zM16 9a4 4 0 0 1 0 6M19 6a8 8 0 0 1 0 12', tilkobling: 'M7 7l10 10-5 5V2l5 5L7 17', stemme: 'M12 3a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5 11a7 7 0 0 0 14 0M12 18v3', skjerm: 'M3 5h18v12H3zM8 21h8M12 17v4', strom: 'M12 3v8M6.3 6.6a8 8 0 1 0 11.4 0', oppdatering: 'M12 4v11M7 10l5 5 5-5M5 20h14', system: 'M12 8v4M12 16h.01M12 3l9 4v6c0 5-4 8-9 9-5-1-9-4-9-9V7z' };
const PAGE_SUB: Partial<Record<Page, string>> = { ma: 'TIDAL, Qobuz, Deezer, Spotify, YouTube Music, Plex, Jellyfin og podkaster i ett bibliotek', radio: 'Norske kanaler og over 50 000 fra hele verden', eq: 'Egen profil per inngang og for hodetelefoner', grp: 'Spill i flere rom samtidig, eller sett opp surround med flere Skjold', int: 'Musikktjenester og smarthjem. Velg en for å se innstillingene', plug: 'Utvidelser for Lyrion og Skjold. Gjelder hele systemet', lms: 'Fjernkontroll for alle Lyrion- og Squeezebox-spillere' };

const RCOL_KEY = 'skjold-rcol', RAIL_KEY = 'skjold-rail';
function readRail(): boolean { try { return localStorage.getItem(RAIL_KEY) === '1'; } catch { return false; } }
function readRcol(): boolean { try { return localStorage.getItem(RCOL_KEY) !== '0'; } catch { return true; } }

/** «Tilpass menyen»: slå av og på musikktjenester og sider i sidemenyen (lagres på Skjold, gjelder alle skjermer). */
function TilpassMeny({ vis }: { vis: boolean }) {
  const [åpen, setÅpen] = useState(false);
  const har = (id: string) => id !== 'sw' || swLibs().length > 0;
  return (
    <div style={{ position: 'relative' }}>
      <button class="rb" onClick={() => setÅpen(!åpen)} aria-expanded={åpen} aria-label="Tilpass menyen" title="Tilpass menyen">
        <Icon d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0M16 4v4M10 10v4M18 16v4" size={18} sw={1.7} />
        {vis && <span class="rl">Tilpass menyen</span>}
        {!vis && <span class="tip">Tilpass menyen</span>}
      </button>
      {åpen && (
        <div role="dialog" aria-label="Tilpass menyen" style={{ position: 'fixed', left: vis ? '240px' : '76px', bottom: '96px', zIndex: 60, width: '260px', padding: '10px', borderRadius: '14px', border: '1px solid #2e2e30', background: '#141415', boxShadow: '0 18px 40px rgba(0,0,0,.5)' }}>
          <div style={{ fontSize: '12px', color: '#8b8b86', padding: '4px 6px 8px' }}>Vis i menyen og blant kildene. Gjelder appen og nettleseren på alle enhetene.</div>
          {MENY.filter(([id]) => har(id)).map(([id, n]) => (
            <label key={id} style={{ display: 'flex', alignItems: 'center', gap: '10px', height: '40px', padding: '0 6px', borderRadius: '8px', cursor: 'pointer', fontSize: '14px', color: '#f2f2ee' }}>
              <input type="checkbox" checked={!skjult(id)} onChange={(e) => settVises(id, (e.currentTarget as HTMLInputElement).checked)} style={{ width: '18px', height: '18px', accentColor: '#d9a441' }} />
              <span style={{ flex: 1 }}>{n}</span>
              {!skjult(id) && !vises(id) && <span style={{ fontSize: '11px', color: '#8b8b86' }}>slått av</span>}
            </label>
          ))}
          <button class="btn" onClick={() => { setÅpen(false); go('int'); }} style={{ width: '100%', marginTop: '6px' }}>Slå av og på i Integrasjoner</button>
        </div>
      )}
    </div>
  );
}

/** PC-skall: ikonskinne (64 px) · innhold · romkolonne som kan skjules · kontrollstripe nederst. */
function Desktop() {
  const s = status.value, r = route.value, p = product.value;
  const vs = visStatus.value, t = nowTitle(vs);
  const cat = r.page === 'settings' ? cats.value.find((c) => c.id === (r.cat ? CAT_ALIAS[r.cat] ?? r.cat : r.cat)) : undefined;
  const title = cat ? cat.n : r.page === 'lib' ? libTitle() : tr(TITLES[r.page]);
  const st0 = settings.value;
  const libs: [string, string][] = [['musikk', 'Skjold Musikk'], ['ytm', 'YouTube Music'], ['nd', 'Navidrome']];
  const [rcol, setRcol] = useState(readRcol);
  const [railx, setRailx] = useState(readRail);
  const toggleRail = () => { const v = !railx; setRailx(v); try { localStorage.setItem(RAIL_KEY, v ? '1' : '0'); } catch { /* ignore */ } };
  const toggleRcol = () => { const v = !rcol; setRcol(v); try { localStorage.setItem(RCOL_KEY, v ? '1' : '0'); } catch { /* ignore */ } };
  // Hjem har «Ditt system» som egen flis; biblioteker og oppsettsider trenger hele bredden.
  const noRcol = r.page === 'home' || r.page === 'play' || r.page === 'radio' || r.page === 'lib' || r.page === 'grp' || r.page === 'int' || r.page === 'plug' || r.page === 'ma' || r.page === 'lms' || r.page === 'kass' || r.page === 'vinyl' || r.page === 'quiz' || r.page === 'abs' || r.page === 'qhist';
  const showRcol = rcol && !noRcol;
  const air = s?.input === 'airplay' && s.airplay_device ? 'Fra ' + s.airplay_device : '';
  const rb = (key: string, label0: string, on: boolean, onClick: () => void, badge = 0) => { const label = tr(label0); return (
    <button key={key} class={'rb' + (on ? ' on' : '')} onClick={onClick} aria-label={label} aria-current={on ? 'page' : undefined}>
      <Icon d={NICON[key] ?? ''} size={20} sw={1.6} />
      {railx && <span class="rl">{label}</span>}
      {badge > 0 && <sup>{badge}</sup>}
      {!railx && <span class="tip">{label}</span>}
    </button>
  ); };
  return (
    <div class={'desktop dk2' + (showRcol ? '' : ' norc') + (railx ? ' railx' : '')}>
      <aside class="rail" aria-label="Meny">
        <div class="rlogo" aria-label="Skjold Lab"><span class="bars" aria-hidden="true">{[12, 18, 23, 18, 12].map((h, i) => <i key={i} class={i === 2 ? 'g' : ''} style={{ height: h + 'px' }} />)}</span>{railx && <span class="nm">SKJOLD <b>LAB</b></span>}</div>
        <span class="rhead">{tr("LYTT")}</span>
        {NAV.filter(([id]) => id !== 'eq' && vises(id)).map(([id, n]) => rb(id, n, r.page === id, () => go(id)))}
        {libs.filter(([id]) => vises(id)).map(([id, n]) => rb(id, n, r.page === 'lib' && r.cat === id, () => go('lib', id)))}
        {vises('ma') && rb('ma', 'Music Assistant', r.page === 'ma', () => go('ma'))}
        {vises('lms') && status.value?.lyrion && rb('lms', 'Lyrion', r.page === 'lms', () => go('lms'))}
        {vises('eq') && rb('eq', 'Equalizer', r.page === 'eq', () => go('eq'))}
        <hr />
        <span class="rhead">{tr("OPPSETT")}</span>
        {SETUP_NAV.map(([id, n]) => rb(id, n, id === 'set' ? r.page === 'settings' : r.page === id, () => go(id === 'set' ? 'settings' : id), id === 'int' ? intCount(st0) : id === 'plug' ? plugCount() : 0))}
        <TilpassMeny vis={railx} />
        <button class="rb rexp" onClick={toggleRail} aria-expanded={railx} aria-label={railx ? 'Skjul navn' : 'Vis navn'} title={railx ? 'Skjul navn' : 'Vis navn'}>
          <Icon d={railx ? 'M15 6l-6 6 6 6' : 'M9 6l6 6-6 6'} size={18} sw={1.8} />
          {railx && <span class="rl">Skjul navn</span>}
        </button>
      </aside>
      <div class="dk-main">
        <header class="hdr">
          <div class="row" style={{ minWidth: 0, gap: '14px' }}>
            <div class="col" style={{ minWidth: 0 }}>
              <span class="row" style={{ gap: '10px', position: 'relative', flexWrap: 'wrap' }}><PlayerPicker /><StedPicker /><TalkButton compact /></span>
              <span class="sub ellip">{PRODUCT_HW[p]}{s?.version ? ' · v' + s.version : ''}</span>
            </div>
          </div>
          <div class="row gap10">
            <span class="link-pill"><i style={{ background: online.value ? 'var(--green)' : 'var(--red)' }} />{online.value ? (s?.power ? 'På' : 'Standby') : 'Frakoblet'}</span>
            {!noRcol && <button class={'rc-toggle' + (rcol ? ' on' : '')} onClick={toggleRcol} aria-pressed={rcol} title={rcol ? 'Skjul rom' : 'Vis rom'}><Icon d="M4 5h16v14H4zM15 5v14" size={18} sw={1.6} /><span>Rom</span></button>}
            <PowerMenu s={s} />
            <KontoAvatar px={40} />
          </div>
        </header>
        <Offline />
        <main class="main">
          {r.page !== 'home' && r.page !== 'play' && <div class="pgh"><h1>{title}</h1>{cat ? <span class="sub">Endringer lagres på forsterkeren med en gang</span> : PAGE_SUB[r.page] ? <span class="sub">{PAGE_SUB[r.page]}</span> : null}</div>}
          <Boundary key={r.page + (r.cat ?? '')}>
          {r.page === 'home' && <DeskHome />}
          {r.page === 'play' && <DeskPlayer />}
          {r.page === 'radio' && <RadioTabs />}
          {r.page === 'ma' && <MaPage />}
          {r.page === 'lms' && <LyrionPage />}
          {r.page === 'rooms' && <RoomsPhone wide />}
          {r.page === 'lib' && (r.cat === 'musikk' ? <MusikkBla kobleTil={kobleTilMusikkWeb} /> : r.cat === 'sw' ? <LibraryPage /> : <DeskLibrary key={r.cat} lib={r.cat === 'ytm' ? 'ytm' : 'nd'} />)}
          {r.page === 'grp' && <GroupsPage />}
          {r.page === 'int' && <IntegrationsPage />}
          {r.page === 'kass' && <KassettPage />}
          {r.page === 'vinyl' && <VinylPage />}
          {r.page === 'quiz' && <QuizPage />}
          {r.page === 'abs' && <AbsPage />}
          {r.page === 'qhist' && <QhistPage />}
          {r.page === 'plug' && <PluginsPage />}
          {r.page === 'eq' && <EqPage />}
          {r.page === 'settings' && (cat ? <CategoryDetail cat={cat} wide /> : <SettingsPage wide />)}
          </Boundary>
        </main>
      </div>
      {showRcol && <aside class="rcol" aria-label="Ditt system">
        <div class="row between"><span style={{ fontSize: '17px', fontWeight: 600 }}>Ditt system</span><button class="rc-x" onClick={toggleRcol} aria-label="Skjul romkolonnen"><Icon d="M6 6l12 12M18 6L6 18" size={16} sw={1.8} /></button></div>
        <RoomsPhone wide />
        {s?.overtemp && <div class="banner bad"><span>Forsterkeren er for varm</span></div>}
        {s?.warm && !s?.overtemp && <div class="banner warn"><span>Enheten er varm. Volumet holdes på maks 75 til den har kjølt seg ned.</span></div>}
      </aside>}
      <div class="strip">
        <button class="np" onClick={() => go('play')}><div class="cover" style={{ background: artFor(vs).bg }} /><div class="col" style={{ minWidth: 0, gap: '2px' }}><span class="mono ellip" style={{ fontSize: '10px', color: '#8b8b86', letterSpacing: '.12em' }}>{(lyMaal.value?.name || deviceName.value).toUpperCase()}</span><span class="ellip" style={{ fontSize: '15px', fontWeight: 600 }}>{t.title}</span><span class="ellip muted" style={{ fontSize: '12.5px' }}>{air || subLine(t)}</span></div></button>
        <Transport s={vs} />
        <div class="sr"><SpeakerButton /><div class="vol"><Icon d="M4 9h3l5-4v14l-5-4H4zM16 9a4 4 0 0 1 0 6" size={18} sw={1.7} /><Slider value={vs?.volume ?? 0} label="Volum" onCommit={volum} /><span class="num">{vs?.volume ?? 0}</span></div></div>
      </div>
    </div>
  );
}

/** Web v3: velg spiller i toppen (samme side styrer alle enhetene appen kjenner). */
function PlayerPicker() {
  const [open, setOpen] = useState(false);
  const rooms = useRooms();
  return (
    <>
      <button onClick={() => setOpen(!open)} aria-label="Velg spiller" style="display:flex;align-items:center;gap:6px;border:none;background:none;padding:0;cursor:pointer;font-weight:600;font-size:17px;color:#f2f2ee">{deviceName.value}<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#8b8b86" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6" /></svg></button>
      {open && <>
        <button onClick={() => setOpen(false)} aria-label="Lukk" style="position:fixed;inset:0;z-index:40;border:none;background:transparent;cursor:default" />
        <div style="position:absolute;top:calc(100% + 10px);left:0;z-index:41;width:380px;max-width:calc(100vw - 40px);background:#141415;border:1px solid #2e2e30;border-radius:14px;box-shadow:0 18px 50px rgba(0,0,0,.55);display:flex;flex-direction:column;overflow:hidden">
          <span style="padding:12px 14px 8px;font-family:'IBM Plex Mono',monospace;font-size:10px;letter-spacing:.12em;color:#8b8b86">VELG SPILLER</span>
          {rooms.map((pl, i) => { const fg = pl.active ? '#f0c46a' : '#f2f2ee', host = (pl.base || location.origin).replace(/^https?:\/\//, ''); return (
            <div key={pl.key} style={`display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:8px;padding:0 8px 0 0;border-top:1px solid #242426;background:${pl.active ? '#1c170d' : 'transparent'}`}>
              <button onClick={() => { setOpen(false); if (!pl.active) void switchRoom(pl.base, pl.enhet); }} style="display:grid;grid-template-columns:28px minmax(0,1fr);gap:10px;align-items:center;min-height:58px;padding:0 14px;border:none;background:transparent;cursor:pointer;text-align:left">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke={fg} stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d={PRODUCT_ICON[pl.product]} /></svg>
                <span style="display:flex;flex-direction:column;gap:2px;min-width:0">
                  <span style={`display:flex;align-items:center;gap:8px;font-size:14px;color:${fg}`}>{pl.name}<span style="font-size:11px;color:#8b8b86">{PRODUCT_LABEL[pl.product]}</span></span>
                  <span style="display:flex;align-items:center;gap:6px;font-family:'IBM Plex Mono',monospace;font-size:11px;color:#8b8b86"><div style={`width:6px;height:6px;border-radius:50%;background:${pl.st ? '#6fcf7f' : '#e05a4a'}`} />{isRelayBase(host) ? 'via Skjold-hjem' : host} {i === 0 ? '· denne' : ''}</span>
                </span>
              </button>
              {!isRelayBase(pl.base) && <a href={(pl.base || location.origin) + '/?solo=1'} target="_blank" rel="noreferrer" title="Enhetens eget web-UI" style="display:flex;align-items:center;height:30px;padding:0 10px;border-radius:8px;border:1px solid #2e2e30;font-size:11px;color:#c9c9c4;white-space:nowrap">Eget UI ↗</a>}
            </div>
          ); })}
          <span style="padding:10px 14px 12px;border-top:1px solid #242426;font-size:11px;color:#8b8b86;line-height:1.45;text-wrap:pretty">Samme side på alle adressene. «Eget UI» åpner bare den enheten, som reserve hvis noe er galt med nettverket.</span>
        </div>
      </>}
    </>
  );
}

const radioTab = signal(0);
/** Radio-siden: kanaler og podkaster (alle podkaster, NRK og favoritter). */
function RadioTabs({ phone }: { phone?: boolean }) {
  const t = radioTab.value;
  return (
    <div class="col gap16">
      <div style="display:flex;gap:6px">
        {['Kanaler', 'Podkaster'].map((n, i) => <button key={n} onClick={() => (radioTab.value = i)} style={`height:36px;padding:0 14px;border-radius:999px;border:1px solid ${t === i ? '#f2f2ee' : '#2e2e30'};background:${t === i ? '#f2f2ee' : 'transparent'};color:${t === i ? '#0b0b0c' : '#c9c9c4'};font-size:13px;cursor:pointer`}>{n}</button>)}
      </div>
      {t === 1 ? <PodPanel /> : phone ? <RadioPage /> : <DeskRadio />}
    </div>
  );
}
