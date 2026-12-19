// Oppsett: «Logg inn på Skjold Cloud» (rett etter at enheten er funnet) og «Velg hjem» (siste steg).
// Enheten kobles automatisk: POST /api/hjem/kobl-ny {sted?} i skyen → koden sendes til enheten (POST /api/sky).
// Se docs/HJEM-FAMILIE-KONTRAKT.md.
import { useEffect, useRef, useState } from 'preact/hooks';
import { api, ApiError, isNative } from '../lib/api';
import { mode, setSetting, status } from '../lib/store';
import { hjem, loadSteder, loginUrl, sameOrigin, type Sted } from '../lib/hjem';
import { KONTO_HOPPET, leggIHjem, NextBtn, ob, Shell } from './onboard';

const A = '#d9a441';
const MONO = "font-family:'IBM Plex Mono',monospace";
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));
const HUS = 'M3 11l9-7 9 7M5 10v10h14V10M10 20v-5h4v5';
const ESKE = 'M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8';
const PLUSS = 'M12 5v14M5 12h14';

const Svg = ({ d, px = 18, c = 'currentColor', sw = 1.9 }: { d: string; px?: number; c?: string; sw?: number }) => (
  <svg width={px} height={px} viewBox="0 0 24 24" fill="none" stroke={c} stroke-width={sw} stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={d} /></svg>
);
const Snurr = ({ px = 16 }: { px?: number }) => (
  <span aria-hidden="true" style={`width:${px}px;height:${px}px;flex-shrink:0;border-radius:50%;border:2px solid #3a3a37;border-top-color:${A};animation:hjSnurr .8s linear infinite`} />
);
/** Skjold-merket (fem streker) med «Cloud». */
function CloudMerke() {
  return (
    <span style="display:flex;align-items:center;gap:10px">
      <span style="display:flex;gap:3px;align-items:flex-start;height:22px">{[11, 16.5, 22, 16.5, 11].map((h, i) => <i key={i} style={`width:3.6px;height:${h}px;border-radius:2px;background:${i === 2 ? '#d9a441' : '#f2f2ee'}`} />)}</span>
      <span style="font-size:16px;font-weight:600;letter-spacing:.02em">Skjold <span style="font-weight:300;color:#f0c46a">Cloud</span></span>
    </span>);
}
const Feil = ({ t }: { t: string }) => (
  <div role="alert" style="display:flex;gap:10px;align-items:flex-start;padding:12px 14px;border-radius:14px;border:1px solid #5a2620;background:#2a1412;flex-shrink:0">
    <span style="width:18px;height:18px;flex-shrink:0;border-radius:9px;border:1.5px solid #ff8a7a;color:#ff8a7a;font-size:11px;font-weight:700;display:flex;align-items:center;justify-content:center;margin-top:1px">i</span>
    <span style="font-size:12.5px;color:#ff8a7a;line-height:1.45">{t}</span>
  </div>);

type Konto = { epost: string; navn?: string; bilde?: string };

/** Åpne innloggingen: popup på web, nettleseren i appen. Gir false hvis nettleseren blokkerte vinduet. */
function åpneInnlogging(u: string): boolean {
  const w = isNative ? window.open(u, '_blank') : window.open(u, 'skjold-inn', 'popup=yes,width=520,height=760');
  return !!w || isNative;
}

/** Lokal webside og kontovindu kan ha adskilte innlogginger. */
function KobleMedKode({ lukk }: { lukk: () => void }) {
  const [kode, settKode] = useState(''), [feil, settFeil] = useState('');
  const [venter, settVenter] = useState(false), [hjemNavn, settHjem] = useState('');
  const enhet = status.value?.name || 'enheten';
  async function koble() {
    if (venter || kode.length !== 6) return;
    settVenter(true); settFeil('');
    try {
      const før = await api.sky();
      if (før.koblet) { settFeil('Enheten er allerede koblet til ' + (før.stedNavn || 'Skjold Cloud') + '.'); return; }
      const svar = await api.skyKobl(kode);
      if (!svar.koblet) throw new Error('Enheten bekreftet ikke koblingen. Prøv igjen.');
      settKode(''); settHjem(svar.stedNavn || 'Skjold Cloud');
    } catch (e) {
      settFeil(e instanceof ApiError && e.status === 404 ? 'Koden er ukjent eller utløpt. Lag en ny kode.' : msg(e));
    } finally { settVenter(false); }
  }
  if (hjemNavn) return <>
    <p role="status">{enhet} er koblet til {hjemNavn}.</p>
    <NextBtn ok label="Ferdig" onClick={lukk} />
  </>;
  return <form style="display:grid;gap:12px" onSubmit={e => { e.preventDefault(); void koble(); }}>
    <p>Velg hjem i kontovinduet og trykk «Lag koblingskode». Skriv koden her for å koble til {enhet}.</p>
    <input class="ob-field" style="min-width:0;width:100%;letter-spacing:.16em" aria-label="Koblingskode"
      placeholder="6 tegn" autoComplete="off" disabled={venter} value={kode}
      onInput={e => settKode(e.currentTarget.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))} />
    {feil && <Feil t={feil} />}
    <button class="hj-kapsel" type="submit" disabled={venter || kode.length !== 6}>{venter ? 'Kobler til …' : 'Koble til'}</button>
  </form>;
}

/** Steg 1: Logg inn på Skjold Cloud. Viser om du er inne (/api/hjem/meg), ellers knapp og venting til du er inne. */
export function SkyInn({ back }: { back: () => void }) {
  const ark = leggIHjem.value;
  const lokal = !!ark && !sameOrigin.value && !isNative;
  const url = loginUrl() + (lokal ? '&side=koble-enhet' : '');
  const [st, setSt] = useState<'sjekker' | 'ute' | 'venter' | 'tofa' | 'inne' | 'kode'>('sjekker');
  const [konto, setKonto] = useState<Konto | null>(null), [blokkert, setBlokkert] = useState(false);
  const levende = useRef(true);
  useEffect(() => () => { levende.current = false; }, []);
  const sjekk = async (): Promise<boolean> => {
    try {
      const m = await hjem.meg();
      if (!levende.current) return false;
      if (m.tofa && !m.tofaOk) { setSt('tofa'); return false; }
      setKonto({ epost: m.epost }); setSt('inne'); ob.inn.value = 'inne';
      void hjem.konto().then((k) => { if (levende.current) setKonto({ epost: k.epost || m.epost, navn: k.navn, bilde: k.bilde }); }).catch(() => undefined);
      void loadSteder();
      return true;
    } catch { return false; }
  };
  useEffect(() => { void sjekk().then((ok) => { if (!ok && levende.current) setSt((s) => (s === 'sjekker' ? 'ute' : s)); }); }, []);
  // Vent på innloggingen: spør hvert 2,5 s, og straks du kommer tilbake til fanen
  useEffect(() => {
    if (st !== 'venter' && st !== 'tofa') return;
    const t = window.setInterval(() => void sjekk(), 2500);
    const f = () => { if (document.visibilityState === 'visible') void sjekk(); };
    window.addEventListener('focus', f); document.addEventListener('visibilitychange', f);
    return () => { clearInterval(t); window.removeEventListener('focus', f); document.removeEventListener('visibilitychange', f); };
  }, [st]);
  const loggInn = () => { setBlokkert(!åpneInnlogging(url)); setSt(lokal ? 'kode' : st === 'tofa' ? 'tofa' : 'venter'); };
  const videre = () => {
    if (ark) { leggIHjem.value = { ...ark, steg: 'hjem' }; return; }   // arket på Hjem: rett til «Velg hjem»
    ob.step.value = ob.etterInn.value; ob.etterInn.value = 1;
  };
  const hopp = () => { if (leggIHjem.value) { leggIHjem.value.lukk(); return; } ob.inn.value = 'hoppet'; videre(); };
  const navn = konto?.navn || konto?.epost || '';
  if (st === 'kode' && ark) return (
    <Shell step={1} back={back} title="Legg til i Skjold Cloud" text="Logg inn på Skjold-kontoen din i det nye vinduet.">
      {blokkert && <p role="alert">Nettleseren blokkerte vinduet. Bruk lenken under.</p>}
      <a class="ob-link" href={url} target="_blank" rel="noreferrer">Åpne kontovinduet igjen ↗</a>
      <KobleMedKode lukk={ark.lukk} />
    </Shell>);
  const fordel = (t: string) => <span style="display:flex;gap:10px;align-items:center;font-size:13px;color:#c9c9c4"><span style="width:18px;height:18px;flex-shrink:0;border-radius:9px;background:#1c170d;border:1px solid #5a4420;color:#f0c46a;font-size:10px;display:flex;align-items:center;justify-content:center">✓</span>{t}</span>;
  return (
    <Shell step={1} back={back} title="Logg inn på Skjold Cloud" text={lokal && st !== 'inne' ? 'Velg hjem og lag en koblingskode i kontovinduet. Skriv deretter koden her.' : 'Da legges enheten rett i hjemmet ditt, og du når den også borte fra hjemmet.'}>
      <div style="display:flex;flex-direction:column;gap:14px;padding:18px;border-radius:16px;border:1px solid #3a2e17;background:radial-gradient(120% 90% at 100% 0%,rgba(217,164,65,.16),transparent 60%),#141415;flex-shrink:0" data-testid="sky-inn">
        <CloudMerke />
        {st === 'inne' && konto ? (
          <div style="display:flex;align-items:center;gap:12px" data-testid="sky-inne">
            {konto.bilde ? <img src={konto.bilde} alt="" style="width:42px;height:42px;border-radius:50%;object-fit:cover;flex-shrink:0" />
              : <span style="width:42px;height:42px;border-radius:50%;flex-shrink:0;background:linear-gradient(135deg,#f3cf7f,#d9a441);color:#0b0b0c;display:flex;align-items:center;justify-content:center;font-size:17px;font-weight:600">{navn[0]?.toUpperCase()}</span>}
            <span style="flex:1;min-width:0;display:flex;flex-direction:column;gap:2px">
              <span style="font-size:15px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">{konto.navn || 'Logget inn'}</span>
              <span style={`${MONO};font-size:11px;color:#8b8b86;overflow:hidden;text-overflow:ellipsis;white-space:nowrap`}>{konto.epost}</span>
            </span>
            <span style="font-size:12px;color:#6fcf7f;white-space:nowrap">✓ Logget inn</span>
          </div>
        ) : st === 'sjekker' ? (
          <span style="display:flex;align-items:center;gap:10px;font-size:13px;color:#a9a9a3"><Snurr />Ser om du er logget inn …</span>
        ) : st === 'venter' || st === 'tofa' ? (
          <span style="display:flex;align-items:flex-start;gap:10px;font-size:13px;color:#c9c9c4;line-height:1.45" data-testid="sky-venter"><Snurr px={18} />
            <span>{st === 'tofa' ? 'Bekreft at det er deg i vinduet som åpnet seg. Vi går videre av oss selv.' : 'Venter på innloggingen. Fullfør i vinduet som åpnet seg – vi går videre av oss selv.'}</span></span>
        ) : (
          <div style="display:flex;flex-direction:column;gap:8px">
            {fordel('Enheten legges i hjemmet ditt med én gang')}
            {fordel('Styr Skjold hjemmefra')}
            {fordel('Del hjemmet med familien')}
          </div>
        )}
      </div>
      {blokkert && <span style="font-size:12.5px;color:#c9b48a;line-height:1.45">Nettleseren stoppet vinduet. <a href={loginUrl()} target="_blank" rel="noreferrer" style={`color:${A}`}>Åpne innloggingen her ↗</a></span>}
      <div style="display:flex;flex-direction:column;gap:10px;margin-top:auto">
        {st === 'inne' ? <NextBtn ok label="Neste" onClick={videre} />
          : <button onClick={loggInn} disabled={st === 'sjekker'} class="hj-kapsel" style="height:52px;border-radius:14px" data-testid="sky-logg-inn">{st === 'venter' || st === 'tofa' ? 'Åpne innloggingen igjen' : 'Logg inn eller lag konto'}</button>}
        {st !== 'inne' && <button onClick={hopp} data-testid="sky-hopp" style="height:40px;border:none;background:none;color:#8b8b86;font-size:13px;cursor:pointer">{leggIHjem.value ? 'Ikke nå' : 'Hopp over'}</button>}
      </div>
    </Shell>);
}

type Valg = string;   // sted-id, 'nytt' eller 'uten'
const FASER = (nytt: boolean, enhet: string) => [
  ...(nytt ? ['Lager hjemmet'] : []), 'Henter en kode fra Skjold Cloud', 'Sender koden til ' + enhet, 'Venter på at ' + enhet + ' kobler seg til'
];

/** Siste steg: velg hjemmet enheten skal i (eller lag et nytt, eller «Uten hjem»), og koble den automatisk. */
export function VelgHjem({ back }: { back: () => void }) {
  const enhet = status.value?.name || 'enheten', Enhet = enhet.charAt(0).toUpperCase() + enhet.slice(1);
  const [liste, setListe] = useState<Sted[] | null | 'ute'>(null);
  const [valg, setValg] = useState<Valg>(''), [nyttNavn, setNyttNavn] = useState('Hjemme');
  const [fase, setFase] = useState(-1), [feil, setFeil] = useState(''), [ferdig, setFerdig] = useState<{ navn: string; egen: boolean; tilkoblet: boolean } | null>(null);
  const [allerede, setAllerede] = useState<string | null>(null);
  const levende = useRef(true);
  useEffect(() => () => { levende.current = false; }, []);
  const hent = async () => {
    try {
      const l = (await hjem.steder()).filter((s) => !s.egen);
      if (!levende.current) return;
      setListe(l); setValg((v) => v || (l.find((s) => s.rolle === 'eier')?.id ?? l[0]?.id ?? 'nytt'));
    } catch { if (levende.current) setListe('ute'); }
  };
  useEffect(() => {
    if (ob.inn.value === 'hoppet' && !leggIHjem.value) { setListe('ute'); return; }
    void hent();
    void api.sky().then((s) => { if (levende.current && s.koblet) setAllerede(s.stedNavn || s.sted || 'et hjem'); }).catch(() => undefined);
  }, []);
  const avslutt = () => {
    if (leggIHjem.value) { void loadSteder(); leggIHjem.value.lukk(); return; }   // arket på Hjem: bare lukk
    if (ob.inn.value === 'hoppet' || liste === 'ute') { try { localStorage.setItem(KONTO_HOPPET, String(Date.now())); } catch { /* privat modus */ } }
    setSetting('setupDone', true); mode.value = 'app'; void loadSteder();
  };
  const nytt = valg === 'nytt', faser = FASER(nytt, enhet), jobber = fase >= 0 && !ferdig && !feil;
  const kobl = async (v: Valg = valg) => {
    setFeil(''); setFerdig(null);
    let i = 0;
    try {
      let sted: string | undefined = v === 'uten' ? undefined : v;
      if (v === 'nytt') {
        setFase(i++);
        const s = await hjem.nyttSted(nyttNavn.trim() || 'Hjemme');
        sted = s.id; setValg(s.id);   // et nytt forsøk skal ikke lage hjemmet to ganger
        void hent();
      }
      setFase(i++);
      const k = await hjem.koblNy(sted);
      setFase(i++);
      await api.skyKobl(k.kode);
      setFase(i++);
      // Vent til enheten er tilkoblet skyen (inntil 20 s). Er den koblet, men ikke på nett ennå, er vi likevel ferdige.
      let tilkoblet = false;
      for (let n = 0; n < 10 && levende.current; n++) {
        try { const s = await api.sky(); if (s.tilkoblet) { tilkoblet = true; break; } } catch { /* prøv igjen */ }
        await new Promise((r) => setTimeout(r, 2000));
      }
      if (!levende.current) return;
      setFase(i); setFerdig({ navn: k.egen ? 'Uten hjem' : k.stedNavn, egen: !!k.egen, tilkoblet });
      void loadSteder();
    } catch (e) {
      if (!levende.current) return;
      const t = e instanceof ApiError && e.status === 401 ? 'Du er ikke logget inn lenger. Logg inn på nytt og prøv igjen.'
        : e instanceof ApiError && e.status === 404 && /kode/i.test(e.message) ? 'Koden er ukjent eller utløpt. Prøv igjen med en ny kode.'
        : e instanceof ApiError && e.status === 404 ? 'Programvaren på ' + enhet + ' kjenner ikke Skjold Cloud ennå. Oppdater den, og prøv igjen.'
        : msg(e) || 'Noe gikk galt.';
      setFeil(t);
    }
  };
  const rad = (id: Valg, ikon: string, navn: string, sub: string, gull = true) => {
    const on = valg === id;
    return (
      <button key={id} class={'hj-velg' + (on ? ' pa' : '')} disabled={jobber} onClick={() => { setValg(id); setFeil(''); setFase(-1); }} data-testid={'hjem-valg-' + id}>
        <span style={`width:36px;height:36px;border-radius:11px;flex-shrink:0;display:flex;align-items:center;justify-content:center;${gull ? `background:#1c170d;border:1px solid ${on ? A : '#5a4420'};color:#f0c46a` : `border:1px dashed ${on ? A : '#3a3a37'};color:${on ? '#f0c46a' : '#8b8b86'}`}`}><Svg d={ikon} /></span>
        <span style="flex:1;min-width:0;display:flex;flex-direction:column;gap:2px"><span style={`font-size:14.5px;${on ? 'color:#f0c46a' : ''}`}>{navn}</span><span style={`${MONO};font-size:10.5px;color:#8b8b86`}>{sub}</span></span>
        <span style={`width:20px;height:20px;flex-shrink:0;border-radius:10px;border:1.5px solid ${on ? A : '#3a3a37'};display:flex;align-items:center;justify-content:center`}>{on && <i style={`width:10px;height:10px;border-radius:5px;background:${A}`} />}</span>
      </button>);
  };

  // Hoppet over innloggingen (eller ikke logget inn): kort forklaring
  if (liste === 'ute') return (
    <Shell step={6} back={back} title="Legg den i et hjem senere" text={'Du er ikke logget inn på Skjold Cloud. ' + Enhet + ' virker hjemme som før.'}>
      <div style="display:flex;flex-direction:column;gap:10px;padding:16px;border-radius:14px;background:#141415;border:1px solid #242426;flex-shrink:0" data-testid="hjem-senere">
        <span style="display:flex;gap:12px;align-items:flex-start"><span style="color:#8b8b86;flex-shrink:0;margin-top:1px"><Svg d={HUS} /></span>
          <span style="font-size:13px;color:#c9c9c4;line-height:1.5">Du kan legge enheten i et hjem når som helst under <b style="color:#f2f2ee">Innstillinger → Skjold-hjem</b>.</span></span>
      </div>
      <div style="display:flex;flex-direction:column;gap:10px;margin-top:auto">
        <NextBtn ok label="Ferdig" onClick={avslutt} />
        <button onClick={() => { if (leggIHjem.value) { leggIHjem.value = { ...leggIHjem.value, steg: 'inn' }; return; } ob.etterInn.value = 5; ob.step.value = 0; }} style="height:40px;border:none;background:none;color:#d9a441;font-size:13px;cursor:pointer" data-testid="logg-inn-likevel">Logg inn nå</button>
      </div>
    </Shell>);

  if (ferdig) return (
    <Shell step={6} title={ferdig.egen ? Enhet + ' er klar' : Enhet + ' er i ' + ferdig.navn} text={ferdig.egen ? 'Enheten ligger i «Uten hjem» på kontoen din. Flytt den til et hjem når du vil.' : 'Alle med tilgang til ' + ferdig.navn + ' kan nå styre den – også hjemmefra.'}>
      <div style="display:flex;flex-direction:column;align-items:center;gap:12px;padding:26px 16px;border-radius:16px;border:1px solid #2a4a33;background:radial-gradient(90% 80% at 50% 0%,rgba(111,207,127,.14),transparent 70%),#141415;flex-shrink:0" data-testid="hjem-ferdig">
        <span style="width:54px;height:54px;border-radius:27px;background:#16201a;border:1px solid #2a4a33;color:#6fcf7f;display:flex;align-items:center;justify-content:center"><Svg d="M5 12.5l4.5 4.5L19 7.5" px={26} sw={2.4} /></span>
        <span style="font-size:15px;font-weight:600">{ferdig.egen ? 'Koblet til kontoen din' : 'Koblet til ' + ferdig.navn}</span>
        <span style={`${MONO};font-size:11px;color:${ferdig.tilkoblet ? '#6fcf7f' : '#c9b48a'}`}>{ferdig.tilkoblet ? '● PÅ NETT VIA SKJOLD CLOUD' : '○ KOBLER SEG TIL OM LITT'}</span>
      </div>
      <NextBtn ok label="Ferdig" onClick={avslutt} />
    </Shell>);

  const l = liste ?? [];
  return (
    <Shell step={6} back={jobber ? undefined : back} title="Velg hjem" text={'Hvor står ' + enhet + '? Alle med tilgang til hjemmet kan styre den.'}>
      {allerede && fase < 0 && <span style="font-size:12.5px;color:#c9b48a;line-height:1.45;flex-shrink:0">{Enhet} er allerede koblet til «{allerede}». Velg et hjem for å flytte den, eller trykk Ferdig.</span>}
      <div style="display:flex;flex-direction:column;border-radius:14px;border:1px solid #242426;background:#141415;overflow:hidden;flex-shrink:0" data-testid="hjem-liste">
        {liste === null && <span style="display:flex;align-items:center;gap:10px;padding:16px 14px;font-size:13px;color:#8b8b86"><Snurr />Henter hjemmene dine …</span>}
        {l.map((s) => rad(s.id, HUS, s.navn, `${s.enheter} enhet${s.enheter === 1 ? '' : 'er'} · ${s.rolle === 'eier' ? 'du eier' : s.familie ? 'familien' : 'delt med deg'}`))}
        {liste !== null && rad('nytt', PLUSS, 'Lag nytt hjem', 'Gi det et navn', false)}
      </div>
      {nytt && <label class="hj-felt" style={`border-color:${A}`}><Svg d={HUS} px={16} c="#8b8b86" />
        <input value={nyttNavn} disabled={jobber} onInput={(e) => setNyttNavn(e.currentTarget.value.slice(0, 40))} placeholder="For eksempel Hjemme eller Hytta" aria-label="Navn på hjemmet" data-testid="nytt-hjem-navn" /></label>}
      {fase >= 0 && (
        <div style="display:flex;flex-direction:column;gap:10px;padding:14px 16px;border-radius:14px;border:1px solid #242426;background:#121214;flex-shrink:0" data-testid="kobler">
          {faser.map((t, i) => {
            const gjort = i < fase, na = i === fase;
            return (
              <span key={t} style={`display:flex;align-items:center;gap:10px;font-size:13px;color:${gjort ? '#c9c9c4' : na ? (feil ? '#ff8a7a' : '#f2f2ee') : '#6a6a65'}`}>
                {gjort ? <span style="width:16px;height:16px;flex-shrink:0;border-radius:8px;background:#16201a;border:1px solid #2a4a33;color:#6fcf7f;display:flex;align-items:center;justify-content:center"><Svg d="M5 12.5l4.5 4.5L19 7.5" px={10} sw={3} /></span>
                  : na && !feil ? <Snurr /> : <span style={`width:16px;height:16px;flex-shrink:0;border-radius:8px;border:1.5px solid ${na ? '#ff8a7a' : '#3a3a37'}`} />}
                {t}{na && !feil ? ' …' : ''}
              </span>);
          })}
        </div>)}
      {feil && <Feil t={feil} />}
      <div style="display:flex;flex-direction:column;gap:10px;margin-top:auto">
        <NextBtn ok={!jobber && liste !== null && !!valg && (!nytt || !!nyttNavn.trim())}
          label={jobber ? 'Kobler til …' : feil ? 'Prøv igjen' : valg === 'uten' ? 'Legg i «Uten hjem»' : nytt ? 'Lag ' + (nyttNavn.trim() || 'hjem') + ' og koble til' : 'Koble til ' + (l.find((s) => s.id === valg)?.navn ?? '')}
          onClick={() => void kobl()} />
        {!jobber && valg !== 'uten' && <button onClick={() => { setValg('uten'); void kobl('uten'); }} data-testid="hjem-ikke-na"
          style="height:40px;border:none;background:none;color:#8b8b86;font-size:13px;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:6px">
          <Svg d={ESKE} px={14} />Ikke nå – legg den i «Uten hjem»</button>}
        {allerede && !jobber && <button onClick={avslutt} style="height:36px;border:none;background:none;color:#d9a441;font-size:13px;cursor:pointer">Ferdig – behold som nå</button>}
      </div>
    </Shell>);
}
