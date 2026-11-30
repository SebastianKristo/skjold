/**
 * Leseren for e-bøker: én side med epub.js (EPUB) eller enkle bildesider (CBZ). Brukes i en iframe på web og i
 * nettleservinduet i appene. Sidevisning, skriftstørrelse, tema (lys, sepia, mørk), innholdsfortegnelse og fremdrift
 * i prosent. Posisjonen (CFI, eller sidetallet i en tegneserie) lagres på serveren, så den følger brukeren.
 */

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
/** JSON trygt inne i <script>. */
const json = (v: unknown) => JSON.stringify(v).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');

export interface ReaderInfo { id: string; title: string; author?: string; format: 'epub' | 'cbz'; pageCount: number; cfi: string | null; percent: number }

export function readerPage(b: ReaderInfo): string {
  return `<!doctype html>
<html lang="nb">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#0E0B14">
<title>${esc(b.title)} · Skjold Musikk</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@500&family=Sora:wght@400;600;700&display=swap" rel="stylesheet">
<style>
  :root { --bg:#0E0B14; --fg:#F4F1FA; --dim:rgba(244,241,250,.6); --bar:rgba(23,19,31,.92); --line:rgba(255,255,255,.1); --gold:#FFC247; --page:#16121E; }
  body[data-tema=lys] { --bg:#F6F3EC; --fg:#1C1824; --dim:rgba(28,24,36,.6); --bar:rgba(246,243,236,.94); --line:rgba(0,0,0,.1); --page:#FBF9F4; }
  body[data-tema=sepia] { --bg:#EFE4CF; --fg:#3B2F22; --dim:rgba(59,47,34,.62); --bar:rgba(239,228,207,.95); --line:rgba(59,47,34,.14); --page:#F4EAD6; }
  * { box-sizing:border-box; }
  html,body { margin:0; height:100%; background:var(--bg); color:var(--fg); font-family:Sora,system-ui,-apple-system,sans-serif; -webkit-tap-highlight-color:transparent; }
  body { display:flex; flex-direction:column; overflow:hidden; }
  header, footer { display:flex; align-items:center; gap:10px; padding:10px 14px; background:var(--bar); border-color:var(--line); border-style:solid; border-width:0; z-index:2; }
  header { border-bottom-width:1px; padding-top:max(10px, env(safe-area-inset-top)); }
  footer { border-top-width:1px; padding-bottom:max(10px, env(safe-area-inset-bottom)); }
  .tittel { flex:1; min-width:0; }
  .tittel b { display:block; font-size:15px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
  .tittel span { display:block; font-size:12px; color:var(--dim); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
  button { font:inherit; color:var(--fg); background:transparent; border:1px solid var(--line); border-radius:999px; height:36px; min-width:36px; padding:0 12px; cursor:pointer; display:inline-flex; align-items:center; justify-content:center; gap:6px; }
  button:hover { border-color:var(--dim); }
  button.på { background:var(--gold); color:#0E0B14; border-color:var(--gold); }
  main { flex:1; position:relative; min-height:0; }
  #bok { position:absolute; inset:0; padding:12px 0; }
  #side { position:absolute; inset:0; display:none; align-items:center; justify-content:center; padding:12px; }
  #side img { max-width:100%; max-height:100%; object-fit:contain; border-radius:4px; box-shadow:0 10px 40px rgba(0,0,0,.35); }
  .sone { position:absolute; top:0; bottom:0; width:18%; z-index:1; cursor:pointer; }
  .sone.v { left:0; } .sone.h { right:0; }
  .mono { font-family:'IBM Plex Mono',ui-monospace,monospace; font-size:12px; color:var(--dim); }
  .linje { flex:1; height:4px; border-radius:2px; background:var(--line); overflow:hidden; }
  .linje i { display:block; height:100%; width:0; background:var(--gold); transition:width .3s; }
  .ark { position:absolute; z-index:3; top:58px; right:12px; width:min(360px, calc(100% - 24px)); max-height:calc(100% - 120px); overflow:auto; background:var(--bar); border:1px solid var(--line); border-radius:18px; padding:14px; box-shadow:0 20px 50px rgba(0,0,0,.35); display:none; backdrop-filter:blur(20px); -webkit-backdrop-filter:blur(20px); }
  .ark.vis { display:block; }
  .ark h3 { margin:2px 4px 10px; font-size:13px; letter-spacing:.06em; text-transform:uppercase; color:var(--dim); }
  .ark a { display:block; padding:9px 8px; border-radius:10px; color:var(--fg); text-decoration:none; font-size:14px; }
  .ark a:hover, .ark a.her { background:var(--line); }
  .ark a.under { padding-left:22px; font-size:13px; color:var(--dim); }
  .rad { display:flex; gap:8px; align-items:center; margin-bottom:12px; }
  .rad button { flex:1; }
  .tema { width:100%; height:52px; border-radius:14px; }
  .tema[data-t=lys] { background:#FBF9F4; color:#1C1824; } .tema[data-t=sepia] { background:#F4EAD6; color:#3B2F22; } .tema[data-t=mork] { background:#16121E; color:#F4F1FA; }
  .tema.valgt { outline:2px solid var(--gold); outline-offset:2px; }
  #melding { position:absolute; inset:0; display:flex; align-items:center; justify-content:center; color:var(--dim); font-size:14px; text-align:center; padding:24px; }
  svg { width:18px; height:18px; stroke:currentColor; fill:none; stroke-width:2; stroke-linecap:round; stroke-linejoin:round; }
</style>
</head>
<body data-tema="mork">
<header>
  <button id="lukk" title="Lukk" aria-label="Lukk" style="display:none"><svg viewBox="0 0 24 24"><path d="m15 6-6 6 6 6"/></svg></button>
  <div class="tittel"><b>${esc(b.title)}</b><span id="kapittel">${esc(b.author ?? '')}</span></div>
  <button id="innhold" title="Innhold" aria-label="Innholdsfortegnelse"><svg viewBox="0 0 24 24"><path d="M4 6h16M4 12h16M4 18h10"/></svg></button>
  <button id="aa" title="Tekst og tema" aria-label="Tekst og tema">Aa</button>
</header>
<main>
  <div id="bok"></div>
  <div id="side"><img id="bilde" alt=""></div>
  <div class="sone v" id="forrige" aria-label="Forrige side"></div>
  <div class="sone h" id="neste" aria-label="Neste side"></div>
  <div id="melding">Åpner boka …</div>
  <nav class="ark" id="toc"><h3>Innhold</h3><div id="liste"></div></nav>
  <div class="ark" id="valg">
    <h3>Skriftstørrelse</h3>
    <div class="rad"><button id="mindre" aria-label="Mindre tekst">A−</button><span class="mono" id="storrelse">100 %</span><button id="storre" aria-label="Større tekst">A+</button></div>
    <h3>Tema</h3>
    <div class="rad"><button class="tema" data-t="lys">Lys</button><button class="tema" data-t="sepia">Sepia</button><button class="tema" data-t="mork">Mørk</button></div>
  </div>
</main>
<footer>
  <button id="tilbake" aria-label="Forrige side"><svg viewBox="0 0 24 24"><path d="m15 6-6 6 6 6"/></svg></button>
  <div class="linje"><i id="fylt"></i></div>
  <span class="mono" id="prosent">–</span>
  <button id="frem" aria-label="Neste side"><svg viewBox="0 0 24 24"><path d="m9 6 6 6-6 6"/></svg></button>
</footer>
<script src="/api/books/reader/jszip.js"></script>
<script src="/api/books/reader/epub.js"></script>
<script>
(function () {
  var BOK = ${json(b)};
  var token = new URLSearchParams(location.search).get('t') || '';
  var q = token ? '?t=' + encodeURIComponent(token) : '';
  var api = '/api/books/';
  var $ = function (id) { return document.getElementById(id); };
  var lagret = {};
  try { lagret = JSON.parse(localStorage.getItem('skjold.leser') || '{}'); } catch (e) {}
  var tema = lagret.tema || 'mork';
  var storrelse = lagret.storrelse || 100;
  function huskValg() { try { localStorage.setItem('skjold.leser', JSON.stringify({ tema: tema, storrelse: storrelse })); } catch (e) {} }

  // Inne i appen på web (iframe): «Lukk» sender beskjed til appen.
  if (window.parent !== window) {
    $('lukk').style.display = '';
    $('lukk').onclick = function () { window.parent.postMessage({ skjold: 'lukk-leser' }, '*'); };
  }

  // Lagre posisjonen litt etter at du har bladd (ikke for hver side).
  var lagreTimer = null;
  function lagre(cfi, prosent) {
    clearTimeout(lagreTimer);
    lagreTimer = setTimeout(function () {
      fetch(api + encodeURIComponent(BOK.id) + '/progress' + q, {
        method: 'PUT', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: JSON.stringify({ cfi: cfi, percent: prosent }), keepalive: true,
      }).catch(function () {});
    }, 1200);
  }
  function visProsent(p) {
    if (p == null || isNaN(p)) { $('prosent').textContent = '–'; return; }
    $('prosent').textContent = Math.round(p * 100) + ' %';
    $('fylt').style.width = (p * 100).toFixed(1) + '%';
  }
  visProsent(BOK.percent);

  function ark(id) {
    ['toc', 'valg'].forEach(function (a) { $(a).classList.toggle('vis', a === id && !$(a).classList.contains('vis')); });
  }
  $('innhold').onclick = function () { ark('toc'); };
  $('aa').onclick = function () { ark('valg'); };

  var neste = function () {}, forrige = function () {};
  $('neste').onclick = $('frem').onclick = function () { neste(); };
  $('forrige').onclick = $('tilbake').onclick = function () { forrige(); };
  document.addEventListener('keydown', function (e) {
    if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') { e.preventDefault(); neste(); }
    if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); forrige(); }
    if (e.key === 'Escape') ark(null);
  });
  // Sveip på telefonen.
  var sx = null;
  function start(e) { sx = (e.changedTouches || [e])[0].screenX; }
  function slutt(e) {
    if (sx == null) return;
    var dx = (e.changedTouches || [e])[0].screenX - sx; sx = null;
    if (Math.abs(dx) > 50) { dx < 0 ? neste() : forrige(); }
  }
  document.addEventListener('touchstart', start, { passive: true });
  document.addEventListener('touchend', slutt, { passive: true });

  function settTema(t) {
    tema = t; document.body.dataset.tema = t === 'mork' ? 'mork' : t;
    document.querySelectorAll('.tema').forEach(function (b) { b.classList.toggle('valgt', b.dataset.t === t); });
    huskValg();
    if (window.rendition) window.rendition.themes.select(t);
  }
  document.querySelectorAll('.tema').forEach(function (b) { b.onclick = function () { settTema(b.dataset.t); }; });
  function settStorrelse(n) {
    storrelse = Math.max(70, Math.min(200, n));
    $('storrelse').textContent = storrelse + ' %';
    huskValg();
    if (window.rendition) window.rendition.themes.fontSize(storrelse + '%');
  }
  $('mindre').onclick = function () { settStorrelse(storrelse - 10); };
  $('storre').onclick = function () { settStorrelse(storrelse + 10); };
  settStorrelse(storrelse);

  if (BOK.format === 'cbz') {
    // ---------- tegneserie: én side om gangen ----------
    $('aa').style.display = 'none';
    $('bok').style.display = 'none';
    $('side').style.display = 'flex';
    var side = Math.max(0, Math.min(BOK.pageCount - 1, parseInt(BOK.cfi || '0', 10) || 0));
    var vis = function () {
      $('bilde').src = api + 'ebook/' + encodeURIComponent(BOK.id) + '/page/' + side + q;
      $('kapittel').textContent = 'Side ' + (side + 1) + ' av ' + BOK.pageCount;
      var p = BOK.pageCount > 1 ? side / (BOK.pageCount - 1) : 1;
      visProsent(p); lagre(String(side), p);
      // Hent neste side i forkant.
      if (side + 1 < BOK.pageCount) { var i = new Image(); i.src = api + 'ebook/' + encodeURIComponent(BOK.id) + '/page/' + (side + 1) + q; }
    };
    neste = function () { if (side < BOK.pageCount - 1) { side++; vis(); } };
    forrige = function () { if (side > 0) { side--; vis(); } };
    var liste = $('liste');
    for (var n = 0; n < BOK.pageCount; n++) (function (n) {
      var a = document.createElement('a'); a.href = '#'; a.textContent = 'Side ' + (n + 1);
      a.onclick = function (e) { e.preventDefault(); side = n; vis(); ark(null); };
      liste.appendChild(a);
    })(n);
    $('melding').style.display = 'none';
    settTema(tema);
    if (BOK.pageCount) vis(); else $('melding').textContent = 'Fant ingen sider i tegneserien.';
    return;
  }

  // ---------- EPUB med epub.js ----------
  var bok = ePub(api + 'ebook/' + encodeURIComponent(BOK.id) + '/file' + q, { openAs: 'epub' });
  var rendition = window.rendition = bok.renderTo('bok', { width: '100%', height: '100%', flow: 'paginated', spread: 'auto', allowScriptedContent: false });
  var felles = { 'p, li, div': { 'line-height': '1.6 !important' }, 'a': { color: '#B9852A !important' } };
  rendition.themes.register('lys', Object.assign({ body: { background: '#FBF9F4 !important', color: '#1C1824 !important' } }, felles));
  rendition.themes.register('sepia', Object.assign({ body: { background: '#F4EAD6 !important', color: '#3B2F22 !important' } }, felles));
  rendition.themes.register('mork', Object.assign({ body: { background: '#16121E !important', color: '#EDE8F5 !important' }, 'a': { color: '#F0C46A !important' } }, { 'p, li, div': felles['p, li, div'] }));
  settTema(tema);
  settStorrelse(storrelse);
  rendition.on('touchstart', start);
  rendition.on('touchend', slutt);
  rendition.on('keydown', function (e) { if (e.key === 'ArrowRight') neste(); if (e.key === 'ArrowLeft') forrige(); });
  neste = function () { rendition.next(); };
  forrige = function () { rendition.prev(); };

  var harPlasser = false;
  var kapitler = [];
  // Første plassering er der boka åpnet seg: den lagres ikke (da ville bare det å åpne boka flyttet fremdriften).
  var forste = true;
  rendition.on('relocated', function (loc) {
    $('melding').style.display = 'none';
    var cfi = loc.start.cfi;
    var p = harPlasser ? bok.locations.percentageFromCfi(cfi) : (loc.start.percentage || null);
    if (loc.atEnd) p = 1;
    if (p != null && !(forste && !harPlasser)) visProsent(p);
    if (!forste) lagre(cfi, p != null ? p : BOK.percent);
    forste = false;
    var href = loc.start.href;
    var k = kapitler.filter(function (c) { return href && c.href.split('#')[0] === href; })[0];
    $('kapittel').textContent = k ? k.label : ${json(b.author ?? '')};
    document.querySelectorAll('#liste a').forEach(function (a) { a.classList.toggle('her', k && a.dataset.href === k.href); });
  });

  bok.loaded.navigation.then(function (nav) {
    var liste = $('liste');
    var legg = function (items, under) {
      items.forEach(function (it) {
        var label = (it.label || '').trim();
        kapitler.push({ href: it.href, label: label });
        var a = document.createElement('a'); a.href = '#'; a.textContent = label; a.dataset.href = it.href;
        if (under) a.className = 'under';
        a.onclick = function (e) { e.preventDefault(); rendition.display(it.href); ark(null); };
        liste.appendChild(a);
        if (it.subitems && it.subitems.length) legg(it.subitems, true);
      });
    };
    legg(nav.toc || [], false);
    if (!nav.toc || !nav.toc.length) liste.textContent = 'Boka har ingen innholdsfortegnelse.';
  });

  rendition.display(BOK.cfi || undefined).catch(function () { return rendition.display(); }).catch(function (e) {
    $('melding').textContent = 'Fikk ikke åpnet boka. ' + (e && e.message ? e.message : '');
  });

  // Prosent: del boka opp i plasser (husket i nettleseren, så det går fort neste gang).
  bok.ready.then(function () {
    var nokkel = 'skjold.plasser.' + BOK.id;
    var lagretPl = null;
    try { lagretPl = localStorage.getItem(nokkel); } catch (e) {}
    if (lagretPl) { bok.locations.load(lagretPl); return; }
    return bok.locations.generate(1200).then(function () { try { localStorage.setItem(nokkel, bok.locations.save()); } catch (e) {} });
  }).then(function () {
    harPlasser = true;
    // Bare prosent (f.eks. fra en annen leser): gå dit.
    if (!BOK.cfi && BOK.percent > 0 && BOK.percent < 1) { forste = true; return rendition.display(bok.locations.cfiFromPercentage(BOK.percent)); }
    var loc = rendition.currentLocation();
    if (loc && loc.start) visProsent(bok.locations.percentageFromCfi(loc.start.cfi));
  }).catch(function () {});
})();
</script>
</body>
</html>`;
}
