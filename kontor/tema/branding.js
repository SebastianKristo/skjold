/*
 * Skjold Kontor – merkevaren og rammen rundt dokumentet i redigeringsmotoren. Erstatter motorens branding.js.
 * Navnet og lenken på logoen er Skjold Kontor. «Om»-vinduet viser fortsatt versjonen av Collabora Online og
 * LibreOffice, og en linje om at Skjold Kontor bygger på dem (lisensene krever ikke det, men vi vil være tydelige).
 *
 * Oppsettet (fra toppen): én tittellinje (‹, lagret-status, angre/gjør om · navnet i midten · kommentar,
 * modus, Del, søk og ⋯), så fanene, så båndet som et avrundet panel, så siden på en grå flate og statuslinja nederst.
 * Oppsettet er inspirert av vanlige kontorprogrammer, men utseendet, ikonene og fargene er Skjolds egne.
 * Alt her bruker motorens egne, offentlige grep (window.app, prefs, dispatcher). Finnes de ikke (en annen versjon),
 * skjer ingenting, og motoren ser ut som før.
 */
var brandProductName = 'Skjold Kontor';
var brandProductURL = 'https://github.com/SebastianKristo/skjold/blob/main/docs/produkter/skjold-kontor.md';
var brandProductFAQURL = brandProductURL;

// ---------- Appene ----------
// I Skjold Dokument, Regneark, Presentasjon og Kontor (kontor/app, WebView) har appen sitt eget toppfelt, sin egen
// «…»-meny og sin egen formatlinje over tastaturet. Appen kjennes på nettleser-id-en (SkjoldKontorApp/<app>).
// Klassen skjold-app skjuler motorens egne linjer (skjold.css), så det ikke blir dobbelt.
var skjoldApp = /SkjoldKontorApp\//.test(navigator.userAgent || '');
if (skjoldApp) document.documentElement.classList.add('skjold-app');

// ---------- Standardvalg før dokumentet åpnes ----------
// Denne fila kjøres før motoren åpner forbindelsen og sender «load», så valgene her gjelder fra første tegning.
// Bare standarden: har brukeren valgt selv (lagret i nettleseren), gjelder brukerens valg.
(function () {
  var p = window.prefs;
  if (!p || !p._localStorageCache) return;
  function standard(navn, verdi) {
    try {
      if (p.canPersist && window.localStorage.getItem(p._lsKey ? p._lsKey(navn) : navn) !== null) return;
    } catch (e) { /* ingen lagring: bruk standarden */ }
    if (p._localStorageCache[navn] === undefined) p._localStorageCache[navn] = verdi;
  }
  // Siden er hvit med mørk tekst også i mørkt tema. Bare rammen rundt er mørk (som papir på et mørkt bord).
  standard('darkBackgroundForTheme.dark', 'false');
  standard('darkBackgroundForTheme.light', 'false');
  // Stavekontroll mens du skriver, i alle tre programmene.
  standard('text.spellOnline', 'true');
  standard('spreadsheet.spellOnline', 'true');
  standard('presentation.spellOnline', 'true');
})();

window.addEventListener('load', function () {
  var app = function () { return window.app; };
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
  // Fanene: samme ord som i de vanlige kontorpakkene.
  var FANER = { 'Review-tab-label': 'Se gjennom', 'Layout-tab-label': 'Oppsett', 'Draw-tab-label': 'Tegn' };
  function navnPåFaner() {
    for (var id in FANER) {
      var f = document.getElementById(id);
      if (f && f.textContent !== FANER[id]) f.textContent = FANER[id];
    }
  }

  // ---------- Lasteskjermen ----------
  // Temaet (branding.css) viser Skjold-merket over hele vinduet fra første tegning, så ingen ser motoren uten stil.
  // Den tones bort når dokumentet er tegnet, eller etter 25 sekunder (så en feilmelding fra motoren alltid vises).
  var klar = false;
  function vis() {
    if (klar) return;
    klar = true;
    document.documentElement.classList.add('skjold-klar');
  }
  setTimeout(vis, 25000);

  // ---------- Siden: 100 % (litt større på brede skjermer), midt på flaten ----------
  function zoom() {
    var a = app();
    try {
      if (a.map.getDocType() !== 'text' || window.innerWidth < 1100) return;
      var z = a.map.options.zoom;
      // 120 % på store skjermer: arket blir omtrent halvparten av bredden, som i kontorprogrammene på maskinen.
      if (window.innerWidth >= 1800) z += 1;
      a.zoomControl.zoomTo(z, undefined, true);
    } catch (e) { /* ikke så farlig */ }
  }

  // ---------- Tittellinja ----------
  // Drive viser ingen egen linje over motoren. ‹ kjører motorens egen lukkehandling (closeapp): den godtar en celle
  // som er under redigering, og sender UI_Close til Drive. Drive lagrer og går tilbake når lagringen er bekreftet.
  // Del, modus og ⋯ sender Skjold_Knapp til Drive, som åpner sin egen deledialog og sine menyer. Drive sender
  // Skjold_Tilstand (lagret-status, modus og hvilke knapper som skal vises). Meldingene går bare til og fra
  // opprinnelsen Drive oppga i CheckFileInfo (PostMessageOrigin).
  var IKON = {
    tilbake: '<path d="M14.5 5.5 8 12l6.5 6.5"/>',
    angre: '<path d="M9 14 4.5 9.5 9 5"/><path d="M4.5 9.5H14a5.5 5.5 0 0 1 0 11h-3"/>',
    gjør: '<path d="m15 14 4.5-4.5L15 5"/><path d="M19.5 9.5H10a5.5 5.5 0 0 0 0 11h3"/>',
    hake: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
    kommentar: '<path d="M5 5.5h14a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5h-7l-4.5 3.5v-3.5H5A1.5 1.5 0 0 1 3.5 16V7A1.5 1.5 0 0 1 5 5.5z"/>',
    ned: '<path d="m7 10 5 5 5-5"/>',
    del: '<path d="M12 15V4"/><path d="M8 7.5 12 3.5l4 4"/><path d="M8 11H6.5A1.5 1.5 0 0 0 5 12.5v6A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5v-6a1.5 1.5 0 0 0-1.5-1.5H16"/>',
    søk: '<circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 5 5"/>',
    mer: '<circle cx="6" cy="12" r="1.15" fill="currentColor"/><circle cx="12" cy="12" r="1.15" fill="currentColor"/><circle cx="18" cy="12" r="1.15" fill="currentColor"/>',
  };
  var MODUS = { rediger: 'Redigerer', kommentar: 'Kommenterer', se: 'Leser' };
  var tilstand = null;
  function svg(d, s) {
    s = s || 18;
    return '<svg viewBox="0 0 24 24" width="' + s + '" height="' + s + '" fill="none" stroke="currentColor" stroke-width="1.7" ' +
      'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';
  }
  function tilDrive(msgId, args) {
    var a = app();
    if (a && a.map) a.map.fire('postMessage', { msgId: msgId, args: args || {} });
  }
  function knapp(id, tekst, ikon, klasse, vis) {
    var b = document.createElement('button');
    b.type = 'button';
    b.id = id;
    b.className = 'skjold-knapp' + (klasse ? ' ' + klasse : '');
    b.setAttribute('aria-label', tekst);
    b.title = tekst;
    b.innerHTML = (ikon ? svg(IKON[ikon]) : '') + (vis ? '<span>' + vis + '</span>' : '');
    return b;
  }
  // Drive åpner menyen eller dialogen ved knappen: rammen fyller hele vinduet, så koordinatene er de samme der.
  function trykk(navn) {
    return function (e) {
      var r = e.currentTarget.getBoundingClientRect();
      tilDrive('Skjold_Knapp', { knapp: navn, x: Math.round(r.right), y: Math.round(r.bottom), venstre: Math.round(r.left) });
    };
  }
  function uno(k) {
    var a = app();
    if (a && a.map) a.map.sendUnoCommand(k);
  }
  function handling(navn, reserve) {
    return function () {
      var a = app();
      try {
        if (a && a.dispatcher) return a.dispatcher.dispatch(navn);
      } catch (e) { /* bruk reserven */ }
      if (reserve) reserve();
    };
  }
  function tilbake() {
    var a = app();
    if (a && a.dispatcher) a.dispatcher.dispatch('closeapp');
    else tilDrive('UI_Close', {});
  }
  function søk() {
    var a = app();
    try {
      a.map.uiManager.focusSearch();
    } catch (e) {
      uno('.uno:SearchDialog');
    }
  }
  function klokke(ms) {
    var d = new Date(ms);
    return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
  }
  // Beholderne er <span>, ikke <div>: motoren gir alle knapper rett under en <div> sin egen knappestil.
  function lagTopp() {
    var topp = document.createElement('header');
    topp.id = 'skjold-topp';
    topp.setAttribute('role', 'banner');

    var v = document.createElement('span');
    v.className = 'skjold-side venstre';
    var t = knapp('skjold-tilbake', 'Tilbake til Drive', 'tilbake', 'rund');
    t.addEventListener('click', tilbake);
    var s = document.createElement('span');
    s.id = 'skjold-status';
    s.setAttribute('aria-live', 'polite');
    var angre = knapp('skjold-angre', 'Angre', 'angre');
    angre.addEventListener('click', function () { uno('.uno:Undo'); });
    var gjør = knapp('skjold-gjor', 'Gjør om', 'gjør');
    gjør.addEventListener('click', function () { uno('.uno:Redo'); });
    v.appendChild(t);
    v.appendChild(s);
    v.appendChild(angre);
    v.appendChild(gjør);

    var midt = document.createElement('span');
    midt.className = 'skjold-midt';

    var h = document.createElement('span');
    h.id = 'skjold-hoyre';
    h.className = 'skjold-side';
    var kom = knapp('skjold-kommentar', 'Ny kommentar', 'kommentar');
    kom.addEventListener('click', handling('insertcomment', function () { uno('.uno:InsertAnnotation'); }));
    var modus = knapp('skjold-modus', 'Bytt mellom redigering og lesing', null, 'kapsel', 'Redigerer');
    modus.insertAdjacentHTML('beforeend', svg(IKON.ned, 14));
    modus.addEventListener('click', trykk('modus'));
    var del = knapp('skjold-del', 'Del', 'del', 'gull', 'Del');
    del.addEventListener('click', trykk('del'));
    var sk = knapp('skjold-sok', 'Søk i dokumentet', 'søk');
    sk.addEventListener('click', søk);
    var mer = knapp('skjold-mer', 'Mer', 'mer');
    mer.addEventListener('click', trykk('mer'));
    h.appendChild(kom);
    h.appendChild(modus);
    h.appendChild(del);
    h.appendChild(sk);
    h.appendChild(mer);

    topp.appendChild(v);
    topp.appendChild(midt);
    topp.appendChild(h);
    return topp;
  }
  function tegn() {
    var t = tilstand || {};
    var s = document.getElementById('skjold-status');
    if (s) {
      s.className = t.endret ? 'endret' : t.lagret ? 'lagret' : '';
      if (t.endret) {
        s.innerHTML = '<i class="skjold-prikk" aria-hidden="true"></i>';
        s.appendChild(document.createTextNode(t.status || 'Endret'));
        s.title = 'Endringene lagres i Drive av seg selv';
      } else if (t.lagret) {
        s.innerHTML = svg(IKON.hake, 14);
        s.appendChild(document.createTextNode('Lagret'));
        var k = document.createElement('small');
        k.textContent = klokke(t.lagret);
        s.appendChild(k);
        s.title = 'Lagret i Drive kl. ' + klokke(t.lagret);
      } else {
        s.textContent = t.status || '';
        s.title = '';
      }
    }
    var m = document.getElementById('skjold-modus');
    if (m && m.firstChild) {
      m.firstChild.textContent = MODUS[t.modus] || MODUS.rediger;
      m.hidden = !t.modus;
    }
    var vis = { 'skjold-del': t.del, 'skjold-mer': t.mer };
    for (var id in vis) {
      var k2 = document.getElementById(id);
      if (k2) k2.hidden = !vis[id];
    }
    var les = t.modus === 'se';
    ['skjold-angre', 'skjold-gjor', 'skjold-kommentar'].forEach(function (id) {
      var k3 = document.getElementById(id);
      if (k3) k3.hidden = les || (id === 'skjold-kommentar' && t.modus === undefined);
    });
  }
  function mobil() {
    return !!(window.mode && window.mode.isSmallScreenDevice && window.mode.isSmallScreenDevice());
  }
  function settTittellinje() {
    if (skjoldApp) return; // appen har sitt eget toppfelt
    var nav = document.querySelector('.main-nav');
    if (!nav) return;
    if (mobil()) {
      // Mobil: motoren har sin egen linje med ‹ (toolbar-mobile-back). Del og ⋯ står før menyknappen.
      var rad = document.getElementById('toolbar-row');
      if (rad && !document.getElementById('skjold-hoyre')) {
        var h = document.createElement('span');
        h.id = 'skjold-hoyre';
        h.className = 'mobil';
        var del = knapp('skjold-del', 'Del', 'del', 'gull');
        del.addEventListener('click', trykk('del'));
        var mer = knapp('skjold-mer', 'Mer', 'mer');
        mer.addEventListener('click', trykk('mer'));
        h.appendChild(del);
        h.appendChild(mer);
        var meny = document.getElementById('toolbar-hamburger');
        rad.insertBefore(h, meny && meny.parentNode === rad ? meny : null);
        tegn();
      }
      return;
    }
    if (!nav.classList.contains('hasnotebookbar')) return;
    var topp = document.getElementById('skjold-topp');
    if (!topp) {
      topp = lagTopp();
      nav.parentNode.insertBefore(topp, nav);
      document.documentElement.classList.add('skjold-topp');
      tegn();
      // Flaten under har fått mindre plass: la motoren regne ut størrelsen på nytt.
      setTimeout(function () { window.dispatchEvent(new Event('resize')); }, 0);
    }
    // Navnefeltet er motorens eget (klikk for å gi nytt navn, går gjennom WOPI RenameFile). Det blir stående der
    // motoren har det (motoren flytter fanene ved siden av det), og temaet legger det midt i tittellinja.
  }
  // Angre og gjør om er grå når det ikke er noe å angre (motorens egen tilstand).
  function følgTilstand() {
    var a = app();
    if (!a || !a.map) return setTimeout(følgTilstand, 300);
    a.map.on('commandstatechanged', function (e) {
      var id = e.commandName === '.uno:Undo' ? 'skjold-angre' : e.commandName === '.uno:Redo' ? 'skjold-gjor' : null;
      if (!id) return;
      var k = document.getElementById(id);
      if (k) k.disabled = e.state === 'disabled';
    });
  }
  window.addEventListener('message', function (e) {
    var a = app();
    if (!a || !a.map || !a.map.wopi || e.source !== window.parent) return;
    if (!a.map.wopi.PostMessageOrigin || e.origin !== a.map.wopi.PostMessageOrigin) return;
    var m;
    try {
      m = typeof e.data === 'string' ? JSON.parse(e.data) : e.data;
    } catch (x) {
      return;
    }
    if (m && m.MessageId === 'Skjold_App' && skjoldApp) return appHandling(m.Values || {});
    if (!m || m.MessageId !== 'Skjold_Tilstand') return;
    tilstand = m.Values || {};
    settTittellinje();
    tegn();
  });
  // ---------- Broen til appene (Skjold_App inn; Skjold_App_Klar, Skjold_Status, Skjold_Zoom, Skjold_Deler,
  // Skjold_Miniatyr og Skjold_Celle ut) ----------
  // Appen sender motorens vanlige API (Send_UNO_Command osv.) gjennom Drive-siden, og dette for det API-et ikke har.
  // Meldingene går samme vei som Skjold_Tilstand: bare fra Drive (PostMessageOrigin) og bare til Drive.
  var fulgte = {};
  var ventende = {};
  var meldTid = null;
  function meldTilstand(navn, verdi) {
    if (!fulgte[navn] || (verdi !== null && typeof verdi === 'object') || verdi === undefined) return;
    ventende[navn] = String(verdi);
    if (meldTid) return;
    // Samlet: motoren melder mange tilstander på rad når markøren flytter seg.
    meldTid = setTimeout(function () {
      meldTid = null;
      var v = ventende;
      ventende = {};
      tilDrive('Skjold_Status', { tilstander: v });
    }, 60);
  }
  function zoomProsent() {
    try {
      var m = app().map;
      return Math.round(m.zoomToFactor(m.getZoom()) * 100);
    } catch (e) {
      return 0;
    }
  }
  function kjør(navn) {
    var a = app();
    try {
      a.dispatcher.dispatch(navn);
      return true;
    } catch (e) {
      return false;
    }
  }
  // Eksport og utskrift: motoren sender adressen til fila til verten (Download_As) i stedet for å laste ned i
  // rammen, som en app ikke kan ta imot. Bare for denne ene nedlastingen; presentasjonene bruker samme vei ellers.
  function lastNed(type, format) {
    var a = app();
    var w = a.map.wopi;
    if (!w) return;
    var før = w.DownloadAsPostMessage;
    var tid = null;
    function ferdig() {
      w.DownloadAsPostMessage = før;
      a.map.off('postMessage', se);
      clearTimeout(tid);
    }
    function se(e) {
      if (e && e.msgId === 'Download_As') setTimeout(ferdig, 0);
    }
    w.DownloadAsPostMessage = true;
    a.map.on('postMessage', se);
    tid = setTimeout(ferdig, 120000);
    if (type === 'print') {
      a.map.downloadAs('print.pdf', 'pdf', null, 'print');
    } else {
      var navn = w.BaseFileName || 'dokument';
      if (navn.lastIndexOf('.') > 0) navn = navn.slice(0, navn.lastIndexOf('.'));
      a.map.downloadAs(navn + '.' + String(format || 'pdf').replace(/[^a-z0-9]/gi, ''), String(format || 'pdf'));
    }
  }
  // Arkene og lysbildene (motorens «deler»): antallet, hvilket som vises og navnene, til appens ark og stripe.
  function deler() {
    var a = app();
    try {
      var lag = a.map._docLayer || {};
      var antall = a.map.getNumberOfParts ? a.map.getNumberOfParts() : lag._parts;
      var navn = (lag._partNames || []).slice(0, 500).map(function (n) { return String(n || ''); });
      return { antall: Number(antall) || 0, valgt: a.map.getCurrentPartNumber ? a.map.getCurrentPartNumber() : (lag._selectedPart || 0), navn: navn };
    } catch (e) {
      return null;
    }
  }
  var delTid = null;
  function meldDeler() {
    clearTimeout(delTid);
    delTid = setTimeout(function () {
      var d = deler();
      if (d && d.antall) tilDrive('Skjold_Deler', d);
      if (stripe) miniatyrer();
    }, 120);
  }
  // Lysbildestripa i appen: små bilder av lysbildene (motorens egne forhåndsvisninger). Egne id-er fra 90000, så de
  // ikke blandes med motorens egen liste.
  var stripe = false;
  var MINI = 90000;
  function miniatyr(nr) {
    var a = app();
    try {
      a.map.getPreview(MINI + nr, nr, 240, 135, { autoUpdate: false, fetchThumbnail: true });
    } catch (e) { /* eldre motor: appen viser nummer i stedet */ }
  }
  function miniatyrer() {
    var d = deler();
    if (!d) return;
    for (var i = 0; i < Math.min(d.antall, 80); i++) miniatyr(i);
  }
  function bildeFra(t) {
    if (!t) return '';
    if (typeof t === 'string') return t;
    if (t.src) return t.src;
    if (t.toDataURL) return t.toDataURL('image/jpeg', 0.8);
    return '';
  }
  function appHandling(v) {
    var a = app();
    if (!a || !a.map) return;
    // Telefon: motorens mobilpaneler (format, sett inn, kommentarer). Nettbrett: sidepanelet.
    var mobilPanel = !!a.map.mobileTopBar;
    switch (v.handling) {
      case 'folg':
        fulgte = {};
        (v.kommandoer || []).forEach(function (k) {
          fulgte[k] = true;
          try {
            meldTilstand(k, a.map.stateChangeHandler.getItemValue(k));
          } catch (e) { /* ingen tilstand ennå */ }
        });
        break;
      case 'ferdig':
        // Lukk tastaturet: ta fokus fra skrivefeltet til motoren.
        if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
        break;
      case 'format':
        if (!(mobilPanel && kjør('mobile_wizard'))) uno('.uno:SidebarDeck.PropertyDeck');
        break;
      case 'kommentarer':
        if (!(mobilPanel && kjør('comment_wizard'))) kjør('showcommentsnavigator');
        break;
      case 'ny-kommentar':
        if (!kjør('insertcomment')) uno('.uno:InsertAnnotation');
        break;
      case 'sett-inn':
        if (mobilPanel) kjør('insertion_mobile_wizard');
        break;
      case 'zoom':
        try {
          if (v.retning > 0) a.map.zoomIn(1, null, true);
          else if (v.retning < 0) a.map.zoomOut(1, null, true);
          else a.map.setZoom(a.map.options.zoom, null, true);
        } catch (e) { /* ikke så farlig */ }
        setTimeout(function () { tilDrive('Skjold_Zoom', { prosent: zoomProsent() }); }, 300);
        break;
      case 'spill-av':
        // I appens vindu: iPhone har ikke fullskjerm for rammer.
        try {
          var start = v.fraDette ? a.map.getCurrentPartNumber() : 0;
          a.map.fire(window.canvasSlideshowEnabled ? 'newpresentinwindow' : 'presentinwindow', { startSlideNumber: start });
        } catch (e) {
          kjør('presentinwindow');
        }
        break;
      case 'last-ned':
        lastNed(v.type, v.format);
        break;
      case 'side':
        // Arkene i regnearket og lysbildene: motorens eget API for deler (samme som fanene og lysbildelista bruker).
        try {
          var d = deler() || { antall: 0, valgt: 0 };
          if (v.gjør === 'ny') a.map.insertPage(d.valgt + 1);
          else if (v.gjør === 'dupliser') a.map.duplicatePage();
          else if (v.gjør === 'gå' && v.nr >= 0 && v.nr < d.antall) a.map.setPart(Number(v.nr));
        } catch (e) {
          if (v.gjør === 'ny') uno(a.map.getDocType && a.map.getDocType() === 'spreadsheet' ? '.uno:Insert' : '.uno:InsertPage');
        }
        meldDeler();
        break;
      case 'stripe':
        // Appen viser lysbildene selv: skjul motorens liste og send bildene.
        if (typeof a.map.getPreview !== 'function') break;
        stripe = true;
        document.documentElement.classList.add('skjold-app-stripe');
        setTimeout(function () { window.dispatchEvent(new Event('resize')); }, 0);
        meldDeler();
        break;
      case 'tast':
        // Tab har ingen UNO-kommando: send tasten som om den ble trykket (UNO-tastekoden for Tab er 1282).
        if (v.tast !== 'tab') break;
        try {
          if (a.map._docLayer && a.map._docLayer.postKeyboardEvent) {
            a.map._docLayer.postKeyboardEvent('input', 9, 1282);
            a.map._docLayer.postKeyboardEvent('up', 0, 1282);
          } else if (window.app && window.app.socket) {
            window.app.socket.sendMessage('key type=input char=9 key=1282');
            window.app.socket.sendMessage('key type=up char=0 key=1282');
          }
        } catch (e) { /* motoren bestemmer */ }
        break;
    }
  }
  function appKlar() {
    if (!skjoldApp) return;
    var a = app();
    if (!a || !a.map) return setTimeout(appKlar, 300);
    a.map.on('commandstatechanged', function (e) {
      if (e && e.commandName) meldTilstand(e.commandName, e.state);
    });
    // Arkene og lysbildene (nytt, slettet, flyttet, et annet valgt).
    a.map.on('updateparts', meldDeler);
    a.map.on('tilepreview', function (e) {
      if (!stripe || !e || Number(e.id) < MINI) return;
      var b = bildeFra(e.tile);
      if (b) tilDrive('Skjold_Miniatyr', { nr: Number(e.id) - MINI, bilde: b });
    });
    var nyTid = {};
    a.map.on('invalidatepreview', function (e) {
      // Et lysbilde er endret: nytt bilde av det (samlet, motoren melder mange endringer mens du skriver).
      if (!stripe || !e) return;
      var nr = typeof e.part === 'number' ? e.part : Number(e.id);
      if (!(nr >= 0) || nr >= MINI) return;
      clearTimeout(nyTid[nr]);
      nyTid[nr] = setTimeout(function () { miniatyr(nr); }, 700);
    });
    // Regneark: cellen markøren står i og innholdet (formelen) der, til innholdsfeltet over tastaturet.
    var celle = { adresse: '', innhold: '' };
    var celleTid = null;
    function meldCelle() {
      clearTimeout(celleTid);
      celleTid = setTimeout(function () { tilDrive('Skjold_Celle', celle); }, 60);
    }
    a.map.on('cellformula', function (e) {
      celle.innhold = e && typeof e.formula === 'string' ? e.formula : '';
      meldCelle();
    });
    a.map.on('celladdress', function (e) {
      celle.adresse = e && typeof e.address === 'string' ? e.address : '';
      meldCelle();
    });
    function klar() {
      // Dokument: hvitt ark i hele bredden (skjold.css).
      try {
        if (a.map.getDocType && a.map.getDocType() === 'text') document.documentElement.classList.add('skjold-app-tekst');
      } catch (e) { /* bare utseendet */ }
      // Rett i redigering: på telefon og nettbrett starter motoren med en «Rediger»-knapp, som appen ikke viser.
      try {
        if (a.map.isReadOnlyMode() && a.map.wopi && a.map.wopi.UserCanWrite && !window.app.isReadOnly()) a.map._switchToEditMode();
      } catch (e) { /* motoren bestemmer */ }
      tilDrive('Skjold_App_Klar', { versjon: 2, mobil: !!a.map.mobileTopBar, zoom: zoomProsent() });
      meldDeler();
      // Linjene som er skjult, har tatt plass: la motoren regne ut størrelsen på nytt.
      setTimeout(function () { window.dispatchEvent(new Event('resize')); }, 0);
    }
    a.map.on('docloaded', function (e) { if (!e || e.status !== false) klar(); });
    if (a.map._docLoaded) klar();
  }

  var vent = null;
  new MutationObserver(function () {
    // Samlet: mange endringer i ett trekk gir ett kall.
    if (vent) return;
    vent = requestAnimationFrame(function () {
      vent = null;
      settTittellinje();
      navnPåFaner();
      var t = document.querySelectorAll('[id*="onboarding"]');
      for (var i = 0; i < t.length; i++) byttNavn(t[i]);
    });
  }).observe(document.body, { childList: true, subtree: true });
  // Si fra til Drive at tittellinja finnes her (eldre motorer har den ikke, og da viser Drive sin egen linje).
  function meldFra() {
    var a = app();
    if (!a || !a.map) return setTimeout(meldFra, 300);
    function send() {
      settTittellinje();
      // Navnet også: etter «gi nytt navn» laster motoren dokumentet på nytt med det nye navnet.
      var w = a.map.wopi || {};
      tilDrive('Skjold_Fanerad', { versjon: 2, navn: w.BaseFileName || '' });
    }
    function lastet() {
      send();
      zoom();
      // Litt tid til første tegning før lasteskjermen tones bort.
      setTimeout(vis, 120);
    }
    // Hver gang: motoren laster dokumentet på nytt i samme side etter «gi nytt navn».
    a.map.on('docloaded', function (e) { if (!e || e.status !== false) lastet(); });
    if (a.map._docLoaded) lastet();
  }

  settLogo();
  settOm();
  navnPåFaner();
  følgTilstand();
  meldFra();
  appKlar();
});
