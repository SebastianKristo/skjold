// Skjold Torden · værsiden (fanen «Nå»). Samme oppsett, kort, rekkefølge og tekster som værsiden i Skjoldlab-appen:
// stor sentrert topp (sted, temperatur, vær, H/L, kildelinje), «Forhold» med temperatur, nedbør og vind for de neste
// 24 timene og 7 dager, «MET mot ECMWF», vind med kompass, månen, flisene (sol, UV, føles som, mot i går, nedbør, sikt,
// luftfuktighet, lufttrykk) og «Glimt · ukas vær» med tre figurer. Runde knapper nederst: kartet og Steder.
// Data: GET /api/vaerside og /api/sammenligning/uke (MET Norway, Open-Meteo og ECMWF via Open-Meteo).
// Bevisst annerledes enn i Skjoldlab: kartet er vårt eget (OpenStreetMap og lag fra Open-Meteo, ikke Windy),
// sammenligningen heter «MET mot ECMWF» uten logoer, og bakgrunnen er Tordens egen tegnede himmel (ingen bilder).
import { symbolSvg, dagKode } from './symboler.js';
import { klokke, nowcastGraf } from './graf.js';
import { lagKart } from './kart.js';
import { tegnKortRegn } from './himmel.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const deg = (v) => (v === null || v === undefined || !Number.isFinite(+v) ? '–' : `${Math.round(v) === 0 ? 0 : Math.round(v)}°`.replace('-', '−'));
const f1 = (v) => String(Math.round((+v || 0) * 10) / 10).replace('.', ',').replace('-', '−');
const WD = ['Søn', 'Man', 'Tir', 'Ons', 'Tor', 'Fre', 'Lør'], WL = ['S', 'M', 'T', 'O', 'T', 'F', 'L'];
const WDL = ['søndag', 'mandag', 'tirsdag', 'onsdag', 'torsdag', 'fredag', 'lørdag'];
const MON = ['januar', 'februar', 'mars', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'desember'];
const MONK = ['jan.', 'feb.', 'mars', 'april', 'mai', 'juni', 'juli', 'aug.', 'sep.', 'okt.', 'nov.', 'des.'];
const datoDel = (d) => { const [å, m, dd] = String(d).split('-').map(Number); return new Date(Date.UTC(å, m - 1, dd, 12)); };
const ukedag = (d) => datoDel(d).getUTCDay();
const DIRS = ['N', 'NNØ', 'NØ', 'ØNØ', 'Ø', 'ØSØ', 'SØ', 'SSØ', 'S', 'SSV', 'SV', 'VSV', 'V', 'VNV', 'NV', 'NNV'];
const retningNavn = (d) => (d === null || d === undefined ? '–' : DIRS[Math.round((((+d % 360) + 360) % 360) / 22.5) % 16]);
const sym = (kode, str) => (kode ? symbolSvg(kode, str) : `<span style="display:inline-block;width:${str}px;height:${str}px"></span>`);
const tIco = (p, fyll = false, str = 15) => `<svg width="${str}" height="${str}" viewBox="0 0 24 24" fill="${fyll ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${p}"/></svg>`;
const KRYSS = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
const P = {
  temp: 'M10 14V5a2 2 0 1 1 4 0v9a4 4 0 1 1-4 0z', dråpe: 'M12 3c3 4 6 7.5 6 11a6 6 0 0 1-12 0c0-3.5 3-7 6-11z', vind: 'M3 8h11a3 3 0 1 0-3-3M3 12h16a3 3 0 1 1-3 3M3 16h8',
  måne: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', sol: 'M3 18h18M7 14a5 5 0 0 1 10 0M12 4v3M5 8l1.5 1.5M19 8l-1.5 1.5', uv: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M2 12h2M20 12h2',
  igår: 'M3 20h18M5 16l4-4 3 3 7-7', øye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z', fukt: 'M3 9h11a3 3 0 1 0-3-3M3 14h15M3 19h9',
  trykk: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 12l4-4', kart: 'M9 4L3 6.5v13.5l6-2.5 6 2.5 6-2.5V4l-6 2.5zM9 4v13.5M15 6.5V20', sml: 'M7 4v16M17 4v16M3 8h8M13 16h8',
};

// Tilstanden for siden. Valg av figur og kartlag huskes i nettleseren.
const lagret = (k, std) => { try { return localStorage.getItem(k) || std; } catch { return std; } };
const lagre = (k, v) => { try { localStorage.setItem(k, v); } catch { /* privat vindu */ } };
export const VS = { modus: 'temp', ark: null, dag: 0, føles: false, mål: null, mDag: 0, sml: false, smlFane: 't', smlÅpen: null, steder: false, kart: false, fare: null, luft: false,
  kartLag: lagret('torden_kartlag', 'nedbør'), figur: lagret('torden_glimt', 'sky'), q: '', treff: null, søker: false, sFeil: '' };

let C = null; // { h, api, S, velgSted, stjerneFor, melding, kreditt, farevarsel, settHimmel }
let D = null, CMP = null, CMPfeil = '', kartObj = null;
let LUFT = null, NC = null; // luftkvaliteten (fra /api/forhold) og nedbør de neste 90 minuttene (/api/nedbor)

/** Tegner værsiden i #innhold. ctx kommer fra app.js. */
export function visVærside(ctx) {
  C = ctx;
  document.body.classList.add('værside');
  const sted = C.S.sted, nøkkel = sted.lat + ',' + sted.lon;
  if (!D || D._n !== nøkkel) { D = null; CMP = null; CMPfeil = ''; LUFT = null; NC = null; VS.ark = null; VS.mål = null; VS.sml = false; VS.fare = null; VS.luft = false; }
  oppdaterSteder();
  tegn();
  C.hent('vaerside', '/api/vaerside').then((v) => {
    if (C.S.fane !== 'nå' || C.S.sted.lat + ',' + C.S.sted.lon !== nøkkel) return;
    D = { ...v, _n: nøkkel };
    C.settHimmel({ nå: v.nå, sol: { opp: v.iDag.opp, ned: v.iDag.ned, tilstand: v.iDag.soltilstand } });
    tegn();
  }).catch((e) => { if (C.S.fane === 'nå' && C.S.sted.lat + ',' + C.S.sted.lon === nøkkel) { D = { feil: e.message, _n: nøkkel }; tegn(); } });
  C.hent('forhold', '/api/forhold').then((f) => {
    if (C.S.sted.lat + ',' + C.S.sted.lon !== nøkkel || !f.luft?.nå) return;
    LUFT = f.luft; if (C.S.fane === 'nå') tegn();
  }).catch(() => {});
  C.hent('sammenligning-uke', '/api/sammenligning/uke').then((c) => {
    if (C.S.sted.lat + ',' + C.S.sted.lon !== nøkkel) return;
    if (c.feil) CMPfeil = c.feil; else CMP = c;
    if (C.S.fane === 'nå') tegn();
  }).catch((e) => { CMPfeil = e.message; if (C.S.fane === 'nå') tegn(); });
}
/** Nedbør de neste 90 minuttene (MET Nowcast). app.js henter, siden viser kortet når det er relevant. */
export function settNowcast(n) { NC = n || null; tegnVærside(); }
/** Tegner siden på nytt (f.eks. når nedbør de neste 90 minuttene er hentet). */
export function tegnVærside() { if (C && C.S.fane === 'nå') tegn(); }
/** Når en annen fane vises: rydd bort knappene, arkene og kartet. */
export function forlatVærside() {
  document.body.classList.remove('værside', 'vs-rullet');
  document.querySelector('.vs-panel')?.remove();
  liteKart?.fjern();
  liteKart = null;
  document.getElementById('vs-lag')?.remove();
  if (kartObj) { kartObj.fjern(); kartObj = null; }
}

// Stedslisten har egen rulling og blir stående mens hovedvarselet oppdateres.
const bred = matchMedia('(min-width: 760px)');
let oversikt = new Map(), nesteHenting = 0, listeId = '', liteKart = null;
export function oppdaterSteder() {
  if (!C || C.S.fane !== 'nå' || !bred.matches) return;
  const id = C.S.mine.map(s => s.id).join(';');
  if (id !== listeId || Date.now() >= nesteHenting) {
    listeId = id;
    nesteHenting = Date.now() + 600000;
    if (id) C.api('GET', '/api/steder/mine/oversikt').then(({ steder }) => {
      if (id !== listeId) return;
      oversikt = new Map(steder.map(x => [x.sted.id, x]));
      tegnPanel();
    }).catch(() => { nesteHenting = 0; });
  }
  tegnPanel();
}

function tegnPanel() {
  if (!bred.matches || C.S.fane !== 'nå') return;
  let panel = document.querySelector('.vs-panel');
  if (!panel) {
    panel = document.createElement('aside');
    panel.className = 'vs-panel';
    panel.setAttribute('aria-label', 'Mine steder');
    panel.innerHTML = `<div class="vs-søk"><button data-v="steder">${tIco('M17 17l4 4M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0', false, 18)}Søk etter sted</button>
      <button data-v="steder" aria-label="Legg til sted">+</button></div><div class="vs-stedsliste"></div>`;
    document.body.append(panel);
  }
  const { sted, mine } = C.S;
  const rad = (s, meg) => {
    const valgt = meg ? !!sted.minPosisjon : !sted.minPosisjon && s.id === sted.id;
    const v = valgt && D && !D.feil && D._n === sted.lat + ',' + sted.lon ? D : oversikt.get(s.id);
    const n = v?.nå, d = v?.iDag || v?.dager?.[0];
    const kode = n?.symbol || '';
    const stil = meg ? 'her' : kode.includes('night') ? 'natt' : /rain|sleet|thunder/.test(kode) ? 'regn' : /clear|fair/.test(kode) ? 'sol' : 'sky';
    return `<button class="vs-sted ${stil}" data-v="${meg ? 'minpos' : 'sted'}" data-id="${esc(s.id)}" aria-pressed="${valgt}">
      <span><b>${esc(s.navn)}</b><small>${esc(meg ? VS.posFeil || (VS.posSøker ? 'Finner posisjonen …' : valgt ? 'Min posisjon' : 'Finn stedet mitt') : s.beskrivelse?.replace(/^By, /, ''))}</small></span>
      <strong>${n ? deg(n.temp) : ''}</strong><span>${esc(n?.tekst)}</span><span>${d ? 'H:' + deg(d.tmaks) + '  L:' + deg(d.tmin) : ''}</span></button>`;
  };
  const liste = panel.lastElementChild;
  const rull = liste.scrollTop;
  const innhold = rad(sted.minPosisjon ? sted : { navn: 'Min posisjon' }, true) + mine.map(s => rad(s, false)).join('');
  if (liste.innhold === innhold) return;
  liste.innhold = innhold;
  liste.innerHTML = innhold;
  liste.scrollTop = rull;
}

bred.addEventListener('change', () => {
  if (C?.S.fane !== 'nå') return;
  oppdaterSteder();
  tegn();
});

function kompaktTopp() {
  if (!bred.matches || C?.S.fane !== 'nå') return;
  const topp = document.querySelector('.vs-topp');
  document.body.classList.toggle('vs-rullet', !!topp && topp.getBoundingClientRect().bottom < 145);
}
window.addEventListener('scroll', kompaktTopp, { passive: true });

function tegn() {
  const mål = document.getElementById('innhold');
  if (!mål || !C) return;
  const rull = document.querySelector('.vs-ark .vs-rull')?.scrollTop ?? 0;
  const kart = mål.querySelector('.vs-kartkort');
  const timer = mål.querySelector('.vs-ts')?.scrollLeft || 0;
  mål.replaceChildren();
  const side = document.createElement('div');
  side.className = 'vs';
  side.innerHTML = D?.feil ? `<div class="vs-kort vs-pad"><b>Får ikke hentet været</b><p>${esc(D.feil)}</p><button class="vs-knapp" data-v="igjen">Prøv igjen</button></div>`
    : !D ? '<div class="laster"><div class="spinner" role="status" aria-label="Laster"></div></div>' : side1();
  mål.append(side);
  if (D && !D.feil) {
    side.querySelector('.vs-ts').scrollLeft = timer;
    if (bred.matches) {
      if (kart && liteKart && liteKart.sted === D._n) side.querySelector('.vs-kartkort').replaceWith(kart);
      else {
        liteKart?.fjern();
        liteKart = lagVærkart(side.querySelector('.vs-kartboks'));
        liteKart.sted = D._n;
      }
    }
    mål.append(C.kreditt(['openmeteo']));
  }
  if (!bred.matches || !D || D.feil) { liteKart?.fjern(); liteKart = null; }
  tegnPanel();
  kompaktTopp();
  // Knappene nederst, arkene og kartet ligger over alt annet.
  document.getElementById('vs-lag')?.remove();
  const lag = document.createElement('div');
  lag.id = 'vs-lag';
  lag.innerHTML = knapper() + (D && !D.feil ? (VS.ark !== null ? forholdArk() : '') + (VS.mål ? målArk() : '') + (VS.sml ? smlArk() : '') + (VS.fare ? fareArk() : '') + (VS.luft && LUFT ? luftArk() : '') : '') + (VS.steder ? stederArk() : '') + (VS.kart ? kartVisning() : '');
  document.body.append(lag);
  const r = lag.querySelector('.vs-ark .vs-rull'); if (r) r.scrollTop = rull;
  if (VS.kart) monterKart(); else if (kartObj) { kartObj.fjern(); kartObj = null; }
  tegnKortRegn();
  if (VS.steder) { const i = lag.querySelector('#vs-q'); if (i && document.activeElement?.id !== 'vs-q' && !VS.q) setTimeout(() => i.focus(), 40); }
}

// ── hovedsiden ──────────────────────────────────────────────────────────────
function side1() {
  const v = D, n = v.nå, tz = v.tz, iDag = v.iDag;
  const stedNavn = C.S.sted.navn;
  const område = bred.matches && C.S.sted.beskrivelse?.replace(/^By, /, '');
  const merke = C.S.sted.minPosisjon ? 'MIN POSISJON' : esc(område || 'VALGT STED');
  const kilde = `MET Norway · ${klokke(v.oppdatert || v.hentet, tz, { hour: '2-digit', minute: '2-digit' })}`;
  const topp = `<div class="vs-topp">${C.S.sted.minPosisjon && stedNavn === 'Min posisjon' ? '' : `<span class="vs-pos">${merke}</span>`}<span class="vs-by">${esc(stedNavn)}</span><span class="vs-temp">${deg(n.temp)}</span><span class="vs-desc">${esc(n.tekst || '')}</span>
    <span class="vs-hl">H:${deg(iDag.tmaks)}  L:${deg(iDag.tmin)}</span><span class="vs-kilde">${esc(kilde)}</span></div>`;
  const kort = bred.matches ? `<div class="vs-kompakt" aria-hidden="true"><b>${esc(stedNavn)}</b><span>${deg(n.temp)} · ${esc(n.tekst)}</span></div>` : '';
  return `${kort}<div class="vs-kol">${topp}${fareKort()}${nowcastKort()}${forholdKort()}${dagKort()}${bred.matches ? kartKort() : ''}</div>
    <div class="vs-kol">${smlKort()}${vindKort()}${måneKort()}<div class="vs-rute">${solFlis()}${uvFlis()}${følesFlis()}${igårFlis()}${nedbørFlis()}${siktFlis()}${fuktFlis()}${trykkFlis()}${luftFlis()}</div>${ukeKort()}</div>`;
}

const MODI = [['temp', 'Temperatur', P.temp], ['regn', 'Nedbør', P.dråpe], ['vind', 'Vind', P.vind]];
function forholdKort() {
  const M = VS.modus, tz = D.tz, timer = D.timer;
  const under = M === 'regn' ? 'Nedbør (mm) · Sjanse' : M === 'vind' ? 'Vind (m/s) · Kast' : 'Temperatur (°C)';
  const t = (x, i) => `<span${i === 0 ? ' class="b"' : ''}>${i === 0 ? 'Nå' : String(x.time).padStart(2, '0')}</span>`;
  let rad;
  if (M === 'regn') rad = timer.map((x, i) => { const mm = +x.nedbør || 0;
    return `<div class="vs-t vs-tr">${t(x, i)}<span class="vs-bar"><i class="l1"></i><i class="l2"></i><em style="height:${Math.min(100, (mm / 3) * 100).toFixed(0)}%;border-radius:${mm >= 3 ? '9px' : '0 0 9px 9px'}"></em></span><span class="vs-mm">${mm >= 0.05 ? `${f1(mm)} mm` : ''}</span><span class="vs-pp">${Math.round(x.sjanse ?? 0)} %</span></div>`; }).join('');
  else if (M === 'vind') {
    const WS = timer.map((x) => +x.vind || 0), WG = timer.map((x, i) => Math.max(+x.kast || 0, WS[i])), mx = Math.max(4, ...WG), wy = (v) => (34 - Math.min(1, v / mx) * 30).toFixed(1);
    rad = timer.map((x, i) => { const a = WS[Math.max(0, i - 1)], b = WS[i], c = WS[i + 1] ?? b, ga = WG[Math.max(0, i - 1)], gb = WG[i], gc = WG[i + 1] ?? gb;
      return `<div class="vs-t vs-tw">${t(x, i)}<b class="vs-ws">${Math.round(b)}</b><span class="vs-u">m/s</span><span class="vs-g">kast ${Math.round(gb)}</span>
        <svg class="vs-wl" width="56" height="34" viewBox="0 0 56 34" preserveAspectRatio="none" aria-hidden="true"><path d="M0 34 L0 ${wy((ga + gb) / 2)} L28 ${wy(gb)} L56 ${wy((gb + gc) / 2)} L56 34 Z" fill="rgba(90,209,255,.28)"/><path d="M0 ${wy((a + b) / 2)} L28 ${wy(b)} L56 ${wy((b + c) / 2)}" fill="none" stroke="#3fd0e0" stroke-width="3" stroke-linecap="round"/></svg></div>`; }).join('');
  } else rad = timer.map((x, i) => `<div class="vs-t">${t(x, i)}${sym(x.symbol, 28)}<span class="vs-pps">${(x.sjanse ?? 0) >= 20 ? `${Math.round(x.sjanse)} %` : ''}</span><b>${deg(x.temp)}</b><span class="vs-fs" title="Føles som">${deg(x.følesSom)}</span></div>`).join('');
  void tz;
  return `<section class="vs-kort vs-timer vs-m-${M}"><div class="vs-trad"><button class="vs-forh" data-v="dag" data-i="0"><b>Forhold ›</b><span>${under}</span></button>
    <div class="vs-modi" role="group" aria-label="Vis">${MODI.map(([k, n, p]) => `<button data-v="modus" data-k="${k}" aria-label="${n}" aria-pressed="${M === k}">${tIco(p, k === 'regn', 18)}</button>`).join('')}</div></div><div class="vs-ts">${rad}</div></section>`;
}

function dagKort() {
  const M = VS.modus, dager = D.dager.slice(0, 7), n = D.nå;
  const lo = Math.min(...dager.map((d) => d.tmin ?? 99)), hi = Math.max(...dager.map((d) => d.tmaks ?? -99)), sp = Math.max(1, hi - lo);
  const navn = (d, i) => (i === 0 ? 'I dag' : WD[ukedag(d.dato)]);
  const nåTime = D.timer[0]?.time ?? 12;
  const rader = dager.map((d, i) => {
    if (M === 'regn') {
      const t2 = Array.from({ length: 12 }, (_, q) => (+d.timer[q * 2]?.nedbør || 0) + (+d.timer[q * 2 + 1]?.nedbør || 0)), sum = d.nedbør ?? 0, pp = Math.round(d.sjanse ?? 0);
      const s = t2.map((v, q) => `<span class="vs-rb${q >= 3 && q < 9 ? ' dag' : ''}${i === 0 && Math.floor(nåTime / 2) === q ? ' nå' : ''}"><i style="height:${Math.min(100, (v / 4) * 100).toFixed(0)}%"></i></span>`).join('');
      return `<button class="vs-d vs-dr" data-v="dag" data-i="${i}"><span class="vs-dn">${navn(d, i)}</span><span class="vs-rbs">${s}</span><span class="vs-sum${sum >= 0.05 ? '' : ' svak'}">${f1(sum)} mm</span><span class="vs-dp${pp >= 30 ? '' : ' svak'}">${pp >= 30 ? tIco(P.dråpe, true, 12) : ''}${pp}%</span></button>`;
    }
    if (M === 'vind') {
      const s = d.timer.map((x) => +x.vind || 0), g = d.timer.map((x, q) => Math.max(+x.kast || 0, s[q])), mx = Math.max(4, ...g), yy = (v) => (26 - Math.min(1, v / mx) * 22).toFixed(1), px = (q) => ((q / Math.max(1, s.length - 1)) * 120).toFixed(1);
      const sl = s.length ? `M${s.map((v, q) => `${px(q)} ${yy(v)}`).join(' L')}` : '', ga = g.length ? `M0 28 L${g.map((v, q) => `${px(q)} ${yy(v)}`).join(' L')} L120 28 Z` : '';
      const ni = Math.min(s.length - 1, nåTime), prikk = i === 0 && s.length ? `<span class="vs-prikk" style="left:${((+px(ni) / 120) * 100).toFixed(1)}%;top:${((+yy(s[ni]) / 28) * 100).toFixed(1)}%"></span>` : '';
      const wr = s.length ? `${Math.round(Math.min(...s))}–${Math.round(Math.max(...g))}` : '–';
      return `<button class="vs-d vs-dw" data-v="dag" data-i="${i}"><span class="vs-dn">${navn(d, i)}</span><span class="vs-mg"><svg viewBox="0 0 120 28" preserveAspectRatio="none" aria-hidden="true"><rect x="30" y="0" width="60" height="28" fill="rgba(255,255,255,.08)"/><path d="${ga}" fill="rgba(90,209,255,.3)"/><path d="${sl}" fill="none" stroke="#3fd0e0" stroke-width="2.4" stroke-linecap="round" ${i === 0 ? 'stroke-dasharray="5 4"' : ''} vector-effect="non-scaling-stroke"/></svg>${prikk}</span><span class="vs-wr">${wr} <span>m/s</span></span></button>`;
    }
    const l = (((d.tmin ?? lo) - lo) / sp) * 100, w = (((d.tmaks ?? hi) - (d.tmin ?? lo)) / sp) * 100;
    const nåL = i === 0 && n.temp !== null ? Math.max(0, Math.min(100, ((n.temp - lo) / sp) * 100)) : null;
    return `<button class="vs-d" data-v="dag" data-i="${i}"><span class="vs-dn">${navn(d, i)}</span><span class="vs-di">${sym(dagKode(d.symbol), 26)}<small>${(d.sjanse ?? 0) >= 20 ? `${Math.round(d.sjanse)} %` : ''}</small></span>
      <span class="vs-lo">${deg(d.tmin)}</span><span class="vs-rng"><i style="left:${l.toFixed(1)}%;width:${Math.max(4, w).toFixed(1)}%"></i>${nåL !== null ? `<em style="left:${nåL.toFixed(1)}%"></em>` : ''}</span><span class="vs-hi">${deg(d.tmaks)}</span></button>`;
  }).join('');
  return `<section class="vs-kort vs-dager vs-m-${M}">${rader}</section>`;
}

const AG = { god: '#6fdc8c', middels: '#ffb347', dårlig: '#f26b5e' };
function smlHode(farge, tekst) {
  return `<div class="vs-ch"><span class="vs-chm" aria-hidden="true">${tIco(P.sml, false, 18)}</span><span class="vs-vokse"><b>MET mot ECMWF</b><span class="vs-ag"><i style="background:${farge}"></i>${esc(tekst)}</span></span></div>`;
}
function smlKort() {
  const mer = '<span class="vs-mer"><span>Time for time og hele uka</span><span style="opacity:.7">›</span></span>';
  if (!CMP) return `<button class="vs-kort vs-cmp" data-v="sml" aria-label="Åpne MET mot ECMWF">${smlHode('#9aa3ae', CMPfeil ? 'ECMWF svarte ikke' : 'Henter …')}${mer}</button>`;
  const r = (v) => deg(v), mm = (v) => (v === null || v === undefined ? '–' : `${f1(v)} mm`);
  const rader = CMP.dager.slice(0, 4).map((d, k) => {
    const df = d.avvik, bg = df === null || Math.abs(df) < 2 ? 'rgba(255,255,255,.1)' : Math.abs(df) < 4 ? 'rgba(255,179,71,.3)' : 'rgba(242,107,94,.4)';
    return `<div class="vs-cr"><b>${k ? WD[ukedag(d.dato)] : 'I dag'}</b>
      <span class="vs-cc">${sym(dagKode(d.met?.symbol), 22)}<span><b>${r(d.met?.tmaks)} / ${r(d.met?.tmin)}</b><small>${mm(d.met?.nedbør)}</small></span></span>
      <span class="vs-cc">${sym(dagKode(d.ecmwf?.symbol || d.met?.symbol), 22)}<span><b>${r(d.ecmwf?.tmaks)} / ${r(d.ecmwf?.tmin)}</b><small>${mm(d.ecmwf?.nedbør)}</small></span></span>
      <span class="vs-df" style="background:${bg}">${df === null ? '–' : `${df > 0 ? '+' : df < 0 ? '−' : ''}${Math.abs(df)}°`}</span></div>`;
  }).join('');
  return `<button class="vs-kort vs-cmp" data-v="sml" aria-label="Åpne MET mot ECMWF">${smlHode(AG[CMP.enighet] || AG.god, CMP.enighetTekst)}
    <div class="vs-cr h"><span></span><span class="met">MET</span><span class="ec">ECMWF</span><span style="text-align:right">AVVIK</span></div>${rader}${mer}</button>`;
}

function vindKort() {
  const n = D.nå, ws = n.vind !== null ? Math.round(n.vind) : null, wg = n.kast !== null && n.kast !== undefined ? Math.round(n.kast) : null;
  const rader = [['Vind', ws !== null ? `${ws} m/s` : '–'], ['Vindkast', wg !== null ? `${wg} m/s` : '–'], ['Retning', n.retning !== null ? `${Math.round(n.retning)}° ${retningNavn(n.retning)}` : '–']];
  return `<button class="vs-kort vs-split" data-v="mål" data-k="vind"><div class="vs-kolx"><div class="vs-tt">${tIco(P.vind)}VIND</div>${rader.map(([a, b], i) => `<div class="vs-r${i ? ' bt' : ''}"><span>${a}</span><span>${b}</span></div>`).join('')}</div>
    <svg viewBox="0 0 100 100" class="vs-komp" aria-hidden="true"><circle cx="50" cy="50" r="42" fill="none" stroke="rgba(255,255,255,.35)" stroke-width="7" stroke-dasharray="0.8 2.5"/><text x="50" y="12" fill="#fff" font-size="8" font-weight="700" text-anchor="middle">N</text><text x="91" y="53" fill="#fff" font-size="8" font-weight="700" text-anchor="middle" opacity=".75">Ø</text><text x="50" y="97" fill="#fff" font-size="8" font-weight="700" text-anchor="middle" opacity=".75">S</text><text x="9" y="53" fill="#fff" font-size="8" font-weight="700" text-anchor="middle" opacity=".75">V</text>
      <g transform="rotate(${Math.round(n.retning ?? 0)} 50 50)"><circle cx="50" cy="12" r="3.2" fill="#fff"/><line x1="50" y1="15" x2="50" y2="34" stroke="#fff" stroke-width="2"/><line x1="50" y1="66" x2="50" y2="86" stroke="#fff" stroke-width="2"/><path d="M45 80 L50 89 L55 80" fill="none" stroke="#fff" stroke-width="2" stroke-linejoin="round"/></g>
      <circle cx="50" cy="50" r="19" fill="rgba(20,50,90,.35)"/><text x="50" y="51" fill="#fff" font-size="14" font-weight="700" text-anchor="middle">${ws ?? '–'}</text><text x="50" y="61" fill="#fff" font-size="7.5" font-weight="600" text-anchor="middle">m/s</text></svg></button>`;
}

/** Den opplyste delen av månen (fase 0–1, 0,5 er full). */
export function månesti(p) {
  const rx = (24 * Math.abs(Math.cos(2 * Math.PI * p))).toFixed(2);
  if (p < 0.5) return `M28 4 A24 24 0 0 1 28 52 A${rx} 24 0 0 ${p > 0.25 ? 1 : 0} 28 4Z`;
  return `M28 4 A24 24 0 0 0 28 52 A${rx} 24 0 0 ${p < 0.75 ? 0 : 1} 28 4Z`;
}
const kortDato = (iso) => { const d = datoDel(iso); return `${d.getUTCDate()}. ${MONK[d.getUTCMonth()]}`; };
function måneKort() {
  const m = D.måne;
  const rader = [['Belyst', `${m.belyst} %`], ['Neste fullmåne', kortDato(m.nesteFull)], ['Neste nymåne', kortDato(m.nesteNy)]];
  return `<button class="vs-kort vs-split" data-v="mål" data-k="måne"><div class="vs-kolx"><div class="vs-tt">${tIco(P.måne)}${esc(m.navn.toUpperCase())}</div>${rader.map(([a, b], i) => `<div class="vs-r${i ? ' bt' : ''}"><span>${a}</span><span>${b}</span></div>`).join('')}</div>
    <svg viewBox="0 0 56 56" class="vs-måne" aria-hidden="true"><circle cx="28" cy="28" r="24" fill="rgba(20,40,70,.55)"/><path d="${månesti(m.fase)}" fill="#e9eef5"/><circle cx="20" cy="20" r="3" fill="rgba(120,140,170,.25)"/><circle cx="33" cy="33" r="4.5" fill="rgba(120,140,170,.22)"/><circle cx="34" cy="18" r="2" fill="rgba(120,140,170,.25)"/></svg></button>`;
}

const hm = (ms) => (ms ? klokke(ms, D.tz, { hour: '2-digit', minute: '2-digit' }) : '–');
const brøkDøgn = (ms) => { if (!ms) return null; const [t, m] = klokke(ms, D.tz, { hour: '2-digit', minute: '2-digit' }).split(':').map(Number); return (t * 60 + m) / 1440; };
function solFlis() {
  const t = D.iDag, nå = Date.now(), førNed = t.ned && nå < t.ned && (!t.opp || nå > t.opp);
  const etikett = t.soltilstand === 'mørketid' ? 'MØRKETID' : t.soltilstand === 'midnattssol' ? 'MIDNATTSSOL' : førNed ? 'SOLNEDGANG' : 'SOLOPPGANG';
  const stor = t.soltilstand === 'mørketid' ? 'Ingen sol' : t.soltilstand === 'midnattssol' ? 'Hele døgnet' : hm(førNed ? t.ned : t.opp);
  const df = brøkDøgn(nå), o = brøkDøgn(t.opp) ?? (t.soltilstand === 'midnattssol' ? 0 : 0.5), s = brøkDøgn(t.ned) ?? (t.soltilstand === 'midnattssol' ? 1 : 0.5);
  const solY = (f) => (f >= o && f <= s && s > o ? 25 - 22 * Math.sin(((f - o) / (s - o)) * Math.PI) : 25 + 12 * Math.sin(Math.min(1, (f < o ? o - f : f - s) / Math.max(0.05, 1 - (s - o))) * Math.PI / 2));
  const kurve = Array.from({ length: 49 }, (_, i) => `${i ? 'L' : 'M'}${(i / 48 * 120).toFixed(1)} ${solY(i / 48).toFixed(1)}`).join(' ');
  const under = t.soltilstand === 'mørketid' ? 'Sola er under horisonten hele dagen.' : t.soltilstand === 'midnattssol' ? 'Sola går ikke ned i dag.' : førNed ? `Soloppgang: ${hm(t.opp)}` : `Solnedgang: ${hm(t.ned)}`;
  return `<button class="vs-kort vs-flis vs-sol" data-v="mål" data-k="sol"><div class="vs-tt pad">${tIco(P.sol)}${etikett}</div><b class="vs-stor pad">${stor}</b>
    <svg viewBox="0 0 120 50" preserveAspectRatio="none" class="vs-solk" aria-hidden="true"><line x1="0" y1="25" x2="120" y2="25" stroke="rgba(255,255,255,.45)" stroke-width="1"/><path d="${kurve}" fill="none" stroke="rgba(255,255,255,.55)" stroke-width="2.2"/><circle cx="${(df * 120).toFixed(1)}" cy="${solY(df).toFixed(1)}" r="4.5" fill="#fff"/></svg>
    <span class="vs-sm pad">${under}</span></button>`;
}
const uvNivå = (x) => (x < 3 ? 'Lav' : x < 6 ? 'Moderat' : x < 8 ? 'Høy' : x < 11 ? 'Svært høy' : 'Ekstrem');
function uvFlis() {
  const uv = D.nå.uv ?? D.dager[0]?.uvMaks ?? null;
  return `<button class="vs-kort vs-flis" data-v="mål" data-k="uv"><div class="vs-tt">${tIco(P.uv)}UV-INDEKS</div><b class="vs-stor" style="line-height:1">${uv === null ? '–' : Math.round(uv)}</b><b class="vs-mid">${uv === null ? '–' : uvNivå(uv)}</b>
    <span class="vs-uvb"><em style="left:${Math.min(100, ((uv ?? 0) / 11) * 100).toFixed(0)}%"></em></span><span class="vs-sm">${uv !== null && uv >= 3 ? 'Bruk solkrem midt på dagen.' : 'Lav resten av dagen.'}</span></button>`;
}
function følesFlis() {
  const n = D.nå, fd = n.følesSom !== null && n.temp !== null ? Math.round(n.følesSom - n.temp) : 0;
  return `<button class="vs-kort vs-flis" data-v="mål" data-k="føles"><div class="vs-tt">${tIco(P.temp)}FØLES SOM</div><b class="vs-stor">${deg(n.følesSom)}</b><span class="vs-sm bunn">${fd <= -2 ? 'Vinden gjør at det føles kaldere.' : fd >= 2 ? 'Fuktigheten gjør at det føles varmere.' : 'Ligner den faktiske temperaturen.'}</span></button>`;
}
function igårFlis() {
  const yh = D.iGår?.tmaks ?? null, th = D.iDag.tmaks, diff = yh !== null && th !== null ? Math.round(th - yh) : null;
  return `<button class="vs-kort vs-flis" data-v="mål" data-k="igår"><div class="vs-tt">${tIco(P.igår)}MOT I GÅR</div><b class="vs-stor">${diff === null ? '–' : `${diff > 0 ? '+' : diff < 0 ? '−' : ''}${Math.abs(diff)}°`}</b><b class="vs-sm b">${diff === null ? 'Ingen data for i går' : diff > 0 ? 'Varmere enn i går' : diff < 0 ? 'Kaldere enn i går' : 'Likt som i går'}</b>
    <div class="vs-yd"><span>I dag</span><span>H:${deg(th)}</span><span>I går</span><span>H:${deg(yh)}</span></div></button>`;
}
function nedbørFlis() {
  const ps = D.iDag.nedbør ?? 0, nr = D.nesteNedbør;
  const iDag = nr && klokke(nr.tid, D.tz, { year: 'numeric', month: '2-digit', day: '2-digit' }) === klokke(Date.now(), D.tz, { year: 'numeric', month: '2-digit', day: '2-digit' });
  const når = nr ? `${iDag ? 'rundt' : WDL[new Date(nr.tid).getDay()].slice(0, 3)} ${hm(nr.tid)}` : '';
  return `<button class="vs-kort vs-flis" data-v="mål" data-k="nedbør"><div class="vs-tt">${tIco(P.dråpe, true)}NEDBØR</div><b class="vs-stor">${f1(ps)} mm</b><b class="vs-mid">I dag</b>
    <span class="vs-sm bunn">${nr ? `${f1(nr.mm)} mm ventet ${når}.` : 'Ingen nedbør ventet de neste dagene.'}</span></button>`;
}
function siktFlis() {
  const vk = D.nå.sikt;
  return `<button class="vs-kort vs-flis" data-v="mål" data-k="sikt"><div class="vs-tt">${tIco(P.øye)}SIKT</div><b class="vs-stor">${vk === null || vk === undefined ? '–' : `${Math.round(vk)} km`}</b><span class="vs-sm bunn">${vk === null || vk === undefined ? '' : vk >= 10 ? 'Helt klar sikt akkurat nå.' : vk >= 4 ? 'Litt dis.' : 'Dårlig sikt.'}</span></button>`;
}
function fuktFlis() {
  const n = D.nå;
  return `<button class="vs-kort vs-flis" data-v="mål" data-k="fukt"><div class="vs-tt">${tIco(P.fukt)}LUFTFUKTIGHET</div><b class="vs-stor">${n.fukt !== null && n.fukt !== undefined ? Math.round(n.fukt) : '–'} %</b><span class="vs-sm bunn">Duggpunktet er ${deg(n.duggpunkt)} akkurat nå.</span></button>`;
}
function trykkFlis() {
  const pr = D.nå.trykk, rot = pr !== null && pr !== undefined ? Math.max(-135, Math.min(135, ((pr - 1013) / 50) * 135)) : 0, tr = D.nå.trykkTrend;
  return `<button class="vs-kort vs-flis" data-v="mål" data-k="trykk"><div class="vs-tt">${tIco(P.trykk)}LUFTTRYKK</div>
    <svg viewBox="0 0 100 86" class="vs-trykk" aria-hidden="true"><circle cx="50" cy="50" r="38" fill="none" stroke="rgba(255,255,255,.35)" stroke-width="8" stroke-dasharray="0.9 2.4" transform="rotate(135 50 50)"/><g transform="rotate(${rot.toFixed(0)} 50 50)"><line x1="50" y1="9" x2="50" y2="20" stroke="#fff" stroke-width="3" stroke-linecap="round"/></g>
      <text x="50" y="40" fill="#fff" font-size="12" font-weight="700" text-anchor="middle">${tr === 'stiger' ? '↑' : tr === 'synker' ? '↓' : '→'}</text><text x="50" y="56" fill="#fff" font-size="15" font-weight="700" text-anchor="middle">${pr !== null && pr !== undefined ? Math.round(pr) : '–'}</text><text x="50" y="66" fill="#fff" font-size="8" font-weight="600" text-anchor="middle">hPa</text><text x="26" y="84" fill="#fff" font-size="8" font-weight="600" text-anchor="middle">Lavt</text><text x="74" y="84" fill="#fff" font-size="8" font-weight="600" text-anchor="middle">Høyt</text></svg></button>`;
}

// ── Farevarsler fra MET (samme som øverst på siden i appen) ─────────────────────────────────────
const FARE = { gult: '#F2CF4B', oransje: '#F2954B', rødt: '#EB5757' };
const fareNivå = (n) => (n === 'rødt' ? 'Rødt' : n === 'oransje' ? 'Oransje' : 'Gult');
const aktiveFarer = () => (D.farevarsler || []).filter((f) => !f.til || f.til > Date.now());
const fareTid = (ms) => klokke(ms, D.tz, { weekday: 'short', hour: '2-digit', minute: '2-digit' });
const farePeriode = (f) => (f.fra && f.fra > Date.now() ? `Fra ${fareTid(f.fra)}` : f.til ? `Til ${fareTid(f.til)}` : '');
const TREKANT = 'M12 3l10 18H2zM12 10v5M12 18h.01';
function fareKort() {
  const v = aktiveFarer();
  if (D.farestatus === 'ok' && !v.length) return '';
  const tid = D.fareHentet ? ' Sist hentet ' + fareTid(D.fareHentet) + '.' : '';
  const status = D.farestatus === 'ok' ? '' : `<div class="vs-kort vs-pad" role="status">Farevarsler kunne ikke bekreftes.${esc(tid)}</div>`;
  if (!v.length) return status;
  const rader = v.slice(0, 3).map((f, i) => `<button type="button" class="vs-fr${i ? ' bt' : ''}" data-v="fare" data-k="${esc(f.id)}"><span class="vs-fi" style="background:${FARE[f.nivå] || FARE.gult}">${tIco(TREKANT, false, 17)}</span>
    <span class="vs-vokse" style="min-width:0"><b>${esc(f.tittel)}</b><small>${esc([farePeriode(f), f.område].filter(Boolean).join(' · '))}</small></span><span class="vs-chv">›</span></button>`).join('');
  return status + `<section class="vs-kort vs-fare" style="--fare:${FARE[v[0].nivå] || FARE.gult}"><div class="vs-tt">${tIco(TREKANT)}FAREVARSEL${v.length > 1 ? 'ER' : ''}</div>${rader}
    ${v.length > 3 ? `<button type="button" class="vs-fmer" data-v="fare" data-k="${esc(v[3].id)}">${v.length - 3} farevarsler til ›</button>` : ''}</section>`;
}
function fareArk() {
  const v = aktiveFarer(), f = v.find((x) => x.id === VS.fare) || (D.farevarsler || []).find((x) => x.id === VS.fare);
  if (!f) return '';
  const farge = FARE[f.nivå] || FARE.gult;
  const rad = (a, b) => (b ? `<div class="vs-r bt"><span>${a}</span><span>${esc(b)}</span></div>` : '');
  const boks = (t, x) => (x ? `<div class="vs-boks"><b>${t}</b><span>${esc(x)}</span></div>` : '');
  const andre = v.length > 1 ? `<div class="vs-g vs-fan">${v.map((x) => `<button type="button" data-v="fare" data-k="${esc(x.id)}" aria-pressed="${x.id === f.id}">${esc(x.tittel)}</button>`).join('')}</div>` : '';
  return ark(`${arkTopp('Farevarsel', 'flukk')}${andre}
    <div class="vs-fhode"><span class="vs-fi stor" style="background:${farge}">${tIco(TREKANT, false, 26)}</span><span><small style="color:${farge}">${fareNivå(f.nivå).toUpperCase()} NIVÅ</small><b>${esc(f.tittel)}</b></span></div>
    <div class="vs-boks">${rad('Når', [f.fra ? fareTid(f.fra) : '', f.til ? fareTid(f.til) : ''].filter(Boolean).join(' – '))}${rad('Område', f.område)}</div>
    ${boks('Hva som ventes', f.beskrivelse)}${boks('Mulige konsekvenser', f.konsekvens)}${boks('Råd', f.råd)}
    <p class="vs-fkilde">Farevarsler fra MET Norway (CC BY 4.0). Følg alltid råd fra myndighetene.</p>`, f.tittel, 'flukk');
}

// ── Nedbør den neste timen (MET Nowcast): bare når det regner eller snør nå, eller nedbør er på vei ────────
const NC_GRENSE = 0.1;
function nowcastKort() {
  const n = NC, p = n?.punkter || [];
  if (!n || n.dekning === false || !p.some((x) => x.mm >= NC_GRENSE)) return '';
  const snø = (D.nå.temp ?? 5) <= 0.5, ord = snø ? 'Snø' : 'Regn', bestemt = snø ? 'Snøen' : 'Regnet';
  const våt = p.map((x) => x.mm >= NC_GRENSE), opphold = våt.indexOf(false);
  const tittel = !våt[0] ? `${ord} på vei` : opphold < 0 ? `${ord} den neste timen` : våt.slice(opphold).includes(true) ? 'Kort opphold' : `${bestemt} gir seg`;
  return `<section class="vs-kort vs-nowcast"><div class="vs-tt">${tIco(P.dråpe, true)}NEDBØR DEN NESTE TIMEN</div><b class="vs-nct">${tittel}</b><p class="nowcast-tekst">${esc(n.tekst)}</p>
    ${nowcastGraf(p, { nå: Date.now(), bredde: 520 })}<span class="vs-sm">Fra radaren til MET Norway</span></section>`;
}

// ── Luftkvalitet (MET, indeks 1–5) ──────────────────────────────────────────────────────────────
const LF = ['#3dc173', '#e0d23a', '#efa23a', '#e85a44', '#9b3fc0'];
const luftNivå = (a) => (a < 2 ? 'Lav' : a < 3 ? 'Moderat' : a < 4 ? 'Høy' : 'Svært høy');
const luftFarge = (a) => LF[a < 2 ? 0 : a < 3 ? 1 : a < 4 ? 2 : a < 5 ? 3 : 4];
const luftAndel = (a) => Math.max(0, Math.min(1, (a - 1) / 4));
const luftHelse = (a) => (a < 2 ? 'Lufta er god. Du kan være ute som vanlig.'
  : a < 3 ? 'De fleste merker ingenting. Noen med astma, hjerte- eller lungesykdom kan merke det, særlig nær trafikk.'
  : a < 4 ? 'Har du astma, hjerte- eller lungesykdom, bør du unngå hard trening ute og lange turer langs trafikkerte veier. Andre kan kjenne det i halsen.'
  : 'Alle bør begrense tid ute nær trafikk. Har du astma, hjerte- eller lungesykdom, bør du helst holde deg inne.');
function luftUtsikt() {
  const na = LUFT.nå.aqi, n = luftNivå(na), senere = (LUFT.neste || []).filter((t) => t.tid > Date.now() && t.aqi !== null);
  const skifte = senere.find((t) => luftNivå(t.aqi) !== n && t.aqi > na) || senere.find((t) => luftNivå(t.aqi) !== n);
  return skifte ? `Blir ${luftNivå(skifte.aqi).toLowerCase()} rundt kl. ${klokke(skifte.tid, D.tz, { hour: '2-digit' })}.` : `Holder seg ${n.toLowerCase()} det neste døgnet.`;
}
const luftStripe = (a) => `<span class="vs-lstripe" style="background:linear-gradient(90deg,${LF.join(',')})"><i style="left:${(luftAndel(a) * 100).toFixed(1)}%"></i></span>`;
function luftFlis() {
  if (!LUFT?.nå || LUFT.nå.aqi === null || LUFT.nå.aqi === undefined) return '';
  const a = LUFT.nå.aqi;
  return `<button class="vs-kort vs-flis vs-luft" data-v="luft"><div class="vs-tt">${tIco(P.fukt)}LUFTKVALITET</div><b class="vs-stor">${f1(a)}</b><b class="vs-mid">${luftNivå(a)}</b>
    ${luftStripe(a)}<span class="vs-sm bunn">${esc(luftUtsikt())}</span></button>`;
}
function luftArk() {
  const a = LUFT.nå.aqi, t = (LUFT.neste || []).filter((x) => x.aqi !== null).slice(0, 24);
  const W = 300, H = 120, bw = W / Math.max(1, t.length);
  const stolper = t.map((x, i) => { const h = Math.max(3, luftAndel(x.aqi) * (H - 10) + 6); return `<rect x="${(i * bw + 1).toFixed(1)}" y="${(H - h).toFixed(1)}" width="${Math.max(2, bw - 2).toFixed(1)}" height="${h.toFixed(1)}" rx="2" fill="${luftFarge(x.aqi)}"/>`; }).join('');
  const xt = t.map((x, i) => (i % 6 === 0 ? `<text x="${(i * bw + 1).toFixed(1)}" y="${H + 16}" fill="#9aa0aa" font-size="11" font-weight="600">${i ? klokke(x.tid, D.tz, { hour: '2-digit' }) : 'Nå'}</text>` : '')).join('');
  const µ = (x) => (x === null || x === undefined ? '–' : `${f1(x)} µg/m³`);
  const stoff = [['PM2,5', 'Svevestøv, fint', LUFT.nå.pm25], ['PM10', 'Svevestøv', LUFT.nå.pm10], ['NO₂', 'Nitrogendioksid', LUFT.nå.no2], ['O₃', 'Ozon', LUFT.nå.o3]];
  return ark(`${arkTopp('Luftkvalitet', 'llukk')}
    <div class="vs-big"><b>${f1(a)} <span style="color:${luftFarge(a)};font-size:22px;opacity:1">${luftNivå(a)}</span></b><span>${esc(luftUtsikt())}</span></div>${luftStripe(a)}
    ${t.length ? `<div class="vs-graf"><svg viewBox="0 0 ${W} ${H + 22}" aria-label="Luftkvaliteten det neste døgnet">${stolper}${xt}</svg></div>` : ''}
    <div class="vs-boks"><b>Helse</b><span>${esc(luftHelse(a))}</span></div>
    <div class="vs-boks"><b>Stoffene</b>${stoff.map(([k, n, v], i) => `<div class="vs-r${i ? ' bt' : ''}"><span><b>${k}</b> ${n}</span><span>${µ(v)}</span></div>`).join('')}</div>
    <p class="vs-fkilde">${LUFT.stasjon ? `Beregnet for ${esc(LUFT.stasjon)}. ` : ''}Luftkvalitetsvarsel fra MET Norway (CC BY 4.0).</p>`, 'Luftkvalitet', 'llukk');
}

// ── Glimt · ukas vær: tre egne figurer (enkle former, tegnet for Torden) ──────────────────────────────
export function figur(id, str = 54) {
  const s = `width="${str}" height="${str}" viewBox="0 0 60 60" aria-hidden="true"`;
  if (id === 'ugle') return `<svg ${s}><ellipse cx="30" cy="34" rx="19" ry="21" fill="#8b6f4e"/><path d="M13 18l6 7M47 18l-6 7" stroke="#8b6f4e" stroke-width="6" stroke-linecap="round"/><ellipse cx="30" cy="40" rx="11" ry="12" fill="#c9ad86"/><circle cx="22" cy="28" r="7.5" fill="#fff"/><circle cx="38" cy="28" r="7.5" fill="#fff"/><circle cx="22" cy="28" r="3.4" fill="#1d1d20"/><circle cx="38" cy="28" r="3.4" fill="#1d1d20"/><path d="M27 35l3 4 3-4z" fill="#f0c46a"/><circle cx="22" cy="28" r="9" fill="none" stroke="#f0c46a" stroke-width="1.6"/><circle cx="38" cy="28" r="9" fill="none" stroke="#f0c46a" stroke-width="1.6"/><path d="M31 28h-2" stroke="#f0c46a" stroke-width="1.6"/></svg>`;
  if (id === 'spire') return `<svg ${s}><path d="M30 52V30" stroke="#5fb36b" stroke-width="4" stroke-linecap="round"/><path d="M30 34c-11 0-17-7-17-15 9 0 17 5 17 15z" fill="#79cf7f"/><path d="M30 30c0-10 7-17 17-17 0 10-7 17-17 17z" fill="#5fb36b"/><ellipse cx="30" cy="53" rx="15" ry="4" fill="#7a5a3c"/><circle cx="24" cy="24" r="1.6" fill="#1d1d20"/><circle cx="20" cy="23" r="1.6" fill="#1d1d20"/><path d="M19 27q3 2.5 6 0" stroke="#1d1d20" stroke-width="1.4" fill="none" stroke-linecap="round"/></svg>`;
  return `<svg ${s}><circle cx="22" cy="34" r="12" fill="#e7ecf5"/><circle cx="34" cy="27" r="15" fill="#f4f7fc"/><circle cx="44" cy="36" r="10" fill="#e7ecf5"/><rect x="14" y="34" width="38" height="12" rx="6" fill="#f4f7fc"/><path d="M27 31q2 2 4 0M37 31q2 2 4 0" stroke="#1d1d20" stroke-width="1.6" fill="none" stroke-linecap="round"/><path d="M31 37q3 2.4 6 0" stroke="#1d1d20" stroke-width="1.5" fill="none" stroke-linecap="round"/><circle cx="26" cy="36" r="2" fill="#f6b8b8" opacity=".7"/><circle cx="42" cy="36" r="2" fill="#f6b8b8" opacity=".7"/></svg>`;
}
function ukeKort() {
  const U = D.uke, f = U.figurer.find((x) => x.id === VS.figur) || U.figurer[0], V = U[f.id];
  return `<section class="vs-kort vs-wk"><div class="vs-wkh"><span class="vs-wkt"><span class="vs-ring"><span></span></span>GLIMT · UKAS VÆR</span><div class="vs-wkp" role="group" aria-label="Figur">${U.figurer.map((x) => `<button data-v="figur" data-k="${x.id}" aria-pressed="${f.id === x.id}">${x.navn}</button>`).join('')}</div></div>
    <div class="vs-wkb"><span class="vs-wkf">${figur(f.id)}</span><span class="vs-wkx"><b>${esc(f.navn)} · ${esc(f.om)}</b><span>${esc(V.tekst)}</span></span></div>
    <div class="vs-wks">${V.tall.map(([a, b, c]) => `<div><small>${esc(a)}</small><b>${esc(b)}</b><span>${esc(c)}</span></div>`).join('')}</div>
    <div class="vs-wkr">${V.rader.map(([a, b]) => `<div><span>${esc(a)}</span><b>${esc(b)}</b></div>`).join('')}</div>
    <span class="vs-sm" style="opacity:.6">Regnet ut på serveren fra varselet og forrige uke (Open-Meteo).</span></section>`;
}

function knapper() {
  return `<nav class="vs-bunn" aria-label="Vær"><button class="vs-rund" data-v="kart" aria-label="Værkart" title="Værkart">${tIco(P.kart, false, 24)}</button><span class="vs-vokse"></span>
    <button class="vs-rund" data-v="steder" aria-label="Steder" title="Steder og søk"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg></button></nav>`;
}

// ── ark ─────────────────────────────────────────────────────────────────────
const arkTopp = (tittel, lukk) => `<div class="vs-arktopp"><span></span><b>${esc(tittel)}</b><button type="button" class="vs-x" data-v="${lukk}" aria-label="Lukk">${KRYSS}</button></div>`;
const ark = (innhold, etikett, lukk, klasse = '') => `<div class="vs-arkbak" data-v="${lukk}"></div><div class="vs-ark ${klasse}" role="dialog" aria-modal="true" aria-label="${esc(etikett)}"><div class="vs-rull">${innhold}</div></div>`;
const dagVelger = (valgt, handling) => `<div class="vs-dv">${D.dager.slice(0, 7).map((x, k) => { const t = datoDel(x.dato); return `<button data-v="${handling}" data-i="${k}" aria-pressed="${k === valgt}"><span>${WL[t.getUTCDay()]}</span><b>${t.getUTCDate()}</b></button>`; }).join('')}</div>`;
const langDato = (dato) => { const t = datoDel(dato); return `${WDL[t.getUTCDay()].replace(/^./, (c) => c.toUpperCase())} ${t.getUTCDate()}. ${MON[t.getUTCMonth()]} ${t.getUTCFullYear()}`; };

/** «Forhold»-arket: temperaturen gjennom dagen, faktisk eller føles som, og sjansen for nedbør. */
function forholdArk() {
  const dager = D.dager.slice(0, 7), i = Math.min(VS.ark, dager.length - 1), d = dager[i], timer = d.timer, iDag = i === 0, nåT = D.timer[0]?.time ?? 0;
  const val = (x) => (VS.føles && x.følesSom !== null ? x.følesSom : x.temp);
  const verdier = timer.map(val).filter((v) => v !== null);
  if (!verdier.length) return ark(`${arkTopp('Forhold', 'lukk')}<p class="vs-sm">Ingen timeverdier for denne dagen.</p>`, 'Forhold', 'lukk');
  const mn = Math.floor(Math.min(...verdier) - 1), mx = Math.ceil(Math.max(...verdier) + 1), sp = Math.max(1, mx - mn);
  const X = (t) => (t / 23) * 300, Y = (v) => 10 + (1 - (v - mn) / sp) * 150;
  const pts = timer.map((x) => [X(x.time), Y(val(x) ?? mn)]);
  const linje = (a) => a.map(([x, y], k) => `${k ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
  const før = iDag ? pts.filter((_, k) => timer[k].time <= nåT) : [], etter = iDag ? pts.filter((_, k) => timer[k].time >= nåT) : pts;
  const flate = `${linje(pts)} L${pts[pts.length - 1][0].toFixed(1)} 170 L${pts[0][0].toFixed(1)} 170 Z`;
  const vv = timer.map(val), hiI = vv.indexOf(Math.max(...verdier)), loI = vv.indexOf(Math.min(...verdier));
  const merker = [[hiI, 'H'], [loI, 'L']].filter(([k]) => pts[k]).map(([k, t]) => `<circle cx="${pts[k][0].toFixed(1)}" cy="${pts[k][1].toFixed(1)}" r="4.5" fill="#fff" stroke="#17191e" stroke-width="2.5"/><text x="${pts[k][0].toFixed(1)}" y="${(pts[k][1] + (t === 'H' ? -10 : 18)).toFixed(1)}" fill="#c7ccd4" font-size="12" font-weight="700" text-anchor="middle">${t}</text>`).join('');
  const rutenett = [0, 1, 2, 3].map((g) => { const v = Math.round(mx - (sp * g) / 3), y = Y(v); return `<line x1="0" y1="${y.toFixed(1)}" x2="300" y2="${y.toFixed(1)}" stroke="#2c3038" stroke-width="1"/><text x="306" y="${(y + 4).toFixed(1)}" fill="#9aa0aa" font-size="11" font-weight="600">${v}°</text>`; }).join('');
  const ikoner = Array.from({ length: 12 }, (_, k) => timer.find((x) => x.time === k * 2) ?? timer[k * 2]).map((x) => `<span>${sym(x?.symbol, 20)}</span>`).join('');
  const pp = timer.map((x) => Math.round(x.sjanse ?? 0));
  const nåLinje = iDag ? `<line x1="${X(nåT).toFixed(1)}" y1="0" x2="${X(nåT).toFixed(1)}" y2="170" stroke="#9aa0aa" stroke-width="1" stroke-dasharray="3 3"/>` : '';
  return ark(`${arkTopp('Forhold', 'lukk')}${dagVelger(i, 'dag')}<div class="vs-ad">${langDato(d.dato)}</div>
    <div class="vs-anå"><div><div class="vs-rad"><b>${deg(iDag ? D.nå.temp : d.tmaks)}</b>${sym(iDag ? D.nå.symbol : dagKode(d.symbol), 34)}</div><span>H:${deg(d.tmaks)} L:${deg(d.tmin)}</span></div><span class="vs-sm">${esc(iDag ? D.nå.tekst : d.tekst)}</span></div>
    <div class="vs-graf"><div class="vs-gik">${ikoner}</div><svg viewBox="0 0 336 196" aria-label="Temperatur gjennom dagen"><defs><linearGradient id="vsA" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5ec8d8" stop-opacity=".55"/><stop offset="1" stop-color="#2b6ea8" stop-opacity=".35"/></linearGradient></defs>
      ${rutenett}<path d="${flate}" fill="url(#vsA)"/>${før.length > 1 ? `<path d="${linje(før)}" fill="none" stroke="#5ec8d8" stroke-width="3" stroke-dasharray="6 5" stroke-linecap="round"/>` : ''}<path d="${linje(etter)}" fill="none" stroke="#5ec8d8" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>${nåLinje}${merker}
      ${[0, 6, 12, 18].map((t) => `<text x="${X(t).toFixed(1)}" y="188" fill="#9aa0aa" font-size="12" font-weight="600">${String(t).padStart(2, '0')}</text>`).join('')}</svg></div>
    <div class="vs-seg"><button data-v="føles" data-k="0" aria-pressed="${!VS.føles}">Faktisk</button><button data-v="føles" data-k="1" aria-pressed="${VS.føles}">Føles som</button></div>
    <b class="vs-ah">Sjanse for nedbør</b>
    <div class="vs-ppb">${pp.map((v, k) => `<span title="${String(timer[k].time).padStart(2, '0')}: ${v} %"><i style="height:${Math.max(2, v)}%"></i></span>`).join('')}</div>
    <div class="vs-ppx"><span>00</span><span>06</span><span>12</span><span>18</span></div>
    <span class="vs-sm" style="opacity:.75">Høyeste sjanse ${iDag ? 'i dag' : 'denne dagen'}: ${Math.max(0, ...pp)} %.</span>`, 'Forhold', 'lukk');
}

// Detaljarkene for kortene: én dag om gangen med graf, tall og en kort forklaring.
const MÅL = {
  uv: { t: 'UV-indeks', ty: 'søyle', k: (x) => x.uv, nå: (n) => n.uv, farge: (x) => (x < 3 ? '#6fdc8c' : x < 6 ? '#ffd34d' : x < 8 ? '#ff9a3d' : x < 11 ? '#f2555a' : '#b36bff'), fmt: (x) => String(Math.round(x)), nivå: uvNivå, min: 0, maksF: 11,
    om: 'UV-indeksen måler styrken på solens ultrafiolette stråling. Fra 3 og oppover bør du bruke solkrem, solbriller og skygge midt på dagen. Verdien er beregnet for skyfri himmel.',
    skala: [['0–2', 'Lav', '#6fdc8c'], ['3–5', 'Moderat', '#ffd34d'], ['6–7', 'Høy', '#ff9a3d'], ['8–10', 'Svært høy', '#f2555a'], ['11+', 'Ekstrem', '#b36bff']] },
  føles: { t: 'Føles som', ty: 'linje', k: (x) => x.følesSom, nå: (n) => n.følesSom, k2: (x) => x.temp, l2: 'Faktisk', fmt: (x) => deg(x), om: '«Føles som» tar med vindens nedkjølende effekt (vindavkjøling) og luftfuktighet. Kald vind gjør at det føles kaldere enn termometeret viser.' },
  igår: { t: 'Mot i går', ty: 'linje', k: (x) => x.temp, nå: (n) => n.temp, forrige: true, l2: 'Dagen før', fmt: (x) => deg(x), om: 'Sammenligner temperaturen time for time med dagen før. Den stiplede linjen er dagen før.' },
  nedbør: { t: 'Nedbør', ty: 'søyle', k: (x) => x.nedbør ?? 0, nå: (n) => n.nedbør, farge: () => '#5ec8f2', fmt: (x) => `${f1(x)} mm`, sjanse: true, min: 0, maksF: 2, om: 'Viser forventet nedbørsmengde per time i millimeter. Under 0,5 mm per time er lett regn, over 4 mm er kraftig regn. Prosenten er sannsynligheten for nedbør.' },
  sikt: { t: 'Sikt', ty: 'linje', k: (x) => x.sikt, nå: (n) => n.sikt, fmt: (x) => `${x >= 10 ? Math.round(x) : f1(x)} km`, min: 0, om: 'Sikt er hvor langt du kan se tydelig. Tåke, dis, nedbør og forurensning reduserer sikten. Over 10 km regnes som god sikt.' },
  fukt: { t: 'Luftfuktighet', ty: 'linje', k: (x) => x.fukt, nå: (n) => n.fukt, fmt: (x) => `${Math.round(x)} %`, min: 0, maks: 100, om: 'Relativ luftfuktighet er hvor mye vanndamp luften inneholder, sammenlignet med det maksimale ved samme temperatur. Duggpunktet er temperaturen der dugg eller tåke dannes.' },
  trykk: { t: 'Lufttrykk', ty: 'linje', k: (x) => x.trykk, nå: (n) => n.trykk, fmt: (x) => `${Math.round(x).toLocaleString('nb-NO')} hPa`, om: 'Lufttrykket er redusert til havnivå. Stigende trykk betyr ofte bedre vær, synkende trykk kan bety at lavtrykk og nedbør er på vei. Normalt er cirka 1013 hPa.' },
  vind: { t: 'Vind', ty: 'linje', k: (x) => x.vind, nå: (n) => n.vind, k2: (x) => x.kast, l2: 'Vindkast', fmt: (x) => `${f1(x)} m/s`, min: 0, om: 'Gjennomsnittlig vind i 10 meters høyde. Vindkast er de sterkeste kortvarige vindstøtene. Over 10,8 m/s er liten kuling, over 20,8 m/s er sterk kuling.' },
  sol: { t: 'Sol', ty: 'liste', om: 'Soloppgang og solnedgang for valgt sted. Dagslengden er tiden mellom soloppgang og solnedgang.' },
  måne: { t: 'Månen', ty: 'liste', om: 'Månefasen gjentas hver 29,5 dag. Belyst andel er hvor stor del av månen som er opplyst sett fra jorda.' },
};
const dagslengde = (min) => (min === null || min === undefined ? '–' : `${Math.floor(min / 60)} t ${min % 60} min`);
function målArk() {
  const K = VS.mål, M = MÅL[K];
  if (!M) return '';
  const dager = D.dager.slice(0, 7), di = Math.min(VS.mDag, dager.length - 1), d = dager[di], iDag = di === 0, nåT = D.timer[0]?.time ?? 12;
  let kropp = '', stor = '–', under = '';
  if (M.ty === 'liste') {
    const rader = dager.map((x, i) => {
      const n = i ? WD[ukedag(x.dato)] : 'I dag';
      if (K === 'sol') return [n, x.soltilstand === 'mørketid' ? 'Mørketid' : x.soltilstand === 'midnattssol' ? 'Midnattssol' : `↑ ${hm(x.opp)}`, x.soltilstand === 'vanlig' ? `↓ ${hm(x.ned)}` : '', dagslengde(x.dagslengde), i];
      return [n, x.måne.navn, `${x.måne.belyst} %`, '', i];
    });
    if (K === 'sol') { stor = d.soltilstand === 'vanlig' ? `${hm(d.opp)} – ${hm(d.ned)}` : d.soltilstand === 'mørketid' ? 'Mørketid' : 'Midnattssol'; under = `Dagslengde ${dagslengde(d.dagslengde)}`; }
    else { stor = rader[di][1]; under = `Belyst ${rader[di][2]}`; }
    kropp = `<div class="vs-liste">${rader.map(([a, b, c, e, i]) => `<button data-v="mdag" data-i="${i}" class="${i === di ? 'på' : ''}"><b>${esc(a)}</b><span>${esc(b)}</span><span style="color:#bfe6ff">${esc(c)}</span><span class="vs-e">${esc(e)}</span></button>`).join('')}</div>`;
  } else {
    const v = d.timer.map((x) => { const y = M.k(x); return y === null || y === undefined ? null : +y; });
    let v2 = M.k2 ? d.timer.map((x) => M.k2(x) ?? null) : null;
    if (M.forrige) v2 = (di === 0 ? (D.iGår?.timer || []) : dager[di - 1].timer).map((x) => x.temp ?? null);
    if (!v.some((x) => x !== null)) kropp = `<div class="vs-sm" style="padding:20px 0;text-align:center">Timedata for ${esc(M.t.toLowerCase())} mangler for denne dagen.</div>`;
    else {
      const pp = M.sjanse ? d.timer.map((x) => x.sjanse ?? 0) : null;
      const alle = [...v, ...(v2 || [])].filter((x) => x !== null), mn = Math.min(...alle), mx = Math.max(...alle);
      const lo = M.min !== undefined ? M.min : Math.floor(mn - (mx - mn) * 0.15 - 0.5); let hi = M.maks !== undefined ? M.maks : Math.max(lo + (M.maksF || 1), Math.ceil(mx + (mx - mn) * 0.15 + 0.5));
      if (hi - lo < 1) hi = lo + 1;
      const HT = 150, n = v.length, X = (i) => 4 + (i / Math.max(1, n - 1)) * 288, Y = (x) => 8 + (1 - (x - lo) / (hi - lo)) * HT;
      const ln = (a) => a.map((x, i) => (x === null ? '' : `${i && a[i - 1] !== null ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(x).toFixed(1)}`)).join(' ');
      const kort = (s) => s.replace(/ (hPa|mm|m\/s|km|%)$/, '');
      const rut = [0, 1, 2, 3].map((q) => { const val = lo + ((hi - lo) * q) / 3, y = Y(val); return `<line x1="0" y1="${y.toFixed(1)}" x2="300" y2="${y.toFixed(1)}" stroke="#2c3038" stroke-width="1"/><text x="306" y="${(y + 4).toFixed(1)}" fill="#9aa0aa" font-size="11" font-weight="600">${esc(kort(M.fmt(val)))}</text>`; }).join('');
      const fyllt = v.map((x) => x ?? lo), cur = fyllt[iDag ? Math.min(nåT, n - 1) : 12] ?? fyllt[0], imx = fyllt.indexOf(Math.max(...fyllt)), imn = fyllt.indexOf(Math.min(...fyllt));
      const søyler = M.ty === 'søyle' ? fyllt.map((x, i) => { const hh = Math.max(1.5, ((x - lo) / (hi - lo)) * HT); return `<rect x="${(X(i) - 4.5).toFixed(1)}" y="${(8 + HT - hh).toFixed(1)}" width="9" height="${hh.toFixed(1)}" rx="2" fill="${iDag && i < nåT ? 'rgba(255,255,255,.25)' : M.farge(x)}"/>`; }).join('') : '';
      const linjer = M.ty === 'linje' ? `<path d="${ln(v)} L${X(n - 1).toFixed(1)} ${8 + HT} L${X(0).toFixed(1)} ${8 + HT} Z" fill="rgba(94,200,242,.14)"/>${v2 ? `<path d="${ln(v2)}" fill="none" stroke="#9aa0aa" stroke-width="2" stroke-dasharray="4 4" stroke-linecap="round"/>` : ''}<path d="${ln(v)}" fill="none" stroke="#5ec8f2" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>` : '';
      const nå = iDag ? `<line x1="${X(nåT).toFixed(1)}" x2="${X(nåT).toFixed(1)}" y1="8" y2="158" stroke="rgba(255,255,255,.35)" stroke-width="1"/><circle cx="${X(nåT).toFixed(1)}" cy="${Y(cur).toFixed(1)}" r="5" fill="#fff" stroke="#17191e" stroke-width="2.5"/>` : '';
      const xt = [0, 6, 12, 18].map((t) => `<text x="${X(t).toFixed(1)}" y="176" fill="#9aa0aa" font-size="12" font-weight="600">${String(t).padStart(2, '0')}</text>`).join('');
      const ref = iDag ? cur : Math.max(...fyllt);
      stor = M.fmt(ref);
      under = `${M.nivå ? `${M.nivå(ref)} · ` : ''}${iDag ? 'Nå' : 'Høyest'} · maks ${M.fmt(fyllt[imx])} kl. ${String(imx).padStart(2, '0')}${M.ty === 'linje' ? ` · min ${M.fmt(fyllt[imn])}` : ''}${pp ? ` · ${Math.round(Math.max(...pp))} % sjanse` : ''}`;
      kropp = `<div class="vs-graf"><svg viewBox="0 0 336 182" aria-label="${esc(M.t)} gjennom dagen">${rut}${søyler}${linjer}${nå}${xt}</svg>
        ${v2 ? `<div class="vs-l2"><span><i style="background:#5ec8f2"></i>${esc(M.t)}</span><span><i class="d"></i>${esc(M.l2)}</span></div>` : ''}</div>`;
    }
  }
  const skala = M.skala ? `<div class="vs-boks"><b>Skala</b><div class="vs-scb">${M.skala.map(([, , c]) => `<span style="background:${c}"></span>`).join('')}</div><div class="vs-scl">${M.skala.map(([a, b]) => `<span><b>${a}</b>${b}</span>`).join('')}</div></div>` : '';
  return ark(`${arkTopp(M.t, 'mlukk')}${dagVelger(di, 'mdag')}<div class="vs-ad">${langDato(d.dato)}</div>
    <div class="vs-big"><b>${esc(stor)}</b><span>${esc(under)}</span></div>${kropp}${skala}<div class="vs-boks"><b>Om ${esc(M.t.toLowerCase())}</b><span>${esc(M.om)}</span></div>`, M.t, 'mlukk');
}

/** «MET mot ECMWF»: duell, enighet, forklaring, dag for dag og de neste 24 timene. */
function smlArk() {
  const topp = `<div class="vs-cmh"><span><b>MET mot ECMWF</b><span>${esc(C.S.sted.navn)}${CMP ? ` · oppdatert ${hm(CMP.oppdatert)}` : ''}</span></span><button type="button" class="vs-x" data-v="slukk" aria-label="Lukk">${KRYSS}</button></div>`;
  if (!CMP) return ark(`${topp}<div class="vs-g" style="padding:16px">${esc(CMPfeil || 'Henter ECMWF …')}</div>`, 'MET mot ECMWF', 'slukk', 'vs-cmp-ark');
  const våt = (v) => (v ?? 0) > 0.5, ws = (v) => (v === null || v === undefined ? '' : ` · ${Math.round(v)} m/s`);
  const X = CMP.dager.map((d, i) => ({ d: i === 0 ? 'I dag' : WD[ukedag(d.dato)], mH: d.met?.tmaks, mL: d.met?.tmin, eH: d.ecmwf?.tmaks, eL: d.ecmwf?.tmin, mP: d.met?.nedbør ?? 0, eP: d.ecmwf?.nedbør ?? 0, mW: d.met?.vind, eW: d.ecmwf?.vind, dT: d.avvikNøyaktig ?? 0, ok: d.enige }));
  const t0 = X[0], dd = t0.eH !== null && t0.mH !== null ? t0.eH - t0.mH : null;
  const duell = `<div class="vs-g vs-duel"><div class="vs-dy"><span class="vs-dk met"><i>M</i>MET</span><b>${deg(t0.mH)}</b><span>${f1(t0.mP)} mm${ws(t0.mW)}</span></div>
    <div class="vs-dm"><em style="${dd === null || Math.round(dd) === 0 ? '' : `color:${dd > 0 ? '#ffc79e' : '#9fe3ff'}`}">${dd === null ? '–' : Math.round(dd) === 0 ? 'likt' : `Δ ${Math.abs(Math.round(dd))}°`}</em></div>
    <div class="vs-dy r"><span class="vs-dk ec">ECMWF<i>E</i></span><b>${deg(t0.eH)}</b><span>${f1(t0.eP)} mm${ws(t0.eW)}</span></div></div>`;
  const enig = `<div class="vs-g vs-agb"><span class="vs-agh"><b>${CMP.antallEnige} av ${X.length}</b><span>dager der de er enige</span></span>
    <div class="vs-dots">${X.map((x) => `<span><i class="${x.ok ? 'ok' : 'nei'}">${x.ok ? '✓' : '≠'}</i><small>${x.d === 'I dag' ? 'I D' : x.d.slice(0, 1).toUpperCase()}</small></span>`).join('')}</div></div>`;
  const glimt = `<div class="vs-g vs-gl"><span class="vs-ring"><span>✦</span></span><span>${esc(CMP.glimt)}</span></div>`;
  const vind = X.some((x) => x.mW !== null && x.mW !== undefined && x.eW !== null && x.eW !== undefined);
  const MM = { t: ['Temp', (x) => [deg(x.mH), deg(x.eH), x.dT, 4, '°']], p: ['Nedbør', (x) => [f1(x.mP), f1(x.eP), x.mP - x.eP, 4, ' mm']], ...(vind ? { w: ['Vind', (x) => [`${Math.round(x.mW)} m/s`, `${Math.round(x.eW)} m/s`, x.mW - x.eW, 4, ' m/s']] } : {}) };
  const T = MM[VS.smlFane] ? VS.smlFane : 't';
  const rader = X.map((x, i) => {
    const [a, b, df, sk, u] = MM[T][1](x), w = Math.min(1, Math.abs(df) / sk) * 50, metMer = df > 0, åpen = VS.smlÅpen === i;
    const st = x.ok ? 'Enige' : våt(x.mP) !== våt(x.eP) && Math.abs(x.dT) >= 2 ? 'Uenige om nedbør og temperatur' : våt(x.mP) !== våt(x.eP) ? 'Uenige om nedbør' : 'Uenige om temperatur';
    const dft = Math.abs(df) < 0.05 || (u === '°' && Math.round(Math.abs(df)) === 0) || (u !== '°' && f1(Math.abs(df)) === '0') ? '' : `${u === '°' ? Math.abs(Math.round(df)) : f1(Math.abs(df))}${u === '°' ? '°' : u}`;
    return `<div class="vs-lr"><button type="button" class="vs-lb" data-v="srad" data-i="${i}" aria-expanded="${åpen}"><b>${esc(x.d)}</b><span class="n">${esc(a)}</span><span class="vs-sbar"><i></i><em></em><s style="left:${metMer ? 50 - w : 50}%;width:${Math.max(w, df ? 1.5 : 0)}%;background:${metMer ? '#7fd6f5' : '#ffb27a'}"></s><u style="color:${!dft ? 'transparent' : metMer ? '#9fe3ff' : '#ffc79e'}">${dft}</u></span><span class="n l">${esc(b)}</span><span class="vs-chv" style="transform:rotate(${åpen ? 90 : 0}deg)">›</span></button>
      ${åpen ? `<div class="vs-lx"><span style="color:${x.ok ? '#8ff0b0' : '#ffb3a6'}">${st}</span><div><span class="met"><small>MET</small><b>${deg(x.mH)} / ${deg(x.mL)}</b><span>${f1(x.mP)} mm${ws(x.mW)}</span></span><span class="ec"><small>ECMWF</small><b>${deg(x.eH)} / ${deg(x.eL)}</b><span>${f1(x.eP)} mm${ws(x.eW)}</span></span></div></div>` : ''}</div>`;
  }).join('');
  const liste = `<div class="vs-g vs-fan">${Object.entries(MM).map(([k, [n]]) => `<button type="button" data-v="sfane" data-k="${k}" aria-pressed="${T === k}">${n}</button>`).join('')}</div>
    <div class="vs-g vs-list"><div class="vs-lh"><span></span><span class="met">MET</span><span class="mid"><span>← MET ${T === 't' ? 'varmere' : 'mer'}</span><span>ECMWF ${T === 't' ? 'varmere' : 'mer'} →</span></span><span class="ec">ECMWF</span><span></span></div>${rader}</div>`;
  // Neste 24 timer med uenighetsbånd mellom linjene.
  const tt = CMP.timer.filter((x) => x.met !== null && x.ecmwf !== null).slice(0, 24);
  let graf = '';
  if (tt.length > 1) {
    const alle = tt.flatMap((x) => [x.met, x.ecmwf]), lo = Math.floor(Math.min(...alle)) - 1, hi = Math.ceil(Math.max(...alle)) + 1, n = tt.length - 1;
    const X0 = (k) => 24 + k * (296 / n), Y = (v) => 8 + (1 - (v - lo) / Math.max(1, hi - lo)) * 112;
    const pm = tt.map((x, k) => [X0(k), Y(x.met)]), pe = tt.map((x, k) => [X0(k), Y(x.ecmwf)]);
    const ln = (p) => p.map((q, i) => `${i ? 'L' : 'M'}${q[0].toFixed(1)} ${q[1].toFixed(1)}`).join(' ');
    const bånd = `${ln(pm)} ${pe.slice().reverse().map((q) => `L${q[0].toFixed(1)} ${q[1].toFixed(1)}`).join(' ')} Z`;
    const rut = []; for (let v = Math.ceil(lo / 2) * 2; v <= hi; v += 2) rut.push(`<line x1="24" x2="320" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" stroke="rgba(255,255,255,.08)"/><text x="0" y="${(Y(v) + 3).toFixed(1)}" fill="rgba(255,255,255,.55)" font-size="9" font-weight="600">${v}°</text>`);
    const tx = tt.map((x, k) => (k % 4 ? '' : `<text x="${X0(k).toFixed(1)}" y="137" fill="rgba(255,255,255,.55)" font-size="9" font-weight="600" text-anchor="middle">${klokke(x.tid, D.tz)}</text>`)).join('');
    graf = `<div class="vs-g vs-ch2"><div class="vs-chh"><span>NESTE 24 TIMER</span><span><i style="background:#7fd6f5"></i>MET<i style="background:#ffb27a"></i>ECMWF<i class="b"></i>Avvik</span></div>
      <svg viewBox="0 0 320 140" aria-label="Temperatur neste 24 timer, MET og ECMWF">${rut.join('')}<path d="${bånd}" fill="rgba(255,255,255,.16)"/><path d="${ln(pm)}" fill="none" stroke="#7fd6f5" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/><path d="${ln(pe)}" fill="none" stroke="#ffb27a" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/><circle cx="${pm[0][0].toFixed(1)}" cy="${pm[0][1].toFixed(1)}" r="4" fill="#fff"/>${tx}</svg></div>`;
  }
  const pMax = Math.max(0.1, ...X.map((x) => Math.max(x.mP, x.eP)));
  const regn = `<div class="vs-g vs-rn"><span class="vs-chh"><span>NEDBØR · MM PER DAG</span></span><div class="vs-rg">${X.map((x) => `<div><span><i style="height:${Math.max(2, (x.mP / pMax) * 64)}px;background:#7fd6f5"></i><i style="height:${Math.max(2, (x.eP / pMax) * 64)}px;background:#ffb27a"></i></span><small>${x.d === 'I dag' ? 'I d' : x.d.slice(0, 2)}</small></div>`).join('')}</div></div>`;
  return ark(`${topp}${duell}${enig}${glimt}${liste}${graf}${regn}<span class="vs-kildeliten">MET: Locationforecast fra MET Norway. ECMWF: IFS 0,25° via Open-Meteo. Begge CC BY 4.0.</span>`, 'MET mot ECMWF', 'slukk', 'vs-cmp-ark');
}

/** Steder: søk, Min posisjon og Mine steder. */
function stederArk() {
  const S = C.S, treff = VS.treff || [];
  const harDen = (r) => S.mine.some((m) => Math.abs(m.lat - r.lat) < 0.05 && Math.abs(m.lon - r.lon) < 0.05);
  const res = treff.length ? `<div class="vs-res">${treff.map((r, i) => `<button data-v="velg" data-i="${i}"><span class="vs-vokse" style="min-width:0"><b>${esc(r.navn)}</b><small>${esc(r.beskrivelse || '')}</small></span><span style="color:${harDen(r) ? '#9aa3ae' : '#5ec8f2'}">${harDen(r) ? 'Vis' : '+ Legg til'}</span></button>`).join('')}</div>` : '';
  const på = S.sted.minPosisjon;
  const meg = `<div class="vs-pl vs-meg${på ? ' på' : ''}"><button class="vs-plin" data-v="minpos" aria-pressed="${!!på}"><span class="vs-megi" aria-hidden="true"><svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><path d="M21 3L3 10.5l7.5 2.9L13.4 21z"/></svg></span><span class="vs-vokse" style="min-width:0"><b>${esc(på ? S.sted.navn : 'Min posisjon')}</b><small>${VS.posFeil ? esc(VS.posFeil) : VS.posSøker ? 'Finner posisjonen …' : 'Min posisjon · følger telefonen'}</small></span>${på ? '<span class="vs-megk" aria-hidden="true">✓</span>' : ''}</button></div>`;
  const rader = S.mine.map((s) => `<div class="vs-pl${!på && s.id === S.sted.id ? ' på' : ''}"><button class="vs-plin" data-v="sted" data-id="${esc(s.id)}"><span class="vs-vokse" style="min-width:0"><b>${esc(s.navn)}</b><small>${esc(s.beskrivelse || '')}</small></span></button><button class="vs-slett" data-v="fjern" data-id="${esc(s.id)}" aria-label="Fjern ${esc(s.navn)}">${KRYSS}</button></div>`).join('');
  return ark(`<div class="vs-shh"><b>Steder</b><button type="button" class="vs-x" data-v="plukk" aria-label="Lukk">${KRYSS}</button></div>
    <form class="vs-q" data-vskjema><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#9aa3ae" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg><input id="vs-q" value="${esc(VS.q)}" placeholder="Søk etter by eller sted" autocomplete="off" enterkeyhint="search" aria-label="Søk etter sted"></form>
    ${VS.søker ? '<span class="vs-m">Søker …</span>' : ''}${VS.sFeil ? `<span class="vs-m">${esc(VS.sFeil)}</span>` : ''}${res}${VS.treff && !treff.length && !VS.søker && !VS.sFeil ? `<span class="vs-m">Fant ingen steder som heter «${esc(VS.q.trim())}»</span>` : ''}
    <span class="vs-lab">MINE STEDER</span>${meg}<div class="vs-pls">${rader || '<span class="vs-m">Søk etter et sted og legg det til.</span>'}</div>
    <span class="vs-m" style="line-height:1.45">Værdata fra MET Norway (api.met.no). Stedssøk via Kartverket og OpenStreetMap (Nominatim).</span>`, 'Steder', 'plukk', 'vs-steder');
}

// ── kartet: vårt eget, med lag for nedbør, temperatur, vind og skyer ──────────────────────────────
const LAG = [['nedbør', 'Nedbør'], ['temp', 'Temperatur'], ['vind', 'Vind'], ['sky', 'Skyer']];
function kartValg() {
  const k = C.S.oppstart.kart;
  return `<div class="vs-mlag"><div>${LAG.map(([id, n]) => `<button data-v="lag" data-k="${id}" aria-pressed="${VS.kartLag === id}">${n}</button>`).join('')}</div></div>
    <div class="vs-mkreditt"><a href="${esc(k.kreditering.lenke)}" target="_blank" rel="noopener">${esc(k.kreditering.tekst)}</a> · Værlag: Open-Meteo (CC BY 4.0)</div>`;
}
function kartKort() {
  return `<section class="vs-kort vs-kartkort" aria-label="Værkart">
    <div class="vs-kartboks" inert></div>
    <button class="vs-utvid" data-v="kart">⤢ Fullskjerm</button>${kartValg()}</section>`;
}
function kartVisning() {
  return `<div class="vs-kart" role="dialog" aria-modal="true" aria-label="Værkart"><div class="vs-kartboks" id="vs-kartboks"></div>
    <div class="vs-mtopp"><span class="vs-sp" aria-hidden="true"></span><b>${esc(C.S.sted.navn)}</b><button type="button" class="vs-x mørk" data-v="kartlukk" aria-label="Lukk">${KRYSS}</button></div>
    ${kartValg()}</div>`;
}
function monterKart() {
  const boks = document.getElementById('vs-kartboks');
  if (!boks) return;
  if (kartObj && kartObj.boks === boks) return;
  if (kartObj) kartObj.fjern();
  kartObj = lagVærkart(boks);
  kartObj.boks = boks;
}
function lagVærkart(boks) {
  const S = C.S;
  return lagKart(boks, { lat: S.sted.lat, lon: S.sted.lon, z: 7, fliser: S.oppstart.kart.fliser, merke: { lat: S.sted.lat, lon: S.sted.lon }, lag: VS.kartLag,
    hentPunkter: async (u) => (await C.api('GET', `/api/kart?nord=${u.nord.toFixed(3)}&sor=${u.sør.toFixed(3)}&ost=${u.øst.toFixed(3)}&vest=${u.vest.toFixed(3)}`)).punkter });
}

// ── hendelser ───────────────────────────────────────────────────────────────
let søkTid = null;
async function søk() {
  const q = VS.q.trim();
  if (q.length < 2) { VS.treff = null; VS.sFeil = ''; tegn(); fokus(); return; }
  VS.søker = true; tegn(); fokus();
  try { VS.treff = (await C.api('GET', '/api/steder/sok?q=' + encodeURIComponent(q))).steder; VS.sFeil = ''; } catch (e) { VS.treff = []; VS.sFeil = e.message; }
  VS.søker = false; tegn(); fokus();
}
function fokus() { const el = document.getElementById('vs-q'); if (el) { el.focus({ preventScroll: true }); el.setSelectionRange(el.value.length, el.value.length); } }

function minPosisjon() {
  if (!navigator.geolocation) { VS.posFeil = 'Nettleseren kan ikke finne posisjonen.'; return tegn(); }
  VS.posSøker = true; VS.posFeil = ''; tegn();
  navigator.geolocation.getCurrentPosition(async (p) => {
    try {
      const r = await C.api('GET', `/api/steder/punkt?minPosisjon=1&lat=${p.coords.latitude.toFixed(4)}&lon=${p.coords.longitude.toFixed(4)}`);
      VS.posSøker = false; VS.steder = false;
      C.velgSted({ ...r.sted, minPosisjon: true });
    } catch (e) { VS.posSøker = false; VS.posFeil = e.message; tegn(); }
  }, (e) => { VS.posSøker = false; VS.posFeil = e?.code === 1 ? 'Gi nettleseren tilgang til posisjon' : 'Fant ikke posisjonen'; tegn(); }, { enableHighAccuracy: false, maximumAge: 600000, timeout: 15000 });
}

document.addEventListener('click', async (e) => {
  const x = e.target.closest?.('[data-v]');
  if (!x || !document.body.classList.contains('værside')) return;
  const k = x.dataset.v, i = +x.dataset.i;
  if (k === 'igjen') { C.S.data = {}; D = null; return visVærside(C); }
  if (k === 'modus') VS.modus = x.dataset.k;
  else if (k === 'dag') { VS.ark = i; }
  else if (k === 'lukk') VS.ark = null;
  else if (k === 'føles') VS.føles = x.dataset.k === '1';
  else if (k === 'mål') { VS.mål = x.dataset.k; VS.mDag = 0; }
  else if (k === 'mdag') VS.mDag = i;
  else if (k === 'mlukk') VS.mål = null;
  else if (k === 'sml') { VS.sml = true; VS.smlÅpen = null; }
  else if (k === 'slukk') VS.sml = false;
  else if (k === 'fare') VS.fare = x.dataset.k;
  else if (k === 'flukk') VS.fare = null;
  else if (k === 'luft') VS.luft = true;
  else if (k === 'llukk') VS.luft = false;
  else if (k === 'sfane') VS.smlFane = x.dataset.k;
  else if (k === 'srad') VS.smlÅpen = VS.smlÅpen === i ? null : i;
  else if (k === 'figur') { VS.figur = x.dataset.k; lagre('torden_glimt', VS.figur); }
  else if (k === 'steder') { VS.steder = true; VS.q = ''; VS.treff = null; VS.sFeil = ''; VS.posFeil = ''; }
  else if (k === 'plukk') VS.steder = false;
  else if (k === 'minpos') return minPosisjon();
  else if (k === 'sted') { const s = C.S.mine.find((m) => m.id === x.dataset.id); VS.steder = false; if (s) return C.velgSted({ ...s, minPosisjon: false }); }
  else if (k === 'fjern') { const s = C.S.mine.find((m) => m.id === x.dataset.id); if (s) await C.stjerneFor(s); }
  else if (k === 'velg') {
    const r = VS.treff?.[i]; if (!r) return;
    if (!C.S.mine.some((m) => Math.abs(m.lat - r.lat) < 0.05 && Math.abs(m.lon - r.lon) < 0.05)) { await C.stjerneFor(r); C.melding(`${r.navn} er lagt til`); }
    VS.steder = false; return C.velgSted({ ...r, minPosisjon: false });
  } else if (k === 'kart') VS.kart = true;
  else if (k === 'kartlukk') VS.kart = false;
  else if (k === 'lag') { VS.kartLag = x.dataset.k; lagre('torden_kartlag', VS.kartLag); document.querySelectorAll('.vs-mlag button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.k === VS.kartLag))); kartObj?.settLag(VS.kartLag); liteKart?.settLag(VS.kartLag); return; }
  else return;
  e.preventDefault();
  tegn();
});
document.addEventListener('input', (e) => { if (e.target.id !== 'vs-q') return; VS.q = e.target.value; clearTimeout(søkTid); søkTid = setTimeout(søk, 280); });
document.addEventListener('submit', (e) => { if (!e.target.matches?.('[data-vskjema]')) return; e.preventDefault(); clearTimeout(søkTid); søk(); });
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || !document.body.classList.contains('værside')) return;
  if (VS.kart) VS.kart = false; else if (VS.fare) VS.fare = null; else if (VS.luft) VS.luft = false; else if (VS.mål) VS.mål = null; else if (VS.ark !== null) VS.ark = null; else if (VS.sml) VS.sml = false; else if (VS.steder) VS.steder = false; else return;
  tegn();
});
