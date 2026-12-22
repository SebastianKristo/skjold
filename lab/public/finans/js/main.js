import { S, onChange, loadBoot, loadAi, toast } from './core.js';
import { startVersionCheck } from '../../js/vercheck.js';
import { bindAvkortet } from '../../js/ui/avkortet.js';

// Prompt 32 (claude-code-innst-web-skjul-scrollbar.md): ingen synlig scrollbar i panelene på FinansHub desktop (siden selv ruller som før).
if (!document.getElementById('fh-ns32')) {
  const st = document.createElement('style'); st.id = 'fh-ns32';
  st.textContent = 'html[data-ui=desktop] body *{scrollbar-width:none}html[data-ui=desktop] body *::-webkit-scrollbar{display:none;width:0;height:0}';
  document.head.appendChild(st);
}

// Prompt 85: uten nett (eller når serveren er nede) sto det bare «Kunne ikke starte FinansHub: Failed to fetch» i hjørnet.
// Nå: norsk forklaring, «Prøv igjen», og siden laster seg selv når nettet er tilbake.
export const bootFailText = (e, online = true) => (!online || e instanceof TypeError
  ? { title: 'Ingen kontakt med Skjoldlab', text: online ? 'Serveren svarer ikke. Sjekk at du er på riktig nett, og prøv igjen.' : 'Du er uten nett. Økonomi åpner seg igjen når nettet er tilbake.' }
  : { title: 'Kunne ikke starte Økonomi', text: String(e?.message || 'Ukjent feil') });
function bootFail(e) {
  if (e?.auth) return; // innloggingen (core.js authLost) har tatt over skjermen
  const app = document.getElementById('app'), t = bootFailText(e, navigator.onLine !== false);
  app.innerHTML = '<div role="alert" style="min-height:100vh;min-height:100dvh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:32px 24px;box-sizing:border-box;text-align:center;font-family:Manrope,system-ui,sans-serif;background:#f3efe6;color:#1b1a17"><h1 style="margin:0;font:500 26px/1.2 Newsreader,Georgia,serif"></h1><p style="margin:0;max-width:320px;font-size:15px;line-height:1.5;color:#5d584e"></p><button type="button" style="margin-top:10px;min-height:48px;padding:0 26px;border:0;border-radius:24px;background:#1b1a17;color:#f3efe6;font:700 15px Manrope,system-ui,sans-serif;cursor:pointer">Prøv igjen</button></div>';
  app.querySelector('h1').textContent = t.title; app.querySelector('p').textContent = t.text;
  app.querySelector('button').addEventListener('click', () => location.reload());
  window.addEventListener('online', () => location.reload(), { once: true });
}

async function start() {
  let ui;
  try { [ui] = await Promise.all([import('./desktop.js'), loadBoot()]); }
  catch (e) { bootFail(e); return; }
  onChange(() => ui.draw());
  window.addEventListener('hashchange', () => ui.route());
  // E-B13: butikk og varelinjer som kuttes med «…» i Kvitteringer, får hele teksten som tooltip (desktop og mobil-web).
  bindAvkortet(() => /^#\/kv(\/|$)/.test(location.hash));
  ui.bind();
  ui.route();
  loadAi().then(() => ui?.draw());
  // Prompt 52 (WEB52F): «Nytt i versjon» som lesbart papirkort første gang etter en oppdatering (web og PWA).
  import('./nytt-i-versjonen.js').then((x) => x.checkWhatsNew52()).catch(() => {});
  startVersionCheck({ sw: '/finans/sw.js', scope: '/finans/' });
}
start().catch((e) => toast(e.message));
