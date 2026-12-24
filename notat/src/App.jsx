import { useWidget } from './useWidget.js';
import { useFlervalg } from './Flervalg.jsx';
import { kanVelges, kanVelgesPåMobil } from './flervalg.mjs';
import { Skole } from './Skole.jsx';
import { ikoner, kapittel, startblokker } from './skole.mjs';
import React, { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { C, EVENTS, INBOX, BLOCK_TYPES, BLOCK_COLORS, seedPages, seedRows, seedRecent, seedPrivate, seedAutomations, seedSchool, toIso } from './data.js';
import { Icon, LineIcon, Wordmark, Mark, SkrivIkon, GlimtLogo } from './icons.jsx';
import KiOppsett from './KiOppsett.jsx';
import { kiNavn, kiGrupper, kiMangler } from './kiModeller.mjs';
import { useBrett, BrettPanel, NyligeKort, BrettTopp, BrettVerktøy, ArkivIkon } from './Brett.jsx';
import { usePrefs } from './prefs.js';
import { configureApi, api, fileUrl, uploadFile, pickFile, refreshFileKey, fileKeyState } from './api.js';
import { printPages, pageToMd, download as saveFile } from './io.js';
import { ShareModal, HistoryModal, AnalyticsModal, CoverPicker, COVERS, coverCss, Comments, MeetingModal, SidePeek, Modal } from './PageExtras.jsx';
import Database, { AutomationsModal, RowProps, PickDb, Pop, newSchema, newView, migrateDatabases, dbRows, schemaOf, statusProp, dateProp, OPT_COLORS } from './Database.jsx';
import { titleIndex, uniqueIndex, linkHtml, backlinks, linkingBlock, migrateLinks, toTitles, fromEdit, linkText, unlinkPage, forAi, fromAi } from './links.js';
import { parseMath, hasMath, replaceMath, richHtml, renderTex, katexReady, whenKatex } from './math.js';
import { segments, moveBlock as moveIn, normalize, resize, emptyColumns } from './columns.js';
import Graph from './Graph.jsx';
import Palette from './Palette.jsx';
import { usePeople, useMe } from './Avatar.jsx';
import { lagDeltKø } from './deltKø.mjs';
import DraNed from './DraNed.jsx';
import { feltTekst, flyttMellomFelt, kobleBlokkvalg } from './blokkvalg.mjs';
import { useSync } from './sync.js';
import SettingsView from './SettingsView.jsx';
import EmojiPicker from './EmojiPicker.jsx';
import { AppIcon } from './appicons.jsx';
import { applyNativeIcon } from './nativeIcon.js';
import { PersonAvatar, MyAvatar, loadPeople, loadMe } from './Avatar.jsx';
import Appvelger from './Appvelger.jsx';
import { startServer, shortServer, webOrigin, isNativeApp, velgAdresse } from './server.js';
import { openExternal } from './api.js';
import { driveAdresse, huskDrive, rensAdresse, godkjentDrive, godkjennDrive, lesNy, sideUrl, sideFraHash, snarveiUrl } from './drive.mjs';
import AuthGate from './Auth.jsx';
import { initTrykk, haptikk } from './haptikk.js';
import { initNative, setBackHandler, useViewport, useEditingFocus, coarse, visibleHeight, isCapacitor, openLoginWindow, platform } from './native.js';
import { useGlass } from './glass.js';
import { useUtgang, draNed, kantSveip, gummi, reduser, KURVE } from './bevegelse.js';
import Feilgrense, { Vis } from './Feilgrense.jsx';
import { feltHandling, lesRest, førTrykk, rullTilMarkør } from './feltSynk.mjs';
import { kommentarerPa, erKommentar } from './kommentarer.mjs';
import { harStil, veksleStil, stilerVed } from './tekststil.mjs';
import { nyttSteg, feltEtterSteg } from './angre.mjs';
import Nyheter from './Nyheter.jsx';
import { startNyheter, usette, merkSett } from './nyheter.mjs';

import { AUTH, kontoId, bindEldre, lesOmråde, lagreLokalt, tomtOmråde, rader, harSider } from './kontolager.mjs';
// «Nytt i Skjold Notat»: må skje før appen lagrer data første gang (ny installasjon skal ikke få arket)
startNyheter();

// Tomme blokker (null) fra eldre data fjernes, ellers krasjer appen ved oppstart
const withIds = d => { Object.values(d.pages || {}).forEach(p => { if (!p) return; if (Array.isArray(p.blocks)) p.blocks = p.blocks.filter(Boolean); (p.blocks || []).forEach(b => { if (!b.id) b.id = uid(); }); }); return d; };
const seedInbox = () => INBOX.map((n, i) => ({ ...n, key: 'seed' + i, read: !n.unread }));
// Fyller inn felt som er lagt til i nyere versjoner
const migrate = d => migrateLinksIn(migrateDatabases({
  ...d,
  rows: rader(d).map(r => r.d !== undefined ? r : { ...r, d: toIso(r.dato) }),
  automations: d.automations || seedAutomations(),
  inbox: d.inbox || seedInbox(),
  templates: d.templates || []
}));
const migrateLinksIn = d => ({ ...d, pages: migrateLinks(d.pages || {}) });
const fresh = () => migrateLinksIn(seedSchool(migrate({ pages: seedPages(), rows: seedRows(), recent: seedRecent, priv: seedPrivate })));
function startØkt() {
  if (new URLSearchParams(location.search).get('demo') === '1') return { demo:true, auth:{}, server:'' };
  try {
    const device=window.studioDevice;
    if(device?.server){
      const {server,user,workspace}=device;
      const auth={token:'studio:'+crypto.randomUUID(),konto:kontoId(server,user),email:user.email,server,version:0};
      const area=lesOmråde(localStorage,auth);
      if(!area.data){
        area.data=workspace.data || tomtOmråde();
        auth.version=workspace.version;
      }
      localStorage.setItem(AUTH,JSON.stringify({...auth,version:0}));
      return {...area,server,auth};
    }
    const auth = JSON.parse(localStorage.getItem(AUTH) || '{}');
    if(auth.token?.startsWith('studio:'))return {auth:{},server:''};
    const område = lesOmråde(localStorage, auth);
    if (!område.data) auth.version = 0;
    return { ...område, auth, server: startServer(område.data?.server || auth.server) };
  } catch { return { feil: true }; }
}
const uid = () => Math.random().toString(36).slice(2, 9);
// Fanene huskes på bred skjerm (Mac, web, iPad). En lenke til en side (#page=) åpnes i en fane i tillegg.
const loadTabs = (wide, FANER) => {
  const m = sideFraHash(location.hash), en = [{ id: 't1', screen: m ? 'page' : 'home', pageId: m, back: [], fwd: [] }];
  if (!wide) return { tabs: en, active: 't1' };
  let lagret = null; try { lagret = JSON.parse(localStorage.getItem(FANER)); } catch { /* */ }
  const tabs = (Array.isArray(lagret?.tabs) ? lagret.tabs : []).filter(t => t && t.id && t.screen).slice(0, 30)
    .map(t => ({ id: String(t.id), screen: t.screen, pageId: t.pageId || null, back: (t.back || []).slice(-20), fwd: (t.fwd || []).slice(0, 20) }));
  if (!tabs.length) return { tabs: en, active: 't1' };
  let active = tabs.some(t => t.id === lagret.active) ? lagret.active : tabs[0].id;
  if (m) { const f = tabs.find(t => t.pageId === m); if (f) active = f.id; else { active = 't' + Date.now(); tabs.push({ id: active, screen: 'page', pageId: m, back: [], fwd: [] }); } }
  return { tabs, active };
};
const glass = { background: 'var(--glass)', backdropFilter: 'blur(16px)', WebkitBackdropFilter: 'blur(16px)', boxShadow: 'inset 0 0 0 1px rgba(255,255,255,.08),0 8px 24px rgba(0,0,0,.4)' };
const isoDay = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const WD = ['Man', 'Tir', 'Ons', 'Tor', 'Fre', 'Lør', 'Søn'];
// Demohendelsene i designet gjelder uke 44 i 2026
const DEMO_EVENTS = Object.entries(EVENTS).flatMap(([d, l]) => l.map(([t, n, sub, c, id]) => ({ date: `2026-${+d < 20 ? '11' : '10'}-${String(d).padStart(2, '0')}`, time: t, title: n, sub, color: c, pageId: id })));

// Bredt oppsett (sidepanel og faner): Mac, iPad (også iPad mini på høykant, 744 pt) og telefon på tvers.
// Android fra 600 dp (Material 3 «medium»): brettbare telefoner som er brettet ut (ca. 670–700 dp), nettbrett og Chromebook.
// Nettbrett-oppsettet (iPad og Android-nettbrett): runde faneknapper øverst i sidestolpen, en glassrad nederst,
// et enkelt toppfelt uten faner og arket «Handlinger». Mac og PC med mus beholder sidestolpen med faner.
// Kan prøves i nettleseren med ?oppsett=nettbrett (eller ?oppsett=mac).
const erNettbrett = () => {
  const valg = new URLSearchParams(location.search).get('oppsett');
  if (valg) return valg === 'nettbrett';
  return isCapacitor() || (coarse() && !window.margDesktop);
};
// Samtalene med KI (historikken i sidestolpen på nettbrett). Lagres på enheten, ikke på serveren.
const lesSamtaler = SAMTALER => { try { const l = JSON.parse(localStorage.getItem(SAMTALER)); return Array.isArray(l) ? l : []; } catch { return []; } };

function useWide() {
  const q = platform() === 'android' ? '(min-width: 600px)' : '(min-width: 700px)';
  const [w, setW] = useState(() => window.matchMedia(q).matches);
  useEffect(() => { const m = window.matchMedia(q), f = () => setW(m.matches); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, []);
  return w;
}

function PageIcon({ icon, size = 23 }) {
  const px = Math.round(size * 0.95);
  if (!icon || icon === 'doc') return <Icon.doc size={px} />;
  if (icon === 'db') return <Icon.db size={px} />;
  if (icon.startsWith('i:')) { const [, n, c] = icon.split(':'); return <LineIcon name={n} color={c} size={px} />; }
  if (icon.startsWith('u:')) return <img src={fileUrl(icon.slice(2))} alt="" style={{ width: px, height: px, objectFit: 'cover', borderRadius: 4, display: 'block' }} />;
  return <span style={{ fontSize: size, lineHeight: 1 }}>{icon}</span>;
}

// Nærmeste forelder som ruller (for autorulling når en blokk dras)
const scrollParent = el => { for (let p = el?.parentElement; p; p = p.parentElement) { const o = getComputedStyle(p).overflowY; if ((o === 'auto' || o === 'scroll') && p.scrollHeight > p.clientHeight) return p; } return null; };
const caretEnd = el => { const r = document.createRange(); r.selectNodeContents(el); r.collapse(false); const s = window.getSelection(); s.removeAllRanges(); s.addRange(r); };
// Redigerbar tekst. Uten fokus vises [[lenker]] som klikkbare lenker (linkify); med fokus redigeres råteksten.
function Editable({ kode, text, onChange, style, placeholder, phFokus, onKeyDown, autoFocus, readOnly, linkify, onLink, onTyped, onMath, view, unview, stil, tittel }) {
  const ref = useRef(null), focused = useRef(false), sendt = useRef(null), vist = useRef(null), [, repaint] = useState(0);
  const stored = text || '', raw = view ? view(stored) : stored; // raw: teksten slik den redigeres ([[Tittel]])
  const rich = (linkify && stored.includes('[[')) || (onMath && stored.includes('$') && hasMath(stored)) || (stil && harStil(stored));
  useEffect(() => { if (rich && !katexReady() && raw.includes('$')) return whenKatex(() => repaint(x => x + 1)); }, [rich, raw]);
  // Etter hver tegning: mens du skriver, er teksten i feltet fasiten (src/feltSynk.mjs). Teksten fra appen skrives bare
  // inn når den er endret utenfra (angre, tekststil, en annen enhet), og da blir markøren stående der den var.
  useEffect(() => {
    const el = ref.current; if (!el) return;
    if (rich && !focused.current) { const h = richHtml(stored, linkify, stil); if (el.dataset.h !== h) { el.innerHTML = h; el.dataset.h = h; } vist.current = raw; return; }
    if (el.dataset.h) { delete el.dataset.h; el.innerText = raw; vist.current = raw; return; }
    const dom = feltTekst(el), valg = feltHandling({ fokus: focused.current, dom, tekst: raw, vist: vist.current });
    if (valg === 'send') { lagreRest(); return; }
    if (valg === 'skriv') {
      sendt.current = null;
      const pos = focused.current ? caretAt(el) : null;
      el.innerText = raw;
      if (pos) settMarkering(el, Math.min(pos[0], raw.length), Math.min(pos[1], raw.length));
    }
    vist.current = raw;
  });
  useEffect(() => { if (autoFocus && ref.current) { ref.current.focus(); caretEnd(ref.current); } }, [autoFocus]);
  // Teksten i feltet som ikke er lagret ennå (iOS kan fullføre et ord eller en autokorrektur når feltet mister fokus,
  // uten en input-hendelse først). Lagres før feltet tegnes på nytt, så det aldri skrives over med en eldre tekst.
  const lagreRest = () => { const el = ref.current; if (readOnly || !el || el.dataset.h) return;
    const dom = lesRest(feltTekst(el), vist.current, raw);
    if (dom === null) return;
    const t = unview ? unview(dom, stored) : dom;
    if (t !== stored && t !== sendt.current) { sendt.current = t; vist.current = view ? view(t) : t; onChange(t); } };
  const sisteLagring = useRef(lagreRest);
  sisteLagring.current = lagreRest;
  useEffect(() => {
    const el = ref.current, lagre = () => sisteLagring.current();
    el.addEventListener('notat-lagre', lagre);
    return () => el.removeEventListener('notat-lagre', lagre);
  }, []);
  return <div ref={ref} className={phFokus ? 'editable ph-fokus' : 'editable'} contentEditable={!readOnly} spellCheck={!kode} autoCorrect={kode ? "off" : "on"} lang="nb" suppressContentEditableWarning data-ph={placeholder} data-tomt={raw === '' ? '' : undefined} data-tittel={tittel ? '' : undefined}
    style={{ outline: 'none', minWidth: 0, flex: 1, ...style }}
    onMouseDown={e => {
      const a = e.target.closest?.('a.wikilink'); if (a && (!focused.current || e.metaKey || e.ctrlKey)) { e.preventDefault(); onLink?.(a.dataset.link, a.getBoundingClientRect()); return; }
      const m = e.target.closest?.('[data-ms]'); if (m && onMath && !readOnly) { e.preventDefault(); onMath({ start: +m.dataset.ms, end: +m.dataset.me, display: m.dataset.md === '1', tex: parseMath(stored.slice(+m.dataset.ms, +m.dataset.me))[0]?.v ?? '', at: m.getBoundingClientRect() }); }
    }}
    onFocus={() => { focused.current = true; const el = ref.current; if (el?.dataset.h) { delete el.dataset.h; el.innerText = raw; vist.current = raw; caretEnd(el); } }}
    onBlur={() => { lagreRest(); focused.current = false; repaint(x => x + 1); }}
    onCompositionEnd={lagreRest}
    onInput={e => { const el = e.currentTarget, dom = feltTekst(el); sendt.current = unview ? unview(dom, stored) : dom; vist.current = view ? view(sendt.current) : sendt.current; onChange(sendt.current);
      if (onTyped) { const s = window.getSelection(); if (s.rangeCount) { const r = s.getRangeAt(0).cloneRange(); r.selectNodeContents(el); r.setEnd(s.focusNode, s.focusOffset); onTyped(r.toString(), el); } } }}
    onKeyDown={onKeyDown} />;
}
// Hvor i råteksten markeringen står (start/slutt), for ⌘⇧E
// Markørens plass i feltTekst(el) (linjeskift som <br> teller som «\n», slik innerText gjør).
const caretAt = el => { const s = window.getSelection(); if (!s.rangeCount || !el.contains(s.anchorNode)) return null;
  const r = s.getRangeAt(0), pre = document.createRange(); pre.selectNodeContents(el); pre.setEnd(r.startContainer, r.startOffset);
  const d = document.createElement('div'); d.appendChild(pre.cloneContents());
  d.querySelectorAll('br').forEach(br => br.replaceWith('\n')); d.querySelectorAll('div,p').forEach((x, k) => { if (k || x.previousSibling) x.before('\n'); });
  const a = d.textContent.length; return [a, a + r.toString().length]; };
// Setter markeringen fra start til slutt i feltTekst(el) (et linjeskift <br> teller som ett tegn, som i caretAt)
const punktI = (el, pos) => { let n = pos; const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  for (let x = w.nextNode(); x; x = w.nextNode()) {
    if (x.nodeType === 3) { if (n <= x.length) return [x, n]; n -= x.length; }
    else if (x.tagName === 'BR') { if (n === 0) return [x.parentNode, Array.prototype.indexOf.call(x.parentNode.childNodes, x)]; n -= 1; } }
  return [el, el.childNodes.length]; };
const settMarkering = (el, start, slutt = start) => { try { const r = document.createRange(); r.setStart(...punktI(el, start)); r.setEnd(...punktI(el, slutt));
  const s = window.getSelection(); s.removeAllRanges(); s.addRange(r); } catch { caretEnd(el); } };
const caretStart = id =>setTimeout(() => { const el = document.querySelector(`[data-bid="${id}"] .editable`); if (!el) return;
  el.focus(); const r = document.createRange(); r.setStart(el, 0); r.collapse(true); const s = window.getSelection(); s.removeAllRanges(); s.addRange(r); }, 40);
const selOffsets = el => { const s = window.getSelection(); if (!s.rangeCount || !el.contains(s.anchorNode)) { const n = feltTekst(el).length; return [n, n]; }
  const r = s.getRangeAt(0), pre = document.createRange(); pre.selectNodeContents(el); pre.setEnd(r.startContainer, r.startOffset);
  const a = pre.toString().length; return [a, a + r.toString().length]; };

// Liten popover for å skrive LaTeX, med forhåndsvisning og feilmelding
function MathEdit({ tex, display, at, onSave, onClose }) {
  const [v, setV] = useState(tex || ''), [, repaint] = useState(0);
  useEffect(() => whenKatex(() => repaint(x => x + 1)), []);
  const r = v.trim() ? renderTex(v, display) : null;
  const save = () => onSave(v);
  return <Pop at={at} onClose={save} width={display ? 460 : 360}>
    <div style={{ padding: 6, display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--muted)' }}>{display ? 'Ligning' : 'Innebygd ligning'} · LaTeX</div>
      <textarea autoFocus value={v} onChange={e => setV(e.target.value)} rows={display ? Math.min(8, Math.max(2, v.split('\n').length + 1)) : 1} placeholder={display ? '\\int_0^1 x^2\\,dx = \\frac{1}{3}' : 'x^2 + y^2 = r^2'} spellCheck={false}
        onKeyDown={e => { if (e.key === 'Enter' && (!display || e.metaKey || e.ctrlKey)) { e.preventDefault(); save(); } if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); } }}
        style={{ resize: 'vertical', minHeight: 34, borderRadius: 8, border: 0, outline: 'none', padding: '8px 10px', background: 'var(--s3)', color: 'var(--text)', font: '14px/1.5 var(--mono)', boxShadow: r?.error ? 'inset 0 0 0 1px var(--red-fg, #ec8c8c)' : 'inset 0 0 0 1px var(--line2)' }} />
      <div style={{ minHeight: 34, padding: '8px 10px', borderRadius: 8, background: 'var(--s1)', overflowX: 'auto', textAlign: 'center', fontSize: 17 }}>
        {!v.trim() ? <span style={{ color: 'var(--faint)', fontSize: 13 }}>Forhåndsvisning</span>
          : !r ? <span style={{ color: 'var(--faint)', fontSize: 13 }}>Laster …</span>
          : r.error ? <span style={{ color: 'var(--red-fg, #ec8c8c)', fontSize: 13, fontFamily: 'var(--mono)' }}>ⓘ Ugyldig LaTeX: {r.error}</span>
          : <span dangerouslySetInnerHTML={{ __html: r.html }} />}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--faint)' }}>
        <span style={{ flex: 1 }}>{coarse() ? '' : `${display ? '⌘↵ for å lagre' : '↵ for å lagre'} · esc for å avbryte`}</span>
        {tex && <span className="press" onClick={() => onSave('')} style={{ cursor: 'pointer', padding: '3px 8px', borderRadius: 6, color: 'var(--muted)' }}>Fjern</span>}
        <span className="press" onClick={save} style={{ cursor: 'pointer', padding: '3px 10px', borderRadius: 6, background: 'var(--accent)', color: 'var(--on-accent)', fontWeight: 600 }}>Ferdig</span>
      </div>
    </div>
  </Pop>;
}

// Ligningsblokk: gjengis med KaTeX, klikk for å redigere
function MathBlock({ tex, onEdit, onKeyDown, fg }) {
  const [, repaint] = useState(0);
  useEffect(() => { if (tex?.trim()) return whenKatex(() => repaint(x => x + 1)); }, [!!tex?.trim()]);
  const r = tex?.trim() ? renderTex(tex, true) : null;
  const old = { fontFamily: 'Georgia,"Times New Roman",serif', fontStyle: 'italic', fontSize: 21, whiteSpace: 'pre-wrap' };
  return <div className="m-block" tabIndex={0} contentEditable={false} onClick={e => onEdit?.(e.currentTarget.getBoundingClientRect())}
    onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); onEdit?.(e.currentTarget.getBoundingClientRect()); } else onKeyDown?.(e); }}
    title={r?.error ? 'Ugyldig LaTeX: ' + r.error : undefined}
    style={{ borderRadius: 8, padding: '14px 16px', margin: '8px 0', textAlign: 'center', cursor: onEdit ? 'pointer' : 'default', overflowX: 'auto', outline: 'none', color: fg }}>
    {!tex?.trim() ? <span style={{ display: 'inline-flex', gap: 10, alignItems: 'center', color: 'var(--faint)', fontSize: 15 }}><span style={{ fontSize: 18 }}>∑</span>Legg til en TeX-ligning</span>
      : !r || r.error ? <span style={old}>{tex}</span>
      : <span style={{ fontSize: 19 }} dangerouslySetInnerHTML={{ __html: r.html }} />}
  </div>;
}

export default function App() {
  const [økt, bytt] = useState(startØkt);
  if (økt.feil) return <main role="alert" style={{ padding: 32 }}>
    Kunne ikke lese lokale notater. Ingen data er erstattet. Sjekk nettleserens lagring og prøv igjen.
    <button onClick={() => bytt(startØkt())}>Prøv igjen</button>
  </main>;
  // Nytt React-tre avslutter redigering, deling, historikk og ventende kall fra forrige konto.
  return <>{økt.demo && <button style={{position:'fixed',zIndex:9999,right:12,bottom:'calc(74px + env(safe-area-inset-bottom))',padding:'10px 16px',background:'#f0c46a',color:'#111',borderRadius:25}} onClick={()=>location.replace(location.pathname)}>Avslutt demo</button>}<Arbeidsflate key={økt.auth.konto || (økt.auth.token ? 'eldre' : 'utlogget')} økt={økt} bytt={bytt} /></>;
}

function Arbeidsflate({ økt, bytt }) {
  const nøkkel = økt.nøkkel || (() => null);
  const FANER = nøkkel('marg:faner'), SAMTALER = nøkkel('marg:samtaler');
  const [lagringsfeil, settLagringsfeil] = useState(false);
  const [lagerVarsel, varsle] = useState(false);
  const bredtVindu = useWide();
  const [nbOppsett] = useState(erNettbrett);
  const [prefs, setPref] = usePrefs();
  const androidVisning = useBrett(platform() === 'android', prefs.brett);
  const brett = androidVisning === 'brett';
  const wide = androidVisning ? androidVisning !== 'telefon' : bredtVindu;
  const nettbrett = brett || (wide && nbOppsett);
  const [brettFane, settBrettFane] = useState('sider');
  const [data, setData] = useState(() => ({
    ...withIds(harSider(økt.data) ? migrate(økt.data) : fresh()), server: økt.server
  }));
  // Faner med egen tilbake/frem-historikk (vises på iPad/Mac; mobil bruker én fane)
  const [start] = useState(() => loadTabs(wide && !!FANER, FANER));
  const [tabs, setTabs] = useState(start.tabs);
  const [activeTab, setActiveTab] = useState(start.active);
  useEffect(() => { if (wide && FANER) try { localStorage.setItem(FANER, JSON.stringify({ tabs, active: activeTab })); } catch { /* full */ } }, [tabs, activeTab, wide]);
  const cur = tabs.find(t => t.id === activeTab) || tabs[0];
  const screen = cur.screen, pageId = cur.pageId || 'velkommen';
  const mobilRull = useRef(null);
  React.useLayoutEffect(() => {
    // Telefonen gjenbruker rullefeltet fra Hjem. Start et nytt ark øverst.
    if (platform() === 'android' && screen === 'page' && mobilRull.current) mobilRull.current.scrollTop = 0;
  }, [screen, pageId]);
  const go = loc => {
    setTabs(ts => ts.map(t => t.id !== cur.id || (t.screen === loc.screen && t.pageId === (loc.pageId ?? t.pageId)) ? t
    : { ...t, pageId: t.pageId, ...loc, back: [...t.back, { screen: t.screen, pageId: t.pageId }].slice(-50), fwd: [] }));
  };
  const setScreen = s => go({ screen: s });
  const goBack = () => setTabs(ts => ts.map(t => t.id !== cur.id || !t.back.length ? t : { ...t, ...t.back[t.back.length - 1], back: t.back.slice(0, -1), fwd: [{ screen: t.screen, pageId: t.pageId }, ...t.fwd] }));
  const goFwd = () => setTabs(ts => ts.map(t => t.id !== cur.id || !t.fwd.length ? t : { ...t, ...t.fwd[0], fwd: t.fwd.slice(1), back: [...t.back, { screen: t.screen, pageId: t.pageId }] }));
  const newTab = (loc = { screen: 'home', pageId: null }) => { const id = 't' + Date.now(); setTabs(ts => [...ts, { id, ...loc, back: [], fwd: [] }]); setActiveTab(id); };
  const closeTab = id => setTabs(ts => { if (ts.length === 1) return [{ ...ts[0], screen: 'home', pageId: null, back: [], fwd: [] }]; const i = ts.findIndex(t => t.id === id), n = ts.filter(t => t.id !== id); if (id === activeTab) setActiveTab(n[Math.max(0, i - 1)].id); return n; });
  const stepTab = n => { const i = tabs.findIndex(t => t.id === cur.id); setActiveTab(tabs[(i + n + tabs.length) % tabs.length].id); };
  const me = useMe();
  const [hjelp, setHjelp] = useState(false);          // «Hjelp og hurtigtaster»
  const [brukerMeny, setBrukerMeny] = useState(null); // menyen på brukerraden nederst i sidestolpen
  const [nbMeny, setNbMeny] = useState(false);          // nettbrett: profilmenyen (glass) øverst i sidestolpen
  const [handlinger, setHandlinger] = useState(false);  // nettbrett: arket «Handlinger» fra ··· i toppfeltet
  const [nbInnMeny, setNbInnMeny] = useState(false);    // nettbrett: ··· over innboksen i sidestolpen
  const [modal, setModal] = useState(null);     // { type: 'share' | 'history' | 'analytics' | 'meeting' | 'automations' | 'templates' }
  const [cover, setCover] = useState(false);
  const [comments, setComments] = useState(false);
  const [peek, setPeek] = useState(null);
  const [settingsTab, setSettingsTab] = useState(null);
  const [filling, setFilling] = useState(false);
  const [calEvents, setCalEvents] = useState([]);
  const [icsCal, setIcsCal] = useState({ kilder: 0, feil: 0, error: null });   // abonnementene: antall, antall som feilet
  // Skjold Kalender (Skjoldlab): hendelsene og skjemaet for å lage/endre en hendelse der (server/kalender.js)
  const [skjoldCal, setSkjoldCal] = useState({ connected: false, events: [] });
  const [kalForm, setKalForm] = useState(null);
  // Google Kalender fra Skjold-kontoen (server/google.js): hendelsene i hovedkalenderen, hentet av serveren
  const [googleCal, setGoogleCal] = useState({ connected: false, events: [] });
  const [weekStart, setWeekStart] = useState(() => { const d = new Date(); d.setDate(d.getDate() - (d.getDay() + 6) % 7); return isoDay(d); });
  const [selDay, setSelDay] = useState(() => isoDay(new Date()));
  const [sharedMap, setSharedMap] = useState(null);
  const hentDelte = useRef(null);
  const [delte] = useState(() => lagDeltKø(async ({ shared, ...page }) => {
    const styring = new AbortController(), timer = setTimeout(() => styring.abort(), 20000);
    try {
      await api('/api/shared/save', { method: 'POST', signal: styring.signal,
        body: JSON.stringify({ ownerId: shared.ownerId, pageId: shared.pageId, page }) });
    } finally { clearTimeout(timer); }
  }, () => showToast('Den delte siden ble ikke lagret. Hold appen åpen og prøv igjen.')));
  const fjernBlokkvalg = useRef(null);
  const skriveflate = React.useCallback(el => {
    fjernBlokkvalg.current?.();
    fjernBlokkvalg.current = el ? kobleBlokkvalg(el) : null;
  }, []);
  const [syncedPick, setSyncedPick] = useState(null);
  const [closed, setClosed] = useState({});
  const [tog, setTog] = useState({});
  const [ai, setAi] = useState(false);
  const [msgs, setMsgs] = useState([]);
  // Historikken: samtalen lagres når KI har svart. nyChat starter en ny samtale, apneSamtale henter en gammel.
  const [samtaler, setSamtaler] = useState(() => SAMTALER ? lesSamtaler(SAMTALER) : []);
  const samtaleRef = useRef(null);
  useEffect(() => {
    const sist = msgs[msgs.length - 1];
    if (!sist || sist.r !== 'a' || sist.t === '…') return;
    if (!samtaleRef.current) samtaleRef.current = 'c' + Date.now().toString(36);
    const id = samtaleRef.current, tittel = (msgs.find(m => m.r === 'u')?.t || 'Samtale').slice(0, 90);
    setSamtaler(cs => [{ id, tittel, t: Date.now(), msgs }, ...cs.filter(c => c.id !== id)].slice(0, 100));
  }, [msgs]);
  useEffect(() => { if (!SAMTALER) return; const t = setTimeout(() => { try { localStorage.setItem(SAMTALER, JSON.stringify(samtaler)); } catch { /* full */ } }, 600); return () => clearTimeout(t); }, [samtaler]);
  const nyChat = () => { samtaleRef.current = null; setMsgs([]); };
  const apneSamtale = c => { samtaleRef.current = c.id; setMsgs(c.msgs || []); setAi(true); };
  const [input, setInput] = useState('');
  const [model, setModel] = useState('');   // valgt modell i KI-arket («leverandør:modell»), tom = standardmodellen
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState(0);
  const [menu, setMenu] = useState(false);
  const [toast, setToastS] = useState(null);
  const [focus, setFocus] = useState(null);
  const [slash, setSlash] = useState(null);
  const [settings, setSettings] = useState(false);
  const tt = useRef(); const msgRef = useRef();
  // Data fra serveren går gjennom samme oppgradering som data fra enheten (nye felt, blokk-id-er)
  const sync = useSync(data, setData, økt, bytt, () => varsle(true), d => withIds(migrate(d)));
  useEffect(() => { if (!sync.auth.token) { setSettings(false); setSettingsTab(null); } }, [sync.auth.token]);   // lukk innstillingene ved utlogging
  configureApi(data.server, sync.authHeader);
  // Filnøkkelen til bilder og vedlegg (signerte adresser, se api.js). Hentes ved innlogging og fornyes før den går ut.
  const [, setFileKeyVer] = useState(0);
  useEffect(() => {
    if (!sync.auth.token) return;
    let stop = false, sistNone = 0;
    const sjekk = () => {
      const k = fileKeyState();
      const trengs = !k || (k.key && k.exp * 1000 - Date.now() < 4 * 3600e3) || (k.none && Date.now() - sistNone > 30 * 60e3);
      if (!trengs) return;
      if (k?.none) sistNone = Date.now();
      refreshFileKey().then(ny => { if (!stop && ny) setFileKeyVer(v => v + 1); });
    };
    sjekk();
    const i = setInterval(sjekk, 60e3);
    const synlig = () => { if (document.visibilityState === 'visible') sjekk(); };
    document.addEventListener('visibilitychange', synlig);
    return () => { stop = true; clearInterval(i); document.removeEventListener('visibilitychange', synlig); };
  }, [sync.auth.token, data.server]);
  // Mac og mobil med to adresser: den lokale hjemme, den eksterne ute. Sjekkes ved oppstart og når appen kommer frem igjen.
  useEffect(() => {
    if (!isNativeApp() || !sync.auth.token) return;
    const sjekk = () => velgAdresse().then(u => { if (u) setData(d => (d.server || '').replace(/\/$/, '') === u ? d : { ...d, server: u }); }).catch(() => {});
    const synlig = () => { if (document.visibilityState === 'visible') sjekk(); };
    sjekk();
    document.addEventListener('visibilitychange', synlig);
    return () => document.removeEventListener('visibilitychange', synlig);
  }, [sync.auth.token]);
  useEffect(() => { loadPeople(true); loadMe(true).then(person => {
    try { bindEldre(localStorage, sync.auth, data.server, person); } catch { varsle(true); }
  }); }, [sync.auth.token, data.server]);   // navn og profilbilder for personene på serveren
  useEffect(() => {
    if (!sync.auth.token) { setSharedMap(null); return; }
    let nr = 0;
    const load = async () => {
      const id = ++nr, før = delte.versjon();
      const styring = new AbortController(), timer = setTimeout(() => styring.abort(), 20000);
      try {
        const list = await api('/api/shared', { signal: styring.signal, cache: 'no-store' });
        if (!Array.isArray(list) || id !== nr || før !== delte.versjon()) return false;
        setSharedMap(m => Object.fromEntries(list.map(x => { const id = `s:${x.ownerId}:${x.pageId}`, mine = m?.[id];
          // ikke overskriv en side du holder på å redigere
          return [id, mine && delte.venter(id) && x.role === 'edit' ? mine : { ...x.page, parent: undefined, fav: undefined, trashed: undefined, locked: x.role === 'read' || x.page.locked, shared: { ownerId: x.ownerId, pageId: x.pageId, owner: x.owner, ownerName: x.ownerName, ownerPicture: x.ownerPicture, role: x.role } }]; })));
        let seen = []; try { seen = JSON.parse(localStorage.getItem(nøkkel('marg:sharedSeen')) || '[]'); } catch {}
        const fresh = list.filter(x => !seen.includes(`${x.ownerId}:${x.pageId}`));
        if (fresh.length && seen.length + fresh.length > fresh.length) fresh.forEach(x => addInbox({ a: x.owner[0].toUpperCase(), c: '#7a5cc7', who: x.owner, t: `delte «${x.page.title || 'Uten tittel'}» med deg`, page: 'Delt med meg', id: `s:${x.ownerId}:${x.pageId}` }));
        try { localStorage.setItem(nøkkel('marg:sharedSeen'), JSON.stringify(list.map(x => `${x.ownerId}:${x.pageId}`))); } catch {}
        return true;
      } catch { return false; } finally { clearTimeout(timer); }
    };
    hentDelte.current = load;
    const oppdater = async () => { await delte.sendAlle(); if (hentDelte.current === load) load(); };
    window.addEventListener('notat-oppdater-delte', oppdater);
    load();
    const t = setInterval(oppdater, 30000);
    return () => {
      nr++; hentDelte.current = null; clearInterval(t);
      window.removeEventListener('notat-oppdater-delte', oppdater);
    };
  }, [sync.auth.token, data.server]);
  // Modeller fra serveren som "leverandør:modell". Tom streng = serverens standardmodell.
  const [MODELS, setModels] = useState(['']);
  // kiInfo: forslag og feil fra /api/models. lastet: null = henter, true = hentet, 'feil' = listen kunne ikke hentes.
  const [kiInfo, setKiInfo] = useState({ suggested: {}, errors: {}, lastet: null });
  const hentModeller = () => fetch(data.server.replace(/\/$/, '') + '/api/models', { headers: sync.authHeader }).then(r => r.ok ? r.json() : null)
    .then(m => { if (m?.models) { setModels(['', ...m.models]); setKiInfo({ suggested: m.suggested || {}, errors: m.errors || {}, lastet: true }); } else setKiInfo(k => ({ ...k, lastet: 'feil' })); })
    .catch(() => setKiInfo(k => ({ ...k, lastet: 'feil' })));
  useEffect(() => {
    if (!sync.auth.token) return;
    hentModeller();
  }, [sync.auth.token, data.server]);
  const modelLabel = m => kiNavn(m, kiInfo.suggested);
  const valgtModell = MODELS.includes(model) ? model : '';
  // Ingen modeller satt opp (bare standardvalget), eller listen gir feil: vis «Sett opp KI» i KI-arket
  const kiIkkeSattOpp = !!sync.auth.token && kiInfo.lastet !== null && kiMangler(MODELS, kiInfo.lastet === 'feil');
  const [exp, setExp] = useState({});          // åpne noder i sidetreet
  const [ctxMenu, setCtxMenu] = useState(null); // { id, x, y }
  const [langMeny, setLangMeny] = useState(null); // { id, at, sub } – langt trykk på en side i lista (mobil)
  const langt = useRef({ t: 0, x: 0, y: 0, av: false });
  const [renaming, setRenaming] = useState(null);
  const [picker, setPicker] = useState(null);   // { id, x, y } for ikonvelger
  const [drag, setDrag] = useState({ id: null, over: null });
  const [slashQ, setSlashQ] = useState('');
  const [slashSel, setSlashSel] = useState(0);
  const [linkQ, setLinkQ] = useState(null);       // { i, q, sel } mens du skriver [[
  const [blockMenu, setBlockMenu] = useState(null); // { i, at }
  const [bmSub, setBmSub] = useState(null), [bmQ, setBmQ] = useState('');
  const [dragB, setDragB] = useState({});          // { from, over, where } når en blokk dras
  const [deadLink, setDeadLink] = useState(null); // { id, i, field, at } for en lenke til en slettet side
  const [mathEd, setMathEd] = useState(null);      // { i, start, end, display, tex, at, block }
  const [commentQuote, setCommentQuote] = useState('');
  const [commentFokus, setCommentFokus] = useState(null);   // kommentaren som skal vises (fra innboksen)
  const [palette, setPalette] = useState(false);
  const [pmSub, setPmSub] = useState(null), [pmQ, setPmQ] = useState('');
  const appIcon = data.appIcon || 'b';
  const iconRef = useRef();
  const vp = useViewport();                        // tastaturet (mobil)
  const edit = useEditingFocus();                  // blokken med markøren, og om tastaturet er i bruk
  // Liquid Glass på iPhone/iPad (iOS 26): de faste knappene på mobil (src/glass.js). Fylles i mobilvisningen nederst.
  const mobilRef = useRef(null), glassSpec = useRef({});
  useGlass(mobilRef, glassSpec);
  // Ark, menyer og meldinger blir liggende litt etter at de lukkes, så de kan animere ut (src/bevegelse.js)
  const [aiVist, aiUt] = useUtgang(ai, 260), [settingsVist, settingsUt] = useUtgang(settings, 250);
  // Innstillingsarket eier glasset mens det er åpent. Bruk samme handling
  // som den synlige reserveknappen, også når undersiden byttes i arket.
  const trykkValg = id => mobilRef.current?.querySelector(`.nv-topp [data-glass="${id}"]`)?.click();
  const valgGlass = settingsUt ? {} : {
    valgTilbake: { gruppe: 'innstillinger', deler: [{ symbol: 'chevron.left', etikett: 'Tilbake til innstillinger', f: () => trykkValg('valgTilbake') }] },
    valgFerdig: { gruppe: 'innstillinger', deler: [{ tekst: 'Ferdig', fet: true, farge: 'var(--gold-text)', f: () => trykkValg('valgFerdig') }] },
  };
  const [toastVist, toastUt] = useUtgang(toast, 180), [ctxVist, ctxUt] = useUtgang(ctxMenu, 150);
  const [langVist, langUt] = useUtgang(langMeny, 170), [nbMenyVist, nbMenyUt] = useUtgang(nbMeny, 170);
  const [handVist, handUt] = useUtgang(handlinger, 190), [menuVist, menuUt] = useUtgang(menu, 170);
  // Esc lukker ⋯-menyen (undermenyen først)
  useEffect(() => { if (!menu) return;
    const f = e => { if (e.key !== 'Escape' || document.querySelector('[data-pop]')) return; e.preventDefault(); setMenu(false); setPmSub(null); setPmQ(''); };
    window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f); }, [menu]);
  const [landet, setLandet] = useState(null);   // blokken som nettopp ble sluppet (lyser kort)
  useEffect(() => { initNative(); initTrykk(); }, []);
  useEffect(() => {
    if (platform() !== 'ios') return;
    document.addEventListener('pointerdown', førTrykk, true);
    return () => document.removeEventListener('pointerdown', førTrykk, true);
  }, []);
  // Mobil og iPad: linjen du skriver på skal ikke havne bak tastaturet (også snarveislinja på iPad), verktøylinjen
  // eller /-menyen. Appvisningen krymper ikke for tastaturet (src/tastatur.js), så her rulles bare innholdet.
  useEffect(() => {
    if ((wide && !brett && !vp.kb) || !edit.typing) return;
    const keep = () => requestAnimationFrame(() => {
      const el = document.activeElement; if (!el?.isContentEditable) return;
      const sel = window.getSelection(); let r = sel.rangeCount ? sel.getRangeAt(0).getBoundingClientRect() : null;
      if (!r || !r.height) r = el.getBoundingClientRect();
      const menuTop = document.querySelector('.slash-menu, .link-menu')?.getBoundingClientRect().top;
      const bar = document.querySelector('.edit-bar')?.getBoundingClientRect().top;
      const limit = Math.min(visibleHeight(), menuTop ?? Infinity, bar ?? Infinity) - 12;
      const sc = scrollParent(el);
      if (sc && platform() === 'android' && el.closest('.page-body')) {
        const dy = rullTilMarkør(r, sc.getBoundingClientRect(), window.visualViewport?.offsetTop || 0, limit);
        if (dy) sc.scrollBy({ top: dy, behavior: 'instant' });
      } else if (sc && r.bottom > limit) sc.scrollBy({ top: r.bottom - limit, behavior: 'smooth' });
    });
    keep();
    document.addEventListener('input', keep);
    return () => document.removeEventListener('input', keep);
  }, [wide, brett, edit.typing, edit.blk, vp.kb, vp.h, slash]);
  useEffect(() => { // favicon følger valgt appikon
    const svg = iconRef.current?.innerHTML; if (!svg) return;
    let l = document.querySelector('link[rel=icon]'); if (!l) { l = document.createElement('link'); l.rel = 'icon'; document.head.appendChild(l); }
    l.href = 'data:image/svg+xml,' + encodeURIComponent(svg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"'));
    applyNativeIcon(appIcon, svg, false);
  }, [appIcon]);

  const lagreKopi = () => {
    if (!økt.auth.token) return;
    try { settLagringsfeil(!lagreLokalt(localStorage, nøkkel('marg:v1'), data)); }
    catch { settLagringsfeil(true); }
  };
  useEffect(lagreKopi, [data]);
  const lagringsvarsel = (lagringsfeil || lagerVarsel) && <div role="alert" style={{
    position: 'fixed', top: 'calc(env(safe-area-inset-top, 0px) + 8px)', left: '5%', right: '5%',
    zIndex: 9000, padding: 12, borderRadius: 12, background: 'var(--gold-mark)', color: '#0b0b0c', fontSize: 14
  }}>
    Lokal lagring feilet. Hold appen åpen og sjekk ledig plass på enheten.
    <button onClick={() => { lagreKopi(); if (lagerVarsel) varsle(!sync.prøvLagring()); }} style={{ marginLeft: 8 }}>Prøv igjen</button>
  </div>;
  useEffect(() => { if (msgRef.current) msgRef.current.scrollTop = msgRef.current.scrollHeight; }, [msgs, ai]);

  const showToast = t => { clearTimeout(tt.current); setToastS(t); tt.current = setTimeout(() => setToastS(null), 2200); };
  // Sider andre har delt med deg ligger under nøkkelen «s:<eier>:<side>» og lagres rett på eierens arbeidsområde
  const pages = sharedMap ? { ...data.pages, ...sharedMap } : data.pages, page = pages[pageId] || pages.velkommen || Object.values(pages)[0];
  const isPg = screen === 'page' || screen === 'db';
  // iPhone: den nye skrivesiden (toppfelt med ✓ og verktøykapsel, formatkapsel over tastaturet).
  // «Klassisk skriveside» under ⋯ slår den av. iPad, Android, Mac og web har det gamle oppsettet.
  const nySkriv = !wide && platform() === 'ios' && !prefs.klassiskSkriv;
  // Angre og gjør om (skrivesiden på iPhone): øyeblikksbilder av tittel og blokker. Når et nytt steg begynner (pause,
  // annet felt, ny eller slettet blokk, langt steg), står i src/angre.mjs. Ett trykk angrer bare det siste du skrev, ikke hele siden.
  // «fram» er stegene som er angret; de kan gjøres om til du endrer noe nytt.
  const angreRef = useRef({ id: null, forrige: null, stabel: [], fram: [], steg: null, hopp: false });
  const [, angreTikk] = useState(0);
  useEffect(() => {
    const a = angreRef.current, naa = { title: page?.title, blocks: page?.blocks };
    if (a.id !== pageId) { Object.assign(a, { id: pageId, forrige: naa, stabel: [], fram: [], steg: null, hopp: false }); angreTikk(x => x + 1); return; }
    if (a.forrige && (a.forrige.blocks !== naa.blocks || a.forrige.title !== naa.title)) {
      if (a.hopp) a.hopp = false;
      else {
        if (a.fram.length) { a.fram = []; angreTikk(x => x + 1); }
        const { nytt, steg } = nyttSteg(a.steg, a.forrige, naa, Date.now());
        if (nytt) { a.stabel = [...a.stabel.slice(-99), a.forrige]; angreTikk(x => x + 1); }
        a.steg = steg;
      }
    }
    a.forrige = naa;
  }, [pageId, page?.title, page?.blocks]);
  const kanAngre = angreRef.current.id === pageId && angreRef.current.stabel.length > 0;
  const kanGjoreOm = angreRef.current.id === pageId && angreRef.current.fram.length > 0;
  // Markøren blir i teksten: forsvinner blokken med markøren i steget (angret Enter), flyttes markøren til blokken foran
  // (eller tittelen) før blokken fjernes. Da mister ingenting fokus, tastaturet blir oppe og angreknappen blir stående.
  const tilSteg = s => { angreRef.current.hopp = true; angreRef.current.steg = null;
    const a = document.activeElement, skriver = !!a?.isContentEditable && !!a.closest?.('.page-body');
    const bid = skriver ? a.closest('.blk')?.dataset.bid || null : null;
    if (skriver && bid && !(s.blocks || []).some(b => b.id === bid)) {
      const mål = feltEtterSteg(bid, page?.blocks, s.blocks);
      const el = (mål !== 'tittel' && document.querySelector(`[data-bid="${mål}"] .editable`)) || document.querySelector('.page-body [data-tittel]');
      if (el) { el.focus(); caretEnd(el); }
    }
    updPage(pageId, p => ({ ...p, title: s.title, blocks: s.blocks })); angreTikk(x => x + 1);
    requestAnimationFrame(() => { const el = document.activeElement; if (el?.isContentEditable) caretEnd(el); }); };
  const naaSteg = () => ({ title: page?.title, blocks: page?.blocks });
  const angre = () => { const a = angreRef.current; if (a.id !== pageId || !a.stabel.length) return;
    const s = a.stabel[a.stabel.length - 1]; a.stabel = a.stabel.slice(0, -1); a.fram = [...a.fram, naaSteg()]; tilSteg(s); };
  const gjorOm = () => { const a = angreRef.current; if (a.id !== pageId || !a.fram.length) return;
    const s = a.fram[a.fram.length - 1]; a.fram = a.fram.slice(0, -1); a.stabel = [...a.stabel.slice(-49), naaSteg()]; tilSteg(s); };
  // Blokken markøren stod i da ⋯-menyen ble åpnet fra skrivesiden (menyen har da «Blokken med markøren»)
  const [menyBlokk, setMenyBlokk] = useState(null);
  // «Nytt i Skjold Notat» etter en oppdatering (nyheter.mjs). Bare i appen, aldri under innlogging.
  const [nyheter, setNyheter] = useState(() => usette(platform()));
  const nyheterFerdig = () => { merkSett(nyheter.map(n => n.id)); setNyheter([]); };
  // Små menyer fra skrivesiden på iPhone: { type: 'stil' | 'liste' | 'settinn', at, ... }
  const [skrivPop, setSkrivPop] = useState(null);
  const ferdig = () => { setSlash(null); setSkrivPop(null); document.activeElement?.blur?.(); };
  const lukkVedTrykk = useRef(false);
  // «Sett inn» under en blokk med tekst: ny tom blokk først, så blir den gjort om når den finnes (applyType trenger den)
  const [ventType, setVentType] = useState(null);   // { id, t }
  useEffect(() => { if (!ventType) return; const i = (page?.blocks || []).findIndex(b => b.id === ventType.id);
    if (i >= 0) { setVentType(null); applyType(i, ventType.t); } }, [ventType, page?.blocks]);
  const alive = id => pages[id] && !pages[id].trashed;
  const sortIds = ids => prefs.sort === 'alpha' ? [...ids].sort((a, b) => (pages[a].title || '').localeCompare(pages[b].title || '', 'nb'))
    : prefs.sort === 'edited' ? [...ids].sort((a, b) => (pages[b].t || 0) - (pages[a].t || 0)) : ids;

  const open = (id, how) => {
    if (!alive(id)) return;
    if (brett) setExp(x => ({ ...x, ...Object.fromEntries(crumbs(id).map(k => [k,true])) }));
    const loc = { screen: pages[id].db ? 'db' : 'page', pageId: id };
    if (how === 'tab') newTab(loc); else go(loc);
    setMenu(false); setAi(false); setSlash(null); setPeek(null); setComments(false);
    setData(d => ({ ...d, recent: [id, ...d.recent.filter(x => x !== id)].slice(0, 12) }));
  };
  const openWindow = id => { const u = location.href.split('#')[0] + '#page=' + id; if (!window.open(u, '_blank')) showToast('Kunne ikke åpne nytt vindu'); };
  const back = () => { if (cur.back.length) goBack(); else setScreen('home'); setMenu(false); setSlash(null); };

  // Innboks: hendelser fra automatiseringer, møtenotater, import m.m.
  const addInbox = item => {
    setData(d => ({ ...d, inbox: [{ key: uid(), a: '⚡', c: 'var(--s6)', when: new Date().toISOString(), read: false, ...item }, ...(d.inbox || [])].slice(0, 200) }));
    if (prefs.notifyDesktop && 'Notification' in window && Notification.permission === 'granted') new Notification('Skjold Notat', { body: `${item.who} ${item.t}` });
  };
  useEffect(() => {
    window.addEventListener('notat-lagre-delte', delte.sendAlle);
    return () => { window.removeEventListener('notat-lagre-delte', delte.sendAlle); delte.stopp(); };
  }, []);
  const oppdaterAlt = async () => {
    const egne = sync.oppdater();
    const sendt = await delte.sendAlle();
    const [ok, hentet] = await Promise.all([egne, hentDelte.current?.()]);
    if (ok && hentet && sendt && platform() === 'ios') return;
    showToast(!ok ? 'Kunne ikke fullføre synkroniseringen' :
      !hentet || !sendt ? 'Egne notater oppdatert. Sjekk delte sider.' : 'Notatene er oppdatert');
  };
  const updPage = (id, f) => {
    if (id.startsWith('s:')) {
      setSharedMap(m => { const next = { ...m[id], ...f(m[id]), t: Date.now() };
        delte.endre(id, next);
        return { ...m, [id]: next }; });
      return;
    }
    setData(d => ({ ...d, pages: { ...d.pages, [id]: { ...f(d.pages[id]), t: Date.now() } } }));
  };
  const updBlock = (i, patch) => updPage(pageId, p => ({ ...p, blocks: p.blocks.map((b, j) => j === i ? { ...b, ...patch } : b) }));
  // En ny blokk rett etter en blokk i en kolonne havner i samme kolonne (top: utenfor kolonnene)
  const insertBlock = (i, b, top) => { updPage(pageId, p => { const bl = [...p.blocks], prev = bl[i - 1];
    bl.splice(i, 0, !top && prev?.cg != null && b.cg == null ? { ...b, cg: prev.cg, ci: prev.ci || 0 } : b); return { ...p, blocks: bl }; }); setFocus(b.id); };
  const removeBlock = i => updPage(pageId, p => ({ ...p, blocks: normalize(p.blocks.filter((_, j) => j !== i)) }));

  const nySkoleside = (parent, title, skole) => {
    const id = 'p' + uid();
    const p = { parent, title, skole, icon: ikoner[skole.type], props: [], t: Date.now(),
      created: Date.now(), blocks: startblokker(skole.type, uid) };
    setData(d => ({ ...d, pages: { ...d.pages, [id]: p }, priv: parent ? d.priv : [id, ...d.priv],
      recent: [id, ...d.recent].slice(0, 12) }));
    if (parent) setExp(x => ({ ...x, [parent]:true }));
    go({screen:'page',pageId:id});
    setMenu(false);
  };
  const tilSkole = () => {
    const id = Object.keys(data.pages).find(k => alive(k) && !pages[k].arkivert && pages[k].skole?.type === 'skole');
    if (id) open(id);
    else nySkoleside(null, 'Skole', { type:'skole' });
  };
  const newPage = (parent = null, liste = false) => {
    const id = 'p' + uid();
    const b = { id: uid(), type: liste ? 'todo' : 'p', text: '', ...(liste ? {done:false} : {}) };
    setData(d => ({ ...d, pages: { ...d.pages, [id]: { icon: 'doc', title: '', props: [], blocks: [b], parent, t: Date.now(), fullWidth: prefs.fullWidth || undefined } }, priv: parent ? d.priv : [id, ...d.priv] }));
    if (parent) setExp(e => ({ ...e, [parent]: true }));
    go({ screen: 'page', pageId: id }); setAi(false); setFocus('title');
  };
  useWidget(data, sync, !!sync.auth.konto && prefs.widgetKonto === sync.auth.konto, ({action,id}) => {
    setSettings(false); setMenu(false); setAi(false); setPalette(false);
    if (action === 'page') open(id);
    if (action === 'new' || action === 'list') newPage(null,action==='list');
    if (action === 'search') wide ? setPalette(true) : setScreen('search');
    if (action === 'settings') { setSettingsTab('utseende'); setSettings(true); }
  });
  // ---------- Skjold Drive: snarveier til sidene ----------
  // Adressen som åpner en side: der appen er servert fra (nettet), ellers serveradressen (Mac og mobil).
  const appBase = () => webOrigin() ? (location.origin + location.pathname).replace(/\/(index\.html)?$/, '') : data.server.replace(/\/$/, '');
  const leggIDrive = (id, bytt) => {
    const p = pages[id]; if (!p || id.startsWith('s:')) return;
    let drive = bytt ? '' : driveAdresse();
    if (!drive) {
      const v = window.prompt('Adressen til Skjold Drive', driveAdresse() || 'https://drive.eksempel.no');
      if (v == null) return;
      drive = rensAdresse(v); if (!drive) return showToast('Ugyldig adresse');
      huskDrive(drive);
    }
    // Drive lager snarveien (eller oppdaterer navnet) i et lite vindu og lukker det selv.
    openExternal(snarveiUrl(drive, { id, url: sideUrl(appBase(), id), tittel: p.title, utdrag: pageText(p).slice(0, 200), endret: p.t }));
  };
  // Lenker til en side (#page=<id>) som åpnes mens appen kjører
  const openRef = useRef(); openRef.current = id => { if (pages[id]) open(id); };
  const openSoon = (id, title) => setTimeout(() => { openRef.current(id); if (title) setFocus('title'); }, 60);
  useEffect(() => { const f = () => { const id = sideFraHash(location.hash); if (id) openRef.current(id); }; window.addEventListener('hashchange', f); return () => window.removeEventListener('hashchange', f); }, []);
  // «Ny → Notat-side» i Drive: lag siden, vent til den er lagret, og la Drive legge snarveien i mappa
  const nyRef = useRef(lesNy(location.search));
  const statusRef = useRef(sync.status); statusRef.current = sync.status;
  useEffect(() => {
    const ny = nyRef.current;
    if (!ny || !sync.auth.token || sync.status !== 'synket') return;
    nyRef.current = null;
    const id = 'p' + uid();
    setData(d => ({ ...d, pages: { ...d.pages, [id]: { icon: 'doc', title: ny.tittel, props: [], blocks: [{ id: uid(), type: 'p', text: '' }], parent: null, t: Date.now(), fullWidth: prefs.fullWidth || undefined } }, priv: [id, ...d.priv] }));
    go({ screen: 'page', pageId: id }); setAi(false); setFocus(ny.tittel ? null : 'title');
    try { history.replaceState(null, '', location.pathname + '#page=' + id); } catch { /* */ }
    const drive = ny.drive;
    if (!drive) return;
    if (!godkjentDrive(drive)) { if (!window.confirm(`Legge siden i Skjold Drive på ${new URL(drive).host}?`)) return; godkjennDrive(drive); }
    huskDrive(drive);
    showToast('Legger siden i Drive …');
    const start = Date.now(), url = sideUrl(appBase(), id);
    const vent = () => (statusRef.current === 'synket' && Date.now() - start > 1500) || Date.now() - start > 8000
      ? location.replace(snarveiUrl(drive, { id, url, tittel: ny.tittel, mappe: ny.mappe, tilbake: url }))
      : setTimeout(vent, 300);
    setTimeout(vent, 300);
  }, [sync.auth.token, sync.status]);

  const children = id => sortIds(Object.keys(pages).filter(k => !pages[k].trashed && !pages[k].rowOf && (pages[k].parent || null) === id));
  const isDescendant = (anc, id) => { for (let p = pages[id]?.parent; p; p = pages[p]?.parent) if (p === anc) return true; return false; };
  const setParent = (id, parent) => {
    if (id === parent || (parent && isDescendant(id, parent))) { showToast('Kan ikke flytte en side inn i seg selv'); return; }
    updPage(id, p => ({ ...p, parent }));
    setData(d => ({ ...d, priv: parent ? d.priv.filter(x => x !== id) : d.priv.includes(id) ? d.priv : [...d.priv, id] }));
    if (parent) setExp(e => ({ ...e, [parent]: true }));
    showToast(parent ? `Flyttet inn i «${pages[parent].title || 'Uten tittel'}»` : 'Flyttet til toppnivå');
  };
  // Papirkurv: sletting flytter siden (og undersidene) dit; tømmes etter 30 dager
  const subtree = id => [id, ...Object.keys(pages).filter(k => pages[k].parent === id).flatMap(subtree)];
  const deletePage = (id = pageId) => {
    const ids = subtree(id), now = Date.now();
    haptikk.advarsel();
    setData(d => ({ ...d, pages: Object.fromEntries(Object.entries(d.pages).map(([k, p]) => [k, ids.includes(k) ? { ...p, trashed: now, t: now } : p])) }));
    if (ids.includes(pageId) && isPg) setScreen('home'); showToast('Flyttet til papirkurven');
  };
  const restorePage = id => { const ids = subtree(id); setData(d => ({ ...d, pages: Object.fromEntries(Object.entries(d.pages).map(([k, p]) => [k, ids.includes(k) ? { ...p, trashed: undefined, t: Date.now(), parent: k === id && p.parent && d.pages[p.parent]?.trashed ? null : p.parent } : p])) })); showToast('Gjenopprettet'); };
  const purgePage = id => setData(d => { const p = { ...d.pages }; for (const k of subtree(id)) delete p[k]; return { ...d, pages: p, recent: d.recent.filter(x => p[x]), priv: d.priv.filter(x => p[x]) }; });
  useEffect(() => { const old = Object.keys(pages).filter(k => pages[k].trashed && Date.now() - pages[k].trashed > 30 * 864e5); if (old.length) setData(d => { const p = { ...d.pages }; old.forEach(k => delete p[k]); return { ...d, pages: p }; }); }, []);
  const saveTemplate = id => { const p = pages[id]; setData(d => ({ ...d, templates: [...(d.templates || []), { id: uid(), title: p.title || 'Uten tittel', icon: p.icon, cover: p.cover, blocks: (p.blocks || []).map(b => ({ ...b, done: false })) }] })); showToast('Lagret som mal'); };
  const fromTemplate = (tpl, parent = null) => {
    const id = 'p' + uid();
    setData(d => ({ ...d, pages: { ...d.pages, [id]: { icon: tpl.icon || 'doc', cover: tpl.cover, title: tpl.title, props: [], blocks: tpl.blocks.map(b => ({ ...b, id: uid() })), parent, t: Date.now() } }, priv: parent ? d.priv : [id, ...d.priv] }));
    go({ screen: 'page', pageId: id }); setModal(null); showToast('Ny side fra mal');
  };
  const duplicate = id => {
    const nid = 'p' + uid(), src = pages[id];
    setData(d => ({ ...d, pages: { ...d.pages, [nid]: { ...src, title: (src.title || 'Uten tittel') + ' (kopi)', blocks: (src.blocks || []).map(b => ({ ...b, id: uid() })), fav: false, t: Date.now() } }, priv: src.parent ? d.priv : [...d.priv, nid] }));
    showToast('Duplisert');
  };

  // ---------- Databaser: rader er sider med rowOf, verdier i vals ----------
  const setSchema = (dbId, f) => updPage(dbId, p => ({ ...p, schema: f(p.schema || { props: [], views: [] }) }));
  const addRow = (dbId, vals = {}, title = '') => {
    if (!pages[dbId] || dbId.startsWith('s:')) { showToast('Databasen kan ikke endres her'); return null; }
    const id = 'r' + uid(), now = Date.now();
    setData(d => { const pg = { ...d.pages, [id]: { icon: '', title, rowOf: dbId, vals: {}, blocks: [{ id: uid(), type: 'p', text: '' }], created: now, t: now } };
      applyPatch(pg, id, vals); return { ...d, pages: pg }; });
    return id;
  };
  // Endrer verdier på en rad. Toveis relasjoner oppdateres på begge sider, og automatiseringer kjøres.
  const setVals = (rowId, patch) => {
    const row = pages[rowId]; if (!row?.rowOf) return;
    const schema = schemaOf(pages, row.rowOf), sp = statusProp(schema);
    let extra = {}, top = false;
    if (sp && sp.id in patch && patch[sp.id] && patch[sp.id] !== row.vals?.[sp.id]) for (const a of (data.automations || []).filter(a => a.on && a.when === patch[sp.id] && (!a.db || a.db === row.rowOf))) {
      const dp = dateProp(schema);
      if (a.action === 'today' && dp) extra[dp.id] = isoDay(new Date());
      if (a.action === 'week' && dp) { const d = new Date((row.vals?.[dp.id] || isoDay(new Date())) + 'T12:00'); d.setDate(d.getDate() + 7); extra[dp.id] = isoDay(d); }
      if (a.action === 'top') top = true;
      if (a.action === 'notify') addInbox({ who: 'Automatisering', t: `flyttet «${row.title || 'Uten tittel'}» til ${patch[sp.id]}`, page: pages[row.rowOf]?.title || 'Database', id: rowId });
      showToast('⚡ ' + a.label.split('→')[1].trim());
    }
    setData(d => { const pg = { ...d.pages }; if (!pg[rowId]) return d; applyPatch(pg, rowId, patch, extra, top); return { ...d, pages: pg }; });
  };
  function applyPatch(pg, rowId, patch, extra = {}, top = false) {
      const r = pg[rowId], sc = pg[r.rowOf]?.schema || { props: [] }, now = Date.now();
      for (const [k, v] of Object.entries(patch)) { const pr = sc.props.find(p => p.id === k);
        if (pr?.type !== 'relation' || !pr.pair) continue;
        const old = r.vals?.[k] || [], nv = v || [];
        for (const t of nv.filter(x => !old.includes(x))) if (pg[t]) pg[t] = { ...pg[t], vals: { ...pg[t].vals, [pr.pair]: [...new Set([...(pg[t].vals?.[pr.pair] || []), rowId])] }, t: now };
        for (const t of old.filter(x => !nv.includes(x))) if (pg[t]) pg[t] = { ...pg[t], vals: { ...pg[t].vals, [pr.pair]: (pg[t].vals?.[pr.pair] || []).filter(x => x !== rowId) }, t: now };
      }
      const minOrder = top ? Math.min(0, ...Object.values(pg).filter(p => p.rowOf === r.rowOf).map(p => p.order ?? p.created ?? 0)) - 1 : undefined;
      pg[rowId] = { ...r, vals: { ...r.vals, ...patch, ...extra }, ...(top ? { order: minOrder } : {}), t: now };
  }
  const newDatabase = (parent, type = 'table', convert) => {
    const id = convert || 'd' + uid(), sc = newSchema(type);
    if (convert) updPage(id, p => ({ ...p, db: true, schema: sc, icon: p.icon === 'doc' ? 'db' : p.icon, blocks: [] }));
    else setData(d => ({ ...d, pages: { ...d.pages, [id]: { icon: 'db', title: '', db: true, schema: sc, parent, blocks: [], t: Date.now() } }, priv: parent ? d.priv : [id, ...d.priv] }));
    if (parent) setExp(e => ({ ...e, [parent]: true }));
    return id;
  };
  const people = usePeople();
  const dbOps = {
    setSchema, addRow, setVals, open: id => open(id), toast: showToast, skjoldEvents: skjoldCal.events,
    setTitle: (id, t) => updPage(id, p => ({ ...p, title: t })),
    removeRow: id => { const now = Date.now(); setData(d => ({ ...d, pages: { ...d.pages, [id]: { ...d.pages[id], trashed: now, t: now } } })); showToast('Raden er flyttet til papirkurven'); },
    automations: dbId => setModal({ type: 'automations', db: dbId }),
    autofill: dbId => autofill(dbId),
    lockDb: dbId => updPage(dbId, p => ({ ...p, locked: !p.locked })),
    // Fokusvisning for en database som helside: skjuler sidestolpen (samme som ⌘\)
    fokus: () => setPref('sbHidden', !prefs.sbHidden)
  };

  const ctx = isPg ? (page.title || 'Uten tittel') : null;
  // KI-en får lenker som [[Tittel]], ikke [[#id]] (serveren gjør det samme som sikring)
  const pageText = p => forAi((p.blocks || []).map(b => b.text + (b.body ? '\n' + b.body : '')).join('\n'), pages);
  const reply = qq => /karnaugh/i.test(qq) ? 'Tre øvingsoppgaver:\n\n1. F(A,B,C,D) = Σm(0,2,5,7,8,10,13,15)\n2. F(A,B,C) = Σm(0,1,2,4,6) med X på 7\n3. Finn minimal POS for Σm(1,3,4,6)\n\nSkal jeg legge dem i Eksamensøving?'
    : /uke/i.test(qq) ? 'Denne uken:\n• Tir 09:00 Lab ELEK1100\n• Tir 14:00 Gruppemøte Øving 7\n• Ons 12:15 Forelesning MATA1100\n• Ons 23:59 Frist Øving 7\n\nKilder: Kalender · Øving 7 · Møtenotater 27. okt.'
    : /oppsummer/i.test(qq) ? `«${ctx || 'Øving 7'}» kort fortalt: ${(page.blocks || []).filter(b => b.type === 'p' || b.type === 'callout').map(b => b.text).slice(0, 2).join(' ') || 'Ingen tekst å oppsummere ennå.'}`
    : /minterm/i.test(qq) ? 'Fant 2 notater: «Booleske funksjoner, minterm og maksterm» og «Booleske forenklinger og Karnaugh-diagram».'
    : `Fikk ikke kontakt med ${data.server}. Logg inn og sjekk AI under Innstillinger.`;
  const ask = async qq => {
    setAi(true); setInput(''); setQ('');
    setMsgs(m => [...m, { r: 'u', t: qq }, { r: 'a', t: '…' }]);
    const set = t => setMsgs(m => { const n = [...m]; n[n.length - 1] = { r: 'a', t }; return n; });
    try {
      const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), 20000);
      const res = await fetch(data.server.replace(/\/$/, '') + '/api/ai', { method: 'POST', signal: ctl.signal, headers: { 'Content-Type': 'application/json', ...sync.authHeader },
        body: JSON.stringify({ model: valgtModell, prompt: qq, context: isPg ? { pageId, text: pageText(page), private: !!page.private } : { workspace: true } }) });
      clearTimeout(to);
      if (res.status !== 200 && res.status !== 0) { const j = await res.json().catch(() => ({})); if (j.error) { set(j.error); return; } }
      if (!res.ok || !res.body) throw new Error();
      const rd = res.body.getReader(), dec = new TextDecoder(); let acc = '';
      for (;;) { const { done, value } = await rd.read(); if (done) break; acc += dec.decode(value, { stream: true }); set(acc); }
      if (!acc) throw new Error();
    } catch { setTimeout(() => set(reply(qq)), 400); }
  };
  const askText = async (prompt, context = { workspace: true }) => {
    const res = await fetch(data.server.replace(/\/$/, '') + '/api/ai', { method: 'POST', headers: { 'Content-Type': 'application/json', ...sync.authHeader }, body: JSON.stringify({ model: valgtModell, prompt, context }) });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'AI svarte ikke');
    return (await res.text()).trim();
  };
  // KI-autofyll: fyller ut tekst-egenskaper merket «ai» for rader som mangler verdi
  const autofill = async dbId => {
    if (!sync.auth.token) return showToast('Logg inn for å bruke KI');
    const sc = schemaOf(pages, dbId), prop = sc.props.find(p => p.ai); if (!prop) return;
    setFilling(true); showToast('Fyller ut med KI …');
    try { for (const [id, r] of dbRows(pages, dbId).filter(([, r]) => !r.vals?.[prop.id])) {
      const ctxt = sc.props.filter(p => p.id !== prop.id && r.vals?.[p.id] != null).map(p => `${p.name}: ${Array.isArray(r.vals[p.id]) ? r.vals[p.id].map(x => pages[x]?.title || x).join(', ') : r.vals[p.id]}`).join('; ');
      const t = await askText(`Skriv ett kort ${prop.name.toLowerCase()} (maks 12 ord, norsk, ingen innledning) av «${r.title}». ${ctxt}`);
      setVals(id, { [prop.id]: t.split('\n')[0].slice(0, 140) }); } showToast('KI-autofyll ferdig'); }
    catch (e) { showToast(e.message); }
    setFilling(false);
  };
  // Kalenderabonnement (ICS) fra serveren
  // Feiler et kall, vises feilen i kalenderen (før ble den bare tom). Forrige hendelser beholdes til neste svar.
  const kalFeil = e => !e || e instanceof TypeError || !e.message ? 'Fikk ikke kontakt med serveren' : e.message;
  const loadIcs = () => api('/api/calendar').then(r => { setCalEvents(r.events || []); setIcsCal({ kilder: r.kilder ?? (r.events?.length ? 1 : 0), feil: (r.errors || []).length, error: null }); })
    .catch(e => setIcsCal(c => ({ ...c, error: kalFeil(e) })));
  const loadSkjoldCal = () => api('/api/kalender/skjold').then(r => setSkjoldCal({ connected: !!r.connected, events: r.events || [], error: r.error || null }))
    .catch(e => setSkjoldCal(c => ({ ...c, error: kalFeil(e) })));
  const loadGoogleCal = () => api('/api/google/hendelser').then(r => setGoogleCal({ connected: !!r.connected, events: r.events || [], error: r.error || null, tilbud: !!r.tilbud }))
    .catch(e => setGoogleCal(c => ({ ...c, error: c.connected ? kalFeil(e) : null })));
  useEffect(() => { if (sync.auth.token) { loadIcs(); loadSkjoldCal(); loadGoogleCal(); } }, [sync.auth.token, data.server, screen === 'cal' || screen === 'db']);
  // Skjemaet lager og endrer hendelser i Skjold Kalender eller i Google Kalender (kalForm.kilde).
  // Google Kalender er koblet til Skjold-kontoen, men Notat har ikke fått lov ennå: ett trykk her, så samtykkesiden i Skjold Cloud.
  const [googleVenter, setGoogleVenter] = useState(false);
  const brukGoogle = async () => {
    setGoogleVenter(true);
    try {
      const r = await api('/api/google/konto', { method: 'POST', body: JSON.stringify({ app: isCapacitor() }) });
      if (r.consent && r.url) {
        const vindu = await openLoginWindow(r.url);
        let lukket = false; vindu.lukket.then(() => { lukket = true; });
        for (let i = 0; i < 300; i++) {
          await new Promise(ok => setTimeout(ok, 2000));
          const st = await api('/api/google/konto').catch(() => null);
          if (st?.connected) { vindu.lukk(); break; }
          if (lukket) break;
        }
      }
      await loadGoogleCal();
    } catch (e) { showToast(e.message); } finally { setGoogleVenter(false); }
  };
  const KILDE = { skjold: ['Skjold Kalender', '/api/kalender/skjold', () => loadSkjoldCal()], google: ['Google Kalender', '/api/google/hendelser', () => loadGoogleCal()] };
  const saveKalForm = async () => {
    const f = kalForm; if (!f?.title?.trim() || !f.date) return showToast('Skriv tittel og dato');
    const [navn, sti, last] = KILDE[f.kilde || 'skjold'];
    const body = { action: f.id ? 'update' : 'create', id: f.id, title: f.title.trim(), date: f.date, allDay: !f.start, ...(f.start ? { start: f.start, ...(f.end ? { end: f.end } : {}) } : {}) };
    try { await api(sti, { method: 'POST', body: JSON.stringify(body) }); setKalForm(null); showToast(f.id ? `Endret i ${navn}` : `Lagt til i ${navn}`); last(); }
    catch (e) { showToast(e.message); }
  };
  const deleteKal = async (id, kilde = 'skjold') => {
    const [navn, sti, last] = KILDE[kilde];
    if (!confirm(`Slette hendelsen i ${navn}?`)) return;
    try { await api(sti, { method: 'POST', body: JSON.stringify({ action: 'delete', id }) }); setKalForm(null); showToast(`Slettet i ${navn}`); last(); }
    catch (e) { showToast(e.message); }
  };
  // ⌘K / Ctrl K åpner søk, ⌘[ / ⌘] blar i historikken
  useEffect(() => {
    const f = e => { if (!(e.metaKey || e.ctrlKey)) return;
      if (e.key === 'k') { e.preventDefault(); if (wide) setPalette(p => !p); else setScreen('search'); }
      if (e.key === '\\' && wide) { e.preventDefault(); setPref('sbHidden', !prefs.sbHidden); }
      if (e.key === '[') { e.preventDefault(); goBack(); } if (e.key === ']') { e.preventDefault(); goFwd(); }
      if (e.key === 't' && wide) { e.preventDefault(); newTab(); }
      if (e.key === '/' && wide && !e.target.closest?.('.editable')) { e.preventDefault(); setHjelp(h => !h); } };
    window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f);
  });
  // Tilbake-knappen på Android: lukker først det som ligger øverst (menyer, dialoger), så går den tilbake.
  useEffect(() => setBackHandler(() => {
    if (document.querySelector('[data-pop]')) { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); return true; }
    const close = [[slash !== null, () => { setSlash(null); setSlashQ(''); }], [linkQ, () => setLinkQ(null)], [blockMenu, () => { setBlockMenu(null); setBmSub(null); setBmQ(''); }],
      [mathEd, () => setMathEd(null)], [palette, () => setPalette(false)], [handlinger, () => setHandlinger(false)], [nbMeny, () => setNbMeny(false)], [picker, () => setPicker(null)], [ctxMenu, () => setCtxMenu(null)], [langMeny, () => setLangMeny(null)], [flere.valg, flere.tilbake], [deadLink, () => setDeadLink(null)],
      [syncedPick !== null, () => setSyncedPick(null)], [cover, () => setCover(false)], [modal, () => setModal(null)], [menu, () => setMenu(false)], [ai, () => setAi(false)],
      [settings, () => setSettings(false)], [peek, () => setPeek(null)], [comments, () => setComments(false)]].find(([open]) => open);
    if (close) { close[1](); return true; }
    if (!sync.auth.token) return false;
    if (cur.back.length) { goBack(); return true; }
    if (screen !== 'home') { setScreen('home'); return true; }
    return false;
  }));
  // Appmenyen i Mac-appen (electron/main.cjs). Snarveiene i menyen når ikke tastaturlytteren over.
  const menuAction = useRef();
  menuAction.current = a => {
    if (!sync.auth.token) return;
    const pg = isPg && page && !page.db ? page : null;
    ({ 'ny-side': () => newPage(), 'ny-fane': () => newTab(), sok: () => setPalette(true), palett: () => setPalette(p => !p), innstillinger: () => setSettings(true),
      sidepanel: () => setPref('sbHidden', !prefs.sbHidden), sidekart: () => setScreen('graph'), tilbake: goBack, frem: goFwd,
      'lukk-fane': () => tabs.length > 1 ? closeTab(cur.id) : window.close(), 'neste-fane': () => stepTab(1), 'forrige-fane': () => stepTab(-1),
      'ny-chat': () => { nyChat(); setAi(true); }, ki: () => setAi(true), hjelp: () => setHjelp(true),
      hjem: () => setScreen('home'), kalender: () => setScreen('cal'), innboks: () => setScreen('inbox'),
      'skriv-ut': () => pg ? printPages([pg], fileUrl, pages) : showToast('Åpne en side for å skrive den ut'),
      pdf: () => pg ? printPages([pg], fileUrl, pages, { pdf: true }) : showToast('Åpne en side for å eksportere den') })[a]?.();
  };
  useEffect(() => window.margDesktop?.onMenu?.(a => menuAction.current(a)), []);
  // Innholdsoversikten til høyre (bredt oppsett): overskriftene på siden, og den du har kommet til
  const [tocAkt, setTocAkt] = useState(null);
  const tocHeads = wide && screen === 'page' && page && !page.db ? (page.blocks || []).filter(b => ['h', 'h2', 'h3'].includes(b.type) && (b.text || '').trim()) : [];
  const tocKey = tocHeads.map(b => b.id).join(',');
  useEffect(() => {
    const sc = document.querySelector('.innhold-rull'); if (!sc || !tocKey) return;
    const ids = tocKey.split(',');
    const f = () => { const top = sc.getBoundingClientRect().top + 90; let akt = ids[0];
      for (const id of ids) { const el = sc.querySelector(`[data-bid="${id}"]`); if (el && el.getBoundingClientRect().top <= top) akt = id; }
      setTocAkt(a => a === akt ? a : akt); };
    f(); sc.addEventListener('scroll', f, { passive: true }); return () => sc.removeEventListener('scroll', f);
  }, [tocKey, pageId]);
  const sugg = [['📝', ctx ? 'Oppsummer denne siden' : 'Oppsummer Øving 7'], ['🗺️', 'Lag øvingsoppgaver om Karnaugh'], ['🔎', 'Finn notatene mine om minterm'], ['📅', 'Hva har jeg denne uken?']];

  // ---------- pieces ----------
  // Langt trykk på en side i lista (mobil): glassmenyen under (LangMeny). Flytter fingeren seg, er det rulling.
  const langtTrykk = id => ({
    onPointerDown: e => { const l = langt.current, el = e.currentTarget; clearTimeout(l.t); l.av = false; l.x = e.clientX; l.y = e.clientY;
      l.t = setTimeout(() => {
        if (!el.isConnected) return;
        l.av = true;
        // WebKit kan ha markert hele dokumentet før menyen åpnes.
        window.getSelection()?.removeAllRanges();
        haptikk.middels();
        const at = el.getBoundingClientRect();
        if (brett) setCtxMenu({ id, x:at.left, y:at.bottom });
        else setLangMeny({ id, at });
      }, 450); },
    onPointerMove: e => { const l = langt.current; if (Math.abs(e.clientX - l.x) > 8 || Math.abs(e.clientY - l.y) > 8) clearTimeout(l.t); },
    onPointerUp: () => clearTimeout(langt.current.t), onPointerCancel: () => clearTimeout(langt.current.t),
  });
  const LangMeny = () => { const lm = langVist; if (!lm) return null; const id = lm.id, p = pages[id]; if (!p) return null;
    const lukk = () => setLangMeny(null), kids = children(id), at = lm.at;
    const W = Math.min(290, window.innerWidth - 28), H = visibleHeight(), under = H - at.bottom >= at.top;
    const pos = { left: Math.max(14, Math.min(at.left + 22, window.innerWidth - W - 14)), ...(under ? { top: at.bottom + 4, maxHeight: H - at.bottom - 20 } : { bottom: window.innerHeight - at.top + 4, maxHeight: at.top - 20 }) };
    const rad = (l, ic, f, { rod, pil, holde } = {}) => <div key={l} role="menuitem" className="press gm-rad" onClick={() => { f(); if (!holde) lukk(); }}
      style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 48, padding: '0 14px', borderRadius: 20, fontSize: 17, color: rod ? 'var(--red-fg)' : 'var(--text)' }}>
      <span style={{ width: 24, display: 'grid', placeItems: 'center', color: rod ? 'var(--red-fg)' : 'var(--gm-ikon)', flex: 'none' }}>{ic}</span>
      <span style={{ flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{l}</span>
      {pil && <span style={{ display: 'flex', color: 'var(--faint)' }}><Icon.chevron size={14} /></span>}</div>;
    const sep = k => <div key={k} className="gm-sep" />;
    return <><div className={langUt ? 'lukker' : undefined} onClick={lukk} onContextMenu={e => { e.preventDefault(); lukk(); }} style={{ position: 'fixed', inset: 0, zIndex: 44 }} />
      <div role="menu" aria-label={'Valg for ' + (p.title || 'Uten tittel')} className={'glass-meny' + (langUt ? ' lukker' : '')} style={{ position: 'fixed', zIndex: 45, width: W, boxSizing: 'border-box', overflow: 'auto', transformOrigin: under ? 'top left' : 'bottom left', ...pos }}>
        {lm.sub ? <>
          {rad(p.title || 'Uten tittel', <Icon.chevronLeft size={16} />, () => setLangMeny(m => ({ ...m, sub: false })), { holde: true })}{sep('s')}
          {kids.length ? kids.map(k => rad(pages[k].title || 'Uten tittel', <PageIcon icon={pages[k].icon} size={18} />, () => open(k)))
            : <div style={{ padding: '12px 14px', fontSize: 15, color: 'var(--muted)' }}>Ingen undersider ennå</div>}
        </> : <>
          {kanVelgesPåMobil(p) && rad('Velg flere', <SkrivIkon.liste size={20} />, () => flere.start(id))}
          {rad('Vis undersider', <Icon.doc size={20} />, () => setLangMeny(m => ({ ...m, sub: true })), { pil: true, holde: true })}
          {sep('a')}
          {rad('Legg til side', <Icon.plus size={20} />, () => newPage(id))}
          {rad('Kopier lenke', <Icon.link size={20} />, () => copyLink(id))}
          {rad('Favoritt', <Icon.star size={20} on={!!p.fav} />, () => { updPage(id, x => ({ ...x, fav: !x.fav })); showToast(p.fav ? 'Fjernet fra favoritter' : 'Lagt til i favoritter'); })}
          {!(p.db || p.shared || id.startsWith('s:')) && rad('Slett', <Icon.trash size={20} />, () => deletePage(id), { rod: true })}
          {sep('b')}
          {rad('Mer', <SkrivIkon.mer size={22} />, () => setCtxMenu({ id, x: at.left + 22, y: at.bottom }))}
          {sep('c')}
          {rad('Spør KI', <Icon.sparkle size={20} />, () => { open(id); setAi(true); })}
        </>}
      </div></>; };
  const mobilTrykk = id => {
    if (flere.valg) {
      const mulig = kanVelgesPåMobil(pages[id]);
      return {
        'aria-pressed': mulig ? flere.valg.has(id) : undefined,
        'aria-disabled': !mulig,
        onContextMenu: e => e.preventDefault(),
        onClick: () => { if (mulig) flere.veksle(id); },
      };
    }
    return {
      ...langtTrykk(id),
      onContextMenu: e => {
        e.preventDefault();
        if (brett && !langt.current.av) {
          clearTimeout(langt.current.t);
          langt.current.av = true;
          setCtxMenu({id, x:e.clientX, y:e.clientY});
        }
      },
      onClick: () => {
        if (langt.current.av) { langt.current.av = false; return; }
        open(id);
      },
    };
  };
  const row = id => { const p = pages[id]; if (!p || p.trashed) return null;
    return <div key={id} className="press mobil-siderad" role="button" {...mobilTrykk(id)} style={{ display: 'flex', alignItems: 'center', gap: 15, height: 50, padding: '0 22px', cursor: 'pointer' }}>
      <span style={{ width: 28, flex: 'none', display: 'grid', placeItems: 'center', color: 'var(--muted2)' }}><PageIcon icon={p.icon} size={23} /></span>
      <span style={{ fontSize: 17.5, fontWeight: 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.title || 'Uten tittel'}</span>
    </div>; };

  const mobilValg = brett ? (!prefs.sbHidden && 'brett-' + brettFane)
    : !wide && screen === 'home' && 'telefon';
  const flere = useFlervalg({ data, setData, åpne:open, setExp, aktiv:isPg ? pageId : null,
    hjem:() => setScreen('home'), varsel:showToast, mobil:mobilValg, synlig:wide && !nettbrett && !prefs.sbHidden });
  // Sidetre for iPad/Mac: undersider, dra og slipp, kontekstmeny og ikonvelger
  const treeRow = (id, depth = 0) => { const p = pages[id]; if (!p || p.trashed) return null;
    const kids = children(id), open_ = !!exp[id], act = isPg && id === pageId, over = drag.over === id && drag.id !== id;
    return <div key={id}>
      <div className="press tree-row" draggable={!flere.valg && renaming !== id}
        data-valgrad={kanVelges(data.pages[id]) ? id : undefined}
        data-valgt={flere.valg && kanVelges(data.pages[id]) ? flere.valg.has(id) : undefined}
        onDragStart={e => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', id); setDrag({ id, over: null }); }}
        onDragEnd={() => setDrag({ id: null, over: null })}
        onDragOver={e => { e.preventDefault(); if (drag.over !== id) setDrag(d => ({ ...d, over: id })); }}
        onDrop={e => { e.preventDefault(); e.stopPropagation(); const src = e.dataTransfer.getData('text/plain'); setDrag({ id: null, over: null }); if (src && src !== id) setParent(src, id); }}
        onClick={e => renaming !== id && flere.klikk(e,id)} onAuxClick={e => e.button === 1 && open(id, 'tab')}
        onContextMenu={e => { e.preventDefault(); setCtxMenu({ id, x: e.clientX, y: e.clientY }); }}
        style={{ display: 'flex', alignItems: 'center', gap: nettbrett ? 8 : 4, height: nettbrett ? 44 : 30, paddingLeft: 6 + depth * 14, paddingRight: 6, margin: nettbrett ? '0 10px' : '0 6px', borderRadius: nettbrett ? 10 : 6, cursor: 'pointer', background: over ? 'var(--accent-bg)' : act ? 'var(--s3)' : 'transparent', boxShadow: over ? 'inset 0 0 0 1px var(--accent)' : 'none' }}>
        <span onClick={e => { e.stopPropagation(); setExp(x => ({ ...x, [id]: !open_ })); }} style={{ width: 16, flex: 'none', color: 'var(--faint)', fontSize: 10, textAlign: 'center', visibility: kids.length ? 'visible' : 'hidden', transform: open_ ? 'rotate(90deg)' : 'none' }} className="pil-snu">▶</span>
        {flere.valg && kanVelges(data.pages[id]) && <span className="fv-boks">{flere.valg.has(id) ? '✓' : ''}</span>}
        <span onClick={e => { if (flere.valg || e.shiftKey || e.ctrlKey || e.metaKey) return; e.stopPropagation(); setPicker({ id, x: e.clientX, y: e.clientY + 12 }); }} title="Endre ikon"  style={{ width: nettbrett ? 26 : 22, flex: 'none', display: 'grid', placeItems: 'center', color: 'var(--muted2)' }}><PageIcon icon={p.icon} size={nettbrett ? 19 : 15} /></span>
        {renaming === id
          ? <input autoFocus defaultValue={p.title} onClick={e => e.stopPropagation()} onBlur={e => { updPage(id, x => ({ ...x, title: e.target.value })); setRenaming(null); }}
              onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setRenaming(null); }}
              style={{ flex: 1, minWidth: 0, height: 22, border: 0, borderRadius: 4, background: 'var(--s4)', color: 'var(--text)', font: 'inherit', fontSize: 14, padding: '0 6px', outline: '1px solid var(--accent)' }} />
          : <span style={{ flex: 1, minWidth: 0, fontSize: nettbrett ? 16.5 : 14, fontWeight: nettbrett ? 600 : 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', color: act ? 'var(--text)' : 'var(--text2)' }}>{p.title || 'Uten tittel'}{p.private && <span title="Privat – bare lokal AI" style={{ marginLeft: 5, fontSize: 11 }}>🔒</span>}</span>}
        {p.shared && <PersonAvatar email={p.shared.owner} name={p.shared.ownerName} src={p.shared.ownerPicture} size={20} bg={act ? 'var(--s3)' : 'var(--s1)'} title={'Delt av ' + (p.shared.ownerName || p.shared.owner)} />}
        <span className="hover-show" onClick={e => { e.stopPropagation(); setCtxMenu({ id, x: e.clientX, y: e.clientY }); }} style={{ color: 'var(--muted)', letterSpacing: 1, padding: '0 3px' }}>···</span>
        <span className="hover-show" onClick={e => { e.stopPropagation(); newPage(id); }} title="Legg til underside" style={{ color: 'var(--muted)', fontSize: 15, padding: '0 3px' }}>+</span>
      </div>
      {open_ && kids.map(k => treeRow(k, depth + 1))}
    </div>; };
  const dropZone = (name, f) => ({
    onDragOver: e => { e.preventDefault(); if (drag.over !== name) setDrag(d => ({ ...d, over: name })); },
    onDrop: e => { e.preventDefault(); const src = e.dataTransfer.getData('text/plain'); setDrag({ id: null, over: null }); if (src) f(src); }
  });
  const sectionHead = (name, extra, dz) => { const op = !closed[name];
    return <div {...(dz || {})} className="sb-seksjon" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: nettbrett ? '18px 20px 6px' : wide ? '16px 18px 4px' : '22px 24px 6px', borderRadius: 6, background: dz && drag.over === name ? 'var(--blue-bg)' : 'transparent' }}>
      <span onClick={() => setClosed(c => ({ ...c, [name]: op }))} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: nettbrett ? 15 : wide ? 12.5 : 15, fontWeight: 600, color: 'var(--muted)', cursor: 'pointer' }}>{name} <span className="pil-snu" style={{ fontSize: 11, transform: op ? 'none' : 'rotate(-90deg)' }}>⌄</span></span>
      {extra}
    </div>; };
  const roots = sortIds(Object.keys(pages).filter(k => !pages[k].parent && !pages[k].rowOf && !pages[k].trashed && !pages[k].shared));
  const favs = Object.keys(pages).filter(k => pages[k].fav && !pages[k].trashed);
  const sharedIds = Object.keys(sharedMap || {});
  const trashCount = Object.values(pages).filter(p => p.trashed).length;
  const sidebarTree = <>
    {prefs.sbFav && favs.length > 0 && <div>{sectionHead('Favoritter')}{!closed.Favoritter && favs.map(id => treeRow(id))}</div>}
    {prefs.sbRecent && <div>{sectionHead('Nylige')}{!closed.Nylige && <>{data.recent.filter(alive).slice(0, 6).map(id => treeRow(id))}
      {data.recent.filter(alive).length > 6 && <div className="press" onClick={() => setPalette(true)} style={{ display: 'flex', alignItems: 'center', gap: 10, height: 30, padding: '0 10px', margin: '0 6px', borderRadius: 6, cursor: 'pointer', fontSize: 14, color: 'var(--muted)' }}><span style={{ width: 22, textAlign: 'center' }}>···</span>Se alle</div>}</>}</div>}
    <div>{sectionHead('Privat', <span className="press sb-pluss" title="Ny side" onClick={() => newPage()} style={{ color: 'var(--muted)', cursor: 'pointer', width: 22, height: 22, display: 'grid', placeItems: 'center', borderRadius: 5 }}><Icon.plus size={14} /></span>, dropZone('Privat', id => setParent(id, null)))}
      {!closed.Privat && roots.map(id => treeRow(id))}</div>
    <div>{sectionHead('Delt')}{!closed.Delt && (sharedIds.length ? sharedIds.map(id => treeRow(id))
      : <div className="press" onClick={() => isPg ? setModal({ type: 'share' }) : (setSettingsTab('personer'), setSettings(true))} style={{ display: 'flex', alignItems: 'center', gap: 10, height: 30, padding: '0 10px', margin: '0 6px', borderRadius: 6, cursor: 'pointer', fontSize: 14, color: 'var(--muted)' }}><span style={{ width: 22, display: 'grid', placeItems: 'center' }}><Icon.plus size={14} /></span>Begynn å samarbeide</div>)}</div>
  </>;
  const mobilkort = !wide && ['ios', 'android'].includes(platform());
  const sections = [...(mobilkort ? [] : [['Nylige', data.recent.filter(alive)]]), ['Privat', sortIds(data.priv.filter(id => alive(id) && !pages[id]?.parent))], ...(sharedIds.length ? [['Delt med meg', sharedIds]] : [])].map(([name, ids]) =>
    <div key={name}>{sectionHead(name, name === 'Privat' && <span onClick={() => newPage()} style={{ color: 'var(--muted)', fontSize: 18, cursor: 'pointer' }}>+</span>)}
      {!closed[name] && ids.filter(id => pages[id]).map(row)}</div>);

  const unread = (data.inbox || []).filter(n => !n.read).length;
  const quick = [['skole', 'Skole', Icon.book], ['graph', 'Sidekart', Icon.graph], ...(trashCount ? [['trash', 'Papirkurv', () => <span style={{ fontSize: 20 }}>🗑️</span>]] : [])];
  const Home = () => <div>
    {mobilkort && prefs.sbRecent && <NyligeKort mobil trykk={mobilTrykk} siste={data.recent.filter(id => alive(id) && !pages[id].arkivert)}
      pages={pages} PageIcon={PageIcon} visNylige={!closed.Nylige}
      veksle={() => setClosed(c => ({ ...c, Nylige: !c.Nylige }))}/>}
    <div style={{ paddingTop: 10 }}>{quick.map(([k, l, Ic]) => <div key={k} className="press" onClick={() => k === 'skole' ? tilSkole() : setScreen(k)} style={{ display: 'flex', alignItems: 'center', gap: 15, height: 50, padding: '0 22px', cursor: 'pointer' }}>
      <span style={{ width: 28, display: 'grid', placeItems: 'center', color: 'var(--muted2)' }}><Ic /></span><span style={{ fontSize: 17.5, fontWeight: 500 }}>{l}</span>
      {k === 'inbox' && unread > 0 && <span style={{ marginLeft: 'auto', fontSize: 13, color: 'var(--muted)' }}>{unread} uleste</span>}</div>)}</div>
    {sections}</div>;

  const pill = (v, c) => <span style={{ fontSize: 14, padding: '3px 9px', borderRadius: 5, background: C[c]?.bg, color: C[c]?.fg }}>{v}</span>;

  const locked = !!page.locked;
  const runButton = (b, i) => {
    if (b.action === 'todo') { insertBlock(i + 1, { id: uid(), type: 'todo', text: '', done: false }); return; }
    if (b.action === 'ai') { setAi(true); return; }
    if (b.action === 'row') { if (!b.db || !pages[b.db]) return showToast('Velg en database for knappen'); const id = addRow(b.db, {}, ''); openSoon(id, true); return; }
    if (b.action === 'template') { const t = (data.templates || []).find(x => x.id === b.tpl); t ? fromTemplate(t, pageId.startsWith('s:') ? null : pageId) : showToast('Velg en mal for knappen'); return; }
    if (b.action === 'day') { const id = 'p' + uid(), title = new Date().toLocaleDateString('nb-NO', { weekday: 'long', day: 'numeric', month: 'long' });
      setData(d => ({ ...d, pages: { ...d.pages, [id]: { icon: '📓', title: title[0].toUpperCase() + title.slice(1), props: [], blocks: [{ id: uid(), type: 'p', text: '' }], parent: pageId.startsWith('s:') ? null : pageId, t: Date.now() } } }));
      setExp(e => ({ ...e, [pageId]: true })); open(id); }
  };
  // ---------- [[Lenker]] ----------
  const idx = titleIndex(pages), uniq = uniqueIndex(pages);
  const linkify = t => linkHtml(t, idx, pages);
  const view = t => toTitles(t, pages), unview = (t, stored) => fromEdit(t, stored, pages, uniq);
  const createPage = (title, parent = null) => { const id = 'p' + uid(); setData(d => ({ ...d, pages: { ...d.pages, [id]: { icon: 'doc', title, props: [], blocks: [{ id: uid(), type: 'p', text: '' }], parent, t: Date.now() } }, priv: parent ? d.priv : [id, ...d.priv] })); return id; };
  const onLink = (target, at, i, field = 'text') => { const t = String(target).trim();
    if (t.startsWith('#')) { const id = t.slice(1); if (alive(id)) return open(id); setDeadLink({ id, i, field, at }); return; }
    const id = idx.get(t.toLowerCase()); if (id) return open(id); const nid = createPage(t); openSoon(nid); showToast(`Ny side «${t}»`); };
  const focusBlockEnd = bid => setTimeout(() => { const el = document.querySelector(`[data-bid="${bid}"] .editable`); if (el) { el.focus(); caretEnd(el); } }, 30);
  const linkCands = q => { const ql = q.trim().toLowerCase(); return Object.entries(pages).filter(([id, p]) => id !== pageId && !p.trashed && p.title && (!ql || p.title.toLowerCase().includes(ql))).sort((a, b) => (b[1].t || 0) - (a[1].t || 0)).slice(0, 8); };
  const pickLink = (i, title, pid) => {
    const b = page.blocks[i], q = linkQ?.q ?? '', t = b.text || '', k = t.lastIndexOf('[[' + q), lk = pid ? `[[#${pid}]]` : `[[${title}]]`;
    const nt = k < 0 ? t + lk : t.slice(0, k) + lk + t.slice(k + 2 + q.length);
    updBlock(i, { text: nt }); setLinkQ(null); focusBlockEnd(b.id);
  };
  const MD = { '$$': 'math', '# ': 'h', '## ': 'h2', '### ': 'h3', '- ': 'li', '* ': 'li', '1. ': 'ol', '[] ': 'todo', '> ': 'quote', '```': 'code', '---': 'divider' };
  const onTyped = i => (before, el) => {
    const b = page.blocks[i]; if (!b) return;
    const m = before.match(/\[\[([^\]\n]*)$/);
    if (m) setLinkQ(l => ({ i, q: m[1], sel: l?.i === i ? Math.min(l.sel, 8) : 0 })); else if (linkQ?.i === i) setLinkQ(null);
    if (b.type === 'p' && MD[before] && feltTekst(el) === before) { updBlock(i, { type: MD[before], text: '' }); el.innerText = ''; if (MD[before] === 'divider') insertBlock(i + 1, { id: uid(), type: 'p', text: '' }); if (MD[before] === 'math') setTimeout(() => { const m = document.querySelector(`[data-bid="${b.id}"] .m-block`); m && setMathEd({ i, block: true, display: true, tex: '', at: m.getBoundingClientRect() }); }, 40); }
  };
  const LinkMenu = i => { const list = linkCands(linkQ.q);
    return <div className="link-menu" contentEditable={false} onMouseDown={e => e.preventDefault()} style={{ position: 'absolute', left: 0, top: '100%', zIndex: 16, width: 320, ...menuSt, padding: 6, ...(wide ? {} : { ...docked(300), overflow: 'auto', overscrollBehavior: 'contain' }) }}>
      <div style={{ fontSize: 12, color: 'var(--muted)', fontWeight: 600, padding: '4px 8px' }}>Lenk til en side</div>
      {list.map(([id, p], j) => <div key={id} onClick={() => pickLink(i, p.title, id)} style={{ display: 'flex', gap: 9, alignItems: 'center', padding: '6px 8px', borderRadius: 7, cursor: 'pointer', fontSize: 14, background: linkQ.sel === j ? 'var(--s4)' : 'transparent' }}>
        <PageIcon icon={p.icon} size={15} /><span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.title}</span>{p.rowOf && <span style={{ fontSize: 12, color: 'var(--faint)' }}>{pages[p.rowOf]?.title}</span>}</div>)}
      {linkQ.q.trim() && !idx.has(linkQ.q.trim().toLowerCase()) && <div onClick={() => { const nid = createPage(linkQ.q.trim()); pickLink(i, linkQ.q.trim(), nid); }} style={{ padding: '6px 8px', borderRadius: 7, cursor: 'pointer', fontSize: 14, color: 'var(--accent-fg)', background: linkQ.sel === list.length ? 'var(--s4)' : 'transparent' }}>＋ Ny side «{linkQ.q.trim()}»</div>}
      {!list.length && !linkQ.q.trim() && <div style={{ fontSize: 13, color: 'var(--muted)', padding: 8 }}>Skriv for å søke</div>}
    </div>; };

  const onBlockKey = (i, b) => e => {
    // Mens /-menyen er åpen skrives filteret som vanlig tekst etter «/» på linjen. Her styres bare menyen.
    if (slash === i) { const list = slashList(), k = e.key;
      if (k === 'Escape') { e.preventDefault(); setSlash(null); setSlashQ(''); return; }
      if (k === 'ArrowDown') { e.preventDefault(); setSlashSel(s => Math.min(list.length - 1, s + 1)); return; }
      if (k === 'ArrowUp') { e.preventDefault(); setSlashSel(s => Math.max(0, s - 1)); return; }
      if (k === 'Enter' || k === 'Tab') { e.preventDefault(); if (list[slashSel]) applyType(i, list[slashSel][0]); return; }
    }
    if (locked) return;
    if (linkQ?.i === i) {
      const n = linkCands(linkQ.q).length + (linkQ.q.trim() && !idx.has(linkQ.q.trim().toLowerCase()) ? 1 : 0);
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setLinkQ(l => ({ ...l, sel: (l.sel + (e.key === 'ArrowDown' ? 1 : n - 1)) % Math.max(1, n) })); return; }
      if (e.key === 'Enter' && n) { e.preventDefault(); const list = linkCands(linkQ.q); if (linkQ.sel < list.length) pickLink(i, list[linkQ.sel][1].title, list[linkQ.sel][0]); else { const nid = createPage(linkQ.q.trim()); pickLink(i, linkQ.q.trim(), nid); } return; }
      if (e.key === 'Escape') { setLinkQ(null); return; }
    }
    if ((e.metaKey || e.ctrlKey) && e.shiftKey && (e.key === 'e' || e.key === 'E') && b.type !== 'math' && b.type !== 'code') { e.preventDefault();
      const el = e.currentTarget, [a, z] = selOffsets(el), t = feltTekst(el); if (t !== view(b.text || '')) updBlock(i, { text: unview(t, b.text) });
      const sel = window.getSelection(), rr = sel.rangeCount ? sel.getRangeAt(0).getBoundingClientRect() : null;
      setMathEd({ i, start: a, end: z, display: false, tex: t.slice(a, z), at: rr && rr.width + rr.height ? rr : el.getBoundingClientRect(), fresh: true, edit: t }); return; }
    if ((e.metaKey || e.ctrlKey) && e.key === '/') { e.preventDefault(); const h = e.currentTarget.closest('.blk')?.querySelector('.blk-handle'); setBlockMenu({ i, at: (h || e.currentTarget).getBoundingClientRect() }); return; }
    if (e.key === 'Enter' && (prefs.enterNewBlock ? !e.shiftKey : e.shiftKey) && !['math', 'code'].includes(b.type)) {
      e.preventDefault();
      const cont = ['li', 'todo', 'ol'].includes(b.type) && b.text ? b.type : 'p';
      if (['li', 'todo', 'ol'].includes(b.type) && !b.text) { updBlock(i, { type: 'p' }); return; }
      // Enter deler linjen der markøren står (som i Notion): teksten etter markøren flyttes til en ny blokk rett under.
      const el = e.currentTarget, t = feltTekst(el), pos = caretAt(el);
      if (pos && pos[1] < t.length) {
        const [a, z] = pos, foer = t.slice(0, a).replace(/\n$/, ''), etter = t.slice(z).replace(/^\n/, ''), id = uid();
        updBlock(i, { text: unview(foer, b.text) });
        insertBlock(i + 1, { id, type: a === 0 ? b.type : cont, text: unview(etter, b.text), done: false });
        if (a === 0) updBlock(i, { text: '', type: 'p' });
        caretStart(id); return;
      }
      insertBlock(i + 1, { id: uid(), type: cont, text: '', done: false });
    } else if (e.key === 'Backspace' && !feltTekst(e.currentTarget)) {
      e.preventDefault();
      if (b.type !== 'p') updBlock(i, { type: 'p' });
      else if (page.blocks.length > 1) { removeBlock(i); const pb = page.blocks[i - 1]; if (pb) { if (!pb.id) updBlock(i - 1, { id: uid() }); setFocus(pb.id || null); } }
    } else if (e.key === '/' && !feltTekst(e.currentTarget)) {
      setSlashQ(''); setSlashSel(0); setSlash(i);   // «/» skrives på linjen, filteret leses fra teksten
    } else if (e.key === 'Escape') setSlash(null);
  };
  // Blokken lyser kort der den landet, så øyet finner den igjen (styles.css, .blk.landet)
  const dropBlock = (from, target) => { const id = page.blocks[from]?.id;
    updPage(pageId, p => ({ ...p, blocks: moveIn(p.blocks, from, target, () => 'g' + uid()) }));
    if (id) { setLandet(id); setTimeout(() => setLandet(l => l === id ? null : l), 600); } };
  // Hvor på blokken du slipper: venstre/høyre kant lager kolonner (bare på bred skjerm), ellers over/under
  const blockZone = (e, el) => { const r = el.getBoundingClientRect(), edge = Math.max(28, Math.min(80, r.width * .12));
    if (wide && e.clientX < r.left + edge) return 'left'; if (wide && e.clientX > r.right - edge) return 'right';
    return e.clientY > r.top + r.height / 2 ? 'below' : 'above'; };
  const saveMath = v => { const m = mathEd; setMathEd(null); if (!m) return; const b = page.blocks[m.i]; if (!b) return;
    if (m.block) { updBlock(m.i, { text: v.trim() }); return; }
    if (!v.trim() && m.fresh) { focusBlockEnd(b.id); return; }
    if (m.edit != null) { updBlock(m.i, { text: unview(replaceMath(m.edit, m.start, m.end, v, m.display), b.text) }); return; }
    updBlock(m.i, { text: replaceMath(b.text || '', m.start, m.end, v, m.display) }); };
  const colResize = (sg, c) => e => { e.preventDefault(); const box = e.currentTarget.parentElement, W = box.getBoundingClientRect().width - (sg.cols.length - 1) * 46, x0 = e.clientX, base = page.blocks;
    box.classList.add('resizing');
    const mv = ev => updPage(pageId, p => ({ ...p, blocks: resize(base, sg.g, c, (ev.clientX - x0) / Math.max(1, W)) }));
    const up = () => { box.classList.remove('resizing'); window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up); };
  const fgOf = c => c && !c.startsWith('bg-') ? C[c]?.fg : undefined;
  // Dra en blokk med fingeren (iPad, Android-nettbrett). HTML-dra-og-slipp virker ikke med berøring overalt,
  // så håndtaket følger pekeren selv: samme soner som med mus (over/under, og venstre/høyre kant lager kolonner).
  const touchDrag = i => e => {
    if (e.pointerType === 'mouse' || locked) return;
    const x0 = e.clientX, y0 = e.clientY, scroller = scrollParent(e.currentTarget); let on = false, last = null;
    const mv = ev => {
      if (!on && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 8) return;
      if (!on) { on = true; setDragB({ from: i }); haptikk.middels(); }
      ev.preventDefault();
      if (scroller) { const r = scroller.getBoundingClientRect(); if (ev.clientY < r.top + 48) scroller.scrollBy(0, -14); else if (ev.clientY > r.bottom - 48) scroller.scrollBy(0, 14); }
      const t = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('.blk[data-bid]');
      const j = t ? page.blocks.findIndex(b => b.id === t.dataset.bid) : -1;
      if (j < 0) { last = null; return; }
      const where = blockZone(ev, t);
      if (last?.i !== j || last?.where !== where) haptikk.valg();   // ett lett dunk når målet skifter, ikke for hvert punkt
      last = { i: j, where };
      setDragB(d => d.over === j && d.where === where ? d : { from: i, over: j, where });
    };
    const up = () => {
      window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
      if (!on) return;
      if (last && last.i !== i) { dropBlock(i, last); haptikk.lett(); }
      setDragB({});
    };
    window.addEventListener('pointermove', mv, { passive: false }); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
  };
  // Menyer som skal ligge over tastaturet på mobil (/-menyen, lenkemenyen): festet nederst, over verktøylinjen
  const toolbarOn = !brett && !wide && isPg && !!edit.blk && !locked && !blockMenu && !mathEd;
  const docked = (h = 360) => ({ position: 'fixed', top: 'auto', left: 8, right: 8, width: 'auto', zIndex: 40, maxHeight: Math.max(160, Math.min(h, vp.h * .5)),
    bottom: vp.kb > 0 ? vp.kb + (toolbarOn ? (nySkriv ? 62 : 56) : 8) : `calc(${toolbarOn ? (nySkriv ? 62 : 56) : 8}px + env(safe-area-inset-bottom))` });

  const Block = ({ b, i }) => {
    const key = pageId + i, open_ = !!tog[key], fg = fgOf(b.color);
    const ed = (style, ph, phFokus) => <Editable readOnly={locked} text={b.text} placeholder={b.hint || ph} phFokus={b.hint ? false : phFokus} autoFocus={focus && focus === b.id} stil style={{ ...style, ...(fg ? { color: fg } : {}), ...(b.align ? { textAlign: b.align } : {}) }}
      onChange={t => { updBlock(i, { text: t }); if (slash === i) { if (t.startsWith('/') && !t.includes('\n')) { setSlashQ(t.slice(1)); setSlashSel(0); } else { setSlash(null); setSlashQ(''); } }
        else if (t === '/' && !b.text) { setSlashQ(''); setSlashSel(0); setSlash(i); } }} onKeyDown={onBlockKey(i, b)} linkify={linkify} onLink={(l, at) => onLink(l, at, i)} onTyped={onTyped(i)} onMath={m => setMathEd({ i, ...m })} view={view} unview={unview} />;
    const bg = b.type !== 'callout' && b.color?.startsWith('bg-') ? { background: C[b.color.slice(3)]?.bg, borderRadius: 5, padding: '0 6px', margin: '1px -6px' } : {};
    const dz = dragB.over === i && dragB.from !== i ? { above: 'inset 0 2px 0 var(--accent)', below: 'inset 0 -2px 0 var(--accent)', left: 'inset 3px 0 0 var(--accent)', right: 'inset -3px 0 0 var(--accent)' }[dragB.where] : undefined;
    const wrap = (c, st) => <div className={'blk' + (dragB.from === i ? ' dras' : '') + (landet === b.id ? ' landet' : '')} data-bid={b.id} data-slash={slash === i && b.text === '/' ? 'tom' : undefined} style={{ position: 'relative', ...st, ...bg, ...(dz ? { boxShadow: dz } : {}) }}
      onDragOver={e => { if (dragB.from == null) return; e.preventDefault(); e.stopPropagation(); const where = blockZone(e, e.currentTarget); if (dragB.over !== i || dragB.where !== where) setDragB(d => ({ ...d, over: i, where })); }}
      onDrop={e => { if (dragB.from == null) return; e.preventDefault(); e.stopPropagation(); if (dragB.from !== i) dropBlock(dragB.from, { i, where: dragB.where || 'below' }); setDragB({}); }}>
      {wide && !locked && <div className="blk-gutter" contentEditable={false} style={{ top: { h: 25, h2: 18, h3: 14, callout: 22, math: 22, code: 14, quote: 9 }[b.type] ?? 5 }}>
        <span className="blk-btn" title="Klikk for å legge til en blokk under" onClick={() => { const id = uid(); insertBlock(i + 1, { id, type: 'p', text: '' }); setSlashQ(''); setSlashSel(0); setSlash(i + 1); }}><Icon.plus size={16} /></span>
        <span className="blk-btn blk-handle" draggable title="Dra for å flytte · klikk for å åpne menyen" onDragStart={e => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('application/x-blokk', String(i)); setDragB({ from: i }); }} onDragEnd={() => setDragB({})}
          onPointerDown={touchDrag(i)} onClick={e => setBlockMenu({ i, at: e.currentTarget.getBoundingClientRect() })}>⋮⋮</span>
      </div>}
      {/* Skrivesiden på iPhone: håndtaket (seks prikker) står til høyre på blokken med markøren. Dra for å flytte, trykk for blokkmenyen. */}
      {nySkriv && !locked && edit.typing && edit.blk === b.id && <span className="blk-btn blk-handle skriv-handtak" contentEditable={false} role="button" aria-label="Blokkmeny" title="Dra for å flytte · trykk for menyen"
        style={{ top: { h: 25, h2: 18, h3: 14, callout: 22, math: 22, code: 14, quote: 9 }[b.type] ?? 2 }} onMouseDown={e => e.preventDefault()}
        onPointerDown={touchDrag(i)} onClick={e => { setSlash(null); setSkrivPop(null); setBmSub(null); setBlockMenu({ i, at: e.currentTarget.getBoundingClientRect() }); }}><SkrivIkon.handtak size={20} /></span>}
      {c}{slash === i && SlashMenu(i)}{linkQ?.i === i && LinkMenu(i)}</div>;
    switch (b.type) {
      case 'h': return wrap(ed({ fontSize: 30, fontWeight: 700, lineHeight: 1.25, margin: '24px 0 4px' }, 'Overskrift 1'));
      case 'h2': return wrap(ed({ fontSize: 23, fontWeight: 650, lineHeight: 1.3, margin: '18px 0 2px' }, 'Overskrift 2'));
      case 'h3': return wrap(ed({ fontSize: 19, fontWeight: 600, lineHeight: 1.3, margin: '14px 0 2px' }, 'Overskrift 3'));
      case 'li': return wrap(<div style={{ display: 'flex', gap: 10, fontSize: 17, lineHeight: 1.55, color: fg || 'var(--text2)', padding: '2px 0' }}><span style={{ width: 14, textAlign: 'center' }}>•</span>{ed({}, 'Liste')}</div>);
      case 'ol': { let n = 1; for (let j = i - 1; j >= 0 && page.blocks[j].type === 'ol'; j--) n++;
        return wrap(<div style={{ display: 'flex', gap: 8, fontSize: 17, lineHeight: 1.55, color: fg || 'var(--text2)', padding: '2px 0' }}><span style={{ minWidth: 20, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{n}.</span>{ed({}, 'Liste')}</div>); }
      case 'todo': { const done = !!b.done;
        return wrap(<div style={{ display: 'flex', gap: 11, alignItems: 'flex-start', fontSize: 17, lineHeight: 1.55, padding: '3px 0' }}>
          <span onClick={() => locked ? showToast('Siden er låst') : updBlock(i, { done: !done })} style={{ width: 19, height: 19, flex: 'none', marginTop: 4, borderRadius: 4, border: `1.5px solid ${done ? 'var(--accent)' : 'var(--faint)'}`, background: done ? 'var(--accent)' : 'transparent', display: 'grid', placeItems: 'center', fontSize: 13, color: 'var(--on-accent)', cursor: 'pointer' }}>{done ? '✓' : ''}</span>
          {ed({ color: done ? 'var(--faint)' : 'var(--text2)', textDecoration: done ? 'line-through' : 'none' }, 'Gjøremål')}</div>); }
      case 'callout': return wrap(<div style={{ display: 'flex', gap: 12, background: b.color?.startsWith('bg-') ? C[b.color.slice(3)]?.bg || 'var(--s2)' : 'var(--s2)', borderRadius: 10, padding: '14px 16px', margin: '8px 0', fontSize: 16.5, lineHeight: 1.5 }}><span>{b.icon || '💡'}</span>{ed({}, 'Utheving')}</div>);
      case 'math': return wrap(<MathBlock tex={b.text} fg={fg} onKeyDown={onBlockKey(i, b)} onEdit={locked ? null : at => setMathEd({ i, block: true, display: true, tex: b.text || '', at })} />);
      case 'code': return wrap(<div style={{ background: 'var(--s1)', boxShadow: 'inset 0 0 0 1px var(--line2)', borderRadius: 8, padding: '12px 16px', margin: '8px 0' }}>
        <div contentEditable={false} style={{ fontSize: 11.5, color: 'var(--faint)', fontFamily: 'var(--mono)', marginBottom: 6 }}>kode</div>
        <Editable kode readOnly={locked} text={b.text} placeholder="Skriv kode …" autoFocus={focus && focus === b.id} style={{ fontFamily: 'var(--mono)', fontSize: 14, lineHeight: 1.6, color: 'var(--text2)', tabSize: 2 }} onChange={t => updBlock(i, { text: t })} onKeyDown={onBlockKey(i, b)} /></div>);
      case 'toggle': return wrap(<div style={{ padding: '3px 0' }}>
        <div style={{ display: 'flex', gap: 10, fontSize: 17, lineHeight: 1.55 }}><span onClick={() => setTog(t => ({ ...t, [key]: !open_ }))} style={{ cursor: 'pointer', color: 'var(--muted2)', width: 14 }}>{open_ ? '▾' : '▸'}</span>{ed({ fontWeight: 500 }, 'Utvidbar liste')}</div>
        {open_ && <div style={{ padding: '4px 0 4px 24px', fontSize: 16.5, lineHeight: 1.55, color: 'var(--text3)', display: 'flex' }}>
          <Editable text={b.body || ''} placeholder="Tomt innhold" onChange={t => updBlock(i, { body: t })} linkify={linkify} onLink={(l, at) => onLink(l, at, i, 'body')} view={view} unview={unview} /></div>}</div>);
      case 'synced': { const src = (data.synced || {})[b.ref] ?? '';
        return wrap(<div style={{ boxShadow: 'inset 0 0 0 2px #e3b66555', borderRadius: 6, padding: '4px 8px', margin: '4px -8px', position: 'relative' }}>
          <span style={{ position: 'absolute', top: -9, right: 8, fontSize: 11, background: 'var(--bg)', color: 'var(--yellow-fg)', padding: '0 4px' }}>⟳ Synkronisert{(() => { const n = Object.values(data.pages).reduce((a, p) => a + (p.blocks || []).filter(x => x.type === 'synced' && x.ref === b.ref).length, 0); return n > 1 ? ` · ${n} steder` : ''; })()}</span>
          <Editable readOnly={locked} text={src} placeholder="Synkronisert innhold – endringer vises overalt" style={{ fontSize: 17, lineHeight: 1.55, color: 'var(--text2)' }}
            onChange={t => setData(d => ({ ...d, synced: { ...(d.synced || {}), [b.ref]: t }, pages: Object.fromEntries(Object.entries(d.pages).map(([k, p]) => [k, (p.blocks || []).some(x => x.ref === b.ref) ? { ...p, t: Date.now() } : p])) }))} onKeyDown={onBlockKey(i, { ...b, text: src })} />
        </div>); }
      case 'button': return wrap(<div style={{ display: 'flex', gap: 8, alignItems: 'center', margin: '6px 0', flexWrap: 'wrap' }}>
        <button onClick={() => runButton(b, i)} style={{ height: 32, padding: '0 14px', borderRadius: 8, border: 0, background: 'var(--s3)', color: 'var(--text)', font: 'inherit', fontSize: 14.5, fontWeight: 600, cursor: 'pointer', boxShadow: 'inset 0 0 0 1px var(--line2)' }}>{b.text || 'Knapp'}</button>
        {!locked && <span className="blk-cfg" style={{ display: 'flex', gap: 8, alignItems: 'center' }}><select value={b.action || 'todo'} onChange={e => updBlock(i, { action: e.target.value })} style={{ height: 28, borderRadius: 6, border: 0, background: 'transparent', color: 'var(--muted)', font: 'inherit', fontSize: 13 }}>
          <option value="todo">Legg til gjøremål</option><option value="row">Ny rad i en database</option><option value="day">Ny dagbokside (underside)</option><option value="template">Ny side fra mal</option><option value="ai">Spør KI om siden</option></select>
          {b.action === 'template' && <select value={b.tpl || ''} onChange={e => updBlock(i, { tpl: e.target.value })} style={{ height: 28, borderRadius: 6, border: 0, background: 'transparent', color: 'var(--muted)', font: 'inherit', fontSize: 13 }}><option value="">Velg mal …</option>{(data.templates || []).map(t => <option key={t.id} value={t.id}>{t.title}</option>)}</select>}
          {b.action === 'row' && <select value={b.db || ''} onChange={e => updBlock(i, { db: e.target.value })} style={{ height: 28, borderRadius: 6, border: 0, background: 'transparent', color: 'var(--muted)', font: 'inherit', fontSize: 13 }}><option value="">Velg database …</option>{Object.entries(pages).filter(([, p]) => p.db && p.schema && !p.trashed).map(([id, p]) => <option key={id} value={id}>{p.title || 'Uten tittel'}</option>)}</select>}
          <span onClick={() => { const l = prompt('Tekst på knappen', b.text || ''); if (l != null) updBlock(i, { text: l }); }} style={{ fontSize: 13, color: 'var(--faint)', cursor: 'pointer' }}>Endre tekst</span></span>}
      </div>);
      case 'quote': return wrap(<div style={{ borderLeft: '3px solid var(--accent)', padding: '2px 0 2px 14px', margin: '6px 0', fontSize: 17.5, lineHeight: 1.55 }}>{ed({}, 'Sitat')}</div>);
      case 'image': return wrap(<figure style={{ margin: '10px 0' }}>
        {b.url ? <img src={fileUrl(b.url)} alt={b.text || ''} style={{ maxWidth: '100%', borderRadius: 8, display: 'block' }} />
          : <div onClick={async () => { if (locked) return; const f = await pickFile('image/*'); if (!f) return; try { const r = await uploadFile(f); updBlock(i, { url: r.url }); } catch (err) { showToast(err.message); } }} style={{ padding: 18, borderRadius: 8, background: 'var(--s2)', color: 'var(--muted)', cursor: 'pointer', fontSize: 15 }}>🖼️ Klikk for å laste opp et bilde</div>}
        {b.url && <figcaption style={{ fontSize: 14, color: 'var(--muted)', marginTop: 6 }}>{ed({}, 'Bildetekst')}</figcaption>}</figure>);
      // Innholdsfortegnelse: overskriftene på siden som lenker, med innrykk for nivå 2 og 3
      case 'toc': { const hs = (page.blocks || []).filter(x => ['h', 'h2', 'h3'].includes(x.type) && (x.text || '').trim());
        return wrap(<div tabIndex={0} onKeyDown={onBlockKey(i, { ...b, text: '' })} className="innhold-liste" style={{ padding: '6px 0', outline: 'none' }}>
          {hs.length ? hs.map(h => <a key={h.id} className={'t-' + h.type} onClick={() => document.querySelector(`[data-bid="${h.id}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>{linkText(h.text, pages).replace(/\$/g, '')}</a>)
            : <span style={{ color: 'var(--faint)', fontSize: 15 }}>Legg til overskrifter, så vises de her.</span>}</div>); }
      case 'divider': return wrap(<div tabIndex={0} onKeyDown={onBlockKey(i, { ...b, text: '' })} style={{ padding: '10px 0', outline: 'none' }}><div style={{ height: 1, background: 'var(--s6)' }} /></div>);
      case 'pagelink': { const t = pages[b.ref];
        return wrap(<div className="press" onClick={() => t && !t.trashed ? open(b.ref) : showToast('Siden finnes ikke lenger')} style={{ display: 'flex', gap: 9, alignItems: 'center', padding: '5px 4px', margin: '2px -4px', borderRadius: 6, cursor: 'pointer', fontSize: 17 }}>
          <span style={{ width: 22, display: 'grid', placeItems: 'center', color: 'var(--muted2)' }}><PageIcon icon={t?.icon} size={18} /></span>
          <span style={{ fontWeight: 500, textDecoration: 'underline', textDecorationColor: 'var(--s7)', textUnderlineOffset: 3, color: t?.trashed || !t ? 'var(--faint)' : 'var(--text)' }}>{t ? t.title || 'Uten tittel' : 'Slettet side'}</span></div>); }
      case 'dbview': { const dbp = pages[b.db], sc = dbp?.schema || { views: [] };
        return wrap(<div contentEditable={false} style={{ margin: '6px 0' }}>
          <Database inline dbId={b.db} pages={pages} people={people} wide={wide && !brett} ops={dbOps}
            views={b.views || sc.views} viewId={b.viewId} setViewId={v => updBlock(i, { viewId: v })}
            setViews={f => b.views ? updPage(pageId, p => ({ ...p, blocks: p.blocks.map(x => x.id === b.id ? { ...x, views: f(x.views) } : x) })) : setSchema(b.db, s => ({ ...s, views: f(s.views) }))}
            title={dbp && <span style={{ display: 'flex', gap: 8, alignItems: 'center' }} onClick={e => e.stopPropagation()}><span onClick={() => open(b.db)} style={{ cursor: 'pointer' }}><PageIcon icon={dbp.icon} size={19} /></span>
              {b.views ? <span onClick={() => open(b.db)}>{dbp.title || 'Uten tittel'}</span> : <input value={dbp.title} readOnly={locked} onChange={e => updPage(b.db, p => ({ ...p, title: e.target.value }))} placeholder="Uten tittel" style={{ border: 0, background: 'transparent', color: 'var(--text)', font: 'inherit', fontSize: 19, fontWeight: 700, outline: 'none', width: Math.max(8, (dbp.title || 'Uten tittel').length + 1) + 'ch' }} />}</span>} />
        </div>); }
      default: return wrap(ed({ fontSize: 17, lineHeight: 1.55, color: 'var(--text2)', padding: '3px 0' }, wide ? 'Skriv, eller trykk «/» for kommandoer' : 'Skriv noe …', !(platform() === 'android' && isEmpty)));
    }
  };

  const applyType = (i, t) => {
    setSlash(null); setSlashQ('');
    let blk = page.blocks[i]; const id = blk.id || uid();
    if (slash === i && (blk.text || '').startsWith('/')) { blk = { ...blk, text: '' }; updBlock(i, { text: '' }); }   // «/filter» forsvinner når du velger
    if (t === 'ai') { setAi(true); return; }
    if (t === 'meeting') { setModal({ type: 'meeting' }); return; }
    if (t === 'synced') { setSyncedPick(i); return; }
    if (t === 'button') { updBlock(i, { type: 'button', id, text: '+ Nytt gjøremål', action: 'todo' }); return; }
    if (t === 'image') { updBlock(i, { type: 'image', id }); pickFile('image/*').then(f => f && uploadFile(f).then(r => updBlock(i, { url: r.url })).catch(e => showToast(e.message))); return; }
    if (t === 'page') { if (pageId.startsWith('s:')) return showToast('Ikke mulig på en delt side'); const nid = createPage('', pageId); updBlock(i, { type: 'pagelink', ref: nid, id, text: '' }); setExp(e => ({ ...e, [pageId]: true })); openSoon(nid, true); return; }
    if (t === 'link') { updBlock(i, { type: 'p', id, text: (blk.text || '') + '[[' }); setLinkQ({ i, q: '', sel: 0 }); focusBlockEnd(id); return; }
    if (t.startsWith('db-inline')) { if (pageId.startsWith('s:')) return showToast('Ikke mulig på en delt side'); const dbid = newDatabase(pageId, t.split(':')[1] || 'table'); updBlock(i, { type: 'dbview', db: dbid, id, text: '' }); return; }
    if (t === 'db-page') { if (pageId.startsWith('s:')) return showToast('Ikke mulig på en delt side'); const dbid = newDatabase(pageId, 'table'); updBlock(i, { type: 'pagelink', ref: dbid, id, text: '' }); openSoon(dbid); return; }
    if (t === 'db-linked') { setModal({ type: 'pickdb', i }); return; }
    if (t.startsWith('cols:')) { const g = 'g' + uid(), cols = emptyColumns(+t.split(':')[1], uid, g);
      updPage(pageId, p => { const bl = [...p.blocks], cur = bl[i]; const keep = cur && (cur.text || cur.type !== 'p') ? [{ ...cur, id }] : [];
        bl.splice(i, 1, ...keep, ...cols); return { ...p, blocks: normalize(bl) }; }); setFocus(cols[0].id); return; }
    if (t === 'imath') { const el = document.querySelector(`[data-bid="${id}"] .editable`), n = (blk.text || '').length; updBlock(i, { id });
      setMathEd({ i, start: n, end: n, display: false, tex: '', fresh: true, at: (el || document.body).getBoundingClientRect() }); return; }
    if (t === 'math') { updBlock(i, { type: 'math', id, text: blk.text || '' }); setTimeout(() => { const m = document.querySelector(`[data-bid="${id}"] .m-block`); if (m) setMathEd({ i, block: true, display: true, tex: blk.text || '', at: m.getBoundingClientRect() }); }, 40); return; }
    updBlock(i, { type: t, id }); setFocus(id + '-' + t); setTimeout(() => setFocus(id), 0);
  };
  const slashList = () => { const ql = slashQ.trim().toLowerCase();
    return ql ? BLOCK_TYPES.filter(([t, l, , , w]) => (l + ' ' + w).toLowerCase().includes(ql)).filter((x, j, a) => a.findIndex(y => y[0] === x[0]) === j) : BLOCK_TYPES; };
  const SlashMenu = i => { const list = slashList(), ql = slashQ.trim();
    let last = null;
    return <div className="slash-menu" contentEditable={false} onClick={e => e.stopPropagation()} style={{ position: 'absolute', left: 0, top: '100%', zIndex: 15, width: 330, maxHeight: 400, display: 'flex', flexDirection: 'column', ...menuSt, overflow: 'hidden', ...(wide ? {} : docked()) }}>
      <div className="slash-list" style={{ overflow: 'auto', overscrollBehavior: 'contain', WebkitOverflowScrolling: 'touch', padding: '6px' }}>
        {list.map(([t, label, ic, g, , hint], j) => { const head = !ql && g !== last; last = g;
          return <React.Fragment key={g + t}>
            {head && <div style={{ fontSize: 12, color: 'var(--muted)', fontWeight: 600, padding: j ? '12px 8px 4px' : '4px 8px', boxShadow: j ? 'inset 0 1px 0 var(--line2)' : 'none', marginTop: j ? 6 : 0 }}>{g}</div>}
            <div data-sel={slashSel === j || undefined} onMouseMove={e => !e.sourceCapabilities?.firesTouchEvents && slashSel !== j && setSlashSel(j)} onMouseDown={e => e.preventDefault()} onClick={() => applyType(i, t)}
              style={{ display: 'flex', gap: 10, alignItems: 'center', padding: wide ? '5px 8px' : '9px 8px', borderRadius: 7, cursor: 'pointer', fontSize: wide ? 14.5 : 16, background: slashSel === j ? 'var(--s4)' : 'transparent' }}>
              <span style={{ width: 24, height: 24, flex: 'none', borderRadius: 6, background: 'var(--s5)', display: 'grid', placeItems: 'center', fontSize: 12.5, color: 'var(--text2)' }}>{ic}</span>
              <span style={{ whiteSpace: 'nowrap' }}>{label}</span>
              {hint && <span style={{ marginLeft: 'auto', fontSize: 12.5, color: 'var(--faint)', fontFamily: /[#\-[>"$1`]/.test(hint) ? 'var(--mono)' : undefined, whiteSpace: 'nowrap' }}>{hint}</span>}</div></React.Fragment>; })}
        {!list.length && <div style={{ color: 'var(--muted)', fontSize: 13.5, padding: 10 }}>Ingen treff</div>}
      </div>
      <div onClick={() => { setSlash(null); setSlashQ(''); }} style={{ fontSize: 13, color: 'var(--muted)', padding: '8px 14px', boxShadow: 'inset 0 1px 0 var(--line2)', cursor: 'pointer', display: 'flex', justifyContent: 'space-between' }}><span>Lukk menyen</span>{wide && <span style={{ fontFamily: 'var(--mono)', fontSize: 12 }}>esc</span>}</div>
    </div>; };

  // Blokkmenyen (⋮⋮ eller ⌘/): gjør om til, farge, kopier lenke, dupliser, flytt, slett, kommentar
  const BlockMenu = () => { if (!blockMenu) return null; const i = blockMenu.i, b = page.blocks[i]; if (!b) return null;
    const close = () => { setBlockMenu(null); setBmSub(null); setBmQ(''); };
    const name = BLOCK_TYPES.find(x => x[0] === b.type)?.[1] || { pagelink: 'Side', dbview: 'Database' }[b.type] || 'Blokk';
    const textTypes = ['p', 'h', 'h2', 'h3', 'li', 'ol', 'todo', 'toggle', 'quote', 'callout', 'code'];
    const acts = [
      ['Gjør om til', '⇄', () => setBmSub('type'), '›'], ['Farge', '◐', () => setBmSub('color'), '›'], null,
      ['Kopier lenke til blokken', '🔗', () => { navigator.clipboard?.writeText(location.href.split('#')[0] + `#page=${pageId}&block=${b.id}`); showToast('Lenke til blokken er kopiert'); close(); }],
      ['Dupliser', '⧉', () => { insertBlock(i + 1, { ...b, id: uid() }); close(); }],
      ['Flytt til', '↪', () => { setModal({ type: 'moveblock', i }); close(); }],
      ['Slett', '🗑', () => { if (page.blocks.length > 1) removeBlock(i); else updBlock(i, { type: 'p', text: '' }); close(); }, 'Del'], null,
      ['Kommentar', '💬', () => { setComments(true); setCommentQuote(b.text || ''); close(); }],
      ['Spør KI', '✦', () => { setAi(true); setInput(`Om «${(b.text || '').slice(0, 80)}»: `); close(); }]
    ];
    const ql = bmQ.trim().toLowerCase();
    const flat = ql ? [...acts.filter(Boolean).filter(a => a[0].toLowerCase().includes(ql) && a[3] !== '›'), ...textTypes.map(t => BLOCK_TYPES.find(x => x[0] === t)).filter(x => x[1].toLowerCase().includes(ql)).map(x => [`Gjør om til ${x[1].toLowerCase()}`, x[2], () => { applyType(i, x[0]); close(); }])] : null;
    const row = (a, k) => a ? <div key={k} className="press" onMouseDown={e => e.preventDefault()} onClick={a[2]} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 8px', borderRadius: 7, cursor: 'pointer', fontSize: 14, color: a[0] === 'Slett' ? 'var(--red-fg)' : 'var(--text)' }}>
      <span style={{ width: 18, textAlign: 'center', color: 'var(--muted)', fontSize: 13 }}>{a[1]}</span>{a[0]}{a[3] && <span style={{ marginLeft: 'auto', color: 'var(--faint)', fontSize: 12.5 }}>{a[3]}</span>}</div> : <div key={k} style={{ height: 1, background: 'var(--line2)', margin: '5px 2px' }} />;
    return <Pop at={blockMenu.at} onClose={close} width={265}>
      {bmSub ? <div className="press" onClick={() => setBmSub(null)} style={{ padding: '6px 8px', borderRadius: 7, cursor: 'pointer', fontSize: 13, color: 'var(--muted)' }}>‹ {bmSub === 'type' ? 'Gjør om til' : 'Farge'}</div>
        : <input autoFocus={!coarse()} value={bmQ} onChange={e => setBmQ(e.target.value)} placeholder="Søk etter handlinger …" style={{ width: '100%', boxSizing: 'border-box', height: 30, borderRadius: 7, border: 0, background: 'var(--s0)', color: 'var(--text)', padding: '0 9px', font: 'inherit', fontSize: 13.5, marginBottom: 4, boxShadow: 'inset 0 0 0 1px var(--accent)' }} />}
      {bmSub === 'type' ? textTypes.map(t => { const x = BLOCK_TYPES.find(y => y[0] === t); return row([x[1], x[2], () => { applyType(i, t); close(); }, b.type === t ? '✓' : ''], t); })
        : bmSub === 'color' ? <>
          <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--muted)', padding: '6px 8px 2px' }}>Tekstfarge</div>
          {BLOCK_COLORS.map(([c, l]) => row([l, <span style={{ display: 'inline-grid', placeItems: 'center', width: 18, height: 18, borderRadius: 4, boxShadow: 'inset 0 0 0 1px var(--s6)', color: c ? C[c].fg : 'var(--text)', fontWeight: 700 }}>A</span>, () => { updBlock(i, { color: c || undefined }); close(); }, (b.color || '') === c ? '✓' : ''], 'f' + c))}
          <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--muted)', padding: '6px 8px 2px' }}>Bakgrunn</div>
          {BLOCK_COLORS.filter(([c]) => c).map(([c, l]) => row([l + ' bakgrunn', <span style={{ display: 'inline-block', width: 18, height: 18, borderRadius: 4, background: C[c].bg }} />, () => { updBlock(i, { color: 'bg-' + c }); close(); }, b.color === 'bg-' + c ? '✓' : ''], 'b' + c))}
        </>
        : flat ? (flat.length ? flat.map(row) : <div style={{ fontSize: 13, color: 'var(--muted)', padding: 8 }}>Ingen treff</div>)
        : <><div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--muted)', padding: '4px 8px 2px' }}>{name}</div>{acts.map(row)}
          <div style={{ fontSize: 12, color: 'var(--faint)', padding: '8px 8px 2px', boxShadow: 'inset 0 1px 0 var(--line2)', marginTop: 6 }}>Siden ble sist redigert {page.t ? new Date(page.t).toLocaleString('nb-NO', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''}</div></>}
    </Pop>; };

  const crumbs = id => { const out = []; for (let p = pages[id]?.parent || pages[id]?.rowOf, n = 0; p && pages[p] && n < 50; p = pages[p].parent || pages[p].rowOf, n++) out.unshift(p); return out; };
  const crumbText = id => crumbs(id).map(x => pages[x].title || 'Uten tittel').join(' / ');
  const full = page.fullWidth ?? prefs.fullWidth;
  const pageFont = { serif: '"Iowan Old Style", "Palatino Linotype", Georgia, serif', mono: 'var(--mono)' }[page.font];
  const isEmpty = !page.db && !page.rowOf && !locked && (page.blocks || []).every(b => b.type === 'p' && !b.text) && (page.blocks || []).length <= 1;
  const visStartvalg = isEmpty && !page.skole && !page.title?.trim() && !children(pageId).length;
  const toDb = type => { newDatabase(null, type, pageId); go({ screen: 'db', pageId }); };
  const starters = [['Maler', <Icon.library size={15} />, () => setModal({ type: 'templates' })], ['Database', <Icon.db size={15} />, () => toDb('table')], ['Tavle', <span>▥</span>, () => toDb('board')],
    ['Skjema', <span>✎</span>, () => toDb('form')], ['KI-møtenotater', <Icon.mic size={15} />, () => setModal({ type: 'meeting' })], ['Spør KI', <span>✦</span>, () => setAi(true)], ['Importer', <Icon.download size={15} />, () => { setSettingsTab('import'); setSettings(true); }]];
  const PageView = () => { const bl = backlinks(pages, pageId, idx);
    const andreBarn = children(pageId).filter(k => !(page.skole && pages[k].skole));
    const nyttKapittel = () => {
      const nye = kapittel(uid, 1 + page.blocks.filter(b => b.type === 'h2').length);
      updPage(pageId, p => ({...p, blocks:[...p.blocks, ...nye]}));
      setFocus(nye[0].id);
    };
    return <div>
    {page.cover && <div style={{ position: 'relative', height: wide ? 220 : 160, background: coverCss(page.cover), backgroundSize: 'cover', backgroundPosition: 'center' }}>
      {!locked && <div className="cover-actions" style={{ position: 'absolute', right: 16, bottom: 12, display: 'flex', gap: 6 }}>
        <span onClick={() => setCover(true)} style={chip}>Endre forsidebilde</span><span onClick={() => updPage(pageId, p => ({ ...p, cover: undefined }))} style={chip}>Fjern</span></div>}
      {cover && <CoverPicker onClose={() => setCover(false)} onPick={c => { updPage(pageId, p => ({ ...p, cover: c })); setCover(false); }} onRemove={() => { updPage(pageId, p => ({ ...p, cover: undefined })); setCover(false); }} />}
    </div>}
    <div ref={skriveflate} onPointerDownCapture={() => {
      // WebKit kan treffe sideflaten først og det tomme feltet ved klikk, etter at fokus er borte.
      lukkVedTrykk.current = platform() === 'ios' && !!document.activeElement?.closest('.page-body .editable');
    }} onKeyDown={flyttMellomFelt} data-skole={page.skole?.type} className="page-body" style={{ padding: wide ? '0 0 30px' : '0 24px 30px', maxWidth: full ? 'none' : page.skole?.type === 'skole' ? 1450 : page.skole ? 840 : 760, margin: '0 auto', paddingLeft: wide ? 'clamp(64px, 8vw, 96px)' : nySkriv ? 26 : 24, paddingRight: wide ? 'clamp(64px, 8vw, 96px)' : nySkriv ? 26 : 24, fontFamily: pageFont, zoom: page.small ? .9 : undefined }}>
    <div className="page-head" style={{ position: 'relative', paddingTop: page.cover ? 0 : page.skole ? 16 : wide ? 72 : 22 }}>
      {page.icon !== 'doc' || locked ? <div onClick={() => !locked && setPicker({ id: pageId, inline: true })} title="Endre ikon" style={{ marginTop: page.cover ? -40 : 0, marginBottom: 8, cursor: locked ? 'default' : 'pointer', display: 'inline-block', position: 'relative', zIndex: 2 }}><PageIcon icon={page.icon} size={page.skole ? 52 : 72} /></div> : null}
      {/* Telefon: ikon, omslag og kommentar ligger under ⋯ (ingen verktøylinje på siden); kommentarene vises når de finnes */}
      {!wide && !locked && (n => n > 0 && <span className="press" onClick={() => setComments(true)} style={{ ...ghost, display: 'inline-flex', alignItems: 'center', gap: 6, margin: '0 0 6px -8px', fontFamily: 'var(--font)' }}><Icon.chat size={16} />{n} {n === 1 ? 'kommentar' : 'kommentarer'}</span>)(kommentarerPa(page).filter(c => !c.resolved).length)}
      {!locked && wide && !brett && <div className="head-actions" style={{ display: 'flex', gap: 2, marginBottom: 4, minHeight: 28, flexWrap: 'wrap', fontFamily: 'var(--font)' }}>
        {page.icon === 'doc' && <span className="press" onClick={() => setPicker({ id: pageId, inline: true })} style={ghost}>☺ Legg til ikon</span>}
        {!page.cover && <span className="press" onClick={() => updPage(pageId, p => ({ ...p, cover: 'linear-gradient(135deg,#3a2a10,#d9a441)' }))} style={ghost}>🖼 Legg til forsidebilde</span>}
        <span className="press" onClick={() => setComments(true)} style={ghost}>💬 {(n => n ? `${n} ${n === 1 ? 'kommentar' : 'kommentarer'}` : 'Legg til en kommentar')(kommentarerPa(page).filter(c => !c.resolved).length)}</span>
      </div>}
      {picker?.inline && picker.id === pageId && <EmojiPicker custom={data.customEmoji || []} style={{ left: 0, top: page.cover ? 40 : 130 }} onClose={() => setPicker(null)} onPick={e => { updPage(pageId, p => ({ ...p, icon: e })); setPicker(null); }} onRemove={() => { updPage(pageId, p => ({ ...p, icon: 'doc' })); setPicker(null); }} />}
    </div>
    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 6, fontFamily: 'var(--font)' }}>
      {page.private && <span style={{ ...badge, color: 'var(--yellow-fg)', background: 'var(--yellow-bg)' }}>🔒 Privat · bare lokal KI</span>}
      {page.locked && <span style={{ ...badge, color: 'var(--muted)', background: 'var(--s3)', cursor: 'pointer' }} onClick={() => updPage(pageId, x => ({ ...x, locked: false }))}>🔐 Låst · klikk for å låse opp</span>}
      {page.wiki && <span style={{ ...badge, color: 'var(--green-fg)', background: 'var(--green-bg)' }}>✓ Verifisert wiki</span>}
      {page.todosToTasks?.length > 0 && <span onClick={() => { const db = pages.eksamen?.schema ? 'eksamen' : Object.keys(pages).find(k => pages[k].db && pages[k].schema && !pages[k].trashed); if (!db) return showToast('Lag en database først'); const dp = dateProp(schemaOf(pages, db)); page.todosToTasks.forEach(t => addRow(db, dp ? { [dp.id]: isoDay(new Date()) } : {}, t)); updPage(pageId, p => ({ ...p, todosToTasks: undefined })); showToast(`${page.todosToTasks.length} gjøremål lagt i ${pages[db].title || 'databasen'}`); }} style={{ ...badge, cursor: 'pointer', color: 'var(--blue-fg)', background: 'var(--blue-bg)' }}>＋ Legg gjøremålene i en database</span>}
    </div>
    <Editable tittel readOnly={locked} text={page.title} placeholder={page.rowOf ? 'Uten tittel' : 'Ny side'} autoFocus={focus === 'title'} style={{ fontSize: wide ? 'clamp(30px, 3.2vw, 40px)' : 34, fontWeight: nySkriv ? 800 : 700, lineHeight: 1.18, letterSpacing: wide ? undefined : '-.02em', marginBottom: 12 }}
      onChange={t => updPage(pageId, p => ({ ...p, title: t }))} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); const b = page.blocks[0]; if (b) { const id = b.id || uid(); updBlock(0, { id }); setFocus(id); } else insertBlock(0, { id: uid(), type: 'p', text: '' }); } }} />
    {page.skole && !pageId.startsWith('s:') && <Skole key={pageId} id={pageId} pages={data.pages} åpne={open} ny={nySkoleside} oppdater={updPage} varsel={showToast}/>}
    {page.rowOf && pages[page.rowOf] && <div className={brett ? "br-egenskaper" : undefined} style={{ fontFamily: 'var(--font)' }}><RowProps rowId={pageId} row={page} pages={pages} people={people} ops={dbOps} locked={locked} />
      {kommentarerPa(page).length ? null : <div style={{ height: 1, background: 'var(--line2)', margin: '10px 0 14px' }} />}</div>}
    {(page.props || []).map((p, i) => <div key={i} style={{ display: 'flex', alignItems: 'center', height: 34 }}><span style={{ width: 110, color: 'var(--muted)', fontSize: 15 }}>{p.k}</span>{pill(p.v, p.c)}</div>)}
    {(page.props || []).length > 0 && <div style={{ height: 1, background: 'var(--line2)', margin: '14px 0 10px' }} />}
    {segments(page.blocks || []).map(sg => sg.kind === 'block' ? <React.Fragment key={page.blocks[sg.i].id || sg.i}>{Block({ b: page.blocks[sg.i], i: sg.i })}</React.Fragment>
      : <div key={'g' + sg.g} className={'cols' + (wide ? '' : ' cols-stack')}>
        {sg.cols.map((ix, c) => <React.Fragment key={c}>
          {c > 0 && <div className="col-gap" onPointerDown={wide && !locked ? colResize(sg, c - 1) : undefined}><span /></div>}
          <div className="col" style={{ flex: wide ? `${sg.widths[c]} 1 0` : 'none' }}>{ix.map(i => <React.Fragment key={page.blocks[i].id || i}>{Block({ b: page.blocks[i], i })}</React.Fragment>)}</div>
        </React.Fragment>)}
      </div>)}
    {!locked && <div onDragOver={e => { if (dragB.from == null) return; e.preventDefault(); if (dragB.over !== 'end') setDragB(d => ({ ...d, over: 'end' })); }}
      onDrop={e => { if (dragB.from == null) return; e.preventDefault(); dropBlock(dragB.from, { end: true }); setDragB({}); }}
      onClick={() => {
        if (lukkVedTrykk.current) {
          lukkVedTrykk.current = false;
          ferdig();
          return;
        }
        const last = page.blocks[page.blocks.length - 1]; if (last && last.type === 'p' && !last.text && last.cg == null) setFocus(last.id + '-x') || setTimeout(() => setFocus(last.id), 0); else insertBlock(page.blocks.length, { id: uid(), type: 'p', text: '' }, true); }}
      style={{ minHeight: visStartvalg ? 120 : 60, cursor: 'text', boxShadow: dragB.over === 'end' ? 'inset 0 2px 0 var(--accent)' : undefined }} />}
    {deadLink && <Pop at={deadLink.at} onClose={() => setDeadLink(null)} width={240}>{(() => { const dp = data.pages[deadLink.id], row = (l, f, c) => <div className="press" onClick={() => { f(); setDeadLink(null); }} style={{ padding: '7px 8px', borderRadius: 6, cursor: 'pointer', fontSize: 14, color: c }}>{l}</div>;
      return <><div style={{ fontSize: 12.5, color: 'var(--muted)', padding: '4px 8px 6px' }}>{dp ? `«${dp.title || 'Uten tittel'}» ligger i papirkurven` : 'Siden finnes ikke lenger'}</div>
        {dp?.trashed && row('Gjenopprett siden', () => restorePage(deadLink.id))}
        {row('Fjern lenken', () => { const b = page.blocks[deadLink.i]; if (b) updBlock(deadLink.i, { [deadLink.field]: unlinkPage(b[deadLink.field], deadLink.id, pages) }); }, 'var(--red-fg, #ec8c8c)')}</>; })()}</Pop>}
    {mathEd && <MathEdit key={mathEd.i + ':' + mathEd.start} tex={mathEd.tex} display={mathEd.display} at={mathEd.at} onSave={saveMath} onClose={() => { const b = page.blocks[mathEd.i]; setMathEd(null); if (b && !mathEd.block) focusBlockEnd(b.id); }} />}
    {visStartvalg && <div style={{ marginTop: 20, fontFamily: 'var(--font)' }}>
      <div style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 8 }}>Kom i gang med</div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{starters.map(([l, ic, f]) => <span key={l} className="press" onClick={f} style={{ display: 'inline-flex', gap: 7, alignItems: 'center', height: 32, padding: '0 12px', borderRadius: 9, fontSize: 13.5, cursor: 'pointer', background: 'var(--s2)', boxShadow: 'inset 0 0 0 1px var(--line2)', color: 'var(--text3)' }}>{ic}{l}</span>)}</div>
    </div>}
    {page.skole?.type === 'forelesning' && !locked && <button className="sk-kapittel" onClick={nyttKapittel}>＋ Nytt kapittel</button>}
    {andreBarn.length > 0 && <div style={{ marginTop: 18, borderTop: '1px solid var(--line2)', paddingTop: 12, fontFamily: 'var(--font)' }}>
      <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--muted)', marginBottom: 4 }}>Undersider</div>
      {andreBarn.map(id => <div key={id} className="press" onClick={() => open(id)} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '7px 4px', borderRadius: 6, cursor: 'pointer', fontSize: 15.5 }}>
        <span style={{ width: 24, display: 'grid', placeItems: 'center', color: 'var(--muted2)' }}><PageIcon icon={pages[id].icon} size={18} /></span><span style={{ textDecoration: 'underline', textDecorationColor: 'var(--s7)', textUnderlineOffset: 3 }}>{pages[id].title || 'Uten tittel'}</span></div>)}
    </div>}
    {brett && !locked && !page.shared && <button className="br-under" onClick={() => newPage(pageId)}><Icon.plus size={18}/>Ny underside</button>}
    {(bl.linked.length > 0 || bl.mentions.length > 0) && <div style={{ marginTop: 22, borderTop: '1px solid var(--line2)', paddingTop: 12, fontFamily: 'var(--font)' }}>
      {bl.linked.length > 0 && <><div style={{ fontSize: 13, fontWeight: 600, color: 'var(--muted)', marginBottom: 4 }}>Lenket fra · {bl.linked.length}</div>
        {bl.linked.map(id => { const p = pages[id], line = linkingBlock(p, pageId, idx);
          return <div key={id} className="press" onClick={() => open(id)} style={{ padding: '6px 4px', borderRadius: 6, cursor: 'pointer' }}>
            <div style={{ display: 'flex', gap: 9, alignItems: 'center', fontSize: 15, fontWeight: 500 }}><PageIcon icon={p.icon} size={16} />{p.title || 'Uten tittel'}</div>
            {line && <div style={{ fontSize: 13, color: 'var(--muted)', marginLeft: 27, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{linkText(line.text, pages)}</div>}</div>; })}</>}
      {bl.mentions.length > 0 && <details style={{ marginTop: 8 }}><summary style={{ fontSize: 13, fontWeight: 600, color: 'var(--muted)', cursor: 'pointer' }}>Nevnt uten lenke · {bl.mentions.length}</summary>
        {bl.mentions.map(id => <div key={id} className="press" onClick={() => open(id)} style={{ display: 'flex', gap: 9, alignItems: 'center', padding: '6px 4px', borderRadius: 6, cursor: 'pointer', fontSize: 14.5, color: 'var(--text3)' }}><PageIcon icon={pages[id].icon} size={15} />{pages[id].title || 'Uten tittel'}</div>)}</details>}
    </div>}
    </div>
  </div>; };

  const DbView = () => { const sc = page.schema || { views: [] };
    return <div style={{ padding: brett ? '0 14px 40px' : wide ? '0 56px 40px' : '0 20px 30px' }}>
      <div className="page-head" style={{ position: 'relative', paddingTop: wide ? 56 : 26 }}>
        <div onClick={() => !locked && setPicker({ id: pageId, inline: true })} style={{ display: 'inline-block', cursor: 'pointer', color: 'var(--muted2)', marginBottom: 6 }}><PageIcon icon={page.icon} size={48} /></div>
        {picker?.inline && picker.id === pageId && <EmojiPicker custom={data.customEmoji || []} style={{ left: 0, top: 110 }} onClose={() => setPicker(null)} onPick={e => { updPage(pageId, p => ({ ...p, icon: e })); setPicker(null); }} onRemove={() => { updPage(pageId, p => ({ ...p, icon: 'db' })); setPicker(null); }} />}
      </div>
      <Editable readOnly={locked} text={page.title} placeholder="Ny database" autoFocus={focus === 'title'} style={{ fontSize: wide ? 34 : 28, fontWeight: 700, lineHeight: 1.2, marginBottom: 14 }} onChange={t => updPage(pageId, p => ({ ...p, title: t }))} onKeyDown={e => e.key === 'Enter' && (e.preventDefault(), e.currentTarget.blur())} />
      {page.schema ? <Database dbId={pageId} pages={pages} people={people} wide={wide && !brett} ops={dbOps} views={sc.views} viewId={page.activeView} setViewId={v => updPage(pageId, p => ({ ...p, activeView: v }))}
        setViews={f => setSchema(pageId, s => ({ ...s, views: f(s.views) }))} />
        : <div style={{ color: 'var(--muted)' }}>Denne databasen er delt med deg, men radene ligger hos eieren.</div>}
    </div>; };

  // Kalender: egne hendelser fra ICS-abonnement, datoer i databasen og demo-hendelser
  const eventsOn = ds => [
    ...DEMO_EVENTS.filter(e => e.date === ds),
    ...calEvents.filter(e => (e.allDay ? e.start.slice(0, 10) : isoDay(new Date(e.start))) === ds).map(e => ({ time: e.allDay ? 'Hele' : new Date(e.start).toLocaleTimeString('nb-NO', { hour: '2-digit', minute: '2-digit' }), title: e.title, sub: e.location || 'Kalender', color: '#86b6ec' })),
    // Skjold Kalender: datoen og klokkeslettet kommer ferdig fra Skjoldlab (Oslo-tid)
    ...skjoldCal.events.filter(e => e.date === ds).map(e => ({ time: e.allDay ? 'Hele' : e.startTime || '', title: e.title, sub: ['Skjold Kalender', e.calendar, e.location].filter(Boolean).join(' · '), color: e.color || '#86b6ec', kal: e })),
    // Google Kalender fra Skjold-kontoen: også ferdig regnet om til Oslo-tid på serveren
    ...googleCal.events.filter(e => e.date === ds).map(e => ({ time: e.allDay ? 'Hele' : e.startTime || '', title: e.title, sub: ['Google Kalender', e.location].filter(Boolean).join(' · '), color: '#86b6ec', kal: { ...e, kilde: 'google' } })),
    ...Object.entries(pages).filter(([, r]) => r.rowOf && !r.trashed && pages[r.rowOf]?.schema).flatMap(([id, r]) => { const sc = pages[r.rowOf].schema, dp = dateProp(sc); if (!dp || r.vals?.[dp.id] !== ds) return [];
      const sp = statusProp(sc); return [{ time: '', title: r.title || 'Uten tittel', sub: `${pages[r.rowOf].title || 'Database'}${sp && r.vals?.[sp.id] ? ' · ' + r.vals[sp.id] : ''}`, color: 'var(--accent)', pageId: id }]; })
  ].sort((a, b) => (a.time || '99').localeCompare(b.time || '99'));
  const Cal = () => { const today = isoDay(new Date()), days = Array.from({ length: 7 }, (_, i) => { const d = new Date(weekStart + 'T12:00'); d.setDate(d.getDate() + i); return isoDay(d); });
    const shift = n => { const d = new Date(weekStart + 'T12:00'); d.setDate(d.getDate() + n * 7); setWeekStart(isoDay(d)); }, evs = eventsOn(selDay);
    return <div style={{ padding: '18px 22px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
        <div style={{ fontSize: 28, fontWeight: 700, textTransform: 'capitalize', flex: 1 }}>{new Date(selDay + 'T12:00').toLocaleDateString('nb-NO', { month: 'long' })}</div>
        <span onClick={() => shift(-1)} style={navBtn}>‹</span><span onClick={() => { const d = new Date(); d.setDate(d.getDate() - (d.getDay() + 6) % 7); setWeekStart(isoDay(d)); setSelDay(today); }} style={{ ...navBtn, width: 'auto', padding: '0 12px', fontSize: 14 }}>I dag</span><span onClick={() => shift(1)} style={navBtn}>›</span>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7,1fr)', textAlign: 'center', gap: 4, maxWidth: 560 }}>
        {days.map((ds, i) => { const sel = ds === selDay, isToday = ds === today, n = +ds.slice(8);
          return <div key={ds} onClick={() => setSelDay(ds)} style={{ cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
            <span style={{ fontSize: 12.5, color: 'var(--muted)' }}>{WD[i]}</span>
            <span style={{ width: 36, height: 36, borderRadius: '50%', display: 'grid', placeItems: 'center', fontSize: 16, fontWeight: 600, background: sel ? (isToday ? '#eb5757' : 'var(--text)') : 'transparent', color: sel ? (isToday ? '#fff' : 'var(--bg)') : isToday ? '#eb5757' : 'var(--text)' }}>{n}</span>
            <span style={{ width: 5, height: 5, borderRadius: '50%', background: eventsOn(ds).length ? 'var(--faint)' : 'transparent' }} /></div>; })}
      </div>
      <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--muted)', margin: '24px 0 10px' }}>{(selDay === today ? 'I dag · ' : '') + new Date(selDay + 'T12:00').toLocaleDateString('nb-NO', { weekday: 'long', day: 'numeric', month: 'long' })}</div>
      {!evs.length && <div style={{ color: 'var(--faint)', fontSize: 15 }}>Ingen hendelser</div>}
      {evs.map((e, i) => <div key={i} className="press" onClick={() => e.pageId ? open(e.pageId) : e.kal?.editable && setKalForm({ id: e.kal.id, kilde: e.kal.kilde || 'skjold', title: e.kal.title, date: e.kal.date, start: e.kal.allDay ? '' : e.kal.startTime || '', end: e.kal.allDay ? '' : e.kal.endTime || '' })} style={{ display: 'flex', gap: 12, padding: '10px 0', cursor: e.pageId || e.kal?.editable ? 'pointer' : 'default' }}>
        <span style={{ width: 46, fontSize: 14, color: 'var(--muted)', paddingTop: 2 }}>{e.time}</span><span style={{ width: 3, borderRadius: 2, background: e.color }} />
        <div><div style={{ fontSize: 16.5, fontWeight: 500 }}>{e.title}</div><div style={{ fontSize: 13.5, color: 'var(--muted)', marginTop: 2 }}>{e.sub}</div></div></div>)}
      {!kalForm && (skjoldCal.connected || googleCal.connected) && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 14 }}>
        {skjoldCal.connected && <button onClick={() => setKalForm({ kilde: 'skjold', title: '', date: selDay, start: '', end: '' })} style={smallBtn}>+ Ny hendelse i Skjold Kalender</button>}
        {googleCal.connected && <button onClick={() => setKalForm({ kilde: 'google', title: '', date: selDay, start: '', end: '' })} style={smallBtn}>+ Ny hendelse i Google Kalender</button>}</div>}
      {kalForm && <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxWidth: 420, marginTop: 16, padding: 14, borderRadius: 12, background: 'var(--s2)' }}>
        <b style={{ fontSize: 15 }}>{(kalForm.id ? 'Endre i ' : 'Ny hendelse i ') + KILDE[kalForm.kilde || 'skjold'][0]}</b>
        <input autoFocus value={kalForm.title} onChange={e => setKalForm(f => ({ ...f, title: e.target.value }))} placeholder="Tittel" style={kalField} />
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <input type="date" value={kalForm.date} onChange={e => setKalForm(f => ({ ...f, date: e.target.value }))} aria-label="Dato" style={{ ...kalField, flex: '1 1 140px' }} />
          <input type="time" value={kalForm.start} onChange={e => setKalForm(f => ({ ...f, start: e.target.value }))} aria-label="Starttid (tom for hele dagen)" style={{ ...kalField, flex: '1 1 90px' }} />
          <input type="time" value={kalForm.end} onChange={e => setKalForm(f => ({ ...f, end: e.target.value }))} aria-label="Sluttid" style={{ ...kalField, flex: '1 1 90px' }} /></div>
        <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>Uten klokkeslett blir det en heldagshendelse.</div>
        <div style={{ display: 'flex', gap: 8 }}><button onClick={saveKalForm} style={{ ...smallBtn, background: 'var(--text)', color: 'var(--bg)' }}>Lagre</button><button onClick={() => setKalForm(null)} style={smallBtn}>Avbryt</button>
          {kalForm.id && <button onClick={() => deleteKal(kalForm.id, kalForm.kilde || 'skjold')} style={{ ...smallBtn, marginLeft: 'auto', background: 'var(--red-bg)', color: 'var(--red-fg)' }}>Slett</button>}</div></div>}
      {googleCal.tilbud && !googleCal.connected && <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginTop: 18, padding: 12, borderRadius: 12, background: 'var(--s2)', maxWidth: 520 }}>
        <div style={{ flex: '1 1 220px', fontSize: 13.5, color: 'var(--muted)', lineHeight: 1.45 }}>Google Kalender er koblet til Skjold-kontoen din. Gi Notat lov én gang, så vises den her.</div>
        <button disabled={googleVenter} onClick={brukGoogle} style={{ ...smallBtn, background: 'var(--text)', color: 'var(--bg)' }}>{googleVenter ? 'Venter på Skjold Cloud …' : 'Vis Google Kalender'}</button></div>}
      {skjoldCal.error && <div style={{ fontSize: 13, color: 'var(--red-fg)', marginTop: 14 }}>Skjold Kalender: {skjoldCal.error}</div>}
      {googleCal.error && <div style={{ fontSize: 13, color: 'var(--red-fg)', marginTop: 14 }}>Google Kalender: {googleCal.error} (Innstillinger → E-post og kalender)</div>}
      {icsCal.error ? <div style={{ fontSize: 13, color: 'var(--red-fg)', marginTop: 14 }}>Kalenderabonnement: {icsCal.error}</div>
        : icsCal.feil > 0 && <div style={{ fontSize: 13, color: 'var(--red-fg)', marginTop: 14 }}>{icsCal.feil === 1 ? 'Ett kalenderabonnement' : `${icsCal.feil} kalenderabonnementer`} kunne ikke hentes. Sjekk adressen under Innstillinger → E-post og kalender.</div>}
      {sync.auth.token && !skjoldCal.connected && !skjoldCal.error && !googleCal.connected && !googleCal.error && !googleCal.tilbud && !icsCal.kilder && !icsCal.error &&
        <div style={{ fontSize: 13, color: 'var(--faint)', marginTop: 20 }}>Ingen kalender er koblet til. Koble til Skjold Kalender, Google Kalender eller et abonnement under Innstillinger → E-post og kalender.</div>}
      {!sync.auth.token && <div style={{ fontSize: 13, color: 'var(--faint)', marginTop: 20 }}>Logg inn og legg til en ICS-adresse under Innstillinger → E-post og kalender for å se din egen kalender her.</div>}
    </div>; };

  const when = w => { if (!w || !/^\d{4}-/.test(w)) return w; const m = (Date.now() - new Date(w)) / 6e4; return m < 1 ? 'nå' : m < 60 ? Math.round(m) + ' min' : m < 1440 ? Math.round(m / 60) + ' t' : new Date(w).toLocaleDateString('nb-NO', { day: 'numeric', month: 'short' }); };
  const [inboxTab, setInboxTab] = useState('alle');
  // Trykk på et varsel: åpne siden. Gjelder det en kommentar, åpnes kommentarene også, med kommentaren markert.
  // Finnes ikke siden lenger (slettet, i papirkurven, delingen er stoppet), sier vi fra i stedet for å gjøre ingenting.
  const apneVarsel = n => {
    if (!n.id) return;
    if (!alive(n.id)) return showToast(pages[n.id]?.trashed ? 'Siden ligger i papirkurven' : 'Siden finnes ikke lenger');
    open(n.id);
    if (erKommentar(n)) { setCommentQuote(''); setCommentFokus(n.comment || null); setComments(true); }
  };
  const Inbox = () => { const list = (data.inbox || []).filter(n => inboxTab === 'alle' || !n.read);
    return <div style={{ padding: '18px 0', maxWidth: 760, margin: '0 auto' }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '0 22px 12px' }}><div style={{ fontSize: 28, fontWeight: 700, flex: 1 }}>Innboks</div>
      {[['alle', 'Alle'], ['uleste', 'Uleste']].map(([k, l]) => <span key={k} onClick={() => setInboxTab(k)} style={{ fontSize: 13.5, padding: '4px 10px', borderRadius: 14, cursor: 'pointer', background: inboxTab === k ? 'var(--s4)' : 'transparent', color: inboxTab === k ? 'var(--text)' : 'var(--muted)' }}>{l}</span>)}
      {unread > 0 && <span onClick={() => setData(d => ({ ...d, inbox: d.inbox.map(n => ({ ...n, read: true })) }))} style={{ fontSize: 13.5, color: 'var(--muted)', cursor: 'pointer', marginLeft: 8 }}>Merk alle som lest</span>}</div>
    {!list.length && <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, padding: '90px 22px', color: 'var(--muted)', textAlign: 'center' }}>
      <span style={{ width: 52, height: 52, borderRadius: '50%', display: 'grid', placeItems: 'center', background: 'var(--accent-bg)', color: 'var(--accent-fg)', fontSize: 24 }}>✓</span>
      <div style={{ fontSize: 16, fontWeight: 600, color: 'var(--text2)' }}>Du er helt oppdatert</div>
      <div style={{ fontSize: 13.5, maxWidth: 300 }}>Kommentarer, delinger, påminnelser og automatiseringer dukker opp her.</div></div>}
    {list.map(n => <div key={n.key} className="press" onClick={() => { setData(d => ({ ...d, inbox: d.inbox.map(x => x.key === n.key ? { ...x, read: true } : x) })); apneVarsel(n); }} style={{ display: 'flex', gap: 12, padding: '12px 22px', cursor: 'pointer', alignItems: 'flex-start' }}>
      <PersonAvatar email={String(n.who || '').includes('@') ? n.who : undefined} name={n.who || n.a} color={n.c} size={34} />
      <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontSize: 15.5, lineHeight: 1.4 }}><b>{n.who}</b> {n.t}</div><div style={{ fontSize: 13, color: 'var(--muted)', marginTop: 3 }}>{n.page} · {when(n.when)}</div></div>
      {!n.read && <span style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--accent)', marginTop: 8 }} />}
      <span className="row-open" title="Fjern" onClick={e => { e.stopPropagation(); setData(d => ({ ...d, inbox: d.inbox.filter(x => x.key !== n.key) })); }} style={{ color: 'var(--faint)', padding: '0 4px' }}>×</span></div>)}
  </div>; };
  const Trash = () => { const list = Object.entries(pages).filter(([, p]) => p.trashed && !(p.parent && pages[p.parent]?.trashed));
    return <div style={{ padding: '18px 22px' }}>
      <div style={{ fontSize: 28, fontWeight: 700, marginBottom: 6 }}>Papirkurv</div>
      <div style={{ fontSize: 13.5, color: 'var(--muted)', marginBottom: 14 }}>Sider slettes for godt etter 30 dager.</div>
      {!list.length && <div style={{ color: 'var(--faint)' }}>Papirkurven er tom.</div>}
      {list.map(([id, p]) => <div key={id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 0', borderTop: '1px solid var(--line)' }}>
        <PageIcon icon={p.icon} size={20} /><div style={{ flex: 1, minWidth: 0 }}><div style={{ fontSize: 15.5, fontWeight: 500 }}>{p.title || 'Uten tittel'}</div><div style={{ fontSize: 12.5, color: 'var(--muted)' }}>Slettet {when(new Date(p.trashed).toISOString())} siden</div></div>
        <button onClick={() => restorePage(id)} style={smallBtn}>Gjenopprett</button>
        <button onClick={() => confirm('Slette for godt?') && purgePage(id)} style={{ ...smallBtn, background: 'var(--red-bg)', color: 'var(--red-fg)' }}>Slett for godt</button></div>)}
    </div>; };

  const qq = q.trim().toLowerCase();
  const results = Object.entries(pages).filter(([, p]) => !p.trashed && (filter !== 1 || !p.db) && (filter !== 2 || p.db) && (!qq || (p.title || '').toLowerCase().includes(qq) || (p.blocks || []).some(b => (b.text || '').toLowerCase().includes(qq)))).slice(0, 20);
  const Search = <div style={{ padding: '10px 18px' }}>
    <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
      <div style={{ flex: 1, height: 44, borderRadius: 22, background: 'var(--s3)', display: 'flex', alignItems: 'center', gap: 8, padding: '0 14px' }}><Icon.search size={18} />
        <input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="Søk" style={{ flex: 1, minWidth: 0, border: 0, outline: 'none', background: 'transparent', color: 'var(--text)', font: 'inherit', fontSize: 16.5 }} /></div>
      {!wide && <span onClick={() => { setScreen('home'); setQ(''); }} style={{ fontSize: 16, cursor: 'pointer' }}>Avbryt</span>}
    </div>
    <div style={{ display: 'flex', gap: 8, margin: '14px 0', flexWrap: 'wrap' }}>{['Alle', 'Sider', 'Databaser'].map((l, i) => <span key={l} onClick={() => setFilter(i)} style={{ padding: '6px 13px', borderRadius: 16, fontSize: 14, cursor: 'pointer', boxShadow: 'inset 0 0 0 1px var(--s5)', background: filter === i ? 'var(--text)' : 'transparent', color: filter === i ? 'var(--bg)' : 'var(--text)' }}>{l}</span>)}</div>
    <div style={{ fontSize: 13.5, color: 'var(--muted)', margin: '6px 4px' }}>{qq ? `${results.length} treff` : 'Alle sider'}</div>
    {results.map(([id, p]) => { const hit = qq && (p.blocks || []).find(b => (b.text || '').toLowerCase().includes(qq));
      return <div key={id} className="press" onClick={() => open(id)} style={{ display: 'flex', gap: 12, padding: '10px 4px', cursor: 'pointer', alignItems: 'center' }}>
        <span style={{ width: 28, display: 'grid', placeItems: 'center', color: 'var(--muted2)' }}><PageIcon icon={p.icon} size={20} /></span>
        <div style={{ minWidth: 0 }}><div style={{ fontSize: 16, fontWeight: 500 }}>{p.title || 'Uten tittel'}</div><div style={{ fontSize: 13.5, color: 'var(--muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{hit ? hit.text : p.db ? 'Database' : 'Privat'}</div></div></div>; })}
    {qq && <div onClick={() => ask(q)} style={{ marginTop: 10, padding: '12px 14px', borderRadius: 12, background: 'var(--s3)', cursor: 'pointer', display: 'flex', gap: 10, alignItems: 'center' }}><GlimtLogo size={26} /> Spør AI: «{q}»</div>}
  </div>;

  const AiSheet = <div className={'anim-tone' + (aiUt ? ' lukker' : '')} onClick={e => e.target === e.currentTarget && setAi(false)} style={{ position: 'absolute', inset: 0, zIndex: 10, background: 'rgba(0,0,0,.45)' }}>
    <div data-ark className={(wide ? 'anim-side-ark' : 'anim-ark') + (aiUt ? ' lukker' : '')} style={wide ? { position: 'absolute', right: 0, top: 0, bottom: 0, width: 380, background: 'var(--s1)', boxShadow: 'inset 1px 0 0 var(--line2)', display: 'flex', flexDirection: 'column', paddingTop: 'env(safe-area-inset-top)' }
      : { position: 'absolute', left: 0, right: 0, bottom: 0, top: 'calc(58px + env(safe-area-inset-top))', background: 'var(--s1)', borderRadius: '22px 22px 0 0', boxShadow: 'inset 0 1px 0 rgba(255,255,255,.07)', display: 'flex', flexDirection: 'column' }}>
      {!wide && <div onPointerDown={draNed(() => setAi(false))} style={{ display: 'flex', justifyContent: 'center', padding: '8px 0 0', touchAction: 'none' }}><span style={{ width: 38, height: 5, borderRadius: 3, background: 'var(--s7)' }} /></div>}
      <div onPointerDown={wide ? undefined : draNed(() => setAi(false))} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 18px 8px', touchAction: wide ? undefined : 'none' }}>
        <span onClick={() => setAi(false)} style={{ fontSize: 16, cursor: 'pointer' }}>Lukk</span>
        <label style={{ position: 'relative', display: 'flex', gap: 6, fontSize: 14, fontWeight: 600, padding: '6px 12px', borderRadius: 16, background: 'var(--line2)', cursor: 'pointer', maxWidth: '60%' }}>
          <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{modelLabel(valgtModell)}</span><span style={{ color: 'var(--muted)', fontWeight: 400 }}>⌄</span>
          <select aria-label="Modell" value={valgtModell} onChange={e => setModel(e.target.value)} style={{ position: 'absolute', inset: 0, opacity: 0, cursor: 'pointer' }}>
            <option value="">{modelLabel('')}</option>
            {kiGrupper(MODELS, kiInfo.suggested).map(([gruppe, liste]) => <optgroup key={gruppe} label={gruppe}>
              {liste.map(m => <option key={m} value={m}>{modelLabel(m)}</option>)}</optgroup>)}</select></label>
        <span onClick={nyChat} style={{ fontSize: 16, color: 'var(--muted)', cursor: 'pointer' }}>Ny</span>
      </div>
      <div ref={msgRef} style={{ flex: '1 1 0', overflow: 'auto', padding: '10px 18px', display: 'flex', flexDirection: 'column', gap: 14 }}>
        {!msgs.length && <div style={{ display: 'flex', flexDirection: 'column', gap: 18, paddingTop: 30 }}>
          <GlimtLogo size={52} /><div style={{ fontSize: 27, fontWeight: 700, lineHeight: 1.2 }}>Hva kan jeg hjelpe med?</div>
          {kiIkkeSattOpp && <KiOppsett kompakt api={api} toast={showToast} onBrukt={() => { setModel(''); hentModeller(); }} />}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>{sugg.map(([i, l]) => <div key={l} onClick={() => ask(l)} style={{ display: 'flex', gap: 12, alignItems: 'center', padding: '13px 14px', borderRadius: 12, background: 'var(--s3)', cursor: 'pointer', fontSize: 15.5 }}><span style={{ width: 22, textAlign: 'center' }}>{i}</span>{l}</div>)}</div></div>}
        {msgs.map((m, i) => m.r === 'u'
          ? <div key={i} style={{ alignSelf: 'flex-end', maxWidth: '82%', background: 'var(--s4)', padding: '10px 14px', borderRadius: 18, fontSize: 16, lineHeight: 1.45 }}>{m.t}</div>
          : <div key={i} style={{ alignSelf: 'flex-start', maxWidth: '96%', fontSize: 16, lineHeight: 1.55, whiteSpace: 'pre-wrap', color: 'var(--text2)' }}>{m.t}</div>)}
      </div>
      <form onSubmit={e => { e.preventDefault(); const v = input.trim(); if (v) ask(v); }} style={{ margin: '8px 14px calc(14px + max(env(safe-area-inset-bottom), var(--tastatur, 0px)))', background: 'var(--s3)', borderRadius: 22, padding: '10px 10px 10px 16px', display: 'flex', flexDirection: 'column', gap: 8, boxShadow: 'inset 0 0 0 1px rgba(255,255,255,.06)' }}>
        {ctx && <span style={{ alignSelf: 'flex-start', fontSize: 13, color: 'var(--text3)', background: 'var(--s5)', padding: '3px 9px', borderRadius: 10, maxWidth: '100%', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>@ {ctx}{page.private ? ' · 🔒 lokal AI' : ''}</span>}
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input value={input} onChange={e => setInput(e.target.value)} placeholder="Spør om hva som helst …" style={{ flex: 1, minWidth: 0, border: 0, outline: 'none', background: 'transparent', color: 'var(--text)', font: 'inherit', fontSize: 16.5 }} />
          <button type="submit" style={{ width: 34, height: 34, borderRadius: '50%', border: 0, background: 'var(--text)', color: 'var(--bg)', fontSize: 17, fontWeight: 700, cursor: 'pointer' }}>↑</button></div>
      </form>
    </div>
  </div>;

  const Settings = <SettingsView lukker={settingsUt} wide={wide} data={data} setData={setData} sync={sync} appIcon={appIcon} toast={showToast} prefs={prefs} setPref={setPref} initialTab={settingsTab}
    onImport={({ pages: np, roots }, label) => { setData(d => ({ ...d, pages: { ...d.pages, ...np }, priv: [...roots, ...d.priv] })); addInbox({ a: '↓', who: 'Import', t: `${label.toLowerCase()} · ${Object.keys(np).length} sider`, page: 'Arbeidsområde', id: roots[0] }); showToast(`${label}: ${Object.keys(np).length} sider`); }}
    onRestorePage={(id, pg) => setData(d => ({ ...d, pages: { ...d.pages, [id]: { ...pg, trashed: undefined, t: Date.now(), parent: pg.parent && d.pages[pg.parent] ? pg.parent : null } }, priv: d.priv.includes(id) || pg.parent ? d.priv : [id, ...d.priv] }))}
    setAppIcon={k => { setData(d => ({ ...d, appIcon: k })); setTimeout(() => applyNativeIcon(k, iconRef.current?.innerHTML, true).then(r => r === 'unsupported' && showToast('Enheten støtter ikke bytte av appikon')), 50); }} onClose={() => { setSettings(false); setSettingsTab(null); }}
    onModels={(m, info) => { setModels(['', ...m]); if (info) setKiInfo({ suggested: info.suggested || {}, errors: info.errors || {}, lastet: true }); }}
    onReset={() => { if (confirm('Tilbakestille alle notater på denne enheten til eksempeldata?')) { setData(d => withIds({ ...d, ...fresh() })); setSettings(false); setScreen('home'); } }} />;

  // Kontekstmeny for en side (sidetre og ···-menyen)
  const pageActions = id => { const p = pages[id]; if (!p) return [];
    return [
      ...(brett && mobilValg && kanVelgesPåMobil(p) ? [['Velg flere', () => flere.start(id)]] : []),
      ...(wide ? [['Åpne i ny fane', () => open(id, 'tab')], ['Åpne i nytt vindu', () => openWindow(id)], ['Åpne i sidekikk', () => setPeek(id)]] : []),
      [p.fav ? 'Fjern fra favoritter' : 'Legg til i favoritter', () => updPage(id, x => ({ ...x, fav: !x.fav }))],
      ...(id === pageId && isPg ? [['Del og publiser', () => setModal({ type: 'share' })], ['Sidehistorikk', () => setModal({ type: 'history' })], ['Sideanalyse', () => setModal({ type: 'analytics' })], ['Kommentarer', () => setComments(true)]] : []),
      [(p.fullWidth ?? prefs.fullWidth) ? 'Vanlig bredde' : 'Full bredde', () => updPage(id, x => ({ ...x, fullWidth: !(x.fullWidth ?? prefs.fullWidth) }))],
      [p.locked ? 'Lås opp siden' : 'Lås side', () => { updPage(id, x => ({ ...x, locked: !x.locked })); showToast(p.locked ? 'Siden er låst opp' : 'Siden er låst'); }],
      [p.wiki ? 'Fjern wiki-merke' : 'Gjør om til wiki', () => updPage(id, x => ({ ...x, wiki: !x.wiki }))],
      ...(wide ? [['Gi nytt navn', () => setRenaming(id)]] : []),
      ['Dupliser', () => duplicate(id)],
      ['Legg til underside', () => newPage(id)],
      ...(p.parent ? [['Flytt til toppnivå', () => setParent(id, null)]] : []),
      [p.private ? 'Fjern privat-merking' : 'Merk som privat (bare lokal AI)', () => { updPage(id, x => ({ ...x, private: !x.private })); showToast(p.private ? 'Ikke lenger privat' : 'Privat · sendes aldri til Gemini eller Claude'); }],
      ['Flytt til …', () => setModal({ type: 'move', id })],
      ['Kopier tekst', () => { navigator.clipboard?.writeText((p.title || '') + '\n\n' + pageText(p)); showToast('Kopiert'); }],
      ...(id.startsWith('s:') ? [] : [['Legg i Drive', () => leggIDrive(id)], ...(driveAdresse() ? [['Bytt Drive-adresse …', () => leggIDrive(id, true)]] : [])]),
      ['Send som e-post', () => { location.href = `mailto:?subject=${encodeURIComponent(p.title || 'Notat')}&body=${encodeURIComponent(pageText(p).slice(0, 1800))}`; }],
      ['Eksporter som PDF', () => printPages([p], fileUrl, pages, { pdf: true }) || showToast('Tillat popup-vinduer for å skrive ut')],
      ['Lagre som mal', () => saveTemplate(id)],
      ['Spør AI om siden', () => { open(id); setAi(true); }],
      ...(p.db || p.shared ? [] : [['Flytt til papirkurven', () => deletePage(id)]])
    ]; };
  const menuBox = { position: 'fixed', zIndex: 45, width: 250, background: 'var(--menu)', backdropFilter: 'blur(20px)', WebkitBackdropFilter: 'blur(20px)', borderRadius: 12, padding: '6px 0', boxShadow: '0 12px 32px rgba(0,0,0,.5)' };
  const menuItems = (id, close) => <>{pageActions(id).map(([l, f]) => <div key={l} className="press" onClick={() => { close(); f(); }} style={{ padding: wide ? '8px 14px' : '13px 16px', fontSize: wide ? 14 : 16, cursor: 'pointer', color: l === 'Flytt til papirkurven' ? 'var(--red-fg)' : 'var(--text)' }}>{l}</div>)}
    {pages[id]?.t && <div style={{ fontSize: 12, color: 'var(--faint)', padding: '8px 14px 4px', boxShadow: 'inset 0 1px 0 var(--s6)', marginTop: 4 }}>Sist redigert {new Date(pages[id].t).toLocaleString('nb-NO', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</div>}</>;
  const CtxMenu = ctxVist && <><div className={ctxUt ? 'lukker' : undefined} onClick={() => setCtxMenu(null)} onContextMenu={e => { e.preventDefault(); setCtxMenu(null); }} style={{ position: 'fixed', inset: 0, zIndex: 44 }} />
    <div className={'anim-pop' + (ctxUt ? ' lukker' : '')} style={{ ...menuBox, left: Math.min(ctxVist.x, window.innerWidth - 260), top: Math.max(8, Math.min(ctxVist.y, window.innerHeight - 560)), maxHeight: 'calc(100vh - 16px)', overflow: 'auto', transformOrigin: 'top left' }}>{menuItems(ctxVist.id, () => setCtxMenu(null))}</div></>;
  const Picker = picker && !picker.inline && <EmojiPicker custom={data.customEmoji || []} style={{ position: 'fixed', left: Math.min(picker.x, window.innerWidth - 350), top: Math.min(picker.y, window.innerHeight - 360) }}
    onClose={() => setPicker(null)} onPick={e => { updPage(picker.id, p => ({ ...p, icon: e })); setPicker(null); }} onRemove={() => { updPage(picker.id, p => ({ ...p, icon: 'doc' })); setPicker(null); }} />;

  // Side-menyen (⋯ øverst til høyre)
  const copyLink = id => { navigator.clipboard?.writeText(sideUrl(appBase(), id)); showToast('Lenken er kopiert'); };
  const download = (name, text, type = 'text/markdown') => saveFile(new Blob([text], { type }), name);
  const words = p => (p.blocks || []).reduce((n, b) => n + ((b.text || '') + ' ' + (b.body || '')).split(/\s+/).filter(Boolean).length, 0);
  const closeMenu = () => { setMenu(false); setPmSub(null); setPmQ(''); };
  // Glassmeny: gjennomsiktig glass med fjær inn fra ···-knappen, snarveier øverst og linjeikoner i samme strek (styles.css → .glass-meny)
  const kompaktMeny = !wide && platform() === 'ios';
  const PageMenu = () => { const p = page, id = pageId, shared = id.startsWith('s:');
    const ic = I => <I size={wide ? 17 : 19} />;
    const tog = on => <span aria-hidden style={{ marginLeft: 'auto', position: 'relative', width: wide ? 32 : 40, height: wide ? 19 : 24, borderRadius: 12, background: on ? 'var(--accent)' : 'var(--gm-pill)', boxShadow: on ? 'none' : 'inset 0 0 0 1px var(--gm-sep)', flex: 'none', transition: 'background var(--middels)' }}><span style={{ position: 'absolute', top: 2, left: 2, transform: on ? `translateX(${wide ? 13 : 16}px)` : 'none', width: wide ? 15 : 20, height: wide ? 15 : 20, borderRadius: '50%', background: '#fff', boxShadow: '0 1px 3px rgba(0,0,0,.25)', transition: 'transform 260ms var(--fjær)' }} /></span>;
    const favorite = () => { updPage(id, x => ({ ...x, fav: !x.fav })); showToast(p.fav ? 'Fjernet fra favoritter' : 'Lagt til i favoritter'); };
    // Snarveiene øverst: ikon over tekst. [kort navn, ikon, handling, holdes åpen]
    const quick = [
      ['Favoritt', <Icon.star size={22} on={!!p.fav} />, favorite, true],
      ['Kopier lenke', <Icon.link size={22} />, () => copyLink(id)],
      ['Del', <Icon.share2 size={22} />, () => setModal({ type: 'share' })]
    ];
    // Radene: [navn, ikon, handling, '›' (undermeny) eller bryter, holdes åpen]. null = skillelinje.
    const main = [
      ['Kopier sideinnhold', ic(Icon.copy), () => { navigator.clipboard?.writeText((p.title || '') + '\n\n' + pageText(p)); showToast('Innholdet er kopiert'); }],
      ...(shared ? [] : [['Dupliser', ic(Icon.dup), () => duplicate(id)], ['Flytt til', ic(Icon.move), () => setModal({ type: 'move', id })]]),
      ['Versjonshistorikk', ic(Icon.history), () => setModal({ type: 'history' })],
      ['Oppdateringer og analyser', ic(Icon.chart), () => setModal({ type: 'analytics' })], null,
      ['Utseende og oppsett', ic(Icon.sliders), () => setPmSub('look'), '›'],
      ['Bruk med KI', ic(Icon.sparkle), () => setPmSub('ki'), '›'], null,
      ['Lås side', ic(Icon.lock), () => { updPage(id, x => ({ ...x, locked: !x.locked })); showToast(p.locked ? 'Siden er låst opp' : 'Siden er låst'); }, tog(!!p.locked), true],
      ['Mer', ic(Icon.dots), () => setPmSub('more'), '›'],
      ...(p.db || p.shared ? [] : [null, ['Flytt til papirkurven', ic(Icon.trash), () => deletePage(id)]])
    ];
    const look = [
      ['Liten tekst', ic(Icon.textSize), () => updPage(id, x => ({ ...x, small: !x.small })), tog(!!p.small), true],
      ['Full bredde', ic(Icon.width), () => updPage(id, x => ({ ...x, fullWidth: !(x.fullWidth ?? prefs.fullWidth) })), tog(!!full), true],
      [p.fav ? 'Fjern fra favoritter' : 'Legg til i favoritter', <Icon.star size={wide ? 17 : 19} />, () => updPage(id, x => ({ ...x, fav: !x.fav }))],
      // iPhone: tilbake til den gamle skrivesiden (verktøylinja over tastaturet)
      ...(!wide && platform() === 'ios' ? [['Klassisk skriveside', ic(Icon.edit), () => setPref('klassiskSkriv', !prefs.klassiskSkriv), tog(!!prefs.klassiskSkriv), true]] : [])
    ];
    const ki = [['Spør KI om siden', ic(Icon.sparkle), () => setAi(true)], ['Oppsummer siden', ic(Icon.lines), () => ask('Oppsummer denne siden')],
      [p.private ? 'Tillat skytjenester for siden' : 'Bare lokal KI for siden', ic(Icon.shield), () => { updPage(id, x => ({ ...x, private: !x.private })); showToast(p.private ? 'Ikke lenger privat' : 'Privat · sendes aldri til Gemini eller Claude'); }]];
    const more = [
      ...(wide ? [['Åpne i ny fane', ic(Icon.newTab), () => open(id, 'tab')], ['Åpne i nytt vindu', ic(Icon.window), () => openWindow(id)]] : []),
      [p.wiki ? 'Fjern wiki-merke' : 'Gjør om til wiki', ic(Icon.book), () => updPage(id, x => ({ ...x, wiki: !x.wiki }))],
      ['Lagre som mal', ic(Icon.template), () => saveTemplate(id)], null,
      ['Importer', ic(Icon.download), () => { setSettingsTab('import'); setSettings(true); }],
      ['Eksporter som Markdown', ic(Icon.upload), () => download((p.title || 'side').replace(/[\\/:*?"<>|]+/g, '-') + '.md', pageToMd(p, pages))],
      ['Eksporter som PDF', ic(Icon.upload), () => printPages([p], fileUrl, pages, { pdf: true }) || showToast('Tillat popup-vinduer for å skrive ut')],
      ['Send som e-post', ic(Icon.mail), () => { location.href = `mailto:?subject=${encodeURIComponent(p.title || 'Notat')}&body=${encodeURIComponent(pageText(p).slice(0, 1800))}`; }],
      ...(shared ? [] : [['Legg i Skjold Drive', ic(Icon.cloud), () => leggIDrive(id)]]),
      ...(!p.parent || shared ? [] : [['Flytt til toppnivå', ic(Icon.toTop), () => setParent(id, null)]])
    ];
    // Søket finner alt, også snarveiene og radene i undermenyene
    const all = [['Kopier lenke', ic(Icon.link), () => copyLink(id)], ['Del og publiser', ic(Icon.share2), () => setModal({ type: 'share' })], ...main, ...look, ...ki, ...more].filter(a => a && a[3] !== '›');
    const ql = pmQ.trim().toLowerCase();
    const list = ql ? all.filter(a => a[0].toLowerCase().includes(ql)) : pmSub === 'look' ? look : pmSub === 'ki' ? ki : pmSub === 'more' ? more : main;
    const red = a => a[0] === 'Flytt til papirkurven';
    const row = (a, k) => a ? <div key={k} role={a[3] && a[3] !== '›' ? 'menuitemcheckbox' : 'menuitem'} className="press gm-rad" onClick={() => { a[2](); if (!a[4] && a[3] !== '›') closeMenu(); }}
      style={{ display: 'flex', alignItems: 'center', gap: kompaktMeny ? 10 : 12, minHeight: wide ? 34 : kompaktMeny ? 44 : 46, padding: wide ? '0 12px' : kompaktMeny ? '5px 10px' : '0 14px', borderRadius: wide ? 12 : 18, fontSize: wide ? 14 : 16.5, color: red(a) ? 'var(--red-fg)' : 'var(--text)' }}>
      <span style={{ width: 22, display: 'grid', placeItems: 'center', color: red(a) ? 'var(--red-fg)' : 'var(--gm-ikon)', flex: 'none' }}>{a[1]}</span>
      <span style={{ flex: 1, minWidth: 0, whiteSpace: kompaktMeny ? 'normal' : 'nowrap', overflowWrap: 'anywhere', overflow: 'hidden', textOverflow: 'ellipsis' }}>{a[0]}</span>
      {a[3] === '›' ? <span style={{ display: 'flex', color: kompaktMeny ? 'currentColor' : 'var(--faint)' }}><Icon.chevron size={wide ? 12 : kompaktMeny ? 18 : 14} /></span> : a[3]}</div> : <div key={k} className="gm-sep" />;
    if (!wide) return TelefonMeny({ p, id, shared, ic, favorite, main, look, ki, more, all, ql, row });
    return <><div className={menuUt ? 'lukker' : undefined} onClick={closeMenu} style={{ position: 'fixed', inset: 0, zIndex: 11 }} />
      <div role="menu" aria-label="Valg for siden" className={'glass-meny' + (menuUt ? ' lukker' : '')} style={{ position: 'absolute', zIndex: 12, right: wide ? 12 : 14, top: wide ? 42 : 'calc(54px + env(safe-area-inset-top))', width: wide ? 284 : 'min(316px, calc(100vw - 28px))', boxSizing: 'border-box', maxHeight: wide ? 'calc(100% - 56px)' : 'calc(100% - 72px - env(safe-area-inset-top))', overflow: 'auto' }}>
        {pmSub && !ql ? <><div role="menuitem" className="press gm-rad" onClick={() => setPmSub(null)} style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: wide ? 34 : 44, padding: wide ? '0 10px' : '0 12px', borderRadius: wide ? 12 : 18, fontSize: wide ? 14 : 16, fontWeight: 600, color: 'var(--text)' }}>
            <span style={{ display: 'flex', color: 'var(--gm-ikon)' }}><Icon.chevronLeft size={wide ? 14 : 16} /></span>{{ look: 'Utseende og oppsett', ki: 'Bruk med KI', more: 'Mer' }[pmSub]}</div><div className="gm-sep" /></>
          : <label className="gm-sok" style={{ display: 'flex', alignItems: 'center', gap: 8, height: wide ? 32 : 38, borderRadius: 999, background: 'var(--gm-pill)', padding: '0 13px', margin: '0 0 8px', color: 'var(--muted)', transition: 'box-shadow 150ms' }}><Icon.search size={wide ? 15 : 17} />
            <input autoFocus={wide} value={pmQ} onChange={e => setPmQ(e.target.value)} placeholder="Søk etter handlinger …" aria-label="Søk etter handlinger" style={{ flex: 1, minWidth: 0, border: 0, outline: 'none', background: 'transparent', color: 'var(--text)', font: 'inherit', fontSize: wide ? 13.5 : 16 }} /></label>}
        {!pmSub && !ql && <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6, marginBottom: 6 }}>
          {quick.map(([l, i, f, keep]) => <div key={l} role="menuitem" aria-pressed={l === 'Favoritt' ? !!p.fav : undefined} className="press gm-snar" onClick={() => { f(); if (!keep) closeMenu(); }}
            style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 5, padding: wide ? '9px 4px 7px' : '12px 4px 9px', borderRadius: wide ? 14 : 18, background: 'var(--gm-pill)', color: l === 'Favoritt' && p.fav ? 'var(--accent-fg)' : 'var(--text)' }}>
            <span style={{ display: 'flex', color: l === 'Favoritt' && p.fav ? 'var(--accent)' : 'var(--gm-ikon)' }}>{i}</span>
            <span style={{ fontSize: wide ? 11.5 : 12.5, fontWeight: 500, whiteSpace: 'nowrap' }}>{l}</span></div>)}</div>}
        {pmSub === 'look' && !ql && <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 6, padding: '4px 2px 8px' }}>
          {[['', 'Standard', 'var(--font)'], ['serif', 'Serif', '"Iowan Old Style", Georgia, serif'], ['mono', 'Mono', 'var(--mono)']].map(([k, l, f]) => <div key={k} className="press gm-snar" onClick={() => updPage(pageId, x => ({ ...x, font: k || undefined }))} style={{ textAlign: 'center', padding: '8px 0 6px', borderRadius: 16, background: (p.font || '') === k ? 'var(--accent-bg)' : 'var(--gm-pill)', boxShadow: (p.font || '') === k ? 'inset 0 0 0 1px var(--accent)' : 'none' }}>
            <div style={{ fontFamily: f, fontSize: 22, lineHeight: 1.2, color: (p.font || '') === k ? 'var(--accent-fg)' : 'var(--text)' }}>Ag</div><div style={{ fontSize: 11.5, color: 'var(--muted)' }}>{l}</div></div>)}</div>}
        {list.map(row)}
        {!list.length && <div style={{ fontSize: 14, color: 'var(--muted)', padding: '10px 14px' }}>Ingen treff</div>}
        {!pmSub && !ql && <><div className="gm-sep" /><div style={{ fontSize: 12, color: 'var(--faint)', padding: '6px 14px 6px', lineHeight: 1.55 }}>
          <div>Sist redigert{p.t ? ' ' + new Date(p.t).toLocaleString('nb-NO', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : ''}</div>
          <div>{words(p)} ord</div></div></>}
      </div></>; };

  // ⋯-menyen på telefon: glasspanel som vokser ut fra ⋯-knappen. Øverst Favoritt og Kopier lenke, så ikon, omslag og
  // kommentar, dupliser og lås, papirkurven og «Mer» (resten av valgene, med søk). Nederst hvem som redigerte sist.
  // Lukkes ved trykk utenfor, med Esc, eller ved å dra panelet opp eller sveipe det mot høyre. docs/bevegelse.md.
  const TelefonMeny = ({ p, id, shared, ic, favorite, main, look, ki, more, all, ql, row }) => {
    const ic2 = I => <I size={21} />;
    const komm = kommentarerPa(p).filter(c => !c.resolved).length;
    const lås = () => { haptikk.valg(); updPage(id, x => ({ ...x, locked: !x.locked })); showToast(p.locked ? 'Siden er låst opp' : 'Siden er låst'); };
    const topp = [['Favoritt', <Icon.star size={24} on={!!p.fav} />, () => { haptikk.valg(); favorite(); }, true], ['Kopier lenke', <Icon.link size={24} />, () => copyLink(id)]];
    const kanEndre = !p.locked && !p.rowOf;
    // Åpnet fra skrivesiden på iPhone: det som lå under ⋯ (Mer) i den gamle skrivestripa, for blokken markøren stod i
    const bi = id === pageId && menyBlokk ? (p.blocks || []).findIndex(b => b.id === menyBlokk) : -1, bb = bi >= 0 ? p.blocks[bi] : null;
    const vedKnappen = () => document.querySelector('[data-glass="sidevalg"]')?.getBoundingClientRect() || { left: 0, right: window.innerWidth - 16, top: 60, bottom: 60, width: 0, height: 0 };
    const tilBlokk = sub => { setSlash(null); setBmSub(sub); setBlockMenu({ i: bi, at: vedKnappen() }); };
    const blokk = bb ? [
      ['Blokkmeny …', <span style={{ letterSpacing: -3, fontSize: 14 }}>⋮⋮</span>, () => tilBlokk(null)],
      ['Gjør om til …', <span style={{ fontSize: 15, fontWeight: 600 }}>Aa</span>, () => tilBlokk('type')],
      ['Lenke til en side', ic2(Icon.link), () => applyType(bi, 'link')],
      ['Ligning i teksten', <span style={{ fontFamily: 'var(--mono)', fontSize: 16 }}>∑</span>, () => applyType(bi, 'imath')],
      ...(bi > 0 ? [['Flytt opp', <span style={{ fontSize: 17 }}>↑</span>, () => dropBlock(bi, { i: bi - 1, where: 'above' })]] : []),
      ...(bi < p.blocks.length - 1 ? [['Flytt ned', <span style={{ fontSize: 17 }}>↓</span>, () => dropBlock(bi, { i: bi + 1, where: 'below' })]] : []), null,
      ['Spør KI om blokken', ic2(Icon.sparkle), () => { setAi(true); if (bb.text) setInput(`Om «${bb.text.slice(0, 80)}»: `); }]] : [];
    const hoved = [
      ...(bb ? [['Blokken med markøren', ic2(Icon.lines), () => setPmSub('blokk'), '›'], null] : []),
      ...(kanEndre ? [[p.icon && p.icon !== 'doc' ? 'Endre ikon' : 'Legg til ikon', ic2(Icon.smil), () => setPicker({ id, inline: true })],
        [p.cover ? 'Endre omslag' : 'Legg til omslag', ic2(Icon.image), () => setPmSub('omslag'), '›']] : []),
      [komm ? `Kommentarer (${komm})` : 'Legg til kommentar', ic2(Icon.chat), () => { setCommentQuote(''); setComments(true); }], null,
      ...(shared ? [] : [['Dupliser', ic2(Icon.dup), () => duplicate(id)], ...(kompaktMeny ? [null] : [])]),
      [p.locked ? 'Lås opp side' : 'Lås side', p.locked ? ic2(Icon.laasOpp) : ic2(Icon.lock), lås], ...(kompaktMeny ? [] : [null]),
      ...(p.db || p.shared ? [] : [['Flytt til papirkurven', ic2(Icon.trash), () => deletePage(id)]]),
      ['Mer', ic2(Icon.dots), () => setPmSub('mer'), '›']];
    // «Mer»: alt fra den gamle menyen som ikke ligger over (ingen funksjoner forsvinner)
    const over = new Set(['Dupliser', 'Lås side', 'Mer', 'Flytt til papirkurven']);
    const rens = l => l.filter((a, k, x) => a || (k > 0 && k < x.length - 1 && x[k - 1]));
    const mer = rens([['Del og publiser', ic(Icon.share2), () => setModal({ type: 'share' })], ...main.filter(a => !a || !over.has(a[0])), null, ...more]);
    const liste = ql ? all.filter(a => a[0].toLowerCase().includes(ql)) : { mer, look, ki, blokk }[pmSub] || hoved;
    const forrige = { look: 'mer', ki: 'mer' }[pmSub] || null;
    const navn = { mer: 'Mer', blokk: 'Blokken med markøren', look: 'Utseende og oppsett', ki: 'Bruk med KI', omslag: p.cover ? 'Endre omslag' : 'Legg til omslag' }[pmSub];
    const settOmslag = c => { haptikk.valg(); updPage(id, x => ({ ...x, cover: c })); closeMenu(); };
    const hvem = (n => n.charAt(0).toUpperCase() + n.slice(1))(me?.name || (sync.auth.email || '').split('@')[0] || 'Du');
    const d = p.t ? new Date(p.t) : null;
    const når = d && `${d.toLocaleDateString('nb-NO', { day: 'numeric', month: 'long', ...(d.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}) })} kl. ${d.toLocaleTimeString('nb-NO', { hour: '2-digit', minute: '2-digit' })}`;
    const bytt = TM.sist !== (pmSub || '') && !menuUt; TM.sist = menuUt ? '' : (pmSub || '');
    return <>
      <div data-glass-gjennom className={'tm-demp anim-tone' + (menuUt ? ' lukker' : '')} onClick={closeMenu} style={{ position: 'fixed', inset: 0, zIndex: 11 }} />
      <div role="menu" aria-label="Valg for siden" data-under={pmSub || undefined} className={'glass-meny telefon-meny' + (menuUt ? ' lukker' : '')} onTouchStart={draMeny(closeMenu)}
        onClickCapture={e => { if (e.currentTarget.dataset.dro !== undefined) { e.stopPropagation(); e.preventDefault(); } }}>
        <div key={pmSub || 'hoved'} className={bytt ? 'tm-bytt' : undefined}>
          {pmSub && <><div role="menuitem" className="press gm-rad" onClick={() => { setPmSub(forrige); setPmQ(''); }} style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 46, padding: '0 12px', borderRadius: 26, fontSize: 16.5, fontWeight: 600, color: 'var(--text)' }}>
            <span style={{ display: 'flex', color: 'var(--gm-ikon)' }}><Icon.chevronLeft size={16} /></span>{navn}</div><div className="gm-sep" /></>}
          {pmSub === 'mer' && <label className="gm-sok" style={{ display: 'flex', alignItems: 'center', gap: 8, height: 40, borderRadius: 999, background: 'var(--gm-pill)', padding: '0 14px', margin: '4px 2px 8px', color: 'var(--muted)', transition: 'box-shadow 150ms' }}><Icon.search size={17} />
            <input value={pmQ} onChange={e => setPmQ(e.target.value)} placeholder="Søk etter handlinger …" aria-label="Søk etter handlinger" style={{ flex: 1, minWidth: 0, border: 0, outline: 'none', background: 'transparent', color: 'var(--text)', font: 'inherit', fontSize: 16 }} /></label>}
          {!pmSub && <div className="tm-snarveier">
            {topp.map(([l, i, f, keep]) => <button key={l} type="button" role={keep ? 'menuitemcheckbox' : 'menuitem'}
              aria-checked={keep ? !!p.fav : undefined} className="press gm-snar" onClick={() => { f(); if (!keep) closeMenu(); }}>
              <span aria-hidden="true">{i}</span>{l}</button>)}</div>}
          {!pmSub && <div className="gm-sep" />}
          {pmSub === 'omslag' && !ql ? <div style={{ padding: '4px 4px 2px' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8 }}>
              {COVERS.map(c => <div key={c} role="menuitemradio" aria-checked={p.cover === c} aria-label="Omslag" className="press" onClick={() => settOmslag(c)}
                style={{ height: 46, borderRadius: 14, background: c, cursor: 'pointer', boxShadow: p.cover === c ? '0 0 0 2px var(--accent)' : 'inset 0 0 0 .5px rgba(255,255,255,.12)' }} />)}</div>
            <div style={{ height: 8 }} />
            {row(['Last opp bilde', ic(Icon.upload), async () => { const f = await pickFile('image/*'); if (!f) return; try { const r = await uploadFile(f, 2000); updPage(id, x => ({ ...x, cover: `url("${r.url}")` })); } catch (err) { showToast(err.message); } }], 'opp')}
            {p.cover && row(['Fjern omslag', ic(Icon.close), () => updPage(id, x => ({ ...x, cover: undefined }))], 'fjern')}
          </div> : liste.map(row)}
          {!liste.length && <div style={{ fontSize: 14, color: 'var(--muted)', padding: '10px 14px' }}>Ingen treff</div>}
          {!pmSub && <><div className="gm-sep" /><div className="tm-redigert">{når ? `${hvem} redigerte ${når}` : 'Ikke redigert ennå'}</div></>}
          {pmSub === 'mer' && !ql && <><div className="gm-sep" /><div style={{ fontSize: 13, color: 'var(--faint)', padding: '6px 14px 8px' }}>{words(p)} ord</div></>}
        </div>
      </div></>; };
  // Dra ⋯-menyen opp eller sveip den mot høyre for å lukke den. Følger fingeren, lukker over terskel eller ved fart,
  // ellers fjærer den tilbake. Loddrett dra lukker bare når menyen ikke kan rulles.
  const draMeny = lukk => e => {
    const t0 = e.touches?.[0]; if (!t0 || e.touches.length > 1 || e.target.closest?.('input')) return;
    const el = e.currentTarget, x0 = t0.clientX, y0 = t0.clientY;
    let modus = null, dx = 0, dy = 0, sist = { x: x0, y: y0, t: performance.now() }, fart = 0;
    const flytt = ev => {
      const t = ev.touches[0]; if (!t) return;
      const ddx = t.clientX - x0, ddy = t.clientY - y0;
      if (!modus) {
        if (Math.hypot(ddx, ddy) < 8) return;
        const kanRulle = el.scrollHeight > el.clientHeight + 2;
        modus = Math.abs(ddx) > Math.abs(ddy) * 1.2 ? 'x' : ddy < 0 && !kanRulle ? 'y' : 'av';
        if (modus === 'av') return;
        el.style.animation = 'none'; el.style.transition = 'none'; el.dataset.dro = '';
      }
      if (modus === 'av') return;
      ev.preventDefault();
      const nå = performance.now(), d = modus === 'x' ? t.clientX - sist.x : sist.y - t.clientY;
      fart = fart * .3 + d / Math.max(1, nå - sist.t) * .7; sist = { x: t.clientX, y: t.clientY, t: nå };
      dx = modus === 'x' ? (ddx >= 0 ? ddx : -gummi(-ddx, 30)) : 0;
      dy = modus === 'y' ? ddy : 0;
      const m = Math.max(Math.abs(dx), Math.abs(dy));
      el.style.transform = reduser() ? '' : `translate(${dx}px, ${dy}px) scale(${1 - Math.min(.06, m / 2000)})`;
      el.style.opacity = String(1 - Math.min(.5, m / 400));
    };
    const slipp = () => {
      el.removeEventListener('touchmove', flytt); el.removeEventListener('touchend', slipp); el.removeEventListener('touchcancel', slipp);
      setTimeout(() => { delete el.dataset.dro; }, 0);
      if (!modus || modus === 'av') return;
      const m = modus === 'x' ? dx : -dy;
      if (m > 70 || (fart > .5 && m > 16)) {
        haptikk.lett();
        el.dataset.dratt = '';
        el.style.transition = `transform 180ms ${KURVE.inn}, opacity 180ms`;
        el.style.transform = reduser() ? '' : modus === 'x' ? `translate(${dx + 120}px, 0) scale(.94)` : `translate(0, ${dy - 80}px) scale(.94)`;
        el.style.opacity = '0';
        lukk();
      } else {
        el.style.transition = `transform 340ms ${KURVE.slipp}, opacity 200ms`;
        el.style.transform = ''; el.style.opacity = '';
      }
    };
    el.addEventListener('touchmove', flytt, { passive: false }); el.addEventListener('touchend', slipp); el.addEventListener('touchcancel', slipp);
  };

  const meetingDone = r => {
    // KI-teksten kan ha [[Tittel]]-lenker; entydige titler blir [[#id]] som når en side lastes
    const ki = t => fromAi(t, pages);
    r = { ...r, summary: ki(r.summary), decisions: r.decisions.map(ki), todos: r.todos.map(ki) };
    const id = 'p' + uid(), date = new Date().toLocaleDateString('nb-NO', { day: 'numeric', month: 'short' });
    const blocks = [{ type: 'callout', icon: '🎙️', text: `Transkribert med whisper på serveren · ${r.minutes} min` }, { type: 'h', text: 'Sammendrag' }, { type: 'p', text: r.summary },
      ...(r.decisions.length ? [{ type: 'h', text: 'Beslutninger' }, ...r.decisions.map(t => ({ type: 'li', text: t }))] : []),
      ...(r.todos.length ? [{ type: 'h', text: 'Gjøremål' }, ...r.todos.map(t => ({ type: 'todo', text: t, done: false }))] : []),
      { type: 'toggle', text: 'Transkripsjon', body: r.transcript }].map(b => ({ id: uid(), ...b }));
    setData(d => ({ ...d, pages: { ...d.pages, [id]: { icon: 'i:snakk:blå', title: `Møtenotater ${date}`, props: [{ k: 'Type', v: 'AI-møtenotat', c: 'yellow' }], blocks, t: Date.now(), todosToTasks: r.todos.map(t => linkText(t, pages)) } }, priv: [id, ...d.priv] }));
    addInbox({ a: 'M', who: 'Skjold Notat AI', t: 'lagde sammendrag av møtet ditt', page: `Møtenotater ${date}`, id });
    setModal(null); open(id); showToast('Møtenotat opprettet');
  };
  const Modals = <>
    {syncedPick !== null && <Modal title="Synkronisert blokk" onClose={() => setSyncedPick(null)}>
      <div style={{ fontSize: 13.5, color: 'var(--muted)', marginBottom: 10 }}>Samme innhold på flere sider. Endrer du det ett sted, endres det overalt.</div>
      <button style={smallBtn} onClick={() => { const ref = uid(), i = syncedPick; setData(d => ({ ...d, synced: { ...(d.synced || {}), [ref]: page.blocks[i]?.text || '' } })); updBlock(i, { type: 'synced', ref, id: page.blocks[i].id || uid() }); setSyncedPick(null); }}>＋ Ny synkronisert blokk</button>
      {Object.entries(data.synced || {}).length > 0 && <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--muted)', margin: '16px 0 6px' }}>Eller sett inn en du har fra før</div>}
      {Object.entries(data.synced || {}).map(([ref, text]) => <div key={ref} className="press" onClick={() => { updBlock(syncedPick, { type: 'synced', ref, id: page.blocks[syncedPick].id || uid() }); setSyncedPick(null); }} style={{ padding: '8px 10px', borderRadius: 6, cursor: 'pointer', fontSize: 14.5, borderTop: '1px solid var(--line)' }}>⟳ {(text || 'Tom').slice(0, 90)}</div>)}
    </Modal>}
    {modal?.type === 'share' && <ShareModal page={page} pageId={page.shared ? page.shared.pageId : pageId} sharedFrom={page.shared} server={data.server} toast={showToast} onClose={() => setModal(null)} onLock={() => updPage(pageId, x => ({ ...x, locked: !x.locked }))} />}
    {modal?.type === 'history' && <HistoryModal pageId={pageId} current={page} onClose={() => setModal(null)} onRestore={old => { updPage(pageId, p => ({ ...p, ...old })); setModal(null); showToast('Versjonen er gjenopprettet'); }} />}
    {modal?.type === 'analytics' && <AnalyticsModal page={page} pageId={pageId} onClose={() => setModal(null)} />}
    {modal?.type === 'meeting' && <MeetingModal onClose={() => setModal(null)} toast={showToast} onDone={meetingDone} ask={p => askText(p)} />}
    {modal?.type === 'automations' && <AutomationsModal list={data.automations || []} dbId={modal.db} pages={pages} onChange={l => setData(d => ({ ...d, automations: l }))} onClose={() => setModal(null)} />}
    {modal?.type === 'pickdb' && <PickDb pages={pages} onClose={() => setModal(null)} onPick={db => { const sc = schemaOf(pages, db), vs = (sc.views?.length ? sc.views : [newView()]).map(v => ({ ...v, id: 'v' + uid() })); updBlock(modal.i, { type: 'dbview', db, views: vs, viewId: vs[0].id, text: '', id: page.blocks[modal.i]?.id || uid() }); setModal(null); }} />}
    {modal?.type === 'moveblock' && <Modal title="Flytt blokken til …" onClose={() => setModal(null)}>
      {Object.entries(pages).filter(([k, p]) => !p.trashed && !p.db && k !== pageId && !k.startsWith('s:')).sort((a, b) => (b[1].t || 0) - (a[1].t || 0)).slice(0, 40).map(([k, p]) => <div key={k} className="press" onClick={() => { const b = page.blocks[modal.i]; if (b) { removeBlock(modal.i); updPage(k, x => ({ ...x, blocks: [...(x.blocks || []).filter(y => y.type !== 'p' || y.text), b] })); showToast(`Flyttet til «${p.title || 'Uten tittel'}»`); } setModal(null); }} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '8px 6px', borderRadius: 6, cursor: 'pointer' }}><PageIcon icon={p.icon} size={16} />{p.title || 'Uten tittel'}{p.rowOf && <span style={{ color: 'var(--faint)', fontSize: 13 }}>· {pages[p.rowOf]?.title}</span>}</div>)}
    </Modal>}
    {modal?.type === 'templates' && <Modal title="Ny side fra mal" onClose={() => setModal(null)}>
      {!(data.templates || []).length ? <div style={{ color: 'var(--muted)', fontSize: 14 }}>Ingen maler ennå. Åpne en side og velg ··· → Lagre som mal.</div>
        : data.templates.map(t => <div key={t.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 0', borderTop: '1px solid var(--line)' }}>
          <PageIcon icon={t.icon} size={18} /><span style={{ flex: 1 }}>{t.title}</span>
          <button style={smallBtn} onClick={() => fromTemplate(t)}>Bruk</button>
          <span onClick={() => setData(d => ({ ...d, templates: d.templates.filter(x => x.id !== t.id) }))} style={{ cursor: 'pointer', color: 'var(--faint)' }}>×</span></div>)}
    </Modal>}
    {modal?.type === 'offline' && <Modal title="Offline-sider" onClose={() => setModal(null)}>
      <div style={{ color: 'var(--muted)', fontSize: 14, lineHeight: 1.5, marginBottom: 10 }}>Egne sider lagres på enheten og synkes når du er på nett igjen. Delte sider og vedlegg kan kreve nett. Sidene under er merket «Tilgjengelig mens du er frakoblet».</div>
      {!Object.keys(pages).some(k => pages[k].offline && !pages[k].trashed) ? <div style={{ color: 'var(--faint)', fontSize: 14 }}>Ingen sider er merket ennå. Åpne en side og velg ··· → Tilgjengelig mens du er frakoblet.</div>
        : Object.keys(pages).filter(k => pages[k].offline && !pages[k].trashed).map(k => <div key={k} className="press" onClick={() => { setModal(null); open(k); }} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 0', borderTop: '1px solid var(--line)', cursor: 'pointer' }}>
          <PageIcon icon={pages[k].icon} size={18} /><span style={{ flex: 1 }}>{pages[k].title || 'Uten tittel'}</span>
          <span onClick={e => { e.stopPropagation(); updPage(k, x => ({ ...x, offline: undefined })); }} style={{ cursor: 'pointer', color: 'var(--faint)' }}>×</span></div>)}
    </Modal>}
    {modal?.type === 'move' && <Modal title={`Flytt «${pages[modal.id]?.title || 'Uten tittel'}»`} onClose={() => setModal(null)}>
      <div className="press" onClick={() => { setParent(modal.id, null); setModal(null); }} style={{ padding: '8px 6px', borderRadius: 6, cursor: 'pointer' }}>⤒ Toppnivå</div>
      {Object.entries(pages).filter(([k, p]) => !p.trashed && !p.db && k !== modal.id && !isDescendant(modal.id, k)).map(([k, p]) => <div key={k} className="press" onClick={() => { setParent(modal.id, k); setModal(null); }} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '8px 6px', borderRadius: 6, cursor: 'pointer' }}><PageIcon icon={p.icon} size={16} />{p.title || 'Uten tittel'}</div>)}
    </Modal>}
    {comments && isPg && <Comments wide={wide} comments={kommentarerPa(page)} fokus={commentFokus} draft={commentQuote} me={sync.auth.email || 'Deg'} onClose={() => { setComments(false); setCommentQuote(''); setCommentFokus(null); }} onChange={c => updPage(pageId, p => ({ ...p, comments: c }))} />}
  </>;
  const oppdateringsfelt = ['ios', 'android'].includes(platform()) && screen !== 'graph' &&
    <DraNed key={screen + ':' + pageId} ios={platform() === 'ios'} oppdater={oppdaterAlt} />;
  const visInnhold = () => screen === 'page' ? PageView() : screen === 'db' ? DbView() : screen === 'cal' ? Cal() : screen === 'inbox' ? Inbox() : screen === 'trash' ? Trash() : screen === 'search' ? Search
    : screen === 'graph' ? <div style={{ position: 'relative', height: '100%', minHeight: 420 }}><Graph pages={pages} current={data.recent[0]} onOpen={id => open(id)} /></div> : Home();
  // Feilgrensen fanger feil i visningen, så appen viser «Gå tilbake» i stedet for en blank skjerm
  const content = <Feilgrense nokkel={`${screen}:${isPg ? pageId : ''}`} onTilbake={back}><Vis f={visInnhold} /></Feilgrense>;

  // ---------- wide (iPad / Mac) ----------
  // Uten innlogging: velkomst eller innlogging i stedet for appen.
  if (!økt.demo && !sync.auth.token) return <>
    <AuthGate data={data} setData={setData} sync={sync} toast={showToast} />
    {toastVist && <div key={toastVist} className={'anim-toast' + (toastUt ? ' lukker' : '')} style={{ ...toastSt(30), position: 'fixed', zIndex: 60 }}>{toastVist}</div>}
  </>;

  if (wide) {
    const sbHidden = !!prefs.sbHidden;
    const visPanel = vis => setPref('sbHidden', !vis);
    const velgFane = f => { settBrettFane(f); visPanel(true); setNbInnMeny(false); };
    const brIx = edit.blk ? (page.blocks || []).findIndex(b => b.id === edit.blk) : -1;
    const nyBlokk = type => {
      const i = brIx < 0 ? (page.blocks || []).length : brIx + 1;
      const id = uid();
      insertBlock(i, { id, type, text: '' }, true);
      setSlashQ(''); setSlashSel(0); setSlash(type === 'p' ? i : null);
    };
    const sbW = Math.min(420, Math.max(220, prefs.sbWidth || 300));
    const web = platform() === 'web';
    const isMac = /Mac/.test(navigator.platform) && /Electron/.test(navigator.userAgent);
    const macTaster = /Mac|iPad|iPhone/.test(navigator.platform);
    const nav = (k, label, ic, f, extra) => <div className={'press sb-rad' + (screen === k ? ' på' : '')} onClick={f || (() => { setScreen(k); setMenu(false); })}><span className="ik">{ic}</span><span style={{ flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{label}</span>{extra}</div>;
    const SKJERM = { home: ['Hjem', <Icon.home size={14} />], cal: ['Kalender', <Icon.cal size={14} />], inbox: ['Innboks', <Icon.inbox size={14} />], search: ['Søk', <Icon.search size={14} />], trash: ['Papirkurv', <Icon.trash size={14} />], graph: ['Sidekart', <Icon.graph size={14} />] };
    const erSide = t => (t.screen === 'page' || t.screen === 'db') && pages[t.pageId];
    const tabLabel = t => erSide(t) ? (pages[t.pageId].title || 'Uten tittel') : (SKJERM[t.screen] || SKJERM.home)[0];
    const tabIcon = t => erSide(t) ? <PageIcon icon={pages[t.pageId].icon} size={web ? 18 : 14} /> : <span style={{ display: 'flex', color: 'var(--muted2)' }}>{(SKJERM[t.screen] || SKJERM.home)[1]}</span>;
    // Profilbildet øverst til høyre (som i de andre Skjold-tjenestene): rund avatar med Skjold-ringen. Trykk åpner
    // brukermenyen (samme som nederst i sidestolpen) under knappen; på nettbrett profilmenyen. Drar ikke vinduet.
    const toppProfil = str => {
      const åpen = nettbrett ? nbMeny === 'topp' : !!brukerMeny?.topp;
      return <button type="button" className={'press nodrag topp-profil' + (åpen ? ' på' : '')} aria-label="Profil og konto" title={navn} aria-haspopup="menu" aria-expanded={åpen}
        onClick={e => { if (nettbrett) { setNbMeny(m => m ? false : 'topp'); return; } const r = e.currentTarget.getBoundingClientRect(); setBrukerMeny(m => m ? null : { x: r.right, y: r.bottom, topp: true }); }}>
        <MyAvatar email={sync.auth.email} size={str} bg="var(--s1)" /></button>;
    };
    const iconBtn = (title, ic, f, extra, av) => <span title={title} aria-label={title} role="button" onClick={av ? undefined : f} className={'press nodrag topp-knapp' + (av ? ' av' : '')}>{ic}{extra}</span>;
    const prikk = <span style={{ position: 'absolute', top: 5, right: 5, width: 7, height: 7, borderRadius: '50%', background: 'var(--accent)' }} />;
    const isShared = isPg && (page.shared || (page.rowOf && pages[page.rowOf]?.shared));
    const apneKal = ds => { const d = new Date(ds + 'T12:00'); d.setDate(d.getDate() - (d.getDay() + 6) % 7); setWeekStart(isoDay(d)); setSelDay(ds); setScreen('cal'); };
    // Kommende hendelser: de neste 14 dagene, høyst tre. Det som allerede er over i dag, tas ikke med.
    const kommende = [];
    if (prefs.sbEvents !== false) {
      const naa = new Date(), hm = naa.toTimeString().slice(0, 5);
      for (let i = 0; i < 14 && kommende.length < 3; i++) {
        const d = new Date(naa); d.setDate(d.getDate() + i); const ds = isoDay(d);
        for (const e of eventsOn(ds)) { if (kommende.length >= 3) break; if (i === 0 && /^\d/.test(e.time || '') && e.time < hm) continue; kommende.push({ ...e, ds, dag: i === 0 ? 'I dag' : i === 1 ? 'I morgen' : d.toLocaleDateString('nb-NO', { weekday: 'short', day: 'numeric', month: 'short' }) }); }
      }
    }
    const navn = me.name || (data.workspaceName && data.workspaceName !== 'Marg' ? data.workspaceName : '') || (sync.auth.email || '').split('@')[0] || 'Skjold Notat';
    const dragKant = e => {
      e.preventDefault(); const el = e.currentTarget, venstre = el.parentElement.getBoundingClientRect().left; el.classList.add('dras');
      const flytt = ev => setPref('sbWidth', Math.round(Math.min(420, Math.max(220, ev.clientX - venstre))));
      const slipp = () => { el.classList.remove('dras'); window.removeEventListener('pointermove', flytt); window.removeEventListener('pointerup', slipp); };
      window.addEventListener('pointermove', flytt); window.addEventListener('pointerup', slipp);
    };
    const brukerValg = [
      ['Innstillinger', <Icon.gear size={16} />, () => setSettings(true), macTaster ? '⌘,' : ''],
      ['Tilpass sidestolpe', <Icon.sliders size={16} />, () => { setSettingsTab('sidestolpe'); setSettings(true); }],
      ['Inviter personer', <Icon.users size={16} />, () => { setSettingsTab('personer'); setSettings(true); }], null,
      ['Importer', <Icon.download size={16} />, () => { setSettingsTab('import'); setSettings(true); }],
      ['KI-møtenotater', <Icon.mic size={16} />, () => setModal({ type: 'meeting' })],
      ['Sidekart', <Icon.graph size={16} />, () => setScreen('graph')],
      ['Papirkurv', <Icon.trash size={16} />, () => setScreen('trash'), trashCount ? String(trashCount) : ''], null,
      ['Logg ut', <Icon.toTop size={16} />, () => sync.logout()]
    ];
    const SNARVEIER = [['⌘N', 'Ny side'], ['⌘T', 'Ny fane'], ['⌘W', 'Lukk fane'], ['⌃⇥', 'Neste fane'], ['⌘K', 'Søk eller spør'], ['⌘\\', 'Vis eller skjul sidestolpen'],
      ['⌘[  ⌘]', 'Tilbake og frem'], ['⌘P', 'Skriv ut'], ['⌘⇧E', 'Ligning i teksten'], ['/', 'Blokkmenyen i en tom linje'], ['[[', 'Lenke til en side'], ['⌘/', 'Denne oversikten']];
    // ---------- nettbrett (iPad og Android-nettbrett) ----------
    // Sidestolpen har fire faner (Hjem, Chat, Kalender, Innboks) som runde knapper øverst, og en glassrad nederst.
    const NB_FANER = [['hjem', 'Hjem', Icon.home], ['chat', 'Chat', Icon.chat], ['kal', 'Kalender', Icon.cal], ['innboks', 'Innboks', Icon.inbox]];
    const nbFane = brett ? brettFane : NB_FANER.some(f => f[0] === prefs.sbFane) ? prefs.sbFane : 'hjem';
    const nbRad = (key, ic, tekst, f, extra) => <div key={key} className="press nb-rad" role="button" onClick={f}><span className="ik">{ic}</span><span className="tx">{tekst}</span>{extra}</div>;
    const nbTom = t => <div style={{ padding: '10px 22px', fontSize: 14.5, color: 'var(--muted)', lineHeight: 1.5 }}>{t}</div>;
    const nbHjem = nettbrett && !brett && <>
      {nav('skole', 'Skole', <Icon.book size={16} />, tilSkole)}
      <div>{sectionHead('Nylige')}{!closed.Nylige && (data.recent.filter(alive).length ? data.recent.filter(alive).slice(0, 8).map(id => treeRow(id)) : nbTom('Sidene du åpner, dukker opp her.'))}</div>
      <div>{sectionHead('Favoritter')}{!closed.Favoritter && (favs.length ? favs.map(id => treeRow(id)) : nbTom('Trykk på stjernen øverst på en side for å legge den her.'))}</div>
      <div>{sectionHead('Delt', <span className="press sb-pluss nb-mer" title="Del en side" onClick={() => isPg ? setModal({ type: 'share' }) : (setSettingsTab('personer'), setSettings(true))}>···</span>)}
        {!closed.Delt && (sharedIds.length ? sharedIds.map(id => treeRow(id)) : nbTom('Ingen sider er delt med deg ennå.'))}</div>
      <div>{sectionHead('Privat', <span className="press sb-pluss nb-mer" title="Ny side" onClick={() => newPage()}><Icon.plus size={17} /></span>, dropZone('Privat', id => setParent(id, null)))}
        {!closed.Privat && roots.map(id => treeRow(id))}</div>
    </>;
    // Chat: agenten (Skjold Glimt) og samtalene gruppert per måned
    const maaned = t => new Date(t).toLocaleDateString('nb-NO', { month: 'long', year: 'numeric' });
    const nbChat = nettbrett && <>
      <div className="nb-overskrift">Agenter</div>
      {nbRad('agent', <span className="nb-agent"><GlimtLogo size={28} round /></span>, 'Skjold Glimt', () => { nyChat(); setAi(true); })}
      {nbRad('ny', <Icon.chatPlus size={20} />, 'Ny chat', () => { nyChat(); setAi(true); })}
      {samtaler.length ? samtaler.map((c, i) => <React.Fragment key={c.id}>
        {(i === 0 || maaned(samtaler[i - 1].t) !== maaned(c.t)) && <div className="nb-overskrift">{maaned(c.t)}</div>}
        {nbRad(c.id, null, c.tittel, () => apneSamtale(c))}</React.Fragment>)
        : nbTom('Samtalene dine med KI lagres her. Trykk «Spør KI» nederst for å starte.')}
    </>;
    // Kalender: hendelsene de neste 30 dagene, gruppert per dag
    const nbKal = [];
    if (nettbrett && nbFane === 'kal') {
      const naa = new Date();
      for (let i = 0; i < 30; i++) { const d = new Date(naa); d.setDate(d.getDate() + i); const ds = isoDay(d), l = eventsOn(ds); if (l.length) nbKal.push({ ds, dag: i === 0 ? 'I dag' : i === 1 ? 'I morgen' : d.toLocaleDateString('nb-NO', { weekday: 'long', day: 'numeric', month: 'long' }), l }); }
    }
    const nbKalender = nettbrett && <>
      {nbKal.length ? nbKal.map(g => <React.Fragment key={g.ds}><div className="nb-overskrift">{g.dag}</div>
        {g.l.map((e, i) => nbRad(g.ds + i, <span style={{ width: 4, height: 22, borderRadius: 2, background: e.color || 'var(--accent)' }} />,
          <><span style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis' }}>{e.title}</span>{e.time && <span className="nb-tid">{e.time}</span>}</>,
          () => e.pageId ? open(e.pageId) : apneKal(g.ds)))}</React.Fragment>)
        : nbTom('Ingen hendelser de neste 30 dagene.')}
      {nbRad('apne', <Icon.cal size={20} />, <span style={{ color: 'var(--muted)' }}>Åpne kalenderen</span>, () => setScreen('cal'))}
    </>;
    // Innboks: varslene med ikon, tittel, dato og prikk for ulest. Filter (alle/uleste) og ··· øverst.
    const nbVarsler = (data.inbox || []).filter(n => inboxTab === 'alle' || !n.read);
    const nbInnboks = nettbrett && <>
      <div className="nb-innboks-topp">
        <span style={{ flex: 1, fontSize: 15, fontWeight: 600, color: 'var(--muted)' }}>{inboxTab === 'uleste' ? 'Uleste' : 'Alle varsler'}</span>
        <span className="press nb-mer" role="button" aria-label="Filter" title={inboxTab === 'uleste' ? 'Vis alle' : 'Vis bare uleste'} onClick={() => setInboxTab(inboxTab === 'uleste' ? 'alle' : 'uleste')} style={{ color: inboxTab === 'uleste' ? 'var(--accent)' : undefined }}><Icon.filter size={20} /></span>
        <span className="press nb-mer" role="button" aria-label="Flere valg" onClick={() => setNbInnMeny(m => !m)}>···</span>
      </div>
      {nbInnMeny && <div className="glass-meny nb-liten-meny">
        {unread > 0 && <div className="press gm-rad" onClick={() => { setNbInnMeny(false); setData(d => ({ ...d, inbox: d.inbox.map(n => ({ ...n, read: true })) })); }}>Merk alle som lest</div>}
        <div className="press gm-rad" onClick={() => { setNbInnMeny(false); setScreen('inbox'); }}>Åpne innboksen</div>
        <div className="press gm-rad" onClick={() => { setNbInnMeny(false); setSettingsTab('varsler'); setSettings(true); }}>Varslingsinnstillinger</div></div>}
      {nbVarsler.length ? nbVarsler.map(n => <div key={n.key} className="press nb-varsel" onClick={() => { setData(d => ({ ...d, inbox: d.inbox.map(x => x.key === n.key ? { ...x, read: true } : x) })); apneVarsel(n); }}>
        <PersonAvatar email={String(n.who || '').includes('@') ? n.who : undefined} name={n.who || n.a} color={n.c} size={30} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}><span style={{ flex: 1, minWidth: 0, fontSize: 16, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{n.who}</span>
            <span style={{ fontSize: 13.5, color: 'var(--muted)', flex: 'none' }}>{when(n.when)}</span>
            <span style={{ width: 8, height: 8, borderRadius: '50%', flex: 'none', alignSelf: 'center', background: n.read ? 'transparent' : 'var(--accent)' }} /></div>
          <div style={{ fontSize: 15, lineHeight: 1.4, color: 'var(--text2)', marginTop: 2 }}>{n.t}</div>
          {n.page && <div style={{ fontSize: 13, color: 'var(--faint)', marginTop: 2 }}>{n.page}</div>}</div></div>)
        : nbTom(inboxTab === 'uleste' ? 'Ingen uleste varsler.' : 'Du er helt oppdatert. Kommentarer, delinger og påminnelser dukker opp her.')}
    </>;
    // Liquid Glass (iOS 26): glassraden nederst tegnes som systemets glassknapper (src/glass.js), ellers CSS-glass
    const nbSok = () => setPalette(true), nbSpor = () => { nyChat(); setAi(true); }, nbNy = () => newPage();
    glassSpec.current = settingsVist ? valgGlass : nettbrett && !sbHidden ? {
      nbSok: { gruppe: 'nbBunn', deler: [{ symbol: 'magnifyingglass', etikett: 'Søk', f: nbSok }] },
      nbSpor: { gruppe: 'nbBunn', deler: [{ bilde: true, symbol: 'sparkles', tekst: 'Spør KI', dempet: true, venstre: true, f: nbSpor }] },
      nbNy: { gruppe: 'nbBunn', deler: [{ symbol: 'square.and.pencil', etikett: 'Ny side', f: nbNy }] },
    } : {};
    const nbAside = nettbrett && !brett && <aside className="sidebar nb-sidestolpe" style={{ width: sbW, flex: 'none', position: 'relative', boxShadow: 'inset -1px 0 0 var(--line)', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      <div className="nb-faner" role="tablist" aria-label="Sidestolpen">
        <button type="button" className={'press nb-rund nb-profil' + (nbMeny === true ? ' på' : '')} aria-label="Profil og arbeidsområde" aria-haspopup="menu" onClick={() => setNbMeny(m => m === true ? false : true)}><MyAvatar email={sync.auth.email} size={34} bg="var(--s4)" /></button>
        {NB_FANER.map(([k, l, Ic]) => <button key={k} type="button" role="tab" aria-selected={nbFane === k} aria-label={l} title={l} className={'press nb-rund' + (nbFane === k ? ' på' : '')} onClick={() => { setPref('sbFane', k); setNbInnMeny(false); }}>
          <Ic size={21} />{k === 'innboks' && unread > 0 && <span className="nb-prikk" />}</button>)}
      </div>
      <div className="nb-innhold">{nbFane === 'chat' ? nbChat : nbFane === 'kal' ? nbKalender : nbFane === 'innboks' ? nbInnboks : nbHjem}</div>
      {/* Den flytende glassraden nederst: søk, Spør KI og ny side */}
      <div className="nb-glassrad">
        <button type="button" data-glass="nbSok" className="press nb-rund glass-knapp" aria-label="Søk" onClick={nbSok}><Icon.search size={21} /></button>
        <button type="button" data-glass="nbSpor" className="press nb-kapsel glass-knapp" onClick={nbSpor}><span data-glass-bilde className="nb-agent"><GlimtLogo size={32} round /></span>Spør KI</button>
        <button type="button" data-glass="nbNy" className="press nb-rund glass-knapp" aria-label="Ny side" onClick={nbNy}><Icon.edit size={21} /></button>
      </div>
    </aside>;
    // Profilmenyen (glass): arbeidsområde, innstillinger, frakoblede sider, medlemmer, papirkurv og hjelp
    const nbProfil = [
      ...(brett ? [['Hjem', <Icon.home size={20} />, () => setScreen('home')],
        ['Sidekart', <Icon.graph size={20}/>, () => setScreen('graph')],
        ['Søk i alle sider', <Icon.search size={20}/>, nbSok]] : []),
      ['Bytt arbeidsområde', <Icon.swap size={20} />, () => { setSettingsTab('generelt'); setSettings(true); }], null,
      ['Innstillinger', <Icon.gear size={20} />, () => setSettings(true)],
      ['Offline-sider', <Icon.offline size={20} />, () => setModal({ type: 'offline' })],
      ['Medlemmer', <Icon.users size={20} />, () => { setSettingsTab('personer'); setSettings(true); }],
      ['Papirkurv', <Icon.trash size={20} />, () => setScreen('trash')],
      ['Hjelp og støtte', <Icon.help size={20} />, () => setHjelp(true)], null,
      ['Logg ut', <Icon.toTop size={20} />, () => sync.logout()]
    ];
    const nbProfilMeny = nettbrett && nbMenyVist && <><div className={nbMenyUt ? 'lukker' : undefined} onClick={() => setNbMeny(false)} style={{ position: 'fixed', inset: 0, zIndex: 44 }} />
      <div role="menu" aria-label="Profil" className={'glass-meny nb-profilmeny' + (nbMenyVist === 'topp' ? ' fra-topp' : '') + (nbMenyUt ? ' lukker' : '')}>
        <div className="nb-hvem"><b>{navn}</b><span>{sync.auth.email ? sync.auth.email + ' · ' : ''}{shortServer(data.server)}</span></div>
        {nbProfil.map((v, i) => v ? <div key={v[0]} role="menuitem" className="press gm-rad nb-mrad" onClick={() => { setNbMeny(false); v[2](); }}><span className="ik">{v[1]}</span>{v[0]}</div> : <div key={'s' + i} className="gm-sep" />)}
      </div></>;
    // Toppfeltet: skjul sidestolpen, tilbake og frem, sideikon og tittel (eller brødsmuler). Del, stjerne og ··· til høyre.
    const nbTopp = nettbrett && !brett && <div className="nb-topp">
      {iconBtn(sbHidden ? 'Vis sidestolpen' : 'Skjul sidestolpen', <Icon.panel size={22} />, () => setPref('sbHidden', !sbHidden))}
      {iconBtn('Tilbake', <Icon.arrowLeft size={21} />, goBack, null, !cur.back.length)}
      {iconBtn('Frem', <Icon.arrowRight size={21} />, goFwd, null, !cur.fwd.length)}
      <div style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 4, marginLeft: 6, fontSize: 16.5, whiteSpace: 'nowrap', overflow: 'hidden' }}>
        {isPg ? (prefs.nbSmuler ? [...crumbs(pageId), pageId] : [pageId]).map((id, i, a) => <React.Fragment key={id}>{i > 0 && <span style={{ color: 'var(--faint)' }}>/</span>}
          <span className="press" onClick={() => open(id)} style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '4px 6px', borderRadius: 8, minWidth: 0, color: i === a.length - 1 ? 'var(--text)' : 'var(--muted)', fontWeight: i === a.length - 1 ? 500 : 400 }}>
            <PageIcon icon={pages[id].icon} size={17} /><span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{pages[id].title || 'Uten tittel'}</span></span></React.Fragment>)
          : <span style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '4px 6px', fontWeight: 500 }}>{tabIcon(cur)}{tabLabel(cur)}</span>}
      </div>
      {isPg && <>
        {iconBtn('Del', <Icon.share2 size={21} />, () => setModal({ type: 'share' }))}
        {iconBtn(page.fav ? 'Fjern fra favoritter' : 'Legg til i favoritter', <Icon.star size={21} on={page.fav} />, () => updPage(pageId, x => ({ ...x, fav: !x.fav })))}
        {iconBtn('Handlinger', <span style={{ letterSpacing: 2, fontSize: 18, fontWeight: 700, lineHeight: 1 }}>···</span>, () => setHandlinger(true))}
      </>}
      <Appvelger />
      {toppProfil(34)}
    </div>;
    // Arket «Handlinger» (glass, med håndtak): skrift, sidehandlinger, frakoblet, og utseendet på siden
    const nbHand = nettbrett && handVist && isPg && (() => { const p = page, id = pageId, delt = id.startsWith('s:');
      const lukk = () => setHandlinger(false);
      const bryter = on => <span aria-hidden className={'nb-bryter' + (on ? ' på' : '')}><i /></span>;
      const grupper = [
        [['Legg til i favoritter', <Icon.star size={21} on={p.fav} />, () => updPage(id, x => ({ ...x, fav: !x.fav })), null, p.fav ? 'Fjern fra favoritter' : null],
          ['Del', <Icon.share2 size={21} />, () => setModal({ type: 'share' })],
          ...(brett && !delt && !p.rowOf ? [[p.arkivert ? 'Ta ut av arkiv' : 'Arkiver side', <ArkivIkon/>, () => {
            updPage(id, x => ({ ...x, arkivert: !x.arkivert })); velgFane(p.arkivert ? 'sider' : 'arkiv');
          }]] : []),
          ['Kopier lenke', <Icon.link size={21} />, () => copyLink(id)],
          ['Kopier sideinnhold', <Icon.clipboard size={21} />, () => { navigator.clipboard?.writeText((p.title || '') + '\n\n' + pageText(p)); showToast('Innholdet er kopiert'); }],
          ...(delt ? [] : [['Dupliser', <Icon.dup size={21} />, () => duplicate(id)], ['Flytt til', <Icon.move size={21} />, () => setModal({ type: 'move', id })]]),
          ...(p.db || p.shared ? [] : [['Flytt til papirkurven', <Icon.trash size={21} />, () => deletePage(id), null, null, true]])],
        [['Tilgjengelig mens du er frakoblet', <Icon.offline size={21} />, () => { updPage(id, x => ({ ...x, offline: !x.offline })); showToast(p.offline ? 'Ikke lenger merket for frakoblet bruk' : 'Siden holdes klar på enheten'); }, bryter(!!p.offline)]],
        [[p.cover ? 'Endre forsidebilde' : 'Legg til forsidebilde', <Icon.image size={21} />, () => p.cover ? setCover(true) : updPage(id, x => ({ ...x, cover: 'linear-gradient(135deg,#3a2a10,#d9a441)' }))],
          ...(brett ? [['Endre ikon', <Icon.smil size={21}/>, () => setPicker({ id, inline: true })]] : []),
          ['Legg til en kommentar', <Icon.commentPlus size={21} />, () => { setCommentQuote(''); setComments(true); }],
          [prefs.nbSmuler ? 'Skjul brødsmulenavigering' : 'Vis brødsmulenavigering', <Icon.crumbs size={21} />, () => setPref('nbSmuler', !prefs.nbSmuler)],
          ['Full bredde', <Icon.width size={21} />, () => updPage(id, x => ({ ...x, fullWidth: !(x.fullWidth ?? prefs.fullWidth) })), bryter(!!full)],
          ['Tilpass side', <Icon.sliders size={21} />, () => { setPmSub('look'); setMenu(true); }]]
      ];
      return <div className={'nb-ark-bak anim-tone' + (handUt ? ' lukker' : '')} onClick={e => e.target === e.currentTarget && lukk()}>
        <div role="dialog" aria-label="Handlinger" className={'nb-ark anim-dialog' + (handUt ? ' lukker' : '')} style={{ transformOrigin: 'top center' }}>
          <div className="nb-handtak" onClick={lukk} />
          <div className="nb-ark-tittel">Handlinger</div>
          <div className="nb-gruppe nb-skrifter">
            {[['', 'Standard', 'var(--font)'], ['serif', 'Serif', '"Iowan Old Style", Georgia, serif'], ['mono', 'Mono', 'var(--mono)']].map(([k, l, f]) => <div key={l} role="button" aria-pressed={(p.font || '') === k} className={'press' + ((p.font || '') === k ? ' på' : '')} onClick={() => updPage(id, x => ({ ...x, font: k || undefined }))}>
              <span style={{ fontFamily: f }}>Ag</span><small>{l}</small></div>)}
          </div>
          {grupper.map((g, gi) => <div key={gi} className="nb-gruppe">{g.map(([l, ic, f, slutt, alt, rod]) => <div key={l} role={slutt ? 'switch' : 'button'} className={'press nb-handling' + (rod ? ' rod' : '')} onClick={() => { f(); if (!slutt) lukk(); }}>
            <span className="ik">{ic}</span><span style={{ flex: 1 }}>{alt || l}</span>{slutt}</div>)}</div>)}
        </div></div>; })();
    return <div ref={nettbrett ? mobilRef : undefined} className={brett ? 'nettbrett br-rot' : isMac ? 'mac-vindu' : nettbrett ? 'nettbrett' : undefined} style={{ position: 'fixed', inset: 0, display: 'flex', background: 'var(--sb-bg)', paddingLeft: 'env(safe-area-inset-left)', paddingRight: 'env(safe-area-inset-right)' }}>
      {lagringsvarsel}
      {brett && <BrettPanel trykk={mobilTrykk} valgLinje={flere.linje} tilSkole={tilSkole} nylige={data.recent} fane={brettFane} velg={velgFane} skjult={sbHidden} skjul={() => visPanel(false)}
        pages={pages} aktiv={isPg ? pageId : null} ny={nbNy} profil={() => setNbMeny(true)}
        epost={sync.auth.email} inbox={data.inbox || []} PageIcon={PageIcon}
        kommentar={(id, cid) => {
          setData(d => ({ ...d, inbox: (d.inbox || []).map(n => n.id === id && erKommentar(n) && (!n.comment || n.comment === cid) ? { ...n, read: true } : n) }));
          // På innerskjermen står kommentaren allerede i venstre panel.
          open(id);
        }}
        eksp={exp} settEksp={setExp} prefs={prefs} lagre={x => setPref('brettAndel', x)}
        ekstra={{ chat: nbChat, kal: nbKalender, innboks: nbInnboks }[brettFane]} />}
      {!sbHidden && nettbrett && nbAside}
      {!sbHidden && !nettbrett && <aside className="sidebar" style={{ width: sbW, flex: 'none', position: 'relative', boxShadow: 'inset -1px 0 0 var(--line)', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
        {/* Øverst: trafikklysene (Mac), skjul sidestolpen, og innboks og ny side til høyre */}
        <div className={web ? 'drag web-topp' : 'drag'} style={{ height: web ? 56 : 44, flex: 'none', display: 'flex', alignItems: 'center', gap: 2, paddingTop: 'env(safe-area-inset-top)', paddingRight: 8, paddingLeft: isMac ? 'var(--trafikklys)' : 10 }}>
          {iconBtn('Skjul sidestolpen (⌘\\)', <Icon.panel size={18} />, () => setPref('sbHidden', true))}
          <span style={{ flex: 1 }} />
          {flere.knapp}
          {iconBtn('Innboks', <Icon.inbox size={18} />, () => setScreen('inbox'), unread > 0 && prikk)}
          {iconBtn('Ny side (⌘N)', <Icon.edit size={18} />, () => newPage())}
        </div>
        <div className="press" role="button" onClick={() => setPalette(true)} style={{ display: 'flex', alignItems: 'center', gap: 8, height: 34, margin: '2px 10px 10px', padding: '0 8px 0 10px', borderRadius: 9, background: 'var(--s3)', boxShadow: 'inset 0 0 0 1px var(--line2)', color: 'var(--muted)', fontSize: 14, cursor: 'pointer' }}>
          <Icon.search size={15} /><span style={{ flex: 1 }}>Søk eller spør</span><span style={{ fontSize: 11, fontFamily: 'var(--mono)', padding: '1px 6px', borderRadius: 5, background: 'var(--s5)', color: 'var(--muted)' }}>{macTaster ? '⌘K' : 'Ctrl K'}</span></div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 2, padding: '0 10px 8px' }}>
          <span className="press" onClick={() => setScreen('home')} style={{ display: 'flex', alignItems: 'center', gap: 7, height: 32, padding: '0 12px', borderRadius: 9, cursor: 'pointer', fontSize: 14, fontWeight: 600, background: screen === 'home' ? 'var(--s4)' : 'transparent', color: screen === 'home' ? 'var(--text)' : 'var(--text3)' }}><Icon.home size={16} />Hjem</span>
          {iconBtn('Chat med KI', <Icon.chat size={17} />, () => setAi(true))}
          {prefs.sbCal && iconBtn('Kalender', <Icon.cal size={17} />, () => setScreen('cal'))}
        </div>
        {flere.linje}
        {flere.vindu}
        <div style={{ flex: 1, minHeight: 0, overflow: 'auto', paddingBottom: 8 }}>
          {nav('ny', 'Ny side', <Icon.edit size={16} />, () => newPage())}
          {nav('ai', 'Ny chat', <Icon.chatPlus size={16} />, () => { nyChat(); setAi(true); })}
          {nav('skole', 'Skole', <Icon.book size={16} />, tilSkole)}
          {nav('tpl', 'Bibliotek', <Icon.library size={16} />, () => setModal({ type: 'templates' }))}
          {prefs.sbEvents !== false && <div>{sectionHead('Kommende hendelser')}{!closed['Kommende hendelser'] && (kommende.length
            ? kommende.map((e, i) => <div key={i} className="press sb-rad" onClick={() => e.pageId ? open(e.pageId) : apneKal(e.ds)} style={{ height: 'auto', minHeight: 30, padding: '5px 10px', alignItems: 'flex-start' }}>
                <span className="ik" style={{ paddingTop: 3 }}><span style={{ width: 3, height: 14, borderRadius: 2, background: e.color || 'var(--accent)' }} /></span>
                <span style={{ flex: 1, minWidth: 0 }}><span style={{ display: 'block', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', color: 'var(--text2)' }}>{e.title}</span>
                  <span style={{ display: 'block', fontSize: 11.5, color: 'var(--faint)', fontFamily: 'var(--mono)' }}>{e.dag}{e.time ? ' · ' + e.time : ''}</span></span></div>)
            : nav('kommende', <span style={{ color: 'var(--muted)' }}>Ingen kommende hendelser</span>, <Icon.cal size={15} />, () => setScreen('cal')))}</div>}
          {sidebarTree}
        </div>
        <div style={{ padding: '4px 0 6px' }}>{nav('tilpass', <span style={{ color: 'var(--muted)' }}>Tilpass sidestolpe</span>, <Icon.sliders size={16} />, () => { setSettingsTab('sidestolpe'); setSettings(true); })}</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 2, padding: '7px 8px calc(7px + env(safe-area-inset-bottom)) 8px', boxShadow: 'inset 0 1px 0 var(--line)' }}>
          <div className="press" role="button" aria-haspopup="menu" onClick={e => { const r = e.currentTarget.getBoundingClientRect(); setBrukerMeny({ x: r.left, y: r.top }); }} style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 9, padding: '4px 6px', borderRadius: 8, cursor: 'pointer' }}>
            <MyAvatar email={sync.auth.email} size={24} bg="var(--s1)" />
            <span style={{ minWidth: 0, flex: '0 1 auto', fontSize: 14, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{navn}</span>
            <span title={'Synk: ' + sync.status} style={{ width: 6, height: 6, borderRadius: '50%', flex: 'none', background: sync.status === 'synket' ? 'var(--green-fg)' : 'var(--faint)' }} />
            <span style={{ display: 'flex', color: 'var(--faint)', flex: 'none' }}><Icon.chevronDown size={12} /></span>
          </div>
          {iconBtn('Hjelp og hurtigtaster (⌘/)', <Icon.help size={18} />, () => setHjelp(true))}
          {iconBtn('Inviter personer', <Icon.users size={17} />, () => { setSettingsTab('personer'); setSettings(true); })}
        </div>
        <div className="sb-kant" onPointerDown={dragKant} onDoubleClick={() => setPref('sbWidth', 300)} title="Dra for å endre bredden" />
      </aside>}
      <main style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', position: 'relative', background: 'var(--bg)' }}>
        {brett && <BrettTopp skjult={sbHidden} vis={() => visPanel(true)}
          tilbake={cur.back.length > 0 && goBack} frem={cur.fwd.length > 0 && goFwd}
          sti={isPg && prefs.nbSmuler ? crumbText(pageId) || tabLabel(cur) : tabLabel(cur)}
          glimt={() => setAi(true)} favoritt={page.fav} stjerne={() => updPage(pageId, x => ({ ...x, fav: !x.fav }))}
          handlinger={isPg && (() => setHandlinger(true))}/>}
        {nettbrett && nbTopp}
        {/* Fanelinjen: tilbake og frem, fanene og ny fane. Appvelgeren og profilbildet til høyre. */}
        {!nettbrett && <div className={web ? 'drag web-topp' : 'drag'} style={{ height: web ? 56 : 44, flex: 'none', display: 'flex', alignItems: 'center', gap: 2, paddingTop: 'env(safe-area-inset-top)', paddingRight: 8, paddingLeft: sbHidden && isMac ? 'var(--trafikklys)' : 8, boxShadow: 'inset 0 -1px 0 var(--line)' }}>
          {sbHidden && iconBtn('Vis sidestolpen (⌘\\)', <Icon.panel size={18} />, () => setPref('sbHidden', false))}
          {iconBtn('Tilbake (⌘[)', <Icon.chevronLeft size={15} />, goBack, null, !cur.back.length)}
          {iconBtn('Frem (⌘])', <Icon.chevron size={15} />, goFwd, null, !cur.fwd.length)}
          <div style={{ flex: '1 1 auto', minWidth: 0, display: 'flex', alignItems: 'center', gap: 2, overflow: 'hidden', marginLeft: 4 }}>
            {tabs.map(t => <div key={t.id} role="tab" aria-selected={t.id === cur.id} className={'nodrag fane' + (t.id === cur.id ? ' på' : '')} onClick={() => setActiveTab(t.id)} onAuxClick={e => e.button === 1 && closeTab(t.id)} title={tabLabel(t)}>
              <span style={{ display: 'grid', placeItems: 'center', width: web ? 20 : 16, flex: 'none' }}>{tabIcon(t)}</span>
              <span style={{ flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{tabLabel(t)}</span>
              <span className="lukk" title="Lukk fane (⌘W)" onClick={e => { e.stopPropagation(); closeTab(t.id); }}><Icon.close size={11} /></span></div>)}
            {iconBtn('Ny fane (⌘T)', <Icon.plus size={16} />, () => newTab())}
          </div>
          <Appvelger />
          {toppProfil(web ? 34 : 26)}
        </div>}
        {/* Toppfeltet for siden: brødsmuler og tilgang til venstre, del, lenke, favoritt og flere valg til høyre */}
        {!nettbrett && <div style={{ height: 44, flex: 'none', display: 'flex', alignItems: 'center', gap: 6, padding: '0 10px 0 14px' }}>
          <div style={{ flex: 1, minWidth: 0, display: 'flex', gap: 2, alignItems: 'center', fontSize: 14, color: 'var(--muted)', whiteSpace: 'nowrap', overflow: 'hidden' }}>
            {isPg ? [...crumbs(pageId), pageId].map((id, i, a) => <React.Fragment key={id}>{i > 0 && <span style={{ color: 'var(--faint)', padding: '0 1px' }}>/</span>}
              <span className="press" onClick={() => open(id)} style={{ display: 'flex', gap: 7, alignItems: 'center', padding: '3px 6px', borderRadius: 6, cursor: 'pointer', color: i === a.length - 1 ? 'var(--text)' : 'var(--muted)', fontWeight: i === a.length - 1 ? 600 : 400, overflow: 'hidden', minWidth: 0 }}><PageIcon icon={pages[id].icon} size={14} /><span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{pages[id].title || 'Uten tittel'}</span></span></React.Fragment>)
              : <span style={{ display: 'flex', gap: 7, alignItems: 'center', padding: '3px 6px', color: 'var(--text)', fontWeight: 600 }}>{tabIcon(cur)}{tabLabel(cur)}</span>}
            {isPg && <span className="press" onClick={() => setModal({ type: 'share' })} title="Hvem har tilgang" style={{ display: 'flex', gap: 5, alignItems: 'center', fontSize: 13.5, color: 'var(--muted)', padding: '3px 6px', borderRadius: 6, cursor: 'pointer', marginLeft: 2 }}>{isShared ? <><Icon.users size={14} />Delt</> : <><Icon.lock size={13} />Privat</>}<Icon.chevronDown size={11} /></span>}
          </div>
          {isPg && <div style={{ display: 'flex', gap: 2, fontSize: 14, color: 'var(--text3)', alignItems: 'center' }}>
            <span className="press" onClick={() => setModal({ type: 'share' })} style={{ display: 'flex', gap: 6, alignItems: 'center', height: 30, padding: '0 10px', borderRadius: 7, cursor: 'pointer', fontWeight: 600, color: 'var(--text)' }}><Icon.lock size={15} />Del</span>
            {kommentarerPa(page).filter(c => !c.resolved).length > 0 && iconBtn('Kommentarer', <Icon.chat size={17} />, () => setComments(!comments), <span style={{ position: 'absolute', top: 3, right: 2, fontSize: 9.5, minWidth: 13, height: 13, lineHeight: '13px', textAlign: 'center', borderRadius: 7, background: 'var(--accent)', color: 'var(--on-accent)', fontWeight: 700 }}>{kommentarerPa(page).filter(c => !c.resolved).length}</span>)}
            {iconBtn('Kopier lenke', <Icon.link size={17} />, () => copyLink(pageId))}
            {iconBtn(page.fav ? 'Fjern fra favoritter' : 'Legg til i favoritter', <Icon.star size={17} on={page.fav} />, () => updPage(pageId, x => ({ ...x, fav: !x.fav })))}
            {iconBtn('Flere valg', <span style={{ letterSpacing: 1.5, fontSize: 15, fontWeight: 700 }}>···</span>, () => setMenu(!menu))}
          </div>}
        </div>}
        <div className="innhold-rull" style={{ flex: '1 1 0', overflow: screen === 'graph' ? 'hidden' : 'auto', paddingBottom: screen === 'graph' ? 0 : 60, position: 'relative' }} onClick={() => slash !== null && setSlash(null)}>{oppdateringsfelt}{brett && screen === 'home' ? <div className="br-start">
          <GlimtLogo size={52} round lys/><h2>Skjold Notes</h2>
          <button onClick={nbNy}><Icon.plus size={20}/>Ny side</button>
          <button onClick={tilSkole}>Skole</button>
          <button onClick={nbSpor}>Spør Glimt</button>
          <button onClick={() => setScreen('graph')}>Sidekart</button><Appvelger/>
        </div> : content}</div>
        {brett && screen === 'page' && !locked && !blockMenu && !mathEd &&
          <BrettVerktøy leggTil={() => nyBlokk('p')} type={e => {
            if (brIx < 0) return nyBlokk('p');
            setSlash(null); setBmSub('type'); setBlockMenu({ i: brIx, at: e.currentTarget.getBoundingClientRect() });
          }} oppgave={() => nyBlokk('todo')} angre={kanAngre && angre} ferdig={ferdig}/>}
        {tocHeads.length >= 2 && <nav className="toc" aria-label="Innhold på siden">
          <div className="toc-streker" aria-hidden>{tocHeads.map(b => <i key={b.id} className={'t-' + b.type + (b.id === tocAkt ? ' på' : '')} />)}</div>
          <div className="toc-liste">{tocHeads.map(b => <a key={b.id} className={'t-' + b.type + (b.id === tocAkt ? ' på' : '')} onClick={() => document.querySelector(`.innhold-rull [data-bid="${b.id}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>{linkText(b.text, pages).replace(/\$/g, '')}</a>)}</div>
        </nav>}
        {menuVist && page && PageMenu()}
        {nbHand}
        {peek && pages[peek] && <SidePeek page={pages[peek]} pages={pages} onOpen={() => open(peek)} onClose={() => setPeek(null)} />}
        {!brett && !ai && <div className="ki-knapp" role="button" aria-label="Spør KI" onClick={() => setAi(true)} title="Hjelp og KI"><GlimtLogo size={46} round /></div>}
        {aiVist && AiSheet}
        {toastVist && <div key={toastVist} className={'anim-toast' + (toastUt ? ' lukker' : '')} style={toastSt(30)}>{toastVist}</div>}
      </main>
      {nbProfilMeny}
      {brukerMeny && <><div onClick={() => setBrukerMeny(null)} style={{ position: 'fixed', inset: 0, zIndex: 44 }} />
        <div role="menu" aria-label="Profil og konto" className="anim-pop" style={{ ...menuBox, width: 240, padding: 6, ...(brukerMeny.topp
          ? { right: Math.max(8, window.innerWidth - brukerMeny.x), top: brukerMeny.y + 6, transformOrigin: 'top right' }
          : { left: Math.max(8, brukerMeny.x), bottom: window.innerHeight - brukerMeny.y + 6 }) }}>
          {brukerMeny.topp
            ? <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 8px 10px' }}><MyAvatar email={sync.auth.email} size={34} bg="var(--s1)" />
                <div style={{ minWidth: 0 }}><div style={{ fontSize: 14, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{navn}</div>
                  <div style={{ fontSize: 12, color: 'var(--faint)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{sync.auth.email ? sync.auth.email + ' · ' : ''}{shortServer(data.server)}</div></div></div>
            : <div style={{ padding: '6px 10px 8px', fontSize: 12, color: 'var(--faint)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{sync.auth.email || navn} · {shortServer(data.server)}</div>}
          {brukerValg.map((v, i) => v ? <div key={v[0]} role="menuitem" className="press" onClick={() => { setBrukerMeny(null); v[2](); }} style={{ display: 'flex', alignItems: 'center', gap: 10, height: 32, padding: '0 10px', borderRadius: 7, cursor: 'pointer', fontSize: 14, color: v[0] === 'Logg ut' ? 'var(--red-fg)' : 'var(--text)' }}>
            <span style={{ width: 18, display: 'grid', placeItems: 'center', color: v[0] === 'Logg ut' ? 'var(--red-fg)' : 'var(--muted2)' }}>{v[1]}</span><span style={{ flex: 1 }}>{v[0]}</span>{v[3] && <span style={{ fontSize: 11.5, color: 'var(--faint)', fontFamily: 'var(--mono)' }}>{v[3]}</span>}</div>
            : <div key={'s' + i} style={{ height: 1, background: 'var(--line2)', margin: '5px 8px' }} />)}
        </div></>}
      {hjelp && <Modal title="Hjelp og hurtigtaster" width={460} onClose={() => setHjelp(false)}>
        <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '8px 16px', fontSize: 14 }}>
          {SNARVEIER.map(([k, l]) => <React.Fragment key={l}><span style={{ fontFamily: 'var(--mono)', fontSize: 12.5, color: 'var(--text2)', background: 'var(--s3)', borderRadius: 6, padding: '2px 8px', justifySelf: 'start', whiteSpace: 'pre' }}>{macTaster ? k : k.replace(/⌘/g, 'Ctrl ').replace(/⌃/g, 'Ctrl ').replace(/⇧/g, 'Shift ').replace(/⇥/g, 'Tab')}</span><span style={{ color: 'var(--text3)' }}>{l}</span></React.Fragment>)}
        </div>
        <div style={{ display: 'flex', gap: 8, marginTop: 18 }}><button style={smallBtn} onClick={() => { setHjelp(false); setAi(true); }}>Spør KI</button><button style={smallBtn} onClick={() => { setHjelp(false); setPalette(true); }}>Søk i sidene</button></div>
      </Modal>}
      {brett && flere.vindu}{CtxMenu}{Picker}{Modals}{BlockMenu()}
      {palette && <Palette pages={pages} recent={data.recent} crumb={crumbText} PageIcon={PageIcon} onOpen={(id, tab) => open(id, tab ? 'tab' : undefined)} onAsk={ask} onNew={t => { const id = createPage(t); openSoon(id); }} onClose={() => setPalette(false)} />}
      {brett && nyheter.length > 0 && !settings && <Nyheter nyheter={nyheter} onFerdig={nyheterFerdig} />}
      {settingsVist && Settings}
      <div ref={iconRef} style={{ display: 'none' }}><AppIcon variant={appIcon} size={64} /></div>
    </div>;
  }

  // ---------- mobile (iPhone / Android) ----------
  const editIx = edit.blk ? page.blocks.findIndex(b => b.id === edit.blk) : -1;
  const barBtn = (label, ic, f, off) => <button key={label} type="button" aria-label={label} title={label} disabled={off}
    onPointerDown={e => e.preventDefault()} onMouseDown={e => e.preventDefault()} onClick={f}
    style={{ flex: 'none', minWidth: 40, height: 40, border: 0, borderRadius: 10, background: 'transparent', color: off ? 'var(--faint)' : 'var(--text2)', font: 'inherit', fontSize: 17, display: 'grid', placeItems: 'center', padding: '0 6px', cursor: 'pointer' }}>{ic}</button>;
  // Flytter blokken og gir den fokus igjen i samme trykk (ellers lukker iOS tastaturet)
  const moveKeepFocus = target => { const id = edit.blk, el0 = document.activeElement, off = selOffsets(el0)[0];
    flushSync(() => dropBlock(editIx, target));
    const el = document.querySelector(`[data-bid="${id}"] .editable`); if (!el) return;
    if (document.activeElement !== el) el.focus();
    try { const r = document.createRange(), t = el.firstChild; if (t && t.nodeType === 3) { r.setStart(t, Math.min(off, t.length)); r.collapse(true); const sl = window.getSelection(); sl.removeAllRanges(); sl.addRange(r); } else caretEnd(el); } catch { caretEnd(el); }
    el.scrollIntoView({ block: 'nearest' }); };
  // Verktøylinjen over tastaturet når du skriver i en blokk (som i Notion på mobil)
  const EditBar = toolbarOn && editIx >= 0 && <div className="edit-bar anim-kapsel" style={{ position: 'fixed', left: 8, right: 8, zIndex: 41, height: 48, ...glass, borderRadius: 14, display: 'flex', alignItems: 'center', gap: 2, padding: '0 4px', overflowX: 'auto',
    bottom: vp.kb > 0 ? vp.kb + 4 : 'calc(4px + env(safe-area-inset-bottom))' }}>
    {barBtn('Legg til blokk', <Icon.plus size={20} />, () => { const b = page.blocks[editIx];
      if (!b.text && b.type === 'p') { setSlashQ(''); setSlashSel(0); setSlash(slash === editIx ? null : editIx); return; }
      const id = uid(); insertBlock(editIx + 1, { id, type: 'p', text: '' }); setSlashQ(''); setSlashSel(0); setSlash(editIx + 1); })}
    {barBtn('Gjør om til', <span style={{ fontSize: 15, fontWeight: 600 }}>Aa</span>, e => { setSlash(null); setBmSub('type'); setBlockMenu({ i: editIx, at: e.currentTarget.getBoundingClientRect() }); })}
    {barBtn('Blokkmeny', <span style={{ letterSpacing: -3, fontSize: 14 }}>⋮⋮</span>, e => { setSlash(null); setBlockMenu({ i: editIx, at: e.currentTarget.getBoundingClientRect() }); })}
    {barBtn('Lenke til en side', <Icon.link size={18} />, () => applyType(editIx, 'link'))}
    {barBtn('Matte', <span style={{ fontFamily: 'var(--mono)', fontSize: 15 }}>∑</span>, () => applyType(editIx, 'imath'))}
    {barBtn('Flytt opp', '↑', () => moveKeepFocus({ i: editIx - 1, where: 'above' }), editIx === 0)}
    {barBtn('Flytt ned', '↓', () => moveKeepFocus({ i: editIx + 1, where: 'below' }), editIx >= page.blocks.length - 1)}
    <span style={{ flex: 1 }} />
    {barBtn('Ferdig', <span style={{ fontSize: 15, fontWeight: 600, color: 'var(--accent-fg)' }}>Ferdig</span>, () => { setSlash(null); document.activeElement?.blur?.(); })}
  </div>;
  // ---------- Skrivesiden på iPhone (nySkriv) ----------
  // Når du skriver: samme toppfelt som når du leser (tilbake til venstre, Del og ⋯ til høyre) med en rund angreknapp
  // for seg rett til venstre for kapselen. Under: stor tittel og teksten, med håndtaket (seks prikker) til høyre på blokken
  // med markøren. Over tastaturet flyter skrivelinja: + (sett inn), KI, bilde, lydnotat, B (tekststil) og «legg bort tastaturet».
  // B-menyen har fet/kursiv/understrek, avsnittsstil, liste, justering, farge, blokkmeny, angre og gjør om.
  // + har alt du kan sette inn, kommentarer og alle blokker. ⋯ har «Blokken med markøren» øverst.
  const iSkriv = nySkriv && screen === 'page' && !locked && edit.typing && !!document.activeElement?.closest?.('.page-body');
  const rekt = n => document.querySelector(`[data-skriv="${n}"]`)?.getBoundingClientRect() || { left: 0, right: 0, top: 80, bottom: 80, width: 0, height: 0 };
  const behold = { onPointerDown: e => e.preventDefault(), onMouseDown: e => e.preventDefault() };   // markøren blir stående
  const nyBlokk = () => { if (editIx < 0) { const id = uid(); insertBlock(0, { id, type: 'p', text: '' }); setSlashQ(''); setSlashSel(0); setSlash(0); return; }
    const b = page.blocks[editIx];
    if (!b.text && b.type === 'p') { setSlashQ(''); setSlashSel(0); setSlash(slash === editIx ? null : editIx); return; }
    const id = uid(); insertBlock(editIx + 1, { id, type: 'p', text: '' }); setSlashQ(''); setSlashSel(0); setSlash(editIx + 1); };
  const settInnType = t => { setSkrivPop(null);
    if (editIx >= 0 && page.blocks[editIx].type === 'p' && !page.blocks[editIx].text) return applyType(editIx, t);
    const id = uid(); insertBlock(editIx >= 0 ? editIx + 1 : page.blocks.length, { id, type: 'p', text: '' }); setVentType({ id, t }); };
  const blokkMeny = (at, sub = null) => { if (editIx < 0) return showToast('Trykk i en tekstblokk først'); setSlash(null); setSkrivPop(null); setBmSub(sub); setBlockMenu({ i: editIx, at }); };
  const visKommentarer = () => { setSkrivPop(null); setComments(true); };
  const visSettInn = () => setSkrivPop(m => m?.type === 'settinn' ? null : { type: 'settinn', at: rekt('settinn') });
  // Tekststil: markeringen huskes når menyen åpnes, så den kan brukes selv om iOS flytter markøren
  const visStil = at => { const el = document.activeElement;
    if (!el?.isContentEditable || el.dataset.h) return showToast('Trykk i teksten først');
    const off = caretAt(el) || [feltTekst(el).length, feltTekst(el).length];
    setSkrivPop({ type: 'stil', at, bid: edit.blk, off, aktive: stilerVed(feltTekst(el), off[0]) }); };
  const brukStil = stil => { const m = skrivPop; const el = m && document.querySelector(`[data-bid="${m.bid}"] .editable`);
    if (!el || el.dataset.h) return;
    const r = veksleStil(feltTekst(el), m.off[0], m.off[1], stil);
    if (document.activeElement !== el) el.focus();
    el.innerText = r.tekst; el.dispatchEvent(new Event('input', { bubbles: true }));
    settMarkering(el, r.start, r.slutt);
    setSkrivPop({ ...m, off: [r.start, r.slutt], aktive: stilerVed(r.tekst, r.start) }); };
  const JUST = { left: ['center', 'Midtstilt'], center: ['right', 'Høyrejustert'], right: [undefined, 'Venstrejustert'] };
  const juster = () => { if (editIx < 0) return; const [ny, navn] = JUST[page.blocks[editIx].align || 'left']; updBlock(editIx, { align: ny }); showToast(navn); };
  // KI på markøren: Glimt-arket med teksten i blokken som utgangspunkt
  const kiHer = () => { const bt = editIx >= 0 ? page.blocks[editIx].text : ''; setSlash(null); setSkrivPop(null); setAi(true); if (bt) setInput(`Om «${bt.slice(0, 80)}»: `); };
  // Lydnotat: appen har ingen egen diktering, så knappen åpner opptaket med tale til tekst (KI-møtenotater). Uten mikrofon: skjult.
  const harMikrofon = typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;
  const lydnotat = () => { setSlash(null); setSkrivPop(null); document.activeElement?.blur?.(); setModal({ type: 'meeting' }); };
  const fKnapp = (n, l, ic, f, { on, av } = {}) => <button key={n} type="button" data-skriv={n} aria-label={l} title={l} disabled={av} {...behold} onClick={f}
    style={{ flex: '1 1 0', minWidth: 0, height: 40, border: 0, borderRadius: 20, padding: 0, display: 'grid', placeItems: 'center', cursor: av ? 'default' : 'pointer', color: 'inherit', opacity: av ? .35 : 1, background: on ? 'var(--skriv-på)' : 'transparent' }}>{ic}</button>;
  // Skrivelinja: en flytende glasskapsel rett over tastaturet, med god luft mellom ikonene. Vises også når du skriver tittelen.
  const skrivelinjeVis = (toolbarOn && editIx >= 0) || (iSkriv && !blockMenu && !mathEd);
  const FormatKapsel = skrivelinjeVis && <div className="edit-bar skriv-format anim-kapsel" role="toolbar" aria-label="Skrivelinje" style={{ position: 'fixed', left: '50%', transform: 'translateX(-50%)', width: 'min(376px, calc(100% - 24px))', height: 48, borderRadius: 24, zIndex: 41,
    boxSizing: 'border-box', padding: '0 8px', gap: 4, display: 'flex', alignItems: 'center', bottom: vp.kb > 0 ? vp.kb + 8 : 'calc(8px + env(safe-area-inset-bottom))' }}>
    {fKnapp('settinn', 'Sett inn', <Icon.plus size={23} />, visSettInn, { on: skrivPop?.type === 'settinn' })}
    {fKnapp('ki', 'Spør Glimt', <SkrivIkon.ki size={23} />, kiHer)}
    {fKnapp('bilde', 'Sett inn bilde', <SkrivIkon.bilde size={23} />, () => settInnType('image'))}
    {harMikrofon && fKnapp('lydnotat', 'Lydnotat (tale til tekst)', <SkrivIkon.lydnotat size={23} />, lydnotat)}
    {fKnapp('stil', 'Tekststil', <SkrivIkon.fet size={22} />, () => visStil(rekt('stil')), { on: skrivPop?.type === 'stil' || skrivPop?.type === 'liste', av: editIx < 0 })}
    <span className="skriv-skille" aria-hidden="true" />
    {fKnapp('lukk', 'Legg bort tastaturet', <SkrivIkon.tastaturNed size={23} />, ferdig)}
  </div>;
  // Menyene til knappene over (vanlige Pop-menyer, så markøren blir stående)
  const pRad = (l, ic, f, { valgt, rod } = {}) => <div key={l} className="press" {...behold} onClick={f}
    style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 8px', borderRadius: 8, cursor: 'pointer', fontSize: 16, color: rod ? 'var(--red-fg)' : 'var(--text)' }}>
    <span style={{ width: 24, textAlign: 'center', color: 'var(--muted)', display: 'grid', placeItems: 'center' }}>{ic}</span>{l}{valgt && <span style={{ marginLeft: 'auto', color: 'var(--accent-fg)' }}>✓</span>}</div>;
  const pSep = k => <div key={k} style={{ height: 1, background: 'var(--line2)', margin: '5px 2px' }} />;
  const SkrivPop = () => { const m = skrivPop; if (!m) return null; const lukk = () => setSkrivPop(null), b = editIx >= 0 ? page.blocks[editIx] : null;
    if (m.type === 'stil') return <Pop at={m.at} onClose={lukk} width={260}>
      <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--muted)', padding: '4px 8px 8px' }}>Tekststil</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6, padding: '0 2px 6px' }}>
        {[['fet', 'Fet', { fontWeight: 800 }, 'F'], ['kursiv', 'Kursiv', { fontStyle: 'italic', fontFamily: 'Georgia, serif' }, 'K'], ['understrek', 'Understreket', { textDecoration: 'underline', textUnderlineOffset: 3 }, 'U']].map(([k, l, st, t]) =>
          <div key={k} role="button" aria-label={l} aria-pressed={m.aktive?.has(k)} className="press" {...behold} onClick={() => brukStil(k)}
            style={{ height: 46, borderRadius: 12, display: 'grid', placeItems: 'center', cursor: 'pointer', fontSize: 20, ...st, background: m.aktive?.has(k) ? 'var(--accent-bg)' : 'var(--s3)', color: m.aktive?.has(k) ? 'var(--accent-fg)' : 'var(--text)' }}>{t}</div>)}
      </div>
      <div style={{ fontSize: 12, color: 'var(--faint)', padding: '2px 8px 6px' }}>Gjelder det markerte, eller ordet markøren står i. Stilen vises når du er ferdig med blokken.</div>
      {pSep('s')}
      {pRad('Avsnittsstil …', <SkrivIkon.avsnitt size={19} />, () => blokkMeny(m.at, 'type'))}
      {pRad('Liste …', <SkrivIkon.liste size={19} />, () => setSkrivPop({ type: 'liste', at: m.at }))}
      {b && pRad(`Justering: ${{ center: 'midtstilt', right: 'høyrejustert' }[b.align] || 'venstre'}`, <SkrivIkon.justering size={19} hvor={b.align || 'left'} />, juster)}
      {pRad('Farge og bakgrunn', <span style={{ fontWeight: 700 }}>A</span>, () => blokkMeny(m.at, 'color'))}
      {pRad('Format og blokkmeny …', <SkrivIkon.pensel size={19} />, () => blokkMeny(m.at))}
      {pSep('a')}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, padding: '2px 2px 2px' }}>
        {[['Angre', <SkrivIkon.angre size={19} />, angre, !kanAngre], ['Gjør om', <SkrivIkon.gjorOm size={19} />, gjorOm, !kanGjoreOm]].map(([l, ic, f, av]) =>
          <div key={l} role="button" aria-label={l} aria-disabled={av} className="press" {...behold} onClick={() => !av && f()}
            style={{ height: 40, borderRadius: 10, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7, cursor: av ? 'default' : 'pointer', fontSize: 15, background: 'var(--s3)', color: 'var(--text)', opacity: av ? .4 : 1 }}>{ic}{l}</div>)}
      </div>
    </Pop>;
    if (m.type === 'liste') return <Pop at={m.at} onClose={lukk} width={240}>
      {[['li', 'Punktliste', '•'], ['ol', 'Nummerert liste', '1.'], ['todo', 'Gjøremålsliste', '☑'], ['toggle', 'Utvidbar liste', '▸'], ['p', 'Vanlig tekst', 'T']].map(([t, l, ic]) =>
        pRad(l, ic, () => { lukk(); if (editIx >= 0) applyType(editIx, t); }, { valgt: b?.type === t }))}
    </Pop>;
    if (m.type === 'settinn') return <Pop at={m.at} onClose={lukk} width={250}>
      <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--muted)', padding: '4px 8px 4px' }}>Sett inn</div>
      {pRad('Alle blokker …', <Icon.plus size={18} />, () => { lukk(); nyBlokk(); })}{pSep('a')}
      {[['image', 'Bilde', <Icon.image size={18} />], ['db-inline:table', 'Tabell', <Icon.db size={18} />], ['math', 'Ligning', '∑'], ['imath', 'Ligning i teksten', '√x'], ['link', 'Lenke til en side', <Icon.link size={18} />],
        ['page', 'Underside', <Icon.doc size={18} />], ['code', 'Kode', '</>'], ['callout', 'Utheving', '💡'], ['divider', 'Skillelinje', '—']].map(([t, l, ic]) => pRad(l, ic, () => settInnType(t)))}
      {pSep('s')}{pRad('Kommentarer', <SkrivIkon.kommentar size={18} />, visKommentarer)}
    </Pop>;
    return null; };
  const startMote = () => setModal({ type: 'meeting' });
  // Handlingene til de faste knappene (brukes av web-knappene og glassknappene på iOS 26)
  const tilHjem = () => { go({ screen: 'home' }); setMenu(false); };
  const tilKal = () => { go({ screen: 'cal' }); setMenu(false); };
  const tilInnboks = () => { go({ screen: 'inbox' }); setMenu(false); };
  const tilSok = () => { setScreen('search'); setMenu(false); };
  // Glasset blir stående når «···»-menyen er åpen, så knappene under kan trykkes; da lukkes menyen
  const sporAi = () => { setAi(true); setMenu(false); };
  const delSide = () => { setModal({ type: 'share' }); setMenu(false); };
  const nySide = () => { newPage(); setMenu(false); };
  // Fra skrivesiden: husk blokken med markøren (for «Blokken med markøren» i menyen) og legg bort tastaturet
  const sideMeny = () => { if (iSkriv && !menu) { setMenyBlokk(edit.blk); ferdig(); } else if (!menu) setMenyBlokk(null); setMenu(m => !m); };
  const hjemTittel = { cal: 'Kalender', inbox: 'Innboks', trash: 'Papirkurv' }[screen] || 'Hjem';
  // På iPhone måler SkjoldGlass disse flatene for både lesing og skriving.
  const toppHøyde = platform() === 'ios' ? 44 : 50;
  const valgBredde = platform() === 'ios' ? 96 : 108;
  const dekkTopp = kompaktMeny && menuVist && !!page;
  glassSpec.current = settingsVist ? valgGlass : {
    tilbake: { gruppe: 'side', deler: [{ symbol: 'chevron.left', etikett: 'Tilbake', f: back }] },
    angre: dekkTopp ? {} : { gruppe: 'skriv', deler: [{ symbol: 'arrow.uturn.backward', etikett: 'Angre', dempet: !kanAngre, f: () => { if (kanAngre) angre(); } }] },
    sidevalg: dekkTopp ? {} : { gruppe: 'side', deler: [{ id: 'sidevalg-del', symbol: 'square.and.arrow.up', etikett: 'Del', f: delSide }, { id: 'sidevalg-mer', symbol: 'ellipsis', etikett: 'Mer', f: sideMeny }] },
    sok: { gruppe: 'bunn', deler: [{ symbol: 'magnifyingglass', etikett: 'Søk', f: tilSok }] },
    liste: { gruppe: 'bunn', deler: [{ symbol: 'line.3.horizontal', etikett: 'Sider', f: tilHjem }] },
    spor: { gruppe: 'bunn', deler: [{ bilde: true, symbol: 'waveform', tekst: 'Spør Glimt', dempet: true, venstre: true, f: sporAi }] },
    ny: { gruppe: 'bunn', deler: [{ symbol: 'square.and.pencil', etikett: 'Ny side', f: nySide }] },
    mote: { gruppe: 'mote', deler: [{ symbol: 'waveform', tekst: 'Møte', etikett: 'Møtenotater', f: startMote }] },
  };
  // Raden øverst på Hjem (profil, «Hjem», chat, kalender, innboks) bruker CSS-knappene, ikke glass (eieren ønsket den som før)
  return <div ref={mobilRef} style={{ position: 'fixed', inset: 0, background: 'var(--bg)', display: 'flex', flexDirection: 'column', paddingTop: 'env(safe-area-inset-top)', paddingLeft: 'env(safe-area-inset-left)', paddingRight: 'env(safe-area-inset-right)' }}>
      {lagringsvarsel}
    {!isPg && screen !== 'search' && <div style={{ flex: 'none', display: 'flex', gap: 8, padding: '0 16px 6px', alignItems: 'center' }}>
      <div onClick={() => setSettings(true)} style={{ position: 'relative', width: 44, height: 44, flex: 'none', borderRadius: '50%', background: 'var(--m-avatar)', boxShadow: 'inset 0 0 0 1px rgba(255,255,255,.08)', display: 'grid', placeItems: 'center', cursor: 'pointer' }}>{sync.auth.token ? <MyAvatar email={sync.auth.email} size={40} bg="var(--m-avatar)" /> : <span style={{ borderRadius: 7, overflow: 'hidden', display: 'flex' }}><AppIcon variant={appIcon} size={26} /></span>}{sync.status !== 'synket' && sync.auth.token && <span style={{ position: 'absolute', top: 2, right: 2, width: 9, height: 9, borderRadius: '50%', background: '#eb5757', boxShadow: '0 0 0 2px var(--bg)' }} />}</div>
      <div onClick={tilHjem} style={{ flex: '1 1 auto', minWidth: 0, height: 44, borderRadius: 22, background: screen === 'home' ? 'var(--m-pill-on)' : 'var(--m-pill)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, cursor: 'pointer' }}>
        <Icon.home /><span style={{ fontSize: 17, fontWeight: 600, whiteSpace: 'nowrap' }}>{hjemTittel}</span></div>
      {[['Spør AI', Icon.chat, sporAi, false],
        ['Kalender', Icon.cal, tilKal, screen === 'cal'],
        ['Innboks', Icon.inbox, tilInnboks, screen === 'inbox', unread > 0]].map(([l, Ic, f, on, prikk]) =>
        <div key={l} role="button" aria-label={l} onClick={f} style={{ position: 'relative', width: 54, height: 44, flex: 'none', borderRadius: 22, background: on ? 'var(--m-pill-on)' : 'var(--m-pill)', color: 'var(--text2)', display: 'grid', placeItems: 'center', cursor: 'pointer' }}>
          <Ic size={22} />{prikk && <span style={{ position: 'absolute', top: 8, right: 13, width: 8, height: 8, borderRadius: '50%', background: '#eb5757' }} />}</div>)}
    </div>}
    {isPg && <div style={{ height: toppHøyde + 8, flex: 'none' }} />}
    {/* iPhone: sveip fra venstre kant går tilbake fra en side (Android har systemets tilbakesveip) */}
    <div ref={mobilRull} onTouchStart={isPg && !edit.typing && platform() === 'ios' ? kantSveip(back) : undefined} style={{ flex: '1 1 0', minHeight: 0, overflow: 'auto', paddingBottom: edit.typing ? '60vh' : 140, overscrollBehavior: 'contain' }} onClick={() => slash !== null && setSlash(null)}>{oppdateringsfelt}<div key={isPg ? pageId : screen} className="anim-side">{content}</div></div>
    {/* Toppfeltet er det samme når du leser og skriver (samme glassnøkler, så glasset på iOS 26 står stille) */}
    {isPg && <>
      <div data-glass="tilbake" role="button" aria-label="Tilbake" onClick={back} style={{ position: 'absolute', left: 16, top: 'env(safe-area-inset-top)', width: toppHøyde, height: toppHøyde, borderRadius: '50%', ...glass, display: 'grid', placeItems: 'center', cursor: 'pointer', zIndex: 5 }}><Icon.back /></div>
      <div data-glass="sidevalg" style={{ visibility: dekkTopp ? 'hidden' : undefined, position: 'absolute', right: 16, top: 'env(safe-area-inset-top)', width: valgBredde, height: toppHøyde, boxSizing: 'border-box', borderRadius: 25, ...glass, display: 'flex', alignItems: 'stretch', zIndex: 5 }}>
        <span role="button" aria-label="Del" {...(iSkriv ? behold : {})} onClick={delSide} style={{ flex: 1, cursor: 'pointer', display: 'grid', placeItems: 'center' }}><Icon.share /></span>
        <span role="button" aria-label="Valg for siden" aria-expanded={!!menu} {...(iSkriv ? behold : {})} onClick={sideMeny} style={{ flex: 1, cursor: 'pointer', display: 'grid', placeItems: 'center' }}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5.5" cy="12" r="1.9" /><circle cx="12" cy="12" r="1.9" /><circle cx="18.5" cy="12" r="1.9" /></svg></span></div>
    </>}
    {/* Angre: rund glassknapp for seg, rett til venstre for kapselen, mens du skriver */}
    {iSkriv && !dekkTopp && <div data-glass="angre" role="button" aria-label="Angre" aria-disabled={!kanAngre} {...behold} onClick={() => { if (kanAngre) angre(); }}
      style={{ position: 'absolute', right: 16 + valgBredde + 8, top: 'env(safe-area-inset-top)', width: toppHøyde, height: toppHøyde, borderRadius: '50%', ...glass, display: 'grid', placeItems: 'center', cursor: kanAngre ? 'pointer' : 'default', zIndex: 5, color: kanAngre ? 'var(--text)' : 'var(--muted2)' }}><SkrivIkon.angre size={20} /></div>}
    {menuVist && page && PageMenu()}
    {nySkriv && screen === 'page' && !edit.typing && !locked && <div data-glass="mote" role="button" aria-label="Møtenotater" onClick={startMote}
      style={{ position: 'absolute', right: 20, bottom: 'calc(max(14px, calc(env(safe-area-inset-bottom) - 2px)) + 62px)', height: 44, borderRadius: 22, ...glass, display: 'flex', alignItems: 'center', gap: 8, padding: '0 16px 0 13px', cursor: 'pointer', zIndex: 4, fontSize: 16, fontWeight: 500 }}>
      <SkrivIkon.mote /><span>Møte</span></div>}
    {flere.valg && <>{flere.linje}{flere.vindu}</>}
    {!flere.valg && screen !== 'search' && !edit.typing && <>
      <div data-glass-bunn style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 150, background: 'linear-gradient(transparent,var(--bg))', pointerEvents: 'none' }} />
      {/* Nederst: ☰ (sidelista) på en side, ellers søk · «Spør Glimt» · ny side. Skjules mens du skriver (tastaturet). */}
      <div style={{ position: 'absolute', left: 20, right: 20, bottom: 'max(14px, calc(env(safe-area-inset-bottom) - 2px))', display: 'flex', gap: 10 }}>
        {isPg ? <div data-glass="liste" role="button" aria-label="Sider" onClick={tilHjem} style={{ width: 50, height: 50, flex: 'none', borderRadius: '50%', ...glass, display: 'grid', placeItems: 'center', cursor: 'pointer' }}><Icon.meny /></div>
          : <div data-glass="sok" role="button" aria-label="Søk" onClick={tilSok} style={{ width: 50, height: 50, flex: 'none', borderRadius: '50%', ...glass, display: 'grid', placeItems: 'center', cursor: 'pointer' }}><Icon.search /></div>}
        <div data-glass="spor" role="button" aria-label="Spør Glimt" onClick={sporAi} style={{ flex: 1, height: 50, borderRadius: 25, ...glass, display: 'flex', alignItems: 'center', gap: 10, padding: '0 8px', cursor: 'pointer', minWidth: 0 }}><span data-glass-bilde style={{ display: 'flex' }}><GlimtLogo size={34} round lys /></span><span style={{ fontSize: 17, color: 'var(--muted)', whiteSpace: 'nowrap' }}>Spør Glimt</span></div>
        <div data-glass="ny" role="button" aria-label="Ny side" onClick={nySide} style={{ width: 50, height: 50, flex: 'none', borderRadius: '50%', ...glass, display: 'grid', placeItems: 'center', cursor: 'pointer' }}><Icon.write /></div>
      </div></>}
    {nySkriv && screen === 'page' ? FormatKapsel : EditBar}
    {aiVist && AiSheet}
    {CtxMenu}{LangMeny()}{Picker}{Modals}{BlockMenu()}{SkrivPop()}
    {nyheter.length > 0 && !settings && <Nyheter nyheter={nyheter} onFerdig={nyheterFerdig} />}
    {settingsVist && Settings}
    {toastVist && <div key={toastVist} className={'anim-toast' + (toastUt ? ' lukker' : '')} style={toastSt(104)}>{toastVist}</div>}
    <div ref={iconRef} style={{ display: 'none' }}><AppIcon variant={appIcon} size={64} /></div>
  </div>;
}

// Hvilken undermeny ⋯-menyen på telefon viste sist (innholdet toner over når den byttes)
const TM = { sist: '' };
const btn = (bg, fg) => ({ height: 40, padding: '0 18px', borderRadius: 20, border: 0, background: bg, color: fg, font: 'inherit', fontSize: 15, fontWeight: 600, cursor: 'pointer' });
const toastSt = b => ({ position: 'absolute', left: '50%', bottom: `calc(${b}px + env(safe-area-inset-bottom))`, transform: 'translateX(-50%)', zIndex: 30, background: 'var(--text)', color: 'var(--bg)', fontSize: 14.5, fontWeight: 500, padding: '10px 16px', borderRadius: 20, whiteSpace: 'nowrap', boxShadow: '0 8px 24px rgba(0,0,0,.4)' });
const chip = { fontSize: 12.5, padding: '4px 9px', borderRadius: 6, background: 'rgba(0,0,0,.55)', color: '#fff', cursor: 'pointer' };
const ghost = { fontSize: 14, padding: '4px 8px', borderRadius: 6, color: 'var(--muted)', cursor: 'pointer' };
const badge = { display: 'inline-flex', gap: 6, fontSize: 12.5, padding: '3px 8px', borderRadius: 5 };
const navBtn = { width: 32, height: 32, borderRadius: 16, background: 'var(--s3)', display: 'grid', placeItems: 'center', cursor: 'pointer', fontSize: 18 };
const kalField = { height: 36, borderRadius: 8, border: '1px solid var(--line)', background: 'var(--bg)', color: 'var(--text)', font: 'inherit', fontSize: 14, padding: '0 10px', minWidth: 0 };
const smallBtn = { height: 32, padding: '0 12px', borderRadius: 8, border: 0, background: 'var(--s3)', color: 'var(--text)', font: 'inherit', fontSize: 13.5, fontWeight: 600, cursor: 'pointer' };
const menuSt = { background: 'var(--menu)', backdropFilter: 'blur(20px)', WebkitBackdropFilter: 'blur(20px)', borderRadius: 12, boxShadow: '0 12px 32px rgba(0,0,0,.5), 0 0 0 1px var(--line2)' };
const tabNav = { width: 28, height: 32, display: 'grid', placeItems: 'center', cursor: 'pointer', color: 'var(--muted)', fontSize: 18 };
