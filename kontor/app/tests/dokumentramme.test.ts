import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { skriptForRammer } from '../src/redigering/dokumentramme';

// Skriptet kjører i alle rammene i WKWebView. Bare hovedvinduet skal få broen, og bare dokumentrammen visningsmarkøren.
type Vindu = { top: Vindu; parent: Vindu; name: string; bro?: boolean; __skjoldDokumentflate?: boolean };
const vindu = (forelder?: Vindu, name = ''): Vindu => {
  const v = { name } as Vindu;
  v.parent = forelder ?? v;
  v.top = forelder?.top ?? v;
  return v;
};
const lytt = { addEventListener: () => {} };
const kjør = (v: Vindu) => new Function('window', 'document', skriptForRammer('window.bro = true;'))(v, lytt);

describe('skriptForRammer', () => {
  const topp = vindu();
  const dokument = vindu(topp, 'kontor-ramme');

  it('gir broen til hovedvinduet, uten markør', () => {
    kjør(topp);
    expect(topp.bro).toBe(true);
    expect(topp.__skjoldDokumentflate).toBeUndefined();
  });
  it('gir dokumentrammen markøren, uten broen', () => {
    kjør(dokument);
    expect(dokument.__skjoldDokumentflate).toBe(true);
    expect(dokument.bro).toBeUndefined();
  });
  it('gir ikke andre rammer noe, heller ikke en indre ramme med samme navn', () => {
    for (const v of [vindu(topp, 'annen'), vindu(topp), vindu(dokument, 'kontor-ramme')]) {
      kjør(v);
      expect(v.bro).toBeUndefined();
      expect(v.__skjoldDokumentflate).toBeUndefined();
    }
  });
});

// Stilmalen i dokumentrammen: motorens linjer skjules uansett hvilket tema serveren har.
describe('stilmalen i dokumentrammen', () => {
  class Ark { css = ''; replaceSync(t: string) { this.css = t; } }
  type Dok = { adoptedStyleSheets: Ark[] };
  const kjørMed = (v: Vindu, d: Dok, farge?: readonly [string, string]) =>
    new Function('window', 'document', 'CSSStyleSheet', skriptForRammer('', farge))(v, Object.assign(d, lytt), Ark);

  it('settes én gang per dokument, også når skriptet kjøres på nytt', () => {
    const v = vindu(vindu(), 'kontor-ramme');
    const d: Dok = { adoptedStyleSheets: [] };
    kjørMed(v, d);
    kjørMed(v, d);
    expect(d.adoptedStyleSheets).toHaveLength(1);
    for (const id of ['#toolbar-row', '#toolbar-down', '#main-menu-btn', '.main-nav', '#mobile-edit-button-image', '.leaflet-control-zoom', '.notebookbar-scroll-wrapper', '.sl-linje', '.skjold-app-stripe body #navigation-sidebar']) expect(d.adoptedStyleSheets[0]!.css).toContain(id);
  });
  it('settes på nytt når samme vindu får et nytt dokument', () => {
    const v = vindu(vindu(), 'kontor-ramme');
    kjørMed(v, { adoptedStyleSheets: [] });
    const nytt: Dok = { adoptedStyleSheets: [] };
    kjørMed(v, nytt);
    expect(nytt.adoptedStyleSheets).toHaveLength(1);
  });
  it('beholder motorens egne stilark, og bruker appens farge på Rediger', () => {
    const eget = new Ark();
    const d: Dok = { adoptedStyleSheets: [eget] };
    kjørMed(vindu(vindu(), 'kontor-ramme'), d, ['#111111', '#eeeeee']);
    expect(d.adoptedStyleSheets[0]).toBe(eget);
    expect(d.adoptedStyleSheets[1]!.css).toContain('#111111');
    expect(d.adoptedStyleSheets[1]!.css).toContain('#eeeeee');
  });
  it('settes ikke i hovedvinduet eller andre rammer', () => {
    const topp = vindu();
    for (const v of [topp, vindu(topp, 'annen')]) {
      const d: Dok = { adoptedStyleSheets: [] };
      kjørMed(v, d);
      expect(d.adoptedStyleSheets).toHaveLength(0);
    }
  });
  it('gjør flaten bak rammen gjennomsiktig i hovedvinduet, uten verktøyreglene', () => {
    const d: Dok = { adoptedStyleSheets: [] };
    new Function('window', 'document', 'CSSStyleSheet', skriptForRammer('window.hoved = true;'))(vindu(), d, Ark);
    expect(d.adoptedStyleSheets).toHaveLength(1);
    expect(d.adoptedStyleSheets[0]!.css).toContain('.kontor-flate iframe');
    expect(d.adoptedStyleSheets[0]!.css).not.toContain('#toolbar-row');
  });
});

describe('grensen på motorens oppsettkø', () => {
  /** En kø som motorens: tømmes helt, og en oppgave kan legge til nye. */
  function motor() {
    const ko = {
      _layoutTasks: [] as (() => void)[], planlagt: 0, avbrutt: 0,
      runTheTopTask() { const o = this._layoutTasks.shift(); if (!o) return false; o(); return true; },
      cancelFrame() { this.avbrutt++; },
      _flushLayoutingQueue() { while (this.runTheTopTask()); },
      _scheduleLayouting() { this.planlagt++; },
    };
    const vindu: Record<string, unknown> = { name: 'kontor-ramme', app: { layoutingService: ko } };
    vindu.top = vindu.parent = {};
    vindu.window = vindu;
    new Function('window', 'document', skriptForRammer(''))(vindu, { adoptedStyleSheets: [], ...lytt });
    vi.advanceTimersByTime(20);
    return ko;
  }
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('stopper en oppgave som legger seg selv inn igjen, og slipper den til slutt', () => {
    const ko = motor();
    let kjørt = 0;
    const evig = () => { kjørt++; ko._layoutTasks.push(evig); };
    ko._layoutTasks.push(evig);
    for (let i = 0; i < 50; i++) { ko.cancelFrame(); while (ko.runTheTopTask()); vi.advanceTimersByTime(250); }
    expect(ko._layoutTasks).toHaveLength(0);
    expect(ko.planlagt).toBe(40);
    expect(kjørt).toBeLessThan(10_000);
  });

  it('kjører alle vanlige oppgaver, også mange og nye underveis', () => {
    const ko = motor();
    let kjørt = 0;
    for (let i = 0; i < 1000; i++) ko._layoutTasks.push(() => { kjørt++; if (i < 50) ko._layoutTasks.push(() => { kjørt++; }); });
    ko.cancelFrame();
    while (ko.runTheTopTask());
    expect(kjørt).toBe(1050);
    for (let i = 0; i < 1000; i++) ko._layoutTasks.push(() => { kjørt++; });
    ko._flushLayoutingQueue();
    expect(kjørt).toBe(2050);
    expect(ko.planlagt).toBe(0);
  });
});

describe('tastaturlåsen', () => {
  function side() {
    const lyttere: Record<string, ((e: { target: unknown }) => void)[]> = {};
    let fokus = 0;
    class Felt { constructor(public id: string) {} focus() { fokus++; dok.activeElement = this; } }
    const dok = {
      adoptedStyleSheets: [], activeElement: null as unknown,
      addEventListener: (t: string, f: (e: { target: unknown }) => void) => { (lyttere[t] ??= []).push(f); },
    };
    new Function('window', 'document', skriptForRammer(''))(vindu(vindu(), 'kontor-ramme'), dok);
    const send = (t: string, target: unknown = null) => lyttere[t]?.forEach((f) => f({ target }));
    const forlat = (f: Felt) => { dok.activeElement = null; send('focusout', f); };
    return { Felt, send, forlat, fokus: () => fokus };
  }
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('holder tastaturet nede til brukeren trykker igjen', () => {
    for (const trykk of ['touchstart', 'pointerdown', 'mousedown', 'keydown']) {
      const s = side(), felt = new s.Felt('clipboard-area');
      felt.focus(); s.forlat(felt); vi.advanceTimersByTime(1);
      felt.focus();
      expect(s.fokus()).toBe(1);
      s.send(trykk);
      felt.focus();
      expect(s.fokus()).toBe(2);
    }
  });
  it('låser ikke når motoren slipper fokus rett etter et trykk', () => {
    const s = side(), felt = new s.Felt('clipboard-area');
    s.send('touchstart'); felt.focus(); s.forlat(felt); vi.advanceTimersByTime(300); felt.focus();
    expect(s.fokus()).toBe(2);
    vi.advanceTimersByTime(700); s.forlat(felt); vi.advanceTimersByTime(1); felt.focus();
    expect(s.fokus()).toBe(2);
  });
  it('lar motoren flytte fokus selv, og rører ikke andre felt', () => {
    const s = side(), felt = new s.Felt('clipboard-area'), annet = new s.Felt('annet');
    felt.focus(); s.forlat(felt); felt.focus(); vi.advanceTimersByTime(1); felt.focus();
    expect(s.fokus()).toBe(3);
    annet.focus(); s.forlat(annet); vi.advanceTimersByTime(1); annet.focus();
    expect(s.fokus()).toBe(5);
  });
});
