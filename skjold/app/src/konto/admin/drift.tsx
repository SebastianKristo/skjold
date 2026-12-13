// Drift og helse i Administrasjon: helsen til Skjold Cloud, kunngjøring, Skjold Post, Google Kalender, app-lenker,
// miljøvariabler og grenser. Flyttet fra det gamle panelet (Tjenesten og Helse). Ingen hemmeligheter kommer hit:
// Workeren sender bare «satt / ikke satt» for hemmelige verdier.
import { useEffect, useState } from 'preact/hooks';
import { A, naa, siden, tidspunkt, type AppLenker, type GoogleStatus, type Helse, type Kunngjoring } from './api';
import { Ikon, Laster, Status, bekreft } from './ui';
import { Feil, HendelseRad, LesBanner, Sidetopp, gjor, kanEndre, useData, type Ktx } from './sider';
import { visMelding } from '../felles';

const CF_INNSTILLINGER = 'https://dash.cloudflare.com/?to=/:account/workers/services/view/skjold-hjem/production/settings';
const GOOGLE_STEG: [string, string, string][] = [
  ['Slå på Google Calendar API', 'https://console.cloud.google.com/apis/library/calendar-json.googleapis.com', 'Velg eller lag et prosjekt først.'],
  ['Merkevare (samtykkeskjermen)', 'https://console.cloud.google.com/auth/branding', 'Appnavn «Skjold», støtte-e-post og logo.'],
  ['Målgruppe: «Ekstern» og publiser', 'https://console.cloud.google.com/auth/audience', 'Mens appen er i «Testing», må hver bruker legges inn som testbruker, og innloggingen utløper etter 7 dager. Publiser appen.'],
  ['Datatilgang (scopes)', 'https://console.cloud.google.com/auth/scopes', 'openid, email, calendar.events og calendar.readonly.'],
  ['Lag OAuth-klient', 'https://console.cloud.google.com/auth/clients/create', 'Type «Nettapplikasjon», med omdirigeringsadressen under.'],
];

const Ut = ({ href, children }: { href: string; children: string }) => <a href={href} target="_blank" rel="noopener noreferrer" class="vh-lenke-ut">{children} ↗</a>;

export function DriftSide({ k }: { k: Ktx }) {
  const [h, feil, last] = useData(() => A.helse());
  const [o, , lastO] = useData(() => A.oversikt());
  const [hx, setHx] = useState<Helse | null>(null);
  useEffect(() => setHx(h), [h]);
  const eier = k.rolle === 'eier';
  const sjekkCf = async () => {
    try {
      const r = await A.helse(true); setHx(r);
      visMelding(r.tunnel.cfApi?.ok ? 'Cloudflare-API-et svarer, og nøkkelen er gyldig' : 'Cloudflare-API-et: ' + (r.tunnel.cfApi?.feil || 'ukjent feil'));
    } catch (e) { visMelding((e as Error).message); }
  };
  const x = hx;
  const doOk = x ? x.durable.filter((d) => d.ok).length : 0;
  return (<>
    <Sidetopp tittel="Drift og helse" tekst="Helsen til Skjold Cloud, kunngjøringer, Skjold Post, Google Kalender, app-lenker og innstillingene i Cloudflare.">
      <button class="vh-knapp" onClick={() => { last(); lastO(); }}><Ikon n="oppdater" px={15} />Oppdater</button>
    </Sidetopp>
    <Feil t={feil} /><LesBanner k={k} />
    {x?.utvikler && <div class="vh-varsel feil"><span class="ik"><Ikon n="varsel" /></span><span class="f"><b>DEV_INSECURE er slått på.</b> Den skal aldri være satt i produksjon.</span></div>}
    {x && !x.access && !x.utvikler && <div class="vh-varsel adv"><span class="ik"><Ikon n="info" /></span><span class="f"><b>Cloudflare Access er ikke satt opp.</b> Sett ACCESS_TEAM_DOMAIN og ACCESS_AUD.</span></div>}
    <div class="vh-rutenett">
      <section class="vh-kort vh-s7"><h2><Ikon n="puls" />Helse <small>{x ? 'sjekket ' + siden(x.worker.tid) : ''}</small></h2>
        {!x ? <Laster rader={6} /> : <div class="vh-liste">
          <div><span class="f"><b>Worker</b><br /><span class="vh-liten">{x.worker.versjon ? `Versjon ${(x.worker.versjon.tag || x.worker.versjon.id).slice(0, 18)}${x.worker.versjon.tid ? ' · publisert ' + new Date(x.worker.versjon.tid).toLocaleString('nb-NO', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''}` : 'Versjonen vises etter neste utrulling'}{x.worker.colo ? ' · datasenter ' + x.worker.colo : ''}</span></span><Status t="ok">Svarer</Status></div>
          <div><span class="f"><b>Durable Objects</b><br /><span class="vh-liten">{x.durable.map((d) => `${d.navn} ${d.ok ? d.ms + ' ms' : 'svarer ikke'}`).join(' · ')}</span></span><Status t={doOk === x.durable.length ? 'ok' : 'feil'}>{doOk} av {x.durable.length} svarer</Status></div>
          <div><span class="f"><b>Skjold Post</b><br /><span class="vh-liten">{x.post.aktiv ? `${x.post.sendt24t} sendt siste døgn · ${x.post.vert}:${x.post.port}` : 'Sett SMTP_BRUKER og SMTP_TOKEN for å sende e-post'}</span></span>
            {x.post.aktiv ? <Status t={x.post.feil24t ? 'feil' : 'ok'}>{x.post.feil24t ? x.post.feil24t + ' feil siste døgn' : 'Satt opp'}</Status> : <Status>Ikke satt opp</Status>}</div>
          <div><span class="f"><b>OIDC-nøkkel</b><br /><span class="vh-liten">{x.oidc.finnes ? `«Logg inn med Skjold» · ${x.oidc.alg} · nøkkel-id ${x.oidc.kid}` : x.oidc.utsteder}</span></span>{x.oidc.finnes ? <Status t="ok">Klar</Status> : <Status>Lages ved første innlogging</Status>}</div>
          <div><span class="f"><b>Fjerntilgang (tunnel)</b><br /><span class="vh-liten">{x.tunnel.pa ? `${x.tunnel.med} servere med adresse under ${x.tunnel.sone}` : 'Sett CF_API_TOKEN og CF_ACCOUNT_ID for automatisk fjerntilgang'}</span></span>
            {x.tunnel.pa ? <Status t={x.tunnel.feil ? 'adv' : 'ok'}>{x.tunnel.feil ? x.tunnel.feil + ' med feil' : 'På'}</Status> : <Status>Av</Status>}
            {x.tunnel.pa && <button class="vh-knapp liten" onClick={() => void sjekkCf()}>Sjekk API</button>}</div>
          <div><span class="f"><b>Innlogging</b><br /><span class="vh-liten">Passkeys, passord og e-postkode · totrinn per konto</span></span>{x.access ? <Status t="ok">Cloudflare Access</Status> : <Status t="adv">Uten Access</Status>}</div>
        </div>}
      </section>
      <KunngjoringKort k={k} kg={o?.kunngjoring} ferdig={lastO} />
    </div>
    <div class="vh-rutenett">
      <PostKort k={k} x={x} />
      <section class="vh-kort vh-s5"><h2><Ikon n="nokkel" />Grenser</h2>
        {!x ? <Laster /> : <dl class="vh-dl">{x.grenser.map((g) => [<dt key={g.navn + 'n'}>{g.navn}</dt>, <dd key={g.navn + 'v'}>{g.verdi}</dd>])}</dl>}</section>
    </div>
    <div class="vh-rutenett">
      <GoogleKort eier={eier} g={x?.google} ny={(g) => x && setHx({ ...x, google: g })} />
      <AppLenkerKort eier={eier} a={x?.appLenker} ny={(a) => x && setHx({ ...x, appLenker: a })} />
    </div>
    <section class="vh-kort"><h2><Ikon n="innstillinger" />Miljøvariabler i Cloudflare<a class="vh-knapp liten" style="margin-left:auto" href={CF_INNSTILLINGER} target="_blank" rel="noopener noreferrer"><Ikon n="ut" px={14} />Åpne i Cloudflare</a></h2>
      <span class="vh-liten">Hemmelige verdier vises bare som «satt» eller «ikke satt». De endres i Cloudflare, ikke her.</span>
      {!x ? <Laster rader={6} /> : <dl class="vh-dl">{x.innstillinger.map((i) => [<dt key={i.navn + 'n'} class="mono">{i.navn}</dt>,
        <dd key={i.navn + 'v'}>{i.hemmelig ? (i.satt ? <><Status t="ok">Satt</Status> <span class="vh-liten">hemmelig</span></> : <Status>Ikke satt</Status>) : i.satt ? <span class="mono">{i.verdi}</span> : <span class="vh-liten">Ikke satt</span>}</dd>])}</dl>}
    </section>
  </>);
}

function KunngjoringKort({ k, kg, ferdig }: { k: Ktx; kg?: Kunngjoring; ferdig: () => void }) {
  const aktiv = !!kg?.aktiv && (!kg.til || kg.til > naa());
  const [tekst, setTekst] = useState(''), [tone, setTone] = useState('info'), [sek, setSek] = useState('0');
  useEffect(() => { if (aktiv && kg) { setTekst(kg.tekst || ''); setTone(kg.tone || 'info'); } }, [aktiv, kg?.tekst]);
  const ka = kanEndre(k);
  return (
    <section class="vh-kort vh-s5"><h2><Ikon n="megafon" />Kunngjøring {aktiv ? <Status t="gull">Vises</Status> : null}</h2>
      <span class="vh-liten">Et banner øverst på konto-siden for alle brukere. Bruk det til planlagte endringer og nyheter.</span>
      {aktiv && kg && <div class={'vh-varsel ' + (kg.tone === 'viktig' ? 'adv' : 'ok')}><span class="ik"><Ikon n="megafon" /></span><span class="f"><b>Skjold Lab:</b> {kg.tekst}{kg.til ? <span class="vh-liten"> · til {tidspunkt(kg.til)}</span> : null}</span></div>}
      <label class="vh-etikett"><span class="vh-liten">Tekst</span>
        <input class="vh-felt" value={tekst} maxLength={300} onInput={(e) => setTekst(e.currentTarget.value)} placeholder="For eksempel: Skjold Drive får ny versjon i kveld kl. 22" disabled={!ka} /></label>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <select class="vh-felt" value={tone} onChange={(e) => setTone(e.currentTarget.value)} aria-label="Type" disabled={!ka}><option value="info">Informasjon</option><option value="viktig">Viktig</option></select>
        <select class="vh-felt" value={sek} onChange={(e) => setSek(e.currentTarget.value)} aria-label="Hvor lenge" disabled={!ka}>
          <option value="0">Til jeg fjerner den</option><option value="3600">I 1 time</option><option value="86400">I 1 døgn</option><option value="604800">I 7 dager</option></select>
      </div>
      {ka && <div style="display:flex;gap:8px">
        <button class="vh-knapp prim" disabled={!tekst.trim()} onClick={() => void gjor(() => A.kunngjoring({ aktiv: true, tekst: tekst.trim(), tone, til: Number(sek) ? naa() + Number(sek) : 0 }), 'Kunngjøringen vises nå for alle', ferdig)}>{aktiv ? 'Oppdater' : 'Publiser'}</button>
        {aktiv && <button class="vh-knapp fare" onClick={() => void gjor(() => A.kunngjoring({ aktiv: false }), 'Kunngjøringen er fjernet', () => { setTekst(''); ferdig(); })}>Fjern</button>}
      </div>}
    </section>);
}

function PostKort({ k, x }: { k: Ktx; x: Helse | null }) {
  const p = x?.post;
  const liste = p ? (p.feilede.length ? p.feilede : p.siste) : [];
  return (
    <section class="vh-kort vh-s7"><h2><Ikon n="post" />Skjold Post
      {p?.aktiv && <button class="vh-knapp liten" style="margin-left:auto" onClick={() => void gjor(() => A.postTest(), 'Testen er sendt til ' + k.meg)}><Ikon n="post" px={14} />Send test til meg</button>}</h2>
      {!p ? <Laster /> : <>
        <dl class="vh-dl">
          <dt>Status</dt><dd>{p.aktiv ? <Status t={p.feil24t ? 'feil' : 'ok'}>{p.feil24t ? p.feil24t + ' feil siste døgn' : 'Satt opp'}</Status> : <Status>Ikke satt opp</Status>}</dd>
          <dt>SMTP-server</dt><dd><span class="mono">{p.vert || '–'}:{p.port || ''}</span> <Status t={p.sikkerhet === 'av' ? 'feil' : 'noytral'}>{p.sikkerhet === 'tls' ? 'TLS' : p.sikkerhet === 'av' ? 'Ukryptert (test)' : 'STARTTLS'}</Status></dd>
          <dt>Avsendere</dt><dd class="mono">{p.avsendere.join(', ') || <span class="vh-liten">Ingen. Sett SMTP_BRUKER og SMTP_TOKEN.</span>}</dd>
          <dt>Avsendernavn</dt><dd>{p.navn || 'Skjold'}</dd>
          <dt>Sendt siste døgn</dt><dd>{p.sendt24t}</dd>
        </dl>
        <h3 class="vh-undertittel">{p.feilede.length ? 'Siste som ikke ble sendt' : 'Siste sendinger'}</h3>
        {liste.length ? <div class="vh-liste">{liste.slice(0, 6).map((h, i) => <HendelseRad key={h.seq ?? i} h={h} k={k} />)}</div> : <span class="vh-liten">Ingen e-post sendt ennå.</span>}
      </>}
    </section>);
}

function GoogleKort({ eier, g, ny }: { eier: boolean; g?: GoogleStatus; ny: (g: GoogleStatus) => void }) {
  const [id, setId] = useState(''), [secret, setSecret] = useState('');
  useEffect(() => { if (g) setId(g.id || ''); }, [g?.id]);
  const cf = g?.kilde === 'cloudflare', av = cf || !eier;
  const lagre = async () => {
    if (!/\.apps\.googleusercontent\.com$/.test(id.trim())) return visMelding('Client ID må slutte på .apps.googleusercontent.com');
    if (!secret.trim()) return visMelding('Lim inn Client Secret');
    try { ny((await A.lagreGoogle(id.trim(), secret.trim())).google); setSecret(''); visMelding('Google-klienten er lagret'); } catch (e) { visMelding((e as Error).message); }
  };
  const fjern = async () => {
    if (!(await bekreft({ tittel: 'Fjerne Google-klienten?', tekst: 'Skjoldlab og Kalender kan ikke koble til eller hente fra Google Kalender før du legger inn en klient igjen.', knapp: 'Fjern', farlig: true }))) return;
    try { ny((await A.fjernGoogle()).google); visMelding('Google-klienten er fjernet'); } catch (e) { visMelding((e as Error).message); }
  };
  return (
    <section class="vh-kort vh-s6"><h2><Ikon n="nokkel" />Google Kalender {g ? (g.klar ? <Status t="ok">Klar</Status> : <Status>Ikke satt opp</Status>) : null}</h2>
      {!g ? <Laster /> : <>
        <span class="vh-liten">Lar Skjoldlab og Skjold Kalender koble brukerne til Google Kalender med ett klikk. Én klient dekker alle brukerne, og hver bruker kobler sin egen Google-konto. {g.klar ? 'Klienten er lagt inn og i bruk.' : 'Gjør dette én gang.'}</span>
        <ol class="vh-steg">{GOOGLE_STEG.map(([t, u, hint]) => <li key={u}><Ut href={u}>{t}</Ut><br /><span class="vh-liten">{hint}</span></li>)}</ol>
        <dl class="vh-dl"><dt>Omdirigering</dt><dd><span class="mono">{g.callback}</span> <button class="vh-knapp liten" onClick={() => void navigator.clipboard?.writeText(g.callback).then(() => visMelding('Adressen er kopiert'))}>Kopier</button></dd>
          <dt>Kilde</dt><dd>{cf ? <Status>Fra Cloudflare</Status> : g.kilde === 'valhalla' ? <Status t="ok">Lagret i Skjold Cloud</Status> : <span class="vh-liten">Ingen</span>}</dd></dl>
        {g.feil && <div class="vh-varsel feil"><span class="ik"><Ikon n="varsel" /></span><span class="f">{g.feil}</span></div>}
        <label class="vh-etikett"><span class="vh-liten">Client ID</span><input class="vh-felt mono" value={id} onInput={(e) => setId(e.currentTarget.value)} placeholder="123456789-abc.apps.googleusercontent.com" maxLength={220} autoComplete="off" spellcheck={false} disabled={av} /></label>
        <label class="vh-etikett"><span class="vh-liten">Client Secret</span><input class="vh-felt mono" type="password" value={secret} onInput={(e) => setSecret(e.currentTarget.value)} placeholder={g.secret ? 'Lagret. Skriv inn på nytt for å bytte' : 'GOCSPX-…'} maxLength={200} autoComplete="new-password" spellcheck={false} disabled={av} /></label>
        <span class="vh-liten">{cf ? 'Styres av GOOGLE_CLIENT_ID og GOOGLE_CLIENT_SECRET i Cloudflare. Fjern dem der for å bruke skjemaet.' : !eier ? 'Bare tjenesteeieren kan endre klienten.' : 'Hemmeligheten lagres kryptert i Skjold Cloud og vises aldri igjen.'}</span>
        {!av && <div style="display:flex;gap:8px"><button class="vh-knapp prim" onClick={() => void lagre()}>Lagre</button>{(g.kilde === 'valhalla' || g.id) && <button class="vh-knapp fare" onClick={() => void fjern()}>Fjern</button>}</div>}
      </>}
    </section>);
}

function AppLenkerKort({ eier, a, ny }: { eier: boolean; a?: AppLenker; ny: (a: AppLenker) => void }) {
  const [f, setF] = useState({ team: '', ios: '', pass: '', pakker: '', sha: '' });
  useEffect(() => { if (a) setF({ team: a.teamId || '', ios: (a.iosApper || []).join('\n'), pass: (a.iosPassord || []).join('\n'), pakker: (a.androidPakker || []).join('\n'), sha: (a.androidSha256 || []).join('\n') }); }, [a?.t, a?.lagret]);
  const linjer = (s: string) => s.split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean);
  const lagre = async () => {
    const teamId = f.team.trim().toUpperCase(), sha = linjer(f.sha);
    if (teamId && !/^[A-Z0-9]{10}$/.test(teamId)) return visMelding('Team ID er 10 tegn, bare A–Z og 0–9');
    if (sha.some((x) => !/^([0-9A-Fa-f]{2}:){31}[0-9A-Fa-f]{2}$/.test(x) && !/^[0-9A-Fa-f]{64}$/.test(x))) return visMelding('Fingeravtrykket må være SHA-256 som AA:BB:… (32 par)');
    try { ny((await A.lagreAppLenker({ teamId, iosApper: linjer(f.ios), iosPassord: linjer(f.pass), androidPakker: linjer(f.pakker), androidSha256: sha })).appLenker); visMelding('App-lenkene er lagret'); } catch (e) { visMelding((e as Error).message); }
  };
  const fjern = async () => {
    if (!(await bekreft({ tittel: 'Tilbakestille app-lenkene?', tekst: 'Team ID og fingeravtrykk fjernes. Lenkene åpnes da i nettleseren, og siden på /l/ åpner appen med en knapp.', knapp: 'Tilbakestill', farlig: true }))) return;
    try { ny((await A.fjernAppLenker()).appLenker); visMelding('App-lenkene er tilbakestilt'); } catch (e) { visMelding((e as Error).message); }
  };
  const felt = (n: keyof typeof f, etikett: string, plass = '') => <label class="vh-etikett"><span class="vh-liten">{etikett}</span>
    <textarea class="vh-felt mono" rows={2} value={f[n]} onInput={(e) => setF({ ...f, [n]: e.currentTarget.value })} placeholder={plass} spellcheck={false} disabled={!eier} /></label>;
  return (
    <section class="vh-kort vh-s6"><h2><Ikon n="enheter" />App-lenker {a ? (a.ios && a.android ? <Status t="ok">Klar</Status> : a.ios || a.android ? <Status t="adv">Delvis</Status> : <Status>Ikke satt opp</Status>) : null}</h2>
      {!a ? <Laster /> : <>
        <span class="vh-liten">Lar QR-koder og invitasjoner (stiene /l/ og /join/) åpne Skjoldlab-appen direkte, uten nettleseren. Koblede servere får verdiene herfra.</span>
        <dl class="vh-dl"><dt>iPhone</dt><dd>{a.ios ? <Status t="ok">Klar</Status> : <Status>Mangler Team ID</Status>}</dd>
          <dt>Android</dt><dd>{a.android ? <Status t="ok">Klar</Status> : <Status>Mangler fingeravtrykk</Status>}</dd>
          {a.lagret && a.av && <><dt>Sist endret</dt><dd>{a.av} <span class="vh-liten">· {siden(a.t)}</span></dd></>}</dl>
        <label class="vh-etikett"><span class="vh-liten">Apple Team ID</span><input class="vh-felt mono" value={f.team} onInput={(e) => setF({ ...f, team: e.currentTarget.value })} placeholder="ABCDE12345" maxLength={10} autoComplete="off" spellcheck={false} disabled={!eier} /></label>
        {felt('ios', 'iOS-apper som åpner lenkene (bundle-ID, én per linje)')}
        {felt('pass', 'iOS-apper med delt passordutfylling')}
        {felt('pakker', 'Android-pakker')}
        {felt('sha', 'SHA-256 for Android-signeringen (ett per linje)', 'AA:BB:CC:…')}
        <span class="vh-liten">{eier ? 'Tom liste gir standardverdiene. Fingeravtrykket finner du i Play Console (Appintegritet). iPhone trenger også Associated Domains på app-ID-en hos Apple.' : 'Bare tjenesteeieren kan endre app-lenkene.'}</span>
        {eier && <div style="display:flex;gap:8px"><button class="vh-knapp prim" onClick={() => void lagre()}>Lagre</button>{a.lagret && <button class="vh-knapp fare" onClick={() => void fjern()}>Tilbakestill</button>}</div>}
      </>}
    </section>);
}
