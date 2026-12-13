import type { Handling, Tilstander } from './redigering.ts';

// Hvordan appen snakker med motoren under redigeringen. Ren TypeScript uten React Native (testes i tests/).
//
//   appen (WebView)  ──injectJavaScript──▶  Drive sin Kontor-side  ──postMessage──▶  motoren (iframe, Collabora)
//   appen  ◀──ReactNativeWebView.postMessage──  broen i Drive-siden  ◀──postMessage──  motoren
//
// Motoren godtar bare meldinger fra opprinnelsen Drive oppga (PostMessageOrigin), så meldingene må sendes fra
// Drive-siden. Broen (broSkript) legges inn i Drive-siden av appen, og sender videre det appen trenger fra motoren.
// Appen bruker motorens eget API for verter (Send_UNO_Command, App_LoadingStatus, Doc_ModifiedStatus, Download_As)
// og Skjold-broen i kontor/tema/branding.js (Skjold_App inn; Skjold_App_Klar, Skjold_Status, Skjold_Zoom,
// Skjold_Deler, Skjold_Miniatyr og Skjold_Celle ut).

/** Meldinger fra motoren som broen sender videre til appen. */
export const VIDERE = ['App_LoadingStatus', 'Doc_ModifiedStatus', 'Action_Save_Resp', 'Download_As', 'Session_Closed', 'Skjold_App_Klar', 'Skjold_Status', 'Skjold_Zoom', 'Skjold_Deler', 'Skjold_Miniatyr', 'Skjold_Celle'] as const;

/** Én melding til motoren, slik motorens API for verter vil ha den. */
export function vertMelding(MessageId: string, Values: Record<string, unknown> = {}, SendTime = Date.now()): string {
  return JSON.stringify({ MessageId, SendTime, Values });
}

/** Meldingen en knapp sender til motoren, eller null når knappen gjør noe i appen (meny, del). */
export function meldingFor(h: Handling, nå = Date.now()): string | null {
  switch (h.type) {
    case 'uno':
      return vertMelding('Send_UNO_Command', h.args ? { Command: h.kommando, Args: h.args } : { Command: h.kommando }, nå);
    case 'vert':
      return vertMelding(h.id, h.verdier ?? {}, nå);
    case 'bro':
      return vertMelding('Skjold_App', { ...(h.verdier ?? {}), handling: h.handling }, nå);
    default:
      return null;
  }
}

/**
 * Broen i Drive-siden (injectedJavaScriptBeforeContentLoaded). Lytter bare på rammen med motoren, og sender bare
 * meldingene i VIDERE til appen. `skjoldTilMotor(tekst)` sender en melding til motoren, til motorens egen opprinnelse.
 * Skjuler også Drive sin reservelinje over motoren (appen har sitt eget toppfelt).
 */
export function broSkript(): string {
  return `(function(){
  if (window.__skjoldBro) return;
  window.__skjoldBro = 1;
  var VIDERE = ${JSON.stringify(Object.fromEntries(VIDERE.map((v) => [v, 1])))};
  var motor = null;
  function ramme(){ return document.querySelector('iframe[name="kontor-ramme"]'); }
  function stil(){
    var s = document.createElement('style');
    s.textContent = '.kontor-topp{display:none!important}';
    (document.head || document.documentElement).appendChild(s);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', stil); else stil();
  window.addEventListener('message', function(e){
    var f = ramme();
    if (!f || e.source !== f.contentWindow) return;
    motor = e.origin;
    var m;
    try { m = typeof e.data === 'string' ? JSON.parse(e.data) : e.data; } catch (x) { return; }
    if (!m || !VIDERE[m.MessageId]) return;
    try { window.ReactNativeWebView.postMessage(JSON.stringify({ skjold: 'motor', m: { MessageId: m.MessageId, Values: m.Values || {} } })); } catch (x) {}
  });
  window.skjoldTilMotor = function(tekst){
    var f = ramme();
    if (f && f.contentWindow && motor) f.contentWindow.postMessage(tekst, motor);
  };
})();
true;`;
}

/** JavaScript som sender én melding til motoren gjennom broen (WebView.injectJavaScript). */
export const sendSkript = (melding: string) => `window.skjoldTilMotor&&window.skjoldTilMotor(${JSON.stringify(melding)});true;`;

/** Lagre og lukk via Drive-siden (samme som ‹ i motoren), eller be appen lukke hvis siden er for gammel. */
export const LUKK_SKRIPT = '(function(){try{if(window.skjoldLukk){window.skjoldLukk();}else{window.ReactNativeWebView.postMessage(JSON.stringify({skjold:"lukk"}));}}catch(e){window.ReactNativeWebView.postMessage(JSON.stringify({skjold:"lukk"}));}})();true;';

// ---------- det som kommer tilbake ----------

export type Hendelse =
  | { type: 'lukk' }
  | { type: 'lastet' }
  | { type: 'endret'; endret: boolean }
  | { type: 'lagret'; ok: boolean }
  /** `versjon` 3: motoren kan skjule formellinja og arkfanene (handlingen «linjer»), og melder navnet på filen. */
  | { type: 'bro'; mobil: boolean; zoom: number; versjon: number }
  | { type: 'tilstander'; tilstander: Tilstander }
  | { type: 'zoom'; prosent: number }
  | { type: 'fil'; url: string; formål: 'export' | 'print'; filnavn: string }
  | { type: 'avsluttet' }
  /** Arkene i regnearket eller lysbildene: hvor mange, hvilket som vises (0 er det første) og navnene. */
  | { type: 'deler'; antall: number; valgt: number; navn: string[] }
  /** Et lite bilde av ett lysbilde (data-adresse, PNG eller JPEG fra motoren). */
  | { type: 'miniatyr'; nr: number; bilde: string }
  /** Cellen markøren står i (A1) og innholdet eller formelen der. */
  | { type: 'celle'; adresse: string; innhold: string };

/** Tolk en melding fra WebView-en (fra broen eller fra Drive-siden). Ukjent: tom liste. */
export function tolkMelding(data: string): Hendelse[] {
  let m: { skjold?: string; m?: { MessageId?: string; Values?: Record<string, unknown> } };
  try { m = JSON.parse(data); } catch { return []; }
  if (!m || typeof m !== 'object') return [];
  if (m.skjold === 'lukk') return [{ type: 'lukk' }];
  if (m.skjold !== 'motor' || !m.m) return [];
  const v = (m.m.Values ?? {}) as Record<string, unknown>;
  switch (m.m.MessageId) {
    case 'App_LoadingStatus':
      return v.Status === 'Document_Loaded' ? [{ type: 'lastet' }] : [];
    case 'Doc_ModifiedStatus':
      return [{ type: 'endret', endret: Boolean(v.Modified) }];
    case 'Action_Save_Resp':
      return [{ type: 'lagret', ok: v.success !== false || v.result === 'unmodified' }];
    case 'Skjold_App_Klar':
      return [{ type: 'bro', mobil: Boolean(v.mobil), zoom: Number(v.zoom) || 0, versjon: Math.max(1, Math.floor(Number(v.versjon) || 1)) }];
    case 'Skjold_Status': {
      const inn = (v.tilstander ?? {}) as Record<string, unknown>;
      const ut: Tilstander = {};
      for (const [k, x] of Object.entries(inn)) if (typeof k === 'string' && k.startsWith('.uno:') && (typeof x === 'string' || typeof x === 'number' || typeof x === 'boolean')) ut[k] = String(x);
      return Object.keys(ut).length ? [{ type: 'tilstander', tilstander: ut }] : [];
    }
    case 'Skjold_Zoom':
      return Number(v.prosent) > 0 ? [{ type: 'zoom', prosent: Math.round(Number(v.prosent)) }] : [];
    case 'Download_As': {
      const url = typeof v.URL === 'string' ? v.URL : '';
      if (!/^https?:\/\//.test(url)) return [];
      const formål = v.Type === 'print' ? 'print' : 'export';
      return [{ type: 'fil', url, formål, filnavn: typeof v.filename === 'string' ? v.filename : '' }];
    }
    case 'Session_Closed':
      return [{ type: 'avsluttet' }];
    case 'Skjold_Deler': {
      const antall = Math.max(0, Math.min(500, Math.floor(Number(v.antall) || 0)));
      if (!antall) return [];
      const valgt = Math.max(0, Math.min(antall - 1, Math.floor(Number(v.valgt) || 0)));
      const navn = Array.isArray(v.navn) ? v.navn.slice(0, antall).map((x) => String(x ?? '').slice(0, 120)) : [];
      return [{ type: 'deler', antall, valgt, navn }];
    }
    case 'Skjold_Miniatyr': {
      const nr = Math.floor(Number(v.nr));
      const bilde = typeof v.bilde === 'string' ? v.bilde : '';
      // Bare bilder som data-adresse (ingen lenker ut av appen), og ikke altfor store.
      if (!Number.isFinite(nr) || nr < 0 || !/^data:image\/(png|jpeg|webp);base64,/.test(bilde) || bilde.length > 400_000) return [];
      return [{ type: 'miniatyr', nr, bilde }];
    }
    case 'Skjold_Celle':
      return [{ type: 'celle', adresse: String(v.adresse ?? '').slice(0, 40), innhold: String(v.innhold ?? '').slice(0, 8000) }];
    default:
      return [];
  }
}

// ---------- tilstanden i redigeringen ----------

export interface Redigering {
  /** Dokumentet er tegnet. */
  lastet: boolean;
  /** Motoren har Skjold-broen (kontor/tema/branding.js med appstøtte). */
  bro: boolean;
  /** Motoren viser telefonvisningen (mobilpanelene). */
  mobil: boolean;
  /** Versjonen av Skjold-broen (0: ingen bro). Fra 3 kan motoren skjule formellinja og arkfanene. */
  versjon: number;
  endret: boolean;
  tilstander: Tilstander;
  /** Zoom i prosent (0: ukjent). */
  zoom: number;
  avsluttet: boolean;
  /** Arkene eller lysbildene, når broen melder dem. */
  deler: { antall: number; valgt: number; navn: string[] } | null;
  /** Miniatyrene av lysbildene (nummer → data-adresse). */
  miniatyrer: Record<number, string>;
  /** Cellen markøren står i (Regneark). */
  celle: { adresse: string; innhold: string } | null;
}

export const START: Redigering = { lastet: false, bro: false, mobil: false, versjon: 0, endret: false, tilstander: {}, zoom: 0, avsluttet: false, deler: null, miniatyrer: {}, celle: null };

export function oppdater(r: Redigering, h: Hendelse): Redigering {
  switch (h.type) {
    case 'lastet': return { ...r, lastet: true };
    case 'endret': return { ...r, endret: h.endret };
    case 'lagret': return h.ok ? { ...r, endret: false } : r;
    case 'bro': return { ...r, bro: true, lastet: true, mobil: h.mobil, versjon: h.versjon, zoom: h.zoom || r.zoom };
    case 'tilstander': return { ...r, tilstander: { ...r.tilstander, ...h.tilstander } };
    case 'zoom': return { ...r, zoom: h.prosent };
    case 'avsluttet': return { ...r, avsluttet: true };
    case 'deler': {
      // Færre deler enn før (et lysbilde er slettet): de gamle bildene etter slutten gjelder ikke lenger.
      const miniatyrer: Record<number, string> = {};
      for (const [k, b] of Object.entries(r.miniatyrer)) if (Number(k) < h.antall) miniatyrer[Number(k)] = b;
      return { ...r, deler: { antall: h.antall, valgt: h.valgt, navn: h.navn }, miniatyrer };
    }
    case 'miniatyr': return { ...r, miniatyrer: { ...r.miniatyrer, [h.nr]: h.bilde } };
    case 'celle': return { ...r, celle: { adresse: h.adresse, innhold: h.innhold } };
    default: return r;
  }
}

/** Filnavnet for en eksport eller utskrift: motorens navn, ellers dokumentets navn med riktig endelse. */
export function filnavnFor(h: { filnavn: string; formål: 'export' | 'print'; url: string }, dokument: string): string {
  const rens = (n: string) => n.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_').trim();
  const fraUrl = (() => { try { return decodeURIComponent(new URL(h.url).pathname.split('/').pop() ?? ''); } catch { return ''; } })();
  const base = (dokument || 'Dokument').replace(/\.[^.]+$/, '');
  if (h.formål === 'print') return rens(`${base}.pdf`);
  const kandidat = h.filnavn || fraUrl;
  const ext = /\.([a-z0-9]{2,5})$/i.exec(kandidat)?.[1]?.toLowerCase();
  return rens(`${base}.${ext ?? 'pdf'}`);
}
