import { render } from 'preact';
import { startDomI18n } from './i18n/dom';
import './styles.css';
import { App } from './app';
import { go, loadSettings, mode, startPolling } from './lib/store';
import { api } from './lib/api';
import { lang } from './i18n';
import { startHjem } from './lib/hjem';
import { hentMusikkStatus } from './lib/musikk';

if (mode.value === 'app' || mode.value === 'setup') { startPolling(); void loadSettings(); void startHjem(); void hentMusikkStatus(); }
else {
  // Polling starter først når en forsterker er valgt
  const stop = mode.subscribe((m) => { if (m === 'app' || m === 'setup') { startPolling(); void startHjem(); stop(); } });
}
// Skjold Touch-skjermen åpner appen med ?kiosk=1
if (new URLSearchParams(location.search).has('kiosk')) {
  document.documentElement.classList.add('kiosk');
  addEventListener('contextmenu', (e) => e.preventDefault());
}
// Hurtigvalg fra PWA-ikonet (manifest «shortcuts»): ?snarvei=spillpause | neste | radio | kassetter
const snarvei = new URLSearchParams(location.search).get('snarvei');
if (snarvei && mode.value === 'app') {
  if (snarvei === 'spillpause') void api.transport('playpause').catch(() => {});
  else if (snarvei === 'neste') void api.transport('next').catch(() => {});
  else if (snarvei === 'radio') go('radio');
  else if (snarvei === 'kassetter') go('kass');
  try { history.replaceState(null, '', location.pathname + location.hash); } catch { /* ignore */ }
}
document.documentElement.lang = lang.value === 'en' ? 'en' : 'no';
render(<App />, document.getElementById('app')!);
startDomI18n();   // engelsk: tekstene slås opp i ordboka etter at Preact har tegnet
