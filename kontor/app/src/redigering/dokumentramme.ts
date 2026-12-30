// Appen leverer også de viktigste visningsreglene selv. Da vises ikke
// motorens navigasjon hvis servertemaet er gammelt eller kommer sent.
// Behold motorens egen klikkflate og tilgangskontroll for filer som må
// åpnes manuelt for redigering. Bare utseendet til blyanten endres.
// .leaflet-control-zoom er motorens runde pluss for nytt lysbilde; appen har
// «Nytt lysbilde» i Sett inn. Navigeringspanelet skjules bare når appen selv
// viser lysbildene (temaet setter skjold-app-stripe når appen ber om det).
const mobilflate = ([lys, mørk]: readonly [string, string]) => `
  html:root body #toolbar-row,
  html:root body #toolbar-down,
  html:root body #main-menu-btn,
  html:root body #main-menu-state,
  html:root body .main-nav,
  html:root body #skjold-topp,
  html:root body #skjold-hoyre,
  html:root body #closebuttonwrapper,
  html:root body #toolbar-search,
  html:root body .notebookbar-shortcuts-bar,
  html:root body #toolbar-wrapper .notebookbar-scroll-wrapper,
  html:root body .leaflet-control-zoom,
  html:root body .sl-linje,
  html:root body #mobile-edit-button-image,
  html.skjold-app-stripe body #navigation-sidebar {
    display: none !important;
  }
  html:root body #mobile-edit-button {
    width: auto !important;
    min-width: 88px;
    height: 46px !important;
    padding: 0 18px !important;
    border-radius: 23px !important;
    background: ${lys} !important;
    color: white !important;
    box-sizing: border-box;
    box-shadow: 0 3px 12px #0002 !important;
    align-items: center;
    justify-content: center;
  }
  html:root body #mobile-edit-button::after {
    content: "Rediger";
    font: 600 15px 'Sora', system-ui, sans-serif;
  }
  html:root[data-theme="dark"] body #mobile-edit-button {
    background: ${mørk} !important;
    color: #141416 !important;
  }
`;

// En egen stilmal følger dokumentet også når motoren bygger verktøylinjen
// på nytt. Unngå å endre dokumentets HTML, menyer, tastefelt og hendelser.
// Om malen alt er satt, spørres dokumentet selv: WebKit kan bruke samme
// vindu på nytt når rammen går fra den tomme siden til motoren, og da ville
// et merke på vinduet ha hindret malen i det nye dokumentet.
const dokumentstil = (farge: readonly [string, string]) => `
      try {
        const ark = window.__skjoldMobilstil;
        if (!ark || !document.adoptedStyleSheets.includes(ark)) {
          const nytt = new CSSStyleSheet();
          nytt.replaceSync(${JSON.stringify(mobilflate(farge))});
          document.adoptedStyleSheets = [...document.adoptedStyleSheets, nytt];
          window.__skjoldMobilstil = nytt;
        }
      } catch (_) {
        // Eldre WebKit uten konstruerte stilark bruker serverens tema.
      }
`;

// Motoren tømmer oppsettkøen helt før den tegner. Går Presentasjon fra lesing
// til redigering før lysbildene er målt, legger en oppgave fra lesevisningen
// seg selv inn igjen i det uendelige, og hele siden låser seg (alltid på iPad,
// og på iPhone med eldre servere). Hver tømming får derfor en øvre grense. Det
// som er igjen, prøves på nytt litt senere, og slippes etter 40 forsøk, så en
// forlatt visning ikke bruker strøm. Køen finnes fra motoren starter, lenge før
// dokumentet. Finnes ikke grepet, skjer ingenting.
const køgrense = `
      const venterKo = setInterval(() => {
        const ko = window.app && window.app.layoutingService;
        if (!ko) return;
        clearInterval(venterKo);
        const { runTheTopTask: kjor, cancelFrame: start, _flushLayoutingQueue: tom } = ko;
        if (ko.skjoldGrense || !kjor || !start || !tom || !ko._scheduleLayouting || !Array.isArray(ko._layoutTasks)) return;
        ko.skjoldGrense = true;
        let igjen = 200, forsok = 0;
        const nyGrense = () => { igjen = ko._layoutTasks.length + 200; };
        ko.cancelFrame = function () { nyGrense(); return start.call(ko); };
        ko._flushLayoutingQueue = function () { nyGrense(); return tom.call(ko); };
        ko.runTheTopTask = function () {
          if (igjen-- > 0) return kjor.call(ko);
          const rest = ko._layoutTasks;
          ko._layoutTasks = [];
          nyGrense();
          if (forsok++ < 40) setTimeout(() => { ko._layoutTasks.push(...rest); ko._scheduleLayouting(); }, 250);
          return false;
        };
      }, 20);
`;

// Når flaten endrer størrelse, tar motoren tilbake fokus i en åpen tekstboks. Det
// skjer også idet tastaturet lukkes, så i Presentasjon på iPad kom det alltid opp
// igjen. Er skrivefeltet forlatt, får det derfor ikke fokus før brukeren trykker i
// dokumentet eller på en tast. Rett etter et trykk slipper motoren fokus selv og
// tar det igjen når serveren svarer, så da låses det ikke.
const tastaturlås = `
      let felt = null, trykket = 0;
      const slipp = () => { if (felt) delete felt.focus; felt = null; };
      document.addEventListener('focusout', (e) => {
        const f = e.target;
        if (!f || f.id !== 'clipboard-area' || Date.now() - trykket < 700) return;
        setTimeout(() => {
          if (document.activeElement !== f) { felt = f; f.focus = () => {}; }
        }, 0);
      }, true);
      document.addEventListener('keydown', slipp, true);
      for (const t of ['touchstart', 'touchend', 'pointerdown', 'mousedown']) {
        document.addEventListener(t, () => { trykket = Date.now(); slipp(); }, true);
      }
`;

// Drive legger en mørk flate bak rammen. Uten denne regelen blinker skjermen
// svart i lyst utseende, fra Drive er klar til motoren tegner første bilde.
const rammestil = `
      try {
        const lys = new CSSStyleSheet();
        lys.replaceSync('.kontor-flate iframe { background: transparent !important; }');
        document.adoptedStyleSheets = [...document.adoptedStyleSheets, lys];
      } catch (_) {}
`;

// WKWebView kan utelate appnavnet i dokumentets egen nettleser-ID.
// Kjør Drive-broen kun i hovedvinduet. Den direkte dokumentrammen får
// bare utseendet, køgrensen og tastaturlåsen, uten tilgang til broen eller brukerdata.
export function skriptForRammer(hovedskript: string, farge: readonly [string, string] = ['#4056be', '#a7b5ff']): string {
  return `(function () {
    if (window === window.top) {
      ${hovedskript}
      ${hovedskript ? rammestil : ''}
    } else if (window.parent === window.top && window.name === 'kontor-ramme') {
      window.__skjoldDokumentflate = true;
      ${dokumentstil(farge)}
      ${køgrense}${tastaturlås}
    }
  })();true;`;
}
