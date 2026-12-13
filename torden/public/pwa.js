// Skjold Torden som app på Android (PWA): registrerer service workeren (sw.js) og viser «Legg til på startskjermen»
// når nettleseren kan installere siden. Krever https (Skjold-adressen eller egen proxy); på http://192.168.1.20:8282 kan
// Chrome bare lage et bokmerke på startskjermen (⋮ → Legg til på startskjermen).
(() => {
  if (!('serviceWorker' in navigator) || !window.isSecureContext) return;
  addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => {}); });

  const NOKKEL = 'skjold-torden.installer-skjult';
  const skjult = () => { try { return localStorage.getItem(NOKKEL) === '1'; } catch (e) { return false; } };
  let forslag = null, knapp = null;

  const fjern = () => { if (knapp) { knapp.remove(); knapp = null; } };
  const vis = () => {
    if (knapp || skjult() || !document.body) return;
    knapp = document.createElement('div');
    knapp.setAttribute('role', 'dialog');
    knapp.setAttribute('aria-label', 'Legg til Skjold Torden på startskjermen');
    knapp.style.cssText = 'position:fixed;left:50%;bottom:calc(16px + env(safe-area-inset-bottom));transform:translateX(-50%);z-index:2147483000;' +
      'display:flex;align-items:center;gap:6px;padding:6px 6px 6px 8px;border-radius:999px;background:#1b1b1e;border:1px solid #2a2a2e;' +
      'box-shadow:0 8px 28px rgba(0,0,0,.45);font:500 13px/1 system-ui,sans-serif;color:#e6e4df;max-width:calc(100vw - 32px)';
    const ikon = document.createElement('img');
    ikon.src = '/pwa/ikon-192.png'; ikon.alt = ''; ikon.width = 28; ikon.height = 28; ikon.style.borderRadius = '8px';
    const ja = document.createElement('button');
    ja.type = 'button'; ja.textContent = 'Legg til på startskjermen';
    ja.style.cssText = 'font:inherit;border:0;border-radius:999px;padding:9px 14px;background:#D9A441;color:#0b0b0c;cursor:pointer;white-space:nowrap';
    const nei = document.createElement('button');
    nei.type = 'button'; nei.textContent = '×'; nei.setAttribute('aria-label', 'Ikke nå');
    nei.style.cssText = 'font:400 20px/1 system-ui,sans-serif;border:0;background:none;color:#8a877f;padding:4px 8px;cursor:pointer';
    ja.onclick = async () => {
      if (!forslag) return fjern();
      forslag.prompt();
      try { await forslag.userChoice; } catch (e) { /* lukket */ }
      forslag = null; fjern();
    };
    nei.onclick = () => { try { localStorage.setItem(NOKKEL, '1'); } catch (e) { /* privat modus */ } fjern(); };
    knapp.append(ikon, ja, nei);
    document.body.appendChild(knapp);
  };

  // Chrome på Android sender dette når siden kan installeres som app.
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); forslag = e; vis(); });
  addEventListener('appinstalled', () => { forslag = null; fjern(); });
})();
