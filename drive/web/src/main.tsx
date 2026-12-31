import '@fontsource/sora/400.css';
import '@fontsource/sora/500.css';
import '@fontsource/sora/600.css';
import '@fontsource/sora/700.css';
import '@fontsource/sora/800.css';
import '@fontsource/ibm-plex-mono/500.css';
import './styles.css';
import './drive.css';
import './bevegelse.css';
import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { api, ApiError, type Me } from './api';
import { Toasts } from './components/ui';
import { usePath } from './router';
import { Login } from './views/Login';
import { Tilbakestill } from './views/Tilbakestill';
import { Drive } from './views/Drive';
import { PublicShare } from './views/PublicShare';
import { GjestSide } from './views/Gjest';
import { KontorView } from './views/Kontor';
import { KontorStart } from './views/KontorStart';
import { driveNyheter, visNyeDriveNyheter } from './nyheter/drive';

// Tema: lagret valg, ellers systemets.
try {
  const t = localStorage.getItem('drive-tema');
  if (t === 'lys' || t === 'mork') document.documentElement.dataset.theme = t === 'lys' ? 'light' : 'dark';
} catch {
  /* ingen lagring */
}

function App() {
  const path = usePath();
  const [me, setMe] = useState<Me | null | undefined>(undefined);
  const [needsAdmin, setNeedsAdmin] = useState(false);
  const [skjold, setSkjold] = useState(false);
  const [passkey, setPasskey] = useState(false);
  const [lokalPasskey, setLokalPasskey] = useState(false);
  const [glemt, setGlemt] = useState(false);
  // Lenken fra «Tilbakestill passordet» (leses én gang; siden fjerner nøkkelen fra adressen).
  const [nøkkel] = useState(() => (location.pathname === '/tilbakestill' ? new URLSearchParams(location.search).get('t') : null));

  const [loadError, setLoadError] = useState(false);
  const load = async () => {
    setLoadError(false);
    try {
      setMe(await api.me());
      // «Hva er nytt»: logget inn fra før da siden ble åpnet = en oppdatering (se nyheter/nyheter.ts).
      driveNyheter.start(true);
      // Innlogging fra en snarvei (Skjold Skriv/Notat → «Legg i Drive»): fortsett der brukeren kom fra.
      const neste = new URLSearchParams(location.search).get('neste');
      if (neste && neste.startsWith('/api/snarvei/ny?')) location.replace(neste);
    } catch (e) {
      if (!(e instanceof ApiError) || e.status !== 401) {
        // Er du alt inne, beholdes siden (og opplastinger som pågår). Feilsiden er bare for den første innlastingen.
        if (!me) setLoadError(true);
      } else {
        // Må logge inn: ny nettleser eller ny innlogging. Da regnes alle nyhetene som sett.
        driveNyheter.start(false);
        const [s, info, g] = await Promise.all([
          api.get<{ needsAdmin: boolean }>('/api/setup').catch(() => ({ needsAdmin: false })),
          api.info().catch(() => null),
          api.get<{ tilgjengelig: boolean }>('/api/auth/glemt').catch(() => ({ tilgjengelig: false })),
        ]);
        setGlemt(g.tilgjengelig);
        setNeedsAdmin(s.needsAdmin);
        setSkjold(Boolean(info?.skjold.login));
        setPasskey(Boolean(info?.skjold.passkey));
        setLokalPasskey(Boolean(info?.passkey));
        setMe(null);
      }
    }
  };

  useEffect(() => {
    if (path.startsWith('/s/') || path.startsWith('/g/')) return;
    void load();
    const out = () => setMe(null);
    window.addEventListener('drive:logget-ut', out);
    return () => window.removeEventListener('drive:logget-ut', out);
  }, [path.startsWith('/s/') || path.startsWith('/g/')]);

  // «Nytt i Skjold Drive» etter en oppdatering: bare i selve Drive, aldri under innlogging, i Kontor eller på delte lenker.
  const iDrive = Boolean(me) && !/^\/(s|g|kontor|tilbakestill)(\/|$)/.test(path);
  useEffect(() => {
    if (!iDrive) return;
    const t = setTimeout(() => visNyeDriveNyheter('web'), 600);
    return () => clearTimeout(t);
  }, [iDrive]);

  // Skjold Kontor: /s/<token>/kontor?path= (delelenke), /kontor/<id>?start= (fra appen) og /kontor/<id>.
  const lenkeKontor = path.match(/^\/s\/([^/?]+)\/kontor(?:\?|$)/);
  if (lenkeKontor) return (<><KontorView kilde={{ slag: 'lenke', token: decodeURIComponent(lenkeKontor[1]!), path: new URLSearchParams(path.split('?')[1] ?? '').get('path') ?? '/' }} /><Toasts /></>);
  const kontor = path.match(/^\/kontor\/([^/?]+)/);
  const start = kontor ? new URLSearchParams(path.split('?')[1] ?? '').get('start') : null;
  if (kontor && start) return (<><KontorView kilde={{ slag: 'start', id: decodeURIComponent(kontor[1]!), start }} /><Toasts /></>);
  if (nøkkel && path.startsWith('/tilbakestill')) return (<><Tilbakestill token={nøkkel} /><Toasts /></>);
  // Invitasjon på e-post: /g/<nøkkel> (gjesten skriver navnet sitt).
  if (path.startsWith('/g/')) return (<><GjestSide nokkel={decodeURIComponent(path.slice(3).split(/[/?#]/)[0] ?? '')} /><Toasts /></>);
  if (path.startsWith('/s/')) return (<><PublicShare token={path.slice(3).split('/')[0] ?? ''} /><Toasts /></>);
  if (loadError) return <div class="laster-side"><div class="tomt" role="alert">
    <p>Kunne ikke koble til Drive. Sjekk forbindelsen og prøv igjen.</p>
    <button class="knapp" onClick={() => void load()}>Prøv igjen</button>
  </div></div>;
  if (me === undefined) return <div class="laster-side"><span class="spinner" /></div>;
  if (me === null) return (<><Login needsAdmin={needsAdmin} skjold={skjold} passkey={passkey} lokalPasskey={lokalPasskey} glemt={glemt} onDone={load} /><Toasts /></>);
  if (kontor?.[1] === 'ny') {
    const q = new URLSearchParams(path.split('?')[1] ?? '');
    const slag = (['dokument', 'regneark', 'presentasjon'] as const).find((s) => s === q.get('slag')) ?? 'dokument';
    return (<><KontorStart me={me} slag={slag} mappe={q.get('mappe') || 'root'} /><Toasts /></>);
  }
  if (kontor) return (<><KontorView key={kontor[1]} kilde={{ slag: 'bruker', id: decodeURIComponent(kontor[1]!), me }} /><Toasts /></>);
  return (<><Drive me={me} reloadMe={load} /><Toasts /></>);
}

render(<App />, document.getElementById('app')!);
