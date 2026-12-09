// Konto og deling i toppfeltet: <skjold-konto> viser «Logg inn» eller navnet ditt, og en meny for å dele fanen du står på
// eller lage en ny delt side. Snakker med /api/stack/… (brukere.js på serveren). Rammeverket tegner toppfeltet på nytt,
// så knappen settes inn igjen når elementet tømmes (samme måte som appvelgeren).
(function () {
  'use strict';
  const css = `
.sk-knapp{height:24px;min-width:28px;border:1px solid var(--line2);border-radius:3px;background:none;color:var(--text2);cursor:pointer;font:inherit;font-size:10px;padding:0 8px;display:flex;align-items:center;gap:6px;white-space:nowrap}
.sk-knapp:hover{background:var(--card)}
.sk-prikk{width:16px;height:16px;border-radius:50%;background:var(--accent);color:var(--bg);display:grid;place-items:center;font-size:9px;font-weight:700;overflow:hidden;flex:none}
.sk-prikk img{width:100%;height:100%;object-fit:cover;display:block}
.sk-meny{position:absolute;right:0;top:calc(100% + 6px);z-index:30;min-width:230px;background:var(--bg2);border:1px solid var(--line2);border-radius:4px;padding:4px;display:flex;flex-direction:column;box-shadow:0 8px 24px rgba(0,0,0,.4)}
.sk-meny button{background:none;border:0;color:var(--text2);text-align:left;padding:8px 10px;border-radius:3px;cursor:pointer;font:inherit;font-size:11px}
.sk-meny button:hover{background:var(--card)}
.sk-meny .sk-hode{padding:10px;border-bottom:1px solid var(--line);margin-bottom:2px;font-size:11px;color:var(--text);display:flex;align-items:center;gap:10px}
.sk-meny .sk-hode .sk-prikk{width:32px;height:32px;font-size:14px}
.sk-meny .sk-hode div{min-width:0}
.sk-meny .sk-hode b{display:block;font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sk-meny .sk-hode small{display:block;color:var(--muted);font-size:10px;margin-top:2px}
.sk-meny label{display:flex;gap:8px;align-items:center;padding:8px 10px;font-size:11px;color:var(--text2);border-top:1px solid var(--line);margin-top:2px;cursor:pointer}
.sk-bak{position:fixed;inset:0;z-index:100;background:rgba(0,0,0,.55);display:grid;place-items:center;padding:16px}
.sk-dlg{width:min(440px,100%);max-height:calc(100vh - 32px);overflow:auto;background:var(--bg2);border:1px solid var(--line2);border-radius:6px;padding:18px;color:var(--text2);font-size:12px;box-shadow:0 16px 48px rgba(0,0,0,.5)}
.sk-dlg h2{margin:0 0 4px;font-size:14px;color:var(--text)}
.sk-dlg p{margin:0 0 12px;color:var(--muted);line-height:1.5;font-size:11px}
.sk-rad{display:flex;align-items:center;gap:10px;padding:8px 0;border-top:1px solid var(--line)}
.sk-rad .sk-navn{flex:1;min-width:0}
.sk-rad .sk-navn b{display:block;color:var(--text);font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sk-rad .sk-navn small{color:var(--muted);font-size:10px}
.sk-dlg select,.sk-dlg input{background:var(--bg);border:1px solid var(--line2);border-radius:3px;color:var(--text2);font:inherit;font-size:11px;padding:5px 6px;outline:none}
.sk-dlg input{flex:1;min-width:0}
.sk-dlg .sk-knapper{display:flex;justify-content:flex-end;gap:8px;margin-top:14px}
.sk-dlg .sk-ok{background:var(--accent);color:var(--bg);border:0;font-weight:700}
.sk-feil{color:var(--neg);font-size:11px;margin-top:8px;min-height:1em}
.sk-melding{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:120;background:var(--bg2);border:1px solid var(--line2);border-radius:4px;padding:10px 14px;font-size:11px;color:var(--text2);box-shadow:0 8px 24px rgba(0,0,0,.4);max-width:calc(100vw - 32px)}
`;
  const st = document.createElement('style'); st.textContent = css; document.head.append(st);

  const RETTER = [['', 'Ingen tilgang'], ['se', 'Kan se'], ['endre', 'Kan endre']];
  const h = (tag, attrs = {}, ...barn) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) { if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (v != null) e.setAttribute(k, v) }
    for (const b of barn.flat()) if (b != null) e.append(b);
    return e;
  };
  const api = async (sti, metode = 'GET', data) => {
    const r = await fetch('/api/stack/' + sti, { method: metode, headers: data ? { 'Content-Type': 'application/json' } : {}, body: data ? JSON.stringify(data) : undefined, cache: 'no-store' });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.feil || j.error || 'Noe gikk galt');
    return j;
  };
  const melding = (tekst) => {
    const m = h('div', { class: 'sk-melding', role: 'status' }, tekst);
    document.body.append(m); setTimeout(() => m.remove(), 4500);
  };
  window.__stackMelding = melding;
  const innLenke = () => '/api/auth/skjold/start?passkey=1&til=' + encodeURIComponent(location.pathname + location.search);
  const fane = () => window.__stackFane || '';

  let meg = null;
  const hentMeg = () => api('meg').then(m => (meg = m)).catch(() => (meg = null));

  function dialog(tittel, tekst, innhold, ok) {
    const feil = h('div', { class: 'sk-feil' });
    const lukk = () => { bak.remove(); document.removeEventListener('keydown', esc) };
    const esc = e => { if (e.key === 'Escape') lukk() };
    const okKnapp = h('button', { class: 'sk-knapp sk-ok', type: 'submit' }, ok.tekst);
    const skjema = h('form', { class: 'sk-dlg', role: 'dialog', 'aria-modal': 'true', 'aria-label': tittel,
      onsubmit: async e => {
        e.preventDefault(); feil.textContent = ''; okKnapp.disabled = true;
        try { await ok.gjør(); lukk() } catch (x) { feil.textContent = x.message } finally { okKnapp.disabled = false }
      } },
    h('h2', {}, tittel), tekst ? h('p', {}, tekst) : null, innhold, feil,
    h('div', { class: 'sk-knapper' }, h('button', { class: 'sk-knapp', type: 'button', onclick: () => lukk() }, 'Avbryt'), okKnapp));
    const bak = h('div', { class: 'sk-bak', onclick: e => { if (e.target === bak) lukk() } }, skjema);
    document.body.append(bak); document.addEventListener('keydown', esc);
    const f = skjema.querySelector('input,select'); if (f) f.focus();
  }

  // Personvelger: alle kjente personer med en nedtrekksliste, pluss et felt for en ny e-post.
  async function personvelger(gjeldende) {
    const folk = await api('personer').catch(() => []);
    const valgt = { ...gjeldende };
    for (const e of Object.keys(gjeldende)) if (!folk.some(p => p.epost === e)) folk.push({ epost: e, navn: '' });
    const liste = h('div');
    const rad = p => {
      const s = h('select', { 'aria-label': 'Tilgang for ' + (p.navn || p.epost), onchange: () => { valgt[p.epost] = s.value } },
        RETTER.map(([v, t]) => h('option', { value: v }, t)));
      s.value = valgt[p.epost] || '';
      return h('div', { class: 'sk-rad' }, h('div', { class: 'sk-navn' }, h('b', {}, p.navn || p.epost), p.navn ? h('small', {}, p.epost) : null), s);
    };
    folk.forEach(p => liste.append(rad(p)));
    if (!folk.length) liste.append(h('p', {}, 'Ingen andre har logget inn her ennå. Skriv inn e-posten til Skjold-kontoen deres under.'));
    const ny = h('input', { type: 'email', placeholder: 'E-post til en Skjold-konto', autocomplete: 'off' });
    const nyRett = h('select', { 'aria-label': 'Tilgang' }, RETTER.slice(1).map(([v, t]) => h('option', { value: v }, t)));
    const leggTil = h('div', { class: 'sk-rad' }, ny, nyRett);
    return {
      el: h('div', {}, liste, leggTil),
      verdi: () => {
        const e = ny.value.trim().toLowerCase();
        if (e) { if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw new Error('Skriv en gyldig e-post.'); valgt[e] = nyRett.value }
        const ut = {};
        for (const [k, v] of Object.entries(valgt)) ut[k] = v;
        for (const k of Object.keys(gjeldende)) if (!(k in ut)) ut[k] = '';
        return ut;
      }
    };
  }

  async function delFane() {
    await hentMeg();
    const f = fane();
    if (!meg || !f) return;
    const inn = (meg.innkommende || []).find(x => x.etikett === f);
    if (inn) return melding('«' + inn.fane + '» er delt med deg av ' + inn.fra + (inn.rett === 'endre' ? '. Du kan endre den.' : '. Du kan se den, men ikke endre den.'));
    const v = await personvelger((meg.delt || {})[f] || {});
    dialog('Del «' + f + '»', 'De du deler med, ser fanen blant sine egne sider når de logger inn med Skjold her. Widgeter som bruker innstillingene dine (nøkler og adresser), virker for dem bare i fanene du deler.', v.el,
      { tekst: 'Lagre', gjør: async () => { await api('deling', 'PUT', { fane: f, til: v.verdi() }); await hentMeg(); melding('Delingen er lagret.') } });
  }

  async function nyDelt() {
    const v = await personvelger({});
    const navn = h('input', { type: 'text', placeholder: 'Navn på siden, for eksempel Familie', maxlength: '60', style: 'width:100%;box-sizing:border-box;margin-bottom:10px' });
    dialog('Ny delt side', 'Siden blir din, og de du velger får den blant sine sider.', h('div', {}, navn, v.el),
      { tekst: 'Lag siden', gjør: async () => { await api('ny-delt', 'POST', { navn: navn.value, til: v.verdi() }); location.reload() } });
  }

  async function settKrevLan(på) {
    try { await api('valg', 'PUT', { krevLan: på }); await hentMeg(); melding(på ? 'Innlogging kreves nå også på hjemmenettet.' : 'Hjemmenettet er åpent igjen uten innlogging.') }
    catch (e) { melding(e.message) }
  }

  function lagKnapp() {
    const boks = h('div', { style: 'position:relative' });
    const knapp = h('button', { class: 'sk-knapp', type: 'button', title: 'Konto og deling', 'aria-haspopup': 'menu' });
    let meny = null;
    const lukk = () => { if (meny) { meny.remove(); meny = null; document.removeEventListener('click', ute, true) } };
    const ute = e => { if (!boks.contains(e.target)) lukk() };
    // Rund sirkel med profilbildet fra Skjold-kontoen; forbokstaven står igjen hvis bildet ikke lastes.
    const avatar = () => {
      const n = meg.navn || meg.epost || '?';
      const prikk = h('span', { class: 'sk-prikk', 'aria-hidden': 'true' }, n.trim()[0].toUpperCase());
      if (meg.bilde) { const b = h('img', { alt: '', referrerpolicy: 'no-referrer' }); b.onload = () => { prikk.textContent = ''; prikk.append(b) }; b.src = meg.bilde }
      return prikk;
    };
    const tegn = () => {
      knapp.textContent = '';
      if (meg && meg.innlogget) {
        const n = meg.navn || meg.epost || '?';
        knapp.append(avatar(), n.split(/[\s@]/)[0]);
      } else knapp.append(meg && meg.kanLoggeInn ? 'Logg inn' : 'Deling');
    };
    knapp.addEventListener('click', async () => {
      if (meny) return lukk();
      if (!meg) await hentMeg();
      if (!meg) return;
      if (!meg.innlogget && !meg.eier) { location.href = innLenke(); return }
      const f = fane(), inn = (meg.innkommende || []).find(x => x.etikett === f);
      const valg = [];
      valg.push(h('div', { class: 'sk-hode' }, meg.innlogget ? avatar() : null,
        h('div', {}, h('b', {}, meg.innlogget ? (meg.navn || meg.epost) : 'Ikke innlogget'),
          h('small', {}, meg.innlogget ? (meg.eier ? (meg.epost || 'Eier av denne Stack') : 'Dine egne sider') : 'På hjemmenettet er du eieren'))));
      if (f && !inn) valg.push(h('button', { type: 'button', onclick: () => { lukk(); delFane() } }, 'Del «' + f + '»…'));
      if (inn) valg.push(h('button', { type: 'button', onclick: () => { lukk(); delFane() } }, 'Delt med deg av ' + inn.fra));
      valg.push(h('button', { type: 'button', onclick: () => { lukk(); nyDelt() } }, 'Ny delt side…'));
      if (meg.eier && meg.innlogget) {
        const boks2 = h('input', { type: 'checkbox' }); boks2.checked = !!meg.krevLan;
        boks2.addEventListener('change', () => settKrevLan(boks2.checked));
        valg.push(h('label', {}, boks2, 'Krev innlogging på hjemmenettet'));
      }
      if (meg.innlogget) valg.push(h('button', { type: 'button', onclick: () => { location.href = '/api/auth/skjold/logout' } }, 'Logg ut'));
      else if (meg.kanLoggeInn) valg.push(h('button', { type: 'button', onclick: () => { location.href = innLenke() } }, 'Logg inn med Skjold'));
      meny = h('div', { class: 'sk-meny', role: 'menu' }, valg);
      boks.append(meny);
      setTimeout(() => document.addEventListener('click', ute, true), 0);
    });
    boks.append(knapp);
    hentMeg().then(tegn);
    tegn();
    return boks;
  }

  customElements.define('skjold-konto', class extends HTMLElement {
    connectedCallback() {
      this.style.display = 'contents';
      this.k = this.k || lagKnapp();
      const inn = () => { if (this.isConnected && !this.contains(this.k)) this.append(this.k) };
      inn(); setTimeout(inn, 0);
      this.o = this.o || new MutationObserver(inn); this.o.observe(this, { childList: true });
    }
    disconnectedCallback() { this.o && this.o.disconnect() }
  });
})();
