// Innstillinger → Varsler (prompt 17): alt om varsler samlet. Hovedbryter, stille timer, tillatelse på enheten,
// «Test varsel», én gruppe per modul (Sporing, Økonomi, Familie, Reise, Kalender, Media) og under dem Levering (haptikk, fem
// innebygde lyder, egen lyd eller stille, og volum). Lagres per bruker på serveren (/api/me/notify); pakkevarslene er de samme
// som Sporing brukte (/api/tracking/prefs).
import { api, esc } from './util.js';
import { pushSupported, pushState, enablePush, disablePush } from './webpush.js';
import { updNotifyRow } from './settings-system.js'; // prompt 39
import { ntfyGroup51 } from './drift.js'; // prompt 51 (OBS51): ntfy-emner per enhet
import { modul } from './moduler.js'; // Fase 6: gruppene heter som modulene
// Prompt 31: «AI-svar i bakgrunnen» (ai_bg_notify i /api/me/notify, på som standard, følger hovedbryteren) og
// «Varsler på denne enheten» (Web Push: tillatelse + abonnement, se webpush.js).

export const SOUNDS = [['klokke', 'Klokke'], ['pling', 'Pling'], ['papir', 'Papir'], ['dobbel', 'Dobbel'], ['dyp', 'Dyp'], ['egen', 'Egen lyd'], ['stille', 'Stille']];
// Fase 6 (O9): én gruppe per modul (navnet fra modullisten), og haptikk og lyd under «Levering» (det er måten varselet kommer på,
// ikke en gruppe). [nøkkel på serveren (/api/me/notify groups), modul-id, undertekst]. Mangler modulen for brukeren, vises ikke raden.
const GROUPS = [['pakker', 'sporing', 'Ny pakke, klar for henting, ute for levering og levert'], ['finans', 'finans', 'Kvitteringer til gjennomgang, faste trekk og boliger'],
  ['familie', 'familie', 'Når noen kommer til eller forlater en sone'], ['reise', 'reise', 'Avvik på avganger og farevarsler fra Vær'], ['birthdays', 'kalender', 'Bursdager: påminnelse kl. 09:00'],
  ['media', 'media', 'Nye episoder og filmer, ferdige nedlastinger']];
const PKG = [['found', 'Ny pakke funnet', 'Fra Finn eller e-post'], ['pickup', 'Klar for henting', 'Med hentested og frist'], ['out', 'Ute for levering', 'Når budet er på vei'],
  ['delayed', 'Forsinket', 'Når ETA passeres eller transportøren melder avvik'], ['delivered', 'Levert', '']];
const DEF = { on: true, ai_bg_notify: true, quietFrom: '22:00', quietTo: '07:00', quietOn: true, sound: 'pling', volume: 70, groups: { pakker: true, finans: true, familie: true, reise: true, birthdays: true, media: true, haptikk: true }, customSound: null };

const S = { n: null, pkg: null, err: null, msg: '', busy: false, push: null, pushBusy: false, live: null };
// Prompt 89 (SRV89): Live Activities (iPhone) / Live Updates (Android) – bryter per aktivitet (/api/live/innstillinger, per bruker).
const LIVE = [['nedlasting', 'Nedlastinger', 'NRK, Sonarr og Radarr med fremdrift'], ['backup', 'Backup', 'Fremdrift for backupen (bare administratorer)'],
  ['spiller', 'Spilles nå', 'Plex og Jellyfin med pause og stopp'], ['avtale', 'Neste avtale', 'Fra kalenderen, når den starter innen en time'], ['pakke', 'Pakkesporing', 'Når pakken er ute for levering']];
let rerender = () => {};

export async function loadNotify(onChange) {
  if (onChange) rerender = onChange;
  const [n, t, live, me] = await Promise.all([api('/me/notify').catch((e) => ({ __err: e })), api('/tracking').catch(() => null), api('/live/innstillinger').catch(() => null), api('/me').catch(() => null)]);
  S.live = live && typeof live === 'object' ? live : null;
  S.admin = (me?.me ?? me)?.role === 'admin';
  if (n?.__err) { S.n = { ...DEF, groups: { ...DEF.groups } }; S.err = n.__err.message; }
  else { S.n = { ...DEF, ...n, groups: { ...DEF.groups, ...(n.groups ?? {}) } }; S.err = null; }
  S.pkg = t?.prefs ?? null;
  S.push = await pushState().catch(() => null);
  rerender();
}

async function save(patch) {
  Object.assign(S.n, patch);
  rerender();
  try { const r = await api('/me/notify', { method: 'PUT', json: patch }); if (r && typeof r === 'object') S.n = { ...S.n, ...r, groups: { ...S.n.groups, ...(r.groups ?? {}) } }; S.msg = ''; }
  catch (e) { S.msg = e.message; }
  rerender();
}

/* ---------- Lyd ---------- */

// Innebygd lyd fra serveren (/assets/sounds/<id>.wav). Mangler filen, lages en enkel tone med WebAudio.
const TONES = { klokke: [[880, 0, 0.18], [1320, 0.18, 0.32]], pling: [[1046, 0, 0.22]], papir: [[620, 0, 0.08], [520, 0.09, 0.16]], dobbel: [[988, 0, 0.12], [988, 0.18, 0.3]], dyp: [[220, 0, 0.45]] };
function synth(id, vol) {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    for (const [f, a, b] of TONES[id] ?? TONES.pling) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = f; o.type = id === 'dyp' ? 'sine' : 'triangle';
      g.gain.setValueAtTime(0.0001, ctx.currentTime + a);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol * 0.5), ctx.currentTime + a + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + b);
      o.connect(g).connect(ctx.destination); o.start(ctx.currentTime + a); o.stop(ctx.currentTime + b + 0.02);
    }
    setTimeout(() => ctx.close(), 1500);
  } catch { /* ingen lyd */ }
}

export async function playSound(id = S.n?.sound, volume = S.n?.volume ?? 70) {
  if (!id || id === 'stille') return;
  const vol = Math.max(0, Math.min(1, volume / 100));
  const src = id === 'egen' ? '/api/me/notify/sound' : `/assets/sounds/${id}.wav`;
  try {
    const a = new Audio(src);
    a.volume = vol;
    await a.play();
  } catch { if (id !== 'egen') synth(id, vol); }
}

async function testNotify() {
  const n = S.n;
  if (!n.on) { S.msg = 'Varsler er slått av. Slå dem på for å teste.'; return rerender(); }
  await playSound();
  if (n.groups.haptikk !== false) navigator.vibrate?.([30, 60, 30]); // samme standard som bryteren (på når den ikke er lagret)
  if ('Notification' in window) {
    if (Notification.permission === 'default') await Notification.requestPermission().catch(() => {});
    if (Notification.permission === 'granted') {
      try { new Notification('Testvarsel', { body: 'Slik ser varslene fra Skjoldlab ut på denne enheten.', icon: document.querySelector('link[rel="icon"]')?.href, silent: true }); }
      catch { const sw = await navigator.serviceWorker?.getRegistration?.(); sw?.showNotification('Testvarsel', { body: 'Slik ser varslene fra Skjoldlab ut på denne enheten.', silent: true }); }
      S.msg = 'Testvarsel sendt.';
    } else S.msg = Notification.permission === 'denied' ? 'Varsler er blokkert i nettleseren. Tillat dem i nettleserens innstillinger for denne siden.' : 'Varselet ble ikke vist: tillatelse mangler.';
  } else S.msg = 'Denne nettleseren støtter ikke varsler. Lyd og vibrasjon er testet.';
  rerender();
}

/* ---------- Visning ---------- */

const perm = () => (!('Notification' in window) ? ['Ikke støttet', ''] : Notification.permission === 'granted' ? ['Tillatt', 'var(--green)'] : Notification.permission === 'denied' ? ['Blokkert', '#f59a8f'] : ['Ikke spurt', '']);

/** Hovedsiden for Varsler. h = { group, row, note } fra settings.js. */
export function notifyView(h) {
  const n = S.n;
  if (!n) return { html: '<div class="skeleton" style="min-height:200px"></div>' };
  const [pt, pc] = perm();
  const sound = SOUNDS.find(([k]) => k === n.sound)?.[1] ?? 'Pling';
  const groups = [
    h.group('Varsler', [
      h.row({ t: 'Varsler', s: n.on ? 'Skjoldlab kan varsle deg' : 'Ingen varsler sendes', tog: !!n.on, act: 'data-nf-tog="on"' }),
      h.row({ t: 'Stille timer', s: `${n.quietFrom}–${n.quietTo}: ingen lyd eller vibrasjon`, tog: n.quietOn !== false, act: 'data-nf-tog="quietOn"' }),
      n.quietOn !== false ? `<div class="sg-row"><span class="sg-txt"><b>Fra og til</b><span>Varsler kommer fortsatt, men stille</span></span><span class="nf-times"><input type="time" value="${esc(n.quietFrom)}" data-nf-time="quietFrom" aria-label="Stille fra"><span>–</span><input type="time" value="${esc(n.quietTo)}" data-nf-time="quietTo" aria-label="Stille til"></span></div>` : '',
      h.row({ t: 'AI-svar i bakgrunnen', k: 'glimt ai svar varsel push bakgrunn', s: n.on ? 'Får du svar mens du er ute av appen, kommer det som varsel' : 'Følger hovedbryteren «Varsler» (av)', tog: !!n.on && n.ai_bg_notify !== false, act: 'data-nf-tog="ai_bg_notify"', disabled: !n.on }),
      // F 12: personvernmodus for det serveren lager selv (varseltekster og widgetetiketter med beløp).
      h.row({ t: 'Skjul beløp i varsler og widgeter', k: 'personvern skjul beløp kroner widget push', s: n.hideAmounts ? 'Beløp vises som ••• i varsler og widgeter' : 'Varsler og widgeter viser beløpene', tog: !!n.hideAmounts, act: 'data-nf-tog="hideAmounts"' }),
      // Prompt 45: «Vis svaret i appen også» (n_ai_in) er fjernet – Glimt-svar mens du er borte kommer bare som systemvarsel.
      updNotifyRow(h),
      pushSupported()
        ? h.row({ t: 'Varsler på denne enheten', k: 'push web push nettleser tillatelse', s: S.pushBusy ? 'Slår på …' : S.push?.subscribed ? 'Glimt-svar, prøveperioder og oppdateringer kommer også når fanen er lukket' : Notification.permission === 'denied' ? 'Blokkert i nettleseren. Tillat varsler for denne siden i nettleserens innstillinger.' : 'Nettleseren spør om tillatelse når du slår dette på', tog: !!S.push?.subscribed, act: 'data-nf-act="push"', disabled: S.pushBusy || Notification.permission === 'denied' })
        : h.row({ t: 'Tillatelse på denne enheten', s: 'Nettleseren må tillate varsler fra Skjoldlab', v: pt, vc: pc, btn: 'Notification' in window && Notification.permission === 'granted' ? false : 'Spør', act: 'data-nf-act="perm"' }),
      h.row({ t: 'Test varsel', s: 'Spiller lyden, vibrerer og viser et varsel', btn: 'Test', act: 'data-nf-act="test"' }),
    ], S.err ? esc(S.err) : S.msg ? esc(S.msg) : ''),
    h.group('Moduler', GROUPS.filter(([, id]) => modul(id)).map(([k, id, s]) => h.row({ t: modul(id).navn, s, tog: n.groups[k] !== false, act: `data-nf-grp="${k}"` })), 'Slår du av en modul, kommer ingen varsler fra den på noen av enhetene dine.'),
    // O9: Levering (haptikk og lyd) står under varselgruppene. Haptikk er en egen bryter for alle varsler, ikke en gruppe.
    h.group('Levering', [
      h.row({ t: 'Haptikk', k: 'haptikk vibrasjon vibrer', s: 'Vibrer når et varsel kommer', tog: n.groups.haptikk !== false, act: 'data-nf-grp="haptikk"' }),
      `<div class="nf-sounds">${SOUNDS.map(([k, nm]) => `<button type="button" class="nf-sound${n.sound === k ? ' on' : ''}" data-nf-sound="${k}" aria-pressed="${n.sound === k}">${k === 'stille' ? '🔕' : k === 'egen' ? '♪' : '♫'} ${esc(nm)}</button>`).join('')}</div>`,
      `<label class="sg-row nf-vol"><span class="sg-txt"><b>Volum</b><span>${sound}</span></span><input type="range" min="0" max="100" step="5" value="${n.volume}" data-nf-vol aria-label="Volum"><span class="sg-v" data-nf-volv>${n.volume} %</span></label>`,
      `<label class="sg-row" style="cursor:pointer"><span class="sg-txt"><b>Egen lyd</b><span>${n.customSound ? `Lastet opp: ${esc(n.customSound.name ?? 'egen lyd')}` : 'MP3, WAV eller M4A under 1 MB'}</span></span><span class="sg-btn2">${n.customSound ? 'Bytt' : 'Last opp'}</span><input type="file" accept="audio/mpeg,audio/wav,audio/x-wav,audio/mp4,audio/x-m4a,.mp3,.wav,.m4a" data-nf-upload hidden></label>`,
      n.customSound ? h.row({ t: 'Fjern egen lyd', tc: '#f59a8f', btn: 'Fjern', act: 'data-nf-act="unsound"' }) : '',
    ]),
  ];
  if (S.pkg && n.groups.pakker !== false) {
    groups.push(h.group('Pakker', PKG.map(([k, t, s]) => h.row({ t, s, tog: !!S.pkg[k], act: `data-nf-pkg="${k}"` })), 'Kilder (e-post, Finn og automatisk arkivering) velges på Sporing-siden.'));
  }
  if (S.live) groups.push(h.group('Live Activities', LIVE.filter(([k]) => k !== 'backup' || S.admin).map(([k, t, s]) => h.row({ t, k: 'live activities live updates dynamic island låseskjerm', s, tog: !!S.live[k], act: `data-nf-live="${k}"` })),
    'Vises på låseskjermen og i Dynamic Island på iPhone, og som Live Update på Android.'));
  const nt51 = ntfyGroup51(h); // prompt 51
  if (nt51) groups.push(nt51);
  return { groups };
}

export async function notifyClick(e) {
  const b = e.target.closest('[data-nf-tog],[data-nf-act],[data-nf-sound],[data-nf-grp],[data-nf-pkg],[data-nf-live]');
  if (!b || !S.n) return false;
  if (b.dataset.nfTog) { const k = b.dataset.nfTog; if (b.disabled) return true; await save({ [k]: k === 'quietOn' ? S.n.quietOn === false : k === 'ai_bg_notify' || k === 'n_ai_in' ? S.n[k] === false : !S.n[k] }); return true; }
  if (b.dataset.nfSound) {
    const id = b.dataset.nfSound;
    if (id === 'egen' && !S.n.customSound) { S.msg = 'Last opp en lyd først.'; rerender(); return true; }
    await save({ sound: id }); playSound(id); return true;
  }
  if (b.dataset.nfGrp) { const k = b.dataset.nfGrp; await save({ groups: { ...S.n.groups, [k]: S.n.groups[k] === false } }); return true; }
  if (b.dataset.nfLive && S.live) {
    const k = b.dataset.nfLive;
    S.live = { ...S.live, [k]: !S.live[k] }; rerender();
    try { S.live = await api('/live/innstillinger', { method: 'PUT', json: { [k]: S.live[k] } }); } catch (er) { S.msg = er.message; }
    rerender(); return true;
  }
  if (b.dataset.nfPkg) {
    const k = b.dataset.nfPkg;
    try { S.pkg = (await api('/tracking/prefs', { method: 'PUT', json: { [k]: !S.pkg[k] } })).prefs; } catch (er) { S.msg = er.message; }
    rerender(); return true;
  }
  switch (b.dataset.nfAct) {
    case 'test': await testNotify(); return true;
    case 'push': {
      if (S.pushBusy) return true;
      S.pushBusy = true; S.msg = ''; rerender();
      const r = S.push?.subscribed ? await disablePush() : await enablePush();
      S.pushBusy = false; S.push = await pushState().catch(() => S.push);
      S.msg = r.ok ? (S.push?.subscribed ? 'Varsler er slått på for denne enheten.' : 'Varsler er slått av for denne enheten.') : r.error || '';
      rerender(); return true;
    }
    case 'perm': if ('Notification' in window) await Notification.requestPermission().catch(() => {}); rerender(); return true;
    case 'unsound':
      try { await api('/me/notify/sound', { method: 'DELETE' }); S.n.customSound = null; if (S.n.sound === 'egen') await save({ sound: 'pling' }); } catch (er) { S.msg = er.message; }
      rerender(); return true;
  }
  return false;
}

export function notifyInput(e) {
  if (!e.target.matches?.('[data-nf-vol]')) return false;
  const v = +e.target.value;
  e.target.closest('.nf-vol')?.querySelector('[data-nf-volv]')?.replaceChildren(`${v} %`);
  return true;
}

export async function notifyChange(e) {
  const t = e.target;
  if (t.matches('[data-nf-vol]')) { await save({ volume: +t.value }); playSound(); return true; }
  if (t.matches('[data-nf-time]')) { await save({ [t.dataset.nfTime]: t.value || DEF[t.dataset.nfTime] }); return true; }
  if (t.matches('[data-nf-upload]')) {
    const f = t.files[0]; t.value = '';
    if (!f) return true;
    if (f.size > 1024 * 1024) { S.msg = 'Lyden må være under 1 MB'; rerender(); return true; }
    const fd = new FormData(); fd.append('file', f);
    try { const r = await api('/me/notify/sound', { method: 'POST', body: fd }); S.n.customSound = r.customSound ?? { name: f.name }; await save({ sound: 'egen' }); playSound('egen'); }
    catch (er) { S.msg = er.message; rerender(); }
    return true;
  }
  return false;
}
