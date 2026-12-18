// Liquid Glass på iPhone og iPad (iOS 26): de faste knappene øverst og nederst tegnes som systemets glassknapper.
// CSS kan ikke lage ekte glass i appvisningen (WKWebView). Tillegget i native/glass legger native glassknapper over
// appvisningen, på samme plass som web-knappene. Web-knappene er usynlige så lenge glasset er i bruk (beholder plassen),
// og et trykk på glasset kjører samme handling som web-knappen.
//
// Bruk: gi web-knappen data-glass="<nøkkel>" og beskriv den i spec (et ref-objekt, fylles under render):
//   { <nøkkel>: { gruppe, valgt, prikk, deler: [{ id?, symbol, tekst, etikett, bilde, dempet, fet, venstre, farge, f }] } }
// farge: fargen på ikonet og teksten, som #rrggbb eller var(--navn) (leses fra temaet når knappen tegnes).
// symbol er et SF Symbol-navn. bilde: true tegner [data-glass-bilde] i knappen (Skjold-merket) som bilde.
// Knapper i samme gruppe smelter sammen som i systemets verktøylinjer.
//
// Glasset skjules for en knapp når noe synlig ligger over den (meny, vindu, KI-arket). Web-knappen under forblir
// usynlig, så de gamle CSS-knappene aldri blinker fram. Usynlige flater som bare fanger trykk (bak en meny, for å lukke
// den) teller ikke: da blir glasset stående.
// Android, nettleseren, Mac og eldre iOS: ingenting skjer, CSS-knappene vises som før.
import { useEffect, useLayoutEffect, useState } from 'react';
import { registerPlugin } from '@capacitor/core';
import { isCapacitor, platform } from './native.js';

const SkjoldGlass = registerPlugin('SkjoldGlass');

let stotte = null;
const harGlass = () => stotte ??= isCapacitor() && platform() === 'ios'
  ? SkjoldGlass.tilgjengelig().then(r => !!r?.aktiv, () => false)
  : Promise.resolve(false);

const AKTIV = 'data-glass-aktiv', TASTATUR = 'data-glass-tastatur';

// Tastaturet: mens det er oppe eller er på vei ned, vises ikke glass i nedre halvdel av skjermen. Knappene nederst
// flytter seg med tastaturet (src/tastatur.js) og ville ellers blitt målt
// over tastaturet og vist der et øyeblikk, før de hoppet ned. De kommer tilbake (med en kort inntoning i
// GlassPlugin.swift) når tastaturet er helt borte og rammene er målt på nytt.
let tastatur = false;

export function useGlass(ramme, spec) {
  const [aktiv, setAktiv] = useState(false);
  const [planlegg, setPlanlegg] = useState(null);
  useEffect(() => { let av = false; harGlass().then(a => { if (!av) setAktiv(a); }); return () => { av = true; }; }, []);

  useEffect(() => {
    if (!aktiv) return;
    let raf = 0, sist = '', stoppet = false, versjon = 0;
    const synk = async () => {
      raf = 0;
      const v = ++versjon;
      const { knapper } = await mal(ramme.current, spec.current || {});
      if (stoppet || v !== versjon) return;
      const morkt = getComputedStyle(document.documentElement).colorScheme !== 'light';
      const json = JSON.stringify([knapper, morkt]);
      if (json !== sist) {
        sist = json;
        try { await SkjoldGlass.vis({ knapper, morkt }); } catch (e) {
          // Glasset virker ikke: vis CSS-knappene igjen
          console.warn('Glass', e); sist = ''; ramme.current?.removeAttribute(AKTIV); return;
        }
        if (stoppet || v !== versjon) return;
      }
      // Fra første vellykkede tegning er web-knappene usynlige (styles.css), også nye knapper før glasset er på plass
      if (ramme.current && !ramme.current.hasAttribute(AKTIV)) ramme.current.setAttribute(AKTIV, '');
    };
    const neste = () => { if (!raf && !stoppet) raf = requestAnimationFrame(() => { synk(); }); };
    const straks = () => { if (stoppet) return; cancelAnimationFrame(raf); synk(); };
    setPlanlegg(() => neste);

    const trykk = SkjoldGlass.addListener('trykk', ({ id }) => {
      for (const [n, sp] of Object.entries(spec.current || {})) {
        const d = (sp.deler || []).find(x => (x.id || n) === id);
        if (d) { d.f?.(); return; }
      }
    });
    // Tastaturet (iOS): skjul glasset nederst med en gang det åpnes eller begynner å lukkes, mål på nytt når det er borte
    let tastTimer = 0, tastNr = 0;
    // data-glass-tastatur på rammen skjuler også tonen bak bunnknappene (styles.css) til rammene har satt seg
    const settTastatur = på => {
      tastatur = på;
      if (på) ramme.current?.setAttribute(TASTATUR, ''); else ramme.current?.removeAttribute(TASTATUR);
    };
    const etterTastatur = () => {
      clearTimeout(tastTimer);
      const nr = tastNr;
      const ferdig = () => { if (nr === tastNr) { settTastatur(false); neste(); } };   // ikke hvis tastaturet er på vei opp igjen
      // To bilder senere har appvisningen fått full høyde igjen; ett mål til litt senere for sikkerhets skyld
      requestAnimationFrame(() => requestAnimationFrame(ferdig));
      tastTimer = setTimeout(ferdig, 250);
    };
    const tastLyttere = import('@capacitor/keyboard').then(({ Keyboard }) => Promise.all([
      Keyboard.addListener('keyboardWillShow', () => { tastNr++; clearTimeout(tastTimer); settTastatur(true); straks(); }),
      Keyboard.addListener('keyboardWillHide', () => {
        tastNr++; clearTimeout(tastTimer); settTastatur(true); straks();
        // Kommer ikke «borte»-hendelsen (for eksempel tastatur som flyter på iPad), slipp likevel etter en stund
        tastTimer = setTimeout(etterTastatur, 900);
      }),
      Keyboard.addListener('keyboardDidHide', etterTastatur),
    ])).catch(() => []);
    // Reserve: tekstfeltet mister fokus mens tastaturet er oppe, men tastaturet melder ikke fra (maskinvaretastatur)
    const fokusUt = () => setTimeout(() => {
      const a = document.activeElement;
      const skriver = !!a && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName));
      if (tastatur && !skriver) { clearTimeout(tastTimer); tastTimer = setTimeout(etterTastatur, 1200); }
    }, 0);
    document.addEventListener('focusout', fokusUt);
    const vv = window.visualViewport;
    window.addEventListener('resize', neste);
    vv?.addEventListener('resize', neste); vv?.addEventListener('scroll', neste);
    document.addEventListener('animationend', neste, true);
    document.addEventListener('transitionend', neste, true);
    document.addEventListener('visibilitychange', neste);
    // Menyer og vinduer som åpnes eller lukkes (også fra andre deler av appen)
    const mo = new MutationObserver(neste);
    mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class', 'data-theme', 'data-glass'] });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['style', 'data-theme', 'data-contrast'] });
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(neste) : null;
    if (ro && ramme.current) ro.observe(ramme.current);
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
    mq?.addEventListener?.('change', neste);
    neste();
    return () => {
      stoppet = true; cancelAnimationFrame(raf); setPlanlegg(null);
      trykk.then(h => h.remove()).catch(() => {});
      clearTimeout(tastTimer); settTastatur(false); document.removeEventListener('focusout', fokusUt);
      tastLyttere.then(l => l.forEach(h => h.remove())).catch(() => {});
      window.removeEventListener('resize', neste);
      vv?.removeEventListener('resize', neste); vv?.removeEventListener('scroll', neste);
      document.removeEventListener('animationend', neste, true);
      document.removeEventListener('transitionend', neste, true);
      document.removeEventListener('visibilitychange', neste);
      mo.disconnect(); ro?.disconnect(); mq?.removeEventListener?.('change', neste);
      SkjoldGlass.vis({ knapper: [], morkt: true }).catch(() => {});
      document.querySelectorAll(`[${AKTIV}]`).forEach(el => el.removeAttribute(AKTIV));
    };
  }, [aktiv]);

  // Etter hver tegning av appen: rammene kan ha flyttet seg, eller knappene kan ha byttet innhold
  useLayoutEffect(() => { planlegg?.(); });
  return aktiv;
}

// Finner web-knappene og hvor de står, i punkter i appvisningen
async function mal(root, spec) {
  if (!root || document.hidden) return { knapper: [] };
  // Tekststørrelsen i appen er CSS-zoom på #root. Rammen dekker hele vinduet, så forholdet gir skalaen
  // uansett om nettleseren oppgir rammene med eller uten zoom.
  const rr = root.getBoundingClientRect();
  const s = rr.width > 0 ? window.innerWidth / rr.width : 1;
  const vv = window.visualViewport, ox = vv?.offsetLeft || 0, oy = vv?.offsetTop || 0;
  const knapper = [];
  for (const el of root.querySelectorAll('[data-glass]')) {
    const id = el.dataset.glass, sp = spec[id];
    if (!sp?.deler?.length) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) continue;
    // Tastaturet er oppe eller på vei ned: ikke noe glass nederst før rammene har satt seg (se tastatur over)
    if (tastatur && r.top + r.height / 2 > rr.top + rr.height / 2) continue;
    // Ligger noe synlig over knappen (meny, vindu, ark)? Da skjules glasset, ellers ville det ligge over menyen.
    if (dekket(el, r)) continue;
    const deler = [];
    for (const d of sp.deler) deler.push({
      id: d.id || id, symbol: d.symbol, tekst: d.tekst, etikett: d.etikett,
      dempet: !!d.dempet, fet: !!d.fet, venstre: !!d.venstre, farge: d.farge ? losFarge(d.farge) : undefined,
      bilde: d.bilde ? await tegnBilde(el.querySelector('[data-glass-bilde]')) : undefined,
    });
    const rund = x => Math.round(x * 2) / 2;
    knapper.push({ id, x: rund(r.left * s - ox), y: rund(r.top * s - oy), b: rund(r.width * s), h: rund(r.height * s),
      gruppe: sp.gruppe || 'standard', valgt: !!sp.valgt, prikk: !!sp.prikk, deler });
  }
  return { knapper };
}

// var(--navn) blir den ferdige fargen fra temaet (#rrggbb). Andre verdier sendes som de er.
function losFarge(f) {
  const m = /^var\((--[\w-]+)\)$/.exec(String(f).trim());
  return m ? getComputedStyle(document.documentElement).getPropertyValue(m[1]).trim() || undefined : f;
}

// Er knappen dekket av noe som synes? Sjekker midten og fire punkter et stykke inn fra hjørnene, så en meny som bare
// ligger over en del av knappen også teller.
function dekket(el, r) {
  const punkter = [[.5, .5], [.2, .25], [.8, .25], [.2, .75], [.8, .75]];
  for (const [fx, fy] of punkter) {
    const x = r.left + r.width * fx, y = r.top + r.height * fy;
    for (const over of document.elementsFromPoint(x, y)) {
      if (over === el || el.contains(over)) break;   // knappen selv: ingenting synlig over den i dette punktet
      if (over.contains(el)) continue;               // en forelder til knappen ligger under den
      if (synes(over)) return true;
    }
  }
  return false;
}

// Tegner elementet noe selv? En gjennomsiktig flate uten innhold (for eksempel den som lukker menyen ved trykk utenfor)
// synes ikke, og skal ikke skjule glasset.
const TEGNER = new Set(['IMG', 'SVG', 'svg', 'CANVAS', 'VIDEO', 'IFRAME', 'INPUT', 'TEXTAREA', 'SELECT', 'BUTTON']);
// data-glass-gjennom: en dempeflate (bak ⋯-menyen på telefon) som glasset skal stå over, ikke skjules av.
function synes(e) {
  if (e.hasAttribute?.('data-glass-gjennom')) return false;
  const cs = getComputedStyle(e);
  if (cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) return false;
  if (TEGNER.has(e.tagName)) return true;
  const bg = cs.backgroundColor;
  if (bg && bg !== 'transparent' && !/rgba\([^)]*,\s*0\)$/.test(bg)) return true;
  if (cs.backgroundImage !== 'none' || cs.boxShadow !== 'none') return true;
  if ((cs.backdropFilter && cs.backdropFilter !== 'none') || (cs.webkitBackdropFilter && cs.webkitBackdropFilter !== 'none')) return true;
  if (['borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth'].some(k => parseFloat(cs[k]) > 0)) return true;
  for (const n of e.childNodes) if (n.nodeType === 3 && n.textContent.trim()) return true;
  return false;
}

// Skjold-merket i knappen (Logo: rund flate med strekene) som PNG i 3x, så glassknappen kan vise det
const bilder = new Map();
function tegnBilde(holder) {
  const flate = holder?.firstElementChild, svg = flate?.querySelector('svg');
  if (!flate || !svg) return Promise.resolve(undefined);
  const zoom = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--zoom')) || 1;
  const k = 3 * zoom, W = flate.offsetWidth, H = flate.offsetHeight;
  const sw = parseFloat(svg.getAttribute('width')) || 0, sh = parseFloat(svg.getAttribute('height')) || 0;
  const kopi = svg.cloneNode(true);
  // Fargene står som CSS-variabler; bildet trenger de ferdige fargene
  const orig = svg.querySelectorAll('rect'), nye = kopi.querySelectorAll('rect');
  orig.forEach((r, i) => nye[i]?.setAttribute('fill', getComputedStyle(r).fill));
  kopi.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  kopi.setAttribute('width', sw * k); kopi.setAttribute('height', sh * k);
  kopi.removeAttribute('style');
  const bg = getComputedStyle(flate).backgroundColor;
  const nokkel = [bg, W, H, k, kopi.outerHTML].join('|');
  if (bilder.has(nokkel)) return bilder.get(nokkel);
  if (bilder.size > 10) bilder.clear();
  const p = new Promise(ok => {
    const c = document.createElement('canvas');
    c.width = Math.round(W * k); c.height = Math.round(H * k);
    const g = c.getContext('2d');
    if (!g || !c.width) return ok(undefined);
    g.fillStyle = bg;
    g.beginPath(); g.arc(c.width / 2, c.height / 2, Math.min(c.width, c.height) / 2, 0, Math.PI * 2); g.fill();
    const img = new Image();
    img.onload = () => {
      g.drawImage(img, (c.width - sw * k) / 2, (c.height - sh * k) / 2, sw * k, sh * k);
      try { ok(c.toDataURL('image/png')); } catch { ok(undefined); }
    };
    img.onerror = () => ok(undefined);
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(kopi.outerHTML);
  });
  bilder.set(nokkel, p);
  return p;
}
