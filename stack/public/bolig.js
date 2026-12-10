// Stack per bolig i toppfeltet: <skjold-bolig> viser boligens navn og «Bytt bolig» (de andre Stack-ene på kontoen).
// Åpnes Stack via Skjold-adressen (tunnelen) mens du er hjemme i en annen bolig, sendes du videre til den boligens Stack
// gjennom mellomsiden i Skjold Cloud (/stack?bolig=<id>). Aldri på hjemmenettet, og bare én gang (cookien skjold_stack_videre).
// Snakker med /api/stack/boliger her og /api/stack/her i Skjold Cloud. Samme mønster som deling.js.
(function () {
  'use strict';
  const VIDERE = 'skjold_stack_videre';

  /**
   * Skal Stack sende deg videre? Gir id-en til boligen du er i, eller ''.
   * her: svaret fra Skjold Cloud (/api/stack/her). Bare når Cloud kjente deg igjen på IP-en (grunn «ip»), boligen er en
   * annen enn denne, og du ikke selv har valgt denne boligen («valgt»). Aldri lokalt, og ikke hvis du nettopp ble sendt.
   */
  function skalVidere(her, denneId, { viaTunnel = false, sendt = false, bli = false } = {}) {
    if (!viaTunnel || sendt || bli || !denneId || !her || typeof her !== 'object') return '';
    const b = her.bolig;
    if (her.grunn !== 'ip' || !b || !b.id) return '';
    if (b.id === denneId || her.valgt === denneId) return '';
    return String(b.id);
  }
  /** «Her nå», «sett for 5 min siden» … (sett er sekunder siden 1970, som i Skjold Cloud). */
  function siden(sett, naa = Date.now()) {
    if (!sett) return 'aldri sett';
    const s = Math.max(0, naa / 1000 - sett);
    return s < 120 ? 'sett nå' : s < 3600 ? 'sett for ' + Math.floor(s / 60) + ' min siden'
      : s < 86400 ? 'sett for ' + Math.floor(s / 3600) + ' t siden' : 'sett for ' + Math.floor(s / 86400) + ' d siden';
  }
  if (typeof module !== 'undefined' && module.exports) { module.exports = { skalVidere, siden, VIDERE }; return }

  const css = `
skjold-bolig{display:contents}
.skb-knapp{height:24px;border:1px solid var(--line2);border-radius:3px;background:none;color:var(--text2);cursor:pointer;font:inherit;font-size:10px;padding:0 8px;display:flex;align-items:center;gap:6px;white-space:nowrap;max-width:160px}
.skb-knapp:hover{background:var(--card)}
.skb-knapp span{overflow:hidden;text-overflow:ellipsis}
.skb-knapp svg{width:12px;height:12px;flex:none}
.skb-meny{position:absolute;right:0;top:calc(100% + 6px);z-index:30;min-width:240px;max-width:calc(100vw - 32px);background:var(--bg2);border:1px solid var(--line2);border-radius:4px;padding:4px;display:flex;flex-direction:column;box-shadow:0 8px 24px rgba(0,0,0,.4)}
.skb-hode{padding:8px 10px 6px;font-size:9.5px;letter-spacing:.06em;color:var(--muted)}
.skb-meny a{display:flex;flex-direction:column;gap:2px;padding:8px 10px;border-radius:3px;color:var(--text2);text-decoration:none;font-size:11px}
.skb-meny a:hover{background:var(--card)}
.skb-meny a b{font-weight:500;color:var(--text);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.skb-meny a small{font-size:10px;color:var(--muted)}
.skb-meny a small.skb-her{color:var(--accent)}
.skb-meny .skb-alle{border-top:1px solid var(--line);margin-top:2px;flex-direction:row}
.skb-meny p{margin:0;padding:8px 10px;font-size:11px;color:var(--muted);line-height:1.5}
`;
  const st = document.createElement('style'); st.textContent = css; document.head.append(st);
  const h = (tag, attrs = {}, ...barn) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) { if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (v != null) e.setAttribute(k, v) }
    for (const b of barn.flat()) if (b != null) e.append(b);
    return e;
  };
  const cookie = n => document.cookie.split(';').some(x => x.trim().startsWith(n + '='));
  const ikon = () => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 16 16'); s.setAttribute('aria-hidden', 'true');
    s.innerHTML = '<path d="M2.5 7.5 8 3l5.5 4.5V13a.5.5 0 0 1-.5.5H9.5v-3h-3v3H3a.5.5 0 0 1-.5-.5z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/>'; return s };

  // Data: boligene fra Stack (servernøkkelen), og via tunnelen svaret fra Skjold Cloud med din innlogging der.
  let data = null, her = null;
  const hent = fetch('/api/stack/boliger', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).catch(() => null).then(async d => {
    data = d;
    if (!d || !d.koblet || !d.viaTunnel || !/^https:\/\//.test(d.cloud || '')) return;
    try {
      const r = await fetch(d.cloud.replace(/\/+$/, '') + '/api/stack/her', { credentials: 'include', cache: 'no-store', signal: AbortSignal.timeout(4000) });
      if (r.ok) her = await r.json();
    } catch (e) { /* ikke innlogget i Skjold Cloud, eller uten nett: bli her */ }
    const bli = new URLSearchParams(location.search).has('bli');
    const id = skalVidere(her, d.denne && d.denne.id, { viaTunnel: true, sendt: cookie(VIDERE), bli });
    if (id) {
      document.cookie = VIDERE + '=1; Path=/; Max-Age=900; SameSite=Lax; Secure';
      location.replace(d.cloud.replace(/\/+$/, '') + '/stack?bolig=' + encodeURIComponent(id));
    }
  });

  function lagKnapp() {
    const boks = h('div', { style: 'position:relative;display:none' });
    const navn = h('span');
    const knapp = h('button', { class: 'skb-knapp', type: 'button', title: 'Bytt bolig', 'aria-haspopup': 'menu' }, ikon(), navn);
    let meny = null;
    const lukk = () => { if (meny) { meny.remove(); meny = null; document.removeEventListener('click', ute, true) } };
    const ute = e => { if (!boks.contains(e.target)) lukk() };
    knapp.addEventListener('click', () => {
      if (meny) return lukk();
      const d = data || {}, denne = (d.denne && d.denne.id) || '', cloud = String(d.cloud || '').replace(/\/+$/, '');
      // Via tunnelen vet Skjold Cloud hvor du er; på hjemmenettet er du her.
      const herNa = b => (her && Array.isArray(her.boliger) ? her.boliger.some(x => x.id === b.id && x.her) : !d.viaTunnel && b.id === denne);
      const liste = (d.boliger || []).map(b => h('a', { href: cloud + '/stack?bolig=' + encodeURIComponent(b.id), role: 'menuitem' },
        h('b', {}, b.navn + (b.id === denne ? ' · denne' : '')),
        herNa(b) ? h('small', { class: 'skb-her' }, 'Her nå') : h('small', {}, siden(b.sett) + (b.url ? '' : ' · bare hjemmenettet'))));
      const innhold = [h('div', { class: 'skb-hode' }, 'BYTT BOLIG')];
      if (liste.length) innhold.push(...liste);
      else innhold.push(h('p', {}, d.feil || 'Ingen andre Skjold Stack er koblet til kontoen ennå.'));
      if (d.velger) innhold.push(h('a', { class: 'skb-alle', href: d.velger }, 'Åpne velgeren i Skjold Cloud'));
      meny = h('div', { class: 'skb-meny', role: 'menu' }, innhold);
      boks.append(meny);
      setTimeout(() => document.addEventListener('click', ute, true), 0);
    });
    boks.append(knapp);
    hent.then(() => {
      const d = data;
      // Ikke koblet til Skjold Cloud, eller én bolig uten navn: ingen knapp.
      if (!d || !d.koblet || !d.denne || (!d.denne.navn && !((d.boliger || []).length > 1))) return;
      navn.textContent = d.denne.navn || 'Bytt bolig';
      boks.style.display = '';
    });
    return boks;
  }

  customElements.define('skjold-bolig', class extends HTMLElement {
    connectedCallback() {
      this.k = this.k || lagKnapp();
      const inn = () => { if (this.isConnected && !this.contains(this.k)) this.append(this.k) };
      inn(); setTimeout(inn, 0);
      this.o = this.o || new MutationObserver(inn); this.o.observe(this, { childList: true });
    }
    disconnectedCallback() { this.o && this.o.disconnect() }
  });
})();
