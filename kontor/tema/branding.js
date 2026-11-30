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
  settLogo();
  settOm();
});
