/*
 * Skjold Kontor – verktøylinja.
 *
 * Fanene er motorens egne. Hver fane får en linje i én rad i stedet for motorens bånd: på Hjem kommer stil, skrift og
 * størrelse først, så tegn, avsnitt og det du setter inn. Menyene viser det du velger: stilene i
 * riktig størrelse, skriftene i sin egen skrift, fargene som prøver og tabellen som et rutenett.
 *
 * Linja er bare en flate. Alt den gjør, er de samme kommandoene motoren bruker selv (UNO, dispatcher og menylistene
 * i JSDialog.MenuDefinitions), og tilstanden (fet, stil, skrift …) kommer fra motoren. Mangler motoren noe av dette,
 * vises motorens eget bånd som før.
 * Legges mellom ikoner.js og branding.js i samme fil (Dockerfile). Stilene står nederst i skjold.css.
 */
window.addEventListener('load', function () {
  var MAC = /Mac|iPhone|iPad/.test(navigator.platform || '');
  var CMD = MAC ? '⌘' : 'Ctrl+';
  var SKIFT = MAC ? '⇧⌘' : 'Ctrl+Skift+';
  var html = document.documentElement;
  function app() { return window.app; }
  function kart() { return window.app && window.app.map; }

  // ---------- ikoner: Skjolds egne (ikoner.js), og noen som bare linja bruker ----------
  var EGNE = {
    maler: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M11 9v11M14 13h4m-4 3h2"/>',
    tema: '<circle cx="9" cy="9" r="5"/><circle cx="15" cy="9" r="5"/><circle cx="12" cy="15" r="5"/>',
    overgang: '<path d="M9 5H4a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h5m6-14h5a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1h-5M7 12h10m-4-4 4 4-4 4"/>',
    animasjon: '<path d="m13 4 2 4.2 4.6.6-3.4 3.2.9 4.6-4.1-2.3-4.1 2.3.9-4.6-3.4-3.2 4.6-.6zM3 9h2M2 13h2.5M4 17h2"/>',
    varighet: '<circle cx="12" cy="13" r="8"/><path d="M10 2h4m-2 3V2m0 7v4l3 2m3-8 1.5-1.5"/>',
    tabellstil: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M3 15h18M10 10v10M6 7h7"/>',
    forklaring: '<path d="M10 6h10M10 12h7m-7 6h9M4 6h1m-1 6h1m-1 6h1"/>',
    akser: '<path d="M4 4v16h16M7 14l4-4 4 2 5-6"/>',
    kompakt: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18M9 16l3-3 3 3"/>',
    bånd: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18M9 13l3 3 3-3"/>',
    ned: '<path d="m7.5 10 4.5 4.5 4.5-4.5"/>',
    minus: '<path d="M6 12h12"/>',
    pluss: '<path d="M12 6v12M6 12h12"/>',
    hake: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
    mer: '<g fill="currentColor" stroke="none"><circle cx="6" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="18" cy="12" r="1.5"/></g>',
    tegn: '<path d="M3.5 17 8 6l4.5 11M5 13.5h6"/><path d="M15 9.5h6M15 13h6M15 16.5h4"/>',
    panel: '<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><path d="M14.5 4.5v15M17 8.5h1M17 11.5h1"/>',
    figur: '<rect x="3.5" y="3.5" width="11" height="11" rx="1.5"/><circle cx="15" cy="15" r="5.5"/>',
    fyll: '<path d="m11 4 7.5 7.5-6.5 6.5a1.8 1.8 0 0 1-2.5 0l-5-5a1.8 1.8 0 0 1 0-2.5z"/><path d="M5 12h13M20 15.5c1 1.5 1.5 2.3 1.5 3a1.5 1.5 0 0 1-3 0c0-.7.5-1.5 1.5-3z"/>',
    strekfarge: '<path d="M4 17 15.5 5.5a2.1 2.1 0 0 1 3 3L7 20H4z"/>',
    oppsett: '<rect x="3.5" y="5" width="17" height="14" rx="1.5"/><path d="M6.5 8.5h11M6.5 12h4.5v4H6.5zM13.5 12h4v4h-4z"/>',
    dupliser: '<rect x="7.5" y="7.5" width="13" height="10" rx="1.5"/><path d="M16.5 7.5V6A1.5 1.5 0 0 0 15 4.5H5A1.5 1.5 0 0 0 3.5 6v7A1.5 1.5 0 0 0 5 14.5h2.5"/>',
    film: '<rect x="3.5" y="5" width="17" height="14" rx="2"/><path d="m10.5 9 4.5 3-4.5 3z"/>',
    store: '<path d="M3 18 8 6l5 12M4.8 14h6.4"/><path d="M15 18v-6.5h3a1.9 1.9 0 0 1 0 3.7h-3 3.3a1.5 1.5 0 0 1 0 2.8z"/>',
    dato: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 9.5h16M8.5 3v4M15.5 3v4"/>',
    lag: '<path d="m12 3.5 8.5 4.5-8.5 4.5L3.5 8z"/><path d="m3.5 12 8.5 4.5 8.5-4.5M3.5 16l8.5 4.5 8.5-4.5"/>',
    brytning: '<path d="M4 5h16M4 19h16M15 9.5h5M15 14.5h5"/><rect x="4" y="8.5" width="8" height="7" rx="1"/>',
    snu: '<path d="M12 3.5v17M9 7 3.5 17H9zM15 7l5.5 10H15z"/>',
    plassering: '<path d="M4 9V4h5M20 15v5h-5M4 4l6 6M20 20l-6-6M15 4h5v5M9 20H4v-5"/>',
    beskjær: '<path d="M7 3v14h14M3 7h14v14"/>',
    lys: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4"/>',
    kontrast: '<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5a8.5 8.5 0 0 1 0 17z" fill="currentColor"/>',
    øye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>',
    lukkøye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM4 20 20 4"/>',
    mørk: '<path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z"/>',
    utskrift: '<path d="M6.5 3.5h7l4 4v13h-11z"/><path d="M13.5 3.5v4h4M9 12h6M9 15h6"/>',
    sideoppsett: '<rect x="3.5" y="4.5" width="17" height="15" rx="1.5"/><path d="M3.5 9h17"/>',
    notater: '<rect x="3.5" y="4" width="17" height="10" rx="1.5"/><path d="M5 17.5h14M5 20.5h9"/>',
    oppdater: '<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3L19.5 9M19.5 4v5h-5"/>',
    valuta: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v10M14.8 9.2c-.6-.9-1.6-1.2-2.8-1.2-1.5 0-2.7.7-2.7 2s1.2 1.7 2.7 2 2.8.8 2.8 2.1-1.3 2-2.8 2c-1.3 0-2.4-.5-3-1.4"/>',
    cell: '<rect x="3.5" y="4" width="17" height="16" rx="1.5"/><path d="M3.5 9.3h17M9.2 4v16"/><path d="M9.2 9.3h11.3v5.4H9.2z" stroke-width="2.2"/>',
    utvid: '<path d="M4 6h16M4 10h16"/><path d="m8 15 4 4 4-4"/>',
    tidslinje: '<path d="M4 6.5h16M4 12h16M4 17.5h10"/>'
  };
  function tegning(navn) {
    var alle = (typeof skjoldIkoner !== 'undefined' && skjoldIkoner && skjoldIkoner.alle) || {};
    if (!navn) return '';
    var nettikon = skjoldIkoner.nettikon(navn);
    if (nettikon) return nettikon;
    if (EGNE[navn]) return EGNE[navn];
    if (alle[navn]) return alle[navn];
    var likt = skjoldIkoner && skjoldIkoner.navn && skjoldIkoner.navn('lc_' + navn + '.svg');
    return (likt && alle[likt]) || '';
  }
  function svg(navn, s) {
    s = s || 20;
    return '<svg viewBox="0 0 24 24" width="' + s + '" height="' + s + '" fill="none" stroke="currentColor" stroke-width="1.6" ' +
      'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + tegning(navn) + '</svg>';
  }

  // ---------- kommandoer og tilstand ----------
  function fokus() {
    var m = kart();
    if (m && m.focus) setTimeout(function () { m.focus(); }, 0);
  }
  function uno(k, args) {
    var m = kart();
    if (!m) return;
    var n = k.indexOf('.uno:') === 0 ? k : '.uno:' + k;
    var klipp = { '.uno:Paste': 'paste', '.uno:Copy': 'copy', '.uno:Cut': 'cut' }[n];
    // Utklippstavlen går gjennom motorens egen kode, som spør nettleseren om tilgang.
    if (klipp && m._clip && m._clip.filterExecCopyPaste && m._clip.filterExecCopyPaste(n)) return fokus();
    m.sendUnoCommand(n, args);
    fokus();
  }
  function kjør(navn) {
    try { app().dispatcher.dispatch(navn); } catch (e) { /* finnes ikke i denne motoren */ }
  }
  function tilstand(k) {
    try { return kart().stateChangeHandler.getItemValue('.uno:' + k); } catch (e) { return undefined; }
  }
  function på(k) { return String(tilstand(k)) === 'true'; }
  function av(k) { return String(tilstand(k)) === 'disabled'; }
  function type() {
    try { return kart().getDocType(); } catch (e) { return ''; }
  }
  function motormeny(navn) {
    var d = window.JSDialog && window.JSDialog.MenuDefinitions;
    var l = d && (d.get ? d.get(navn) : d[navn]);
    return l || [];
  }
  function husk(nøkkel, verdi) {
    try {
      if (verdi === undefined) return JSON.parse(localStorage.getItem('skjold.' + nøkkel) || '[]') || [];
      localStorage.setItem('skjold.' + nøkkel, JSON.stringify(verdi));
    } catch (e) { /* privat vindu */ }
    return [];
  }

  // ---------- elementer ----------
  function el(navn, klasse, tekst) {
    var e = document.createElement(navn);
    if (klasse) e.className = klasse;
    if (tekst != null) e.textContent = tekst;
    return e;
  }
  var følgere = []; // funksjoner som oppdaterer knappene når tilstanden endres
  function følg(f) { følgere.push(f); return f; }

  // Knapp: { i: ikon, t: tekst, k: snarvei, uno | gjør | meny, på: tilstand, av: tilstand, vis: teksten vises }
  function knapp(o) {
    var b = el('button', 'sl-knapp' + (o.vis ? ' med-tekst' : '') + (o.klasse ? ' ' + o.klasse : ''));
    b.type = 'button';
    b.innerHTML = (o.i ? svg(o.i) : '') + (o.vis ? '<span></span>' : '') + (o.meny && !o.utenPil ? '<i class="sl-pil">' + svg('ned', 14) + '</i>' : '');
    if (o.vis) b.querySelector('span').textContent = o.vis === true ? o.t : o.vis;
    b.title = o.t + (o.k ? ' (' + o.k + ')' : '');
    b.setAttribute('aria-label', o.t);
    // Merkingen i dokumentet skal bli stående når du trykker.
    b.addEventListener('mousedown', function (e) { e.preventDefault(); });
    b.addEventListener('click', function () {
      if (b.getAttribute('aria-disabled') === 'true') return;
      if (o.meny) return åpne(b, o.meny, o);
      if (o.gjør) o.gjør(); else uno(o.uno, o.args);
      if (!b.closest('.sl-linje')) lukkAlle();
    });
    if (o.meny) {
      b.setAttribute('aria-haspopup', 'menu');
      b.setAttribute('aria-expanded', 'false');
    }
    if (o.på || o.av) {
      følg(function () {
        if (o.på) {
          var v = typeof o.på === 'function' ? o.på() : på(o.på);
          b.classList.toggle('valgt', v);
          b.setAttribute('aria-pressed', v ? 'true' : 'false');
        }
        if (o.av) b.setAttribute('aria-disabled', av(o.av) ? 'true' : 'false');
      });
    }
    return b;
  }

  // ---------- menyene ----------
  var stabel = []; // åpne menyer: { flate, anker, lukk }
  function lukkØverste() {
    var s = stabel.pop();
    if (!s) return;
    if (typeof s.lukk === 'function') s.lukk();
    s.flate.remove();
    s.anker.classList.remove('åpen');
    s.anker.setAttribute('aria-expanded', 'false');
  }
  function lukkAlle() { while (stabel.length) lukkØverste(); }
  function åpne(anker, bygg, o) {
    var oppe = anker.classList.contains('åpen');
    // En meny inne i en annen (for eksempel i «…») blir stående over den.
    while (stabel.length && !stabel[stabel.length - 1].flate.contains(anker)) lukkØverste();
    if (oppe) return;
    var flate = el('div', 'sl-meny' + (o && o.menyklasse ? ' ' + o.menyklasse : ''));
    flate.setAttribute('role', 'menu');
    var post = { flate: flate, anker: anker, lukk: null };
    post.lukk = bygg(flate) || null;
    document.body.appendChild(flate);
    var r = anker.getBoundingClientRect();
    var b = flate.offsetWidth;
    var x = Math.max(8, Math.min(r.left, window.innerWidth - b - 8));
    var under = window.innerHeight - r.bottom - 14;
    var over = r.top - 14;
    var opp = under < flate.offsetHeight && over > under;
    flate.style.left = x + 'px';
    flate.style.maxHeight = Math.max(0, opp ? over : under) + 'px';
    flate.style.top = (opp ? r.top - flate.offsetHeight - 6 : r.bottom + 6) + 'px';
    anker.classList.add('åpen');
    anker.setAttribute('aria-expanded', 'true');
    stabel.push(post);
    var første = flate.querySelector('[data-fokus]') || flate.querySelector('.valgt') || flate.querySelector('button, input');
    if (første && !(o && o.beholdFokus)) {
      første.focus({ preventScroll: true });
      if (første.classList.contains('valgt')) første.scrollIntoView({ block: 'center' });
    }
  }
  document.addEventListener('mousedown', function (e) {
    if (!stabel.length) return;
    for (var i = 0; i < stabel.length; i++) if (stabel[i].flate.contains(e.target) || stabel[i].anker.contains(e.target)) return;
    lukkAlle();
  }, true);
  window.addEventListener('blur', function () { if (document.activeElement && document.activeElement.type === 'color') return; lukkAlle(); });
  document.addEventListener('keydown', function (e) {
    if (!stabel.length) return;
    var s = stabel[stabel.length - 1];
    if (e.key === 'Escape') {
      e.preventDefault(); e.stopPropagation();
      lukkØverste();
      if (s.anker.isConnected) return s.anker.focus();
      return fokus();
    }
    var skriver = e.target && e.target.tagName === 'INPUT';
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && (skriver || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight'))) return;
    var alle = [].filter.call(s.flate.querySelectorAll('button, input'), function (x) { return x.offsetParent && x.getAttribute('aria-disabled') !== 'true'; });
    var nå = alle.indexOf(document.activeElement);
    if (!alle.length || (nå < 0 && !s.flate.contains(document.activeElement) && skriver && !s.anker.contains(e.target))) return;
    e.preventDefault(); e.stopPropagation();
    var bredde = +(document.activeElement.parentNode && document.activeElement.parentNode.getAttribute('data-kolonner')) || 1;
    var steg = e.key === 'ArrowDown' ? bredde : e.key === 'ArrowUp' ? -bredde : e.key === 'ArrowRight' ? 1 : -1;
    alle[Math.max(0, Math.min(alle.length - 1, nå + steg))].focus();
  }, true);

  function overskrift(f, t) { f.appendChild(el('div', 'sl-overskrift', t)); }
  function skille(f) { f.appendChild(el('div', 'sl-skille')); }
  // Rad i en meny: { i, t, k, u: undertekst, uno | gjør, på, av }
  function rad(f, o) {
    var b = el('button', 'sl-rad' + (o.klasse ? ' ' + o.klasse : ''));
    b.type = 'button';
    b.setAttribute('role', o.på ? 'menuitemcheckbox' : 'menuitem');
    if (o.på) b.setAttribute('aria-checked', 'false');
    b.innerHTML = '<i>' + (o.i ? svg(o.i, 18) : '') + '</i><span></span><kbd></kbd>';
    b.querySelector('span').textContent = o.t;
    b.querySelector('kbd').textContent = o.k || '';
    if (o.på && (typeof o.på === 'function' ? o.på() : på(o.på))) {
      b.classList.add('valgt');
      b.setAttribute('aria-checked', 'true');
      b.insertAdjacentHTML('beforeend', '<em>' + svg('hake', 16) + '</em>');
    }
    if (o.av && av(o.av)) b.setAttribute('aria-disabled', 'true');
    b.addEventListener('mousedown', function (e) { e.preventDefault(); });
    b.addEventListener('click', function () {
      if (b.getAttribute('aria-disabled') === 'true') return;
      lukkAlle();
      if (o.gjør) o.gjør(); else uno(o.uno, o.args);
    });
    f.appendChild(b);
    return b;
  }
  function liste(rader) {
    return function (f) {
      rader.forEach(function (r) {
        if (r === '-') skille(f);
        else if (typeof r === 'string') overskrift(f, r);
        else rad(f, r);
      });
    };
  }
  // Motorens egne menylister (kantlinjer, autosum …): samme valg og kommandoer, tegnet som våre.
  function fraMotor(navn, ikon) {
    return function (f) {
      (function legg(l) {
        l.forEach(function (m) {
          if (m.type === 'separator') { if (f.lastChild && f.lastChild.className !== 'sl-skille') skille(f); return; }
          if (m.content && Array.isArray(m.content.options)) return legg(m.content.options);
          if (m.items) {
            overskrift(f, m.text);
            var før = f.children.length;
            legg(m.items);
            if (f.children.length === før) f.lastChild.remove(); // valg vi ikke kan tegne (fargevelgeren) ligger i motorens bånd
            return;
          }
          if (!m.text || (typeof m.uno !== 'string' && !m.action)) return;
          var bilde = String(m.img || '');
          rad(f, { t: m.text, i: bilde && bilde !== 'insertgraphic' && tegning(bilde) ? bilde : ikon, gjør: function () { if (m.action) kjør(m.action); else uno(m.uno); } });
        });
      })(motormeny(navn));
    };
  }

  // ---------- stil ----------
  var STILER = [
    ['Standard', 'Vanlig tekst'], ['Title', 'Tittel'], ['Subtitle', 'Undertittel'], ['Heading 1', 'Overskrift 1'], ['Heading 2', 'Overskrift 2'],
    ['Heading 3', 'Overskrift 3'], ['Heading 4', 'Overskrift 4'], ['Text body', 'Brødtekst'], ['Quotations', 'Sitat'], ['Preformatted Text', 'Kode']
  ];
  function stilNavn() {
    var nå = String(tilstand('StyleApply') || '');
    var alle = (kart().getToolbarCommandValues('.uno:StyleApply') || {}).ParagraphStyles || [];
    for (var i = 0; i < alle.length; i++) {
      if (alle[i].text !== nå && alle[i].id !== nå) continue;
      for (var j = 0; j < STILER.length; j++) if (STILER[j][0] === alle[i].id) return { id: alle[i].id, t: STILER[j][1] };
    }
    return { id: nå, t: nå || 'Stil' };
  }
  function stilmeny(f) {
    var nå = stilNavn().id;
    STILER.forEach(function (s) {
      var b = rad(f, { t: s[1], på: function () { return nå === s[0]; }, klasse: 'sl-stil', gjør: function () { kart().applyStyle(s[0], 'ParagraphStyles'); fokus(); } });
      b.setAttribute('data-stil', s[0]);
    });
    skille(f);
    rad(f, { t: 'Flere stiler …', i: 'sidebar', gjør: function () { uno('.uno:SidebarDeck.StyleListDeck'); } });
    rad(f, { t: 'Fjern formatering', i: 'resetattributes', uno: 'ResetAttributes' });
  }

  // ---------- skrift ----------
  // Navnet i motoren, og navnet vi viser når de er ulike (variable fonter heter det første snittet).
  var SKRIFTER = [
    ['Uten seriffer', ['Carlito', 'IBM Plex Sans', 'Inter', 'Karla', 'Lato', 'Liberation Sans', 'Montserrat Thin', 'Noto Sans', 'Open Sans', 'Roboto', 'Rubik', 'Sora', 'Source Sans Pro']],
    ['Med seriffer', ['Bacasime Antique', 'Caladea', 'EB Garamond', 'Gelasio', 'IBM Plex Serif', 'Liberation Serif', 'Lora', 'Merriweather Light', 'Noto Serif', 'Source Serif 4']],
    ['Fast bredde', ['DejaVu Sans Mono', 'IBM Plex Mono', 'Liberation Mono', 'Noto Sans Mono']],
    ['Andre', ['Agdasima', 'Caprasimo', 'DejaVu Sans', 'OpenDyslexic']]
  ];
  var VISNAVN = { 'Montserrat Thin': 'Montserrat', 'Merriweather Light': 'Merriweather' };
  var HAR_PRØVE = {};
  SKRIFTER.forEach(function (g) { g[1].forEach(function (n) { HAR_PRØVE[n] = true; }); });
  function skriftNavn(n) { return VISNAVN[n] || String(n || '').split(';')[0]; }
  function velgSkrift(n) {
    var nylig = husk('skrifter').filter(function (x) { return x !== n; });
    nylig.unshift(n);
    husk('skrifter', nylig.slice(0, 4));
    kart().applyFont(n);
    fokus();
  }
  function skriftmeny(f) {
    var finnes = kart().getToolbarCommandValues('.uno:CharFontName') || {};
    var nå = String(tilstand('CharFontName') || '');
    var søk = el('input', 'sl-søk');
    søk.type = 'search';
    søk.placeholder = 'Søk etter skrift';
    søk.setAttribute('aria-label', 'Søk etter skrift');
    søk.setAttribute('data-fokus', '');
    f.appendChild(søk);
    var boks = el('div', 'sl-skrifter');
    f.appendChild(boks);
    function en(n) {
      var b = rad(boks, { t: skriftNavn(n), på: function () { return skriftNavn(nå) === skriftNavn(n); }, klasse: 'sl-skrift', gjør: function () { velgSkrift(n); } });
      if (HAR_PRØVE[n]) b.querySelector('span').style.fontFamily = '"sl ' + skriftNavn(n) + '", var(--cool-font)';
    }
    function tegn() {
      boks.textContent = '';
      var q = søk.value.trim().toLowerCase();
      if (q) {
        var treff = Object.keys(finnes).filter(function (n) { return skriftNavn(n).toLowerCase().indexOf(q) >= 0; });
        treff.sort(function (a, b) { return (HAR_PRØVE[b] ? 1 : 0) - (HAR_PRØVE[a] ? 1 : 0) || a.localeCompare(b, 'nb'); });
        treff.slice(0, 60).forEach(en);
        if (!treff.length) boks.appendChild(el('p', 'sl-tomt', 'Fant ingen skrifter. Prøv et kortere søk.'));
        return;
      }
      var nylig = husk('skrifter').filter(function (n) { return finnes[n]; });
      if (nylig.length) { overskrift(boks, 'Nylig brukt'); nylig.forEach(en); }
      SKRIFTER.forEach(function (g) {
        var l = g[1].filter(function (n) { return finnes[n] && nylig.indexOf(n) < 0; });
        if (l.length) { overskrift(boks, g[0]); l.forEach(en); }
      });
      var resten = Object.keys(finnes).filter(function (n) { return !HAR_PRØVE[n]; }).length;
      if (resten) boks.appendChild(el('p', 'sl-tomt', resten + ' skrifter til, for andre alfabeter og tegn. Søk etter navnet.'));
    }
    søk.addEventListener('input', tegn);
    søk.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter') return;
      var b = boks.querySelector('button');
      if (b && søk.value.trim()) b.click();
    });
    tegn();
  }

  // ---------- størrelse: − [12] + ----------
  var STØRRELSER = [8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 36, 48, 60, 72, 96];
  function størrelse() {
    var g = el('div', 'sl-størrelse');
    function settTil(n) {
      n = Math.round(n * 10) / 10;
      if (!(n >= 2 && n <= 400)) return;
      kart().applyFontSize(n);
      felt.value = String(n).replace('.', ',');
    }
    function tall() { return parseFloat(String(felt.value).replace(',', '.')) || 12; }
    var ned = knapp({ i: 'minus', t: 'Mindre skrift', gjør: function () { settTil(tall() - 1); fokus(); } });
    var opp = knapp({ i: 'pluss', t: 'Større skrift', gjør: function () { settTil(tall() + 1); fokus(); } });
    var felt = el('input');
    felt.type = 'text';
    felt.inputMode = 'decimal';
    felt.setAttribute('aria-label', 'Skriftstørrelse');
    felt.title = 'Skriftstørrelse';
    felt.addEventListener('focus', function () { felt.select(); });
    felt.addEventListener('click', function () {
      if (felt.classList.contains('åpen')) return;
      åpne(felt, function (f) {
        STØRRELSER.forEach(function (n) {
          rad(f, { t: String(n), på: function () { return tall() === n; }, gjør: function () { settTil(n); fokus(); } });
        });
      }, { beholdFokus: true, menyklasse: 'sl-smal' });
      var v = document.querySelector('.sl-smal .valgt');
      if (v) v.scrollIntoView({ block: 'center' });
    });
    felt.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); lukkAlle(); settTil(tall()); fokus(); }
    });
    følg(function () {
      if (document.activeElement === felt) return;
      var v = tilstand('FontHeight');
      felt.value = v ? String(v).replace('.', ',') : '';
    });
    g.appendChild(ned); g.appendChild(felt); g.appendChild(opp);
    return g;
  }

  // ---------- farger ----------
  // Egne farger: ni toner i fem trinn, og en gråskala øverst.
  var GRÅ = ['#000000', '#3a3a38', '#5d5d58', '#8b8b86', '#b4b4ae', '#d2d2cc', '#e8e8e3', '#f4f4f0', '#ffffff'];
  var TONER = [
    ['#f9dcd9', '#f0a8a1', '#d9534a', '#a83229', '#6e1e18'], ['#fbe3cf', '#f3b98a', '#e07b2c', '#ab5715', '#70380c'],
    ['#fbefc9', '#f2d27a', '#d9a441', '#9a6f1f', '#634611'], ['#e4f0cf', '#bcd98a', '#7da832', '#577a1d', '#384f11'],
    ['#d5efe2', '#93d3b4', '#2f9e6b', '#1d7049', '#11482e'], ['#d2eef1', '#8ccfd6', '#2596a3', '#176a74', '#0d454b'],
    ['#d9e6fa', '#9dbff0', '#3b78d8', '#24539c', '#153463'], ['#e5defa', '#bbaaf0', '#7458d6', '#4f389f', '#312266'],
    ['#f8dbea', '#eaa5c7', '#c94a8a', '#933062', '#5e1c3e']
  ];
  var sisteFarge = {};
  function fargeknapp(o) {
    // o: { i, t, k: kommando, a: argument, tilstand, ingen: tekst for «ingen»/«automatisk» }
    var b = knapp({ i: o.i, t: o.t, av: o.av, meny: function (f) {
      function velg(hex) {
        lukkAlle();
        if (hex) sisteFarge[o.k] = hex;
        var a = {};
        a[o.a || o.k] = { type: 'long', value: hex ? parseInt(hex.slice(1), 16) : -1 };
        uno(o.k, a);
        tegnFarge();
      }
      rad(f, { t: o.ingen, i: 'resetattributes', gjør: function () { velg(null); } });
      var g = el('div', 'sl-farger');
      g.setAttribute('data-kolonner', '9');
      function prøve(hex) {
        var p = el('button', 'sl-prøve');
        p.type = 'button';
        p.style.background = hex;
        p.title = hex.toUpperCase();
        p.setAttribute('aria-label', 'Farge ' + hex.toUpperCase());
        if (String(nåFarge()).toLowerCase() === hex) p.classList.add('valgt');
        p.addEventListener('mousedown', function (e) { e.preventDefault(); });
        p.addEventListener('click', function () { velg(hex); });
        g.appendChild(p);
      }
      GRÅ.forEach(prøve);
      for (var t = 0; t < 5; t++) TONER.forEach(function (r) { prøve(r[t]); });
      f.appendChild(g);
      var egen = el('label', 'sl-rad sl-egenfarge');
      egen.innerHTML = '<i></i><span>Egen farge …</span>';
      var inn = el('input');
      inn.type = 'color';
      inn.value = nåFarge() || sisteFarge[o.k] || '#d9a441';
      inn.addEventListener('change', function () { velg(inn.value); });
      egen.querySelector('i').appendChild(inn);
      f.appendChild(egen);
    }, menyklasse: 'sl-fargemeny', klasse: 'sl-farge', menyvalg: o });
    var strek = el('u');
    b.appendChild(strek);
    function nåFarge() {
      var v = parseInt(tilstand(o.tilstand || o.k), 10);
      return isNaN(v) || v < 0 ? '' : '#' + ('000000' + v.toString(16)).slice(-6);
    }
    function tegnFarge() { strek.style.background = nåFarge() || (o.standard || 'transparent'); }
    følg(tegnFarge);
    return b;
  }

  // ---------- tabell og figurer ----------
  function tabellmeny(f) {
    var g = el('div', 'sl-rutenett');
    g.setAttribute('data-kolonner', '10');
    var tekst = el('div', 'sl-rutetekst', 'Velg størrelse');
    var ruter = [];
    function merk(k, r) {
      ruter.forEach(function (x) { x.b.classList.toggle('med', x.k <= k && x.r <= r); });
      tekst.textContent = k ? k + ' × ' + r : 'Velg størrelse';
    }
    for (var r = 1; r <= 8; r++) for (var k = 1; k <= 10; k++) (function (k, r) {
      var b = el('button');
      b.type = 'button';
      b.setAttribute('aria-label', k + ' kolonner og ' + r + ' rader');
      b.addEventListener('mouseenter', function () { merk(k, r); });
      b.addEventListener('focus', function () { merk(k, r); });
      b.addEventListener('mousedown', function (e) { e.preventDefault(); });
      b.addEventListener('click', function () {
        lukkAlle();
        uno('InsertTable', { Columns: { type: 'long', value: k }, Rows: { type: 'long', value: r } });
      });
      ruter.push({ b: b, k: k, r: r });
      g.appendChild(b);
    })(k, r);
    f.appendChild(tekst);
    f.appendChild(g);
    merk(0, 0);
  }
  var FIGURER = [
    ['Linjer', [['Line', 'Linje', 'M4 20 20 4'], ['LineArrowEnd', 'Linje med pil', 'M4 20 20 4M12 4h8v8'], ['Freeline', 'Frihånd', 'M4 16c3-9 6-9 7-4s4 6 9-5']]],
    ['Grunnformer', [
      ['BasicShapes.rectangle', 'Rektangel', 'M4 6h16v12H4z'], ['BasicShapes.round-rectangle', 'Avrundet rektangel', 'M7 6h10a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V9a3 3 0 0 1 3-3z'],
      ['BasicShapes.ellipse', 'Ellipse', 'M12 6c5 0 8.5 2.7 8.5 6s-3.5 6-8.5 6-8.5-2.7-8.5-6S7 6 12 6z'], ['BasicShapes.isosceles-triangle', 'Trekant', 'M12 4.5 20.5 19h-17z'],
      ['BasicShapes.diamond', 'Rombe', 'm12 3.5 8.5 8.5-8.5 8.5L3.5 12z'], ['BasicShapes.pentagon', 'Femkant', 'm12 3.5 8.5 6.3-3.2 10.2H6.7L3.5 9.8z'],
      ['BasicShapes.hexagon', 'Sekskant', 'M7.5 5h9l4 7-4 7h-9l-4-7z'], ['BasicShapes.parallelogram', 'Parallellogram', 'M8 6h12.5L16 18H3.5z']]],
    ['Piler', [
      ['ArrowShapes.right-arrow', 'Pil høyre', 'M3.5 9.5h9V5l8 7-8 7v-4.5h-9z'], ['ArrowShapes.left-arrow', 'Pil venstre', 'M20.5 9.5h-9V5l-8 7 8 7v-4.5h9z'],
      ['ArrowShapes.up-arrow', 'Pil opp', 'M9.5 20.5v-9H5l7-8 7 8h-4.5v9z'], ['ArrowShapes.down-arrow', 'Pil ned', 'M9.5 3.5v9H5l7 8 7-8h-4.5v-9z'],
      ['ArrowShapes.left-right-arrow', 'Pil begge veier', 'M3 12l5.5-5v3h7V7L21 12l-5.5 5v-3h-7v3z']]],
    ['Symboler', [
      ['StarShapes.star5', 'Stjerne', 'm12 3.5 2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 17l-5.4 3 1.2-6L3.3 9.8l6.1-.7z'], ['SymbolShapes.heart', 'Hjerte', 'M12 20S4 14.5 4 9a4.3 4.3 0 0 1 8-2.2A4.3 4.3 0 0 1 20 9c0 5.5-8 11-8 11z'],
      ['CalloutShapes.round-rectangular-callout', 'Snakkeboble', 'M6 4.5h12A2.5 2.5 0 0 1 20.5 7v6a2.5 2.5 0 0 1-2.5 2.5h-6l-5 4.5v-4.5H6A2.5 2.5 0 0 1 3.5 13V7A2.5 2.5 0 0 1 6 4.5z'],
      ['SymbolShapes.cloud', 'Sky', 'M7 18.5a4 4 0 0 1-.5-8 5.5 5.5 0 0 1 10.5-1.5 4.8 4.8 0 0 1 0 9.5z']]]
  ];
  function figurmeny(f) {
    FIGURER.forEach(function (g) {
      overskrift(f, g[0]);
      var r = el('div', 'sl-figurer');
      r.setAttribute('data-kolonner', '8');
      g[1].forEach(function (x) {
        var b = el('button');
        b.type = 'button';
        b.title = x[1];
        b.setAttribute('aria-label', x[1]);
        b.innerHTML = '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="' + x[2] + '"/></svg>';
        b.addEventListener('mousedown', function (e) { e.preventDefault(); });
        b.addEventListener('click', function () { lukkAlle(); uno(x[0]); });
        r.appendChild(b);
      });
      f.appendChild(r);
    });
  }
  function oppsettmeny(navn) {
    return function (f) {
      var d = motormeny(navn)[0];
      // Nytt lysbilde har en omsluttende meny. Oppsett gir rutenettet direkte.
      var rutenett = d && d.content && (d.content.gridContent || d.content);
      var barn = rutenett && rutenett.children;
      if (!barn && navn === 'ChangeSlideLayoutMenu') {
        f.appendChild(el('p', 'sl-tomt', 'Ingen lysbildeoppsett er tilgjengelige.'));
        return;
      }
      if (!barn) return rad(f, { t: 'Nytt lysbilde', i: 'insertpage', uno: 'InsertPage' });
      var r = el('div', 'sl-oppsett');
      r.setAttribute('data-kolonner', '3');
      barn.forEach(function (x) {
        if (!x.command || /WhatLayout:long=(2[1-9]|3[01])$/.test(x.command) || SKISSER[nr(x.command)] === undefined) return;
        var b = el('button');
        b.type = 'button';
        b.innerHTML = '<svg viewBox="0 0 64 36" aria-hidden="true">' + SKISSER[nr(x.command)] + '</svg><span></span>';
        b.querySelector('span').textContent = x.text;
        b.addEventListener('mousedown', function (e) { e.preventDefault(); });
        b.addEventListener('click', function () { lukkAlle(); uno(x.command); });
        r.appendChild(b);
      });
      f.appendChild(r);
    };
  }
  function nr(k) { var m = /WhatLayout:long=(\d+)/.exec(k); return m ? +m[1] : -1; }
  var T = '<rect class="t" x="6" y="5" width="52" height="5" rx="1"/>';
  function felt(x, y, b, h) { return '<rect x="' + x + '" y="' + y + '" width="' + b + '" height="' + h + '" rx="1"/>'; }
  var SKISSER = {
    20: '', 0: '<rect class="t" x="10" y="11" width="44" height="6" rx="1"/>' + felt(18, 21, 28, 4), 1: T + felt(6, 13, 52, 18), 3: T + felt(6, 13, 25, 18) + felt(33, 13, 25, 18),
    19: T, 32: felt(14, 15, 36, 6), 15: T + felt(6, 13, 25, 8) + felt(6, 23, 25, 8) + felt(33, 13, 25, 18), 12: T + felt(6, 13, 25, 18) + felt(33, 13, 25, 8) + felt(33, 23, 25, 8),
    16: T + felt(6, 13, 25, 8) + felt(33, 13, 25, 8) + felt(6, 23, 52, 8), 14: T + felt(6, 13, 52, 8) + felt(6, 23, 52, 8), 18: T + felt(6, 13, 25, 8) + felt(33, 13, 25, 8) + felt(6, 23, 25, 8) + felt(33, 23, 25, 8)
  };
  SKISSER[20] = ' ';

  // ---------- hva som står i linja ----------
  function lim() {
    return knapp({ i: 'paste', t: 'Lim inn', meny: liste([
      { t: 'Lim inn', i: 'paste', k: CMD + 'V', uno: 'Paste' },
      { t: 'Lim inn uten formatering', i: 'tidslinje', k: SKIFT + 'V', uno: 'PasteUnformatted' },
      '-',
      { t: 'Klipp ut', i: 'cut', k: CMD + 'X', uno: 'Cut', av: 'Cut' },
      { t: 'Kopier', i: 'copy', k: CMD + 'C', uno: 'Copy', av: 'Copy' },
      '-',
      { t: 'Merk alt', i: 'selectall', k: CMD + 'A', uno: 'SelectAll' }
    ]) });
  }
  function pensel() { return knapp({ i: 'formatpaintbrush', t: 'Kopier format', uno: 'FormatPaintbrush', på: 'FormatPaintbrush' }); }
  function skrift() {
    var b = knapp({ t: 'Skrift', vis: 'Skrift', meny: skriftmeny, klasse: 'sl-felt sl-skriftfelt', menyklasse: 'sl-skriftmeny' });
    var s = b.querySelector('span');
    følg(function () { s.textContent = skriftNavn(tilstand('CharFontName')) || 'Skrift'; });
    return b;
  }
  function stil() {
    var b = knapp({ t: 'Stil', vis: 'Stil', meny: stilmeny, klasse: 'sl-felt sl-stilfelt', menyklasse: 'sl-stilmeny' });
    var s = b.querySelector('span');
    følg(function () { s.textContent = stilNavn().t; });
    return b;
  }
  function fet() { return knapp({ i: 'bold', t: 'Fet', k: CMD + 'B', uno: 'Bold', på: 'Bold' }); }
  function kursiv() { return knapp({ i: 'italic', t: 'Kursiv', k: CMD + 'I', uno: 'Italic', på: 'Italic' }); }
  function under() { return knapp({ i: 'underline', t: 'Understreket', k: CMD + 'U', uno: 'Underline', på: 'Underline' }); }
  function tegnmeny(calc) {
    return knapp({ i: 'tegn', t: 'Flere tegnvalg', meny: liste([
      { t: 'Gjennomstreket', i: 'strikeout', uno: 'Strikeout', på: 'Strikeout' },
      { t: 'Hevet', i: 'superscript', uno: 'SuperScript', på: 'SuperScript' },
      { t: 'Senket', i: 'subscript', uno: 'SubScript', på: 'SubScript' },
      '-', 'Store og små bokstaver',
      { t: 'STORE BOKSTAVER', i: 'store', uno: 'ChangeCaseToUpper' },
      { t: 'små bokstaver', i: 'store', uno: 'ChangeCaseToLower' },
      { t: 'Stor forbokstav i setninger', i: 'store', uno: 'ChangeCaseToSentenceCase' },
      '-',
      { t: 'Fjern formatering', i: 'resetattributes', uno: type() === 'presentation' ? 'SetDefault' : 'ResetAttributes' },
      { t: calc ? 'Formater celler …' : 'Alle tegnvalg …', i: 'mer', uno: calc ? 'FormatCellDialog' : 'FontDialog' }
    ]) });
  }
  function tekstfarge() { return fargeknapp({ i: 'color', t: 'Tekstfarge', k: 'Color', a: 'Color', ingen: 'Automatisk', standard: 'currentColor' }); }
  function markering() { return fargeknapp({ i: 'charbackcolor', t: 'Markeringsfarge', k: 'CharBackColor', ingen: 'Ingen markering' }); }
  var JUSTER = {
    tekst: [['LeftPara', 'Venstrejuster', 'leftpara', 'L'], ['CenterPara', 'Midtstill', 'centerpara', 'E'], ['RightPara', 'Høyrejuster', 'rightpara', 'R'], ['JustifyPara', 'Blokkjuster', 'justifypara', 'J']],
    celle: [['AlignLeft', 'Venstrejuster', 'leftpara'], ['AlignHorizontalCenter', 'Midtstill', 'centerpara'], ['AlignRight', 'Høyrejuster', 'rightpara'], ['AlignBlock', 'Blokkjuster', 'justifypara']]
  };
  function juster(calc) {
    var valg = calc ? JUSTER.celle : JUSTER.tekst;
    var rader = valg.map(function (v) { return { t: v[1], i: v[2], uno: v[0], på: v[0], k: v[3] ? CMD + v[3] : '' }; });
    if (calc) {
      rader.push('-', { t: 'Øverst i cellen', i: 'alignup', uno: 'AlignTop', på: 'AlignTop' }, { t: 'Midt i cellen', i: 'alignvcenter', uno: 'AlignVCenter', på: 'AlignVCenter' }, { t: 'Nederst i cellen', i: 'aligndown', uno: 'AlignBottom', på: 'AlignBottom' });
    } else if (type() === 'presentation') {
      rader.push('-', { t: 'Øverst i boksen', i: 'alignup', uno: 'CellVertTop', på: 'CellVertTop' }, { t: 'Midt i boksen', i: 'alignvcenter', uno: 'CellVertCenter', på: 'CellVertCenter' }, { t: 'Nederst i boksen', i: 'aligndown', uno: 'CellVertBottom', på: 'CellVertBottom' });
    }
    var b = knapp({ i: 'leftpara', t: 'Justering', meny: liste(rader) });
    følg(function () {
      var nå = valg.filter(function (v) { return på(v[0]); })[0] || valg[0];
      if (b.ikon === nå[2]) return;
      b.ikon = nå[2];
      b.replaceChild(el('span', 'sl-ikon'), b.firstChild);
      b.firstChild.innerHTML = svg(nå[2]);
    });
    return b;
  }
  function linjer() {
    return knapp({ i: 'linespacing', t: 'Linjeavstand', meny: liste([
      { t: 'Enkel', uno: 'SpacePara1', på: 'SpacePara1' }, { t: '1,15', uno: 'SpacePara115', på: 'SpacePara115' },
      { t: '1,5', uno: 'SpacePara15', på: 'SpacePara15' }, { t: 'Dobbel', uno: 'SpacePara2', på: 'SpacePara2' }, '-',
      { t: 'Mer luft mellom avsnittene', i: 'pluss', uno: 'ParaspaceIncrease' }, { t: 'Mindre luft mellom avsnittene', i: 'minus', uno: 'ParaspaceDecrease' }, '-',
      { t: 'Alle avsnittsvalg …', i: 'mer', uno: 'ParagraphDialog' }
    ]) });
  }
  function lister() {
    return [
      knapp({ i: 'defaultbullet', t: 'Punktliste', uno: 'DefaultBullet', på: 'DefaultBullet' }),
      knapp({ i: 'defaultnumbering', t: 'Nummerert liste', uno: 'DefaultNumbering', på: 'DefaultNumbering' }),
      knapp({ i: 'decrementindent', t: 'Mindre innrykk', uno: 'DecrementIndent', av: 'DecrementIndent' }),
      knapp({ i: 'incrementindent', t: 'Større innrykk', uno: 'IncrementIndent', av: 'IncrementIndent' })
    ];
  }
  function bilde(vis) { return knapp({ i: 'insertgraphic', t: 'Bilde', vis: vis, gjør: function () { kjør('localgraphic'); } }); }
  function lenke(vis) { return knapp({ i: 'hyperlinkdialog', t: 'Lenke', k: CMD + 'K', vis: vis, gjør: function () { kjør('hyperlinkdialog'); } }); }
  function kommentar(vis) { return knapp({ i: 'insertannotation', t: 'Kommentar', vis: vis, gjør: function () { kjør('insertcomment'); } }); }
  function tabell(vis) { return knapp({ i: 'inserttable', t: 'Tabell', vis: vis, meny: tabellmeny, menyklasse: 'sl-tabellmeny' }); }
  function figur(vis) { return knapp({ i: 'figur', t: 'Figur', vis: vis, meny: figurmeny, menyklasse: 'sl-figurmeny' }); }
  function diagram(vis) { return knapp({ i: 'insertobjectchart', t: 'Diagram', vis: vis, uno: 'InsertObjectChart', av: 'InsertObjectChart' }); }
  function tekstboks(vis) { return knapp({ i: 'drawtext', t: 'Tekstboks', vis: vis, uno: type() === 'text' ? 'DrawText' : 'Text' }); }
  function symbol(vis) { return knapp({ i: 'charmapcontrol', t: 'Symbol', vis: vis, uno: 'InsertSymbol' }); }
  function formatpanel() {
    return knapp({ i: 'panel', t: 'Format', vis: true, klasse: 'sl-panelknapp', på: 'SidebarDeck.PropertyDeck', gjør: function () { uno('.uno:SidebarDeck.PropertyDeck'); } });
  }
  function toppOgBunn(k) {
    return function () {
      uno(k, { PageStyle: { type: 'string', value: String(tilstand('PageStyleName') || 'Standard') }, On: { type: 'boolean', value: true } });
    };
  }
  function tall() {
    var FORMATER = [
      ['NumberFormatStandard', 'Automatisk', '1000,5'], ['NumberFormatDecimal', 'Tall', '1 000,50'], ['NumberFormatCurrency', 'Valuta', 'kr 1 000,50'],
      ['NumberFormatPercent', 'Prosent', '10,50 %'], ['NumberFormatDate', 'Dato', '26.12.2026'], ['NumberFormatTime', 'Klokkeslett', '14.30'], ['NumberFormatScientific', 'Vitenskapelig', '1,00E+03']
    ];
    var b = knapp({ t: 'Tallformat', vis: 'Automatisk', klasse: 'sl-felt sl-tallfelt', meny: liste(FORMATER.map(function (f) {
      return { t: f[1], k: f[2], uno: f[0], på: f[0] };
    }).concat(['-', { t: 'Flere tallformater …', i: 'mer', uno: 'FormatCellDialog' }])) });
    var s = b.querySelector('span');
    følg(function () {
      var nå = FORMATER.filter(function (f) { return på(f[0]); })[0];
      s.textContent = nå ? nå[1] : 'Automatisk';
    });
    return b;
  }
  // Gruppene: [vekt, knapper]. Høyest vekt går først inn i «…» når vinduet er smalt.
  function hjem(t, medPrøver) {
    if (t === 'spreadsheet') {
      return [
        [9, [lim(), pensel()]], [1, [skrift()]], [2, [størrelse()]],
        [1, [fet(), kursiv(), under(), tegnmeny(true)]],
        [2, [tekstfarge(), fargeknapp({ i: 'backgroundcolor', t: 'Fyllfarge', k: 'BackgroundColor', ingen: 'Ingen fyll' }), knapp({ i: 'setborderstyle', t: 'Kantlinjer', meny: fraMotor('BorderStyleMenu') })]],
        [4, [juster(true), knapp({ i: 'wraptext', t: 'Bryt tekst', uno: 'WrapText', på: 'WrapText' }), knapp({ i: 'mergecells', t: 'Slå sammen celler', uno: 'ToggleMergeCells', av: 'ToggleMergeCells', på: 'ToggleMergeCells' })]],
        [3, [tall(), knapp({ i: 'numberformatpercent', t: 'Prosent', uno: 'NumberFormatPercent', på: 'NumberFormatPercent' }), knapp({ i: 'numberformatdecdecimals', t: 'Færre desimaler', uno: 'NumberFormatDecDecimals' }), knapp({ i: 'numberformatincdecimals', t: 'Flere desimaler', uno: 'NumberFormatIncDecimals' })]],
        [5, [
          knapp({ i: 'autosum', t: 'Autosum', meny: fraMotor('AutoSumMenu') }),
          knapp({ i: 'datafilterautofilter', t: 'Sorter og filtrer', meny: liste([
            { t: 'Sorter stigende', i: 'sortascending', uno: 'SortAscending' }, { t: 'Sorter synkende', i: 'sortdescending', uno: 'SortDescending' }, { t: 'Sorter …', i: 'sortascending', uno: 'DataSort' }, '-',
            { t: 'Filter', i: 'datafilterautofilter', uno: 'DataFilterAutoFilter', på: 'DataFilterAutoFilter' }, { t: 'Fjern filteret', i: 'resetattributes', uno: 'DataFilterRemoveFilter' }
          ]) }),
          knapp({ i: 'insertcell', t: 'Rader og kolonner', meny: liste([
            { t: 'Rad over', i: 'insertrowsbefore', uno: 'InsertRowsBefore' }, { t: 'Rad under', i: 'insertrowsbefore', uno: 'InsertRowsAfter' },
            { t: 'Kolonne til venstre', i: 'insertcolumnsbefore', uno: 'InsertColumnsBefore' }, { t: 'Kolonne til høyre', i: 'insertcolumnsbefore', uno: 'InsertColumnsAfter' }, '-',
            { t: 'Slett rader', i: 'deleterows', uno: 'DeleteRows' }, { t: 'Slett kolonner', i: 'deletecolumns', uno: 'DeleteColumns' }, '-',
            { t: 'Frys rader og kolonner', i: 'freezepanes', uno: 'FreezePanes', på: 'FreezePanes' }
          ]) })
        ]]
      ];
    }
    if (t === 'presentation') {
      return [
        [1, [knapp({ i: 'insertpage', t: 'Nytt lysbilde', vis: true, klasse: 'sl-gull', meny: oppsettmeny('NewSlideLayoutMenu'), menyklasse: 'sl-oppsettmeny' }), knapp({ i: 'oppsett', t: 'Oppsett', meny: oppsettmeny('ChangeSlideLayoutMenu'), menyklasse: 'sl-oppsettmeny' })]],
        [9, [lim(), pensel()]], [1, [skrift()]], [2, [størrelse()]],
        [1, [fet(), kursiv(), under(), tegnmeny(false)]], [2, [tekstfarge(), markering()]],
        [4, [juster(false), linjer()].concat(lister())],
        [3, [tekstboks(), bilde(), figur(), tabell()]],
        [5, [fargeknapp({ i: 'fyll', t: 'Fyllfarge', k: 'FillColor', ingen: 'Ingen fyll', av: 'FillColor' }), fargeknapp({ i: 'strekfarge', t: 'Linjefarge', k: 'XLineColor', ingen: 'Automatisk', av: 'XLineColor' })]]
      ];
    }
    return [
      [9, [lim(), pensel()]], [1, medPrøver ? [prøve(STILER[0]), prøve(STILER[3]), prøve(STILER[1]),
        knapp({ i: 'ned', t: 'Alle stiler', utenPil: true, meny: stilmeny, menyklasse: 'sl-stilmeny' })] : [stil()]], [1, [skrift()]], [2, [størrelse()]],
      [1, [fet(), kursiv(), under(), tegnmeny(false)]], [2, [tekstfarge(), markering()]],
      [5, [lenke(), kommentar(), bilde(), tabell()]],
      [3, [juster(false), linjer()].concat(lister())]
    ];
  }
  function settInn(t) {
    if (t === 'spreadsheet') {
      return [
        [1, [bilde(true), figur(true)]], [1, [diagram(true), tekstboks(true)]],
        [2, [knapp({ i: 'functiondialog', t: 'Funksjon', vis: true, gjør: function () { kjør('functiondialog'); } }), knapp({ i: 'datapilotrun', t: 'Pivottabell', vis: true, uno: 'DataDataPilotRun' }), knapp({ i: 'insertsparkline', t: 'Minidiagram', vis: true, uno: 'InsertSparkline' })]],
        [3, [lenke(true), kommentar(true)]], [4, [symbol(true), knapp({ i: 'headerandfooter', t: 'Topp- og bunntekst', vis: true, uno: 'EditHeaderAndFooter' })]]
      ];
    }
    if (t === 'presentation') {
      return [
        [1, [knapp({ i: 'insertpage', t: 'Nytt lysbilde', vis: true, klasse: 'sl-gull', meny: oppsettmeny('NewSlideLayoutMenu'), menyklasse: 'sl-oppsettmeny' }), knapp({ i: 'dupliser', t: 'Dupliser', vis: true, gjør: function () { kjør('duplicatepage'); } })]],
        [1, [tekstboks(true), bilde(true)]], [2, [figur(true), tabell(true), diagram(true)]],
        [3, [knapp({ i: 'film', t: 'Lyd og video', vis: true, gjør: function () { kjør('insertmultimedia'); } }), lenke(true), kommentar(true)]],
        [4, [symbol(true), knapp({ i: 'headerandfooter', t: 'Bunntekst og nummer', vis: true, uno: 'HeaderAndFooter' })]]
      ];
    }
    return [
      [1, [bilde(true), tabell(true)]], [2, [figur(true), diagram(true), tekstboks(true)]],
      [2, [lenke(true), kommentar(true)]],
      [3, [
        knapp({ i: 'insertpagebreak', t: 'Skift', vis: true, meny: liste([
          { t: 'Sideskift', i: 'insertpagebreak', k: CMD + '↵', uno: 'InsertPagebreak' }, { t: 'Kolonneskift', i: 'formatcolumns', uno: 'InsertColumnBreak' }, { t: 'Linjeskift', i: 'insertbreak', k: '⇧↵', uno: 'InsertLinebreak' }, '-', { t: 'Seksjon …', i: 'insertsection', uno: 'InsertSection' }
        ]) }),
        knapp({ i: 'headerandfooter', t: 'Topp og bunn', vis: true, meny: liste([
          { t: 'Topptekst', i: 'insertpageheader', gjør: toppOgBunn('InsertPageHeader') }, { t: 'Bunntekst', i: 'insertpagefooter', gjør: toppOgBunn('InsertPageFooter') }, '-', { t: 'Sidetall …', i: 'pagenumberwizard', uno: 'PageNumberWizard' }
        ]) })
      ]],
      [4, [
        knapp({ i: 'insertmultiindex', t: 'Innhold og noter', vis: true, meny: liste([
          { t: 'Innholdsfortegnelse …', i: 'insertmultiindex', uno: 'InsertMultiIndex' }, '-', { t: 'Fotnote', i: 'insertfootnote', uno: 'InsertFootnote' }, { t: 'Sluttnote', i: 'insertendnote', uno: 'InsertEndnote' }, '-', { t: 'Bokmerke …', i: 'insertbookmark', uno: 'InsertBookmark' }
        ]) }),
        symbol(true),
        knapp({ i: 'insertobjectstarmath', t: 'Mer', vis: true, meny: liste([
          { t: 'Formel', i: 'insertobjectstarmath', uno: 'InsertObjectStarMath' }, { t: 'Dagens dato', i: 'dato', uno: 'InsertDateField' }, { t: 'Felt …', i: 'insertfieldctrl', uno: 'InsertFieldCtrl' }, { t: 'Tekstkunst …', i: 'fontworkgalleryfloater', uno: 'FontworkGalleryFloater' }
        ]) })
      ]]
    ];
  }

  // ---------- de andre fanene ----------
  // Faner som ikke står her, viser motorens bånd. Det gjør også
  // «Vis alle verktøyene» helt til høyre, så alt motoren kan, er ett trykk unna.
  function k(i, t, u, o) { // knapp med tekst; u er en UNO-kommando, eller «!navn» for motorens dispatcher
    o = o || {};
    o.i = i; o.t = t;
    if (o.vis === undefined) o.vis = true;
    if (u.charAt(0) === '!') o.gjør = function () { kjør(u.slice(1)); };
    else o.uno = u;
    return knapp(o);
  }
  function ki(i, t, u) { return k(i, t, u, { vis: false, av: u }); } // bare ikon, grå når den ikke kan brukes
  function v(i, t, u, o) { o = o || {}; o.på = u.charAt(0) === '!' ? u.slice(1) : u; return k(i, t, u, o); } // av/på
  function m(i, t, meny) { return knapp({ i: i, t: t, vis: true, meny: typeof meny === 'string' ? fraMotor(meny, i) : typeof meny === 'function' ? meny : liste(meny) }); }
  function ordne() {
    return m('lag', 'Ordne', [
      { t: 'Helt fremst', i: 'lag', uno: 'BringToFront', av: 'BringToFront' }, { t: 'Ett steg frem', i: 'lag', uno: 'ObjectForwardOne', av: 'ObjectForwardOne' },
      { t: 'Ett steg tilbake', i: 'lag', uno: 'ObjectBackOne', av: 'ObjectBackOne' }, { t: 'Helt bakerst', i: 'lag', uno: 'SendToBack', av: 'SendToBack' }, '-',
      { t: 'Til venstre', i: 'leftpara', uno: 'ObjectAlignLeft', av: 'ObjectAlignLeft' }, { t: 'Midtstill', i: 'centerpara', uno: 'AlignCenter', av: 'AlignCenter' }, { t: 'Til høyre', i: 'rightpara', uno: 'ObjectAlignRight', av: 'ObjectAlignRight' },
      { t: 'Øverst', i: 'alignup', uno: 'AlignUp', av: 'AlignUp' }, { t: 'På midten', i: 'alignvcenter', uno: 'AlignMiddle', av: 'AlignMiddle' }, { t: 'Nederst', i: 'aligndown', uno: 'AlignDown', av: 'AlignDown' }
    ]);
  }
  function bryting() {
    return m('brytning', 'Tekstbryting', [['WrapOff', 'Ingen bryting'], ['WrapOn', 'Rundt'], ['WrapIdeal', 'Best side'], ['WrapLeft', 'Til venstre for'], ['WrapRight', 'Til høyre for'], ['WrapThrough', 'Gjennom']].map(function (x) {
      return { t: x[1], uno: x[0], på: x[0], av: x[0] };
    }));
  }
  function snu() { return m('snu', 'Snu', [{ t: 'Snu vannrett', i: 'snu', uno: 'FlipHorizontal' }, { t: 'Snu loddrett', i: 'snu', uno: 'FlipVertical' }]); }
  function form() { return [fargeknapp({ i: 'fyll', t: 'Fyllfarge', k: 'FillColor', ingen: 'Ingen fyll', av: 'FillColor' }), fargeknapp({ i: 'strekfarge', t: 'Linjefarge', k: 'XLineColor', ingen: 'Automatisk', av: 'XLineColor' })]; }
  function gruppe() { return m('group', 'Grupper', [{ t: 'Grupper', i: 'group', uno: 'FormatGroup', av: 'FormatGroup' }, { t: 'Løs opp gruppen', i: 'ungroup', uno: 'FormatUngroup', av: 'FormatUngroup' }, '-', { t: 'Rediger i gruppen', uno: 'EnterGroup', av: 'EnterGroup' }, { t: 'Gå ut av gruppen', uno: 'LeaveGroup', av: 'LeaveGroup' }]); }
  function plassering() { return k('plassering', 'Plassering og størrelse', 'TransformDialog'); }
  function visning(t) {
    return [
      [3, [v('panel', 'Formatpanel', '.uno:SidebarDeck.PropertyDeck'), k('navigator', t === 'text' ? 'Dokumentstruktur' : 'Struktur', 'Navigator')]],
      [2, [k('zoomminus', 'Zoom ut', '!zoomout', { vis: false }), k('zoom', '100 %', '!zoomreset'), k('zoom', 'Zoom inn', '!zoomin', { vis: false })]],
      [4, [v('fullscreen', 'Statuslinje', '!showstatusbar'), k('mørk', 'Mørkt utseende', '!toggledarktheme')]]
    ];
  }
  var FLERE = {
    text: {
      Layout: function () { return [
        [1, [k('pagemargin', 'Marger', 'PageDialog'), m('orientation', 'Retning', 'MenuOrientation'), m('pagesize', 'Størrelse', 'MenuPageSizesWriter'), k('formatcolumns', 'Spalter', 'FormatColumns')]],
        [2, [k('insertpagebreak', 'Sideskift', 'InsertPagebreak'), k('watermark', 'Vannmerke', 'Watermark'), k('utskrift', 'Tittelside', 'TitlePageDialog')]],
        [4, [k('hyphenate', 'Orddeling', 'Hyphenate'), k('linenumberingdialog', 'Linjenummer', 'LineNumberingDialog')]], [3, [bryting(), ordne()]]
      ]; },
      References: function () { return [
        [1, [k('insertmultiindex', 'Innholdsfortegnelse', 'InsertMultiIndex'), k('oppdater', 'Oppdater alt', 'UpdateAll')]],
        [1, [k('insertfootnote', 'Fotnote', 'InsertFootnote'), k('insertendnote', 'Sluttnote', 'InsertEndnote')]],
        [2, [k('insertbookmark', 'Bokmerke', 'InsertBookmark'), k('insertreferencefield', 'Kryssreferanse', 'InsertReferenceField'), k('insertcaptiondialog', 'Bildetekst', 'InsertCaptionDialog', { av: 'InsertCaptionDialog' })]],
        [3, [m('insertfieldctrl', 'Felt', [{ t: 'Sidetall', uno: 'InsertPageNumberField' }, { t: 'Antall sider', uno: 'InsertPageCountField' }, { t: 'Dato', uno: 'InsertDateField' }, { t: 'Tittel', uno: 'InsertTitleField' }, '-', { t: 'Flere felt …', uno: 'InsertFieldCtrl' }]), k('insertindexesentry', 'Registeroppføring', 'InsertIndexesEntry')]]
      ]; },
      Review: function () { return [
        [1, [k('spellingandgrammardialog', 'Stavekontroll', 'SpellingAndGrammarDialog'), v('underline', 'Mens du skriver', 'SpellOnline'), k('thesaurusdialog', 'Synonymer', 'ThesaurusDialog', { av: 'ThesaurusDialog' }), m('languagemenu', 'Språk', 'LanguageMenu')]],
        [4, [k('wordcountdialog', 'Ordtelling', 'WordCountDialog')]],
        [2, [k('insertannotation', 'Kommentar', '!insertcomment'), v('showresolvedannotations', 'Vis kommentarer', '!showannotations')]],
        [1, [m('trackchanges', 'Spor endringer', 'RecordTrackedChangesMenu'), ki('prevrecord', 'Forrige endring', 'PreviousTrackedChange'), ki('nexttrackedchange', 'Neste endring', 'NextTrackedChange'), m('accepttrackedchange', 'Godta', 'AcceptTrackedChangesMenu'), m('rejecttrackedchange', 'Avvis', 'RejectTrackedChangesMenu')]],
        [5, [k('comparedocuments', 'Sammenlign', 'CompareDocuments'), k('accessibilitycheck', 'Tilgjengelighet', 'AccessibilityCheck')]]
      ]; },
      Format: function () { return [
        [1, [k('themedialog', 'Tema', 'ThemeDialog'), v('sidebar', 'Stiler', '.uno:SidebarDeck.StyleListDeck')]],
        [1, [k('bold', 'Tegn', 'FontDialog'), k('leftpara', 'Avsnitt', 'ParagraphDialog'), k('outlinebullet', 'Lister', 'OutlineBullet'), k('setoutline', 'Overskriftsnummer', 'ChapterNumberingDialog')]],
        [2, [k('pagedialog', 'Side', 'PageDialog'), k('formatcolumns', 'Spalter', 'FormatColumns'), k('insertsection', 'Seksjoner', 'EditRegion')]], [3, [plassering()]]
      ]; },
      Table: function () { return tabellfane(true); },
      Shape: function () { return [[1, form()], [2, [plassering(), snu()]], [1, [bryting(), ordne(), gruppe()]], [3, [k('insertcaptiondialog', 'Bildetekst', 'InsertCaptionDialog')]]]; },
      Picture: function () { return bildefane([bryting(), ordne()], [k('insertcaptiondialog', 'Bildetekst', 'InsertCaptionDialog')]); },
      View: function () { return [[1, [v('printlayout', 'Utskrift', 'PrintLayout'), v('browseview', 'Skjerm', 'BrowseView'), v('controlcodes', 'Formateringsmerker', 'ControlCodes'), v('ruler', 'Linjal', '!showruler')]]].concat(visning('text')); }
    },
    spreadsheet: {
      Layout: function () { return [
        [1, [k('pagemargin', 'Marger', 'PageFormatDialog'), m('orientation', 'Retning', 'MenuOrientation'), m('pagesize', 'Størrelse', 'MenuPageSizesCalc'), m('print', 'Utskriftsområde', 'MenuPrintRanges')]],
        [2, [v('togglesheetgrid', 'Rutenett', 'ToggleSheetGrid'), v('print', 'Skriv ut rutenett', 'TogglePrintGrid')]],
        [2, [m('insertrowsbefore', 'Radhøyde', 'MenuRowHeight'), m('insertcolumnsbefore', 'Kolonnebredde', 'MenuColumnWidth')]], [3, [ordne()]]
      ]; },
      Formula: function () { return [
        [1, [k('functiondialog', 'Funksjon', '!functiondialog'), m('autosum', 'Autosum', 'AutoSumMenu')]],
        [2, [m('valuta', 'Finans', 'FinancialFunctionsMenu'), m('hake', 'Logikk', 'LogicalFunctionsMenu'), m('drawtext', 'Tekst', 'TextFunctionsMenu'), m('dato', 'Dato', 'DateAndTimeFunctionsMenu'), m('recsearch', 'Oppslag', 'LookupAndRefFunctionsMenu'), m('insertobjectstarmath', 'Matematikk', 'MathAndTrigFunctionsMenu')]],
        [3, [k('definename', 'Navn', 'DefineName'), k('calculate', 'Regn ut på nytt', 'Calculate')]]
      ]; },
      Data: function () { return [
        [1, [k('sortascending', 'Stigende', 'SortAscending'), k('sortdescending', 'Synkende', 'SortDescending'), k('sortascending', 'Sorter …', 'DataSort')]],
        [1, [v('datafilterautofilter', 'Filter', 'DataFilterAutoFilter'), k('datafilterstandardfilter', 'Eget filter …', 'DataFilterStandardFilter'), k('resetattributes', 'Fjern filter', 'DataFilterRemoveFilter')]],
        [2, [k('validation', 'Validering', 'Validation'), k('formatcolumns', 'Tekst til kolonner', 'TextToColumns'), k('datapilotrun', 'Pivottabell', 'DataDataPilotRun')]],
        [3, [k('group', 'Grupper', 'Group'), k('ungroup', 'Løs opp', 'Ungroup'), k('calculate', 'Målsøking', 'GoalSeekDialog')]]
      ]; },
      Review: function () { return [
        [1, [k('spellingandgrammardialog', 'Stavekontroll', 'SpellDialog'), v('underline', 'Mens du skriver', 'SpellOnline'), m('languagemenu', 'Språk', 'LanguageMenu')]],
        [1, [k('insertannotation', 'Kommentar', '!insertcomment'), k('deletecomment', 'Slett kommentar', 'DeleteNote', { av: 'DeleteNote' })]],
        [2, [v('trackchanges', 'Spor endringer', 'TraceChangeMode'), k('accepttrackedchange', 'Behandle endringer', 'AcceptChanges')]], [3, [v('protect', 'Beskytt arket', 'Protect')]]
      ]; },
      Format: function () { return [
        [1, [k('cell', 'Celler', 'FormatCellDialog'), m('conditionalformatmenu', 'Betinget format', 'ConditionalFormatMenu'), v('sidebar', 'Stiler', '.uno:SidebarDeck.StyleListDeck')]],
        [2, [k('bold', 'Tegn', 'FontDialog'), k('leftpara', 'Avsnitt', 'ParagraphDialog'), k('pagedialog', 'Side', 'PageFormatDialog')]], [3, [k('insertsparkline', 'Minidiagram', 'InsertSparkline'), plassering()]]
      ]; },
      Shape: function () { return [[1, form()], [2, [plassering(), snu()]], [1, [ordne(), gruppe()]]]; },
      Picture: function () { return bildefane([ordne()], []); },
      View: function () { return [[1, [v('freezepanes', 'Frys rader og kolonner', 'FreezePanes'), k('freezepanes', 'Frys første rad', 'FreezePanesRow'), k('freezepanes', 'Frys første kolonne', 'FreezePanesColumn'), v('cell', 'Fokuscelle', '!columnrowhighlight')]]].concat(visning('spreadsheet')); }
    },
    presentation: {
      Slideshow: function () { return [
        [1, [k('presentation', 'Fra begynnelsen', '!presentation', { klasse: 'sl-gull' }), k('film', 'Fra dette lysbildet', '!presentation-currentslide')]],
        [2, [k('browseview', 'I eget vindu', '!present-in-window'), k('notater', 'Med notater', '!presenterconsole')]], [3, [k('browseview', 'Vis lysbildet', '!showslide'), k('lukkøye', 'Skjul lysbildet', '!hideslide')]]
      ]; },
      Review: function () { return [
        [1, [k('spellingandgrammardialog', 'Stavekontroll', 'SpellDialog'), v('underline', 'Mens du skriver', 'SpellOnline'), m('languagemenu', 'Språk', 'LanguageMenu')]],
        [2, [k('insertannotation', 'Kommentar', '!insertcomment'), k('deletecomment', 'Slett alle kommentarer', 'DeleteAllAnnotation')]]
      ]; },
      Format: function () { return [
        [1, form()], [1, [k('bold', 'Tegn', 'FontDialog'), k('leftpara', 'Avsnitt', 'ParagraphDialog'), k('outlinebullet', 'Lister', 'OutlineBullet')]], [2, [plassering(), snu(), ordne(), gruppe()]], [3, [k('pagesetup', 'Lysbilde', 'PageSetup')]]
      ]; },
      Table: function () { return tabellfane(false); },
      Shape: function () { return [[1, form()], [2, [plassering(), snu()]], [1, [ordne(), gruppe()]]]; },
      Picture: function () { return bildefane([ordne()], []); },
      View: function () { return [[1, [v('notater', 'Notater', '!notespanel'), v('sideoppsett', 'Hovedlysbilde', 'SlideMasterPage'), v('togglesheetgrid', 'Rutenett', 'GridVisible'), v('ruler', 'Linjal', '!showruler')]]].concat(visning('presentation')); }
    }
  };
  function tabellfarger(dok) {
    return [2, dok ? [fargeknapp({ i: 'backgroundcolor', t: 'Cellefarge', k: 'TableCellBackgroundColor', ingen: 'Ingen farge' }), knapp({ i: 'setborderstyle', t: 'Kantlinjer', meny: fraMotor('BorderStyleMenuWriter') })] : [fargeknapp({ i: 'backgroundcolor', t: 'Cellefarge', k: 'FillColor', ingen: 'Ingen farge' })]];
  }
  function tabellfane(dok) {
    return [
      [1, [m('insertrowsbefore', 'Rader', [{ t: 'Rad over', i: 'insertrowsbefore', uno: 'InsertRowsBefore' }, { t: 'Rad under', i: 'insertrowsbefore', uno: 'InsertRowsAfter' }, '-', { t: 'Fordel jevnt', uno: 'DistributeRows' }, { t: 'Merk raden', uno: 'EntireRow' }, '-', { t: 'Slett raden', i: 'deleterows', uno: 'DeleteRows' }]),
        m('insertcolumnsbefore', 'Kolonner', [{ t: 'Kolonne til venstre', i: 'insertcolumnsbefore', uno: 'InsertColumnsBefore' }, { t: 'Kolonne til høyre', i: 'insertcolumnsbefore', uno: 'InsertColumnsAfter' }, '-', { t: 'Fordel jevnt', uno: 'DistributeColumns' }, { t: 'Merk kolonnen', uno: 'EntireColumn' }, '-', { t: 'Slett kolonnen', i: 'deletecolumns', uno: 'DeleteColumns' }])]],
      [2, [k('mergecells', 'Slå sammen', 'MergeCells', { av: 'MergeCells' }), k('insertcell', 'Del opp', 'SplitCell', { av: 'SplitCell' })]],
      tabellfarger(dok),
      [3, [juster(false), ki('alignup', 'Øverst i cellen', 'CellVertTop'), ki('alignvcenter', 'Midt i cellen', 'CellVertCenter'), ki('aligndown', 'Nederst i cellen', 'CellVertBottom')]],
      [4, (dok ? [k('sortascending', 'Sorter', 'TableSort')] : []).concat([k('cell', 'Alle tabellvalg', 'TableDialog'), k('deletecomment', 'Slett tabellen', 'DeleteTable')])]
    ];
  }
  function bildefane(plasser, slutt) {
    return [
      [1, [k('beskjær', 'Beskjær', 'Crop'), m('lys', 'Lysstyrke', 'PictureBrightness'), m('kontrast', 'Kontrast', 'PictureContrast'), m('insertgraphic', 'Farger', 'PictureColorMode'), m('øye', 'Gjennomsiktighet', 'PictureTransparency')]],
      [1, plasser], [2, [plassering(), snu()].concat(slutt)]
    ];
  }

  // Galleriene lastes av motoren ved behov. La dem stå i ro, slik at også
  // tastaturnavigasjon, forhåndsvisninger og valgene i listene følger motoren.
  var detalj = null;
  function detaljer(b, id) {
    var rad = document.getElementById('toolbar-row');
    if (detalj) {
      detalj.setAttribute('aria-expanded', 'false');
      detalj.classList.remove('valgt');
    }
    detalj = rad && b !== detalj ? b : null;
    if (!rad) return;
    var gammel = rad.querySelector('.sl-utvalg');
    if (gammel) gammel.classList.remove('sl-utvalg');
    rad.classList.toggle('sl-detaljer', !!detalj);
    if (detalj) {
      b.setAttribute('aria-expanded', 'true');
      b.classList.add('valgt');
      var mål = rad.querySelector('#' + id);
      if (mål) {
        mål.classList.add('sl-utvalg');
        var felt = mål.matches('button,input,select') ? mål : mål.querySelector('button,input,select,[tabindex]');
        if (felt) felt.focus({ preventScroll: true });
      }
    }
    window.dispatchEvent(new Event('resize'));
  }
  function visValg(i, t, id) {
    var b = knapp({ i: i, t: t, vis: true, gjør: function () { lukkAlle(); detaljer(b, id); } });
    b.setAttribute('aria-expanded', 'false');
    b.setAttribute('aria-controls', 'toolbar-row');
    b.insertAdjacentHTML('beforeend', '<i class="sl-pil">' + svg('ned', 14) + '</i>');
    return b;
  }
  document.addEventListener('keydown', function (e) {
    if (!detalj || !e.target.closest || e.defaultPrevented || e.key !== 'Escape' || !e.target.closest('#toolbar-wrapper')) return;
    var tilbake = detalj;
    detaljer(null);
    if (tilbake.offsetWidth) tilbake.focus();
    else if (valgt) linjer_[valgt].mer.focus();
  });

  // Bruk knappene som allerede finnes i båndet. Ikke gjett på kommandoer
  // hvis motoren har byttet ut et verktøy eller viser en annen diagramtype.
  function snarvei(i, t, id) {
    var knappForDiagram = knapp({ i: i, t: t, vis: true, gjør: function () {
      var rom = document.querySelector('#Chart-container [modelid="' + id + '"]');
      var b = rom && (rom.matches('button') ? rom : rom.querySelector('button'));
      if (b && !b.disabled && !b.closest('[aria-disabled="true"], .disabled')) b.click();
      else if (!b) {
        lukkAlle();
        detaljer(knappForDiagram, 'Chart-container');
      }
    } });
    return knappForDiagram;
  }
  function diagramfane() {
    return [
      [1, [snarvei('insertobjectchart', 'Diagramtype', 'chart-type'), snarvei('panel', 'Formater utvalg', 'chart-format-selection')]],
      [2, [snarvei('drawtext', 'Titler', 'chart-insert-titles'), snarvei('forklaring', 'Forklaring', 'chart-legend')]],
      [3, [snarvei('akser', 'Vannrett akse', 'chart-diagram-axis-x'), snarvei('akser', 'Loddrett akse', 'chart-diagram-axis-y')]]
    ];
  }
  function tabellutforming(dok) {
    return [
      [1, [visValg('tabellstil', 'Tabellstiler', 'table-design-styles-group'), visValg('cell', 'Rader og kolonner', 'table-design-options')]],
      tabellfarger(dok),
      [2, [k('panel', 'Tabellegenskaper', 'TableDialog')]]
    ];
  }
  FLERE.text.TableDesign = function () { return tabellutforming(true); };
  FLERE.presentation.TableDesign = function () { return tabellutforming(false); };
  FLERE.presentation.Design = function () {
    return [
      [1, [visValg('maler', 'Maler', 'design-master-page-group'), visValg('tema', 'Temafarger', 'themes-group')]],
      [1, [knapp({ i: 'oppsett', t: 'Oppsett', vis: true, meny: oppsettmeny('ChangeSlideLayoutMenu'), menyklasse: 'sl-oppsettmeny' }), k('pagesetup', 'Lysbildestørrelse', 'PageSetup')]],
      [2, [v('sideoppsett', 'Hovedlysbilde', 'SlideMasterPage'), k('headerandfooter', 'Bunntekst og nummer', 'HeaderAndFooter')]]
    ];
  };
  FLERE.presentation.Transition = function () {
    return [
      [1, [visValg('overgang', 'Velg overgang', 'transitions-group'), visValg('varighet', 'Variant og varighet', 'transition-modify-group')]],
      [2, [visValg('tidslinje', 'Neste lysbilde', 'Transition-advance-group')]],
      // Animasjonene har ingen egen fane i motoren. Panelet til høyre har alt: effekt, start, retning og rekkefølge.
      [2, [k('animasjon', 'Animasjoner', 'CustomAnimation', { på: 'CustomAnimation' })]],
      [3, [k('film', 'Vis fra dette lysbildet', '!presentation-currentslide')]]
    ];
  };
  FLERE.text.Chart = FLERE.spreadsheet.Chart = FLERE.presentation.Chart = diagramfane;

  // ---------- linja ----------
  // Begge visningene bruker de samme menyene, tilstandene og kommandoene.
  var bredSkjerm = window.matchMedia('(min-width: 960px)');
  var klassisk = husk('klassisk').på !== false;
  function stable(øverst, nederst) {
    var blokk = el('div', 'sl-stabel');
    [øverst, nederst].forEach(function (knapper) {
      var rad = el('div', 'sl-rekke');
      knapper.forEach(function (b) { rad.appendChild(b); });
      blokk.appendChild(rad);
    });
    return blokk;
  }
  function stor(b) {
    b.classList.add('sl-stor');
    if (!b.querySelector('span')) {
      var navn = el('span');
      navn.textContent = b.getAttribute('aria-label');
      b.insertBefore(navn, b.querySelector('.sl-pil'));
    }
    return b;
  }
  function prøve(stil) {
    return knapp({ t: stil[1], vis: true, klasse: 'sl-prøve',
      på: function () { return stilNavn().id === stil[0]; },
      gjør: function () { kart().applyStyle(stil[0], 'ParagraphStyles'); fokus(); }
    });
  }
  function klassiskHjem(t) {
    var ark = t === 'spreadsheet', lysbilder = t === 'presentation';
    var deler = hjem(t, true).map(function (g) { return g[1]; });
    var sider = lysbilder && deler.shift();
    var klipp = deler.shift();
    var stiler = t === 'text' && deler.shift();
    var skrifter = deler.shift().concat(deler.shift());
    var tegn = deler.shift().concat(deler.shift());
    var inn = stiler && deler.shift();
    var avsnitt = deler.shift();
    var retning = (ark ? JUSTER.celle : JUSTER.tekst).map(function (v) {
      return knapp({ t: v[1], i: v[2], uno: v[0], på: v[0], k: v[3] ? CMD + v[3] : '' });
    });
    var grupper = [[5, [stor(klipp[0]), stable([
      knapp({ i: 'cut', t: 'Klipp ut', uno: 'Cut', av: 'Cut' }),
      knapp({ i: 'copy', t: 'Kopier', uno: 'Copy', av: 'Copy' })
    ], [klipp[1]])], 'Utklippstavle']];
    if (sider) grupper.push([1, sider.map(stor), 'Lysbilder']);
    grupper.push([1, [stable(skrifter, tegn)], 'Skrift']);
    grupper.push([2, [stable(avsnitt.slice(1), retning.concat(avsnitt[0]))], ark ? 'Justering' : 'Avsnitt']);
    if (ark) {
      var format = deler.shift(), valg = deler.shift();
      grupper.push([2, [stable([format[0]], format.slice(1))], 'Tall'],
        [4, [stor(valg[2])], 'Celler'], [3, valg.slice(0, 2).map(stor), 'Redigering']);
    } else if (sider) {
      var tegning = deler.shift(), farger = deler.shift();
      grupper.push([3, [stor(tegning[2]), stable(tegning.slice(0, 2).concat(tegning[3]), farger)], 'Tegning']);
    } else {
      grupper.push([3, stiler, 'Stiler'],
        [6, [stable(inn.slice(0, 2), inn.slice(2))], 'Sett inn']);
    }
    return grupper;
  }
  function klassiskInn(t) {
    var navn = {
      text: ['Bilder og tabeller', 'Illustrasjoner', 'Lenker og kommentarer', 'Sider', 'Referanser og symboler'],
      presentation: ['Lysbilder', 'Tekst og bilder', 'Illustrasjoner', 'Medier og lenker', 'Symboler og felt'],
      spreadsheet: ['Illustrasjoner', 'Diagram og tekst', 'Analyse', 'Lenker og kommentarer', 'Tekst']
    };
    return settInn(t).map(function (g, i) { return [g[0], g[1].map(stor), navn[t][i]]; });
  }
  var FELLES = {
    Shape: ['Figurstiler', 'Størrelse', 'Ordne', 'Referanser'],
    Picture: ['Juster', 'Ordne', 'Størrelse'],
    View: ['Visning', 'Ruter', 'Zoom', 'Utseende'],
    Chart: ['Diagram', 'Diagramelementer', 'Akser'],
    Table: ['Rader og kolonner', 'Slå sammen', 'Kantlinjer', 'Justering', 'Tabell'],
    TableDesign: ['Tabellstiler', 'Skyggelegging', 'Tabell']
  };
  var GRUPPER = {
    text: {
      Layout: ['Utskriftsformat', 'Sider', 'Avsnitt', 'Ordne'],
      References: ['Innholdsfortegnelse', 'Fotnoter', 'Referanser', 'Felt'],
      Review: ['Språkkontroll', 'Statistikk', 'Kommentarer', 'Sporing', 'Kontroll'],
      Format: ['Dokumentformatering', 'Tekst', 'Sideoppsett', 'Ordne']
    },
    spreadsheet: {
      Layout: ['Utskriftsformat', 'Arkalternativer', 'Cellestørrelse', 'Ordne'],
      Formula: ['Sett inn', 'Funksjonsbibliotek', 'Navn og beregning'],
      Data: ['Sorter', 'Filtrer', 'Dataverktøy', 'Disposisjon'],
      Review: ['Språk', 'Kommentarer', 'Endringer', 'Beskyttelse'],
      Format: ['Stiler', 'Formatering', 'Objekter']
    },
    presentation: {
      Slideshow: ['Start fremvisning', 'Visning', 'Lysbilder'],
      Review: ['Språk', 'Kommentarer'],
      Format: ['Figurstiler', 'Tekst', 'Ordne', 'Sideoppsett'],
      Design: ['Temaer', 'Tilpass', 'Hovedlysbilde'],
      Transition: ['Overgang til dette lysbildet', 'Tidsberegning', 'Animasjon', 'Forhåndsvisning']
    }
  };
  function innhold(fane, t, stort) {
    if (stort && fane === 'Home-tab-label') return klassiskHjem(t);
    if (stort && fane === 'Insert-tab-label') return klassiskInn(t);
    if (fane === 'Home-tab-label') return hjem(t);
    if (fane === 'Insert-tab-label') return settInn(t);
    var id = fane.replace('-tab-label', '');
    var deler = FLERE[t][id]();
    if (!stort) return deler;
    var titler = FELLES[id] || GRUPPER[t][id];
    return deler.map(function (g, i) {
      // Fargeprøver og ikonrader beholder sine egne markører.
      var knapper = g[1].map(function (b) {
        return b.classList.contains('med-tekst') ? stor(b) : b;
      });
      return [g[0], knapper, titler && titler[i]];
    });
  }
  function harLinje(id, t) { return id === 'Home-tab-label' || id === 'Insert-tab-label' || !!(id && FLERE[t] && FLERE[t][id.replace('-tab-label', '')]); }
  // «Vis alle verktøyene»: motorens fulle bånd i stedet for linja. Valget huskes, som i kontorprogrammene.
  var fullt = husk('fulltBånd').på === true;
  var tilbakeknapp = null;
  function settFullt(verdi) {
    fullt = verdi;
    husk('fulltBånd', { på: verdi });
    bytt();
  }
  var linjer_ = {}; // hvilken fane → { rot, grupper }
  var valgt = null;
  function lag(fane, t, stort, kanBytte) {
    var l = el('div', stort ? 'sl-linje sl-bånd' : 'sl-linje');
    l.setAttribute('role', 'toolbar');
    l.setAttribute('aria-label', (document.getElementById(fane) || l).textContent || 'Verktøy');
    l.setAttribute('data-fane', fane);
    var grupper = innhold(fane, t, stort).map(function (g) {
      var d = el('div', 'sl-gruppe');
      if (g[2]) {
        d.setAttribute('role', 'group');
        d.setAttribute('aria-label', g[2]);
      }
      g[1].forEach(function (k) { d.appendChild(k); });
      l.appendChild(d);
      return { vekt: g[0], node: d, bredde: 0 };
    });
    var post = { rot: l, grupper: grupper };
    post.mer = knapp({ i: 'mer', t: 'Mer', utenPil: true, klasse: 'sl-mer', menyklasse: 'sl-mermeny', meny: function (f) {
      grupper.forEach(function (g) { if (g.skjult) { g.node.hidden = false; f.appendChild(g.node); } });
      return function () { grupper.forEach(function (g) { l.insertBefore(g.node, post.mer); }); plass(post); };
    } });
    l.appendChild(post.mer);
    post.slutt = el('div', 'sl-slutt');
    if (fane !== 'Slideshow-tab-label' && fane !== 'Chart-tab-label') post.slutt.appendChild(formatpanel());
    if (kanBytte) post.slutt.appendChild(knapp({
      i: stort ? 'kompakt' : 'bånd', klasse: 'sl-båndvalg',
      t: stort ? 'Vis forenklet bånd' : 'Vis klassisk bånd',
      gjør: function () {
        klassisk = !stort;
        husk('klassisk', { på: klassisk });
        bytt();
        linjer_[valgt].rot.querySelector('.sl-båndvalg').focus();
      }
    }));
    post.slutt.appendChild(knapp({ i: 'utvid', t: 'Vis alle verktøyene', gjør: function () { settFullt(true); } }));
    l.appendChild(post.slutt);
    // Piltastene flytter mellom knappene, som i en vanlig verktøylinje.
    l.addEventListener('keydown', function (e) {
      if (stabel.length || e.target.tagName === 'INPUT' || (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft')) return;
      var alle = [].filter.call(l.querySelectorAll('button, input'), function (x) { return x.offsetParent; });
      var n = alle[alle.indexOf(document.activeElement) + (e.key === 'ArrowRight' ? 1 : -1)];
      if (n) { e.preventDefault(); n.focus(); }
    });
    return post;
  }
  function plass(p) {
    if (!p || !p.rot.offsetWidth || stabel.length) return;
    p.grupper.forEach(function (g) { g.node.hidden = false; g.skjult = false; });
    p.mer.hidden = true;
    var luft = 24 + (p.slutt ? p.slutt.offsetWidth + 12 : 0);
    var plassen = p.rot.clientWidth - luft;
    var sum = 0;
    p.grupper.forEach(function (g) { g.bredde = g.node.offsetWidth; sum += g.bredde; });
    if (sum <= plassen) return;
    p.mer.hidden = false;
    plassen -= 44;
    var rekke = p.grupper.slice().sort(function (a, b) { return b.vekt - a.vekt || p.grupper.indexOf(b) - p.grupper.indexOf(a); });
    for (var i = 0; i < rekke.length && sum > plassen; i++) {
      rekke[i].skjult = true;
      rekke[i].node.hidden = true;
      sum -= rekke[i].bredde;
    }
  }
  function oppdater() {
    følgere.forEach(function (f) { try { f(); } catch (e) { /* en tilstand motoren ikke har ennå */ } });
  }
  var venter = 0;
  function oppdaterSnart() {
    if (venter) return;
    venter = requestAnimationFrame(function () { venter = 0; oppdater(); });
  }
  function kanBrukes() {
    var m = kart();
    // Bare i redigering på store skjermer. Mobilvisningen og Skjold-appene har sine egne linjer.
    return !!(m && m.stateChangeHandler && m.applyFont && m._docLoaded && ['text', 'spreadsheet', 'presentation'].indexOf(type()) >= 0 &&
      !html.classList.contains('skjold-app') && !(window.mode && window.mode.isMobile && window.mode.isMobile()) && document.querySelector('.main-nav.hasnotebookbar'));
  }
  function bytt() {
    var ramme = document.getElementById('toolbar-wrapper');
    var fane = document.querySelector('.notebookbar-tabs-container .ui-tab.notebookbar.selected');
    var id = fane && fane.id;
    var har = !!(ramme && kanBrukes() && harLinje(id, type()));
    var kanBytte = (har && html.hasAttribute('data-kontor')) || id === 'Home-tab-label' || id === 'Insert-tab-label';
    var stort = kanBytte && klassisk && bredSkjerm.matches;
    var vis = har && !fullt ? id + (stort ? '-klassisk' : '') : null;
    if (har && fullt && !tilbakeknapp) {
      tilbakeknapp = el('div', 'sl-tilbake');
      tilbakeknapp.appendChild(knapp({ i: 'utvid', t: 'Vis enkel linje', gjør: function () { settFullt(false); } }));
    }
    if (tilbakeknapp) { if (har && fullt) { if (tilbakeknapp.parentNode !== ramme) ramme.appendChild(tilbakeknapp); } else tilbakeknapp.remove(); }
    if (vis === valgt && (!vis || linjer_[vis].rot.isConnected)) return;
    lukkAlle();
    if (detalj) detaljer(null);
    if (vis) {
      if (!linjer_[vis]) linjer_[vis] = lag(id, type(), stort, kanBytte);
      Object.keys(linjer_).forEach(function (k) { if (k !== vis) linjer_[k].rot.remove(); });
      ramme.insertBefore(linjer_[vis].rot, ramme.firstChild);
    } else Object.keys(linjer_).forEach(function (k) { linjer_[k].rot.remove(); });
    valgt = vis;
    html.classList.toggle('skjold-linje', !!vis);
    if (vis) { oppdater(); plass(linjer_[vis]); }
    // Dokumentet får plassen som ble ledig.
    setTimeout(function () { window.dispatchEvent(new Event('resize')); }, 0);
  }
  var byttVent = 0;
  function byttSnart() {
    if (byttVent) return;
    byttVent = requestAnimationFrame(function () { byttVent = 0; bytt(); });
  }
  bredSkjerm.addEventListener('change', byttSnart);
  window.addEventListener('resize', function () { if (valgt) { if (!stabel.length || !document.querySelector('.sl-mermeny')) lukkAlle(); plass(linjer_[valgt]); } });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { if (valgt) plass(linjer_[valgt]); });

  (function koble() {
    var m = kart();
    if (!m || !m.on) return setTimeout(koble, 300);
    m.on('commandstatechanged', oppdaterSnart);
    m.on('updatetoolbarcommandvalues', oppdaterSnart);
    m.on('docloaded updatepermission', byttSnart);
    m.on('mousedown', lukkAlle);
    new MutationObserver(function (l) {
      for (var i = 0; i < l.length; i++) {
        var n = l[i].target;
        if (n.classList && (n.classList.contains('ui-tab') || l[i].type === 'childList')) return byttSnart();
      }
    }).observe(document.querySelector('.main-nav') || document.body, { attributes: true, attributeFilter: ['class'], childList: true, subtree: true });
    byttSnart();
  })();
});
