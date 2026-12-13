// Innstillinger → Konto og sikkerhet → Skjold Cloud (bare admin). Kobler Skjoldlab og Skjold Kalender til Skjold Cloud, så de vises
// som tjenester der med adressene hjemme og ute (server/cloud/, docs/skjold-cloud.md).
//   Ikke koblet: «Koble til Skjold Cloud» (én kode for begge, med QR; to koder mot en eldre Skjold Cloud) eller «Koblingsnøkkel» (ett klikk kobler begge).
//   Koblet: status, adressene som sendes, Kalender av/på, «Send adressene nå» og «Koble fra».
// Serveren sender aldri hemmeligheter hit: ikke server_secret, ikke koblingsnøkkelen og ikke device_code.
import { api, esc } from './util.js';
import { qrPath } from './qr.js';

const S = { d: null, lastet: false, feil: '', ark: null, travel: false, arkFeil: '', poll: 0 };
let rerender = () => {};

const dato = (iso) => (iso ? new Date(iso).toLocaleString('nb-NO', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Oslo' }).replace(',', ' kl.') : '');
const vert = (u) => { try { const x = new URL(u); return x.host + (x.pathname !== '/' ? x.pathname : ''); } catch { return u ?? ''; } };
const venter = () => (S.d?.koder ?? []).filter((k) => k.tilstand === 'venter');

/** Henter status (bare admin). r: tegn siden på nytt. */
export async function loadCloud(r, force = false) {
  if (r) rerender = r;
  if (S.lastet && !force) return;
  S.lastet = true;
  try { S.d = await api('/admin/cloud'); S.feil = ''; } catch (e) { S.feil = e.message; }
  rerender();
  if (venter().length) startPoll();
}

async function kall(sti, method = 'POST', json) {
  S.travel = true; S.arkFeil = ''; tegnArk(); rerender();
  try { S.d = await api(`/admin/cloud${sti}`, { method, ...(json !== undefined ? { json } : {}) }); S.feil = ''; return true; }
  catch (e) { S.arkFeil = e.message; S.feil = e.message; return false; }
  finally { S.travel = false; tegnArk(); rerender(); }
}

/* ---------------- Radene på Konto og sikkerhet ---------------- */

/** Gruppen «Skjold Cloud». row/group fra settings-view.js. */
export function cloudGroup(row, group) {
  const d = S.d;
  if (!d) return group('Skjold Cloud', [row({ t: 'Skjold Cloud', s: S.feil ? `Fikk ikke hentet status: ${S.feil}` : 'Laster …', k: 'skjold cloud kobling' })]);
  const [lab, kal] = d.servere;
  const rader = [];
  const kort = { html: '<span data-cloud-sek hidden></span>', q: '' }; // anker for skjermbilder og søk
  if (!d.koblet) {
    const v = venter().length;
    rader.push(row({ t: 'Skjold Cloud', k: 'skjold cloud koble kode qr', s: v ? 'Venter på at du godkjenner koden i Skjold Cloud.' : `Vis Skjoldlab${d.kalender ? ' og Skjold Kalender' : ''} som tjenester i Skjold Cloud, med adressene hjemme og ute.`, v: v ? 'Venter' : 'Ikke koblet', vc: v ? 'var(--ds-warning)' : undefined, btn: v ? 'Vis koden' : 'Koble til', act: v ? 'data-cloud-vis' : 'data-cloud-start', disabled: S.travel }));
    rader.push(row({ t: 'Koblingsnøkkel', k: 'skjold cloud nøkkel skk automatisk', s: d.nokkel.fraMiljo ? 'SKJOLD_CLOUD_KEY er satt på serveren. Du kan også legge inn en annen nøkkel her.' : 'Har du en koblingsnøkkel fra Skjold Cloud (skk_…)? Da kobles begge med ett klikk.', v: d.nokkel.lagret ? 'Lagret' : '', btn: 'Legg inn', act: 'data-cloud-nokkel' }));
  } else {
    const konto = lab.konto?.email || lab.konto?.name;
    rader.push(row({ t: 'Skjold Cloud', k: 'skjold cloud status koblet', s: [konto ? `Kontoen ${konto}` : '', lab.med ? `koblet med ${lab.med}` : '', lab.kobletAt ? dato(lab.kobletAt) : ''].filter(Boolean).join(' · '), v: 'Koblet', vc: 'var(--ds-success)' }));
  }
  for (const x of [lab, kal]) {
    if (!x.onsket && x.hvem === 'kalender') continue;
    const adr = [x.adresser.remote, ...x.adresser.local].filter(Boolean).map(vert);
    const sist = x.sistMeldt ? (x.sistMeldt.ok ? `meldt ${dato(x.sistMeldt.at)}` : x.sistMeldt.feil) : '';
    rader.push(row({ t: x.navn, k: `skjold cloud adresser ${x.kind} tailscale lokal offentlig`, s: `${adr.length ? adr.join(' · ') : 'Ingen adresser funnet'}${x.koblet && sist ? ` · ${sist}` : ''}`,
      v: x.koblet ? 'I Skjold Cloud' : d.koblet ? 'Ikke koblet' : 'Sendes', vc: x.koblet && x.sistMeldt && !x.sistMeldt.ok ? 'var(--ds-danger)' : undefined }));
  }
  if (d.koblet || d.skjoldAdresse) {
    const adrS = [lab, kal].filter((x) => x.onsket);
    const tilstand = { oppe: 'oppe', starter: 'starter', nede: 'nede', av: 'av' };
    const deler = d.skjoldAdresse
      ? adrS.map((x) => x.skjoldAdresse ? `${x.skjoldAdresse.hostname} (${tilstand[x.skjoldAdresse.tilstand] ?? x.skjoldAdresse.tilstand}${x.skjoldAdresse.feil ? `: ${x.skjoldAdresse.feil}` : ''})` : x.skjoldAdresseFeil ? `${x.navn}: ${x.skjoldAdresseFeil}` : `${x.navn}: venter`)
      : [];
    const nede = d.skjoldAdresse && adrS.some((x) => x.skjoldAdresseFeil || (x.skjoldAdresse && x.skjoldAdresse.tilstand === 'nede'));
    rader.push(row({ t: 'Skjold-adresse', k: 'skjold cloud adresse tunnel skjold-lab.com ute', tog: !!d.skjoldAdresse, act: 'data-cloud-adr', disabled: S.travel || d.skjoldAdresseFraMiljo || !d.koblet,
      s: d.skjoldAdresse ? `${deler.join(' · ')}${d.skjoldAdresseFraMiljo ? ' · slått på med SKJOLD_ADRESSE' : ''}` : 'Skjoldlab og Kalender på en adresse fra Skjold Cloud (lab.skjold-lab.com og kalender.skjold-lab.com). Fra internett kreves fortsatt passord, eller «Logg inn med Skjold» med tofaktor.',
      v: d.skjoldAdresse ? (nede ? 'Feil' : 'På') : '', vc: nede ? 'var(--ds-danger)' : d.skjoldAdresse ? 'var(--ds-success)' : undefined }));
  }
  rader.push(row({ t: 'Skjold Kalender som egen tjeneste', k: 'skjold cloud kalender egen tjeneste', s: 'Kalender-siden (/kalender/) får sin egen flis i Skjold Cloud.', tog: !!d.kalender, act: 'data-cloud-kal', disabled: S.travel }));
  if (d.koblet) {
    if (d.koder.length) rader.push(row({ t: 'Kode som venter', s: d.koder.map((k) => `${k.navn}: ${k.kode}`).join(' · '), btn: 'Vis koden', act: 'data-cloud-vis' }));
    rader.push(row({ t: 'Send adressene nå', k: 'skjold cloud adresser oppdater', s: 'Adressene, diskplassen og siste backup sendes av seg selv hvert 2. minutt.', btn: 'Send', act: 'data-cloud-meld', disabled: S.travel }));
    rader.push(row({ t: 'Koble fra Skjold Cloud', k: 'skjold cloud koble fra fjern', tc: 'var(--ds-danger)', s: 'Fjerner Skjoldlab og Skjold Kalender fra Skjold Cloud og glemmer koblingen her.', btn: 'Koble fra', act: 'data-cloud-fra', disabled: S.travel }));
  }
  rader.push(kort);
  const melding = d.melding ? ` <b>${esc(d.melding)}</b>` : '';
  return group('Skjold Cloud', rader, `Skjold Cloud får navn, versjon og adressene over, ingenting annet. ${d.koblet && d.servere?.[0]?.skjoldKonto ? '«Logg inn med Skjold» er på: brukere som har koblet Skjold-kontoen sin (Konto og sikkerhet), kan logge inn med den i stedet for passordet.' : '«Logg inn med Skjold» blir mulig når Skjoldlab er koblet.'} Fra internett kreves alltid tofaktor i tillegg.${melding}`);
}

/* ---------------- Arket (kode med QR, eller nøkkel) ---------------- */

function qrSvg(tekst) {
  const { d, n } = qrPath(tekst);
  return `<svg class="cloud-qr" viewBox="0 0 ${n} ${n}" role="img" aria-label="QR-kode som åpner Skjold Cloud"><rect width="${n}" height="${n}" class="cloud-qr-bg"/><path d="${d}" class="cloud-qr-fg"/></svg>`;
}
const TILSTAND = { venter: 'Venter på godkjenning …', utlopt: 'Koden er utløpt. Start på nytt.', avvist: 'Avvist i Skjold Cloud.', feil: 'Noe gikk galt.' };
function arkHtml() {
  if (!S.ark) return '';
  const lukk = '<button type="button" class="cloud-btn" data-cloud-lukk>Lukk</button>';
  let innhold;
  if (S.ark === 'nokkel') {
    innhold = `<div class="cloud-h"><b id="cloud-t">Koblingsnøkkel</b>${lukk}</div>
      <p class="cloud-tekst">Lag en nøkkel i Skjold Cloud under «Koble servere automatisk» og lim den inn her. Den lagres kryptert på serveren og vises ikke igjen.</p>
      <label class="cloud-felt"><span>Nøkkel</span><input type="password" autocomplete="off" spellcheck="false" placeholder="skk_…" data-cloud-inn aria-label="Koblingsnøkkel fra Skjold Cloud"></label>
      ${S.arkFeil ? `<span class="cloud-feil" role="alert">ⓘ ${esc(S.arkFeil)}</span>` : ''}
      <div class="cloud-acts"><button type="button" class="cloud-btn pri" data-cloud-lagre${S.travel ? ' disabled' : ''}>${S.travel ? 'Kobler til …' : 'Koble til'}</button></div>`;
  } else {
    const koder = S.d?.koder ?? [];
    const ferdig = !koder.length && S.d?.koblet;
    innhold = `<div class="cloud-h"><b id="cloud-t">Koble til Skjold Cloud</b>${lukk}</div>
      ${ferdig ? '<p class="cloud-ok" role="status">Koblet til. Skjoldlab og Kalender vises nå i Skjold Cloud.</p>' : `<p class="cloud-tekst">Skann QR-koden med telefonen, eller åpne lenken og skriv inn koden. Godkjenn ${koder.length > 1 ? 'begge kodene' : 'koden'} i Skjold Cloud.</p>`}
      <div class="cloud-koder">${koder.map((k) => `<div class="cloud-kode">${k.lenke ? qrSvg(k.lenke) : ''}<div class="cloud-kode-txt"><span class="cloud-navn">${esc(k.navn)}</span><b class="cloud-mono">${esc(k.kode)}</b>
        <span class="cloud-st${k.tilstand === 'venter' ? '' : ' feil'}" role="status">${esc(k.feil || TILSTAND[k.tilstand] || '')}</span>
        ${k.lenke ? `<a class="cloud-btn" href="${esc(k.lenke)}" target="_blank" rel="noopener noreferrer">Åpne Skjold Cloud</a>` : ''}</div></div>`).join('')}</div>
      ${S.arkFeil ? `<span class="cloud-feil" role="alert">ⓘ ${esc(S.arkFeil)}</span>` : ''}
      <div class="cloud-acts">${koder.some((k) => k.tilstand !== 'venter') ? `<button type="button" class="cloud-btn pri" data-cloud-ny${S.travel ? ' disabled' : ''}>Ny kode</button>` : ''}${koder.length ? '<button type="button" class="cloud-btn" data-cloud-avbryt>Avbryt</button>' : ''}</div>`;
  }
  return `<div class="cloud-ov" data-cloud-lukk><div class="cloud-sh" role="dialog" aria-modal="true" aria-labelledby="cloud-t">${innhold}</div></div>`;
}
function tegnArk() {
  let host = document.getElementById('cloud-host');
  if (!host) { if (!S.ark) return; host = document.createElement('div'); host.id = 'cloud-host'; document.body.appendChild(host); }
  const fokus = document.activeElement?.matches?.('[data-cloud-inn]') ? document.activeElement.value : null;
  host.innerHTML = arkHtml();
  const inn = host.querySelector('[data-cloud-inn]');
  if (inn) { if (fokus !== null) inn.value = fokus; inn.focus({ preventScroll: true }); }
}
function lukkArk() { S.ark = null; S.arkFeil = ''; tegnArk(); }

/** Mens en kode venter: spør serveren hvert 3. sekund (serveren spør Skjold Cloud). */
function startPoll() {
  if (S.poll) return;
  S.poll = setInterval(async () => {
    if (!venter().length) { clearInterval(S.poll); S.poll = 0; return; }
    try { S.d = await api('/admin/cloud'); } catch { /* prøver igjen */ }
    tegnArk(); rerender();
  }, 3000);
}

/* ---------------- Handlinger ---------------- */

document.addEventListener('click', async (e) => {
  const t = e.target;
  if (!(t instanceof Element)) return;
  const i = (sel) => t.closest(sel);
  if (i('#settings') && i('[data-cloud-start],[data-cloud-vis],[data-cloud-nokkel],[data-cloud-kal],[data-cloud-adr],[data-cloud-meld],[data-cloud-fra]')) {
    e.preventDefault(); e.stopPropagation();
    if (i('[data-cloud-start]')) { S.ark = 'kode'; tegnArk(); if (await kall('/pair')) startPoll(); return; }
    if (i('[data-cloud-vis]')) { S.ark = 'kode'; tegnArk(); startPoll(); return; }
    if (i('[data-cloud-nokkel]')) { S.ark = 'nokkel'; S.arkFeil = ''; tegnArk(); return; }
    if (i('[data-cloud-kal]')) { if (await kall('/settings', 'PUT', { kalender: !S.d?.kalender }) && venter().length) { S.ark = 'kode'; tegnArk(); startPoll(); } return; }
    if (i('[data-cloud-adr]')) { await kall('/settings', 'PUT', { skjoldAdresse: !S.d?.skjoldAdresse }); return; }
    if (i('[data-cloud-meld]')) {
      S.travel = true; rerender();
      try { const r = await api('/admin/cloud/report', { method: 'POST' }); S.d = r.status; S.feil = ''; } catch (err) { S.feil = err.message; }
      S.travel = false; rerender(); return;
    }
    if (i('[data-cloud-fra]')) { if (confirm('Koble Skjoldlab og Skjold Kalender fra Skjold Cloud? De forsvinner fra Skjold Cloud, men alt i Skjoldlab virker som før.')) await kall('', 'DELETE'); return; }
  }
  if (!i('#cloud-host')) return;
  const l = i('[data-cloud-lukk]');
  if (l && (l === t || l.tagName === 'BUTTON')) { lukkArk(); return; }
  if (i('[data-cloud-avbryt]')) { await kall('/pair', 'DELETE'); lukkArk(); return; }
  if (i('[data-cloud-ny]')) { await kall('/pair', 'DELETE'); if (await kall('/pair')) startPoll(); return; }
  if (i('[data-cloud-lagre]')) {
    const v = document.querySelector('[data-cloud-inn]')?.value.trim() ?? '';
    if (!/^skk_/.test(v)) { S.arkFeil = 'Nøkkelen skal starte med skk_.'; tegnArk(); return; }
    if (await kall('/key', 'PUT', { key: v })) {
      if (S.d?.koblet) lukkArk();
      else { S.arkFeil = S.d?.melding || 'Ikke koblet ennå.'; tegnArk(); }
    }
  }
}, true);
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && S.ark) { e.stopPropagation(); lukkArk(); }
  if (e.key === 'Enter' && e.target?.matches?.('[data-cloud-inn]')) { e.preventDefault(); document.querySelector('[data-cloud-lagre]')?.click(); }
}, true);
