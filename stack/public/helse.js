// Helsesjekk i toppfeltet: <skjold-helse> viser et merke når serveren har advarsler, og åpner Helse-siden med funnene,
// forslagene og knappene («Start på nytt», «Åpne tjenesten», «Kopier stien»), «Utsett 1 dag» og «Ignorer».
// Snakker med /api/helse (helse.js på serveren). Bare eieren ser den. Helse-siden kan også åpnes med #helse.
(function () {
  'use strict';
  /** Teksten og fargen på merket: {tekst, nivå} eller null når alt er i orden. */
  function merke(s) {
    if (!s || !s.antall) return null;
    return { tekst: String(s.antall > 99 ? '99+' : s.antall), nivå: s.nivå === 'kritisk' ? 'kritisk' : 'advarsel' };
  }
  /** «nå», «for 5 min siden», «for 3 t siden», «for 2 d siden». */
  function siden(t, nå = Date.now()) {
    if (!t) return 'aldri';
    const s = Math.max(0, (nå - t) / 1000);
    return s < 90 ? 'nå' : s < 3600 ? 'for ' + Math.round(s / 60) + ' min siden' : s < 86400 ? 'for ' + Math.round(s / 3600) + ' t siden' : 'for ' + Math.round(s / 86400) + ' d siden';
  }
  if (typeof module !== 'undefined' && module.exports) { module.exports = { merke, siden }; return }

  const css = `
skjold-helse{display:contents}
.skh-knapp{position:relative;height:24px;min-width:28px;border:1px solid var(--line2);border-radius:3px;background:none;color:var(--text2);cursor:pointer;font:inherit;font-size:10px;padding:0 7px;display:flex;align-items:center;gap:5px}
.skh-knapp:hover{background:var(--card)}
.skh-knapp svg{width:14px;height:14px;flex:none}
.skh-tall{min-width:14px;height:14px;border-radius:7px;padding:0 4px;box-sizing:border-box;display:grid;place-items:center;font-size:9px;font-weight:700;color:var(--bg)}
.skh-advarsel{background:var(--accent)}
.skh-kritisk{background:var(--neg)}
.skh-bak{position:fixed;inset:0;z-index:100;background:rgba(0,0,0,.55);display:flex;justify-content:center;align-items:flex-start;padding:48px 16px 16px;overflow:auto}
.skh-side{width:min(720px,100%);background:var(--bg2);border:1px solid var(--line2);border-radius:6px;padding:18px;color:var(--text2);font-size:12px;box-shadow:0 16px 48px rgba(0,0,0,.5);box-sizing:border-box}
.skh-topp{display:flex;align-items:center;gap:10px;margin-bottom:4px}
.skh-topp h2{margin:0;font-size:15px;color:var(--text);flex:1}
.skh-topp button,.skh-funn button,.skh-varsel button{background:none;border:1px solid var(--line2);border-radius:3px;color:var(--text2);cursor:pointer;font:inherit;font-size:10.5px;padding:5px 9px}
.skh-topp button:hover,.skh-funn button:hover,.skh-varsel button:hover{background:var(--card)}
.skh-under{color:var(--muted);font-size:10.5px;margin:0 0 14px}
.skh-ok{padding:22px 12px;text-align:center;color:var(--soft);border:1px dashed var(--line2);border-radius:4px;line-height:1.6}
.skh-funn{border:1px solid var(--line2);border-left:3px solid var(--line3);border-radius:4px;padding:12px 12px 10px;margin-bottom:8px;background:var(--card)}
.skh-funn.kritisk{border-left-color:var(--neg)}
.skh-funn.advarsel{border-left-color:var(--accent)}
.skh-funn h3{margin:0 0 4px;font-size:12.5px;color:var(--text);font-weight:500;display:flex;gap:8px;align-items:baseline}
.skh-funn h3 small{font-size:9px;letter-spacing:.06em;text-transform:uppercase;color:var(--muted);font-weight:400}
.skh-funn.kritisk h3 small{color:var(--neg)}
.skh-funn.advarsel h3 small{color:var(--accent)}
.skh-funn p{margin:0 0 6px;line-height:1.5;font-size:11px}
.skh-funn .skh-forslag{color:var(--soft)}
.skh-funn .skh-forslag b{color:var(--text2);font-weight:500}
.skh-rad{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px;align-items:center}
.skh-rad .skh-hoved{background:var(--accent);color:var(--bg);border-color:var(--accent);font-weight:700}
.skh-rad .skh-tid{margin-left:auto;color:var(--dim);font-size:10px}
.skh-del{margin:18px 0 8px;font-size:9.5px;letter-spacing:.06em;color:var(--muted);text-transform:uppercase}
.skh-skjult{display:flex;gap:10px;align-items:center;padding:7px 0;border-top:1px solid var(--line);font-size:11px}
.skh-skjult span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.skh-skjult small{color:var(--dim);font-size:10px}
.skh-skjult button{background:none;border:0;color:var(--accent);cursor:pointer;font:inherit;font-size:10.5px}
.skh-varsel{display:flex;gap:6px;flex-wrap:wrap}
.skh-varsel input{flex:1;min-width:200px;background:var(--bg);border:1px solid var(--line2);border-radius:3px;color:var(--text2);font:inherit;font-size:11px;padding:6px 7px;outline:none}
.skh-hjelp{color:var(--dim);font-size:10px;line-height:1.5;margin:6px 0 0}
.skh-feil{color:var(--neg);font-size:11px;min-height:1em;margin-top:6px}
`;
  const st = document.createElement('style'); st.textContent = css; document.head.append(st);
  const h = (tag, attrs = {}, ...barn) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) { if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (v != null) e.setAttribute(k, v) }
    for (const b of barn.flat()) if (b != null) e.append(b);
    return e;
  };
  const melding = t => (window.__stackMelding ? window.__stackMelding(t) : alert(t));
  const ikon = () => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 16 16'); s.setAttribute('aria-hidden', 'true');
    s.innerHTML = '<path d="M1.5 8.5h3l1.6-3.5 2.6 7 1.8-4.5h4" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>'; return s };
  const api = async (sti, data) => {
    const r = await fetch('/api/helse' + sti, data === undefined ? { cache: 'no-store' }
      : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data), cache: 'no-store' });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(j.feil || j.error || 'Noe gikk galt'); e.status = r.status; e.data = j; throw e }
    return j;
  };

  let status = null, eier = null;   // null til første svar; false når du ikke er eieren
  const lyttere = new Set();
  const sett = s => { status = s; lyttere.forEach(f => f()) };
  const hent = () => api('').then(s => { eier = true; sett(s) }).catch(e => { if (e.status === 403) eier = false; sett(null) });
  setInterval(() => { if (eier && !document.hidden) hent() }, 60000);

  // ── Helse-siden ─────────────────────────────────────────────────────────────
  let side = null;
  function lukk() {
    if (!side) return;
    side.remove(); side = null;
    document.removeEventListener('keydown', esc);
    if (location.hash === '#helse') history.replaceState(null, '', location.pathname + location.search);
  }
  const esc = e => { if (e.key === 'Escape') lukk() };
  function åpne() {
    if (side) return;
    side = h('div', { class: 'skh-bak', onclick: e => { if (e.target === side) lukk() } });
    document.body.append(side);
    document.addEventListener('keydown', esc);
    tegn();
  }
  async function gjør(sti, data, ok) {
    try { const r = await api(sti, data); sett(r.aktive ? r : r.status || status); if (ok) melding(ok) }
    catch (e) { melding(e.message); if (e.data && e.data.status) sett(e.data.status) }
  }
  function knappFor(f) {
    const k = f.knapp;
    if (!k) return null;
    if (k.handling === 'lenke') return h('a', { href: k.verdi, target: '_blank', rel: 'noopener' }, h('button', { class: 'skh-hoved', type: 'button' }, k.tekst));
    if (k.handling === 'kopier') return h('button', { class: 'skh-hoved', type: 'button', onclick: async () => {
      try { await navigator.clipboard.writeText(k.verdi); melding('Kopierte ' + k.verdi) } catch (e) { prompt('Stien:', k.verdi) } } }, k.tekst);
    if (k.handling === 'restart' && status && status.handlinger === false) return null;
    if (k.handling === 'restart') return h('button', { class: 'skh-hoved', type: 'button', onclick: ev => {
      if (!confirm(k.tekst + ': ' + f.tittel.split(' ')[0] + '?')) return;
      ev.target.disabled = true; ev.target.textContent = 'Starter …';
      gjør('/handling', { id: f.id }, 'Containeren startes på nytt. Helsesjekken ser på den igjen om litt.') } }, k.tekst);
    return null;
  }
  function kort(f) {
    const nivåTekst = { kritisk: 'Kritisk', advarsel: 'Advarsel', info: 'Info' }[f.nivå] || '';
    return h('div', { class: 'skh-funn ' + f.nivå },
      h('h3', {}, f.tittel, h('small', {}, nivåTekst)),
      h('p', {}, f.tekst),
      h('p', { class: 'skh-forslag' }, h('b', {}, 'Forslag: '), f.forslag),
      h('div', { class: 'skh-rad' }, knappFor(f),
        h('button', { type: 'button', onclick: () => gjør('/utsett', { id: f.id, dager: 1 }, 'Utsatt til i morgen.') }, 'Utsett 1 dag'),
        h('button', { type: 'button', onclick: () => gjør('/ignorer', { id: f.id }, 'Ignoreres til det blir verre.') }, 'Ignorer'),
        h('span', { class: 'skh-tid' }, 'Sett ' + siden(f.sett))));
  }
  function tegn() {
    if (!side) return;
    const s = status || { aktive: [], skjulte: [] };
    const sjekk = h('button', { type: 'button', onclick: async e => {
      e.target.disabled = true; e.target.textContent = 'Sjekker …';
      await gjør('/sjekk', {}); } }, s.kjører ? 'Sjekker …' : 'Sjekk nå');
    const innhold = [
      h('div', { class: 'skh-topp' }, h('h2', {}, 'Helse'), sjekk, h('button', { type: 'button', onclick: lukk, 'aria-label': 'Lukk' }, 'Lukk')),
      h('p', { class: 'skh-under' }, 'Disk, sertifikater, tjenestene på flisene' + (s.docker ? ', Docker' : '') + ', minne, last' + (s.backup ? ' og Skjold Backup' : '')
        + '. Sist sjekket ' + siden(s.sist) + '. Sjekkes hvert 15. minutt, sertifikater og nye image hvert døgn.')];
    if (!status) innhold.push(h('div', { class: 'skh-ok' }, 'Fikk ikke hentet helsesjekken.'));
    else if (!s.sist) innhold.push(h('div', { class: 'skh-ok' }, 'Første sjekk kjører snart. Trykk «Sjekk nå» for å kjøre den med en gang.'));
    else if (!s.aktive.length) innhold.push(h('div', { class: 'skh-ok' }, 'Alt ser bra ut.', h('br'), h('small', {}, 'Ingen advarsler akkurat nå.')));
    else innhold.push(...s.aktive.map(kort));
    if (s.skjulte && s.skjulte.length) {
      innhold.push(h('div', { class: 'skh-del' }, 'Utsatt og ignorert'));
      for (const f of s.skjulte) innhold.push(h('div', { class: 'skh-skjult' }, h('span', {}, f.tittel),
        h('small', {}, f.skjult === 'utsatt' ? 'utsatt til ' + new Date(f.til).toLocaleString('nb-NO', { weekday: 'short', hour: '2-digit', minute: '2-digit' }) : 'ignorert'),
        h('button', { type: 'button', onclick: () => gjør('/vis', { id: f.id }) }, 'Vis igjen')));
    }
    // Varsler
    const felt = h('input', { type: 'url', placeholder: 'https://ntfy.eksempel.no/skjold-stack', value: s.varselUrl || '', 'aria-label': 'Varsel-adresse' });
    const feil = h('div', { class: 'skh-feil' });
    innhold.push(h('div', { class: 'skh-del' }, 'Varsel ved kritiske funn'),
      h('div', { class: 'skh-varsel' }, felt,
        h('button', { type: 'button', onclick: async () => { feil.textContent = ''; try { const r = await api('/varsel', { url: felt.value }); sett(r.status); melding(felt.value ? 'Varsel-adressen er lagret.' : 'Varslene er slått av.') } catch (e) { feil.textContent = e.message } } }, 'Lagre'),
        h('button', { type: 'button', onclick: async () => { feil.textContent = ''; try { await api('/test-varsel', {}); melding('Testvarselet er sendt.') } catch (e) { feil.textContent = e.message } } }, 'Send test')),
      feil,
      h('p', { class: 'skh-hjelp' }, s.varselFraMiljø ? 'Varslene går nå til adressen i HELSE_VARSEL_URL. En adresse her går foran.'
        : 'ntfy eller en webhook. Samme funn varsles høyst én gang per døgn. Utsatte og ignorerte funn varsles ikke.'));
    side.replaceChildren(h('div', { class: 'skh-side', role: 'dialog', 'aria-label': 'Helse' }, innhold));
  }
  lyttere.add(tegn);
  const fraHash = () => { if (location.hash === '#helse' && eier) åpne() };
  window.addEventListener('hashchange', fraHash);
  hent().then(fraHash);
  window.__stackHelse = åpne;

  // ── Knappen i toppfeltet ───────────────────────────────────────────────────
  function lagKnapp() {
    const tall = h('span', { class: 'skh-tall' });
    const knapp = h('button', { class: 'skh-knapp', type: 'button', title: 'Helse', 'aria-label': 'Helse', style: 'display:none', onclick: åpne }, ikon());
    const oppdater = () => {
      if (!eier) { knapp.style.display = 'none'; return }   // ikke eieren, eller ikke svar ennå
      knapp.style.display = '';
      const m = merke(status);
      if (m) { tall.textContent = m.tekst; tall.className = 'skh-tall skh-' + m.nivå; knapp.title = 'Helse: ' + m.tekst + ' funn'; if (!knapp.contains(tall)) knapp.append(tall) }
      else { tall.remove(); knapp.title = 'Helse: alt ser bra ut' }
    };
    lyttere.add(oppdater); oppdater();
    return knapp;
  }
  customElements.define('skjold-helse', class extends HTMLElement {
    connectedCallback() {
      this.k = this.k || lagKnapp();
      const inn = () => { if (this.isConnected && !this.contains(this.k)) this.append(this.k) };
      inn(); setTimeout(inn, 0);
      this.o = this.o || new MutationObserver(inn); this.o.observe(this, { childList: true });
    }
    disconnectedCallback() { this.o && this.o.disconnect() }
  });
})();
