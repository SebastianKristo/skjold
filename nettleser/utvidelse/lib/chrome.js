// Bro til Chromium: utvidelsen er skrevet mot browser.* (Firefox). I Chromium finnes bare chrome.*.
// Lastes først, både i bakgrunnen (service worker) og på sidene. I Firefox gjør filen ingenting.
// Forskjellen som teller: i Firefox kan en lytter på runtime.onMessage svare med et løfte (promise).
// I Chromium må svaret gå via sendResponse. Broen gjør det for oss.
if (!globalThis.browser && globalThis.chrome && chrome.runtime) {
  const bind = (mal, navn) => {
    const v = mal[navn];
    return typeof v === "function" ? v.bind(mal) : v;
  };
  const lyttere = new Map();
  const onMessage = {
    addListener(fn) {
      const innpakket = (melding, avsender, svar) => {
        let r;
        try { r = fn(melding, avsender); } catch (e) { svar({ feil: String((e && e.message) || e) }); return false; }
        if (r && typeof r.then === "function") {
          r.then((v) => svar(v), (e) => svar({ feil: String((e && e.message) || e) }));
          return true;
        }
        if (r !== undefined) svar(r);
        return false;
      };
      lyttere.set(fn, innpakket);
      chrome.runtime.onMessage.addListener(innpakket);
    },
    removeListener(fn) {
      const i = lyttere.get(fn);
      if (i) chrome.runtime.onMessage.removeListener(i);
      lyttere.delete(fn);
    },
    hasListener: (fn) => lyttere.has(fn),
  };
  const runtime = new Proxy(chrome.runtime, { get: (m, k) => (k === "onMessage" ? onMessage : bind(m, k)) });
  globalThis.browser = new Proxy(chrome, { get: (m, k) => (k === "runtime" ? runtime : m[k]) });
}
