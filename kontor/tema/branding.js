/*
 * Skjold Kontor – merkevaren i redigeringsmotoren. Erstatter motorens branding.js.
 * Navnet og lenken på logoen er Skjold Kontor. «Om»-vinduet viser fortsatt versjonen av Collabora Online og
 * LibreOffice, og en linje om at Skjold Kontor bygger på dem (lisensene krever ikke det, men vi vil være tydelige).
 */
var brandProductName = 'Skjold Kontor';
var brandProductURL = 'https://github.com/SebastianKristo/skjold/blob/main/docs/produkter/skjold-kontor.md';
var brandProductFAQURL = brandProductURL;

window.addEventListener('load', function () {
  function settLogo() {
    var logo = document.querySelector('#document-header > a');
    if (!logo) return setTimeout(settLogo, 250);
    logo.setAttribute('data-cooltip', brandProductName);
    logo.setAttribute('aria-label', brandProductName);
    logo.setAttribute('href', brandProductURL);
    logo.addEventListener('click', function (e) {
      e.preventDefault();
      window.open(brandProductURL, '_blank', 'noopener');
    });
  }
  function settOm() {
    var lk = document.getElementById('lokit-version');
    if (!lk || !lk.parentNode || !lk.parentNode.parentNode) return setTimeout(settOm, 250);
    if (document.getElementById('skjold-om')) return;
    var div = document.createElement('div');
    div.id = 'skjold-om';
    div.style.marginInlineEnd = 'auto';
    div.textContent = 'Skjold Kontor bygger på Collabora Online og LibreOffice (MPL-2.0).';
    lk.parentNode.parentNode.insertBefore(div, lk.parentNode);
  }
  // Omvisningen første gang («Velkommen til …»): vis navnet Skjold Kontor. Bare i omvisningen, ikke i «Om».
  function byttNavn(rot) {
    var w = document.createTreeWalker(rot, NodeFilter.SHOW_TEXT);
    for (var n = w.nextNode(); n; n = w.nextNode()) {
      if (n.nodeValue.indexOf('Collabora Online') >= 0) n.nodeValue = n.nodeValue.split('Collabora Online').join(brandProductName);
    }
  }
  new MutationObserver(function () {
    var t = document.querySelectorAll('[id*="onboarding"]');
    for (var i = 0; i < t.length; i++) byttNavn(t[i]);
  }).observe(document.body, { childList: true, subtree: true, characterData: true });
  // Fanene: «Se gjennom» i stedet for motorens «Gjennomgang» (samme ord som i de vanlige kontorpakkene).
  var FANER = { 'Review-tab-label': 'Se gjennom' };
  function navnPåFaner() {
    for (var id in FANER) {
      var f = document.getElementById(id);
      if (f && f.textContent !== FANER[id]) f.textContent = FANER[id];
    }
  }
  new MutationObserver(navnPåFaner).observe(document.body, { childList: true, subtree: true });
  // Dokument på stor skjerm: start på 100 % med siden midt på flaten (motoren fyller ellers bredden).
  // Bruker motorens egen zoomkontroll; finnes den ikke (annen versjon), skjer ingenting.
  function hundreProsent() {
    var a = window.app;
    if (!a || !a.map || !a.zoomControl) return setTimeout(hundreProsent, 300);
    function sett() {
      try {
        if (a.map.getDocType() === 'text' && window.innerWidth >= 1100) a.zoomControl.zoomTo(a.map.options.zoom, undefined, true);
      } catch (e) { /* ikke så farlig */ }
    }
    if (a.map._docLoaded) sett();
    else a.map.once('docloaded', function () { setTimeout(sett, 50); });
  }
  // ---------- Tittellinja i fanelinja ----------
  // Drive viser ingen egen linje over motoren lenger. Alt står på én linje, som i et kontorprogram på maskinen:
  // ‹ (tilbake til Drive) helt til venstre før «Fil», så fanene, navnet og lagringsstatusen i midten, og last ned,
  // Del og ⋯ til høyre. Navnet er motorens eget felt (#document-name-input), så «gi nytt navn» går gjennom WOPI
  // (RenameFile) som før.
  //
  // ‹ kjører motorens egen lukkehandling (closeapp): den godtar en celle som er under redigering, og sender UI_Close
  // til Drive. Drive slår av motorens egen lukking (Disable_Default_UIAction), lagrer og går tilbake når lagringen er
  // bekreftet. Knappene til høyre sender Skjold_Knapp til Drive, som åpner sin egen deledialog og sine menyer.
  // Drive sender Skjold_Tilstand (status og hvilke knapper som skal vises). Meldingene går bare til og fra
  // opprinnelsen Drive oppga i CheckFileInfo (PostMessageOrigin).
  var IKON = {
    tilbake: '<path d="M14.5 5.5 8 12l6.5 6.5"/>',
    lastNed: '<path d="M12 4.5v10"/><path d="M7.5 10.5 12 15l4.5-4.5"/><path d="M5 19.5h14"/>',
    del: '<circle cx="17.5" cy="6" r="2.3"/><circle cx="6.5" cy="12" r="2.3"/><circle cx="17.5" cy="18" r="2.3"/><path d="m8.6 10.9 6.8-3.8M8.6 13.1l6.8 3.8"/>',
    mer: '<circle cx="6" cy="12" r="1.1"/><circle cx="12" cy="12" r="1.1"/><circle cx="18" cy="12" r="1.1"/>',
  };
  var tilstand = null;
  function svg(d) {
    return '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" ' +
      'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';
  }
  function tilDrive(msgId, args) {
    var a = window.app;
    if (a && a.map) a.map.fire('postMessage', { msgId: msgId, args: args || {} });
  }
  function knapp(id, tekst, ikon, klasse, vis) {
    var b = document.createElement('button');
    b.type = 'button';
    b.id = id;
    b.className = 'skjold-knapp' + (klasse ? ' ' + klasse : '');
    b.setAttribute('aria-label', tekst);
    b.title = tekst;
    b.innerHTML = svg(IKON[ikon]) + (vis ? '<span>' + vis + '</span>' : '');
    return b;
  }
  // Drive åpner menyen eller dialogen ved knappen: rammen fyller hele vinduet, så koordinatene er de samme der.
  function trykk(navn) {
    return function (e) {
      var r = e.currentTarget.getBoundingClientRect();
      tilDrive('Skjold_Knapp', { knapp: navn, x: Math.round(r.right), y: Math.round(r.bottom), venstre: Math.round(r.left) });
    };
  }
  function tilbake() {
    var a = window.app;
    if (a && a.dispatcher) a.dispatcher.dispatch('closeapp');
    else tilDrive('UI_Close', {});
  }
  function lagHøyre(mobil) {
    var h = document.createElement('div');
    h.id = 'skjold-hoyre';
    if (mobil) h.className = 'mobil';
    var ned = knapp('skjold-lastned', 'Last ned', 'lastNed');
    ned.addEventListener('click', trykk('last-ned'));
    var del = knapp('skjold-del', 'Del', 'del', 'gull', 'Del');
    del.addEventListener('click', trykk('del'));
    var mer = knapp('skjold-mer', 'Mer', 'mer');
    mer.addEventListener('click', trykk('mer'));
    h.appendChild(ned);
    h.appendChild(del);
    h.appendChild(mer);
    return h;
  }
  function tegn() {
    var t = tilstand || {};
    var s = document.getElementById('skjold-status');
    if (s) {
      s.innerHTML = t.status ? '<b>SKJOLD</b> ' : '';
      s.appendChild(document.createTextNode(t.status || ''));
      s.className = t.endret ? 'endret' : '';
    }
    var vis = { 'skjold-lastned': t.lastNed, 'skjold-del': t.del, 'skjold-mer': t.mer };
    for (var id in vis) {
      var k = document.getElementById(id);
      if (k) k.hidden = !vis[id];
    }
  }
  function settTittellinje() {
    var nav = document.querySelector('.main-nav.hasnotebookbar');
    var rad = document.getElementById('toolbar-row');
    var mobil = !!(window.mode && window.mode.isSmallScreenDevice && window.mode.isSmallScreenDevice());
    var endret = false;
    if (nav && !mobil) {
      var hode = document.getElementById('document-header');
      if (hode && !document.getElementById('skjold-tilbake')) {
        var t = knapp('skjold-tilbake', 'Tilbake til Drive', 'tilbake');
        t.addEventListener('click', tilbake);
        hode.insertBefore(t, hode.firstChild);
        endret = true;
      }
      var tittel = document.querySelector('#document-titlebar .document-title');
      if (tittel && !document.getElementById('skjold-status')) {
        var s = document.createElement('span');
        s.id = 'skjold-status';
        s.setAttribute('aria-live', 'polite');
        tittel.appendChild(s);
        endret = true;
      }
      if (!document.getElementById('skjold-hoyre')) {
        var før = document.getElementById('closebuttonwrapperseparator');
        nav.insertBefore(lagHøyre(false), før && før.parentNode === nav ? før : null);
        endret = true;
      }
    } else if (rad && mobil && !document.getElementById('skjold-hoyre')) {
      // Mobil: motoren har sin egen ‹ (toolbar-mobile-back, som også kjører closeapp). Del og ⋯ kommer før menyen.
      var meny = document.getElementById('toolbar-hamburger');
      rad.insertBefore(lagHøyre(true), meny && meny.parentNode === rad ? meny : null);
      endret = true;
    }
    if (endret) tegn();
  }
  window.addEventListener('message', function (e) {
    var a = window.app;
    if (!a || !a.map || !a.map.wopi || e.source !== window.parent) return;
    if (!a.map.wopi.PostMessageOrigin || e.origin !== a.map.wopi.PostMessageOrigin) return;
    var m;
    try {
      m = typeof e.data === 'string' ? JSON.parse(e.data) : e.data;
    } catch (x) {
      return;
    }
    if (!m || m.MessageId !== 'Skjold_Tilstand') return;
    tilstand = m.Values || {};
    settTittellinje();
    tegn();
  });
  new MutationObserver(settTittellinje).observe(document.body, { childList: true, subtree: true });
  // Si fra til Drive at tittellinja finnes her (eldre motorer har den ikke, og da viser Drive sin egen linje).
  function meldFra() {
    var a = window.app;
    if (!a || !a.map) return setTimeout(meldFra, 300);
    function send() {
      settTittellinje();
      // Navnet også: etter «gi nytt navn» laster motoren dokumentet på nytt med det nye navnet.
      var w = a.map.wopi || {};
      tilDrive('Skjold_Fanerad', { versjon: 1, navn: w.BaseFileName || '' });
    }
    // Hver gang: motoren laster dokumentet på nytt i samme side etter «gi nytt navn».
    a.map.on('docloaded', send);
    if (a.map._docLoaded) send();
  }

  settLogo();
  settOm();
  navnPåFaner();
  hundreProsent();
  meldFra();
});
