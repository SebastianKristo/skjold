import {refreshStyle} from './services';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { CrashBoundary, clearReloadFlag, reloadOnce } from './components/CrashBoundary';
import './styles/tokens.css';
import './styles/base.css';
import './styles/components.css';
import './styles/layout.css';
import './styles/pages.css';
import './styles/browse.css';
import './styles/player.css';
import './styles/splash.css';
import './styles/motion.css';
import { startNyheter } from './nyheter/nyheter';

// «Hva er nytt»: ny installasjon (ingen Skjold-data i nettleseren) = alt regnes som sett. Før appen lagrer noe.
startNyheter();

// Serveren er oppdatert mens fanen var åpen: en fil med gammelt navn finnes ikke lenger. Last inn på nytt (én gang).
window.addEventListener('vite:preloadError', (e) => {
  if (reloadOnce()) e.preventDefault();
});
// Kom vi trygt gjennom de første sekundene, kan en senere oppdatering laste inn på nytt igjen.
window.setTimeout(clearReloadFlag, 10_000);

// iOS Safari viser :active (trykket) først når siden lytter på berøring. Tom, passiv lytter: trykket vises med en gang.
document.addEventListener('touchstart', () => {}, { passive: true });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <CrashBoundary>
      <App />
    </CrashBoundary>
  </StrictMode>,
);

void refreshStyle().catch(()=>{});
