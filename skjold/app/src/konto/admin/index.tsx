// Administrasjon i Skjold Cloud (erstatter det gamle Valhalla-panelet): kontrollsenteret for hele tjenesten. /konto/?side=admin#<side>[/<id>]
// Bare for tjenesteeiere, administratorer og support (/api/hjem/meg → adminRolle). Workeren sjekker rollen på hvert kall.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import './admin.css';
import { Soknader } from './Soknader';
import { A, siden, typeNavn, type Enhet, type Hendelse, type Konto, type Oversikt, type Rolle, type Server, type Sted } from './api';
import { Ava, BekreftVert, Ikon, Merke, lesLokal, skrivLokal, type IkonNavn } from './ui';
import { VerdenSide } from './verden';
import { DriftSide } from './drift';
import { BrukereSide, EnheterSide, HjemSide, InnstillingerSide, LoggSide, OversiktSide, SikkerhetSide, TjenesterSide, VedlikeholdSide, rolleMerke, type Ktx } from './sider';

type Side = 'oversikt' | 'brukere' | 'hjem' | 'enheter' | 'tjenester' | 'sikkerhet' | 'verden' | 'logg' | 'drift' | 'vedlikehold' | 'innstillinger';
const MENY: { gruppe: string; sider: [Side, string, IkonNavn][] }[] = [
  { gruppe: 'Oversikt', sider: [['oversikt', 'Oversikt', 'oversikt']] },
  { gruppe: 'Personer', sider: [['brukere', 'Brukere og kontoer', 'brukere'], ['hjem', 'Hjem og deling', 'hjem']] },
  { gruppe: 'Drift', sider: [['enheter', 'Enheter', 'enheter'], ['tjenester', 'Tjenester og servere', 'tjenester']] },
  { gruppe: 'Sikkerhet og revisjon', sider: [['sikkerhet', 'Sikkerhet', 'sikkerhet'], ['verden', 'Innlogginger i verden', 'verden'], ['logg', 'Hendelseslogg', 'logg']] },
  { gruppe: 'System', sider: [['drift', 'Drift og helse', 'puls'], ['vedlikehold', 'Vedlikehold', 'vedlikehold'], ['innstillinger', 'Innstillinger', 'innstillinger']] },
];
const NAVN = Object.fromEntries(MENY.flatMap((g) => g.sider.map(([id, n]) => [id, n]))) as Record<Side, string>;
// faner fra det gamle Valhalla-panelet (gamle bokmerker virker fortsatt)
const ALIAS: Record<string, Side> = { kart: 'verden', innlogginger: 'verden', senter: 'oversikt', kontoer: 'brukere', konto: 'brukere', tjenesten: 'drift', helse: 'drift', klassisk: 'drift', servere: 'tjenester', roller: 'innstillinger' };

function lesHash(): { side: Side; id: string | null } {
  const h = decodeURIComponent(location.hash.slice(1));
  const i = h.indexOf('/');
  const s = (i < 0 ? h : h.slice(0, i)) || 'oversikt';
  const side = (ALIAS[s] || s) as Side;
  return { side: side in NAVN ? side : 'oversikt', id: i < 0 ? null : h.slice(i + 1) || null };
}

export function Administrasjon({ meg, rolle }: { meg: { epost: string; bilde?: string; navn?: string }; rolle: Rolle }) {
  const [rute, setRute] = useState(lesHash);
  const [sokeord, setSokeord] = useState('');
  const [tema, setTema] = useState(() => lesLokal('tema', 'auto'));
  const [meny, setMeny] = useState(false), [sok, setSok] = useState(false);
  const [o, setO] = useState<Oversikt | null>(null);
  useEffect(() => {
    const f = () => { setRute(lesHash()); setMeny(false); };
    addEventListener('hashchange', f);
    return () => removeEventListener('hashchange', f);
  }, []);
  useEffect(() => { void A.oversikt().then(setO, () => {}); }, [rute.side]);
  useEffect(() => {
    const tast = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setSok(true); }
      else if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement).tagName)) { e.preventDefault(); setSok(true); }
    };
    addEventListener('keydown', tast);
    return () => removeEventListener('keydown', tast);
  }, []);
  useEffect(() => { document.title = NAVN[rute.side] + ' · Administrasjon · Skjold Cloud'; }, [rute.side]);
  const gå = (side: string, id?: string | null, ord = '') => {
    setSokeord(ord);
    const ny = '#' + side + (id ? '/' + encodeURIComponent(id) : '');
    if (location.hash !== ny) location.hash = ny; else setRute(lesHash());
  };
  const settTema = (t: string) => { setTema(t); skrivLokal('tema', t); };
  const k: Ktx = { rolle, meg: meg.epost, id: rute.id, gå: (s, id) => gå(s, id), sokeord };
  const nesteTema = tema === 'auto' ? 'mork' : tema === 'mork' ? 'lys' : 'auto';
  const telling: Partial<Record<Side, string>> = o ? { brukere: String(o.kontoer), hjem: String(o.steder) } : {};
  const idTekst = rute.id ? (rute.side === 'enheter' ? rute.id.split('/').pop() : rute.id.replace(/^(epost|enhet|sted|type):/, '').replace(/^fra:/, '').replace('|', ' · ')) : null;
  return (
    <div class="vh" data-tema={tema} data-meny={meny ? 'apen' : ''}>
      <header class="vh-topp">
        <button class="vh-ikonknapp vh-meny-knapp" onClick={() => setMeny(!meny)} aria-label="Meny" aria-expanded={meny}><Ikon n="meny" /></button>
        <a class="vh-merke" href="/" aria-label="Skjold Cloud"><Merke k={0.78} /><span class="vh-merke-t"><b>Skjold Cloud</b><small>ADMINISTRASJON</small></span></a>
        <button class="vh-sok" onClick={() => setSok(true)} aria-label="Søk etter brukere, hjem, enheter og hendelser"><Ikon n="sok" px={16} /><span>Søk etter brukere, hjem, enheter, hendelser …</span><kbd>⌘K</kbd></button>
        <div class="vh-topp-h">
          <button class="vh-ikonknapp" onClick={() => settTema(nesteTema)} title={'Tema: ' + ({ auto: 'Auto', mork: 'Mørkt', lys: 'Lyst' } as Record<string, string>)[tema]} aria-label="Bytt tema">
            <Ikon n={tema === 'lys' ? 'sol' : tema === 'mork' ? 'mane' : 'auto'} /></button>
          <span class="vh-meg"><span class="vh-meg-t"><span>{meg.navn || meg.epost}</span>{rolleMerke(rolle)}</span><Ava epost={meg.epost} bilde={meg.bilde} px={32} /></span>
        </div>
      </header>
      <nav class="vh-nav" aria-label="Administrasjon">
        {MENY.map((g) => [<div key={g.gruppe} class="vh-nav-gr">{g.gruppe}</div>, ...g.sider.map(([id, n, ik]) => (
          <a key={id} href={'#' + id} aria-current={rute.side === id ? 'page' : undefined} onClick={() => setSokeord('')}><Ikon n={ik} />{n}
            {id === 'oversikt' && o?.vedlikehold?.aktiv ? <span class="vh-tall varsel">VEDLIKEHOLD</span> : telling[id] ? <span class="vh-tall">{telling[id]}</span> : null}</a>))])}
        <div class="vh-nav-bunn">
          <a href="/"><Ikon n="tilbake" />Til Skjold Cloud</a>
          <a href="/konto/"><Ikon n="person" />Min konto</a>
        </div>
      </nav>
      <div class="vh-slor" onClick={() => setMeny(false)} />
      <main class="vh-hoved" id="vh-hoved">
        <div class="vh-innhold">
          <nav class="vh-smuler" aria-label="Brødsmuler">
            <a href="/">Skjold Cloud</a><Ikon n="pil" px={12} />
            <a href="#oversikt">Administrasjon</a><Ikon n="pil" px={12} />
            {idTekst ? <><a href={'#' + rute.side}>{NAVN[rute.side]}</a><Ikon n="pil" px={12} /><span aria-current="page">{idTekst}</span></> : <span aria-current="page">{NAVN[rute.side]}</span>}
          </nav>
          {o?.vedlikehold?.aktiv && rute.side !== 'vedlikehold' && <div class="vh-banner gull"><Ikon n="vedlikehold" />Vedlikehold er på. Bare administratorer når Skjold Cloud.<a href="#vedlikehold" class="vh-knapp liten" style="margin-left:auto">Vis</a></div>}
          {rute.side === 'oversikt' && <OversiktSide k={k} />}
          {o?.soknader && rolle !== 'support' && rute.side === 'brukere' && <Soknader />}
          {rute.side === 'brukere' && <BrukereSide k={k} />}
          {rute.side === 'hjem' && <HjemSide k={k} />}
          {rute.side === 'enheter' && <EnheterSide k={k} />}
          {rute.side === 'tjenester' && <TjenesterSide k={k} />}
          {rute.side === 'sikkerhet' && <SikkerhetSide k={k} />}
          {rute.side === 'verden' && <VerdenSide k={k} />}
          {rute.side === 'logg' && <LoggSide key={rute.id || ''} k={k} />}
          {rute.side === 'drift' && <DriftSide k={k} />}
          {rute.side === 'vedlikehold' && <VedlikeholdSide k={k} />}
          {rute.side === 'innstillinger' && <InnstillingerSide k={k} tema={tema} settTema={settTema} />}
        </div>
      </main>
      {sok && <Sok lukk={() => setSok(false)} gå={(s, id, ord) => { setSok(false); gå(s, id, ord); }} />}
      <BekreftVert />
    </div>);
}

// ---------- globalt søk (⌘K) ----------
interface Treff { gruppe: string; ik: IkonNavn; tittel: string; under: string; gå: () => void }
let MELLOMLAGER: { t: number; kontoer: Konto[]; steder: Sted[]; enheter: Enhet[]; servere: Server[] } | null = null;

function Sok({ lukk, gå }: { lukk: () => void; gå: (side: string, id?: string | null, ord?: string) => void }) {
  const [q, setQ] = useState(''), [data, setData] = useState(MELLOMLAGER), [hendelser, setHendelser] = useState<Hendelse[]>([]), [valgt, setValgt] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (MELLOMLAGER && Date.now() - MELLOMLAGER.t < 60000) return;
    void Promise.all([A.kontoer(), A.steder(), A.enheter(), A.servere().catch(() => [] as Server[])]).then(([kontoer, steder, enheter, servere]) => {
      MELLOMLAGER = { t: Date.now(), kontoer, steder, enheter, servere }; setData(MELLOMLAGER);
    }, () => {});
  }, []);
  useEffect(() => {
    setValgt(0);
    if (q.trim().length < 2) { setHendelser([]); return; }
    const t = setTimeout(() => void A.logg({ q: q.trim(), limit: 5 }).then((r) => setHendelser(r.hendelser), () => setHendelser([])), 220);
    return () => clearTimeout(t);
  }, [q]);
  const treff = useMemo<Treff[]>(() => {
    const ord = q.trim().toLowerCase();
    const har = (...s: (string | undefined | null)[]) => s.some((x) => x && x.toLowerCase().includes(ord));
    const sider = MENY.flatMap((g) => g.sider).filter(([, n]) => !ord || n.toLowerCase().includes(ord)).map(([id, n, ik]) => ({ gruppe: 'Sider', ik, tittel: n, under: 'Gå til siden', gå: () => gå(id) }));
    if (!ord) return sider;
    const ut: Treff[] = [...sider];
    if (data) {
      ut.push(...data.kontoer.filter((x) => har(x.epost)).slice(0, 6).map((x) => ({ gruppe: 'Brukere', ik: 'person' as IkonNavn, tittel: x.epost, under: (x.sperret ? 'Sperret · ' : '') + 'sist sett ' + siden(x.sist), gå: () => gå('brukere', x.epost) })));
      ut.push(...data.steder.filter((x) => har(x.navn, x.id, x.eier)).slice(0, 5).map((x) => ({ gruppe: 'Hjem', ik: 'hjem' as IkonNavn, tittel: x.navn, under: x.eier + ' · ' + (x.enheter || []).length + ' enheter', gå: () => gå('hjem', x.id) })));
      ut.push(...data.enheter.filter((x) => har(x.navn, x.id, x.rom, x.stedNavn)).slice(0, 5).map((x) => ({ gruppe: 'Enheter', ik: 'enheter' as IkonNavn, tittel: x.navn, under: [x.stedNavn, x.online ? 'på nett' : 'av nett'].filter(Boolean).join(' · '), gå: () => gå('enheter', x.sted + '/' + x.id) })));
      ut.push(...data.servere.filter((x) => har(x.navn, x.type, x.eier, x.adresse)).slice(0, 4).map((x) => ({ gruppe: 'Tjenester', ik: 'tjenester' as IkonNavn, tittel: x.navn, under: x.type + ' · ' + x.eier, gå: () => gå('tjenester', x.id) })));
    }
    ut.push(...hendelser.map((h) => ({ gruppe: 'Hendelser', ik: 'logg' as IkonNavn, tittel: typeNavn(h.type) + (h.epost ? ' · ' + h.epost : ''), under: siden(h.t) + (h.tekst ? ' · ' + h.tekst : ''), gå: () => gå('logg', null, q.trim()) })));
    if (ord.length >= 2) ut.push({ gruppe: 'Hendelser', ik: 'sok', tittel: `Søk etter «${q.trim()}» i hendelsesloggen`, under: 'Alle treff i loggen', gå: () => gå('logg', null, q.trim()) });
    return ut;
  }, [q, data, hendelser]);
  useEffect(() => { ref.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }); }, [valgt]);
  const tast = (e: KeyboardEvent) => {
    if (e.key === 'Escape') lukk();
    else if (e.key === 'ArrowDown') { e.preventDefault(); setValgt((v) => Math.min(treff.length - 1, v + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setValgt((v) => Math.max(0, v - 1)); }
    else if (e.key === 'Enter') treff[valgt]?.gå();
  };
  let forrige = '';
  return (
    <div class="vh-dialog-slor" onClick={(e) => { if (e.target === e.currentTarget) lukk(); }}>
      <div class="vh-sokeboks" role="dialog" aria-modal="true" aria-label="Søk i Administrasjon">
        <label><Ikon n="sok" /><input value={q} onInput={(e) => setQ(e.currentTarget.value)} onKeyDown={tast} autoFocus placeholder="Søk etter brukere, hjem, enheter, tjenester og hendelser"
          role="combobox" aria-expanded="true" aria-controls="vh-sok-liste" aria-autocomplete="list" /><kbd>Esc</kbd></label>
        <div class="vh-sok-res" id="vh-sok-liste" role="listbox" ref={ref}>
          {!data && q.trim() && <div class="vh-sok-gr">Henter …</div>}
          {treff.map((t, i) => { const ny = t.gruppe !== forrige; forrige = t.gruppe; return (
            <div key={i}>{ny && <div class="vh-sok-gr">{t.gruppe}</div>}
              <button class="vh-sok-rad" role="option" aria-selected={i === valgt} onMouseEnter={() => setValgt(i)} onClick={t.gå}>
                <span class="vh-sok-ik"><Ikon n={t.ik} px={16} /></span><span class="f"><b>{t.tittel}</b><span>{t.under}</span></span><Ikon n="pil" px={14} /></button></div>); })}
          {data && q.trim() && treff.length === 0 && <div class="vh-tom"><b>Ingen treff</b></div>}
        </div>
        <div class="vh-sok-fot"><span><kbd>↑</kbd> <kbd>↓</kbd> velg</span><span><kbd>↵</kbd> åpne</span><span><kbd>⌘K</kbd> søk når som helst</span></div>
      </div>
    </div>);
}

/** Vises når kontoen ikke har en admin-rolle. */
export function IngenTilgang() {
  return <div style="min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:20px;text-align:center">
    <h1 style="margin:0;font-size:24px">Administrasjon</h1>
    <p style="margin:0;color:var(--demp);max-width:420px">Administrasjon er bare for tjenesteeiere, administratorer og support i Skjold Lab. Har du fått en rolle, må du kanskje bekrefte med totrinn først.</p>
    <a href="/" style="height:42px;padding:0 20px;border-radius:21px;background:var(--gull);color:#0b0b0c;display:inline-flex;align-items:center;text-decoration:none;font-weight:600">Til Skjold Cloud</a>
  </div>;
}
