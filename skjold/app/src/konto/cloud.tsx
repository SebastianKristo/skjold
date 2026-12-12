// Skjold Cloud (dashbordet) og Tilkoblede apper («Logg inn med Skjold») på kontosiden.
// API: /api/hjem/konto/tjenester og /api/hjem/konto/apper (skjold/sky). Tjenestene ligger i kontoen, så de er de samme
// på alle enheter du logger inn på.
import { useEffect, useState } from 'preact/hooks';
import { kall, S, visMelding, tid } from './felles';
import { Avatar } from './nye';

export interface Tjeneste { id: string; navn: string; url: string; type: string; notat: string; sted: string; server?: boolean; deltAv?: string }
interface Medlem { epost: string; navn: string; bilde: string; rolle: 'owner' | 'admin' | 'member'; lagtTil: number }
interface Server { id: string; name: string; kind: string; version: string; remote: { hostname: string; url: string } | null; sist: number; medlemmer: Medlem[] }
interface Klient { id: string; navn: string; redirects: string[]; opprettet: number }
interface Samtykke { klient: string; navn: string; t: number; vert: string; scopes: string[] }
interface StedKort { id: string; navn: string; rolle: string; enheter: number; online: number }

/** Typene, med farge og ikon (SVG-sti, 24 × 24). */
type Type = { n: string; farge: string; ik: string };
const TYPER: Record<string, Type> = {
  homelab: { n: 'Homelab', farge: '#3b6fd8', ik: 'M4 5h16v5H4zM4 14h16v5H4zM7 7.5h.01M7 16.5h.01' },
  backup: { n: 'Backup', farge: '#2f9e6e', ik: 'M12 3a9 9 0 1 0 9 9M12 7v5l3 2M21 3v6h-6' },
  musikk: { n: 'Musikk', farge: '#d9a441', ik: 'M9 18V6l10-2v12M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM19 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z' },
  medier: { n: 'Medier', farge: '#b04a9a', ik: 'M3 5h18v12H3zM8 21h8M10 9l5 3-5 3z' },
  dokumenter: { n: 'Dokumenter', farge: '#7a8cff', ik: 'M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6' },
  smarthjem: { n: 'Smarthjem', farge: '#e0952a', ik: 'M3 11l9-7 9 7M5 10v10h14V10M10 20v-5h4v5' },
  nettverk: { n: 'Nettverk', farge: '#2fa39a', ik: 'M12 20h.01M8.5 16.5a5 5 0 0 1 7 0M5 13a10 10 0 0 1 14 0M2 9.5a15 15 0 0 1 20 0' },
  annet: { n: 'Annet', farge: '#6b6b70', ik: 'M5 12h.01M12 12h.01M19 12h.01' },
};
const REKKE = ['homelab', 'backup', 'musikk', 'medier', 'dokumenter', 'smarthjem', 'nettverk', 'annet'];

/** Hurtigvalg: vanlige tjenester med standard port og type. */
const FORSLAG: [string, string, string][] = [
  ['Skjold Musikk', 'musikk', ':4747'], ['Skjold Media', 'medier', ''], ['Skjold Skriv', 'dokumenter', ':8080'], ['Skjold Notat', 'dokumenter', ''], ['Proxmox', 'homelab', ':8006'], ['Proxmox Backup', 'backup', ':8007'],
  ['Portainer', 'homelab', ':9443'], ['Unraid', 'homelab', ''], ['TrueNAS', 'homelab', ''], ['Home Assistant', 'smarthjem', ':8123'],
  ['Homey', 'smarthjem', ''], ['Navidrome', 'musikk', ':4533'], ['Lyrion', 'musikk', ':9000'], ['Jellyfin', 'medier', ':8096'],
  ['Plex', 'medier', ':32400'], ['UniFi', 'nettverk', ''], ['Nextcloud', 'backup', ''],
];

function Ikon({ type, px = 44 }: { type: string; px?: number }) {
  const t = TYPER[type] ?? TYPER.annet!;
  return <span style={`width:${px}px;height:${px}px;flex-shrink:0;border-radius:${px * 0.28}px;display:flex;align-items:center;justify-content:center;background:${t.farge}22;border:1px solid ${t.farge}55;color:${t.farge}`}>
    <svg width={px * 0.5} height={px * 0.5} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d={t.ik} /></svg></span>;
}

const vert = (u: string) => { try { return new URL(u).host; } catch { return u; } };
const opphav = (u: string) => { try { return new URL(u).origin; } catch { return ''; } };

/** På nett? Siden er https, så http-adresser (hjemmenettet) kan ikke sjekkes herfra. */
function useStatus(url: string): 'sjekker' | 'oppe' | 'nede' | 'lokal' {
  const [s, setS] = useState<'sjekker' | 'oppe' | 'nede' | 'lokal'>('sjekker');
  useEffect(() => {
    if (location.protocol === 'https:' && url.startsWith('http:')) { setS('lokal'); return; }
    let ferdig = false;
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 5000);
    fetch(url, { mode: 'no-cors', cache: 'no-store', signal: ctl.signal }).then(() => { if (!ferdig) setS('oppe'); }, () => { if (!ferdig) setS('nede'); }).finally(() => clearTimeout(t));
    return () => { ferdig = true; ctl.abort(); clearTimeout(t); };
  }, [url]);
  return s;
}

function Flis({ t, skjold, rediger }: { t: Tjeneste; skjold: boolean; rediger?: () => void }) {
  const st = useStatus(t.url);
  const prikk = { sjekker: ['#6b6b70', 'Sjekker …'], oppe: ['#6fcf7f', 'På nett'], nede: ['#e8564a', 'Svarer ikke'], lokal: ['#8b8b86', 'Hjemmenettet'] }[st];
  return (
    <div style={S.kort + ';flex-direction:row;align-items:center;gap:14px;padding:16px 18px;position:relative'}>
      <a href={t.url} target="_blank" rel="noopener noreferrer" style="position:absolute;inset:0;border-radius:20px" aria-label={'Åpne ' + t.navn} />
      <Ikon type={t.type} />
      <span style="flex:1;min-width:0;display:flex;flex-direction:column;gap:2px">
        <b style="font-size:15.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">{t.navn}</b>
        <span style={S.liten + ';white-space:nowrap;overflow:hidden;text-overflow:ellipsis'}>{t.notat || vert(t.url)}</span>
        <span style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:3px">
          <span style={`display:inline-flex;align-items:center;gap:6px;font-size:11.5px;color:${prikk[0]}`}><i style={`width:7px;height:7px;border-radius:4px;background:${prikk[0]}`} />{prikk[1]}</span>
          {t.sted && <span class="mono" style="font-size:10px;letter-spacing:.08em;padding:2px 7px;border-radius:6px;background:#1d1d1f;color:var(--demp)">{t.sted.toUpperCase()}</span>}
          {skjold && <span class="mono" style="font-size:10px;letter-spacing:.08em;padding:2px 7px;border-radius:6px;background:rgba(240,196,106,.14);color:var(--gull)">LOGG INN MED SKJOLD</span>}
        </span>
      </span>
      {rediger ? <button onClick={rediger} style={S.knapp + ';position:relative;height:36px'}>Rediger</button> : <span style="color:var(--demp)">↗</span>}
    </div>);
}

function Skjema({ t, lagre, slett, avbryt }: { t: Tjeneste; lagre: (t: Tjeneste) => void; slett?: () => void; avbryt: () => void }) {
  const [x, setX] = useState(t);
  const sett = (k: keyof Tjeneste) => (e: Event) => setX({ ...x, [k]: (e.currentTarget as HTMLInputElement).value });
  return (
    <div style="position:fixed;inset:0;background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;padding:16px;z-index:30" onClick={(e) => { if (e.target === e.currentTarget) avbryt(); }}>
      <div style={S.kort + ';max-width:520px;width:100%;gap:14px'}>
        <b style="font-size:18px">{t.navn ? 'Rediger ' + t.navn : 'Legg til en tjeneste'}</b>
        {!t.navn && <div style="display:flex;flex-wrap:wrap;gap:6px">{FORSLAG.map(([n, type, port]) => (
          <button key={n} onClick={() => setX({ ...x, navn: n, type, url: x.url || (port ? 'http://192.168.1.10' + port : 'https://') })} style="height:32px;padding:0 12px;border-radius:16px;border:1px solid var(--kant);background:#1b1b1c;cursor:pointer;font-size:12.5px">{n}</button>))}</div>}
        <label style="display:flex;flex-direction:column;gap:6px"><span style={S.liten}>Navn</span><input value={x.navn} onInput={sett('navn')} placeholder="For eksempel Proxmox på hytta" style={S.felt} /></label>
        <label style="display:flex;flex-direction:column;gap:6px"><span style={S.liten}>Adresse</span><input value={x.url} onInput={sett('url')} placeholder="https://proxmox.eksempel.no eller http://192.168.1.2:8006" style={S.felt} /></label>
        <div style="display:flex;gap:10px">
          <label style="display:flex;flex-direction:column;gap:6px;flex:1"><span style={S.liten}>Type</span>
            <select value={x.type} onChange={sett('type')} style={S.felt}>{REKKE.map((k) => <option key={k} value={k}>{TYPER[k]!.n}</option>)}</select></label>
          <label style="display:flex;flex-direction:column;gap:6px;flex:1"><span style={S.liten}>Sted (valgfritt)</span><input value={x.sted} onInput={sett('sted')} placeholder="Hjemme, Hytta …" style={S.felt} /></label>
        </div>
        <label style="display:flex;flex-direction:column;gap:6px"><span style={S.liten}>Notat (valgfritt)</span><input value={x.notat} onInput={sett('notat')} placeholder="For eksempel «backup hver natt kl. 03»" style={S.felt} /></label>
        <div style="display:flex;gap:10px;flex-wrap:wrap">
          <button onClick={() => lagre(x)} disabled={!x.navn.trim() || !/^https?:\/\/./.test(x.url)} style={S.gull}>Lagre</button>
          <button onClick={avbryt} style={S.knapp}>Avbryt</button>
          {slett && <button onClick={slett} style={S.knapp + ';margin-left:auto;color:#ff9a8a'}>Fjern</button>}
        </div>
      </div>
    </div>);
}

/** Skjold Cloud: alle tjenestene dine på ett sted, gruppert etter type, med Skjold-hjemmene øverst. */
export function Cloud({ steder }: { steder: StedKort[] }) {
  const [liste, setListe] = useState<Tjeneste[] | null>(null), [apper, setApper] = useState<Klient[]>([]);
  const [rediger, setRediger] = useState(false), [skjema, setSkjema] = useState<Tjeneste | null>(null);
  const last = async () => {
    try {
      const [t, a] = await Promise.all([kall<{ tjenester: Tjeneste[] }>('GET', '/api/hjem/konto/tjenester'), kall<{ klienter: Klient[] }>('GET', '/api/hjem/konto/apper')]);
      setListe(t.tjenester); setApper(a.klienter);
    } catch (e) { visMelding((e as Error).message); setListe([]); }
  };
  useEffect(() => { void last(); }, []);
  const lagreAlle = async (ny: Tjeneste[]) => {
    try { const r = await kall<{ tjenester: Tjeneste[] }>('PUT', '/api/hjem/konto/tjenester', { tjenester: ny }); setListe(r.tjenester); setSkjema(null); visMelding('Lagret'); }
    catch (e) { visMelding((e as Error).message); }
  };
  const skjoldOpphav = new Set(apper.flatMap((a) => a.redirects.map(opphav)));
  const ny = (): Tjeneste => ({ id: '', navn: '', url: '', type: 'homelab', notat: '', sted: '' });
  return (
    <div class="inn" style="display:flex;flex-direction:column;gap:22px">
      <div style="display:flex;align-items:flex-end;gap:12px;flex-wrap:wrap">
        <div style="flex:1;min-width:240px"><span class="mono" style="font-size:11px;letter-spacing:.18em;color:var(--gull)">SKJOLD CLOUD</span>
          <h1 style="margin:4px 0 0;font-size:28px">Alle tjenestene dine</h1>
          <p style={S.liten + ';font-size:14px'}>Homelab, hyttebackup, musikk, medier og smarthjem – samlet her, og like på alle enhetene du logger inn på. Adressen er <b>hjem.skjold-lab.com/cloud</b>.</p></div>
        <button onClick={() => setRediger(!rediger)} style={S.knapp}>{rediger ? 'Ferdig' : 'Rediger'}</button>
        <button onClick={() => setSkjema(ny())} style={S.gull}>Legg til</button>
      </div>

      <section style="display:flex;flex-direction:column;gap:10px">
        <span class="mono" style="font-size:11px;letter-spacing:.14em;color:var(--demp)">SKJOLD</span>
        <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:12px">
          {steder.map((s) => (
            <a key={s.id} href="/" style={S.kort + ';flex-direction:row;align-items:center;gap:14px;padding:16px 18px;text-decoration:none;color:var(--tekst)'}>
              <span style="width:44px;height:44px;border-radius:12px;display:flex;align-items:center;justify-content:center;background:rgba(240,196,106,.14);border:1px solid #5a4420;color:var(--gull)"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 11l9-7 9 7M5 10v10h14V10M10 20v-5h4v5" /></svg></span>
              <span style="flex:1;min-width:0"><b style="font-size:15.5px">{s.navn}</b><br /><span style={S.liten}>Skjold-hjem · {s.enheter} enheter, {s.online} på nett</span></span><span style="color:var(--gull)">›</span>
            </a>))}
          {!steder.length && <span style={S.liten}>Ingen Skjold-hjem ennå. Lag et under Hjem og deling.</span>}
        </div>
      </section>

      {liste === null ? <span style={S.liten}>Henter …</span> : !liste.length ? (
        <div style={S.kort + ';align-items:flex-start'}>
          <b style="font-size:16px">Legg til tjenestene dine</b>
          <span style={S.liten + ';font-size:14px'}>For eksempel Proxmox, backupen på hytta, Skjold Musikk, Jellyfin og Home Assistant. Du får én side med alt, og ser om tjenestene er på nett.</span>
          <button onClick={() => setSkjema(ny())} style={S.gull}>Legg til den første</button>
        </div>
      ) : REKKE.filter((k) => liste.some((t) => (TYPER[t.type] ? t.type : 'annet') === k)).map((k) => (
        <section key={k} style="display:flex;flex-direction:column;gap:10px">
          <span class="mono" style="font-size:11px;letter-spacing:.14em;color:var(--demp)">{TYPER[k]!.n.toUpperCase()}</span>
          <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:12px">
            {liste.filter((t) => (TYPER[t.type] ? t.type : 'annet') === k).map((t) => (
              <Flis key={t.id} t={t} skjold={skjoldOpphav.has(opphav(t.url))} rediger={rediger ? () => setSkjema(t) : undefined} />))}
          </div>
        </section>))}

      {skjema && <Skjema t={skjema} avbryt={() => setSkjema(null)}
        lagre={(t) => void lagreAlle(t.id ? liste!.map((x) => (x.id === t.id ? t : x)) : [...(liste || []), t])}
        slett={skjema.id ? () => void lagreAlle(liste!.filter((x) => x.id !== skjema.id)) : undefined} />}
    </div>);
}

/** Tilkoblede apper: «Logg inn med Skjold» – appene du har godkjent, og apper du har registrert for egne tjenester. */
export function Apper() {
  const [d, setD] = useState<{ klienter: Klient[]; samtykker: Samtykke[] } | null>(null);
  const [navn, setNavn] = useState(''), [redir, setRedir] = useState(''), [ny, setNy] = useState<{ klient: Klient; hemmelighet: string } | null>(null);
  const last = async () => { try { setD(await kall('GET', '/api/hjem/konto/apper')); } catch (e) { visMelding((e as Error).message); } };
  useEffect(() => { void last(); }, []);
  const lag = async () => {
    try {
      const r = await kall<{ klient: Klient; hemmelighet: string }>('POST', '/api/hjem/konto/apper', { navn, redirects: redir.split(/\s+/).filter(Boolean) });
      setNy(r); setNavn(''); setRedir(''); await last();
    } catch (e) { visMelding((e as Error).message); }
  };
  const kopier = (t: string) => { void navigator.clipboard?.writeText(t).then(() => visMelding('Kopiert')); };
  const Kopi = ({ n, v }: { n: string; v: string }) => (
    <div style={S.rad}><span style="width:120px;color:var(--demp);font-size:13px">{n}</span><code style="flex:1;min-width:0;overflow-wrap:anywhere;font-size:12.5px">{v}</code><button onClick={() => kopier(v)} style={S.knapp + ';height:34px'}>Kopier</button></div>);
  if (!d) return <span style={S.liten}>Henter …</span>;
  return (
    <div class="inn" style="display:flex;flex-direction:column;gap:18px">
      <div><h1 style="margin:0;font-size:28px">Tilkoblede apper</h1>
        <p style={S.liten + ';font-size:14px'}>Med «Logg inn med Skjold» bruker du Skjold-kontoen i andre tjenester, som Skjold Media og Skjold Musikk. Appene får navnet, profilbildet og e-postadressen din – aldri hjemmene eller enhetene.</p></div>
      <div style={S.kort}>
        <span style="font-size:17px;font-weight:600">Apper du har godkjent</span>
        {d.samtykker.length ? d.samtykker.map((s, i) => (
          <div key={s.klient} style={S.rad + (i ? '' : ';border-top:none')}><span style="flex:1"><b>{s.navn}</b><br /><span style={S.liten}>{s.vert} · godkjent {tid(s.t)}</span></span>
            <button onClick={() => void kall('DELETE', '/api/hjem/konto/apper/samtykke/' + s.klient).then(() => { visMelding('Tilgangen er fjernet'); void last(); })} style={S.knapp + ';color:#ff9a8a'}>Fjern tilgang</button></div>))
          : <span style={S.liten}>Ingen ennå.</span>}
      </div>
      <div style={S.kort}>
        <span style="font-size:17px;font-weight:600">Dine apper</span>
        <span style={S.liten}>For egne tjenester, for eksempel en Skjold Media-server på hjemmenettet. Appen kobles til med OpenID Connect: utsteder <b>{location.origin}</b>, med klient-ID og hemmelighet herfra.</span>
        {ny && <div style="display:flex;flex-direction:column;border:1px solid #5a4420;border-radius:14px;padding:4px 14px;background:#1c170d">
          <span style="font-size:13.5px;padding:10px 0 4px;color:var(--gull)">«{ny.klient.navn}» er laget. Hemmeligheten vises bare nå – kopier den til appen.</span>
          <Kopi n="Utsteder" v={location.origin} /><Kopi n="Klient-ID" v={ny.klient.id} /><Kopi n="Hemmelighet" v={ny.hemmelighet} />
          <button onClick={() => setNy(null)} style={S.knapp + ';align-self:flex-start;margin:10px 0'}>Ferdig</button></div>}
        {d.klienter.map((k) => (
          <div key={k.id} style={S.rad + ';flex-wrap:wrap'}><span style="flex:1;min-width:220px"><b>{k.navn}</b><br /><code style="font-size:12px;color:var(--demp)">{k.id}</code><br /><span style={S.liten}>{k.redirects.join(' · ')}</span></span>
            <button onClick={() => kopier(k.id)} style={S.knapp + ';height:36px'}>Kopier ID</button>
            <button onClick={() => { if (confirm('Lage ny hemmelighet? Den gamle slutter å virke med en gang.')) void kall<{ klient: Klient; hemmelighet: string }>('POST', '/api/hjem/konto/apper/' + k.id + '/ny-hemmelighet').then(setNy); }} style={S.knapp + ';height:36px'}>Ny hemmelighet</button>
            <button onClick={() => { if (confirm('Slette «' + k.navn + '»? Innloggingen i appen slutter å virke.')) void kall('DELETE', '/api/hjem/konto/apper/' + k.id).then(() => { visMelding('Slettet'); void last(); }); }} style={S.knapp + ';height:36px;color:#ff9a8a'}>Slett</button></div>))}
        <div style="display:flex;flex-direction:column;gap:8px;margin-top:8px">
          <input value={navn} onInput={(e) => setNavn(e.currentTarget.value)} placeholder="Navn, f.eks. Skjold Media hjemme" style={S.felt} />
          <textarea value={redir} onInput={(e) => setRedir(e.currentTarget.value)} placeholder={'Redirect-URI (én per linje)\nhttps://media.eksempel.no/api/auth/skjold/callback'} rows={3} style={S.felt + ';height:auto;padding:12px 14px;font-family:var(--mono, monospace);font-size:13px'} />
          <button onClick={() => void lag()} disabled={!navn.trim() || !redir.trim()} style={S.gull + ';align-self:flex-start'}>Lag app</button>
        </div>
      </div>
    </div>);
}

/** «Del med …»: hvem som har tilgang til en koblet server (Skjold Media henter brukerne og profilbildene herfra). */
function Deling({ srv, ferdig }: { srv: Server; ferdig: (s: Server | null) => void }) {
  const [s, setS] = useState(srv), [epost, setEpost] = useState(''), [admin, setAdmin] = useState(false);
  const leggTil = async () => {
    try { setS(await kall<Server>('POST', `/api/hjem/konto/servere/${s.id}/medlemmer`, { epost, admin })); setEpost(''); setAdmin(false); visMelding('Delt med ' + epost); }
    catch (e) { visMelding((e as Error).message); }
  };
  const fjern = async (e: string) => { try { setS(await kall<Server>('DELETE', `/api/hjem/konto/servere/${s.id}/medlemmer/${encodeURIComponent(e)}`)); } catch (x) { visMelding((x as Error).message); } };
  const rolle = { owner: 'Eier', admin: 'Administrator', member: 'Medlem' };
  return (
    <div style="position:fixed;inset:0;background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;padding:16px;z-index:30" onClick={(e) => { if (e.target === e.currentTarget) ferdig(s); }}>
      <div style={S.kort + ';max-width:520px;width:100%;gap:12px'}>
        <b style="font-size:18px">Del «{s.name}»</b>
        <span style={S.liten}>De du deler med, får en bruker på serveren med navn og profilbilde fra Skjold-kontoen sin, og ser den i Skjold Cloud. De logger inn med «Logg inn med Skjold».</span>
        {s.medlemmer.map((m) => (
          <div key={m.epost} style={S.rad}>
            <Avatar navn={m.navn || m.epost} px={34} />
            <span style="flex:1;min-width:0"><b style="font-size:14px">{m.navn || m.epost.split('@')[0]}</b><br /><span style={S.liten}>{m.epost} · {rolle[m.rolle]}</span></span>
            {m.rolle !== 'owner' && <button onClick={() => void fjern(m.epost)} style={S.knapp + ';height:34px;color:#ff9a8a'}>Fjern</button>}
          </div>))}
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
          <input value={epost} onInput={(e) => setEpost(e.currentTarget.value)} placeholder="E-post til Skjold-kontoen" style={S.felt + ';flex:1;min-width:200px'} />
          <label style="display:flex;gap:6px;align-items:center;font-size:13.5px"><input type="checkbox" checked={admin} onChange={(e) => setAdmin(e.currentTarget.checked)} style="accent-color:#f0c46a" />Administrator</label>
          <button onClick={() => void leggTil()} disabled={!epost.includes('@')} style={S.gull}>Del</button>
        </div>
        <button onClick={() => ferdig(s)} style={S.knapp + ';align-self:flex-start'}>Ferdig</button>
      </div>
    </div>);
}

// ---------- Skjold Cloud-dashbordet (hele siden, som iCloud og Google: fliser for konto, hjem, apper og tjenester) ----------

export interface CloudKonto { epost: string; navn: string; bilde: string; tofa: { aktiv: boolean; passkeys: unknown[] } }

/** En flis: tittel med ikon, valgfri lenke øverst til høyre og innhold. */
function Widget({ tittel, under, ik, farge = '#f0c46a', lenke, children, kl = '' }: { tittel: string; under?: string; ik: string; farge?: string; lenke?: [string, string | (() => void)]; children: preact.ComponentChildren; kl?: string }) {
  return (
    <section class={'cw ' + kl}>
      <header class="cw-h">
        <span class="cw-ik" style={`background:${farge}22;border-color:${farge}55;color:${farge}`}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d={ik} /></svg></span>
        <span style="flex:1;min-width:0"><b style="font-size:15.5px">{tittel}</b>{under && <><br /><span style={S.liten}>{under}</span></>}</span>
        {lenke && (typeof lenke[1] === 'string' ? <a href={lenke[1]} class="cw-l">{lenke[0]}</a> : <button onClick={lenke[1]} class="cw-l">{lenke[0]}</button>)}
      </header>
      <div class="cw-b">{children}</div>
    </section>);
}

/** En app i rutenettet (rund flis med etikett, som i Google sin appvelger). */
function App({ navn, href, farge, ik, ny = false }: { navn: string; href: string; farge: string; ik: string; ny?: boolean }) {
  return (
    <a href={href} target={ny ? '_blank' : undefined} rel={ny ? 'noopener noreferrer' : undefined} class="ca">
      <span class="ca-ik" style={`background:linear-gradient(145deg,${farge},${farge}aa)`}><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#0b0b0c" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d={ik} /></svg></span>
      <span class="ca-n">{navn}</span>
    </a>);
}

function StatusRad({ t, skjold }: { t: Tjeneste; skjold: boolean }) {
  const st = useStatus(t.url);
  const farge = { sjekker: '#6b6b70', oppe: '#6fcf7f', nede: '#e8564a', lokal: '#8b8b86' }[st];
  return (
    <a href={t.url} target="_blank" rel="noopener noreferrer" class="cr">
      <Ikon type={t.type} px={34} />
      <span style="flex:1;min-width:0;display:flex;flex-direction:column"><b style="font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">{t.navn}</b>
        <span style={S.liten + ';white-space:nowrap;overflow:hidden;text-overflow:ellipsis'}>{[t.deltAv ? 'Delt av ' + t.deltAv : '', t.sted, t.notat || vert(t.url)].filter(Boolean).join(' · ')}</span></span>
      {skjold && <span class="mono" style="font-size:9.5px;letter-spacing:.08em;color:var(--gull)">SKJOLD-ID</span>}
      <i title={{ sjekker: 'Sjekker', oppe: 'På nett', nede: 'Svarer ikke', lokal: 'Hjemmenettet' }[st]} style={`width:8px;height:8px;border-radius:4px;flex-shrink:0;background:${farge}`} />
    </a>);
}

export function CloudDashbord({ konto, steder, admin, tilKonto }: { konto: CloudKonto; steder: StedKort[]; admin: boolean; tilKonto: (side: string) => void }) {
  const [liste, setListe] = useState<Tjeneste[] | null>(null), [apper, setApper] = useState<Klient[]>([]);
  const [skjema, setSkjema] = useState<Tjeneste | null>(null), [sok, setSok] = useState(''), [alle, setAlle] = useState(false), [rediger, setRediger] = useState(false);
  const [servere, setServere] = useState<Server[]>([]), [deler, setDeler] = useState<Server | null>(null);
  const last = async () => {
    try {
      const [t, a] = await Promise.all([kall<{ tjenester: Tjeneste[] }>('GET', '/api/hjem/konto/tjenester'), kall<{ klienter: Klient[] }>('GET', '/api/hjem/konto/apper')]);
      setListe(t.tjenester); setApper(a.klienter);
      setServere((await kall<{ servere: Server[] }>('GET', '/api/hjem/konto/servere').catch(() => ({ servere: [] as Server[] }))).servere);
    } catch (e) { visMelding((e as Error).message); setListe([]); }
  };
  useEffect(() => { void last(); }, []);
  const lagreAlle = async (ny: Tjeneste[]) => {
    try { const r = await kall<{ tjenester: Tjeneste[] }>('PUT', '/api/hjem/konto/tjenester', { tjenester: ny }); setListe(r.tjenester); setSkjema(null); visMelding('Lagret'); }
    catch (e) { visMelding((e as Error).message); }
  };
  const tj = liste || [];
  const skjoldOpphav = new Set(apper.flatMap((a) => a.redirects.map(opphav)));
  const forst = (type: string) => tj.find((t) => t.type === type);
  const musikk = forst('musikk'), media = forst('medier');
  const navngitt = (n: string) => tj.find((t) => t.navn.toLowerCase().includes(n));
  const skriv = navngitt('skriv') || navngitt('kobling'), notat = navngitt('notat') || navngitt('marg');
  const navn = konto.navn || konto.epost.split('@')[0] || '';
  const enheter = steder.reduce((a, x) => a + (x.enheter || 0), 0), paNett = steder.reduce((a, x) => a + (x.online || 0), 0);
  const IK = {
    hjem: 'M3 11l9-7 9 7M5 10v10h14V10M10 20v-5h4v5', konto: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0',
    sikker: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z', apper: 'M14 10a4 4 0 1 0-3.9 4.9L8 17v3h3v-2h2l1.2-1.2A4 4 0 0 0 14 10z',
    valhalla: 'M4 20h16M6 20V9l6-5 6 5v11M10 20v-5h4v5', koble: 'M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1',
    grid: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z', cloud: 'M7 18h10a4 4 0 0 0 .5-7.97A6 6 0 0 0 6 9.5 4.25 4.25 0 0 0 7 18z',
  };
  const appListe: { navn: string; href: string; farge: string; ik: string; ny?: boolean }[] = [
    { navn: 'Skjold-hjem', href: '/', farge: '#f0c46a', ik: IK.hjem },
    ...(musikk ? [{ navn: 'Musikk', href: musikk.url, farge: '#d9a441', ik: TYPER.musikk!.ik, ny: true }] : []),
    ...(media ? [{ navn: 'Media', href: media.url, farge: '#b04a9a', ik: TYPER.medier!.ik, ny: true }] : []),
    ...(skriv ? [{ navn: 'Skriv', href: skriv.url, farge: '#7a8cff', ik: TYPER.dokumenter!.ik, ny: true }] : []),
    ...(notat ? [{ navn: 'Notat', href: notat.url, farge: '#5fb3a1', ik: 'M5 4h14v16H5zM8 8h8M8 12h8M8 16h5', ny: true }] : []),
    { navn: 'Konto', href: '/konto/?side=info', farge: '#3b6fd8', ik: IK.konto },
    { navn: 'Sikkerhet', href: '/konto/?side=sikkerhet', farge: '#2f9e6e', ik: IK.sikker },
    { navn: 'Apper', href: '/konto/?side=apper', farge: '#2fa39a', ik: IK.apper },
    { navn: 'Koble til', href: '/koble', farge: '#e0952a', ik: IK.koble },
    ...(admin ? [{ navn: 'Administrasjon', href: '/konto/?side=admin', farge: '#e8564a', ik: IK.valhalla }] : []),
    ...tj.filter((t) => t !== musikk && t !== media && t !== skriv && t !== notat).map((t) => ({ navn: t.navn, href: t.url, farge: (TYPER[t.type] ?? TYPER.annet!).farge, ik: (TYPER[t.type] ?? TYPER.annet!).ik, ny: true })),
  ];
  const treff = sok.trim() ? appListe.filter((a) => a.navn.toLowerCase().includes(sok.trim().toLowerCase())) : null;
  const ny = (): Tjeneste => ({ id: '', navn: '', url: '', type: 'homelab', notat: '', sted: '' });
  return (
    <div class="cloud">
      <header class="cloud-top">
        <a href="/cloud" style="display:flex;align-items:center;gap:12px;text-decoration:none;color:var(--tekst)">
          <span style="display:flex;gap:3px;align-items:flex-start;height:24px">{[12.6, 18.9, 24, 18.9, 12.6].map((h, i) => <i key={i} style={`width:4px;height:${h}px;border-radius:2px;background:${i === 2 ? 'var(--gull2)' : 'var(--tekst)'}`} />)}</span>
          <span style="font-size:18px;font-weight:600;letter-spacing:.02em">Skjold <span style="font-weight:300;color:var(--gull)">Cloud</span></span></a>
        <label class="cloud-sok"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4" /></svg>
          <input value={sok} onInput={(e) => setSok(e.currentTarget.value)} placeholder="Finn en tjeneste" /></label>
        <button class="cloud-rund" title="Alle apper" onClick={() => setAlle(!alle)}><svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="5" r="2" /><circle cx="12" cy="5" r="2" /><circle cx="19" cy="5" r="2" /><circle cx="5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="19" cy="12" r="2" /><circle cx="5" cy="19" r="2" /><circle cx="12" cy="19" r="2" /><circle cx="19" cy="19" r="2" /></svg></button>
        <button onClick={() => tilKonto('hjem')} style="border:none;background:none;padding:0;cursor:pointer" title="Skjold-konto"><Avatar bilde={konto.bilde} navn={navn || konto.epost} px={38} /></button>
      </header>

      {treff || alle ? (
        <div class="inn cloud-alle">
          <h1 style="text-align:center;margin:10px 0 24px;font-size:30px">{treff ? 'Treff' : 'Alle apper og tjenester'}</h1>
          <div class="ca-grid">{(treff || appListe).map((a) => <App key={a.navn + a.href} {...a} />)}</div>
          {treff && !treff.length && <p style={S.liten + ';text-align:center'}>Ingen treff for «{sok}».</p>}
        </div>
      ) : (
        <div class="inn cloud-grid">
          <section class="cw cw-konto" style="grid-column:span 4">
            <Avatar bilde={konto.bilde} navn={navn || konto.epost} px={92} />
            <b style="font-size:22px;margin-top:10px">{navn}</b>
            <span style={S.liten + ';font-size:13px'}>{konto.epost}</span>
            <span class="mono" style="font-size:10.5px;letter-spacing:.16em;color:var(--gull);margin-top:6px">SKJOLD-KONTO</span>
            <span style={`font-size:12.5px;margin-top:10px;color:${konto.tofa.aktiv ? 'var(--gronn)' : 'var(--gull)'}`}>{konto.tofa.aktiv ? '✓ Totrinnsbekreftelse er på' : 'Slå på totrinnsbekreftelse ›'}</span>
            <button onClick={() => tilKonto(konto.tofa.aktiv ? 'hjem' : 'sikkerhet')} class="cw-l" style="margin-top:12px">Administrer konto</button>
          </section>

          <Widget kl="span8" tittel="Skjold-hjem" under={`${steder.length} hjem · ${enheter} enheter · ${paNett} på nett`} ik={IK.hjem} lenke={['Åpne', '/']}>
            <div class="cw-hjem">
              {steder.map((s) => (
                <a key={s.id} href="/" class="cw-sted">
                  <span style="display:flex;align-items:center;gap:8px"><i style={`width:8px;height:8px;border-radius:4px;background:${s.online ? 'var(--gronn)' : '#6b6b70'}`} /><b>{s.navn}</b></span>
                  <span style={S.liten}>{s.rolle === 'eier' ? 'Du eier' : 'Delt med deg'}</span>
                  <span style="font-size:26px;font-weight:600;margin-top:auto">{s.online}<span style="font-size:14px;color:var(--demp);font-weight:400"> / {s.enheter} enheter</span></span>
                </a>))}
              {!steder.length && <span style={S.liten}>Ingen hjem ennå. <a href="/konto/?side=deling">Lag et hjem</a></span>}
            </div>
          </Widget>

          <Widget kl="span4" tittel="Apper" ik={IK.grid} lenke={['Alle', () => setAlle(true)]}>
            <div class="ca-grid liten">{appListe.slice(0, 9).map((a) => <App key={a.navn + a.href} {...a} />)}</div>
          </Widget>

          <Widget kl="span8" tittel="Tjenester" under={liste ? `${tj.length} tjenester · homelab, backup, musikk og medier` : 'Henter …'} ik={IK.cloud} lenke={['Legg til', () => setSkjema(ny())]}>
            {liste && !tj.length ? (
              <div style="display:flex;flex-direction:column;gap:10px;align-items:flex-start">
                <span style={S.liten + ';font-size:13.5px'}>Legg inn Proxmox, backupen på hytta, Skjold Musikk, Skjold Media og resten – du ser alt her, og om det svarer.</span>
                <span style="display:flex;gap:8px;flex-wrap:wrap"><button onClick={() => setSkjema(ny())} style={S.gull}>Legg til en tjeneste</button><a href="/koble" style={S.knapp + ';display:inline-flex;align-items:center;text-decoration:none;color:var(--tekst)'}>Koble til en server med kode</a></span>
              </div>
            ) : (
              <div class="cr-liste">{tj.map((t) => rediger
                ? <button key={t.id} class="cr" style="border:1px dashed rgba(240,196,106,.4);background:none;cursor:pointer;font:inherit;text-align:left" onClick={() => setSkjema(t)}><Ikon type={t.type} px={34} /><span style="flex:1;min-width:0"><b style="font-size:14px">{t.navn}</b><br /><span style={S.liten}>Trykk for å endre eller fjerne</span></span></button>
                : <StatusRad key={t.id} t={t} skjold={skjoldOpphav.has(opphav(t.url))} />)}</div>
            )}
          </Widget>

          {servere.length > 0 && <Widget kl="span12" tittel="Koblede servere" under="Del med familien – de får egen bruker med navn og profilbilde" ik={IK.koble} farge="#b04a9a" lenke={['Koble til ny', '/koble']}>
            <div class="cw-admin">{servere.map((sv) => (
              <div key={sv.id} class="cw-adm" style="cursor:default">
                <b>{sv.name}</b><span style={S.liten}>{sv.remote ? sv.remote.hostname : 'Bare på hjemmenettet'} · delt med {sv.medlemmer.length - 1}</span>
                <span style="display:flex;margin-top:6px">{sv.medlemmer.slice(0, 6).map((m, i) => <span key={m.epost} style={`margin-left:${i ? -8 : 0}px;border:2px solid #161618;border-radius:50%`}><Avatar navn={m.navn || m.epost} px={26} /></span>)}</span>
                <button onClick={() => setDeler(sv)} class="cw-l" style="align-self:flex-start;margin-top:8px">Del med …</button>
              </div>))}</div>
          </Widget>}

          <Widget kl="span12" tittel="Administrasjon" under="Brukere, tilgang og innstillinger for Skjold Cloud, Musikk, Media, Skriv og Notat" ik={IK.sikker} farge="#e8564a">
            <div class="cw-admin">
              {admin && <a href="/konto/?side=admin" class="cw-adm"><b>Skjold Cloud – Administrasjon</b><span style={S.liten}>Valhalla: brukere, hjem, enheter, tjenester, sikkerhet, logg og vedlikehold</span></a>}
              <a href="/konto/?side=apper" class="cw-adm"><b>Tilkoblede apper</b><span style={S.liten}>«Logg inn med Skjold»: apper du har godkjent og egne apper ({apper.length})</span></a>
              <a href="/konto/?side=sikkerhet" class="cw-adm"><b>Sikkerhet</b><span style={S.liten}>Passkeys, kodeapp, påloggede enheter og aktivitet</span></a>
              {musikk ? <a href={musikk.url} target="_blank" rel="noopener noreferrer" class="cw-adm"><b>Skjold Musikk</b><span style={S.liten}>Brukere, kilder (Navidrome, Jellyfin, Plex) og Yubal – i Musikk under Innstillinger</span></a>
                : <button onClick={() => setSkjema({ ...ny(), navn: 'Skjold Musikk', type: 'musikk', url: 'https://' })} class="cw-adm"><b>Skjold Musikk</b><span style={S.liten}>Legg til serveren for å administrere den herfra</span></button>}
              {skriv ? <a href={skriv.url} target="_blank" rel="noopener noreferrer" class="cw-adm"><b>Skjold Skriv</b><span style={S.liten}>Brukere, roller, e-post, backup og domene – i Skriv under Administrasjon</span></a>
                : <button onClick={() => setSkjema({ ...ny(), navn: 'Skjold Skriv', type: 'dokumenter', url: 'https://' })} class="cw-adm"><b>Skjold Skriv</b><span style={S.liten}>LaTeX-rapporter med kretsskjema og samarbeid. Legg til serveren</span></button>}
              {notat ? <a href={notat.url} target="_blank" rel="noopener noreferrer" class="cw-adm"><b>Skjold Notat</b><span style={S.liten}>Personer, AI, backup og publisering – i Notat under Innstillinger</span></a>
                : <button onClick={() => setSkjema({ ...ny(), navn: 'Skjold Notat', type: 'dokumenter', url: 'https://' })} class="cw-adm"><b>Skjold Notat</b><span style={S.liten}>Notater, databaser og kalender. Legg til serveren</span></button>}
              {media ? <a href={media.url} target="_blank" rel="noopener noreferrer" class="cw-adm"><b>Skjold Media</b><span style={S.liten}>Brukere, bibliotek og Skjold-ID – i Media under Innstillinger</span></a>
                : <a href="/koble" class="cw-adm"><b>Skjold Media</b><span style={S.liten}>Koble til serveren med koden som vises i Media</span></a>}
            </div>
          </Widget>
        </div>
      )}
      <div style="display:flex;justify-content:center;gap:10px;padding:8px 0 40px">
        <button onClick={() => setSkjema(ny())} class="cloud-pille">+ Legg til tjeneste</button>
        <button onClick={() => { setAlle(false); setSok(''); setRediger(!rediger); }} class="cloud-pille" style={rediger ? 'background:var(--gull);color:#0b0b0c;border-color:var(--gull)' : ''}>{rediger ? 'Ferdig' : 'Tilpass'}</button>
      </div>
      {deler && <Deling srv={deler} ferdig={(s) => { setDeler(null); if (s) setServere(servere.map((x) => (x.id === s.id ? s : x))); }} />}
      {skjema && <Skjema t={skjema} avbryt={() => setSkjema(null)}
        lagre={(t) => void lagreAlle(t.id ? tj.map((x) => (x.id === t.id ? t : x)) : [...tj, t])}
        slett={skjema.id ? () => void lagreAlle(tj.filter((x) => x.id !== skjema.id)) : undefined} />}
    </div>);
}
