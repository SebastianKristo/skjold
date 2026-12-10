/**
 * Fullskjermssiden «På denne dagen» for TV-en og Skjold-enhetene med nettleser. Ingen byggesteg: ren HTML og litt
 * JavaScript. Siden leser `enhet` og `token` fra adressen, henter lista fra /api/skjermsparer og bytter bilde
 * hvert `intervall_s` sekund med en myk overgang. Lista hentes på nytt hver halvtime og når datoen skifter.
 * Trykk, klikk eller en tast viser klokka og teksten litt tydeligere (siden lukkes av enheten selv).
 */
export function skjermsparerSide(): string {
  return `<!doctype html>
<html lang="nb"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="robots" content="noindex">
<meta name="referrer" content="no-referrer">
<title>På denne dagen – Skjold Bilder</title>
<style>
  :root { --bg:#0b0b0c; --tekst:#f2f2ee; --dempet:#b9b9b2; --gull:#f0c46a; }
  * { box-sizing: border-box; }
  html, body { margin:0; height:100%; background:var(--bg); color:var(--tekst); overflow:hidden; cursor:none;
    font-family:Sora, system-ui, -apple-system, 'Segoe UI', sans-serif; -webkit-font-smoothing:antialiased; }
  .lag { position:fixed; inset:0; opacity:0; transition:opacity 1.6s ease; }
  .lag.vis { opacity:1; }
  .lag img.bak { position:absolute; inset:-40px; width:calc(100% + 80px); height:calc(100% + 80px); object-fit:cover;
    filter:blur(38px) brightness(.45) saturate(1.2); }
  .lag img.bilde { position:absolute; inset:0; width:100%; height:100%; object-fit:contain; }
  .lag.glir img.bilde { animation: glid 30s ease-in-out forwards; }
  @keyframes glid { from { transform:scale(1.0); } to { transform:scale(1.06); } }
  .skygge { position:fixed; left:0; right:0; bottom:0; height:38vh; pointer-events:none;
    background:linear-gradient(to top, rgba(11,11,12,.82), rgba(11,11,12,0)); }
  .tekst { position:fixed; left:max(4vw, env(safe-area-inset-left)); bottom:max(5vh, env(safe-area-inset-bottom)); right:30vw; }
  .tittel { font-size:clamp(12px, 1.5vw, 22px); letter-spacing:.24em; text-transform:uppercase; color:var(--gull);
    font-family:'IBM Plex Mono', ui-monospace, monospace; font-weight:600; }
  .linje { margin-top:.35em; font-size:clamp(20px, 3.4vw, 54px); font-weight:600; line-height:1.15; text-wrap:balance; }
  .klokke { position:fixed; right:max(4vw, env(safe-area-inset-right)); bottom:max(5vh, env(safe-area-inset-bottom));
    font-size:clamp(22px, 4.2vw, 72px); font-weight:300; font-variant-numeric:tabular-nums; color:var(--tekst); opacity:.92; }
  .merke { position:fixed; top:max(3vh, env(safe-area-inset-top)); right:max(4vw, env(safe-area-inset-right));
    font-family:'IBM Plex Mono', ui-monospace, monospace; letter-spacing:.3em; font-size:clamp(9px, .9vw, 14px); opacity:.55; }
  .merke b { color:var(--gull); font-weight:600; }
  .melding { position:fixed; inset:0; display:flex; align-items:center; justify-content:center; text-align:center; padding:8vw;
    font-size:clamp(16px, 2vw, 28px); color:var(--dempet); line-height:1.5; }
  body.aktiv .tekst, body.aktiv .klokke { text-shadow:0 2px 24px rgba(0,0,0,.6); }
  @media (prefers-reduced-motion: reduce) { .lag { transition:none; } .lag.glir img.bilde { animation:none; } }
</style></head>
<body>
<div class="lag" id="a"><img class="bak" alt=""><img class="bilde" alt=""></div>
<div class="lag" id="b"><img class="bak" alt=""><img class="bilde" alt=""></div>
<div class="skygge"></div>
<div class="tekst"><div class="tittel" id="tittel"></div><div class="linje" id="linje"></div></div>
<div class="klokke" id="klokke"></div>
<div class="merke">SKJOLD <b>BILDER</b></div>
<div class="melding" id="melding" hidden></div>
<script>
(function () {
  var q = new URLSearchParams(location.search);
  var enhet = q.get('enhet') || '', token = q.get('token') || '';
  var el = function (id) { return document.getElementById(id); };
  var lag = [el('a'), el('b')], aktiv = 0, liste = [], i = -1, dato = '', intervall = 15, timer = null;
  var bredde = Math.min(3840, Math.round(Math.max(screen.width, screen.height, innerWidth, innerHeight) * (devicePixelRatio || 1)));

  function melding(t) { var m = el('melding'); m.textContent = t; m.hidden = !t; }
  function klokke() {
    var d = new Date();
    el('klokke').textContent = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
    var iDag = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    if (dato && iDag !== dato) hent();
  }
  function dagParam() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function hent() {
    if (!enhet || !token) { melding('Adressen mangler enhet og nøkkel. Lag en skjermsparer i Skjold Bilder under Bibliotek → Skjermsparer.'); return; }
    fetch('/api/skjermsparer?enhet=' + encodeURIComponent(enhet) + '&token=' + encodeURIComponent(token) + '&dato=' + dagParam(), { cache: 'no-store' })
      .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (r) {
        if (!r.ok) { melding(r.j && r.j.error ? r.j.error : 'Får ikke hentet bildene.'); return; }
        dato = r.j.dato; intervall = Math.max(5, r.j.intervall_s || 15); liste = r.j.bilder || [];
        el('tittel').textContent = r.j.tittel || '';
        if (!liste.length) { melding('Ingen bilder å vise ennå.'); return; }
        melding('');
        if (i < 0) neste(); else planlegg();
      })
      .catch(function () { melding('Får ikke kontakt med serveren. Prøver igjen …'); setTimeout(hent, 60000); });
  }
  function planlegg() { clearTimeout(timer); timer = setTimeout(neste, intervall * 1000); }
  function neste() {
    if (!liste.length) return;
    i = (i + 1) % liste.length;
    var b = liste[i], ny = lag[1 - aktiv], gammel = lag[aktiv];
    var src = b.url + '&w=' + bredde;
    var img = new Image();
    img.onload = function () {
      ny.querySelector('.bak').src = src;
      ny.querySelector('.bilde').src = src;
      ny.classList.remove('glir'); void ny.offsetWidth; ny.classList.add('glir');
      ny.classList.add('vis'); gammel.classList.remove('vis');
      aktiv = 1 - aktiv;
      el('linje').textContent = b.tekst || '';
      planlegg();
    };
    img.onerror = function () { planlegg(); };
    img.src = src;
  }
  function vekk() { document.body.classList.add('aktiv'); clearTimeout(vekk.t); vekk.t = setTimeout(function () { document.body.classList.remove('aktiv'); }, 4000); }
  ['click', 'keydown', 'touchstart'].forEach(function (e) { addEventListener(e, vekk, { passive: true }); });
  klokke(); setInterval(klokke, 15000);
  setInterval(hent, 30 * 60000);
  hent();
})();
</script>
</body></html>`;
}
