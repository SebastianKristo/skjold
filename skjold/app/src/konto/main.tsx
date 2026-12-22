// Skjold-konto (hjem.skjold-lab.com/konto): som en Google-konto for Skjold – personlig info, sikkerhet med
// totrinnsbekreftelse, hjem og deling, og data og personvern. Innloggingen er Cloudflare Access (e-post-kode eller Google);
// totrinnsbekreftelsen er et ekstra steg med kodeapp (TOTP) og reservekoder. API: /api/hjem/konto (skjold/sky).
import { Fragment, render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { Enhetskode } from './enhetskode';
import { qrMatrix } from '../lib/qr';
import './konto.css';
import { kall, S, melding, nyBekreftelse, visMelding } from './felles';
import { Aktivitet, Avatar, BildeKutt, GodkjennHer, GodkjennVarsel, Okter, PasskeyRad, harWebauthn, loggInnMedNokkel, nyBekreftelseDialog, registrerNokkel, type Nokkel } from './nye';
import { Felt, IK, Ik, Kort, Logo as Flis, Pille, Prikkmeny, Rad, Sidehode, Status, Statuser, Statuskort, Tabell, Td, Tr, spor } from './ui';
import { KunngjoringBanner, VedlikeholdBanner, type Kunngjoring, type Vedlikehold } from '../lib/vedlikehold';
import { Apper } from './cloud';
import { CloudDashbord } from './dashbord';
import { SendEpost } from './post';
import { KontoOppsett } from './oppsett';
import { GoogleKalender } from './google';
import { Personer } from './personer';
import { PassordKort } from './passord';
import { FamilieKort, FamilieSide, hentFamilie, type Familie } from './familie';
import { MineTjenester } from './tjenester';
import { VarslerSide } from './varsler';
import { StatusSide } from './status';

// Viktige endringer (passord, totrinn, passkeys …) ber om ny bekreftelse når økten ikke er bekreftet de siste ti minuttene.
nyBekreftelse.spor = nyBekreftelseDialog;

interface Meg { epost: string; valhalla: boolean; eier: boolean; adminRolle?: 'eier' | 'admin' | 'support' | null; tofa: boolean; tofaOk: boolean; vedlikehold?: Vedlikehold | null; kunngjoring?: Kunngjoring | null; som?: { admin: string; utloper: number } }
interface Sted { id: string; navn: string; rolle: 'eier' | 'medlem'; enheter: number; online: number; medlemmer?: string[]; egen?: boolean; familie?: boolean }
interface UtenHjemEnhet { id: string; navn: string; produkt: string; rom?: string; online: boolean; lagtTil?: number }
const PRODUKT: Record<string, string> = { s1: 'Skjold S1', node: 'Skjold Node', core: 'Skjold Core', touch: 'Skjold Touch' };

/** «Uten hjem»: enhetene på kontoen som ikke er i et hjem. Hver står med sitt eget navn og kan flyttes til et hjem. */
function UtenHjem({ egen, steder, endret }: { egen: Sted; steder: Sted[]; endret: () => void }) {
  const [l, setL] = useState<UtenHjemEnhet[] | null>(null), [opptatt, setOpptatt] = useState('');
  const last = async () => { try { setL((await kall<{ enheter: UtenHjemEnhet[] }>('GET', '/api/hjem/uten-hjem')).enheter || []); } catch { setL([]); } };
  useEffect(() => { void last(); }, [egen.id, egen.enheter]);
  const flytt = async (e: UtenHjemEnhet, til: Sted) => {
    setOpptatt(e.id);
    try { await kall('POST', `/api/hjem/steder/${encodeURIComponent(egen.id)}/enheter/${encodeURIComponent(e.id)}/flytt`, { til: til.id }); visMelding(e.navn + ' er flyttet til ' + til.navn); await last(); endret(); }
    catch (x) { visMelding((x as { status?: number }).status === 409 ? e.navn + ' er ikke på nett. Slå den på og prøv igjen.' : (x as Error).message); }
    finally { setOpptatt(''); }
  };
  if (!l?.length) return null;
  return (
    <Kort tittel="Uten hjem" antall={l.length} hjelp="Enheter som er satt opp med kontoen din, men ikke lagt i et hjem. Bare du ser dem, og de deles aldri.">
      {l.map((e) => (
        <Rad key={e.id} ikon={<Flis d={IK.eske} tone="demp" />} tittel={e.navn} status={<Status pa={e.online} tekst={e.online ? 'PÅ NETT' : 'AV'} tone={e.online ? 'gronn' : 'demp'} />}
          linje={(PRODUKT[e.produkt] || 'Skjold') + (e.rom && e.rom !== e.navn ? ' · ' + e.rom : '')}>
          {steder.length ? <Prikkmeny tittel="Flytt til hjem" av={!!opptatt} valg={[{ tekst: 'Flytt til hjem', overskrift: true }, ...steder.map((h) => ({ tekst: h.navn, gjor: () => void flytt(e, h) }))]} />
            : <span style={S.liten}>Lag et hjem først</span>}
        </Rad>))}
    </Kort>);
}
interface Konto { epost: string; navn: string; bilde: string; opprettet: number; varselInnlogging?: boolean; tofa: { aktiv: boolean; kodeapp: boolean; reservekoderIgjen: number; passkeys: Nokkel[] }; steder: { id: string; navn: string }[]; sync: { del: string; storrelse: number; endret: number }[]; passkeyRot?: string | null }

const qs = new URLSearchParams(location.search);
// Roten av Skjold-hjem (/) er Skjold Cloud-dashbordet. Fjernstyringen av høyttalerne ligger på /lyd/. Gamle lenker til
// enhets-appen på roten (#sanglek-spiller) sendes dit; Workeren tar seg av ?snarvei=, ?host=, ?kiosk og ?app.
const paRoten = location.pathname === '/' || location.pathname === '/index.html';
if (paRoten && location.hash.startsWith('#sanglek')) location.replace('/lyd/' + location.search + location.hash);
const dato = (t: number) => (t ? new Date(t * 1000).toLocaleDateString('nb-NO', { day: 'numeric', month: 'long', year: 'numeric' }) : '–');
function Logo({ k = 1 }: { k?: number }) {
  return <span style={`display:flex;gap:${3.3 * k}px;align-items:flex-start;height:${28 * k}px`}>{[14.7, 22, 28, 22, 14.7].map((h, i) => <i key={i} style={`width:${4.5 * k}px;height:${h * k}px;border-radius:${2.3 * k}px;background:${i === 2 ? 'var(--gull2)' : 'var(--tekst)'}`} />)}</span>;
}
function Qr({ tekst, px = 190 }: { tekst: string; px?: number }) {
  let m: boolean[][]; try { m = qrMatrix(tekst); } catch { return null; }
  const n = m.length, q = 3, d: string[] = [];
  m.forEach((r, y) => r.forEach((on, x) => { if (on) d.push(`M${x + q} ${y + q}h1v1h-1z`); }));
  return <svg width={px} height={px} viewBox={`0 0 ${n + 2 * q} ${n + 2 * q}`} shape-rendering="crispEdges" style="background:#fff;border-radius:14px;display:block"><path d={d.join('')} fill="#0b0b0c" /></svg>;
}
function Melding({ t }: { t: string }) { return t ? <div style="position:fixed;left:50%;bottom:28px;transform:translateX(-50%);background:#1c1c1e;border:1px solid var(--kant);padding:12px 18px;border-radius:12px;font-size:14px;z-index:20">{t}</div> : null; }

/** Totrinnsbekreftelse kreves på denne enheten: passkey/sikkerhetsnøkkel, godkjenning fra en innlogget enhet, eller kode. */
function Bekreft({ ferdig, v }: { ferdig: () => void; v?: Vedlikehold | null }) {
  const [kode, setKode] = useState(''), [feil, setFeil] = useState(''), [opptatt, setOpptatt] = useState(false), [modus, setModus] = useState<'valg' | 'kode' | 'annen'>('valg');
  const send = async () => { setOpptatt(true); setFeil(''); try { await kall('POST', '/api/hjem/konto/2fa/bekreft', { kode }); ferdig(); } catch (e) { setFeil((e as Error).message); } setOpptatt(false); };
  const nokkel = async () => { setOpptatt(true); setFeil(''); try { await loggInnMedNokkel(); ferdig(); } catch (e) { const n = (e as Error).name; setFeil(n === 'NotAllowedError' ? 'Avbrutt – prøv igjen eller velg en annen måte' : (e as Error).message); } setOpptatt(false); };
  const [reserve, setReserve] = useState(false);
  useEffect(() => {
    const vis = window.visualViewport;
    function tilpass() {
      if (!vis) return;
      document.documentElement.style.setProperty('--tastatur', Math.max(0, innerHeight - vis.height) + 'px');
      if (document.activeElement?.id === 'bekreftkode') document.activeElement.scrollIntoView({ block: 'nearest' });
    }
    vis?.addEventListener('resize', tilpass);
    return () => { vis?.removeEventListener('resize', tilpass); document.documentElement.style.removeProperty('--tastatur'); };
  }, []);
  const bytt = (m: typeof modus) => { setKode(''); setFeil(''); setReserve(false); setModus(m); };
  const Valg = ({ t, u, ik, gjor }: { t: string; u: string; ik: string; gjor: () => void }) => (
    <button disabled={opptatt} onClick={gjor}>
      <svg aria-hidden="true" viewBox="0 0 24 24"><path d={ik} /></svg>
      <span><b>{t}</b><small>{u}</small></span>
      <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M9 5l7 7-7 7" /></svg>
    </button>);
  return (
    <main class="bekreft">
      <link rel="stylesheet" href="/api/inn/bekreft.css" />
      <div class="merke"><Logo />SKJOLD</div>
      <article>
        {v?.aktiv && <VedlikeholdBanner v={v} />}
        <h1>{modus === 'annen' ? 'Godkjenn på en annen enhet' : modus === 'kode' ? reserve ? 'Bruk en reservekode' : 'Skriv inn koden' : 'Bekreft at det er deg'}</h1>
        {modus === 'valg' && <>
          <p>Vi kjenner ikke igjen denne enheten. Velg hvordan du vil bekrefte innloggingen.</p>
          <div class="valg">
          {harWebauthn() && <Valg t="Passkey eller sikkerhetsnøkkel" u="Bruk Face ID, fingeravtrykk eller sikkerhetsnøkkel" ik="M15 7a4 4 0 1 1-3.9 4.9L4 19v2h3v-2h2v-2h2l1.1-1.1A4 4 0 0 1 15 7z" gjor={() => void nokkel()} />}
          <Valg t="Godkjenn fra en annen enhet" u="Åpne Skjold Musikk eller en innlogget nettleser" ik="M8 3h8a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM11 18h2" gjor={() => bytt('annen')} />
          <Valg t="Kode fra kodeappen" u="Eller en av reservekodene" ik="M5 4h14v16H5zM9 9h6M9 13h6M9 17h3" gjor={() => bytt('kode')} />
          </div>
        </>}
        {modus === 'annen' && <GodkjennHer ferdig={ferdig} avbryt={() => bytt('valg')} />}
        {modus === 'kode' && <>
          <p>{reserve ? 'Bruk en av kodene du lagret da du slo på totrinnsbekreftelse.' : 'Åpne kodeappen og finn den sekssifrede koden for Skjold.'}</p>
          <form onSubmit={e => { e.preventDefault(); if (!opptatt && kode.trim().length >= 6) void send(); }}>
            <label for="bekreftkode">{reserve ? 'Reservekode' : 'Kode fra kodeappen'}</label>
            <input id="bekreftkode" key={String(reserve)} value={kode} onInput={e => setKode(e.currentTarget.value)}
              autoFocus inputMode={reserve ? 'text' : 'numeric'} autoComplete="one-time-code" placeholder={reserve ? '' : '000 000'} />
            <button disabled={opptatt || kode.trim().length < 6} class="hoved">{opptatt ? 'Sjekker …' : 'Bekreft'}</button>
            <button type="button" disabled={opptatt} onClick={() => { setReserve(!reserve); setFeil(''); setKode(''); }}>{reserve ? 'Bruk kodeappen' : 'Bruk en reservekode'}</button>
            <button type="button" class="tilbake" onClick={() => bytt('valg')}>Andre måter</button>
          </form>
        </>}
        {feil && <span role="alert" class="feil">{feil}</span>}
        {modus === 'valg' && <details class="hjelp"><summary>Får du ikke logget inn?</summary>Kontakt Skjold Lab for hjelp med å tilbakestille totrinnsbekreftelsen. Skjold virker fortsatt lokalt hjemme.</details>}
      </article>
    </main>);
}

function Sikkerhet({ k, last }: { k: Konto; last: () => void }) {
  const [oppsett, setOppsett] = useState<{ hemmelighet: string; uri: string } | null>(null);
  const [kode, setKode] = useState(''), [koder, setKoder] = useState<string[] | null>(null), [av, setAv] = useState<'av' | 'nye' | null>(null);
  const start = async () => { try { setOppsett(await kall('POST', '/api/hjem/konto/2fa/start', {})); setKode(''); } catch (e) { visMelding((e as Error).message); } };
  const aktiver = async () => { try { const r = await kall<{ reservekoder: string[] }>('POST', '/api/hjem/konto/2fa/aktiver', { kode }); setKoder(r.reservekoder); setOppsett(null); setKode(''); last(); } catch (e) { visMelding((e as Error).message); } };
  const medKode = async () => {
    try {
      if (av === 'av') { await kall('POST', '/api/hjem/konto/2fa/av', { kode }); visMelding('Totrinnsbekreftelse er slått av'); }
      else { const r = await kall<{ reservekoder: string[] }>('POST', '/api/hjem/konto/2fa/nye-koder', { kode }); setKoder(r.reservekoder); }
      setAv(null); setKode(''); last();
    } catch (e) { visMelding((e as Error).message); }
  };
  const varsel = k.varselInnlogging !== false;
  const kodePanel = (<>
    {oppsett && <div class="inn" style="display:grid;grid-template-columns:auto minmax(0,1fr);gap:20px;align-items:center;padding:16px;border-radius:16px;background:var(--flate);border:1px solid var(--kant)">
      <Qr tekst={oppsett.uri} px={160} />
      <div style="display:flex;flex-direction:column;gap:10px;min-width:0">
        <b>1. Skann koden med kodeappen</b>
        <span style={S.liten}>Google Authenticator, 1Password, Bitwarden … Eller skriv inn nøkkelen:<br /><span class="mono" style="color:var(--tekst);word-break:break-all">{oppsett.hemmelighet.replace(/(.{4})/g, '$1 ').trim()}</span></span>
        <b>2. Skriv koden appen viser</b>
        <div style="display:flex;gap:8px;flex-wrap:wrap"><input value={kode} onInput={(e) => setKode(e.currentTarget.value)} onKeyDown={(e) => { if (e.key === 'Enter') void aktiver(); }} inputMode="numeric" placeholder="123456" class="k-felt mono" style="max-width:150px;letter-spacing:.15em" /><button onClick={() => void aktiver()} disabled={kode.replace(/\D/g, '').length !== 6} class="k-knapp gull">Slå på</button><button onClick={() => setOppsett(null)} class="k-knapp">Avbryt</button></div>
      </div>
    </div>}
    {av && <div class="inn" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:14px;border-radius:14px;background:var(--flate);border:1px solid var(--kant)">
      <span style={S.liten + ';flex-basis:100%'}>{av === 'av' ? 'Skriv en kode fra kodeappen (eller en reservekode) for å slå av totrinnsbekreftelsen.' : 'Skriv en kode fra kodeappen for å lage nye reservekoder. De gamle slutter å virke.'}</span>
      <input value={kode} onInput={(e) => setKode(e.currentTarget.value)} placeholder="Kode" class="k-felt mono" style="max-width:180px" />
      <button onClick={() => void medKode()} class={av === 'av' ? 'k-knapp fare' : 'k-knapp gull'}>{av === 'av' ? 'Slå av' : 'Lag nye koder'}</button><button onClick={() => setAv(null)} class="k-knapp">Avbryt</button>
    </div>}
    {koder && <div class="inn" style="padding:16px;border-radius:16px;background:#1c170d;border:1px solid #5a4420;display:flex;flex-direction:column;gap:10px">
      <b style="color:var(--gull)">Reservekodene dine – ta vare på dem</b>
      <span style={S.liten}>Hver kode kan brukes én gang hvis du ikke har telefonen. De vises bare nå.</span>
      <div class="mono" style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px 22px;font-size:15px;letter-spacing:.06em">{koder.map((x) => <span key={x}>{x}</span>)}</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><button onClick={() => { void navigator.clipboard?.writeText(koder.join('\n')); visMelding('Kopiert'); }} class="k-knapp">Kopier</button><button onClick={() => window.print()} class="k-knapp">Skriv ut</button><button onClick={() => setKoder(null)} class="k-knapp gull">Jeg har tatt vare på dem</button></div>
    </div>}
  </>);
  const harPanel = !!(oppsett || av || koder);
  return (
    <div class="inn k-side">
      <Sidehode tittel="Sikkerhet" under="Slik logger du inn, hvor du er logget inn, og hva som har skjedd på kontoen." />
      <Statuser>
        <Statuskort etikett="Totrinn" tone={k.tofa.aktiv ? 'gronn' : 'gull'} verdi={k.tofa.aktiv ? 'På' : 'Av'} under={k.tofa.aktiv ? 'Nye enheter må bekrefte' : 'Legg til passkey eller kodeapp'} />
        <Statuskort etikett="Passkeys" verdi={k.tofa.passkeys.length} under={k.tofa.passkeys.length ? k.tofa.passkeys.map((n) => n.navn).join(' · ') : 'Ingen ennå'} />
        <Statuskort etikett="Reservekoder" tone={k.tofa.kodeapp && k.tofa.reservekoderIgjen < 3 ? 'gull' : undefined} verdi={k.tofa.kodeapp ? k.tofa.reservekoderIgjen : '–'} under={k.tofa.kodeapp ? 'igjen av 10' : 'Kodeappen er av'} />
      </Statuser>
      <div class="k-to">
        <div class="k-kol">
          <Kort tittel="Slik logger du inn" hjelp="Med totrinnsbekreftelse må nye enheter bekrefte med passkey, kode eller fra en enhet du allerede er logget inn på.">
            <PasskeyRad liste={k.tofa.passkeys} last={last} rot={k.passkeyRot} />
            <PassordKort epost={k.epost} />
            <Rad ikon={<Flis d={IK.kodeapp} tone={k.tofa.kodeapp ? 'gull' : 'demp'} />} tittel="Kodeapp og reservekoder" status={<Status pa={k.tofa.kodeapp} />}
              hjelp="En kodeapp på telefonen gir deg en sekssifret kode som andre trinn. Reservekodene bruker du hvis du mister telefonen."
              linje={k.tofa.kodeapp ? `${k.tofa.reservekoderIgjen} reservekoder igjen` : 'Sekssifret kode fra telefonen som andre trinn'} under={harPanel ? kodePanel : undefined}>
              {!k.tofa.kodeapp && !oppsett && <button onClick={() => void start()} class="k-knapp">Slå på</button>}
              {k.tofa.kodeapp && <Prikkmeny valg={[{ tekst: 'Lag nye reservekoder', gjor: () => { setAv('nye'); setKode(''); } }, { tekst: 'Slå av kodeappen', fare: true, gjor: () => { setAv('av'); setKode(''); } }]} />}
            </Rad>
            <Rad ikon={<Flis d={IK.post} tone="gull" />} tittel="E-postkode eller Google" status={<Status pa />} hjelp="Innloggingen går gjennom Cloudflare Access. Den er alltid på."
              linje={'Kode til ' + k.epost} />
            <Rad ikon={<Flis d={IK.bjelle} tone={varsel ? 'gull' : 'demp'} />} tittel="Varsel ved ny innlogging" status={<Status pa={varsel} />}
              linje={'E-post når kontoen brukes fra en ny nettleser eller telefon'}>
              <button class="k-knapp" onClick={() => void kall('PATCH', '/api/hjem/konto', { varselInnlogging: !varsel }).then(() => { visMelding(varsel ? 'Varselet er av' : 'Varselet er på'); last(); }).catch((e) => visMelding((e as Error).message))}>{varsel ? 'Slå av' : 'Slå på'}</button>
            </Rad>
          </Kort>
          <Okter />
        </div>
        <div class="k-kol"><Aktivitet /></div>
      </div>
    </div>);
}

type Tilstand = { personer: number | null; invitert: number; servere: number | null; tjenester: number | null; oppe: number | null; sjekket: number };
/** Oversikt: statuskort, «Gjør dette» og snarveier. Henter personer, servere og tjenester bare for å telle. */
function Oversikt({ k, meg, steder, gaa, velgBilde, last }: { k: Konto; meg: Meg; steder: Sted[]; gaa: (s: string) => void; velgBilde: () => void; last: () => void }) {
  const [t, setT] = useState<Tilstand>({ personer: null, invitert: 0, servere: null, tjenester: null, oppe: null, sjekket: 0 });
  useEffect(() => {
    void kall<{ personer: { invitert: unknown }[] }>('GET', '/api/hjem/konto/personer').then((r) => setT((x) => ({ ...x, personer: r.personer.length, invitert: r.personer.filter((p) => p.invitert).length }))).catch(() => setT((x) => ({ ...x, personer: 0 })));
    void kall<{ servere: unknown[] }>('GET', '/api/hjem/konto/servere').then((r) => setT((x) => ({ ...x, servere: r.servere.length }))).catch(() => setT((x) => ({ ...x, servere: 0 })));
    void kall<{ tjenester: unknown[] }>('GET', '/api/hjem/konto/tjenester').then((r) => setT((x) => ({ ...x, tjenester: r.tjenester.length }))).catch(() => setT((x) => ({ ...x, tjenester: 0 })));
    void kall<{ status: Record<string, string> }>('GET', '/api/hjem/konto/tjenester/status').then((r) => { const v = Object.values(r.status || {}); setT((x) => ({ ...x, oppe: v.filter((s) => s === 'oppe').length, sjekket: v.length })); }).catch(() => setT((x) => ({ ...x, oppe: 0 })));
  }, []);
  const [lager, setLager] = useState(false);
  const fornavn = (k.navn || k.epost.split('@')[0] || '').split(' ')[0];
  const enheter = steder.reduce((a, x) => a + (x.enheter || 0), 0), paNett = steder.reduce((a, x) => a + (x.online || 0), 0);
  const bytes = k.sync.reduce((a, x) => a + (x.storrelse || 0), 0);
  const nok = k.tofa.passkeys.length;
  const lagPasskey = () => { setLager(true); void registrerNokkel('passkey', k.passkeyRot ? 'Skjold-passkey' : 'Passkey').then(() => { visMelding('Passkeyen er laget'); last(); }).catch((e) => visMelding((e as Error).message)).finally(() => setLager(false)); };
  const gjor: [string, string, string, string, () => void][] = [
    ...(!k.navn ? [['Legg til navnet ditt', 'Vises for dem du deler hjem med', IK.person, 'Legg til', () => gaa('info')] as [string, string, string, string, () => void]] : []),
    ...(!nok && harWebauthn() ? [['Lag en passkey', 'Logg inn med Face ID, Touch ID eller PIN i alle Skjold-appene', IK.nokkel, 'Lag passkey', lagPasskey] as [string, string, string, string, () => void]] : []),
    ...(!k.tofa.aktiv ? [['Slå på totrinnsbekreftelse', 'Nye enheter må bekrefte at det er deg', IK.skjold, 'Slå på', () => gaa('sikkerhet')] as [string, string, string, string, () => void]] : []),
    ...(!steder.length ? [['Lag hjemmet ditt', 'Samle Skjold-enhetene og del dem med familien', IK.hjem, 'Lag hjem', () => gaa('deling')] as [string, string, string, string, () => void]] : []),
    ...(k.tofa.kodeapp && k.tofa.reservekoderIgjen < 3 ? [['Lag nye reservekoder', `Bare ${k.tofa.reservekoderIgjen} igjen`, IK.kodeapp, 'Lag nye', () => gaa('sikkerhet')] as [string, string, string, string, () => void]] : []),
  ];
  const snarvei: [string, string, string, string][] = [
    ['info', 'Personlig info', k.navn ? k.navn + ' · ' + k.epost : k.epost, IK.person],
    ['sikkerhet', 'Sikkerhet', (k.tofa.aktiv ? 'Totrinn på' : 'Totrinn av') + ' · ' + nok + (nok === 1 ? ' passkey' : ' passkeys'), IK.skjold],
    ['personer', 'Personer', t.personer === null ? 'Henter …' : t.personer + (t.personer === 1 ? ' person' : ' personer'), IK.personer],
    ['deling', 'Hjem', steder.length + ' hjem · ' + enheter + ' enheter', IK.hjem],
    ['familie', 'Familie', 'Del alle hjemmene automatisk', IK.familie],
    ['cloud', 'Skjold Cloud', 'Alle tjenestene dine på ett sted', IK.sky],
    ['innstillinger', 'Cloud-innstillinger', 'Servere, personer og tilgang', IK.server],
    ['apper', 'Tilkoblede apper', '«Logg inn med Skjold»', IK.apper],
    ['oppsett', 'E-post og backup', 'Koble til Finans, Drive og Bilder', IK.post],
    ['google', 'Google Kalender', 'Koble én gang, bruk i alle tjenestene', IK.kalender],
    ['data', 'Data og personvern', 'Eksport og sletting', IK.data],
  ];
  return (
    <div class="inn k-side">
      <div class="k-hode" style="align-items:center">
        <button onClick={velgBilde} title="Bytt profilbilde" style="border:none;background:none;padding:0;cursor:pointer;flex-shrink:0"><Avatar bilde={k.bilde} navn={k.navn || k.epost} px={56} /></button>
        <div style="flex:1;min-width:200px"><h1>Hei, {fornavn}</h1><p>{k.epost} · Skjold-konto siden {dato(k.opprettet)}</p></div>
      </div>
      <Statuser>
        <Statuskort onClick={() => gaa('sikkerhet')} etikett="Sikkerhet" tone={k.tofa.aktiv ? 'gronn' : 'gull'} verdi={k.tofa.aktiv ? 'Beskyttet' : 'Ikke beskyttet'} under={(nok ? nok + (nok === 1 ? ' passkey' : ' passkeys') : 'Ingen passkey') + ' · totrinn ' + (k.tofa.aktiv ? 'på' : 'av')} />
        <Statuskort onClick={() => gaa('deling')} etikett="Hjem og enheter" tone={steder.length ? (paNett ? 'gronn' : 'demp') : undefined} verdi={steder.length + ' hjem'} under={enheter + ' enheter · ' + paNett + ' på nett'} />
        <Statuskort onClick={() => gaa('personer')} etikett="Personer" verdi={t.personer === null ? '…' : t.personer} under={t.personer === null ? 'Henter …' : t.invitert ? t.invitert + ' venter på invitasjon' : t.personer ? 'Du deler med dem' : 'Du deler ikke med noen'} />
        <Statuskort onClick={() => gaa('cloud')} etikett="Tjenester" tone={t.oppe !== null && t.sjekket ? (t.oppe === t.sjekket ? 'gronn' : 'rod') : undefined} verdi={t.tjenester === null ? '…' : t.tjenester}
          under={(t.oppe === null ? 'Sjekker …' : t.sjekket ? t.oppe + ' av ' + t.sjekket + ' på nett' : 'Ingen å sjekke') + (t.servere ? ' · ' + t.servere + ' servere' : '')} />
        <Statuskort onClick={() => gaa('data')} etikett="Data i Cloud" verdi={bytes ? kb(bytes) : 'Tomt'} under={k.sync.length ? k.sync.length + ' deler · kryptert' : 'Ingenting lagret'} />
      </Statuser>
      <div class="k-to">
        <div class="k-kol">
          <Kort tittel="Gjør dette" antall={gjor.length || undefined}>
            {gjor.length ? gjor.map(([tt, u, ik, kn, f], i) => <Rad key={tt} ikon={<Flis d={ik} tone="gull" />} tittel={tt} linje={u}><button class={'k-knapp' + (i === 0 ? ' gull' : '')} disabled={lager && kn === 'Lag passkey'} onClick={f}>{kn}</button></Rad>)
              : <Rad ikon={<Flis d={IK.skjold} tone="gronn" />} tittel="Alt er i orden" status={<Status pa tekst="OK" />} linje="Kontoen er satt opp og beskyttet" />}
          </Kort>
          {meg.adminRolle && <Kort><Rad ikon={<Flis d={IK.server} tone="rod" />} tittel="Administrasjon" status={<Pille tone="gull">SKJOLD LAB</Pille>} linje="Styr tjenesten: kontoer, hjem, enheter, tjenester, drift, sikkerhet og logg"><a href="/konto/?side=admin" class="k-knapp gull">Åpne</a></Rad></Kort>}
        </div>
        <div class="k-kol">
          <Kort tittel="Kontoen">
            {snarvei.map(([id, n, u, ik]) => <Rad key={id} ikon={<Flis d={ik} tone="demp" />} tittel={n} linje={u} onClick={() => gaa(id)} />)}
          </Kort>
        </div>
      </div>
    </div>);
}

const kb = (b: number) => (b >= 1024 * 1024 ? Math.round(b / 1024 / 1024 * 10) / 10 + ' MB' : Math.round(b / 1024 * 10) / 10 + ' kB');

function App() {
  const [meg, setMeg] = useState<Meg | null>(null), [k, setK] = useState<Konto | null>(null), [alleSteder, setSteder] = useState<Sted[]>([]);
  const [familie, setFamilie] = useState<Familie | null | undefined>(undefined);
  // «Uten hjem» (egen) vises ikke som et hjem
  const steder = alleSteder.filter((x) => !x.egen), egen = alleSteder.find((x) => x.egen);
  const [feil, setFeil] = useState(''), [side, setSide] = useState(qs.get('side') || (qs.has('velkommen') ? 'velkommen' : paRoten ? 'cloud' : 'hjem'));
  const [navn, setNavn] = useState(''), [msg, setMsg] = useState(''), [nyttHjem, setNyttHjem] = useState('');
  const [endreNavn, setEndreNavn] = useState(false), [nyttApent, setNyttApent] = useState(false);
  melding.vis = (t) => { setMsg(t); setTimeout(() => setMsg(''), 3200); };
  const [vh, setVh] = useState<Vedlikehold | null>(null), [kutt, setKutt] = useState<File | null>(null);
  const last = async () => {
    try {
      const m = await kall<Meg>('GET', '/api/hjem/meg'); setMeg(m); setVh(m.vedlikehold || null);
      if (m.tofa && !m.tofaOk) return;
      if (qs.get('side') === 'admin' && m.adminRolle) return;   // Administrasjon henter sine egne data (også under vedlikehold)
      if (m.vedlikehold?.aktiv && !m.valhalla) return;
      // «Logg inn med Skjold»: tilbake til appen som ba om innlogging når økten er bekreftet
      const neste = qs.get('neste');
      if (neste && (neste.startsWith('/oauth/authorize?') || neste.startsWith('/koble') || neste.startsWith('/google/konto?'))) { location.href = neste; return; }
      const [kk, ss] = await Promise.all([kall<Konto>('GET', '/api/hjem/konto'), kall<Sted[]>('GET', '/api/hjem/steder')]);
      setK(kk); setSteder(Array.isArray(ss) ? ss : []); setNavn(kk.navn);
      void hentFamilie().then(setFamilie).catch(() => setFamilie(null));
    } catch (e) { const d = (e as { data?: { vedlikehold?: Vedlikehold } }).data; if (d?.vedlikehold) setVh(d.vedlikehold); else setFeil((e as Error).message); }
  };
  useEffect(() => { void last(); }, []);
  useEffect(() => { if (!vh?.aktiv) return; const id = setInterval(() => void last(), 30000); return () => clearInterval(id); }, [vh?.aktiv]);
  const lagreBilde = async (bilde: string) => { setKutt(null); try { await kall('PATCH', '/api/hjem/konto', { bilde }); visMelding('Profilbildet er lagret'); await last(); } catch (e) { visMelding((e as Error).message); } };
  const velgBilde = () => { const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*'; i.onchange = () => { if (i.files?.[0]) setKutt(i.files[0]); }; i.click(); };
  if (feil) return <div style="min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:20px;text-align:center"><Logo k={1.3} /><h1 style="margin:8px 0 0">Skjold-konto</h1><p style={S.liten}>{feil}</p><a href={'/inn?neste=' + encodeURIComponent(location.pathname + location.search)} class="k-knapp gull" style="display:inline-flex;align-items:center;text-decoration:none">Logg inn</a></div>;
  if (meg?.tofa && !meg.tofaOk) return <Bekreft ferdig={() => void last()} v={vh} />;
  // Administrasjon i Skjold Cloud: eget oppsett, lastes bare for dem med en admin-rolle
  if (side === 'admin' && meg && !(meg.tofa && !meg.tofaOk)) return (<>
    {meg.adminRolle ? <AdminLaster meg={meg} /> : <IngenTilgangLaster />}
    <GodkjennVarsel /><Melding t={msg} /></>);
  if (vh?.aktiv && !k) return <div style="min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;padding:20px"><Logo k={1.3} /><div style="max-width:560px;width:100%"><VedlikeholdBanner v={vh} /></div></div>;
  if (!meg || !k) return <div style="min-height:100vh;display:flex;align-items:center;justify-content:center"><Logo k={1.3} /></div>;
  if (side === 'koble-enhet' && !meg.som) return <Enhetskode steder={steder} epost={k.epost} />;
  // Skjold Cloud: egen side med fliser (konto, hjem, apper, tjenester, administrasjon)
  // Ett dashbord, både på roten (/) og på /konto/?side=cloud: tjenester, servere (deling, tilgang for Skjold Backup,
  // Stack per bolig, ny adresse), Skjold-hjem med familie og «Uten hjem».
  // «Innstillinger» (side=innstillinger) er innstillingsvisningen i samme side: servere, personer og tilgang, boliger og nøkler.
  if (side === 'cloud' || side === 'innstillinger') return (<>
    <CloudDashbord konto={k} steder={steder} familie={familie} utenHjem={egen?.enheter ?? 0} admin={!!meg.adminRolle} tilKonto={(s) => setSide(s)} start={side === 'innstillinger'} />
    <GodkjennVarsel /><Melding t={msg} /></>);
  const fornavn = (k.navn || k.epost.split('@')[0] || '').split(' ')[0];
  // Venstremenyen i grupper. Tom gruppe-tittel gir bare en skillelinje.
  const MENY: [string, [string, string, string][]][] = [
    ['Konto', [['hjem', 'Oversikt', 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z'], ['info', 'Personlig info', IK.person], ['sikkerhet', 'Sikkerhet', IK.skjold]]],
    ['Deling', [['personer', 'Personer', IK.personer], ['familie', 'Familie', IK.familie], ['deling', 'Hjem', IK.hjem]]],
    ['Tjenester', [['tjenester', 'Mine tjenester', IK.server], ['status', 'Status', 'M3 12h4l3-8 4 16 3-8h4'], ['varsler', 'Varsler', IK.bjelle], ['cloud', 'Skjold Cloud', IK.sky], ['innstillinger', 'Cloud-innstillinger', 'M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0M14 4v4M8 10v4M16 16v4'], ['apper', 'Tilkoblede apper', IK.apper], ['oppsett', 'E-post og backup', IK.post], ['google', 'Google Kalender', IK.kalender]]],
    ['', [['data', 'Data og personvern', IK.data], ...(meg.eier && !meg.som ? [['post', 'Send e-post', IK.post] as [string, string, string]] : [])]],
  ];
  const aktiv = side === 'inviter' ? 'personer' : side;
  const lagHjem = async () => { try { await kall('POST', '/api/hjem/steder', { navn: nyttHjem.trim() || 'Hjem' }); setNyttHjem(''); visMelding('Hjemmet er laget'); setNyttApent(false); await last(); } catch (e) { visMelding((e as Error).message); } };
  let innhold;
  const invitert = qs.has('invitert');
  if (side === 'velkommen' && invitert) innhold = (
    <div class="inn" style="display:flex;flex-direction:column;gap:18px">
      <div style={S.kort + ';background:linear-gradient(135deg,#1c170d,#141415 60%);border-color:#3a2e17;padding:30px'}>
        <span class="mono" style="font-size:11px;letter-spacing:.18em;color:var(--gull)">VELKOMMEN TIL SKJOLD</span>
        <h1 style="margin:0;font-size:30px;letter-spacing:-.01em">Du er inne{fornavn ? ', ' + fornavn : ''}</h1>
        <p style={S.liten + ';font-size:14px'}>Gjør de to stegene under, så logger du inn med Face ID, Touch ID eller PIN i alle Skjold-appene.</p>
      </div>
      {[['1', 'Hva heter du?', <div style="display:flex;gap:8px"><input value={navn} onInput={(e) => setNavn(e.currentTarget.value)} placeholder="Navnet ditt" style={S.felt} /><button onClick={() => void kall('PATCH', '/api/hjem/konto', { navn }).then(() => { visMelding('Lagret'); void last(); })} class="k-knapp gull">Lagre</button></div>, !!k.navn],
        ['2', 'Lag passkeyen din', k.tofa.passkeys.length ? <span style={S.liten}>Passkeyen er laget. Den virker i alle Skjold-tjenestene.</span> : <><span style={S.liten}>Uten passkey kommer du ikke inn igjen etter 30 dager. Den lagres i iCloud-nøkkelringen, Google Passordbehandling eller passordbehandleren din.</span><button onClick={() => void registrerNokkel('passkey', 'Passkey').then(() => { visMelding('Passkeyen er laget'); void last(); }).catch((e) => visMelding((e as Error).message))} class="k-knapp gull" style="align-self:flex-start">Lag passkey</button></>, k.tofa.passkeys.length > 0]].map(([n, t, c, ok]) => (
        <div key={String(n)} style={S.kort + ';flex-direction:row;gap:16px;align-items:flex-start'}>
          <span style={`width:34px;height:34px;flex-shrink:0;border-radius:17px;display:flex;align-items:center;justify-content:center;font-weight:700;${ok ? 'background:var(--gronn);color:#0b0b0c' : 'background:#1c170d;border:1px solid #5a4420;color:var(--gull)'}`}>{ok ? '✓' : n}</span>
          <span style="display:flex;flex-direction:column;gap:10px;flex:1;min-width:0"><b style="font-size:16px">{t}</b>{c}</span>
        </div>))}
      <div style={S.kort}><span style={S.liten}>Har du ikke en telefon eller PC med passkey? Lag brukernavn og passord i stedet.</span><PassordKort epost={k.epost} /></div>
      <div style="display:flex;gap:10px"><button onClick={() => setSide('cloud')} class="k-knapp gull">Se tjenestene mine</button></div>
    </div>);
  else if (side === 'velkommen') innhold = (
    <div class="inn" style="display:flex;flex-direction:column;gap:18px">
      <div style={S.kort + ';background:linear-gradient(135deg,#1c170d,#141415 60%);border-color:#3a2e17;padding:30px'}>
        <span class="mono" style="font-size:11px;letter-spacing:.18em;color:var(--gull)">VELKOMMEN TIL SKJOLD</span>
        <h1 style="margin:0;font-size:30px;letter-spacing:-.01em">Kontoen din er klar{fornavn ? ', ' + fornavn : ''}</h1>
        <p style={S.liten + ';font-size:14px'}>Med en Skjold-konto når du enhetene dine hjemmefra, deler hjemmet med familien og tar vare på favoritter og innstillinger i Skjold Cloud.</p>
      </div>
      {[['1', 'Hva heter du?', <div style="display:flex;gap:8px"><input value={navn} onInput={(e) => setNavn(e.currentTarget.value)} placeholder="Navnet ditt" style={S.felt} /><button onClick={() => void kall('PATCH', '/api/hjem/konto', { navn }).then(() => { visMelding('Lagret'); void last(); })} class="k-knapp gull">Lagre</button></div>, !!k.navn],
        ['2', 'Lag hjemmet ditt', steder.length ? <span style={S.liten}>Du har {steder.length} hjem: {steder.map((x) => x.navn).join(', ')}</span> : <div style="display:flex;gap:8px"><input value={nyttHjem} onInput={(e) => setNyttHjem(e.currentTarget.value)} placeholder="For eksempel Hjemme" style={S.felt} /><button onClick={() => void lagHjem()} class="k-knapp gull">Lag</button></div>, steder.length > 0],
        ['3', 'Koble til Skjold-enheten', <span style={S.liten}>Sett opp enheten i Skjold-appen. Logg inn der, så velger du hjemmet og enheten kobles til av seg selv. Nye enheter på samme nett blir med av seg selv.</span>, steder.some((x) => x.enheter > 0)],
        ['4', 'Slå på totrinnsbekreftelse (passkey eller kodeapp)', <button onClick={() => setSide('sikkerhet')} class="k-knapp" style="align-self:flex-start">Gå til Sikkerhet</button>, k.tofa.aktiv]].map(([n, t, c, ok]) => (
        <div key={String(n)} style={S.kort + ';flex-direction:row;gap:16px;align-items:flex-start'}>
          <span style={`width:34px;height:34px;flex-shrink:0;border-radius:17px;display:flex;align-items:center;justify-content:center;font-weight:700;${ok ? 'background:var(--gronn);color:#0b0b0c' : 'background:#1c170d;border:1px solid #5a4420;color:var(--gull)'}`}>{ok ? '✓' : n}</span>
          <span style="display:flex;flex-direction:column;gap:10px;flex:1;min-width:0"><b style="font-size:16px">{t}</b>{c}</span>
        </div>))}
      <div style="display:flex;gap:10px"><button onClick={() => setSide('hjem')} class="k-knapp gull">Ferdig</button>{qs.get('fra') && <a href={/^\/(?!\/)/.test(qs.get('fra') || '') ? String(qs.get('fra')) : '/lyd/'} class="k-knapp" style="display:inline-flex;align-items:center;text-decoration:none">Tilbake til Skjold</a>}</div>
    </div>);
  else if (side === 'info') innhold = (
    <div class="inn k-side">
      <Sidehode tittel="Personlig info" under="Navnet og bildet vises for dem du deler hjem med, og i Skjold-appene." />
      <Kort>
        <Felt etikett="Profilbilde" handl={<><button onClick={velgBilde} class="k-knapp">{k.bilde ? 'Bytt' : 'Velg bilde'}</button>{k.bilde && <Prikkmeny valg={[{ tekst: 'Fjern bildet', fare: true, gjor: () => void lagreBilde('') }]} />}</>}>
          <Avatar bilde={k.bilde} navn={k.navn || k.epost} px={48} /></Felt>
        <Felt etikett="Navn" handl={endreNavn ? <><button disabled={navn === k.navn} onClick={() => void kall('PATCH', '/api/hjem/konto', { navn }).then(() => { visMelding('Lagret'); setEndreNavn(false); void last(); })} class="k-knapp gull">Lagre</button><button class="k-knapp" onClick={() => { setNavn(k.navn); setEndreNavn(false); }}>Avbryt</button></>
          : <button class="k-knapp" onClick={() => setEndreNavn(true)}>Endre</button>}>
          {endreNavn ? <input value={navn} autoFocus onInput={(e) => setNavn(e.currentTarget.value)} placeholder="Navnet ditt" class="k-felt" style="max-width:320px" /> : k.navn || <span style="color:var(--demp)">Ikke satt</span>}</Felt>
        <Felt etikett="E-post" handl={<Pille>INNLOGGING</Pille>}><span style="overflow:hidden;text-overflow:ellipsis">{k.epost}</span></Felt>
        <Felt etikett="Konto opprettet">{dato(k.opprettet)}</Felt>
      </Kort>
    </div>);
  else if (side === 'sikkerhet') innhold = <Sikkerhet k={k} last={() => void last()} />;
  else if (side === 'apper') innhold = <Apper />;
  else if (side === 'tjenester') innhold = <MineTjenester />;
  else if (side === 'status') innhold = <StatusSide />;
  else if (side === 'varsler') innhold = <VarslerSide />;
  else if (side === 'oppsett') innhold = <KontoOppsett />;
  else if (side === 'google') innhold = <GoogleKalender />;
  else if (side === 'personer' || side === 'inviter') innhold = <Personer start={side === 'inviter'} />;
  else if (side === 'post' && meg.eier) innhold = <SendEpost />;
  else if (side === 'familie') innhold = <FamilieSide meg={k.epost} gaa={setSide} endret={() => { void last(); }} />;
  else if (side === 'deling') {
    const enheter = steder.reduce((a, x) => a + (x.enheter || 0), 0), paNett = steder.reduce((a, x) => a + (x.online || 0), 0);
    const delt = steder.reduce((a, x) => a + Math.max(0, (x.medlemmer?.length ?? 1) - 1), 0);
    innhold = (
      <div class="inn k-side">
        <Sidehode tittel="Hjem" under="Hjemmene du eier eller er medlem av, med Skjold-enhetene i dem." />
        <Statuser>
          <Statuskort etikett="Hjem" verdi={steder.length} under={steder.filter((x) => x.rolle === 'eier').length + ' eier du'} />
          <Statuskort etikett="Enheter" verdi={enheter} under="Skjold-enheter i alt" />
          <Statuskort etikett="På nett" tone={enheter ? (paNett ? 'gronn' : 'rod') : undefined} verdi={paNett} under={enheter ? `av ${enheter} enheter` : 'Ingen enheter ennå'} maler={enheter ? paNett / enheter : undefined} />
          <Statuskort etikett="Delt med" verdi={delt} under={delt === 1 ? 'person' : 'personer'} onClick={() => setSide('personer')} />
        </Statuser>
        <FamilieKort f={familie} gaa={() => setSide('familie')} />
        <Kort tittel="Hjem" antall={steder.length}
          handl={<><button onClick={() => setSide('inviter')} class="k-knapp">Inviter person</button><button onClick={() => setNyttApent(!nyttApent)} class="k-knapp gull">+ Lag hjem</button></>}>
          {nyttApent && <div class="inn" style="display:flex;gap:8px;padding:4px 0 12px;flex-wrap:wrap"><input value={nyttHjem} autoFocus onInput={(e) => setNyttHjem(e.currentTarget.value)} onKeyDown={(e) => { if (e.key === 'Enter') void lagHjem(); }} placeholder="Navn, f.eks. Hytta" class="k-felt" style="max-width:300px;flex:1" /><button onClick={() => void lagHjem()} class="k-knapp gull">Lag</button><button onClick={() => setNyttApent(false)} class="k-knapp">Avbryt</button></div>}
          <Tabell kol={['Hjem', 'Enheter', 'På nett', 'Delt med', '']} mal="minmax(0,1.6fr) 90px 110px 100px 80px" tom="Ingen hjem ennå. Trykk «Lag hjem» for å begynne.">
            {steder.map((x) => <Tr key={x.id}>
              <Td kl="hoved"><Flis d={IK.hjem} tone={x.online ? 'gull' : 'demp'} /><span class="k-navn"><b>{x.navn}</b><span>{x.rolle === 'eier' ? 'Du eier' : x.familie ? 'Via familien' : 'Medlem'}</span></span></Td>
              <Td e="Enheter" kl="mono">{x.enheter}</Td>
              <Td e="På nett"><Status pa={x.online > 0} tone={x.enheter ? (x.online ? 'gronn' : 'rod') : 'demp'} tekst={x.online + ' PÅ NETT'} /></Td>
              <Td e="Delt med" kl="mono">{Math.max(0, (x.medlemmer?.length ?? 1) - 1)}</Td>
              <Td kl="slutt"><a href={'/lyd/?sted=' + encodeURIComponent(x.id)} class="k-knapp liten">Åpne</a></Td>
            </Tr>)}
          </Tabell>
          <span class="k-fot">Nye enheter legges i et hjem når du setter dem opp i Skjold-appen. Del et hjem i appen («Del hjemmet»), eller lag en familie, så deles alle hjemmene automatisk.</span>
        </Kort>
        {egen && <UtenHjem egen={egen} steder={steder} endret={() => void last()} />}
      </div>);
  }
  else if (side === 'data') {
    const bytes = k.sync.reduce((a, x) => a + (x.storrelse || 0), 0);
    const lastNed = () => {
      // Kopi av det kontosiden allerede har hentet (profil, hjem og hva som ligger i Skjold Cloud). Innholdet i Cloud er kryptert og ligger på enhetene.
      const data = { epost: k.epost, navn: k.navn, opprettet: k.opprettet ? new Date(k.opprettet * 1000).toISOString() : null, totrinn: k.tofa.aktiv, passkeys: k.tofa.passkeys.map((n) => ({ navn: n.navn, type: n.type, opprettet: new Date(n.opprettet * 1000).toISOString() })), hjem: steder.map((x) => ({ navn: x.navn, rolle: x.rolle, enheter: x.enheter })), skjoldCloud: k.sync };
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })); a.download = 'skjold-konto.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    };
    innhold = (
      <div class="inn k-side">
        <Sidehode tittel="Data og personvern" under="Skjold lagrer så lite som mulig. Favoritter og innstillinger i Skjold Cloud er ende-til-ende-kryptert – bare enhetene dine kan lese dem." />
        <Kort tittel="Lagret i Skjold Cloud" antall={k.sync.length} handl={<span class="k-antall">{kb(bytes)}</span>}>
          {k.sync.length ? k.sync.map((x) => <Rad key={x.del} ikon={<Flis d={IK.sky} tone="demp" />} tittel={x.del.charAt(0).toUpperCase() + x.del.slice(1)} status={<Pille>KRYPTERT</Pille>} linje={kb(x.storrelse) + ' · endret ' + dato(x.endret)} />)
            : <Rad ikon={<Flis d={IK.sky} tone="demp" />} tittel="Ingenting lagret ennå" linje="Enhetene lagrer favoritter og innstillinger her når du bruker dem" />}
        </Kort>
        <Kort tittel="Last ned">
          <Rad ikon={<Flis d={IK.last} tone="gull" />} tittel="Kopi av kontoen" linje="Profil, passkeys, hjem og hva som ligger i Skjold Cloud, som JSON"><button class="k-knapp" onClick={lastNed}>Last ned</button></Rad>
        </Kort>
        <Kort tittel="Farlig sone" fare>
          <Rad ikon={<Flis d={IK.soppel} tone="rod" />} tittel="Slett alt i Skjold Cloud" linje="Enhetene beholder sin egen kopi">
            <button disabled={!k.sync.length} onClick={() => { if (confirm('Slette alt i Skjold Cloud? Enhetene beholder sin egen kopi.')) void kall('DELETE', '/api/hjem/sync').then(() => { visMelding('Slettet'); void last(); }); }} class="k-knapp fare">Slett</button></Rad>
          <Rad ikon={<Flis d={IK.skjold} tone="rod" />} tittel="Slett Skjold-kontoen" hjelp="Du fjernes fra hjemmene du er medlem av, og dataene i Skjold Cloud slettes. Eier du et hjem, må du overføre eierskapet eller slette hjemmet først. Enhetene virker videre lokalt." linje="Kan ikke angres. Enhetene virker videre lokalt">
            <button onClick={async () => { if (await spor({ tittel: 'Slette kontoen?', tekst: 'Alt på kontoen slettes for godt. Skriv SLETT for å bekrefte.', plass: 'SLETT', krav: 'SLETT', knapp: 'Slett kontoen', fare: true }) !== null) void kall('DELETE', '/api/hjem/konto').then(() => { visMelding('Kontoen er slettet'); setTimeout(() => { location.href = '/'; }, 1200); }).catch((e) => visMelding((e as Error).message)); }} class="k-knapp fare fylt">Slett kontoen</button></Rad>
        </Kort>
      </div>);
  }
  else innhold = <Oversikt k={k} meg={meg} steder={steder} gaa={setSide} velgBilde={velgBilde} last={() => void last()} />;
  return (
    <div style="min-height:100vh">
      <header class="k-topp" style="display:flex;align-items:center;gap:14px;padding:16px 24px;border-bottom:1px solid var(--kant)">
        <a href="/" style="display:flex;align-items:center;gap:12px;text-decoration:none;color:var(--tekst)"><Logo /><span style="font-size:18px;font-weight:600">Skjold-konto</span></a>
        <div style="flex:1" />
        <span class="k-epost" style="font-size:13px;color:var(--demp)">{k.epost}</span>
        <Avatar bilde={k.bilde} navn={k.navn || k.epost} />
      </header>
      <div class="oppsett" style="display:grid;grid-template-columns:230px minmax(0,1fr);gap:28px;max-width:1320px;margin:0 auto;padding:24px 24px 60px">
        <nav class="meny" aria-label="Kontomeny" style="display:flex;flex-direction:column;gap:2px;position:sticky;top:20px;align-self:start">
          {MENY.map(([g, punkter]) => <Fragment key={g || 'annet'}>
            {g ? <span class="meny-g">{g}</span> : <span class="meny-g" aria-hidden="true" style="padding:10px 0 0;margin:0 18px 8px;border-bottom:1px solid var(--kant)" />}
            {punkter.map(([id, n, ik]) => <button key={id} onClick={() => setSide(id)} class={'meny-k' + (aktiv === id ? ' pa' : '')} aria-current={aktiv === id ? 'page' : undefined}><Ik d={ik} />{n}</button>)}
          </Fragment>)}
        </nav>
        <main style="display:flex;flex-direction:column;gap:18px;min-width:0">
          {meg.som && <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:12px 16px;border-radius:14px;background:linear-gradient(90deg,#3a2a0c,#1c170d);border:1px solid #5a4420;font-size:13.5px"><b>Skjold Lab-støtte: du ser kontoen til {meg.epost}</b><span style={S.liten}>Sikkerhetsinnstillingene kan ikke endres herfra.</span><button onClick={() => void fetch('/api/valhalla/som', { method: 'DELETE', credentials: 'include' }).then(() => { location.href = '/konto/?side=admin'; })} class="k-knapp gull" style="margin-left:auto">Avslutt</button></div>}
          {side === 'hjem' && qs.get('fra') === 'app' && !meg.som &&
            <a class="k-knapp gull" href="/konto?side=koble-enhet">Legg til enhet med kode</a>}
          {vh?.aktiv && <VedlikeholdBanner v={vh} />}{!vh?.aktiv && <KunngjoringBanner k={meg.kunngjoring} />}{innhold}</main>
      </div>
      <GodkjennVarsel />
      {kutt && <BildeKutt fil={kutt} ferdig={(u) => void lagreBilde(u)} avbryt={() => setKutt(null)} />}
      <Melding t={msg} />
    </div>);
}

/** Administrasjon lastes først når den åpnes, så kontosiden er like rask for alle andre. */
type AdminModul = typeof import('./admin/index');
function AdminLaster({ meg }: { meg: Meg }) {
  const [m, setM] = useState<AdminModul | null>(null), [profil, setProfil] = useState<{ navn: string; bilde: string } | null>(null);
  useEffect(() => { void import('./admin/index').then(setM); void kall<{ navn: string; bilde: string }>('GET', '/api/hjem/konto').then(setProfil, () => {}); }, []);
  if (!m) return <div style="min-height:100vh;display:flex;align-items:center;justify-content:center"><Logo k={1.3} /></div>;
  return <m.Administrasjon meg={{ epost: meg.epost, navn: profil?.navn, bilde: profil?.bilde }} rolle={meg.adminRolle!} />;
}
function IngenTilgangLaster() {
  const [m, setM] = useState<AdminModul | null>(null);
  useEffect(() => { void import('./admin/index').then(setM); }, []);
  return m ? <m.IngenTilgang /> : null;
}

render(<App />, document.getElementById('konto')!);
