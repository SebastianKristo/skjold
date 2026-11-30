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
  settLogo();
  settOm();
  navnPåFaner();
  hundreProsent();
});
