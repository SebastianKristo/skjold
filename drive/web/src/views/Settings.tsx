import { bekreft } from '../components/bekreft';
import { useEffect, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { api, ApiError, type Me } from '../api';
import { bytes, when } from '../format';
import { Icon } from '../components/icons';
import { Avatar, Modal, toast } from '../components/ui';
import { Flis, InnstillingerFaner, Seksjon, TilkoblingRad, kortAdresse } from '../components/admin';
import { useDrive } from '../ctx';
import { Foresporsel, SkrivKode, type GodkjennData } from './Godkjenn';
import { ConnectDiskDialog, useDisks } from './Disk';
import { navigate } from '../router';
import { SmbSeksjon } from './SmbImport';
import { SkannSeksjon } from './SkannBolig';
import { QrKode } from './Home';
import { METODE, avbrutt, kanPasskey, passkeyFeil, registrerPasskey, type Okt, type Passkey } from '../passkey';
import { SkjoldKontoMerke } from '../components/SkjoldLoginKnapp';
import { visAlleDriveNyheter } from '../nyheter/drive';

const fail = (e: unknown) => toast(e instanceof ApiError ? e.message : 'Noe gikk galt', { error: true });
const kopier = (tekst: string, melding = 'Kopiert') => void navigator.clipboard.writeText(tekst).then(() => toast(melding));

type Info = Awaited<ReturnType<typeof api.info>>;
interface Bruk { used_bytes: number; quota_bytes: number | null; by_type: Record<string, number>; trash_bytes: number; versions_bytes: number }
interface AppPw { id: string; name: string; created_at: number; last_used_at: number | null }
interface PasskeyListe { passkeys: Passkey[]; can_register: boolean }

const TYPE_NAVN: Record<string, string> = { image: 'Bilder', video: 'Video', audio: 'Lyd', pdf: 'PDF', document: 'Dokumenter', archive: 'Arkiver', other: 'Annet' };
const TYPE_FARGE: Record<string, string> = { image: '#e0705a', video: '#b04a9a', audio: '#5fb3a1', pdf: '#f0c46a', document: '#7a8cff', archive: '#8b8b86', other: '#5a5a56' };

function useBruk(): [Bruk | null, () => void] {
  const [u, setU] = useState<Bruk | null>(null);
  const last = () => void api.get<Bruk>('/api/usage').then(setU).catch(() => undefined);
  useEffect(last, []);
  return [u, last];
}

/**
 * Innstillinger: statuskort øverst (lagring, Skjold-konto, innlogging, enheter og synk), så seksjoner med rader.
 * Brede skjermer: profil, innlogging og apper til venstre; lagring, utseende, SMB og om til høyre. Smale: én kolonne.
 */
export function Settings({ me, onChange }: { me: Me; onChange: () => void }) {
  const { godkjenn, oppdaterGodkjenn, importerSmb } = useDrive();
  const [info, setInfo] = useState<Info | null>(null);
  const [bruk, lastBruk] = useBruk();
  const [appPw, setAppPw] = useState<AppPw[] | null>(null);
  const disker = useDisks();
  const [pk, setPk] = useState<PasskeyListe | null>(null);
  const lastAppPw = () => void api.get<{ app_passwords: AppPw[] }>('/api/me/app-passwords').then((r) => setAppPw(r.app_passwords)).catch(() => undefined);
  const lastPk = () => void api.get<PasskeyListe>('/api/me/passkeys').then(setPk).catch(() => undefined);
  useEffect(() => {
    void api.info().then(setInfo).catch(() => undefined);
    lastAppPw();
    lastPk();
  }, []);

  return (
    <main class="innhold innstillinger admin">
      <InnstillingerFaner aktiv="meg" admin={me.role === 'admin'} />
      <Oversikt me={me} info={info} pk={pk} bruk={bruk} appPw={appPw} disker={disker.enabled ? disker.disks.length : null} godkjenn={godkjenn} />
      <div class="admin-kolonner like">
        <div class="admin-side">
          <Profil me={me} onChange={onChange} />
          <Sikkerhet me={me} info={info} pk={pk} lastPk={lastPk} godkjenn={godkjenn} oppdaterGodkjenn={oppdaterGodkjenn} onChange={onChange} />
          <AppsSynk me={me} list={appPw} reload={lastAppPw} />
        </div>
        <div class="admin-side">
          <Lagring bruk={bruk} reload={lastBruk} disker={disker} />
          <Utseende onChange={onChange} />
          <SmbSeksjon onImport={(d) => importerSmb(d)} />
          <SkannSeksjon />
          <Om me={me} info={info} />
        </div>
      </div>
    </main>
  );
}

/* ---------- statuskort ---------- */

/**
 * Hvordan brukeren kan logge inn: passord, passkey og Skjold.
 * `skjoldPasskey`: den universelle Skjold-passkeyen virker (Skjold-konto og Skjold Cloud). `drivePasskeyer`: egne for Drive.
 */
function innlogging(me: Me, info: Info | null, pk: PasskeyListe | null) {
  const skjoldPasskey = Boolean(me.skjold && info?.skjold.passkey);
  const drivePasskeyer = pk?.passkeys.length ?? 0;
  const passkey = skjoldPasskey || drivePasskeyer > 0;
  const metoder = [passkey && 'Passkey', me.has_password && 'Passord', me.skjold && !skjoldPasskey && 'Skjold'].filter(Boolean) as string[];
  return { passkey, skjoldPasskey, drivePasskeyer, metoder };
}

function Oversikt({ me, info, pk, bruk, appPw, disker, godkjenn }: {
  me: Me; info: Info | null; pk: PasskeyListe | null; bruk: Bruk | null; appPw: AppPw[] | null; disker: number | null; godkjenn: GodkjennData | null;
}) {
  const kvote = bruk?.quota_bytes ?? me.quota_bytes;
  const brukt = bruk?.used_bytes ?? me.used_bytes;
  const andel = kvote ? brukt / kvote : 0;
  const { metoder } = innlogging(me, info, pk);
  const venter = godkjenn?.ventende.length ?? 0;
  const sist = appPw?.reduce((m, a) => Math.max(m, a.last_used_at ?? 0), 0) ?? 0;
  const typer = bruk ? Object.entries(bruk.by_type).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]) : [];
  const total = kvote ?? Math.max(brukt, 1);
  return (
    <div class="oversikt">
      <Flis etikett="Din lagring" prikk={kvote ? (andel > 0.95 ? 'rod' : andel > 0.8 ? 'gul' : 'gronn') : undefined}
        verdi={<>{bytes(brukt)} <span class="dempet">{kvote ? `av ${bytes(kvote)}` : 'brukt'}</span></>}>
        {typer.length ? (
          <span class="stablet tynn" role="img" aria-label={typer.map(([k, v]) => `${TYPE_NAVN[k] ?? k}: ${bytes(v)}`).join(', ')}>
            {typer.map(([k, v]) => <i key={k} title={`${TYPE_NAVN[k] ?? k}: ${bytes(v)}`} style={{ width: `${Math.max(1, (v / total) * 100)}%`, background: TYPE_FARGE[k] ?? '#8b8b86' }} />)}
          </span>
        ) : kvote ? <span class="maaler tynn"><i style={{ width: `${Math.min(100, andel * 100)}%` }} /></span> : 'Ingen grense'}
      </Flis>
      <Flis etikett="Skjold-konto" prikk={me.skjold ? 'gronn' : 'gra'} verdi={me.skjold ? 'Koblet' : 'Ikke koblet'}>
        {me.skjold ? (me.skjold_session ? 'Logget inn med Skjold' : 'Koblet til denne brukeren') : info?.skjold.login ? 'Kan kobles under Innlogging' : 'Ikke satt opp på serveren'}
      </Flis>
      <Flis etikett="Innlogging" prikk={venter ? 'gul' : metoder.length ? 'gronn' : 'gra'} verdi={metoder.length ? metoder.join(' og ') : 'Bare Skjold'}>
        {venter ? `${venter} venter på godkjenning` : me.skjold ? 'Totrinn: godkjenn med Skjold' : 'Uten totrinn'}
      </Flis>
      <Flis etikett="Enheter og synk" verdi={appPw ? `${appPw.length} ${appPw.length === 1 ? 'enhet' : 'enheter'}` : '–'}>
        {[appPw && (sist ? `Sist brukt ${when(sist)}` : 'WebDAV med app-passord'), disker ? `${disker} ${disker === 1 ? 'disk' : 'disker'}` : null].filter(Boolean).join(' · ')}
      </Flis>
    </div>
  );
}

/* ---------- profil ---------- */

function Profil({ me, onChange }: { me: Me; onChange: () => void }) {
  const [apen, setApen] = useState<'' | 'bilde' | 'navn' | 'epost'>('');
  const [bilde, setBilde] = useState(me.avatar_url ?? '');
  const [navn, setNavn] = useState(me.name);
  const [epost, setEpost] = useState(me.email ?? '');
  const lagre = (body: object, ferdig = 'Lagret') =>
    void api.patchUrl('/api/me', body).then(() => { toast(ferdig); setApen(''); onChange(); }).catch(fail);
  const veksle = (k: typeof apen) => (a: boolean) => setApen(a ? k : '');
  return (
    <Seksjon tittel="Profil">
      <div class="tilkoblinger">
        <TilkoblingRad logo={<Avatar name={me.name} url={me.avatar_url} ring={me.ring} px={38} />} tittel="Profilbilde"
          linje={me.avatar_url ? <span class="mono">{kortAdresse(me.avatar_url)}</span> : 'Forbokstaven i navnet'}
          hjelp={me.skjold ? 'Bildet følger Skjold-kontoen til du setter et eget.' : undefined}
          apen={apen === 'bilde'} settApen={veksle('bilde')}>
          <label class="felt"><span>Adresse til bildet (https)</span>
            <input inputMode="url" placeholder="https://bilder.eksempel.no/meg.jpg" value={bilde} onInput={(e) => setBilde((e.target as HTMLInputElement).value)} />
          </label>
          <div class="knapperad">
            <button class="knapp hoved liten" disabled={!bilde.trim()} onClick={() => lagre({ avatar_url: bilde.trim() }, 'Profilbildet er lagret')}>Lagre</button>
            {me.avatar_url && <button class="knapp liten" onClick={() => { setBilde(''); lagre({ avatar_url: null }, me.skjold ? 'Bruker bildet fra Skjold' : 'Profilbildet er fjernet'); }}>{me.skjold ? 'Bruk bildet fra Skjold' : 'Fjern bildet'}</button>}
          </div>
        </TilkoblingRad>
        <TilkoblingRad ikon="users" farge="#7a8cff" tittel="Navn"
          linje={<><span>{me.name || me.username}</span><span class="skille">·</span><span class="mono">{me.username}</span>{me.role === 'admin' && <span class="pille">Admin</span>}</>}
          apen={apen === 'navn'} settApen={veksle('navn')}>
          <label class="felt"><span>Navn</span><input value={navn} onInput={(e) => setNavn((e.target as HTMLInputElement).value)} /></label>
          <div class="knapperad"><button class="knapp hoved liten" onClick={() => lagre({ name: navn })}>Lagre</button></div>
        </TilkoblingRad>
        <TilkoblingRad ikon="bell" farge="#5fb3a1" tittel="E-post" linje={me.email ?? 'Ingen e-post'}
          hjelp="Brukes blant annet til «Glemt passordet?»."
          handling={me.email ? 'Endre' : 'Legg til'} apen={apen === 'epost'} settApen={veksle('epost')}>
          <label class="felt"><span>E-post</span><input type="email" value={epost} onInput={(e) => setEpost((e.target as HTMLInputElement).value)} /></label>
          <div class="knapperad"><button class="knapp hoved liten" disabled={!epost.trim()} onClick={() => lagre({ email: epost.trim() })}>Lagre</button></div>
        </TilkoblingRad>
      </div>
    </Seksjon>
  );
}

/* ---------- innlogging og sikkerhet ---------- */

function Sikkerhet({ me, info, pk, lastPk, godkjenn, oppdaterGodkjenn, onChange }: {
  me: Me; info: Info | null; pk: PasskeyListe | null; lastPk: () => void; godkjenn: GodkjennData | null; oppdaterGodkjenn: () => void; onChange: () => void;
}) {
  const [apen, setApen] = useState<'' | 'passord' | 'tofaktor' | 'godkjenn' | 'kode' | 'passkey' | 'okter'>('');
  const [pw, setPw] = useState('');
  const [cur, setCur] = useState('');
  const veksle = (k: typeof apen) => (a: boolean) => setApen(a ? k : '');
  const { skjoldPasskey, drivePasskeyer } = innlogging(me, info, pk);
  const skjoldPa = Boolean(info?.skjold.login);
  const lagrePassord = () =>
    void api.patchUrl('/api/me', { password: pw, ...(me.has_password ? { current_password: cur } : {}) })
      .then(() => { setPw(''); setCur(''); setApen(''); toast('Passordet er lagret'); onChange(); })
      .catch(fail);
  const kobleSkjold = async () => {
    try {
      const r = await api.post<{ url: string }>('/api/auth/skjold/link', { return_to: '/innstillinger' });
      location.assign(r.url);
    } catch (e) {
      fail(e);
    }
  };
  const loggInnSkjold = () => { location.href = `/api/auth/skjold/login?return_to=${encodeURIComponent('/innstillinger')}`; };
  const venter = godkjenn?.ventende ?? [];
  const nyInnlogging = godkjenn?.trengerNyInnlogging;

  return (
    <Seksjon tittel="Innlogging og sikkerhet">
      <div class="tilkoblinger">
        <TilkoblingRad ikon="key" farge="#f0c46a" tittel="Passord" prikk={me.has_password ? 'gronn' : 'gra'} status={me.has_password ? 'Satt' : 'Ikke satt'}
          linje={me.has_password ? 'Til nettleseren, appene og WebDAV-oppsett' : 'Du logger inn med Skjold'}
          handling={me.has_password ? 'Endre' : 'Sett passord'} apen={apen === 'passord'} settApen={veksle('passord')}>
          {me.has_password && <label class="felt"><span>Nåværende passord</span><input type="password" value={cur} autoComplete="current-password" onInput={(e) => setCur((e.target as HTMLInputElement).value)} /></label>}
          <label class="felt"><span>{me.has_password ? 'Nytt passord' : 'Sett et passord'}</span><input type="password" value={pw} autoComplete="new-password" onInput={(e) => setPw((e.target as HTMLInputElement).value)} /></label>
          <div class="knapperad"><button class="knapp hoved liten" disabled={!pw} onClick={lagrePassord}>Lagre</button></div>
        </TilkoblingRad>

        <Tofaktor me={me} apen={apen === 'tofaktor'} settApen={veksle('tofaktor')} onChange={onChange} />

        <TilkoblingRad ikon="lock" farge="#5fb3a1" tittel="Passkey" prikk={skjoldPasskey || drivePasskeyer ? 'gronn' : 'gra'}
          status={skjoldPasskey ? 'Skjold' : drivePasskeyer ? `${drivePasskeyer} for Drive` : 'Ingen'}
          linje={<>
            <span class={`pille${skjoldPasskey ? ' pa' : ''}`}><span class="skjold-prikk" /> Skjold-passkey {skjoldPasskey ? 'virker her' : !skjoldPa ? 'ikke satt opp' : me.skjold ? 'krever Skjold Cloud' : 'ikke koblet'}</span>
            <span class={`pille${drivePasskeyer ? ' pa' : ''}`}><Icon name="lock" size={12} /> Drive {drivePasskeyer ? `${drivePasskeyer} ${drivePasskeyer === 1 ? 'passkey' : 'passkeyer'}` : me.skjold ? 'bruker Skjold' : 'ingen ennå'}</span>
          </>}
          hjelp="To slags passkey. Skjold-passkeyen hører til Skjold-kontoen og virker i alle Skjold-tjenestene (via «Logg inn med Skjold»). En passkey for Drive er for brukere uten Skjold-konto: den virker bare på denne serveren, og du logger inn uten brukernavn og passord."
          handling={pk?.can_register && !drivePasskeyer ? 'Legg til' : 'Vis'} apen={apen === 'passkey'} settApen={veksle('passkey')}>
          <Passkeyer me={me} skjoldPasskey={skjoldPasskey} skjoldPa={skjoldPa} pk={pk} reload={lastPk} />
        </TilkoblingRad>

        <TilkoblingRad ikon="cloud" farge="#d9a441" tittel="Skjold-konto" prikk={me.skjold ? 'gronn' : 'gra'} status={me.skjold ? 'Koblet' : 'Ikke koblet'}
          linje={me.skjold ? (me.skjold_session ? 'Du er logget inn med Skjold' : 'Koblet til denne brukeren') : skjoldPa ? 'Logg inn med Skjold-kontoen i stedet for passord' : 'Logg inn med Skjold er ikke satt opp'}
          hjelp="Med Skjold-kontoen logger du inn på alle Skjold-tjenestene med samme konto, passkey og godkjenning."
          knapp={!me.skjold && skjoldPa ? <button class="knapp liten skjold" onClick={() => void kobleSkjold()}><SkjoldKontoMerke /> Koble til</button> : undefined} />

        {me.skjold && (
          <TilkoblingRad ikon="phone" farge="#e0705a" tittel="Godkjenn innlogging"
            prikk={venter.length ? 'gul' : nyInnlogging ? 'gra' : 'gronn'}
            status={venter.length ? `${venter.length} venter` : nyInnlogging ? 'Av her' : godkjenn ? 'Klar' : 'Henter'}
            linje={nyInnlogging
              ? godkjenn?.tilgjengelig === false ? 'Logg inn med Skjold er ikke satt opp' : 'Logg inn med Skjold på nytt for å godkjenne her'
              : venter.length ? 'Noen prøver å logge inn på Skjold-kontoen din' : 'Ingen venter nå'}
            hjelp="Når du logger inn på Skjold-kontoen på en ny enhet, kan du godkjenne det her ved å trykke tallet den andre skjermen viser."
            knapp={nyInnlogging && godkjenn?.tilgjengelig !== false ? <button class="knapp liten skjold" onClick={loggInnSkjold}><SkjoldKontoMerke /> Logg inn</button> : undefined}
            handling="Vis" apen={apen === 'godkjenn' || venter.length > 0} settApen={veksle('godkjenn')}>
            {venter.length > 0 ? venter.map((f) => <Foresporsel key={f.rid} f={f} onSvar={oppdaterGodkjenn} />) : undefined}
          </TilkoblingRad>
        )}

        {me.skjold && godkjenn && !nyInnlogging && (
          <TilkoblingRad ikon="link" farge="#7a8cff" tittel="Skriv inn kode" linje="Koble en server til Skjold-kontoen med koden den viser"
            hjelp="For eksempel Skjold Media under Innstillinger. Serveren får en egen nøkkel og vises i Skjold Cloud. Koble bare til servere du kjenner."
            handling="Skriv inn" apen={apen === 'kode'} settApen={veksle('kode')}>
            <SkrivKode tittel={false} />
          </TilkoblingRad>
        )}

        <Okter apen={apen === 'okter'} settApen={veksle('okter')} />
      </div>
    </Seksjon>
  );
}

/* ---------- tofaktor (kode fra autentiseringsappen) ---------- */

interface TofaktorStatus { enabled: boolean; recovery_left: number; has_password: boolean }

/**
 * Tofaktor for innlogging med passord: QR-kode (eller hemmeligheten for hånd) til en autentiseringsapp, så en kode
 * og passordet for å slå det på. Reservekodene vises bare én gang. Passkey, «Logg inn med Skjold» og app-passord
 * (WebDAV) påvirkes ikke.
 */
function Tofaktor({ me, apen, settApen, onChange }: { me: Me; apen: boolean; settApen: (a: boolean) => void; onChange: () => void }) {
  const [st, setSt] = useState<TofaktorStatus | null>(null);
  const [oppsett, setOppsett] = useState<{ secret: string; uri: string } | null>(null);
  const [koder, setKoder] = useState<string[] | null>(null);
  const [kode, setKode] = useState('');
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const last = () => void api.get<TofaktorStatus>('/api/me/2fa').then(setSt).catch(() => undefined);
  useEffect(last, [me.two_factor]);
  const tøm = () => { setKode(''); setPw(''); };
  const kjør = async (f: () => Promise<void>) => {
    setBusy(true);
    try { await f(); } catch (e) { fail(e); } finally { setBusy(false); }
  };
  const start = () => kjør(async () => { setOppsett(await api.post<{ secret: string; uri: string }>('/api/me/2fa/setup')); setKoder(null); tøm(); });
  const slåPå = () => kjør(async () => {
    const r = await api.post<{ recovery_codes: string[] }>('/api/me/2fa/enable', { code: kode, password: pw });
    setKoder(r.recovery_codes); setOppsett(null); tøm(); toast('Tofaktor er på'); last(); onChange();
  });
  const nyeKoder = () => kjør(async () => {
    const r = await api.post<{ recovery_codes: string[] }>('/api/me/2fa/recovery', { code: kode, password: pw });
    setKoder(r.recovery_codes); tøm(); last();
  });
  const slåAv = () => kjør(async () => {
    await api.post('/api/me/2fa/disable', { code: kode, password: pw });
    setKoder(null); tøm(); toast('Tofaktor er av'); last(); onChange();
  });
  const på = Boolean(st?.enabled ?? me.two_factor);
  const lukk = (a: boolean) => { if (!a) { setOppsett(null); setKoder(null); tøm(); } settApen(a); };
  const felt = (
    <>
      <label class="felt"><span>Kode fra appen eller reservekode</span>
        <input inputMode="numeric" autoComplete="one-time-code" value={kode} onInput={(e) => setKode((e.target as HTMLInputElement).value)} /></label>
      <label class="felt"><span>Passord</span>
        <input type="password" autoComplete="current-password" value={pw} onInput={(e) => setPw((e.target as HTMLInputElement).value)} /></label>
    </>
  );
  return (
    <TilkoblingRad ikon="phone" farge="#b04a9a" tittel="Tofaktor" prikk={på ? 'gronn' : 'gra'} status={på ? 'På' : 'Av'}
      linje={!me.has_password ? 'Gjelder innlogging med passord. Sett et passord først.'
        : på ? `Innlogging med passord krever en kode${st ? ` · ${st.recovery_left} ${st.recovery_left === 1 ? 'reservekode' : 'reservekoder'} igjen` : ''}`
        : 'Krev en kode fra en autentiseringsapp når du logger inn med passord'}
      hjelp="Med tofaktor må du skrive en sekssifret kode fra en autentiseringsapp (for eksempel 1Password, Bitwarden eller appen som følger med telefonen) i tillegg til passordet. Passkey, Logg inn med Skjold og app-passord for WebDAV virker som før."
      handling={på ? 'Endre' : 'Slå på'} apen={apen && me.has_password} settApen={me.has_password ? lukk : undefined}>
      {koder ? (
        <div class="tofaktor-koder">
          <p><b>Reservekoder.</b> Ta vare på dem et trygt sted. Hver kode virker én gang hvis du ikke har telefonen. De vises ikke igjen.</p>
          <ul class="reservekoder mono">{koder.map((k) => <li key={k}>{k}</li>)}</ul>
          <div class="knapperad">
            <button class="knapp liten" onClick={() => kopier(koder.join('\n'), 'Reservekodene er kopiert')}><Icon name="copy" size={16} /> Kopier</button>
            <button class="knapp hoved liten" onClick={() => lukk(false)}>Ferdig</button>
          </div>
        </div>
      ) : på ? (
        <>
          <p class="dempet liten">Skriv passordet og en kode for å lage nye reservekoder eller slå av tofaktor.</p>
          {felt}
          <div class="knapperad">
            <button class="knapp liten" disabled={busy || !kode || !pw} onClick={() => void nyeKoder()}>Nye reservekoder</button>
            <button class="knapp liten fare" disabled={busy || !kode || !pw} onClick={() => void slåAv()}>Slå av tofaktor</button>
          </div>
        </>
      ) : oppsett ? (
        <>
          <div class="tofaktor-oppsett">
            <QrKode data={oppsett.uri} etikett="QR-kode for autentiseringsappen" />
            <div>
              <p class="liten">1. Skann QR-koden med autentiseringsappen. Eller legg inn nøkkelen for hånd:</p>
              <p class="mono tofaktor-nokkel">{oppsett.secret.match(/.{1,4}/g)!.join(' ')}
                <button class="ikonknapp liten" title="Kopier nøkkelen" aria-label="Kopier nøkkelen" onClick={() => kopier(oppsett.secret, 'Nøkkelen er kopiert')}><Icon name="copy" size={14} /></button></p>
              <p class="liten">2. Skriv koden appen viser, og passordet ditt.</p>
            </div>
          </div>
          {felt}
          <div class="knapperad"><button class="knapp hoved liten" disabled={busy || !kode || !pw} onClick={() => void slåPå()}>{busy ? 'Et øyeblikk …' : 'Slå på'}</button></div>
        </>
      ) : (
        <div class="knapperad"><button class="knapp hoved liten" disabled={busy} onClick={() => void start()}>Sett opp tofaktor</button></div>
      )}
    </TilkoblingRad>
  );
}

/* ---------- passkeyer ---------- */

/** Skjold-passkeyen og passkeyene for Drive, med registrering, nytt navn og sletting. */
function Passkeyer({ me, skjoldPasskey, skjoldPa, pk, reload }: { me: Me; skjoldPasskey: boolean; skjoldPa: boolean; pk: PasskeyListe | null; reload: () => void }) {
  const [navn, setNavn] = useState('');
  const [endrer, setEndrer] = useState<{ id: string; navn: string } | null>(null);
  const [opptatt, setOpptatt] = useState(false);
  const stotte = kanPasskey();
  const lag = async () => {
    setOpptatt(true);
    try {
      const p = await registrerPasskey(navn);
      setNavn('');
      toast(`«${p.name}» er lagt til`);
      reload();
    } catch (e) {
      if (!avbrutt(e)) toast(passkeyFeil(e), { error: true });
    } finally {
      setOpptatt(false);
    }
  };
  const giNavn = () => endrer && void api.patchUrl(`/api/me/passkeys/${encodeURIComponent(endrer.id)}`, { name: endrer.navn })
    .then(() => { setEndrer(null); reload(); }).catch(fail);
  const slett = async (p: Passkey) => {
    if (!await bekreft(`Slette «${p.name}»? Du kan ikke logge inn med den på denne serveren etterpå.`, 'Slett')) return;
    void api.del(`/api/me/passkeys/${encodeURIComponent(p.id)}`).then(() => { toast('Passkeyen er slettet'); reload(); }).catch(fail);
  };
  const liste = pk?.passkeys ?? [];
  return (
    <div class="passkey-deler">
      <div class="passkey-del">
        <div class="passkey-del-hode"><span class="skjold-prikk" /><b>Skjold-passkey</b><span class={`status-prikk ${skjoldPasskey ? 'gronn' : 'gra'}`}>{skjoldPasskey ? 'Virker her' : 'Av'}</span></div>
        <p class="dempet liten">
          {skjoldPasskey
            ? 'Velg «Logg inn med Skjold-passkey» på innloggingssiden. Den samme passkeyen virker i alle Skjold-tjenestene.'
            : !skjoldPa ? 'Logg inn med Skjold er ikke satt opp på denne serveren. Bruk en passkey for Drive i stedet.'
            : me.skjold ? 'Serveren må være koblet til Skjold Cloud for at Skjold-passkeyen skal virke her.' : 'Hører til Skjold-kontoen. Koble til Skjold-kontoen under for å bruke den.'}
        </p>
      </div>
      <div class="passkey-del">
        <div class="passkey-del-hode"><Icon name="lock" size={16} /><b>Passkeyer for Drive</b><span class="antall mono">{liste.length}</span></div>
        {liste.length > 0 && (
          <ul class="innst-liste">
            {liste.map((p) => (
              <li key={p.id}>
                <span class="tilkobling-logo liten" style={{ '--farge': '#5fb3a1' }}><Icon name="key" size={16} /></span>
                {endrer?.id === p.id ? (
                  <form class="ny-lenke" onSubmit={(e) => { e.preventDefault(); giNavn(); }}>
                    <input autoFocus maxLength={60} value={endrer.navn} aria-label="Nytt navn" onInput={(e) => setEndrer({ id: p.id, navn: (e.target as HTMLInputElement).value })} />
                    <button class="knapp hoved liten" disabled={!endrer.navn.trim()}>Lagre</button>
                    <button type="button" class="knapp liten" onClick={() => setEndrer(null)}>Avbryt</button>
                  </form>
                ) : (
                  <>
                    <span class="hvem">
                      <b>{p.name}{p.provider && p.provider !== p.name && <span class="dempet"> · {p.provider}</span>}</b>
                      <small class="dempet">laget {when(p.created_at)} · {p.last_used_at ? `sist brukt ${when(p.last_used_at)}` : 'ikke brukt ennå'}</small>
                    </span>
                    <button class="ikonknapp" title="Gi nytt navn" aria-label={`Gi ${p.name} nytt navn`} onClick={() => setEndrer({ id: p.id, navn: p.name })}><Icon name="edit" size={18} /></button>
                    <button class="ikonknapp" title="Slett" aria-label={`Slett ${p.name}`} onClick={() => slett(p)}><Icon name="trash" size={18} /></button>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
        {pk?.can_register ? (
          stotte ? (
            <div class="ny-lenke">
              <input placeholder="Navn, f.eks. «iPhone»" maxLength={60} value={navn} onInput={(e) => setNavn((e.target as HTMLInputElement).value)} />
              <button class="knapp hoved liten" disabled={opptatt} onClick={() => void lag()}><Icon name="plus" size={16} /> Legg til passkey</button>
            </div>
          ) : <p class="dempet liten">Denne nettleseren støtter ikke passkey.</p>
        ) : (
          <p class="dempet liten">Du er koblet til Skjold og bruker Skjold-passkeyen. Egne passkeyer for Drive er for brukere uten Skjold-konto.</p>
        )}
      </div>
    </div>
  );
}

/* ---------- påloggede enheter ---------- */

const enhetIkon = (d: string) => (/iPhone|Android|mobil/i.test(d) ? 'phone' : d === 'WebDAV' ? 'dav' : 'laptop');

/** Alle øktene til brukeren: enhet, omtrentlig IP, når den ble laget og sist brukt, og hvordan brukeren logget inn. */
function Okter({ apen, settApen }: { apen: boolean; settApen: (a: boolean) => void }) {
  const [okter, setOkter] = useState<Okt[] | null>(null);
  const last = () => void api.get<{ sessions: Okt[] }>('/api/me/sessions').then((r) => setOkter(r.sessions)).catch(() => undefined);
  useEffect(last, []);
  const denne = okter?.find((o) => o.current);
  const andre = okter?.filter((o) => !o.current).length ?? 0;
  const loggUt = (o: Okt) => {
    if (o.current) return void api.post('/api/auth/logout').then(() => location.assign('/')).catch(fail);
    void api.del(`/api/me/sessions/${encodeURIComponent(o.id)}`).then(() => { toast(`${o.device} er logget ut`); last(); }).catch(fail);
  };
  const loggUtAndre = async () => {
    if (!await bekreft(`Logge ut ${andre} ${andre === 1 ? 'annen enhet' : 'andre enheter'}? Åpne dokumenter i Skjold Kontor der lukkes også.`, 'Logg ut')) return;
    void api.post<{ removed: number }>('/api/me/sessions/logout-others').then((r) => { toast(`${r.removed} ${r.removed === 1 ? 'enhet' : 'enheter'} er logget ut`); last(); }).catch(fail);
  };
  return (
    <TilkoblingRad ikon="laptop" farge="#8b8b86" tittel="Påloggede enheter" prikk="gronn"
      status={okter ? `${okter.length} ${okter.length === 1 ? 'enhet' : 'enheter'}` : 'Henter'}
      linje={denne ? <><span>Denne enheten: {denne.device}</span><span class="skille">·</span><span>{METODE[denne.method]}</span></> : 'Nettlesere og apper som er logget inn'}
      hjelp="Hver nettleser og app som er logget inn på kontoen din. Kjenner du ikke igjen en enhet, logg den ut og bytt passord. App-passordene for WebDAV og synk står for seg under «Apper og synk»."
      handling="Vis" apen={apen} settApen={settApen}>
      {okter && (
        <ul class="innst-liste okter">
          {okter.map((o) => (
            <li key={o.id}>
              <span class="tilkobling-logo liten" style={{ '--farge': o.current ? '#5fb3a1' : '#8b8b86' }}><Icon name={enhetIkon(o.device)} size={16} /></span>
              <span class="hvem">
                <b>{o.device}{o.current && <span class="pille pa">Denne enheten</span>}</b>
                <small class="dempet">
                  {[METODE[o.method], o.ip, `logget inn ${when(o.created_at)}`, o.current ? 'i bruk nå' : `sist brukt ${when(o.last_seen_at)}`].filter(Boolean).join(' · ')}
                </small>
              </span>
              <button class="knapp liten" onClick={() => loggUt(o)}><Icon name="logout" size={16} /> Logg ut</button>
            </li>
          ))}
        </ul>
      )}
      <div class="knapperad">
        <button class="knapp liten" disabled={!andre} onClick={loggUtAndre}>Logg ut alle andre</button>
        <span class="dempet liten">App-passordene står under «Apper og synk».</span>
      </div>
    </TilkoblingRad>
  );
}

/* ---------- apper og synk ---------- */

function AppsSynk({ me, list, reload }: { me: Me; list: AppPw[] | null; reload: () => void }) {
  const [apen, setApen] = useState<'' | 'pw' | 'mobil'>('');
  const [navn, setNavn] = useState('');
  const [laget, setLaget] = useState<{ password: string; name: string } | null>(null);
  const veksle = (k: typeof apen) => (a: boolean) => setApen(a ? k : '');
  const lag = async () => {
    try {
      const r = await api.post<{ password: string; name: string }>('/api/me/app-passwords', { name: navn || 'WebDAV' });
      setLaget(r);
      setNavn('');
      reload();
    } catch (e) {
      fail(e);
    }
  };
  const dav = `${location.origin}/dav/`;
  const n = list?.length ?? 0;
  const sist = list?.reduce((m, a) => Math.max(m, a.last_used_at ?? 0), 0) ?? 0;
  return (
    <Seksjon tittel="Apper og synk">
      <div class="tilkoblinger">
        <TilkoblingRad ikon="key" farge="#f0c46a" tittel="App-passord" prikk={n ? 'gronn' : 'gra'} status={n ? `${n} i bruk` : 'Ingen'}
          linje={n ? `Sist brukt ${sist ? when(sist) : 'aldri'}` : 'Ett passord per enhet som bruker WebDAV'}
          hjelp="Et app-passord gir én enhet tilgang med WebDAV uten å bruke det vanlige passordet. Slett det når enheten ikke skal ha tilgang lenger."
          handling={n ? 'Endre' : 'Lag'} apen={apen === 'pw'} settApen={veksle('pw')}>
          {n > 0 && (
            <ul class="innst-liste">
              {list!.map((a) => (
                <li key={a.id}>
                  <span class="hvem"><b>{a.name}</b><small class="dempet">laget {when(a.created_at)} · {a.last_used_at ? `sist brukt ${when(a.last_used_at)}` : 'ikke brukt ennå'}</small></span>
                  <button class="ikonknapp" title="Slett" aria-label={`Slett ${a.name}`} onClick={() => void api.del(`/api/me/app-passwords/${a.id}`).then(reload).catch(fail)}><Icon name="trash" size={18} /></button>
                </li>
              ))}
            </ul>
          )}
          <div class="ny-lenke">
            <input placeholder="Navn, f.eks. «Mac på kontoret»" value={navn} onInput={(e) => setNavn((e.target as HTMLInputElement).value)} />
            <button class="knapp hoved liten" onClick={() => void lag()}><Icon name="plus" size={16} /> Lag app-passord</button>
          </div>
        </TilkoblingRad>

        <TilkoblingRad ikon="dav" farge="#7a8cff" tittel="WebDAV-adresse" linje={<span class="mono">{kortAdresse(dav)}/</span>}
          hjelp={`Med WebDAV kan Finder (Gå → Koble til tjener), Windows Utforsker (Tilordne nettverksstasjon) og Filer-appen på iPhone og iPad åpne Drive direkte. Logg inn med brukernavnet ${me.username} og et app-passord.`}
          knapp={<button class="knapp liten" onClick={() => kopier(dav, 'Adressen er kopiert')}><Icon name="copy" size={16} /> Kopier</button>} />

        <TilkoblingRad ikon="laptop" farge="#b04a9a" tittel="Skrivebordsappen" linje="Synker en mappe på Mac og Windows"
          hjelp="Skjold Drive for skrivebordet legger en «Skjold Drive»-mappe på maskinen og holder den i synk. Logg inn med adressen til denne serveren."
          knapp={<button class="knapp liten" onClick={() => kopier(location.origin, 'Adressen er kopiert')}><Icon name="copy" size={16} /> Kopier<span class="skjul-mobil">adresse</span></button>} />

        <TilkoblingRad ikon="phone" farge="#5fb3a1" tittel="Mobilappen" linje="iPhone, iPad og Android"
          hjelp="Skann koden med telefonen, eller skriv inn adressen til serveren i appen."
          handling="Vis kode" apen={apen === 'mobil'} settApen={veksle('mobil')}>
          <div class="innst-qr">
            <QrKode />
            <span class="dempet liten">Adressen: <span class="mono">{kortAdresse(location.origin)}</span></span>
          </div>
        </TilkoblingRad>
      </div>
      {laget && (
        <Modal title="Nytt app-passord" onClose={() => setLaget(null)} actions={<button class="knapp hoved" onClick={() => setLaget(null)}>Ferdig</button>}>
          <p>Kopier passordet nå. Det vises bare denne ene gangen.</p>
          <div class="adresse stor"><code class="mono">{laget.password}</code><button class="ikonknapp" aria-label="Kopier passordet" onClick={() => kopier(laget.password)}><Icon name="copy" size={18} /></button></div>
        </Modal>
      )}
    </Seksjon>
  );
}

/* ---------- lagring ---------- */

function Lagring({ bruk, reload, disker }: { bruk: Bruk | null; reload: () => void; disker: ReturnType<typeof useDisks> }) {
  const [kobleDisk, setKobleDisk] = useState(false);
  const tomPapirkurv = async () => {
    if (!await bekreft('Tømme papirkurven? Filene slettes for godt.', 'Tøm papirkurven')) return;
    void api.del('/api/trash', {}).then(() => { toast('Papirkurven er tømt'); reload(); }).catch(fail);
  };
  const typer = bruk ? Object.entries(bruk.by_type).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]) : [];
  const total = bruk ? (bruk.quota_bytes ?? Math.max(bruk.used_bytes, 1)) : 1;
  return (
    <Seksjon tittel="Lagring" right={<button class="knapp liten" onClick={() => navigate('/lagring')}>De største filene</button>}>
      {bruk && (
        <div class="innst-lagring">
          <p class="innst-tall"><b>{bytes(bruk.used_bytes)}</b> <span class="dempet">{bruk.quota_bytes ? `av ${bytes(bruk.quota_bytes)}` : 'brukt'}</span></p>
          <div class="stablet" role="img" aria-label={`Brukt ${bytes(bruk.used_bytes)}`}>
            {typer.map(([k, v]) => <i key={k} title={`${TYPE_NAVN[k] ?? k}: ${bytes(v)}`} style={{ width: `${Math.max(0.6, (v / total) * 100)}%`, background: TYPE_FARGE[k] ?? '#8b8b86' }} />)}
          </div>
          {typer.length > 0 && (
            <ul class="forklaring">
              {typer.map(([k, v]) => <li key={k}><i style={{ background: TYPE_FARGE[k] ?? '#8b8b86' }} />{TYPE_NAVN[k] ?? k} <span class="mono">{bytes(v)}</span></li>)}
            </ul>
          )}
        </div>
      )}
      <div class="tilkoblinger">
        <TilkoblingRad ikon="trash" farge="#e0705a" tittel="Papirkurv" linje={<span class="mono">{bruk ? bytes(bruk.trash_bytes) : '–'}</span>}
          hjelp="Slettede filer ligger i papirkurven en tid før de forsvinner. De teller med i lagringen til da."
          knapp={<>
            <button class="knapp liten" onClick={() => navigate('/papirkurv')}>Åpne</button>
            {bruk && bruk.trash_bytes > 0 && <button class="knapp liten fare" onClick={tomPapirkurv}>Tøm</button>}
          </>} />
        <TilkoblingRad ikon="history" farge="#7a8cff" tittel="Eldre versjoner" linje={<span class="mono">{bruk ? bytes(bruk.versions_bytes) : '–'}</span>}
          hjelp="Når du erstatter en fil, tar Drive vare på den forrige versjonen. Åpne «Versjoner» på filen for å hente den tilbake eller slette den." />
        {disker.enabled && (
          <TilkoblingRad ikon="disk" farge="#5fb3a1" tittel="Disker" prikk={disker.disks.length ? 'gronn' : 'gra'} status={disker.disks.length ? `${disker.disks.length} koblet` : 'Ingen'}
            linje={disker.disks.length ? disker.disks.map((d) => d.name).join(', ') : 'En disk på din egen maskin, f.eks. TrueNAS'}
            hjelp="Koble en disk på din egen maskin (f.eks. TrueNAS) til Drive. Filene blir på disken og teller ikke i kvoten."
            knapp={<>
              {disker.disks.length > 0 && <button class="knapp liten" onClick={() => navigate('/lagring')}>Se</button>}
              <button class="knapp liten" onClick={() => setKobleDisk(true)}><Icon name="plus" size={16} /> Koble til</button>
            </>} />
        )}
      </div>
      {kobleDisk && <ConnectDiskDialog onClose={() => { setKobleDisk(false); disker.reload(); }} />}
    </Seksjon>
  );
}

/* ---------- utseende ---------- */

function Utseende({ onChange }: { onChange: () => void }) {
  const cur = document.documentElement.dataset.theme ?? 'system';
  const set = (t: string) => {
    if (t === 'system') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = t;
    try {
      if (t === 'system') localStorage.removeItem('drive-tema');
      else localStorage.setItem('drive-tema', t === 'light' ? 'lys' : 'mork');
    } catch {
      /* ingen lagring */
    }
    onChange();
  };
  return (
    <Seksjon tittel="Utseende">
      <div class="tilkoblinger">
        <TilkoblingRad ikon={cur === 'light' ? 'sun' : 'moon'} farge="#d9a441" tittel="Tema" linje="Gjelder i denne nettleseren"
          knapp={
            <div class="segment tekst liten" role="group" aria-label="Tema">
              {[['system', 'System'], ['dark', 'Mørkt'], ['light', 'Lyst']].map(([k, l]) => (
                <button key={k} class={cur === k ? 'pa' : ''} aria-pressed={cur === k} onClick={() => set(k!)}>{l}</button>
              ))}
            </div>
          } />
      </div>
    </Seksjon>
  );
}

/* ---------- om ---------- */

function Om({ me, info }: { me: Me; info: Info | null }) {
  return (
    <Seksjon tittel="Om" right={<button class="knapp liten" onClick={() => visAlleDriveNyheter('web')}>Hva er nytt</button>}>
      <dl class="fakta liten">
        <dt>Program</dt><dd>Skjold Drive{info?.version && <> <span class="mono">{info.version}</span></>}</dd>
        <dt>Serveren</dt><dd class="mono">{kortAdresse(location.origin)}</dd>
        <dt>Brukernavn</dt><dd class="mono">{me.username}</dd>
        <dt>Rolle</dt><dd>{me.role === 'admin' ? 'Administrator' : 'Bruker'}</dd>
      </dl>
    </Seksjon>
  );
}

/* ---------- brukes også under Lagring (Storage.tsx) ---------- */

function Card({ icon, title, children }: { icon: string; title: string; children: ComponentChildren }) {
  return (
    <section class="kort">
      <header><Icon name={icon} /><h2>{title}</h2></header>
      {children}
    </section>
  );
}

export function Usage() {
  const [u] = useBruk();
  const { me } = useDrive();
  if (!u) return null;
  // Uten lagringsgrense måles alt mot hele disken: dine filer per type, det andre på disken (andre brukere og tjenester)
  // og det som er ledig. Med grense måles det mot grensen.
  const disk = !u.quota_bytes && me.disk_total_bytes ? { total: me.disk_total_bytes, ledig: me.disk_free_bytes ?? 0 } : null;
  const total = u.quota_bytes ?? disk?.total ?? Math.max(u.used_bytes, 1);
  const andre = disk ? Math.max(0, disk.total - disk.ledig - u.used_bytes) : 0;
  return (
    <Card icon="storage" title="Lagring">
      <p class="stor-tall">{bytes(u.used_bytes)}<small class="dempet"> {u.quota_bytes ? `av ${bytes(u.quota_bytes)}` : disk ? `brukt av deg · ${bytes(disk.ledig)} ledig av ${bytes(disk.total)}` : 'brukt'}</small></p>
      <div class="stablet">
        {Object.entries(u.by_type).map(([k, v]) => <i key={k} title={`${TYPE_NAVN[k] ?? k}: ${bytes(v)}`} style={{ width: `${Math.max((v / total) * 100, v ? 0.4 : 0)}%`, background: TYPE_FARGE[k] ?? '#8b8b86' }} />)}
        {disk && andre > 0 && <i title={`Annet på disken: ${bytes(andre)}`} style={{ width: `${(andre / total) * 100}%`, background: 'var(--dempet)', opacity: 0.35 }} />}
      </div>
      <ul class="forklaring">
        {Object.entries(u.by_type).map(([k, v]) => <li key={k}><i style={{ background: TYPE_FARGE[k] ?? '#8b8b86' }} />{TYPE_NAVN[k] ?? k} <span class="mono dempet">{bytes(v)}</span></li>)}
        {disk && <li><i style={{ background: 'var(--dempet)', opacity: 0.35 }} />Annet på disken <span class="mono dempet">{bytes(andre)}</span></li>}
        {disk && <li><i style={{ background: 'var(--linje)' }} />Ledig <span class="mono dempet">{bytes(disk.ledig)}</span></li>}
        <li><i style={{ background: 'var(--linje)' }} />Papirkurv <span class="mono dempet">{bytes(u.trash_bytes)}</span></li>
        <li><i style={{ background: 'var(--linje)' }} />Eldre versjoner <span class="mono dempet">{bytes(u.versions_bytes)}</span></li>
      </ul>
    </Card>
  );
}
