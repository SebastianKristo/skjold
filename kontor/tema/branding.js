/*
 * Skjold Kontor – merkevaren og rammen rundt dokumentet i redigeringsmotoren. Erstatter motorens branding.js.
 * Navnet og lenken på logoen er Skjold Kontor. «Om»-vinduet viser fortsatt versjonen av Collabora Online og
 * LibreOffice, og en linje om at Skjold Kontor bygger på dem (lisensene krever ikke det, men vi vil være tydelige).
 *
 * Oppsettet (fra toppen): én tittellinje («Lagre automatisk», Hjem, Lagre, Angre, Gjør om, Skriv ut og ⋯ · navnet og
 * lagringsstatusen i midten · kommentarer, «Redigerer ⌄», Del og søk), så fanene, så båndet, så arket på en mørk flate
 * og statuslinja nederst (side, ord, språk · Fokus, visningene og zoom med glidebryter).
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
// iOS setter også et visningssignal i Drive sin direkte dokumentramme.
// Det erstatter ingen kontroll av opprinnelse, tillatelser eller meldinger.
var skjoldApp = /SkjoldKontorApp\//.test(navigator.userAgent || '') ||
  (window.__skjoldDokumentflate === true && window.parent !== window &&
    window.parent === window.top && window.name === 'kontor-ramme');
if (skjoldApp) document.documentElement.classList.add('skjold-app');

// ---------- Mac- og Windows-programmene ----------
// Skjold Dokument, Regneark og Presentasjon for Mac og Windows (kontor/desktop) legger window.__skjoldSkrivebord inn i
// alle rammene i dokumentvinduet før sidene lastes ({os: 'mac' | 'windows', app: 'dokument' | …}). På Mac er
// tittellinja skjult, så trafikklysene står i Skjolds tittellinje, og vinduet flyttes ved å dra i den.
var skjoldSkrivebord = (function () {
  var s = window.__skjoldSkrivebord;
  if (s && typeof s === 'object' && /^(mac|windows|linux)$/.test(s.os)) return { os: s.os, app: String(s.app || '') };
  return null;
})();
if (skjoldSkrivebord) document.documentElement.classList.add('skjold-skrivebord', 'skjold-' + skjoldSkrivebord.os);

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
  // Fanene: samme ord og samme rekkefølge som i de vanlige kontorpakkene (rekkefølgen settes i skjold.css med order).
  // Dokument: Hjem, Sett inn, Tegn, Utforming, Oppsett, Referanser, Korrektur, Visning.
  // Regneark: Hjem, Sett inn, Tegn, Sideoppsett, Formler, Data, Se gjennom, Visning.
  var FANER = {
    text: { 'Review-tab-label': 'Korrektur', 'Layout-tab-label': 'Oppsett', 'Draw-tab-label': 'Tegn', 'Format-tab-label': 'Utforming', 'View-tab-label': 'Visning' },
    spreadsheet: { 'Review-tab-label': 'Se gjennom', 'Layout-tab-label': 'Sideoppsett', 'Draw-tab-label': 'Tegn', 'Formula-tab-label': 'Formler', 'View-tab-label': 'Visning' },
    presentation: { 'Review-tab-label': 'Se gjennom', 'Layout-tab-label': 'Oppsett', 'Draw-tab-label': 'Tegn', 'View-tab-label': 'Visning' },
  };
  function doktype() {
    try {
      return app().map.getDocType();
    } catch (e) {
      return '';
    }
  }
  function navnPåFaner() {
    var faner = FANER[doktype()] || FANER.text;
    for (var id in faner) {
      var f = document.getElementById(id);
      if (f && f.textContent !== faner[id]) f.textContent = faner[id];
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
  // Noen filer trenger et svar før de kan åpnes: tekstimporten for .csv og passordet til en låst fil. Da må lasteskjermen
  // bort med en gang, ellers ligger spørsmålet skjult bak den.
  var spør = setInterval(function () {
    if (klar) return clearInterval(spør);
    var d = document.querySelectorAll('.jsdialog-container, .vex-dialog, .modalpopup');
    for (var i = 0; i < d.length; i++) if (d[i].offsetWidth) return vis();
  }, 250);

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
  // Drive viser ingen egen linje over motoren. Oppsettet er som i kontorprogrammene på Mac:
  //   venstre: «Lagre automatisk», Hjem, Lagre, Angre, Gjør om, Skriv ut og ⋯
  //   midten:  navnet (motorens eget felt: klikk for å gi nytt navn) og lagringsstatusen
  //   høyre:   kommentarer, «Redigerer ⌄» (Redigerer / Ser gjennom / Viser), Del ⌄ i Skjold-gull og søk
  // Hjem i nettleseren kjører motorens egen lukkehandling (closeapp): den godtar en celle som er under redigering, og
  // sender UI_Close til Drive. Drive lagrer og går tilbake når lagringen er bekreftet. I Mac- og Windows-programmet
  // viser Hjem startvinduet, og dokumentet blir stående åpent.
  // Del og ⋯ sender Skjold_Knapp til Drive, som åpner sin egen deledialog og meny. Drive sender Skjold_Tilstand
  // (lagret-status, modus og hvilke knapper som skal vises). Meldingene går bare til og fra opprinnelsen Drive oppga i
  // CheckFileInfo (PostMessageOrigin).
  var IKON = {
    tilbake: '<path d="M14.5 5.5 8 12l6.5 6.5"/>',
    hjem: '<path d="M4 10.5 12 4l8 6.5"/><path d="M6 9v10.5h4.5v-5.5h3v5.5H18V9"/>',
    lagre: '<path d="M5 3.5h11l3.5 3.5v12a1.5 1.5 0 0 1-1.5 1.5H5a1.5 1.5 0 0 1-1.5-1.5V5A1.5 1.5 0 0 1 5 3.5z"/><path d="M7.5 3.5v5h8v-5M7.5 20.5v-6h9v6"/>',
    angre: '<path d="M9 14 4.5 9.5 9 5"/><path d="M4.5 9.5H14a5.5 5.5 0 0 1 0 11h-3"/>',
    gjør: '<path d="m15 14 4.5-4.5L15 5"/><path d="M19.5 9.5H10a5.5 5.5 0 0 0 0 11h3"/>',
    skrivUt: '<path d="M6.5 9V3.5h11V9"/><rect x="3.5" y="9" width="17" height="7.5" rx="1.5"/><path d="M6.5 14h11v6.5h-11z"/>',
    hake: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
    kommentar: '<path d="M5 5.5h14a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5h-7l-4.5 3.5v-3.5H5A1.5 1.5 0 0 1 3.5 16V7A1.5 1.5 0 0 1 5 5.5z"/>',
    blyant: '<path d="M4 20l1-4.5L16 4.5a2.1 2.1 0 0 1 3 3L8 18.5z"/><path d="M14.5 6 18 9.5"/>',
    øye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>',
    gjennomgang: '<path d="M13 3.5H6.5A1.5 1.5 0 0 0 5 5v14a1.5 1.5 0 0 0 1.5 1.5h4"/><path d="m14 20 .7-3 4.8-4.9a1.6 1.6 0 0 1 2.3 2.3L17 19.3z"/><path d="M8 8h6M8 11.5h4"/>',
    ned: '<path d="m7 10 5 5 5-5"/>',
    del: '<path d="M12 15V4"/><path d="M8 7.5 12 3.5l4 4"/><path d="M8 11H6.5A1.5 1.5 0 0 0 5 12.5v6A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5v-6a1.5 1.5 0 0 0-1.5-1.5H16"/>',
    søk: '<circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 5 5"/>',
    mer: '<circle cx="6" cy="12" r="1.15" fill="currentColor"/><circle cx="12" cy="12" r="1.15" fill="currentColor"/><circle cx="18" cy="12" r="1.15" fill="currentColor"/>',
    fokus: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
    utskrift: '<path d="M6.5 3.5h7l4 4v13h-11z"/><path d="M13.5 3.5v4h4M9 12h6M9 15h6"/>',
    web: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.5 2.5 3.5 5.5 3.5 8.5s-1 6-3.5 8.5c-2.5-2.5-3.5-5.5-3.5-8.5s1-6 3.5-8.5z"/>',
    disposisjon: '<path d="M4 6h16M8 10.5h12M8 15h12M4 19.5h16"/>',
    rutenett: '<rect x="3.5" y="4" width="17" height="16" rx="1.5"/><path d="M3.5 9.3h17M3.5 14.7h17M9.2 4v16M14.8 4v16"/>',
    sideoppsett: '<path d="M6.5 3.5h7l4 4v13h-11z"/><path d="M13.5 3.5v4h4"/>',
    sideskift: '<path d="M6 9V4.5h12V9M6 15v4.5h12V15M3.5 12h2M8 12h2M12 12h2M16 12h2M20 12h.5"/>',
    minus: '<path d="M6 12h12"/>',
    pluss: '<path d="M12 6v12M6 12h12"/>',
    tilgjengelig: '<circle cx="12" cy="4.8" r="1.7"/><path d="M5 8.5c2.5.8 4.5 1 7 1s4.5-.2 7-1M12 9.5v4.5M12 14l-3 6.5M12 14l3 6.5"/>',
  };
  var MODUS = { rediger: 'Redigerer', kommentar: 'Kommenterer', se: 'Viser' };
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
  // Til Mac- og Windows-programmet: Drive-siden (øverste ramme) har et lite skript fra programmet som tar imot
  // { skjoldVindu: … } fra denne rammen og sender det videre (flytt vinduet, vis startvinduet, lagre en fil).
  function tilVindu(verdier, overfør) {
    var a = app();
    var mål = a && a.map && a.map.wopi && a.map.wopi.PostMessageOrigin;
    if (!skjoldSkrivebord || window.parent === window || !mål || mål === '*') return;
    try {
      window.parent.postMessage(verdier, mål, overfør || []);
    } catch (e) { /* programmet bestemmer */ }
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
  function uno(k, args) {
    var a = app();
    if (a && a.map) a.map.sendUnoCommand(k, args);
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
  function hjem() {
    if (skjoldSkrivebord) tilVindu({ skjoldVindu: 'hjem' });
    else tilbake();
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
  function melding(tekst) {
    var m = document.getElementById('skjold-melding');
    if (!m) {
      m = document.createElement('div');
      m.id = 'skjold-melding';
      m.setAttribute('role', 'status');
      document.body.appendChild(m);
    }
    m.textContent = tekst;
    m.classList.add('vis');
    clearTimeout(melding.tid);
    melding.tid = setTimeout(function () { m.classList.remove('vis'); }, 3800);
  }

  // ---------- «Lagre automatisk» ----------
  // På (standard): motoren lagrer fortløpende i Skjold Drive, og hver lagring blir en versjon.
  // Av: tittellinja viser «Ikke lagret» fra første endring til du trykker Lagre (⌘/Ctrl+S). Motoren tar likevel vare på
  // endringene i bakgrunnen, så ingenting går tapt om vinduet lukkes (det kan ikke skrus av i motoren).
  // Valget huskes i nettleseren (og i programmet) for alle dokumenter.
  var NØKKEL_AUTO = 'skjold.lagreAutomatisk';
  function autoLagring() {
    try {
      return window.localStorage.getItem(NØKKEL_AUTO) !== 'av';
    } catch (e) {
      return true;
    }
  }
  var ulagret = false;
  var venterLagring = 0;
  function settAuto(på) {
    try {
      window.localStorage.setItem(NØKKEL_AUTO, på ? 'på' : 'av');
    } catch (e) { /* bare i denne økten */ }
    if (på && ulagret) lagre();
    ulagret = false;
    tegn();
  }
  function lagre() {
    venterLagring = Date.now();
    uno('.uno:Save');
    tegn();
  }

  // ---------- Modus: Redigerer / Ser gjennom / Viser ----------
  // Redigerer: vanlig redigering. Ser gjennom: endringene spores (motorens «Spor endringer»), så andre kan godta eller
  // avvise dem. Viser: bare lesing i dette vinduet. Har brukeren bare lesetilgang (Drive sier modus «se»), står
  // knappen som «Viser» uten meny.
  var sporer = false;
  var lokalModus = 'rediger';
  function sporKommando() {
    var t = doktype();
    return t === 'text' ? '.uno:TrackChanges' : t === 'spreadsheet' ? '.uno:TraceChangeMode' : '';
  }
  function settModus(m) {
    var a = app();
    if (!a || !a.map) return;
    var les = m === 'visning';
    try {
      if (les && !a.map.isReadOnlyMode()) a.map.setPermission('readonly');
      if (!les && a.map.isReadOnlyMode()) a.map.setPermission('edit');
    } catch (e) { /* motoren bestemmer */ }
    var k = sporKommando();
    if (k && !les && (m === 'gjennomgang') !== sporer) uno(k);
    lokalModus = m;
    tegn();
  }
  var MODUSVALG = [
    { id: 'rediger', tittel: 'Redigerer', tekst: 'Gjør alle slags endringer', ikon: 'blyant' },
    { id: 'gjennomgang', tittel: 'Ser gjennom', tekst: 'Foreslå endringer og legg til kommentarer', ikon: 'gjennomgang' },
    { id: 'visning', tittel: 'Viser', tekst: 'Se filen uten å gjøre endringer', ikon: 'øye' },
  ];
  function lukkMeny() {
    var m = document.getElementById('skjold-meny');
    if (m) m.remove();
    document.removeEventListener('mousedown', utenfor, true);
    document.removeEventListener('keydown', escape, true);
  }
  function utenfor(e) {
    var m = document.getElementById('skjold-meny');
    if (m && !m.contains(e.target) && !(e.target.closest && e.target.closest('#skjold-modus'))) lukkMeny();
  }
  function escape(e) {
    if (e.key === 'Escape') lukkMeny();
  }
  function modusMeny(e) {
    if (document.getElementById('skjold-meny')) return lukkMeny();
    var r = e.currentTarget.getBoundingClientRect();
    var m = document.createElement('div');
    m.id = 'skjold-meny';
    m.setAttribute('role', 'menu');
    MODUSVALG.forEach(function (v) {
      if (v.id === 'gjennomgang' && !sporKommando()) return;
      var b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('role', 'menuitemradio');
      b.setAttribute('aria-checked', String(lokalModus === v.id));
      b.innerHTML = '<i>' + (lokalModus === v.id ? svg(IKON.hake, 14) : '') + '</i>' + svg(IKON[v.ikon], 18) +
        '<span><b></b><small></small></span>';
      b.querySelector('b').textContent = v.tittel;
      b.querySelector('small').textContent = v.tekst;
      b.addEventListener('click', function () {
        lukkMeny();
        settModus(v.id);
      });
      m.appendChild(b);
    });
    document.body.appendChild(m);
    m.style.top = Math.round(r.bottom + 6) + 'px';
    m.style.left = Math.max(8, Math.round(r.right - m.offsetWidth)) + 'px';
    var første = m.querySelector('button[aria-checked="true"]') || m.querySelector('button');
    if (første) første.focus();
    document.addEventListener('mousedown', utenfor, true);
    document.addEventListener('keydown', escape, true);
  }

  // Beholderne er <span>, ikke <div>: motoren gir alle knapper rett under en <div> sin egen knappestil.
  function lagTopp() {
    var topp = document.createElement('header');
    topp.id = 'skjold-topp';
    topp.setAttribute('role', 'banner');

    var v = document.createElement('span');
    v.className = 'skjold-side venstre';
    // «Lagre automatisk» med bryter.
    var auto = document.createElement('label');
    auto.id = 'skjold-auto';
    auto.title = 'Lagre automatisk i Skjold Drive';
    auto.innerHTML = '<span>Lagre automatisk</span><input type="checkbox" role="switch"><i aria-hidden="true"></i>';
    var boks = auto.querySelector('input');
    if (!skjoldSkrivebord) boks.setAttribute('aria-label', 'Lagre automatisk');
    boks.checked = autoLagring();
    boks.addEventListener('change', function () { settAuto(boks.checked); });
    var hj = knapp('skjold-hjem', skjoldSkrivebord ? 'Hjem (startvinduet)' : 'Tilbake til Drive', 'hjem');
    hj.addEventListener('click', hjem);
    var lg = knapp('skjold-lagre', 'Lagre (⌘S)', 'lagre');
    lg.addEventListener('click', lagre);
    var angre = knapp('skjold-angre', 'Angre (⌘Z)', 'angre');
    angre.addEventListener('click', function () { uno('.uno:Undo'); });
    var gjør = knapp('skjold-gjor', 'Gjør om (⌘Y)', 'gjør');
    gjør.addEventListener('click', function () { uno('.uno:Redo'); });
    var su = knapp('skjold-skriv-ut', 'Skriv ut (⌘P)', 'skrivUt');
    su.addEventListener('click', skrivUt);
    var mer = knapp('skjold-mer', 'Mer', 'mer');
    mer.addEventListener('click', trykk('mer'));
    [auto, hj, lg, angre, gjør, su, mer].forEach(function (k) { v.appendChild(k); });

    var midt = document.createElement('span');
    midt.className = 'skjold-midt';
    var s = document.createElement('span');
    s.id = 'skjold-status';
    s.setAttribute('aria-live', 'polite');
    midt.appendChild(s);

    var h = document.createElement('span');
    h.id = 'skjold-hoyre';
    h.className = 'skjold-side';
    var kom = knapp('skjold-kommentar', 'Kommentarer', 'kommentar');
    kom.addEventListener('click', handling('showcommentsnavigator', function () { uno('.uno:InsertAnnotation'); }));
    var modus = knapp('skjold-modus', 'Redigerer, ser gjennom eller viser', 'blyant', 'kapsel', 'Redigerer');
    modus.insertAdjacentHTML('beforeend', svg(IKON.ned, 14));
    modus.addEventListener('click', modusMeny);
    var del = knapp('skjold-del', 'Del', 'del', 'gull', 'Del');
    del.insertAdjacentHTML('beforeend', svg(IKON.ned, 14));
    del.addEventListener('click', trykk('del'));
    var sk = knapp('skjold-sok', 'Søk i dokumentet (⌘F)', 'søk');
    sk.addEventListener('click', søk);
    h.appendChild(kom);
    h.appendChild(modus);
    h.appendChild(del);
    if (!skjoldSkrivebord) {
      sk.insertAdjacentHTML('beforeend', '<span>Søk</span>');
      kom.insertAdjacentHTML('beforeend', '<span>Kommentarer</span>');
      hj.insertAdjacentHTML('beforeend', '<span class="sk-program"></span>');
      hj.parentNode.insertBefore(hj, auto);
    }
    h.appendChild(sk);

    topp.appendChild(v);
    topp.appendChild(midt);
    topp.appendChild(h);

    // Mac-programmet: vinduet flyttes ved å dra i tomme deler av tittellinja, og dobbeltklikk zoomer (som i macOS).
    // Nyere utgaver av programmet gjør dette selv (window.__skjoldDraHandtert), så det ikke skjer to ganger.
    if (skjoldSkrivebord && skjoldSkrivebord.os === 'mac' && !window.__skjoldDraHandtert) {
      topp.addEventListener('mousedown', function (e) {
        if (e.button !== 0 || e.target.closest('button, input, label, a, #document-titlebar, #skjold-meny')) return;
        if (e.detail === 2) tilVindu({ skjoldVindu: 'zoom' });
        else tilVindu({ skjoldVindu: 'dra' });
      });
    }
    return topp;
  }
  function tegn() {
    var t = tilstand || {};
    var auto = autoLagring();
    if (t.endret && !auto) ulagret = true;
    // Lagret etter at brukeren trykket Lagre: ikke lenger «Ikke lagret».
    if (venterLagring && !t.endret && t.lagret) {
      venterLagring = 0;
      ulagret = false;
    }
    var s = document.getElementById('skjold-status');
    if (s) {
      s.className = '';
      s.title = '';
      if (t.modus && t.modus !== 'rediger') {
        s.textContent = t.status || '';
      } else if (!auto && (ulagret || venterLagring)) {
        s.className = 'endret';
        s.textContent = venterLagring ? 'Lagrer …' : 'Ikke lagret';
        s.title = 'Trykk Lagre (⌘S) for å lagre i Skjold Drive';
      } else if (t.endret) {
        s.className = 'endret';
        s.innerHTML = '<i class="skjold-prikk" aria-hidden="true"></i>';
        s.appendChild(document.createTextNode('Lagrer …'));
        s.title = 'Endringene lagres i Skjold Drive av seg selv';
      } else if (t.lagret) {
        s.className = 'lagret';
        s.textContent = 'Lagret';
        s.title = 'Lagret i Skjold Drive kl. ' + klokke(t.lagret);
      } else {
        s.textContent = t.status || '';
      }
    }
    var boks = document.querySelector('#skjold-auto input');
    if (boks) boks.checked = auto;
    var lg = document.getElementById('skjold-lagre');
    if (lg) lg.classList.toggle('viktig', !auto && ulagret);
    var m = document.getElementById('skjold-modus');
    if (m) {
      var kanEndre = !t.modus || t.modus === 'rediger';
      var vist = kanEndre ? lokalModus : 'visning';
      var valg = MODUSVALG.filter(function (x) { return x.id === vist; })[0] || MODUSVALG[0];
      var tekst = kanEndre ? valg.tittel : MODUS[t.modus] || 'Viser';
      var spans = m.querySelectorAll('span');
      if (spans[0]) spans[0].textContent = tekst;
      m.firstChild.outerHTML = svg(IKON[kanEndre ? valg.ikon : 'øye']);
      m.disabled = !kanEndre;
      m.hidden = !t.modus;
    }
    var vis = { 'skjold-del': t.del, 'skjold-mer': t.mer };
    for (var id in vis) {
      var k2 = document.getElementById(id);
      if (k2) k2.hidden = !vis[id];
    }
    var les = (t.modus && t.modus !== 'rediger' && t.modus !== 'kommentar') || lokalModus === 'visning';
    ['skjold-angre', 'skjold-gjor', 'skjold-lagre', 'skjold-auto'].forEach(function (id) {
      var k3 = document.getElementById(id);
      if (k3) k3.hidden = !!les;
    });
    var kom = document.getElementById('skjold-kommentar');
    if (kom) kom.hidden = t.modus === undefined;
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
    if (!skjoldSkrivebord) {
      var type = doktype() || 'text';
      if (document.documentElement.dataset.kontor !== type) {
        document.documentElement.dataset.kontor = type;
        Object.keys(IKON).forEach(function (n) { IKON[n] = skjoldIkoner.nettikon(n) || IKON[n]; });
      }
    }
    var topp = document.getElementById('skjold-topp');
    if (!topp) {
      topp = lagTopp();
      nav.parentNode.insertBefore(topp, nav);
      document.documentElement.classList.add('skjold-topp');
      tegn();
      // Flaten under har fått mindre plass: la motoren regne ut størrelsen på nytt.
      setTimeout(function () { window.dispatchEvent(new Event('resize')); }, 0);
    }
    if (!skjoldSkrivebord) {
      var merke = topp.querySelector('.sk-program');
      var navn = { text: 'Dokument', spreadsheet: 'Regneark', presentation: 'Presentasjon' }[doktype()] || 'Dokument';
      if (merke && merke.textContent !== navn) {
        merke.textContent = navn;
        merke.previousElementSibling.outerHTML = svg(skjoldIkoner.nettikon(navn.toLowerCase()), 22);
      }
    }
    // Navnefeltet er motorens eget (klikk for å gi nytt navn, går gjennom WOPI RenameFile). Det blir stående der
    // motoren har det (motoren flytter fanene ved siden av det), og temaet legger det midt i tittellinja.
    // Statusen («Lagret», «Ikke lagret») står rett etter navnet.
    var s = document.getElementById('skjold-status');
    var dt = document.querySelector('#document-titlebar .document-title');
    if (s && dt && s.parentNode !== dt) dt.appendChild(s);
    statuslinje();
  }
  // Angre og gjør om er grå når det ikke er noe å angre (motorens egen tilstand). Spor endringer følges for modusen.
  function følgTilstand() {
    var a = app();
    if (!a || !a.map) return setTimeout(følgTilstand, 300);
    // Motorens «Lagret»-hint er festet til dens egen lagreknapp, som er skjult her. Da havnet det øverst til venstre, over
    // navnet på programmet. Fest det til lagreknappen i tittellinja.
    try {
      var lagring = a.definitions.saveState.prototype;
      var visHint = lagring.showSavedTooltip;
      lagring.showSavedTooltip = function () {
        if (this.saveEle && this.saveEle.offsetWidth) return visHint.call(this);
        var k = document.getElementById('skjold-lagre');
        if (k && k.offsetWidth) a.map.uiManager.showTimedTooltip(k, 'Lagret', 1500);
      };
    } catch (e) { /* motoren viser det som før */ }
    a.map.on('commandresult', function (e) {
      if (!e || e.commandName !== '.uno:Save' || e.success === false) return;
      venterLagring = 0;
      ulagret = false;
      tegn();
    });
    // ⌘S / Ctrl+S: motoren lagrer selv. Statusen viser «Lagrer …» til lagringen er ferdig.
    document.addEventListener('keydown', function (e) {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && (e.key === 's' || e.key === 'S')) {
        venterLagring = Date.now();
        tegn();
      }
    }, true);
    a.map.on('commandstatechanged', function (e) {
      if (e.commandName === '.uno:TrackChanges' || e.commandName === '.uno:TraceChangeMode') {
        sporer = e.state === 'true';
        if (sporer && lokalModus === 'rediger') lokalModus = 'gjennomgang';
        if (!sporer && lokalModus === 'gjennomgang') lokalModus = 'rediger';
        tegn();
        return;
      }
      var id = e.commandName === '.uno:Undo' ? 'skjold-angre' : e.commandName === '.uno:Redo' ? 'skjold-gjor' : null;
      if (!id) return;
      var k = document.getElementById(id);
      if (k) k.disabled = e.state === 'disabled';
    });
  }

  // ---------- Skriv ut ----------
  // Nettleseren: motorens egen utskrift. Mac og Windows: motoren lager en PDF, og programmet åpner den i systemets
  // PDF-visning med utskrift (vevvisningen i programmene har ingen utskriftsdialog for rammer).
  function skrivUt() {
    if (skjoldSkrivebord) return eksporter('pdf', { formål: 'skriv-ut' });
    if (!kjør('print')) uno('.uno:Print');
  }

  // ---------- Eksport til programmet (Lagre en kopi, Eksporter, Skriv ut) ----------
  // Motoren lager fila (downloadAs) og sier fra med Download_As (bare for denne ene eksporten). Adressen er på motorens
  // egen opprinnelse, så rammen kan hente fila selv og gi den videre til programmet. Én eksport om gangen.
  var eksportPågår = false;
  function eksporter(format, ekstra) {
    var a = app();
    format = String(format || 'pdf').toLowerCase().replace(/[^a-z0-9]/g, '');
    if (!a || !a.map || !a.map.wopi || !format) return;
    if (eksportPågår) return melding('Vent litt, forrige fil lages fortsatt.');
    eksportPågår = true;
    var w = a.map.wopi;
    var før = w.DownloadAsPostMessage;
    var tid = null;
    function ferdig() {
      w.DownloadAsPostMessage = før;
      a.map.off('postMessage', se);
      clearTimeout(tid);
      eksportPågår = false;
    }
    function se(e) {
      if (!e || e.msgId !== 'Download_As' || !e.args || !e.args.URL) return;
      var url = String(e.args.URL);
      setTimeout(ferdig, 0);
      fetch(url, { credentials: 'same-origin' }).then(function (r) {
        if (!r.ok) throw new Error(String(r.status));
        return r.arrayBuffer();
      }).then(function (data) {
        var navn = (ekstra && ekstra.navn) || (w.BaseFileName || 'dokument').replace(/\.[^.]+$/, '') + '.' + format;
        var ut = { skjoldVindu: 'fil', format: format, navn: navn, data: data };
        for (var k in ekstra || {}) if (k !== 'navn') ut[k] = ekstra[k];
        tilVindu(ut, [data]);
      }).catch(function () {
        melding('Kunne ikke lage fila. Prøv igjen.');
      });
    }
    w.DownloadAsPostMessage = true;
    a.map.on('postMessage', se);
    tid = setTimeout(function () {
      ferdig();
      melding('Det tok for lang tid å lage fila. Prøv igjen.');
    }, 120000);
    var base = (w.BaseFileName || 'dokument').replace(/\.[^.]+$/, '');
    try {
      a.map.downloadAs(base + '.' + format, format, null, ekstra && ekstra.formål === 'skriv-ut' ? 'print' : 'export');
    } catch (e) {
      ferdig();
    }
  }

  // ---------- Kommandoer fra Mac- og Windows-programmet (menylinja, lagre-dialogen) ----------
  // Programmet sender Skjold_Skrivebord gjennom Drive-siden (samme vei og samme sjekk som Skjold_Tilstand).
  var VISNINGER = {
    utskrift: function () { uno('.uno:PrintLayout'); },
    web: function () { uno('.uno:BrowseView'); },
    disposisjon: function () { uno('.uno:Navigator'); },
  };
  function skrivebordHandling(v) {
    var a = app();
    if (!a || !a.map) return;
    switch (v.handling) {
      case 'uno':
        if (typeof v.kommando === 'string' && /^\.uno:[A-Za-z0-9]+$/.test(v.kommando)) uno(v.kommando);
        break;
      case 'kjør':
        if (typeof v.navn === 'string' && /^[a-z0-9-]+$/.test(v.navn)) kjør(v.navn);
        break;
      case 'lagre':
        lagre();
        break;
      case 'skriv-ut':
        skrivUt();
        break;
      case 'eksporter':
        eksporter(v.format, { id: String(v.id || ''), navn: typeof v.navn === 'string' ? v.navn : '' });
        break;
      case 'søk':
        søk();
        break;
      case 'zoom':
        zoomSteg(v.retning > 0 ? 1 : v.retning < 0 ? -1 : 0);
        break;
      case 'fokus':
        fokus();
        break;
      case 'visning':
        if (VISNINGER[v.navn]) VISNINGER[v.navn]();
        break;
      case 'lagre-automatisk':
        settAuto(!autoLagring());
        break;
      case 'melding':
        if (typeof v.tekst === 'string') melding(v.tekst.slice(0, 200));
        break;
    }
  }

  // ---------- Statuslinja: Fokus, visningene og zoom med glidebryter (som i kontorprogrammene) ----------
  // Motoren har side, ord, språk og zoom med − / + og prosent. Til høyre legges Fokus, visningsknappene (Dokument:
  // utskrift, web og disposisjon; Regneark: normal og sideskift), − / glidebryter / + og prosenten. Motorens egne
  // zoomknapper skjules da (skjold.css). Til venstre: tilgjengelighet.
  function zoomSteg(retning) {
    var a = app();
    try {
      if (retning > 0) a.map.zoomIn(1, null, true);
      else if (retning < 0) a.map.zoomOut(1, null, true);
      else a.map.setZoom(a.map.options.zoom, null, true);
    } catch (e) { /* ikke så farlig */ }
  }
  function fokus() {
    var a = app();
    document.documentElement.classList.toggle('skjold-fokus');
    try {
      if (document.documentElement.classList.contains('skjold-fokus')) a.map.uiManager.collapseNotebookbar();
      else a.map.uiManager.extendNotebookbar();
    } catch (e) { /* bare utseendet */ }
    setTimeout(function () { window.dispatchEvent(new Event('resize')); }, 0);
  }
  function statuslinje() {
    var a = app();
    var ned = document.getElementById('toolbar-down');
    if (!a || !a.map || !ned || mobil() || skjoldApp || document.getElementById('skjold-statushoyre')) return;
    var type = doktype();
    if (!type) return;
    document.documentElement.classList.add('skjold-statuslinje');
    var h = document.createElement('span');
    h.id = 'skjold-statushoyre';
    var fk = knapp('skjold-fokus', 'Fokus', 'fokus', 'tekst', 'Fokus');
    fk.addEventListener('click', fokus);
    h.appendChild(fk);
    var visninger = type === 'text'
      ? [['utskrift', 'Utskriftsoppsett', 'utskrift'], ['web', 'Weboppsett', 'web'], ['disposisjon', 'Disposisjon', 'disposisjon']]
      : type === 'spreadsheet'
        ? [['normal', 'Normal', 'rutenett'], ['sideskift', 'Forhåndsvisning av sideskift', 'sideskift']]
        : [];
    var gruppe = document.createElement('span');
    gruppe.className = 'skjold-visninger';
    visninger.forEach(function (x, i) {
      var b = knapp('skjold-vis-' + x[0], x[1], x[2], i === 0 ? 'valgt' : '');
      b.addEventListener('click', function () {
        gruppe.querySelectorAll('.valgt').forEach(function (y) { y.classList.remove('valgt'); });
        b.classList.add('valgt');
        if (VISNINGER[x[0]]) VISNINGER[x[0]]();
        else if (x[0] === 'normal') uno('.uno:NormalViewMode');
        else if (x[0] === 'sideskift') uno('.uno:PagebreakMode');
      });
      gruppe.appendChild(b);
    });
    if (visninger.length) h.appendChild(gruppe);
    var ut = knapp('skjold-zoom-ut', 'Zoom ut', 'minus', 'liten');
    ut.addEventListener('click', function () { zoomSteg(-1); });
    var glider = document.createElement('input');
    glider.type = 'range';
    glider.id = 'skjold-zoom';
    glider.setAttribute('aria-label', 'Zoom');
    try {
      glider.min = String(a.map.getMinZoom ? a.map.getMinZoom() : 1);
      glider.max = String(a.map.getMaxZoom ? a.map.getMaxZoom() : 18);
    } catch (e) {
      glider.min = '1';
      glider.max = '18';
    }
    glider.step = '1';
    glider.addEventListener('input', function () {
      try {
        a.map.setZoom(Number(glider.value), null, true);
      } catch (e) { /* ikke så farlig */ }
    });
    var inn = knapp('skjold-zoom-inn', 'Zoom inn', 'pluss', 'liten');
    inn.addEventListener('click', function () { zoomSteg(1); });
    var pst = document.createElement('button');
    pst.type = 'button';
    pst.id = 'skjold-prosent';
    pst.className = 'skjold-knapp tekst';
    pst.title = 'Tilbake til 100 %';
    pst.addEventListener('click', function () { zoomSteg(0); });
    [ut, glider, inn, pst].forEach(function (k) { h.appendChild(k); });
    // På samme rad som motorens egne knapper: der zoomen var (den skjules), ellers sist i linja.
    var anker = ned.querySelector('#zoomreset, #zoomout, #zoom, #zoomin');
    var rad = anker && anker.parentNode ? anker.parentNode : ned;
    rad.appendChild(h);
    function oppdater() {
      try {
        glider.value = String(a.map.getZoom());
        pst.textContent = zoomProsent() + ' %';
        var p = (a.map.getZoom() - Number(glider.min)) / Math.max(1, Number(glider.max) - Number(glider.min));
        glider.style.setProperty('--fyll', Math.round(p * 100) + '%');
      } catch (e) { /* ikke så farlig */ }
    }
    a.map.on('zoomend', oppdater);
    oppdater();

    // Tilgjengelighet (til venstre, etter språket): motorens egen kontroll, der den finnes.
    var tg = knapp('skjold-tilgjengelig', 'Kontroller tilgjengelighet', 'tilgjengelig', 'tekst', 'Tilgjengelighet');
    tg.addEventListener('click', function () { uno('.uno:AccessibilityCheck'); });
    var spr = ned.querySelector('[id^="languagestatus"]');
    var el = spr;
    while (el && el.parentNode && el.parentNode !== rad && el.parentNode !== ned) el = el.parentNode;
    if (el && el.parentNode) el.parentNode.insertBefore(tg, el.nextSibling);
    else rad.insertBefore(tg, rad.firstChild);

    // Regneark: gjennomsnitt, antall og sum for det som er merket (motorens «StatusBarFunc»: 2 + 4 + 512).
    if (type === 'spreadsheet') {
      try {
        if (!a.map.isReadOnlyMode()) uno('.uno:StatusBarFunc', { StatusBarFunc: { type: 'unsigned short', value: 518 } });
      } catch (e) { /* motoren bestemmer */ }
    }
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
    if (m && m.MessageId === 'Skjold_Skrivebord' && skjoldSkrivebord) return skrivebordHandling(m.Values || {});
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
      case 'linjer':
        // Regneark på iPhone: appen viser formellinja og arkfanene selv (over og i kapselen nederst). skjul: false
        // (telefonen er snudd, bredt oppsett) viser motorens egne igjen.
        document.documentElement.classList.toggle('skjold-app-linjer', v.skjul !== false);
        setTimeout(function () { window.dispatchEvent(new Event('resize')); }, 0);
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
    var ventPåLysbilde = 0;
    function rediger() {
      ventPåLysbilde = 0;
      try {
        if (a.map.isReadOnlyMode() && a.map.wopi && a.map.wopi.UserCanWrite && !window.app.isReadOnly()) a.map._switchToEditMode();
      } catch (e) { /* motoren bestemmer */ }
    }
    function klar() {
      // Dokument: hvitt ark i hele bredden (skjold.css).
      try {
        if (a.map.getDocType && a.map.getDocType() === 'text') document.documentElement.classList.add('skjold-app-tekst');
      } catch (e) { /* bare utseendet */ }
      // På mobil må Presentasjon få tegne den første lysbildelisten før
      // modusskiftet. Ellers kan motoren beregne en tom liste om og om igjen.
      if (a.map.mobileTopBar && a.map.getDocType && a.map.getDocType() === 'presentation') {
        if (!ventPåLysbilde) ventPåLysbilde = requestAnimationFrame(function () {
          ventPåLysbilde = requestAnimationFrame(rediger);
        });
      } else rediger();
      // Versjon 3: «linjer» (formellinja og arkfanene kan skjules).
      tilDrive('Skjold_App_Klar', { versjon: 3, mobil: !!a.map.mobileTopBar, zoom: zoomProsent() });
      meldDeler();
      // Linjene som er skjult, har tatt plass: la motoren regne ut størrelsen på nytt.
      setTimeout(function () { window.dispatchEvent(new Event('resize')); }, 0);
    }
    a.map.on('docloaded', function (e) {
      if (!e || e.status !== false) klar();
      else if (ventPåLysbilde) {
        cancelAnimationFrame(ventPåLysbilde);
        ventPåLysbilde = 0;
      }
    });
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
      // Motoren åpner .csv og .txt låst, med en «Rediger»-knapp som ikke finnes her. Da mangler tittellinja og båndet
      // også. Har du skrivetilgang, spør vi derfor med en gang hvordan filen skal redigeres (motorens eget spørsmål:
      // fortsett i samme format, eller lagre som ODF). I appene gjør appKlar det samme.
      try {
        if (!skjoldApp && a.map.isReadOnlyMode() && a.map.wopi.UserCanWrite && !window.app.isReadOnly() && a.map._shouldStartReadOnly()) a.map._switchToEditMode();
      } catch (e) { /* motoren bestemmer */ }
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
