// Sidene i Administrasjon. Hver side henter sine egne data. Knappene for å endre vises bare for administratorer og
// tjenesteeieren, men Workeren sjekker rollen uansett (support får 403 på alt som endrer).
import type { ComponentChildren } from 'preact';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { visMelding } from '../felles';
import { A, ROLLENAVN, dato, naa, siden, storrelse, tidspunkt, typeNavn, typeTone, HENDELSESTYPER,
  type App, type Enhet, type Hendelse, type Helse, type Konto, type KontoDetalj, type Nokkel, type Oversikt, type Rolle, type Server, type Sikkerhet, type Statistikk, type Sted, type Roller, type Vern } from './api';
import { VerdenKort } from './verden';
import { landNavn } from './kart';
import { Ava, Ikon, Laster, Panel, Person, Status, Tabell, Tom, bekreft, lastNedCsv, type IkonNavn, type Kolonne } from './ui';

export interface Ktx { rolle: Rolle; meg: string; id: string | null; gå: (side: string, id?: string | null) => void; sokeord: string }
export const kanEndre = (k: Ktx) => k.rolle !== 'support';

export function useData<T>(hent: () => Promise<T>, deps: unknown[] = []): [T | null, string, () => void] {
  const [d, setD] = useState<T | null>(null), [feil, setFeil] = useState(''), [n, setN] = useState(0);
  useEffect(() => {
    let ute = false;
    hent().then((x) => { if (!ute) { setD(x); setFeil(''); } }, (e: Error) => { if (!ute) setFeil(e.message); });
    return () => { ute = true; };
  }, [...deps, n]);
  return [d, feil, () => setN((x) => x + 1)];
}
const csvDato = (t?: number | null) => (t ? new Date(t * 1000).toLocaleString('nb-NO') : '');

/** Kjør en handling, vis svaret og last på nytt. */
export async function gjor(f: () => Promise<unknown>, ok: string, etter?: () => void) {
  try { await f(); visMelding(ok); etter?.(); } catch (e) { visMelding((e as Error).message); }
}

export function Sidetopp({ tittel, tekst, children }: { tittel: string; tekst?: string; children?: ComponentChildren }) {
  return <div class="vh-sidetopp"><div><h1>{tittel}</h1>{tekst && <p>{tekst}</p>}</div>{children && <div class="vh-handl">{children}</div>}</div>;
}
export const Feil = ({ t }: { t: string }) => (t ? <div class="vh-varsel feil" role="alert"><span class="ik"><Ikon n="varsel" /></span><span class="f">{t}</span></div> : null);
export const LesBanner = ({ k }: { k: Ktx }) => (kanEndre(k) ? null : <div class="vh-banner"><Ikon n="info" />Du har rollen Support og kan bare lese. Be en administrator om å gjøre endringer.</div>);

export const rolleMerke = (r: Rolle | null | undefined) => (r ? <Status t={r === 'eier' ? 'gull' : r === 'admin' ? 'info' : 'noytral'}>{ROLLENAVN[r]}</Status> : null);
const kontoRolle = (k: Konto, eiere: string[]): Rolle | null => (eiere.includes(k.epost) ? 'eier' : k.admin ? 'admin' : k.support ? 'support' : null);

// ===================================================== Oversikt =====================================================
export function OversiktSide({ k }: { k: Ktx }) {
  const [o, feil] = useData(() => A.oversikt());
  const [st] = useData(() => A.statistikk());
  const [sv] = useData(() => A.servere().catch(() => [] as Server[]));
  const [sik] = useData(() => A.sikkerhet().catch(() => null));
  const [en] = useData(() => A.enheter().catch(() => [] as Enhet[]));
  const [h] = useData(() => A.logg({ limit: 8 }));
  const [he] = useData(() => A.helse().catch(() => null));
  const [ve] = useData(() => A.vern().catch(() => [] as Vern[]));
  const varsler = useMemo(() => lagVarsler(o, sv, sik, he, ve), [o, sv, sik, he, ve]);
  const pa = en ? en.filter((x) => x.online).length : null;
  const oppe = sv ? sv.filter((x) => x.status === 'oppe').length : null;
  const dekning = sik && sik.kontoer ? Math.round((sik.medTotrinn / sik.kontoer) * 100) : null;
  return (<>
    <Sidetopp tittel="Oversikt" tekst="Helsen til Skjold Cloud, nøkkeltall og det som trenger oppmerksomhet." />
    <Feil t={feil} />
    <div class="vh-rutenett">
      <Tall kl="vh-s3" ik="brukere" t="Brukere" v={o?.kontoer} u={o ? `${o.aktive7d} aktive og ${o.nye7d} nye siste 7 dager` : ''} til={() => k.gå('brukere')} />
      <Tall kl="vh-s3" ik="hjem" t="Hjem" v={o?.steder} u={o ? `${o.delte} delte · ${o.nyeSteder7d} nye siste 7 dager` : ''} til={() => k.gå('hjem')} />
      <Tall kl="vh-s3" ik="enheter" t="Enheter på nett" v={pa === null ? undefined : `${pa}/${en!.length}`} u="Skjold-enheter koblet til Skjold-hjem" til={() => k.gå('enheter')} />
      <Tall kl="vh-s3" ik="tjenester" t="Tjenester oppe" v={oppe === null ? undefined : `${oppe}/${sv!.length}`} u="Selvhostede tjenester koblet til Cloud" til={() => k.gå('tjenester')} />
    </div>
    <div class="vh-rutenett">
      <section class="vh-kort vh-s7">
        <h2><Ikon n="varsel" />Varsler <small>{varsler.length ? varsler.length + ' trenger oppmerksomhet' : ''}</small></h2>
        {!o || !sv || sik === null ? <Laster rader={3} /> : varsler.length ? varsler.map((x, i) => (
          <button key={i} class={'vh-varsel ' + x.tone} style="text-align:left;cursor:pointer;width:100%" onClick={() => k.gå(x.side)}>
            <span class="ik"><Ikon n={x.tone === 'feil' ? 'varsel' : 'info'} /></span><span class="f"><b>{x.tittel}</b><br /><span class="vh-liten">{x.tekst}</span></span><Ikon n="pil" px={16} />
          </button>))
          : <div class="vh-varsel ok"><span class="ik"><Ikon n="ok" /></span><span class="f"><b>Alt ser bra ut</b><br /><span class="vh-liten">Ingen tjenester er stille, ingen disker er nesten fulle, og ingen administratorer mangler totrinn.</span></span></div>}
      </section>
      <section class="vh-kort vh-s5">
        <h2><Ikon n="sikkerhet" />Helse</h2>
        {!o ? <Laster rader={4} /> : <dl class="vh-dl">
          <dt>Skjold Cloud</dt><dd>{o.vedlikehold?.aktiv ? <Status t="adv">Vedlikehold</Status> : <Status t="ok">I drift</Status>}</dd>
          <dt>Innlogging</dt><dd>{o.access ? <Status t="ok">Cloudflare Access</Status> : <Status t="adv">Utviklingsmodus</Status>}</dd>
          <dt>Totrinn-dekning</dt><dd>{dekning === null ? '–' : <span style="display:flex;align-items:center;gap:10px"><span class="vh-stolpe" style="flex:1"><i style={`width:${dekning}%`} /></span><span class="mono">{dekning} %</span></span>}</dd>
          <dt>Sperrede kontoer</dt><dd>{o.sperrede}</dd>
          <dt>Hendelser siste døgn</dt><dd>{st ? st.hendelser24t : '–'}{st ? <span class="vh-liten"> · {st.innloggede24t} har logget inn</span> : null}</dd>
        </dl>}
      </section>
    </div>
    <div class="vh-rutenett">
      <section class="vh-kort vh-s6"><h2><Ikon n="oversikt" />Aktivitet siste døgn <small>hendelser per time</small></h2>{st ? <Diagram st={st} /> : <Laster rader={3} />}</section>
      <section class="vh-kort vh-s6">
        <h2><Ikon n="logg" />Siste hendelser<button class="vh-knapp liten" style="margin-left:auto" onClick={() => k.gå('logg')}>Hele loggen</button></h2>
        {!h ? <Laster rader={5} /> : h.hendelser.length ? <div class="vh-liste">{h.hendelser.map((x) => <HendelseRad key={x.seq} h={x} k={k} />)}</div> : <Tom ik="logg" tittel="Ingen hendelser ennå" />}
      </section>
    </div>
    <div class="vh-rutenett"><VerdenKort k={k} /></div>
  </>);
}

function Tall({ kl, ik, t, v, u, til }: { kl: string; ik: IkonNavn; t: string; v: number | string | undefined; u: string; til: () => void }) {
  return <button class={'vh-tall-kort ' + kl} style="text-align:left;cursor:pointer" onClick={til}><span class="t"><Ikon n={ik} px={14} />{t}</span>
    <span class="v">{v === undefined ? <span class="vh-skjelett" style="display:block;width:60px;height:26px;margin:2px 0" /> : v}</span><span class="u">{u}</span></button>;
}

function Diagram({ st }: { st: Statistikk }) {
  const maks = Math.max(1, ...st.perTime);
  return (<>
    <div class="vh-diagram" role="img" aria-label={`Hendelser per time siste døgn, høyst ${maks}`}>
      {st.perTime.map((n, i) => <i key={i} style={`height:${Math.max(2, (n / maks) * 100)}%`} title={`${24 - i} t siden: ${n}`} />)}</div>
    <div class="vh-liten" style="display:flex;justify-content:space-between"><span>for 24 t siden</span><span>nå</span></div>
  </>);
}

interface Varsel { tone: 'feil' | 'adv'; tittel: string; tekst: string; side: string }
export function lagVarsler(o: Oversikt | null, sv: Server[] | null, sik: Sikkerhet | null, he?: Helse | null, ve?: Vern[] | null): Varsel[] {
  const ut: Varsel[] = [];
  if (he) {
    const nede = he.durable.filter((d) => !d.ok);
    if (nede.length) ut.push({ tone: 'feil', tittel: `${nede.length} Durable Object${nede.length > 1 ? 's' : ''} svarer ikke`, tekst: nede.map((d) => d.navn).join(', '), side: 'drift' });
    if (he.post.feil24t) ut.push({ tone: 'feil', tittel: `${he.post.feil24t} e-post${he.post.feil24t > 1 ? 'er' : ''} ble ikke sendt siste døgn`, tekst: 'Se Skjold Post under Drift og helse.', side: 'drift' });
    if (he.utvikler) ut.push({ tone: 'feil', tittel: 'DEV_INSECURE er slått på', tekst: 'Den skal aldri være satt i produksjon.', side: 'drift' });
    if (he.tunnel.feil) ut.push({ tone: 'adv', tittel: `${he.tunnel.feil} servere har feil med fjerntilgangen`, tekst: 'Sjekk Cloudflare-API-et under Drift og helse.', side: 'drift' });
  }
  const laaste = (ve || []).filter((x) => x.laast);
  if (laaste.length) ut.push({ tone: 'adv', tittel: `${laaste.length} ${laaste.length > 1 ? 'låser' : 'lås'} fra vernet akkurat nå`, tekst: laaste.slice(0, 3).map((x) => (x.type === 'konto' ? x.hvem : 'IP ' + x.hvem + '…')).join(', '), side: 'sikkerhet' });
  if (o?.vedlikehold?.aktiv) ut.push({ tone: 'adv', tittel: 'Vedlikehold er på', tekst: 'Bare administratorer når Skjold Cloud. Enhetene virker lokalt.', side: 'vedlikehold' });
  for (const s of sv || []) {
    if (s.status === 'stille') ut.push({ tone: 'feil', tittel: `${s.navn} svarer ikke`, tekst: `Siste kontakt ${siden(s.sist)} (${s.eier}).`, side: 'tjenester' });
    for (const d of s.helse?.disk || []) if (d.total && d.brukt / d.total >= 0.9) ut.push({ tone: d.brukt / d.total >= 0.95 ? 'feil' : 'adv', tittel: `Disken «${d.navn}» på ${s.navn} er ${Math.round((d.brukt / d.total) * 100)} % full`, tekst: `${storrelse(d.total - d.brukt)} ledig.`, side: 'tjenester' });
  }
  if (sik) {
    if (sik.rollerUtenTotrinn.length) ut.push({ tone: 'adv', tittel: `${sik.rollerUtenTotrinn.length} med admin-rolle mangler totrinn`, tekst: sik.rollerUtenTotrinn.map((x) => x.epost).slice(0, 3).join(', '), side: 'sikkerhet' });
    if (sik.mislykket.antall24t >= 5) ut.push({ tone: 'adv', tittel: `${sik.mislykket.antall24t} mislykkede innlogginger siste døgn`, tekst: 'Se hvem det gjelder under Sikkerhet.', side: 'sikkerhet' });
    if (sik.somAktive.length) ut.push({ tone: 'adv', tittel: `${sik.somAktive.length} aktiv «logg inn som»-økt`, tekst: sik.somAktive.map((x) => `${x.admin} som ${x.epost}`).join(', '), side: 'sikkerhet' });
  }
  return ut;
}

export function HendelseRad({ h, k }: { h: Hendelse; k: Ktx }) {
  return (
    <div>
      <span class="mono vh-liten" style="width:92px;flex-shrink:0">{siden(h.t)}</span>
      <Status t={typeTone(h.type)}>{typeNavn(h.type)}</Status>
      <span class="f vh-liten">{h.epost && <button class="vh-lenke" onClick={() => k.gå('brukere', h.epost)} style="all:unset;cursor:pointer;color:var(--vh-tekst)">{h.epost}</button>}{h.tekst ? ' · ' + h.tekst : ''}{h.av && h.av !== h.epost ? ' · av ' + h.av : ''}</span>
    </div>);
}

// ===================================================== Brukere =====================================================
export function BrukereSide({ k }: { k: Ktx }) {
  const [liste, feil, last] = useData(() => A.kontoer());
  const [o] = useData(() => A.oversikt());
  const eiere = o?.tjenesteeiere || [];
  const kol: Kolonne<Konto>[] = [
    { id: 'epost', navn: 'Bruker', vis: (x) => <Person epost={x.epost} bilde={x.bilde} />, sort: (x) => x.epost },
    { id: 'rolle', navn: 'Rolle', vis: (x) => rolleMerke(kontoRolle(x, eiere)) || <span class="vh-liten">Bruker</span>, sort: (x) => ({ eier: 0, admin: 1, support: 2 } as Record<string, number>)[kontoRolle(x, eiere) || ''] ?? 3 },
    { id: 'status', navn: 'Status', vis: (x) => (x.sperret ? <Status t="feil">Sperret</Status> : (x.sist || 0) > naa() - 30 * 86400 ? <Status t="ok">Aktiv</Status> : <Status>Inaktiv</Status>), sort: (x) => (x.sperret ? 0 : 1) },
    { id: 'tofa', navn: 'Totrinn', vis: (x) => (x.tofa ? <Status t="ok">På</Status> : <Status t={kontoRolle(x, eiere) ? 'adv' : 'noytral'}>Av</Status>), sort: (x) => (x.tofa ? 1 : 0) },
    { id: 'hjem', navn: 'Hjem', vis: (x) => `${x.eierAv?.length || 0} eier · ${x.medlemAv?.length || 0} medlem`, sort: (x) => (x.eierAv?.length || 0) + (x.medlemAv?.length || 0) },
    { id: 'forst', navn: 'Opprettet', vis: (x) => dato(x.forst), sort: (x) => x.forst || 0, skjult: true },
    { id: 'sist', navn: 'Sist sett', vis: (x) => siden(x.sist), sort: (x) => x.sist || 0 },
  ];
  return (<>
    <Sidetopp tittel="Brukere og kontoer" tekst="Alle Skjold-kontoene. Velg en bruker for detaljer, økter, hjem og handlinger.">
      <button class="vh-knapp" disabled={!liste} onClick={() => lastNedCsv('skjold-kontoer.csv', [['E-post', 'Først sett', 'Sist sett', 'Sperret', 'Rolle', 'Totrinn', 'Eier av', 'Medlem av'],
        ...(liste || []).map((x) => [x.epost, csvDato(x.forst), csvDato(x.sist), x.sperret ? 'ja' : '', kontoRolle(x, eiere) || '', x.tofa ? 'ja' : '', (x.eierAv || []).map((s) => s.navn).join(', '), (x.medlemAv || []).map((s) => s.navn).join(', ')])])}><Ikon n="last" px={15} />Eksporter CSV</button>
    </Sidetopp>
    <Feil t={feil} />
    <Tabell id="brukere" rader={liste} kolonner={kol} nokkel={(x) => x.epost} sokTekst={(x) => x.epost + ' ' + [...(x.eierAv || []), ...(x.medlemAv || [])].map((s) => s.navn).join(' ')}
      sokeord={k.sokeord} valgt={k.id} klikk={(x) => k.gå('brukere', x.epost)}
      filtre={[
        { id: 'status', navn: 'Status', valg: [['aktiv', 'Aktiv'], ['inaktiv', 'Inaktiv'], ['sperret', 'Sperret']], test: (x, v) => (v === 'sperret' ? !!x.sperret : !x.sperret && (v === 'aktiv') === ((x.sist || 0) > naa() - 30 * 86400)) },
        { id: 'rolle', navn: 'Rolle', valg: [['eier', 'Tjenesteeier'], ['admin', 'Administrator'], ['support', 'Support'], ['ingen', 'Bruker']], test: (x, v) => (kontoRolle(x, eiere) || 'ingen') === v },
        { id: 'tofa', navn: 'Totrinn', valg: [['pa', 'På'], ['av', 'Av']], test: (x, v) => !!x.tofa === (v === 'pa') },
      ]}
      tom={<Tom ik="brukere" tittel="Ingen kontoer ennå">Kontoene dukker opp her når noen logger inn på Skjold-hjem.</Tom>} />
    {k.id && <BrukerPanel k={k} epost={k.id} eiere={eiere} lukk={() => k.gå('brukere')} endret={last} />}
  </>);
}

function BrukerPanel({ k, epost, eiere, lukk, endret }: { k: Ktx; epost: string; eiere: string[]; lukk: () => void; endret: () => void }) {
  const [d, feil, last] = useData<KontoDetalj>(() => A.konto(epost), [epost]);
  const oppd = () => { last(); endret(); };
  const rolle = d ? kontoRolle(d, eiere) : null;
  const ka = kanEndre(k) && d && !d.tjenesteeier;
  const [navn, setNavn] = useState(''), [emne, setEmne] = useState(''), [tekst, setTekst] = useState(''), [skriv, setSkriv] = useState(false);
  useEffect(() => { setNavn(d?.profil?.navn || ''); }, [d?.profil?.navn]);
  const sperr = async () => {
    if (!d) return;
    if (await bekreft(d.sperret ? { tittel: 'Oppheve sperringen?', tekst: `${epost} kan logge inn igjen med en gang.`, knapp: 'Opphev sperring' }
      : { tittel: 'Sperre kontoen?', tekst: `${epost} får ikke lenger bruke Skjold-hjem eller Skjold Cloud. Hjemmene og enhetene beholdes, og enhetene virker lokalt.`, knapp: 'Sperr kontoen', farlig: true, skrivNavn: epost }))
      await gjor(() => A.endreKonto(epost, { sperret: !d.sperret }), d.sperret ? 'Sperringen er opphevet' : 'Kontoen er sperret', oppd);
  };
  return (
    <Panel lukk={lukk} tittel={<span class="vh-person" style="gap:12px"><Ava epost={epost} bilde={d?.profil?.bilde} px={40} /><span>{d?.profil?.navn || epost}</span></span>}
      under={<span style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">{d?.profil?.navn && <span>{epost}</span>}{rolleMerke(rolle)}{d?.sperret && <Status t="feil">Sperret</Status>}</span>}
      handlinger={d && <>
        {ka && <button class="vh-knapp" onClick={() => void bekreft({ tittel: 'Logge ut alle enheter?', tekst: `Alle nettlesere og apper der ${epost} er logget inn, må logge inn på nytt.`, knapp: 'Logg ut overalt' }).then((ja): unknown => ja && gjor(() => A.endreKonto(epost, { loggUt: true }), 'Logget ut overalt', oppd))}>Logg ut overalt</button>}
        {ka && <button class={'vh-knapp' + (d.sperret ? '' : ' fare')} onClick={() => void sperr()}>{d.sperret ? 'Opphev sperring' : 'Sperr'}</button>}
        {ka && d.profil.tofa.aktiv && <button class="vh-knapp fare" onClick={() => void bekreft({ tittel: 'Tilbakestille totrinn?', tekst: 'Gjør dette bare når brukeren har mistet telefonen, nøklene og reservekodene, og du vet at det er hen. Kodeappen, passkeys og reservekodene fjernes.', knapp: 'Tilbakestill totrinn', farlig: true, skrivNavn: epost }).then((ja): unknown => ja && gjor(() => A.endreKonto(epost, { tofaAv: true }), 'Totrinn er tilbakestilt', oppd))}>Tilbakestill totrinn</button>}
        {k.rolle === 'eier' && !d.tjenesteeier && !d.sperret && <button class="vh-knapp" onClick={() => void bekreft({ tittel: 'Logge inn som ' + epost + '?', tekst: 'I én time ser du Skjold-kontoen som brukeren ser den. Sikkerhetsinnstillingene kan ikke endres, og alt du gjør loggføres hos brukeren.', knapp: 'Logg inn som' }).then((ja): unknown => ja && A.somStart(epost).then(() => { location.href = '/konto/'; }, (e: Error) => visMelding(e.message)))}><Ikon n="person" px={15} />Logg inn som</button>}
      </>}>
      <Feil t={feil} />
      {!d ? <Laster rader={8} /> : <>
        <dl class="vh-dl">
          <dt>Opprettet</dt><dd>{dato(d.profil.opprettet || d.forst)}</dd>
          <dt>Sist sett</dt><dd>{siden(d.sist)}</dd>
          <dt>Totrinn</dt><dd>{d.profil.tofa.aktiv ? <Status t="ok">På</Status> : <Status t={rolle ? 'adv' : 'noytral'}>Av</Status>}
            {d.profil.tofa.kodeapp && <span class="vh-liten"> · kodeapp, {d.profil.tofa.reservekoderIgjen} reservekoder</span>}
            {d.profil.tofa.passkeys.length > 0 && <span class="vh-liten"> · {d.profil.tofa.passkeys.length} passkeys</span>}</dd>
          <dt>Rolle</dt><dd>{k.rolle === 'eier' && !d.tjenesteeier ? <RolleVelger epost={epost} rolle={rolle} ferdig={oppd} /> : rolleMerke(rolle) || 'Bruker'}</dd>
        </dl>
        <section class="vh-seksjon"><h3>Hjem ({d.steder.length})</h3>
          {d.steder.length ? <div class="vh-liste">{d.steder.map((s) => <div key={s.id}><Ikon n="hjem" px={16} /><span class="f"><b>{s.navn}</b><br /><span class="vh-liten">{s.eier === epost ? 'Eier' : 'Medlem'} · {(s.enheter || []).length} enheter</span></span>
            <button class="vh-knapp liten" onClick={() => k.gå('hjem', s.id)}>Åpne</button></div>)}</div> : <span class="vh-liten">Ingen hjem.</span>}</section>
        <section class="vh-seksjon"><h3>Innlogget på ({d.okter.length})</h3>
          {d.okter.length ? <div class="vh-liste">{d.okter.slice(0, 12).map((o) => <div key={o.sid}><span class="f">{o.navn || 'Ukjent enhet'}<br /><span class="vh-liten">{[o.sted, 'sist ' + siden(o.sist)].filter(Boolean).join(' · ')}</span></span>
            {o.bekreftet ? <Status t="ok">Bekreftet</Status> : <Status t="adv">Venter</Status>}
            {ka && <button class="vh-knapp liten" onClick={() => void gjor(() => A.endreKonto(epost, { slettOkt: o.sid }), 'Enheten er logget ut', oppd)}>Logg ut</button>}</div>)}</div> : <span class="vh-liten">Ingen aktive økter.</span>}</section>
        {d.sync.length > 0 && <section class="vh-seksjon"><h3>Skjold Cloud-data</h3><div class="vh-liste">{d.sync.map((x) => <div key={x.del}><span class="f" style="text-transform:capitalize">{x.del}</span><span class="vh-liten mono">{storrelse(x.storrelse)} · {dato(x.endret)}</span></div>)}</div>
          <span class="vh-liten">Ende-til-ende-kryptert. Bare brukerens enheter kan lese innholdet.</span></section>}
        <section class="vh-seksjon"><h3>Siste hendelser</h3>
          {d.hendelser.length ? <div class="vh-liste">{d.hendelser.slice(0, 15).map((h) => <HendelseRad key={h.seq} h={h} k={k} />)}</div> : <span class="vh-liten">Ingen hendelser.</span>}
          <button class="vh-knapp liten" style="align-self:flex-start" onClick={() => k.gå('logg', 'epost:' + epost)}>Se alt i hendelsesloggen</button></section>
        {ka && <section class="vh-seksjon"><h3>Navn</h3><div style="display:flex;gap:8px"><input class="vh-felt" style="flex:1" value={navn} maxLength={60} onInput={(e) => setNavn(e.currentTarget.value)} aria-label="Navnet på kontoen" />
          <button class="vh-knapp" disabled={navn.trim() === (d.profil.navn || '')} onClick={() => void gjor(() => A.endreKonto(epost, { navn: navn.trim() }), 'Navnet er endret', oppd)}>Lagre</button></div>
          <span class="vh-liten">Vises for dem kontoen deler hjem og servere med.</span></section>}
        {k.rolle === 'eier' && <section class="vh-seksjon"><h3>Send e-post</h3>
          {!skriv ? <button class="vh-knapp" style="align-self:flex-start" onClick={() => setSkriv(true)}><Ikon n="post" px={15} />Skriv e-post</button> : <>
            <input class="vh-felt" value={emne} maxLength={200} onInput={(e) => setEmne(e.currentTarget.value)} placeholder="Emne" aria-label="Emne" />
            <textarea class="vh-felt" rows={5} value={tekst} onInput={(e) => setTekst(e.currentTarget.value)} placeholder="Hei! …" aria-label="Tekst" />
            <div style="display:flex;gap:8px"><button class="vh-knapp prim" disabled={!emne.trim() || !tekst.trim()} onClick={() => void gjor(() => A.endreKonto(epost, { send: { emne: emne.trim(), tekst } }), 'E-posten er sendt', () => { setEmne(''); setTekst(''); setSkriv(false); })}>Send</button>
              <button class="vh-knapp" onClick={() => setSkriv(false)}>Avbryt</button></div></>}
          <span class="vh-liten">Sendes fra Skjold Post med Skjold-malen. Høyst 30 i timen.</span></section>}
        {ka && <section class="vh-seksjon"><h3>Faresone</h3>
          <div class="vh-varsel feil"><span class="f"><b>Slett kontoen</b><br /><span class="vh-liten">Brukeren fjernes fra hjemmene sine og dataene i Skjold Cloud slettes. Eier brukeren et hjem, må eierskapet overføres først.</span></span>
            <button class="vh-knapp fare" onClick={() => void bekreft({ tittel: 'Slette kontoen?', tekst: 'Dette kan ikke angres.', knapp: 'Slett kontoen', farlig: true, skrivNavn: epost }).then((ja): unknown => ja && gjor(() => A.endreKonto(epost, { slett: true }), 'Kontoen er slettet', () => { endret(); lukk(); }))}>Slett</button></div></section>}
      </>}
    </Panel>);
}

function RolleVelger({ epost, rolle, ferdig }: { epost: string; rolle: Rolle | null; ferdig: () => void }) {
  const bytt = async (r: string) => {
    if (r === (rolle || 'ingen')) return;
    const tekst = r === 'admin' ? `${epost} kan se og endre alt i Administrasjon, unntatt roller og «logg inn som».` : r === 'support' ? `${epost} kan se alt i Administrasjon, men ikke endre noe.` : `${epost} mister tilgangen til Administrasjon.`;
    if (await bekreft({ tittel: 'Endre rolle?', tekst, knapp: 'Endre rolle', farlig: r === 'admin' })) await gjor(() => A.endreKonto(epost, { rolle: r }), 'Rollen er endret', ferdig);
    else ferdig();
  };
  return <select class="vh-felt" style="height:32px" value={rolle || 'ingen'} onChange={(e) => void bytt(e.currentTarget.value)} aria-label="Rolle">
    <option value="ingen">Bruker (ingen admin-tilgang)</option><option value="support">Support (bare lese)</option><option value="admin">Administrator</option></select>;
}

// ===================================================== Hjem og deling =====================================================
export function HjemSide({ k }: { k: Ktx }) {
  const [liste, feil, last] = useData(() => A.steder());
  const kol: Kolonne<Sted>[] = [
    { id: 'navn', navn: 'Hjem', vis: (x) => <span><b>{x.navn}</b>{x.feil && <> <Status t="feil">Svarer ikke</Status></>}</span>, sort: (x) => x.navn },
    { id: 'eier', navn: 'Eier', vis: (x) => <Person epost={x.eier} />, sort: (x) => x.eier },
    { id: 'medl', navn: 'Delt med', vis: (x) => ((x.medlemmer?.length || 1) > 1 ? <Status t="info">{(x.medlemmer.length - 1) + ' til'}</Status> : <span class="vh-liten">Ikke delt</span>), sort: (x) => x.medlemmer?.length || 0 },
    { id: 'enh', navn: 'Enheter', vis: (x) => { const e = x.enheter || [], p = e.filter((y) => y.online).length; return e.length ? <span><span class="mono">{p}/{e.length}</span> <span class="vh-liten">på nett</span></span> : <span class="vh-liten">Ingen</span>; }, sort: (x) => (x.enheter || []).length },
    { id: 'id', navn: 'ID', vis: (x) => x.id, mono: true, skjult: true, sort: (x) => x.id },
    { id: 'opprettet', navn: 'Opprettet', vis: (x) => dato(x.opprettet), sort: (x) => x.opprettet || 0 },
  ];
  return (<>
    <Sidetopp tittel="Hjem og deling" tekst="Alle hjem i Skjold-hjem, hvem som eier dem og hvem de er delt med.">
      <button class="vh-knapp" disabled={!liste} onClick={() => lastNedCsv('skjold-hjem.csv', [['Hjem', 'Id', 'Eier', 'Medlemmer', 'Enheter', 'På nett', 'Opprettet'],
        ...(liste || []).map((x) => [x.navn, x.id, x.eier, (x.medlemmer || []).join(', '), (x.enheter || []).length, (x.enheter || []).filter((e) => e.online).length, csvDato(x.opprettet)])])}><Ikon n="last" px={15} />Eksporter CSV</button>
      <button class="vh-knapp" onClick={() => void A.oversikt(true).then(() => { last(); visMelding('Hjemmene er synket'); }, (e: Error) => visMelding(e.message))}><Ikon n="oppdater" px={15} />Synk hjem</button>
    </Sidetopp>
    <Feil t={feil} />
    <Tabell id="hjem" rader={liste} kolonner={kol} nokkel={(x) => x.id} sokTekst={(x) => [x.navn, x.id, ...(x.medlemmer || [])].join(' ')} sokeord={k.sokeord}
      valgt={k.id} klikk={(x) => k.gå('hjem', x.id)}
      filtre={[{ id: 'delt', navn: 'Deling', valg: [['ja', 'Delt'], ['nei', 'Ikke delt']], test: (x, v) => ((x.medlemmer?.length || 1) > 1) === (v === 'ja') },
        { id: 'enh', navn: 'Enheter', valg: [['ingen', 'Uten enheter'], ['nett', 'Med enheter på nett'], ['av', 'Alle av nett']], test: (x, v) => { const e = x.enheter || []; return v === 'ingen' ? !e.length : v === 'nett' ? e.some((y) => y.online) : e.length > 0 && !e.some((y) => y.online); } }]}
      tom={<Tom ik="hjem" tittel="Ingen hjem ennå">Hjem lages i Skjold-appen eller på kontosiden.</Tom>} />
    {k.id && <HjemPanel k={k} id={k.id} lukk={() => k.gå('hjem')} endret={last} />}
  </>);
}

function HjemPanel({ k, id, lukk, endret }: { k: Ktx; id: string; lukk: () => void; endret: () => void }) {
  const [d, feil, last] = useData<Sted>(() => A.sted(id), [id]);
  const [ny, setNy] = useState(''), [navn, setNavn] = useState('');
  useEffect(() => { if (d) setNavn(d.navn); }, [d?.navn]);
  const oppd = () => { last(); endret(); };
  const ka = kanEndre(k);
  return (
    <Panel lukk={lukk} tittel={d?.navn || 'Hjem'} under={<span class="mono">{id}</span>}
      handlinger={d && ka && <button class="vh-knapp fare" onClick={() => void bekreft({ tittel: 'Slette hjemmet?', tekst: 'Hjemmet forsvinner for alle medlemmene, og enhetene må kobles på nytt. Enhetene virker lokalt som før.', knapp: 'Slett hjemmet', farlig: true, skrivNavn: d.navn }).then((ja): unknown => ja && gjor(() => A.slettSted(id), 'Hjemmet er slettet', () => { endret(); lukk(); }))}>Slett hjemmet</button>}>
      <Feil t={feil} />
      {!d ? <Laster rader={8} /> : <>
        <dl class="vh-dl"><dt>Eier</dt><dd><button style="all:unset;cursor:pointer" onClick={() => k.gå('brukere', d.eier)}><Person epost={d.eier} /></button></dd><dt>Opprettet</dt><dd>{dato(d.opprettet)}</dd></dl>
        {ka && <section class="vh-seksjon"><h3>Navn</h3><div style="display:flex;gap:8px"><input class="vh-felt" style="flex:1" value={navn} onInput={(e) => setNavn(e.currentTarget.value)} aria-label="Navnet på hjemmet" />
          <button class="vh-knapp" disabled={!navn.trim() || navn === d.navn} onClick={() => void gjor(() => A.endreSted(id, { navn: navn.trim() }), 'Navnet er endret', oppd)}>Lagre</button></div></section>}
        <section class="vh-seksjon"><h3>Medlemmer ({d.medlemmer.length})</h3>
          <div class="vh-liste">{d.medlemmer.map((m) => <div key={m}><span class="f"><Person epost={m} /></span>{m === d.eier ? <Status t="gull">Eier</Status> : ka && <>
            <button class="vh-knapp liten" onClick={() => void bekreft({ tittel: 'Gjøre ' + m + ' til eier?', tekst: `${d.eier} blir vanlig medlem.`, knapp: 'Overfør eierskap' }).then((ja): unknown => ja && gjor(() => A.endreSted(id, { eier: m }), 'Eierskapet er overført', oppd))}>Gjør til eier</button>
            <button class="vh-knapp liten fare" onClick={() => void bekreft({ tittel: 'Fjerne ' + m + '?', tekst: 'Hjemmet forsvinner fra kontoen deres.', knapp: 'Fjern' }).then((ja): unknown => ja && gjor(() => A.endreSted(id, { fjern: m }), 'Medlemmet er fjernet', oppd))}>Fjern</button></>}</div>)}</div>
          {ka && <div style="display:flex;gap:8px"><input class="vh-felt" style="flex:1" type="email" value={ny} onInput={(e) => setNy(e.currentTarget.value)} placeholder="epost@eksempel.no" aria-label="Legg til medlem" />
            <button class="vh-knapp" disabled={!/^\S+@\S+\.\S+$/.test(ny)} onClick={() => void gjor(() => A.endreSted(id, { leggTil: ny.trim().toLowerCase() }), 'Medlemmet er lagt til', () => { setNy(''); oppd(); })}>Legg til</button></div>}
        </section>
        <section class="vh-seksjon"><h3>Enheter ({d.enheter.length})</h3>
          {d.enheter.length ? <div class="vh-liste">{d.enheter.map((e) => <div key={e.id}><span class="f"><b>{e.navn}</b><br /><span class="vh-liten">{[e.produkt, e.rom, e.versjon && 'v' + e.versjon].filter(Boolean).join(' · ')}</span></span>
            {e.online ? <Status t="ok">På nett</Status> : <Status>Av nett</Status>}<button class="vh-knapp liten" onClick={() => k.gå('enheter', id + '/' + e.id)}>Åpne</button></div>)}</div> : <span class="vh-liten">Ingen enheter i hjemmet.</span>}</section>
        <section class="vh-seksjon"><h3>Siste hendelser</h3>
          {(d.hendelser || []).length ? <div class="vh-liste">{(d.hendelser || []).slice(0, 15).map((h) => <HendelseRad key={h.seq} h={h} k={k} />)}</div> : <span class="vh-liten">Ingen hendelser.</span>}</section>
      </>}
    </Panel>);
}

// ===================================================== Enheter =====================================================
export function EnheterSide({ k }: { k: Ktx }) {
  const [liste, feil, last] = useData(() => A.enheter());
  const produkter = useMemo(() => [...new Set((liste || []).map((x) => x.produkt || 'ukjent'))].sort(), [liste]);
  const nk = (x: Enhet) => x.sted + '/' + x.id;
  const kol: Kolonne<Enhet>[] = [
    { id: 'navn', navn: 'Enhet', vis: (x) => <span><b>{x.navn}</b>{x.rom ? <span class="vh-liten"> · {x.rom}</span> : null}</span>, sort: (x) => x.navn },
    { id: 'status', navn: 'Status', vis: (x) => (x.online ? <Status t="ok">På nett</Status> : <Status>Av nett</Status>), sort: (x) => (x.online ? 0 : 1) },
    { id: 'produkt', navn: 'Produkt', vis: (x) => x.produkt || '–', sort: (x) => x.produkt || '' },
    { id: 'hjem', navn: 'Hjem', vis: (x) => x.stedNavn || x.sted || '–', sort: (x) => x.stedNavn || '' },
    { id: 'eier', navn: 'Eier', vis: (x) => x.eier || '–', sort: (x) => x.eier || '' },
    { id: 'versjon', navn: 'Versjon', vis: (x) => x.versjon || '–', mono: true, sort: (x) => x.versjon || '' },
    { id: 'sist', navn: 'Siste kontakt', vis: (x) => (x.online ? 'nå' : siden(x.sist)), sort: (x) => (x.online ? naa() : x.sist || 0) },
    { id: 'id', navn: 'ID', vis: (x) => x.id, mono: true, skjult: true, sort: (x) => x.id },
  ];
  const valgt = k.id && liste ? liste.find((x) => nk(x) === k.id) : null;
  return (<>
    <Sidetopp tittel="Enheter" tekst="Alle Skjold-enhetene i alle hjem, med status, versjon og siste kontakt.">
      <button class="vh-knapp" disabled={!liste} onClick={() => lastNedCsv('skjold-enheter.csv', [['Navn', 'Id', 'Produkt', 'Versjon', 'Hjem', 'Eier', 'På nett', 'Sist sett'],
        ...(liste || []).map((x) => [x.navn, x.id, x.produkt, x.versjon, x.stedNavn, x.eier, x.online ? 'ja' : 'nei', csvDato(x.sist)])])}><Ikon n="last" px={15} />Eksporter CSV</button>
    </Sidetopp>
    <Feil t={feil} />
    <Tabell id="enheter" rader={liste} kolonner={kol} nokkel={nk} sokTekst={(x) => [x.navn, x.id, x.rom, x.produkt, x.stedNavn, x.eier, x.versjon].join(' ')} sokeord={k.sokeord}
      valgt={k.id} klikk={(x) => k.gå('enheter', nk(x))}
      filtre={[{ id: 'status', navn: 'Status', valg: [['pa', 'På nett'], ['av', 'Av nett']], test: (x, v) => x.online === (v === 'pa') },
        { id: 'produkt', navn: 'Produkt', valg: produkter.map((p) => [p, p]), test: (x, v) => (x.produkt || 'ukjent') === v }]}
      tom={<Tom ik="enheter" tittel="Ingen enheter ennå">Enheter kobles til et hjem med en kode i Skjold-appen.</Tom>} />
    {valgt && <Panel lukk={() => k.gå('enheter')} tittel={valgt.navn} under={<span class="mono">{valgt.id}</span>}
      handlinger={kanEndre(k) && <button class="vh-knapp fare" onClick={() => void bekreft({ tittel: 'Fjerne enheten?', tekst: `Enheten fjernes fra «${valgt.stedNavn}». Den må kobles på nytt med en kode. Den virker lokalt som før.`, knapp: 'Fjern enheten', farlig: true, skrivNavn: valgt.navn }).then((ja): unknown => ja && gjor(() => A.fjernEnhet(valgt.sted || '', valgt.id), 'Enheten er fjernet', () => { last(); k.gå('enheter'); }))}>Fjern fra hjemmet</button>}>
      <dl class="vh-dl">
        <dt>Status</dt><dd>{valgt.online ? <Status t="ok">På nett</Status> : <Status>Av nett</Status>}</dd>
        <dt>Produkt</dt><dd>{valgt.produkt || '–'}</dd><dt>Rom</dt><dd>{valgt.rom || '–'}</dd><dt>Versjon</dt><dd class="mono">{valgt.versjon || '–'}</dd>
        <dt>Rolle i hjemmet</dt><dd>{valgt.hoved ? 'Hovedenhet' : valgt.reserveNr ? 'Reserve nr. ' + valgt.reserveNr : 'Vanlig'}</dd>
        <dt>Siste kontakt</dt><dd>{valgt.online ? 'nå' : tidspunkt(valgt.sist)}</dd><dt>Lagt til</dt><dd>{dato(valgt.lagtTil)}</dd>
        <dt>Hjem</dt><dd><button class="vh-knapp liten" onClick={() => k.gå('hjem', valgt.sted)}>{valgt.stedNavn}</button></dd>
        <dt>Eier</dt><dd>{valgt.eier && <button style="all:unset;cursor:pointer" onClick={() => k.gå('brukere', valgt.eier)}><Person epost={valgt.eier} /></button>}</dd>
      </dl>
      <button class="vh-knapp liten" style="align-self:flex-start" onClick={() => k.gå('logg', 'enhet:' + valgt.id)}>Hendelser for enheten</button>
    </Panel>}
  </>);
}

// ===================================================== Tjenester og servere =====================================================
const diskTekst = (s: Server) => { const d = s.helse?.disk || []; if (!d.length) return null; const v = d.reduce((m, x) => (x.brukt / x.total > m.brukt / m.total ? x : m)); return { pst: Math.round((v.brukt / v.total) * 100), navn: v.navn }; };
export function TjenesterSide({ k }: { k: Ktx }) {
  const [liste, feil, last] = useData(() => A.servere());
  const ka = kanEndre(k);
  const kobleFra = async (x: Server) => {
    if (await bekreft({ tittel: 'Koble fra ' + x.navn + '?', tekst: 'Serveren mister koblingen til Skjold Cloud, «Logg inn med Skjold» og Skjold-adressen. Eieren må koble den til på nytt med en kode.', knapp: 'Koble fra', farlig: true, skrivNavn: x.navn }))
      await gjor(() => A.kobleFra(x.id), 'Serveren er koblet fra', () => { last(); k.gå('tjenester'); });
  };
  const typer = useMemo(() => [...new Set((liste || []).map((x) => x.type))].sort(), [liste]);
  const kol: Kolonne<Server>[] = [
    { id: 'navn', navn: 'Tjeneste', vis: (x) => <span><b>{x.navn}</b><br /><span class="vh-liten">{x.type}</span></span>, sort: (x) => x.navn },
    { id: 'status', navn: 'Status', vis: (x) => (x.status === 'oppe' ? <Status t="ok">Oppe</Status> : x.status === 'stille' ? <Status t="feil">Svarer ikke</Status> : <Status>Ukjent</Status>), sort: (x) => ({ stille: 0, ukjent: 1, oppe: 2 })[x.status] },
    { id: 'versjon', navn: 'Versjon', vis: (x) => <span class="mono">{x.versjon || '–'}{x.oppdatering?.siste_versjon && x.oppdatering.siste_versjon !== x.versjon ? <> <Status t="info">{x.oppdatering.siste_versjon} finnes</Status></> : null}</span>, sort: (x) => x.versjon },
    { id: 'eier', navn: 'Eier', vis: (x) => x.eier, sort: (x) => x.eier },
    { id: 'disk', navn: 'Disk', vis: (x) => { const d = diskTekst(x); return d ? <Status t={d.pst >= 95 ? 'feil' : d.pst >= 90 ? 'adv' : 'noytral'}>{d.pst} % · {d.navn}</Status> : <span class="vh-liten">–</span>; }, sort: (x) => diskTekst(x)?.pst ?? -1 },
    { id: 'backup', navn: 'Siste backup', vis: (x) => (x.helse ? siden(x.helse.backup_sist) : '–'), sort: (x) => x.helse?.backup_sist || 0, skjult: true },
    { id: 'adresse', navn: 'Adresse', vis: (x) => x.adresse || <span class="vh-liten">Bare hjemme</span>, mono: true, sort: (x) => x.adresse },
    { id: 'sist', navn: 'Siste kontakt', vis: (x) => siden(x.sist), sort: (x) => x.sist || 0 },
  ];
  const valgt = k.id && liste ? liste.find((x) => x.id === k.id) : null;
  return (<>
    <Sidetopp tittel="Tjenester og servere" tekst="De selvhostede tjenestene som er koblet til Skjold Cloud (Musikk, Media, Skriv, Notat, Skjoldlab, Kalender …). En tjeneste uten hjerteslag på 10 minutter regnes som stille.">
      <button class="vh-knapp" disabled={!liste} onClick={() => lastNedCsv('skjold-servere.csv', [['Navn', 'Tjeneste', 'Versjon', 'Eier', 'Status', 'Siste kontakt', 'Adresse', 'Delt med', 'Koblet'],
        ...(liste || []).map((x) => [x.navn, x.type, x.versjon, x.eier, x.status, csvDato(x.sist), x.adresse, x.medlemmer, csvDato(x.laget)])])}><Ikon n="last" px={15} />Eksporter CSV</button>
    </Sidetopp>
    <Feil t={feil} />
    <Tabell id="tjenester" rader={liste} kolonner={kol} nokkel={(x) => x.id} sokTekst={(x) => [x.navn, x.type, x.eier, x.versjon, x.adresse].join(' ')} sokeord={k.sokeord}
      valgt={k.id} klikk={(x) => k.gå('tjenester', x.id)}
      filtre={[{ id: 'status', navn: 'Status', valg: [['oppe', 'Oppe'], ['stille', 'Svarer ikke']], test: (x, v) => x.status === v },
        { id: 'type', navn: 'Type', valg: typer.map((t) => [t, t]), test: (x, v) => x.type === v }]}
      tom={<Tom ik="tjenester" tittel="Ingen tjenester er koblet ennå">En tjeneste kobles fra innstillingene sine med en kode, eller med en koblingsnøkkel fra Skjold Cloud.</Tom>} />
    <NoklerKort k={k} />
    <ApperKort k={k} endret={last} />
    <section class="vh-kort">
      <h2><Ikon n="innstillinger" />Tjenestenes egne admin-sider</h2>
      <span class="vh-liten">Brukere, bibliotek og innstillinger inne i hver tjeneste styres fortsatt der: Skjold Drive, Bilder, Musikk og Media under Innstillinger, Skriv under Administrasjon, og Skjoldlab under Innstillinger → Konto og sikkerhet. Herfra ser du at de lever, hvilken versjon de har og hvem som eier dem.</span>
    </section>
    {valgt && <Panel lukk={() => k.gå('tjenester')} tittel={valgt.navn} under={valgt.type}
      handlinger={ka && <button class="vh-knapp fare" onClick={() => void kobleFra(valgt)}>Koble fra</button>}>
      <dl class="vh-dl">
        <dt>Status</dt><dd>{valgt.status === 'oppe' ? <Status t="ok">Oppe</Status> : valgt.status === 'stille' ? <Status t="feil">Svarer ikke</Status> : <Status>Ukjent</Status>}</dd>
        <dt>Siste kontakt</dt><dd>{tidspunkt(valgt.sist)} ({siden(valgt.sist)})</dd>
        <dt>Versjon</dt><dd class="mono">{valgt.versjon || '–'}</dd>
        {valgt.oppdatering && <><dt>Siste versjon</dt><dd class="mono">{valgt.oppdatering.siste_versjon || '–'}{valgt.oppdatering.kan_oppdatere ? ' · kan oppdateres fra Skjold Cloud' : ''}</dd></>}
        <dt>Eier</dt><dd><button style="all:unset;cursor:pointer" onClick={() => k.gå('brukere', valgt.eier)}><Person epost={valgt.eier} /></button></dd>
        <dt>Delt med</dt><dd>{valgt.medlemmer ? valgt.medlemmer + ' brukere' : 'Ingen'}</dd>
        <dt>Adresse</dt><dd class="mono">{valgt.adresse || 'Bare hjemme'}{valgt.fjerntilgang ? ' · Skjold-adresse' : ''}</dd>
        <dt>Koblet</dt><dd>{dato(valgt.laget)}</dd>
        <dt>Siste backup</dt><dd>{valgt.helse ? tidspunkt(valgt.helse.backup_sist) : 'Meldes ikke'}</dd>
      </dl>
      {(valgt.helse?.disk || []).length > 0 && <section class="vh-seksjon"><h3>Disker</h3>{valgt.helse!.disk.map((d) => { const p = Math.round((d.brukt / d.total) * 100); return (
        <div key={d.navn} style="display:flex;flex-direction:column;gap:4px"><span style="display:flex;justify-content:space-between;font-size:13px"><span>{d.navn}</span><span class="mono vh-liten">{storrelse(d.brukt)} av {storrelse(d.total)} · {p} %</span></span>
          <span class="vh-stolpe"><i style={`width:${p}%;${p >= 95 ? 'background:var(--vh-feil)' : p >= 90 ? 'background:var(--vh-adv)' : ''}`} /></span></div>); })}</section>}
      <span class="vh-liten">Serveren sender navn, versjon, adressene, diskplass og tiden for siste backup. Aldri innhold eller hemmeligheter. Lokale adresser vises ikke her.</span>
    </Panel>}
  </>);
}

function NoklerKort({ k }: { k: Ktx }) {
  const [n, feil, last] = useData(() => A.nokler());
  const trekk = async (x: Nokkel) => {
    if (await bekreft({ tittel: 'Trekke tilbake «' + x.navn + '»?', tekst: 'Servere som ikke er koblet ennå, kan ikke bruke nøkkelen. Servere som allerede er koblet, beholder koblingen.', knapp: 'Trekk tilbake', farlig: true }))
      await gjor(() => A.slettNokkel(x.id), 'Nøkkelen er trukket tilbake', last);
  };
  return (
    <section class="vh-kort"><h2><Ikon n="nokkel" />Koblingsnøkler <small>eierne lager dem i Skjold Cloud for å koble servere uten kode</small></h2>
      <Feil t={feil} />
      <Tabell id="nokler" rader={n} nokkel={(x) => x.id} sokTekst={(x) => x.navn + ' ' + x.eier} storrelse={10}
        kolonner={[{ id: 'navn', navn: 'Nøkkel', vis: (x) => <span><b>{x.navn}</b><br /><span class="vh-liten mono">slutter på …{x.slutt}</span></span>, sort: (x) => x.navn },
          { id: 'eier', navn: 'Eier', vis: (x) => <Person epost={x.eier} />, sort: (x) => x.eier },
          { id: 'laget', navn: 'Laget', vis: (x) => dato(x.laget), sort: (x) => x.laget },
          { id: 'sist', navn: 'Sist brukt', vis: (x) => (x.sist ? `${siden(x.sist)} · ${x.antall} ${x.antall === 1 ? 'gang' : 'ganger'}` : <span class="vh-liten">Aldri</span>), sort: (x) => x.sist || 0 },
          ...(kanEndre(k) ? [{ id: 'h', navn: '', vis: (x: Nokkel) => <button class="vh-knapp liten fare" onClick={(e) => { e.stopPropagation(); void trekk(x); }}>Trekk tilbake</button> }] : [])]}
        tom={<Tom ik="nokkel" tittel="Ingen koblingsnøkler">Eierne lager dem i Skjold Cloud.</Tom>} />
    </section>);
}

function ApperKort({ k, endret }: { k: Ktx; endret: () => void }) {
  const [a, feil, last] = useData(() => A.apper());
  const slett = async (x: App) => {
    if (await bekreft({ tittel: 'Slette appen «' + x.navn + '»?', tekst: 'Brukerne kan ikke lenger logge inn i appen med Skjold. Eieren må registrere den på nytt.', knapp: 'Slett appen', farlig: true, skrivNavn: x.navn }))
      await gjor(() => A.slettApp(x.id), 'Appen er slettet', last);
  };
  const kobleFra = async (x: App) => {
    if (await bekreft({ tittel: 'Koble fra ' + x.navn + '?', tekst: 'Appen hører til en koblet server. Serveren mister koblingen til Skjold Cloud, og eieren må koble den til på nytt.', knapp: 'Koble fra', farlig: true, skrivNavn: x.navn }))
      await gjor(() => A.kobleFra(x.server), 'Serveren er koblet fra', () => { last(); endret(); });
  };
  const vert = (u: string) => { try { return new URL(u).host; } catch { return u; } };
  return (
    <section class="vh-kort"><h2><Ikon n="person" />Apper med «Logg inn med Skjold» <small>alle OIDC-klientene, for alle kontoer. Hemmelighetene vises aldri</small></h2>
      <Feil t={feil} />
      <Tabell id="apper" rader={a} nokkel={(x) => x.id} sokTekst={(x) => [x.navn, x.eier, ...x.redirects].join(' ')} storrelse={10}
        kolonner={[{ id: 'navn', navn: 'App', vis: (x) => <span><b>{x.navn}</b><br /><span class="vh-liten">{x.server ? 'Koblet server' : 'Egen app'}</span></span>, sort: (x) => x.navn },
          { id: 'eier', navn: 'Eier', vis: (x) => <Person epost={x.eier} />, sort: (x) => x.eier },
          { id: 'adresse', navn: 'Adresse', vis: (x) => (x.redirects[0] ? vert(x.redirects[0]) : '–'), mono: true },
          { id: 'brukere', navn: 'Brukere', vis: (x) => x.brukere, sort: (x) => x.brukere },
          { id: 'laget', navn: 'Laget', vis: (x) => dato(x.opprettet), sort: (x) => x.opprettet },
          ...(kanEndre(k) ? [{ id: 'h', navn: '', vis: (x: App) => <button class="vh-knapp liten fare" onClick={(e) => { e.stopPropagation(); void (x.server ? kobleFra(x) : slett(x)); }}>{x.server ? 'Koble fra' : 'Slett'}</button> }] : [])]}
        tom={<Tom ik="person" tittel="Ingen apper ennå">Ingen apper bruker «Logg inn med Skjold» ennå.</Tom>} />
    </section>);
}

// ===================================================== Sikkerhet =====================================================
export function SikkerhetSide({ k }: { k: Ktx }) {
  const [s, feil, last] = useData(() => A.sikkerhet());
  const [vern, , lastVern] = useData(() => A.vern());
  const dekning = s && s.kontoer ? Math.round((s.medTotrinn / s.kontoer) * 100) : 0;
  return (<>
    <Sidetopp tittel="Sikkerhet" tekst="Totrinn-dekning, sperrede kontoer, mislykkede innlogginger og aktive «logg inn som»-økter." />
    <Feil t={feil} />
    <div class="vh-rutenett">
      <section class="vh-kort vh-s4"><h2><Ikon n="nokkel" />Totrinn-dekning</h2>
        {!s ? <Laster rader={3} /> : <><span style="font-size:30px;font-weight:600">{dekning} %</span><span class="vh-stolpe"><i style={`width:${dekning}%`} /></span>
          <span class="vh-liten">{s.medTotrinn} av {s.kontoer} kontoer har passkey eller kodeapp.</span></>}</section>
      <section class="vh-kort vh-s4"><h2><Ikon n="varsel" />Mislykkede innlogginger</h2>
        {!s ? <Laster rader={3} /> : <><span style="font-size:30px;font-weight:600">{s.mislykket.antall24t}</span><span class="vh-liten">siste døgn · {s.mislykket.antall7d} siste 7 dager (feil kode, avvist passkey, sperret konto)</span></>}</section>
      <section class="vh-kort vh-s4"><h2><Ikon n="person" />«Logg inn som» nå</h2>
        {!s ? <Laster rader={3} /> : s.somAktive.length ? <div class="vh-liste">{s.somAktive.map((x) => <div key={x.admin + x.epost}><span class="f">{x.admin} <span class="vh-liten">som</span> {x.epost}<br /><span class="vh-liten">startet {siden(x.start)} · utløper {tidspunkt(x.utloper)}</span></span><Status t="gull">Aktiv</Status></div>)}</div>
          : <span class="vh-liten">Ingen aktive økter. En økt varer høyst én time, og alt som gjøres loggføres hos brukeren.</span>}</section>
    </div>
    <section class="vh-kort"><h2><Ikon n="sikkerhet" />Roller uten totrinn <small>tjenesteeiere, administratorer og support bør alltid ha totrinn</small></h2>
      {!s ? <Laster /> : s.rollerUtenTotrinn.length ? <div class="vh-liste">{s.rollerUtenTotrinn.map((x) => <div key={x.epost}><span class="f"><Person epost={x.epost} under={'sist sett ' + siden(x.sist)} /></span>{rolleMerke(x.rolle)}<Status t="adv">Totrinn av</Status>
        <button class="vh-knapp liten" onClick={() => k.gå('brukere', x.epost)}>Åpne</button></div>)}</div> : <div class="vh-varsel ok"><span class="ik"><Ikon n="ok" /></span><span class="f">Alle med admin-rolle har totrinn.</span></div>}</section>
    <section class="vh-kort"><h2><Ikon n="brukere" />Mislykkede innlogginger per konto <small>siste 7 dager</small></h2>
      <Tabell id="mislykket" rader={s ? s.mislykket.perKonto : null} nokkel={(x) => x.epost} sokTekst={(x) => x.epost + ' ' + (x.ip || '') + ' ' + (x.sted || '')} klikk={(x) => k.gå('brukere', x.epost)} storrelse={10}
        kolonner={[{ id: 'epost', navn: 'Konto', vis: (x) => <Person epost={x.epost} />, sort: (x) => x.epost },
          { id: 'antall', navn: 'Forsøk', vis: (x) => <Status t={x.antall >= 10 ? 'feil' : x.antall >= 3 ? 'adv' : 'noytral'}>{String(x.antall)}</Status>, sort: (x) => x.antall },
          { id: 'sperret', navn: 'Mens sperret', vis: (x) => x.sperret || '–', sort: (x) => x.sperret },
          { id: 'sist', navn: 'Siste', vis: (x) => siden(x.sist), sort: (x) => x.sist },
          { id: 'hvor', navn: 'Fra', vis: (x) => [x.sted, x.ip].filter(Boolean).join(' · ') || '–', mono: true }]}
        tom={<Tom ik="ok" tittel="Ingen mislykkede innlogginger">Ingen feil koder eller sperrede forsøk de siste 7 dagene.</Tom>} /></section>
    <section class="vh-kort"><h2><Ikon n="nokkel" />Vernet <small>IP-er og kontoer med mange feil på kort tid låses en stund</small></h2>
      {!vern ? <Laster /> : vern.length ? <div class="vh-liste">{vern.map((x) => <div key={x.nokkel}>
        <Ikon n={x.type === 'konto' ? 'person' : 'verden'} px={16} /><span class="f"><b class={x.type === 'ip' ? 'mono' : ''}>{x.type === 'konto' ? x.hvem : 'IP ' + x.hvem + '…'}</b><br />
          <span class="vh-liten">{x.laast ? `låst til ${tidspunkt(x.laas)}${(x.runde || 0) > 1 ? ' · ' + x.runde + '. gang' : ''}` : 'sist ' + siden(x.sist)}</span></span>
        {x.laast ? <Status t="feil">Låst</Status> : <Status>{x.n + ' feil'}</Status>}
        {kanEndre(k) && <button class="vh-knapp liten" onClick={() => void gjor(() => A.opphevVern(x.nokkel), (x.laast ? 'Låsen er opphevet' : 'Tellingen er nullstilt'), lastVern)}>{x.laast ? 'Opphev' : 'Nullstill'}</button>}</div>)}</div>
        : <div class="vh-varsel ok"><span class="ik"><Ikon n="ok" /></span><span class="f">Vernet har ingen låser og ingen tellinger akkurat nå.</span></div>}
    </section>
    <section class="vh-kort"><h2><Ikon n="sikkerhet" />Sperrede kontoer</h2>
      {!s ? <Laster /> : s.sperrede.length ? <div class="vh-liste">{s.sperrede.map((x) => <div key={x.epost}><span class="f"><Person epost={x.epost} under={'sist sett ' + siden(x.sist)} /></span><Status t="feil">Sperret</Status>
        {kanEndre(k) && <button class="vh-knapp liten" onClick={() => void bekreft({ tittel: 'Oppheve sperringen?', tekst: x.epost + ' kan logge inn igjen med en gang.', knapp: 'Opphev sperring' }).then((ja): unknown => ja && gjor(() => A.endreKonto(x.epost, { sperret: false }), 'Sperringen er opphevet', last))}>Opphev</button>}</div>)}</div>
        : <span class="vh-liten">Ingen kontoer er sperret.</span>}</section>
  </>);
}

// ===================================================== Hendelseslogg =====================================================
export function LoggSide({ k }: { k: Ktx }) {
  // k.id kan være «epost:…», «enhet:…» eller «sted:…» (fra lenkene i panelene)
  // «fra:NO|Oslo» viser hendelsene fra et sted (Innlogginger i verden), «type:nytt_land» én hendelsestype
  const start = useMemo(() => {
    const [t, ...r] = (k.id || '').split(':'); const v = r.join(':'), [land, ...by] = t === 'fra' ? v.split('|') : [''];
    return { epost: t === 'epost' ? v : '', enhet: t === 'enhet' ? v : '', sted: t === 'sted' ? v : '', type: t === 'type' ? v : '', land: land || '', by: by.join('|') };
  }, [k.id]);
  const [q, setQ] = useState(k.sokeord), [type, setType] = useState(start.type), [epost, setEpost] = useState(start.epost);
  const [rader, setRader] = useState<Hendelse[] | null>(null), [neste, setNeste] = useState<number | null>(null), [feil, setFeil] = useState(''), [live, setLive] = useState(false);
  const [valgt, setValgt] = useState<Hendelse | null>(null);
  const filter = { q: q.trim(), type, epost: epost.trim().toLowerCase(), ...(start.enhet ? { enhet: start.enhet } : {}), ...(start.sted ? { sted: start.sted } : {}), ...(start.land ? { land: start.land, by: start.by } : {}) };
  const hent = async (mer = false) => {
    try {
      const r = await A.logg({ ...filter, limit: 200, for: mer ? neste : undefined });
      setRader(mer ? [...(rader || []), ...r.hendelser] : r.hendelser); setNeste(r.neste); setFeil('');
    } catch (e) { setFeil((e as Error).message); setRader([]); }
  };
  useEffect(() => { setRader(null); const t = setTimeout(() => void hent(), 250); return () => clearTimeout(t); }, [q, type, epost, start.enhet, start.sted, start.land, start.by]);
  useEffect(() => { if (!live) return; const t = setInterval(() => void hent(), 10000); return () => clearInterval(t); }, [live, q, type, epost]);
  const kol: Kolonne<Hendelse>[] = [
    { id: 't', navn: 'Tid', vis: (x) => tidspunkt(x.t), mono: true, sort: (x) => x.t, bredde: '150px' },
    { id: 'type', navn: 'Hendelse', vis: (x) => <Status t={typeTone(x.type)}>{typeNavn(x.type)}</Status>, sort: (x) => typeNavn(x.type) },
    { id: 'epost', navn: 'Konto', vis: (x) => x.epost || '–', sort: (x) => x.epost || '' },
    { id: 'av', navn: 'Utført av', vis: (x) => (x.av ? <Status t="gull">{x.av}</Status> : '–'), sort: (x) => x.av || '' },
    { id: 'tekst', navn: 'Detaljer', vis: (x) => x.tekst || '–' },
    { id: 'hjem', navn: 'Hjem', vis: (x) => x.sted || '–', mono: true, skjult: true },
    { id: 'enhet', navn: 'Enhet', vis: (x) => x.enhet || '–', mono: true, skjult: true },
    { id: 'fra', navn: 'Fra', vis: (x) => [[x.by, x.land].filter(Boolean).join(', '), x.ip].filter(Boolean).join(' · ') || '–', skjult: true },
  ];
  return (<>
    <Sidetopp tittel="Hendelseslogg" tekst="Revisjonsloggen: hvem gjorde hva, når og hvorfra. Alle handlinger i Administrasjon står med «Utført av». De siste 20 000 hendelsene beholdes.">
      <button class="vh-knapp" disabled={!rader} onClick={() => lastNedCsv('skjold-logg.csv', [['Tid', 'Hendelse', 'Type', 'Konto', 'Tekst', 'Hjem', 'Enhet', 'Utført av', 'By', 'Land', 'IP'],
        ...(rader || []).map((h) => [csvDato(h.t), typeNavn(h.type), h.type, h.epost, h.tekst, h.sted, h.enhet, h.av, h.by, h.land, h.ip])])}><Ikon n="last" px={15} />Eksporter CSV</button>
      <button class={'vh-knapp' + (live ? ' prim' : '')} aria-pressed={live} onClick={() => setLive(!live)}><Ikon n="oppdater" px={15} />{live ? 'Live (hvert 10. s)' : 'Live av'}</button>
    </Sidetopp>
    <Feil t={feil} />
    {start.land && <div class="vh-banner gull"><Ikon n="sted" />Viser bare hendelser fra {start.by ? start.by + ', ' : ''}{landNavn(start.land)}.<button class="vh-knapp liten" onClick={() => k.gå('verden')}>Til kartet</button><button class="vh-knapp liten" onClick={() => k.gå('logg')}>Vis alt</button></div>}
    {(start.enhet || start.sted) && <div class="vh-banner gull">Viser bare {start.enhet ? 'enheten ' + start.enhet : 'hjemmet ' + start.sted}.<button class="vh-knapp liten" onClick={() => k.gå('logg')}>Vis alt</button></div>}
    <Tabell id="logg" rader={rader} kolonner={kol} nokkel={(x) => String(x.seq)} klikk={setValgt} valgt={valgt ? String(valgt.seq) : null} storrelse={50}
      ekstra={<>
        <input class="vh-felt" type="search" value={q} onInput={(e) => setQ(e.currentTarget.value)} placeholder="Søk i loggen (IP, tekst, by …)" aria-label="Søk i loggen" />
        <input class="vh-felt" type="search" value={epost} onInput={(e) => setEpost(e.currentTarget.value)} placeholder="Konto (e-post)" aria-label="Konto" style="max-width:220px" />
        <select class="vh-felt" value={type} onChange={(e) => setType(e.currentTarget.value)} aria-label="Hendelsestype">
          <option value="">Alle typer</option>
          <option value={HENDELSESTYPER.filter((t) => t.startsWith('admin_') || t === 'vedlikehold' || t.startsWith('som_')).join(',')}>Bare admin-handlinger</option>
          <option value="innlogging,oidc_innlogging,bekreftet,bekreft_feil,sperret_forsok,nytt_land">Innlogging og bekreftelse</option>
          {HENDELSESTYPER.map((t) => <option key={t} value={t}>{typeNavn(t)}</option>)}
        </select></>}
      tom={<Tom ik="logg" tittel="Ingen hendelser">Ingen hendelser passer med søket.</Tom>} />
    {neste !== null && rader && <button class="vh-knapp" style="align-self:center" onClick={() => void hent(true)}>Hent eldre hendelser</button>}
    {valgt && <Panel lukk={() => setValgt(null)} tittel={typeNavn(valgt.type)} under={tidspunkt(valgt.t)}>
      <dl class="vh-dl">
        <dt>Type</dt><dd class="mono">{valgt.type}</dd>
        {valgt.epost && <><dt>Konto</dt><dd><button class="vh-knapp liten" onClick={() => k.gå('brukere', valgt.epost)}>{valgt.epost}</button></dd></>}
        {valgt.av && <><dt>Utført av</dt><dd><button class="vh-knapp liten" onClick={() => k.gå('brukere', valgt.av)}>{valgt.av}</button></dd></>}
        {valgt.sted && <><dt>Hjem</dt><dd><button class="vh-knapp liten" onClick={() => k.gå('hjem', valgt.sted)}>{valgt.sted}</button></dd></>}
        {valgt.enhet && <><dt>Enhet</dt><dd class="mono">{valgt.enhet}</dd></>}
        {valgt.tekst && <><dt>Detaljer</dt><dd>{valgt.tekst}</dd></>}
        {(valgt.by || valgt.land) && <><dt>Sted</dt><dd>{[valgt.by, valgt.land].filter(Boolean).join(', ')}</dd></>}
        {valgt.ip && <><dt>IP-adresse</dt><dd class="mono">{valgt.ip}</dd></>}
        <dt>Nummer</dt><dd class="mono">{valgt.seq}</dd>
      </dl>
    </Panel>}
  </>);
}

// ===================================================== Vedlikehold =====================================================
export function VedlikeholdSide({ k }: { k: Ktx }) {
  const [o, feil, last] = useData(() => A.oversikt());
  const [st] = useData(() => A.statistikk());
  const [melding, setMelding] = useState(''), [timer, setTimer] = useState('1');
  const v = o?.vedlikehold;
  const sett = async (aktiv: boolean) => {
    if (aktiv && !(await bekreft({ tittel: 'Slå på vedlikehold?', tekst: 'Alle unntatt administratorene får en melding med nedtelling i stedet for Skjold-hjem og Skjold Cloud. Enhetene virker lokalt som før.', knapp: 'Slå på vedlikehold', farlig: true, skrivNavn: 'VEDLIKEHOLD' }))) return;
    await gjor(() => A.vedlikehold({ aktiv, melding: melding.trim(), til: aktiv && Number(timer) ? naa() + Number(timer) * 3600 : 0 }), aktiv ? 'Vedlikehold er på' : 'Vedlikehold er av', last);
  };
  const perType = st ? Object.entries(st.perType).sort((a, b) => b[1] - a[1]) : null;
  return (<>
    <Sidetopp tittel="Vedlikehold" tekst="Sett Skjold Cloud i vedlikehold under oppgraderinger. Brukerne ser en melding med nedtelling, og administratorene kommer fortsatt inn." />
    <Feil t={feil} /><LesBanner k={k} />
    <div class="vh-rutenett">
      <section class="vh-kort vh-s7"><h2><Ikon n="vedlikehold" />Vedlikeholdsmodus {v && (v.aktiv ? <Status t="adv">På</Status> : <Status t="ok">Av</Status>)}</h2>
        {!o ? <Laster /> : v?.aktiv ? <>
          <dl class="vh-dl"><dt>Melding</dt><dd>{v.melding || '–'}</dd><dt>Slått på</dt><dd>{tidspunkt(v.fra)}{v.av ? ' av ' + v.av : ''}</dd><dt>Ferdig</dt><dd>{v.til ? tidspunkt(v.til) : 'Ikke satt'}</dd></dl>
          {kanEndre(k) && <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button class="vh-knapp" onClick={() => void gjor(() => A.vedlikehold({ aktiv: true, melding: v.melding || '', til: Math.max(v.til || naa(), naa()) + 900 }), 'Forlenget med 15 minutter', last)}>+15 min</button>
            <button class="vh-knapp prim" onClick={() => void sett(false)}>Slå av vedlikehold</button></div>}
        </> : <>
          <label style="display:flex;flex-direction:column;gap:6px"><span class="vh-liten">Melding til brukerne (valgfri)</span>
            <textarea class="vh-felt" rows={2} value={melding} onInput={(e) => setMelding(e.currentTarget.value)} placeholder="For eksempel «Vi oppgraderer Skjold Cloud»" disabled={!kanEndre(k)} /></label>
          <label style="display:flex;flex-direction:column;gap:6px;max-width:260px"><span class="vh-liten">Forventet varighet</span>
            <select class="vh-felt" value={timer} onChange={(e) => setTimer(e.currentTarget.value)} disabled={!kanEndre(k)}>
              <option value="0.5">30 minutter</option><option value="1">1 time</option><option value="2">2 timer</option><option value="6">6 timer</option><option value="0">Ikke satt</option></select></label>
          {kanEndre(k) && <button class="vh-knapp fare prim" style="align-self:flex-start" onClick={() => void sett(true)}>Slå på vedlikehold</button>}
        </>}
      </section>
      <section class="vh-kort vh-s5"><h2><Ikon n="oppdater" />Register</h2>
        <span class="vh-liten">Hjem som ble laget før registeret fantes, eller som mangler i oversikten, hentes inn fra kontoene. Det skjer av seg selv hvert 5. minutt.</span>
        <button class="vh-knapp" style="align-self:flex-start" onClick={() => void gjor(() => A.oversikt(true), 'Hjemmene er synket')}><Ikon n="oppdater" px={15} />Synk hjem nå</button>
        <dl class="vh-dl"><dt>Hendelser lagret</dt><dd>{st ? st.totalt.toLocaleString('nb-NO') : '–'}</dd><dt>Kontoer</dt><dd>{o?.kontoer ?? '–'}</dd><dt>Hjem</dt><dd>{o?.steder ?? '–'}</dd></dl>
      </section>
    </div>
    <section class="vh-kort"><h2><Ikon n="logg" />Hendelser siste døgn per type</h2>
      {!perType ? <Laster /> : perType.length ? <div class="vh-liste">{perType.map(([t, n]) => <div key={t}><span class="f"><Status t={typeTone(t)}>{typeNavn(t)}</Status></span><span class="mono">{n}</span></div>)}</div> : <span class="vh-liten">Ingen hendelser siste døgn.</span>}</section>
  </>);
}

// ===================================================== Innstillinger =====================================================
export function InnstillingerSide({ k, tema, settTema }: { k: Ktx; tema: string; settTema: (t: string) => void }) {
  const [r, feil, last] = useData<Roller>(() => A.roller());
  const [o] = useData(() => A.oversikt());
  const [ny, setNy] = useState(''), [nyRolle, setNyRolle] = useState('support');
  const gi = async () => {
    const e = ny.trim().toLowerCase();
    if (await bekreft({ tittel: 'Gi ' + ROLLENAVN[nyRolle as Rolle] + '-rollen?', tekst: nyRolle === 'admin' ? `${e} kan se og endre alt i Administrasjon, unntatt roller og «logg inn som».` : `${e} kan se alt i Administrasjon, men ikke endre noe.`, knapp: 'Gi rollen', farlig: nyRolle === 'admin' }))
      await gjor(() => A.endreKonto(e, { rolle: nyRolle }), 'Rollen er gitt', () => { setNy(''); last(); });
  };
  return (<>
    <Sidetopp tittel="Innstillinger" tekst="Roller og administratorer, og hvordan Administrasjon ser ut for deg." />
    <Feil t={feil} />
    <section class="vh-kort"><h2><Ikon n="brukere" />Roller og administratorer</h2>
      <div class="vh-rutenett">{(['eier', 'admin', 'support'] as Rolle[]).map((x) => (
        <div key={x} class="vh-s4" style="display:flex;flex-direction:column;gap:4px;padding:12px 14px;border-radius:12px;background:var(--vh-flate2)">{rolleMerke(x)}<span class="vh-liten">{
          x === 'eier' ? 'Alt, også roller og «logg inn som». Settes i OWNER_EMAILS på serveren og kan ikke sperres.' : x === 'admin' ? 'Ser og endrer brukere, hjem, enheter og vedlikehold. Kan ikke gi roller.' : 'Ser alt, men kan ikke endre noe. For brukerstøtte.'}</span></div>))}</div>
      <Tabell id="roller" rader={r ? r.roller : null} nokkel={(x) => x.epost} klikk={(x) => k.gå('brukere', x.epost)} storrelse={10}
        kolonner={[{ id: 'epost', navn: 'Konto', vis: (x) => <Person epost={x.epost} />, sort: (x) => x.epost },
          { id: 'rolle', navn: 'Rolle', vis: (x) => rolleMerke(x.rolle), sort: (x) => x.rolle },
          { id: 'tofa', navn: 'Totrinn', vis: (x) => (x.tofa ? <Status t="ok">På</Status> : <Status t="adv">Av</Status>), sort: (x) => (x.tofa ? 1 : 0) },
          { id: 'sist', navn: 'Sist sett', vis: (x) => siden(x.sist), sort: (x) => x.sist || 0 }]} />
      {r?.kanEndre ? <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
        <input class="vh-felt" style="flex:1;min-width:200px" type="email" value={ny} onInput={(e) => setNy(e.currentTarget.value)} placeholder="epost@eksempel.no" aria-label="E-post" />
        <select class="vh-felt" value={nyRolle} onChange={(e) => setNyRolle(e.currentTarget.value)} aria-label="Rolle"><option value="support">Support (bare lese)</option><option value="admin">Administrator</option></select>
        <button class="vh-knapp prim" disabled={!/^\S+@\S+\.\S+$/.test(ny)} onClick={() => void gi()}>Gi rolle</button>
        <span class="vh-liten" style="flex-basis:100%">Kontoen må ha logget inn minst én gang. Endre eller fjern en rolle fra brukerens detaljpanel.</span>
      </div> : r && <span class="vh-liten">Bare tjenesteeieren kan gi og ta roller.</span>}
    </section>
    <div class="vh-rutenett">
      <section class="vh-kort vh-s6"><h2><Ikon n="sol" />Utseende</h2>
        <div class="vh-segment" role="group" aria-label="Tema">{[['auto', 'Auto'], ['mork', 'Mørkt'], ['lys', 'Lyst']].map(([v, n]) => <button key={v} aria-pressed={tema === v} onClick={() => settTema(v!)}>{n}</button>)}</div>
        <span class="vh-liten">Auto følger innstillingen på enheten. Valget lagres i denne nettleseren.</span></section>
      <section class="vh-kort vh-s6"><h2><Ikon n="info" />Om tjenesten</h2>
        <dl class="vh-dl"><dt>Du er</dt><dd>{k.meg} {rolleMerke(k.rolle)}</dd><dt>Tjenesteeiere</dt><dd>{o ? o.tjenesteeiere.join(', ') || '–' : '–'}</dd>
          <dt>Innlogging</dt><dd>{o ? (o.access ? 'Cloudflare Access + Skjold-økt med totrinn' : 'Utviklingsmodus (uten Access)') : '–'}</dd></dl></section>
    </div>
  </>);
}
