// Skjold Huske · innlogging og førstegangsoppsett (samme flyt som Skjold Torden).
// - Ny server: «Sett opp med Skjold» (kode på hjem.skjold-lab.com/koble, så «Logg inn med Skjold»), eller konto med passord.
// - Ellers: «Logg inn med Skjold» (når serveren er koblet til Skjold Cloud) og brukernavn og passord.
const $ = (s) => document.querySelector(s);
function h(tag, attr = {}, ...barn) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attr || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'class') el.className = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const b of barn.flat(Infinity)) if (b !== null && b !== undefined && b !== false) el.append(b instanceof Node ? b : document.createTextNode(String(b)));
  return el;
}
async function api(metode, sti, kropp) {
  const r = await fetch(sti, { method: metode, credentials: 'same-origin', cache: 'no-store', headers: kropp ? { 'Content-Type': 'application/json' } : {}, body: kropp ? JSON.stringify(kropp) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error || `Serveren svarte ${r.status}`), { status: r.status });
  return j;
}
const IKON = {
  bruker: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c1-4 4.5-6 8-6s7 2 8 6"/></svg>',
  lås: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
  info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/></svg>',
};
const SKJOLD_MERKE = '<svg viewBox="0 0 169.12 117.65" aria-hidden="true"><rect x="0" width="22.06" height="58.82" rx="11.03" fill="currentColor"/><rect x="36.76" width="22.06" height="88.24" rx="11.03" fill="currentColor"/><rect x="73.53" width="22.06" height="117.65" rx="11.03" fill="currentColor"/><rect x="110.29" width="22.06" height="88.24" rx="11.03" fill="currentColor"/><rect x="147.06" width="22.06" height="58.82" rx="11.03" fill="currentColor"/></svg>';
const ik = (n) => h('span', { html: IKON[n], style: 'display:inline-flex' });
const felt = (ikon, attr) => { const inp = h('input', attr); return { inp, el: h('label', { class: 'felt' }, ik(ikon), inp) }; };
function skjemaFeil(skjema, tekst) {
  skjema.querySelectorAll('.felt').forEach((f) => f.classList.toggle('feil', !!tekst));
  let l = skjema.querySelector('.feillinje');
  if (!l) { l = h('p', { class: 'feillinje', role: 'alert' }); skjema.querySelector('.knapp-hvit, .knapp-kant').before(l); }
  l.replaceChildren(ik('info'), h('span', {}, tekst));
}
const neste = (() => { const n = new URLSearchParams(location.search).get('next') || '/huske/'; return /^\/(?![/\\])/.test(n) ? n : '/huske/'; })();
const skjoldKnapp = (href, tittel = 'Logg inn med Skjold') => h('a', { class: 'skjold-knapp', href, html: SKJOLD_MERKE }, h('span', {}, tittel));

function side(tittel, undertekst, skjema, varm) {
  const main = $('main');
  main.className = 'inn-side' + (varm ? ' varm' : '');
  main.replaceChildren(h('div', { class: 'inn-glod', 'aria-hidden': 'true' }),
    h('div', { class: 'inn-merke' }, h('img', { src: '/assets/huske/icons/icon-192.png', alt: '' }), h('span', {}, h('small', {}, 'SKJOLD'), h('b', {}, 'Huske'))),
    h('div', { class: 'inn-innhold' }, h('h1', {}, tittel), h('p', {}, undertekst), skjema));
}

function visInnlogging(o) {
  const navn = felt('bruker', { autocomplete: 'username', placeholder: 'Brukernavn', required: true, autocapitalize: 'none', 'aria-label': 'Brukernavn' });
  const pw = felt('lås', { type: 'password', autocomplete: 'current-password', placeholder: 'Passord', required: true, 'aria-label': 'Passord' });
  const knapp = h('button', { class: o.skjold ? 'knapp-kant' : 'knapp-hvit', type: 'submit' }, 'Logg inn');
  const skjema = h('form', { class: 'inn-skjema', onsubmit: async (e) => {
    e.preventDefault(); knapp.disabled = true;
    try { await api('POST', '/api/logg-inn', { brukernavn: navn.inp.value, passord: pw.inp.value }); location.href = neste; }
    catch (x) { skjemaFeil(skjema, x.message); knapp.disabled = false; pw.inp.select(); }
  } },
  o.skjold ? skjoldKnapp('/api/auth/skjold/start?til=' + encodeURIComponent(neste)) : null,
  o.skjold ? h('div', { class: 'fjord-valg' },
    ...[['passkey', 'Passkey'], ['qr', 'QR-kode'], ['passord', 'Passord'], ['reset', 'Glemt Skjold-passordet?']].map(([metode, navn]) => h('a', { href: '/api/auth/skjold/start?' + new URLSearchParams({ til: neste, ...(metode === 'passkey' ? { passkey: '1' } : { metode }) }) }, navn))) : null,
  o.skjold ? h('div', { class: 'skjold-eller' }, 'eller med brukernavn og passord') : null,
  navn.el, pw.el, knapp, h('p', { class: 'liten' }, 'Glemt passordet? Spør administratoren av serveren.'));
  side('Velkommen til Skjold Huske', 'Påminnelser og huskelister for deg og familien.', skjema, true);
  if (!o.skjold) navn.inp.focus();
}

function visOppsett(o) {
  stopp();
  if (!o.skjold && !o.skjoldOppsett) return visOppsettPassord(o, false);
  const skjema = h('div', { class: 'inn-skjema' },
    o.skjold ? skjoldKnapp('/api/auth/skjold/start?til=%2Fhuske%2F', 'Sett opp med Skjold')
      : h('button', { class: 'skjold-knapp', type: 'button', html: SKJOLD_MERKE, onclick: () => visOppsettKode(o) }, h('span', {}, 'Sett opp med Skjold')),
    h('div', { class: 'skjold-eller' }, 'eller'),
    h('button', { class: 'knapp-kant', type: 'button', onclick: () => visOppsettPassord(o, true) }, 'Lag konto med passord'),
    h('p', { class: 'liten' }, 'Med Skjold blir du administrator med Skjold-kontoen din, og «Logg inn med Skjold» settes opp av seg selv. Ingen nøkkel å lime inn.'));
  side('Sett opp Skjold Huske', 'Serveren er ny. Koble den til Skjold-kontoen din.', skjema, false);
}

let sjekkTimer = null;
const stopp = () => { clearTimeout(sjekkTimer); sjekkTimer = null; };

/** «Sett opp med Skjold» uten nøkkel: serveren får en kode, eieren godkjenner den på hjem.skjold-lab.com/koble, så «Logg inn med Skjold». */
async function visOppsettKode(o) {
  stopp();
  const boks = h('div', { class: 'kode-boks', 'aria-live': 'polite' }, h('span', { class: 'spinner' }));
  const åpne = h('a', { class: 'skjold-knapp', target: '_blank', rel: 'noopener', html: SKJOLD_MERKE, hidden: true }, h('span', {}, 'Godkjenn i Skjold Cloud'));
  const hjelp = h('p', { class: 'liten' }, 'Henter en kode fra Skjold Cloud …');
  const status = h('p', { class: 'oppsett-status', role: 'status' });
  const avbryt = h('button', { class: 'knapp-kant', type: 'button', onclick: async () => { stopp(); try { await api('DELETE', '/api/oppsett/skjold'); } catch { /* serveren rydder selv */ } visOppsett(o); } }, 'Tilbake');
  side('Sett opp med Skjold', 'Godkjenn serveren med Skjold-kontoen din. Du blir administrator her.', h('div', { class: 'inn-skjema' }, boks, åpne, hjelp, status, avbryt), true);
  const feil = (tekst) => {
    stopp();
    boks.replaceChildren(h('span', { class: 'kode-av' }, '— — —'));
    åpne.hidden = true;
    status.replaceChildren(h('span', { class: 'feillinje' }, ik('info'), h('span', {}, tekst)));
    hjelp.replaceChildren(h('button', { class: 'lenkeknapp', type: 'button', onclick: () => visOppsettKode(o) }, 'Lag en ny kode'));
  };
  const vis = (k) => {
    if (k.tilstand === 'koblet') {
      boks.replaceChildren(h('span', { class: 'kode-ok' }, 'Koblet'));
      åpne.hidden = true; avbryt.hidden = true;
      if (k.klar) {
        stopp();
        hjelp.textContent = 'Serveren er koblet til Skjold Cloud.';
        status.replaceChildren(h('span', { class: 'spinner' }), h('span', {}, 'Sender deg videre til «Logg inn med Skjold» …'));
        setTimeout(() => { location.href = '/api/auth/skjold/start?til=%2Fhuske%2F'; }, 700);
        return true;
      }
      status.replaceChildren(h('span', { class: 'spinner' }), h('span', {}, 'Koblet. Venter på at innloggingen blir klar …'));
      return false;
    }
    if (k.tilstand === 'pending') {
      boks.replaceChildren(h('span', { class: 'kode' }, k.kode));
      åpne.href = k.lenkeMedKode || k.lenke; åpne.hidden = !åpne.href;
      const vert = (() => { try { const u = new URL(k.lenke); return u.host + u.pathname; } catch { return 'hjem.skjold-lab.com/koble'; } })();
      hjelp.replaceChildren('Åpne ', h('b', {}, vert), ' og skriv inn koden, eller trykk på knappen. Koden er fylt ut der.');
      status.replaceChildren(h('span', { class: 'spinner' }), h('span', {}, 'Venter på godkjenning …'));
      return false;
    }
    if (k.tilstand === 'expired') return feil('Koden gikk ut før den ble godkjent.'), true;
    if (k.tilstand === 'denied') return feil('Koblingen ble avvist i Skjold Cloud.'), true;
    if (k.tilstand === 'error') return feil(k.feil || 'Skjold Cloud avviste koden.'), true;
    return feil('Koden er borte.'), true;
  };
  const sjekk = async () => {
    try { if (vis(await api('GET', '/api/oppsett/skjold'))) return; } catch (e) { if (e.status === 409) { stopp(); return start(); } }
    sjekkTimer = setTimeout(sjekk, 2500);
  };
  try { if (!vis(await api('POST', '/api/oppsett/skjold'))) sjekkTimer = setTimeout(sjekk, 2500); }
  catch (e) { if (e.status === 409) return start(); feil(e.message); }
}

function visOppsettPassord(o, tilbake) {
  stopp();
  const navn = felt('bruker', { placeholder: 'Ditt navn', autocomplete: 'name', 'aria-label': 'Ditt navn' });
  const bn = felt('bruker', { placeholder: 'Brukernavn', autocomplete: 'username', autocapitalize: 'none', required: true, 'aria-label': 'Brukernavn' });
  const pw = felt('lås', { type: 'password', placeholder: 'Passord (minst 8 tegn)', autocomplete: 'new-password', required: true, minlength: 8, 'aria-label': 'Passord' });
  const knapp = h('button', { class: 'knapp-hvit', type: 'submit' }, 'Lag kontoen');
  const skjema = h('form', { class: 'inn-skjema', onsubmit: async (e) => {
    e.preventDefault(); knapp.disabled = true;
    try { await api('POST', '/api/oppsett', { navn: navn.inp.value, brukernavn: bn.inp.value, passord: pw.inp.value }); location.href = '/huske/'; }
    catch (x) { skjemaFeil(skjema, x.message); knapp.disabled = false; }
  } }, navn.el, bn.el, pw.el, h('p', { class: 'liten' }, 'Du blir administrator. Andre brukere legger du til etterpå.'), knapp,
  tilbake ? h('button', { class: 'lenkeknapp', type: 'button', onclick: () => visOppsett(o) }, 'Sett opp med Skjold i stedet') : null);
  side('Lag administratoren', 'Med brukernavn og passord. Du kan koble til Skjold Cloud senere under Innstillinger.', skjema, false);
  bn.inp.focus();
}

async function start() {
  let o;
  try { o = await api('GET', '/api/oppstart'); } catch (e) { side('Ingen kontakt', e.message, h('div'), false); return; }
  if (o.bruker) { location.href = neste; return; }
  if (o.oppsett) visOppsett(o); else visInnlogging(o);
}
start();
