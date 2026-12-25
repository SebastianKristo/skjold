// Den første skjermen i appen og på smal nettskjerm: velkomsten fra Studio i Skjold OS (Velkomst.html), bygget
// i appens egen React-kode. Før var dette en nettside i en ramme. Herfra går veien til «Logg inn med Skjold»
// (paring mot Skjold OS, se paring.mjs), demoen, eller appens egen innlogging («Andre måter»).
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { InngangKontekst } from './inngang.js';
import { OnboardingScaffold, OnboardingTitle, BackButton, FieldBox, FieldRow, ErrorRow, StatusRow, PrimaryButton, OnbIcon, AppMerke, SkjoldKontoMerke } from './Onboarding.jsx';
import { innlogging, iAppen, demo as demoSted } from './innloggingApp.js';
import { feiltekst } from './innloggingTekst.mjs';
import { usePrefs } from './prefs.js';

// Alle kall går gjennom innloggingslaget (innlogging.mjs). Denne fila er bare skjermene.
const demo = new URLSearchParams(location.search).get('demo') === '1';
const RÅD = ' Sjekk adressen, sertifikatet og tilgangen til Notater.';

// Viser velkomsten til brukeren har valgt vei. Appen (children) starter først etterpå, så en paret økt er klar.
export function Inngang({ children }) {
  usePrefs();   // setter tema og tekststørrelse på siden før appen selv er startet
  // vis: velkomst | sky (åpnet fra innloggingen) | null (appen). start: skjermen innloggingen åpner på.
  const [smal] = useState(() => matchMedia('(max-width: 679px)').matches);
  const harVelkomst = (iAppen || smal) && !demo;
  const [t, sett] = useState(() => ({ vis: innlogging.skalViseVelkomst({ smal, demo }) ? 'velkomst' : null, start: 'valg' }));
  // Før noe vises: les Skjold-domenet fra lageret som deles mellom Skjold-appene, og prøv «Velkommen tilbake»
  // for en paret enhet. Gjelder bare appen, og bare der lagrene finnes. Ellers er dette ferdig med en gang.
  const [klar, settKlar] = useState(!iAppen || demo);
  const [stopp, settStopp] = useState('');
  useEffect(() => {
    if (klar) return;
    let stopp = false;
    (async () => {
      await innlogging.hentDeltDomene().catch(() => '');
      const inne = await innlogging.gjenoppta();
      if (stopp) return;
      if (inne) sett({ vis: null, start: 'valg' });
      // Utstederen stemmer ikke: stopp på domenefeltet og si tydelig fra. Veien videre er ny godkjenning med kode.
      else if (innlogging.stoppet()) { settStopp(feiltekst(innlogging.stoppet())); sett({ vis: 'sky', start: 'valg' }); }
      settKlar(true);
    })();
    return () => { stopp = true; };
  }, []);
  const kontekst = useMemo(() => ({ start: t.start, harVelkomst, åpneSky: () => sett({ vis: 'sky', start: 'valg' }),
    åpneVelkomst: harVelkomst ? () => sett({ vis: 'velkomst', start: 'valg' }) : null }), [t.start, harVelkomst]);
  if (!klar) return null;
  return <InngangKontekst.Provider value={kontekst}>
    {t.vis ? <Velkomst fra={t.vis} harVelkomst={harVelkomst} melding={stopp} ferdig={(start = 'valg') => sett({ vis: null, start })} /> : children}
  </InngangKontekst.Provider>;
}

function Velkomst({ fra, harVelkomst, melding = '', ferdig }) {
  const [steg, settSteg] = useState(fra);   // velkomst | sky | kode | venter
  const [adresse, settAdresse] = useState(() => innlogging.skjoldDomene());
  const [feil, settFeil] = useState(melding);
  const [opptatt, settOpptatt] = useState(false);
  const [kode, settKode] = useState(null);         // { kode, vert }
  const svar = useRef(null), avbryt = useRef({});
  useEffect(() => () => { avbryt.current.stopp = true; svar.current?.(false); }, []);

  // Uten Skjold-domene kommer domenefeltet først, også på veien til de andre måtene.
  const andre = () => { if (!innlogging.skjoldDomene()) { settFeil(''); settSteg('sky'); return; } innlogging.merkSett(); ferdig('valg'); };
  const lokal = () => { innlogging.merkSett(); ferdig('lokal'); };
  // Med lagret Skjold-domene vises ikke domenefeltet på nytt: appen går rett til godkjenningen.
  const tilSky = () => { settFeil(''); if (iAppen && innlogging.skjoldDomene()) koble(innlogging.skjoldDomene(), 'velkomst'); else settSteg('sky'); };
  const åpneDemo = () => location.replace(location.pathname + '?demo=1');
  const retur = useRef('sky');   // skjermen en avbrutt godkjenning går tilbake til
  const stopp = () => { avbryt.current.stopp = true; svar.current?.(false); svar.current = null; settOpptatt(false); settSteg(retur.current); };

  const fortsett = e => { e.preventDefault(); koble(adresse, 'sky'); };
  async function koble(adresse, fra) {
    if (opptatt) return;
    retur.current = fra;
    let mål;
    try { mål = innlogging.settSkjoldDomene(adresse); } catch (err) { settFeil(feiltekst(err)); settSteg('sky'); return; }
    settFeil('');
    // På nett godkjenner du i Skjold OS, som sender deg tilbake. Appen parer selv.
    if (!iAppen) { window.location.assign(mål); return; }
    innlogging.merkSett();
    settOpptatt(true);
    avbryt.current = {};
    try {
      const ok = await innlogging.par(mål, k => new Promise(løs => { svar.current = løs; settKode(k); settSteg('kode'); }), avbryt.current);
      if (ok) ferdig('valg');
      else if (!avbryt.current.stopp) settSteg(fra);
    } catch (err) {
      settFeil(feiltekst(err) + (err.kode === 'utsteder-stemmer-ikke' ? '' : RÅD)); settSteg('sky');
    } finally { settOpptatt(false); }
  }

  if (steg === 'velkomst') return <div className="vel">
    <div className="drag" />
    <div className="vel__flate">
      <div className="vel__topp">
        <div className="vel__merke"><AppMerke />Notater</div>
        {demoSted() === 'som-før' && <button type="button" className="vel__demo" onClick={åpneDemo}>Prøv demo</button>}
      </div>
      <h1 className="vel__slagord" aria-label="Fra tanke til notat">
        <span aria-hidden="true">Fra<i className="vel__bred"><OnbIcon name="pencil" /></i></span>
        <span aria-hidden="true"><i className="vel__pluss"><OnbIcon name="plus" /></i>tanke</span>
        <span aria-hidden="true">til notat</span>
      </h1>
      <div className="vel__kunst" aria-hidden="true"><div className="vel__ark">Ideer<b /><b /><b /><b /></div></div>
      <div className="vel__tekst"><h2 aria-hidden="true">Fra tanke til notat</h2><p>Fang en idé før den forsvinner.</p></div>
      <div className="vel__valg">
        <button type="button" className="vel__andre" onClick={andre}>Andre måter å komme i gang på</button>
        <button type="button" className="vel__dra" onClick={tilSky}>
          <b><SkjoldKontoMerke />Logg inn med Skjold</b><em aria-hidden="true"><span /><span /><span /></em>
        </button>
        {demoSted() === 'første-skjerm' && <button type="button" className="vel__demolenke" onClick={åpneDemo}>Prøv demo</button>}
      </div>
    </div>
  </div>;

  if (steg === 'kode' || steg === 'venter') return <OnboardingScaffold key={steg} back={<BackButton onClick={stopp} label="Avbryt" />}>
    <OnboardingTitle title={steg === 'kode' ? 'Godkjenn i nettleseren' : 'Venter på godkjenning'}
      subtitle={steg === 'kode'
        ? `Skriv inn koden på ${kode.vert} og gå tilbake til Notater innen tre minutter.`
        : `Skriv inn koden på ${kode.vert}. Appen fortsetter selv når du har godkjent.`} />
    <p className="onb-kode" aria-label={'Koden er ' + kode.kode.split('').join(' ')}>{kode.kode}</p>
    {kode.kjennemerke && <p className="onb__hint onb-kjennemerke">Serverens kjennemerke: <span>{kode.kjennemerke}</span></p>}
    {steg === 'kode'
      ? <PrimaryButton onClick={() => { svar.current?.(true); svar.current = null; settSteg('venter'); }}>Åpne {kode.vert}</PrimaryButton>
      : <StatusRow text="Venter på godkjenning" />}
  </OnboardingScaffold>;

  return <OnboardingScaffold key="sky" back={<BackButton onClick={() => fra === 'sky' && (innlogging.skjoldDomene() || !harVelkomst) ? ferdig('valg') : settSteg('velkomst')} />}>
    <OnboardingTitle title="Finn din Skjold Cloud" subtitle="Skriv inn adressen du fikk av servereieren. Du skriver den bare én gang." />
    <form className="onb-stack" onSubmit={fortsett} noValidate>
      <FieldBox error={!!feil}>
        <FieldRow label="Skjold-domene" prefiks="https://" placeholder="sky.eksempel.no" value={adresse} onChange={e => settAdresse(e.target.value.replace(/^https:\/\//i, ''))}
          inputMode="url" autoCapitalize="none" autoCorrect="off" autoComplete="off" spellCheck={false} maxLength={160} enterKeyHint="go" />
      </FieldBox>
      <ErrorRow message={feil} />
      <PrimaryButton type="submit" loading={opptatt} disabled={!adresse.trim()}>Fortsett</PrimaryButton>
    </form>
    <button type="button" className="onb-link" onClick={lokal}>Bruk lokal server</button>
  </OnboardingScaffold>;
}
