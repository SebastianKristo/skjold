// Skjold Cloud (dashbordet) og Tilkoblede apper («Logg inn med Skjold») på kontosiden.
// API: /api/hjem/konto/tjenester og /api/hjem/konto/apper (skjold/sky). Tjenestene ligger i kontoen, så de er de samme
// på alle enheter du logger inn på.
import { useEffect, useState } from 'preact/hooks';
import { kall, S, visMelding, tid } from './felles';
import { Avatar } from './nye';
import { logo, privatVert, produktFor, visningsnavn, type Produkt } from './produkter';

export interface Tjeneste { id: string; navn: string; url: string; type: string; notat: string; sted: string; server?: boolean; deltAv?: string; kind?: string }
export interface Medlem { epost: string; navn: string; bilde: string; rolle: 'owner' | 'admin' | 'member'; lagtTil: number }
export interface Server { id: string; name: string; kind: string; version: string; remote: { hostname: string; url: string } | null; urls?: { remote: string; local: string[] }; sist: number; laget?: number; medlemmer: Medlem[] }
export interface Klient { id: string; navn: string; redirects: string[]; opprettet: number }
export interface Samtykke { klient: string; navn: string; t: number; vert: string; scopes: string[] }
interface StedKort { id: string; navn: string; rolle: string; enheter: number; online: number }

/** Typene, med farge og ikon (SVG-sti, 24 × 24). */
type Type = { n: string; farge: string; ik: string };
export const TYPER: Record<string, Type> = {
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

export function Ikon({ type, px = 44 }: { type: string; px?: number }) {
  const t = TYPER[type] ?? TYPER.annet!;
  return <span style={`width:${px}px;height:${px}px;flex-shrink:0;border-radius:${px * 0.28}px;display:flex;align-items:center;justify-content:center;background:${t.farge}22;border:1px solid ${t.farge}55;color:${t.farge}`}>
    <svg width={px * 0.5} height={px * 0.5} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d={t.ik} /></svg></span>;
}

/** Logoen til Skjold-produktet, ellers typeikonet (Proxmox, Home Assistant …). */
export function TjenesteIkon({ t, px = 44 }: { t: Tjeneste; px?: number }) {
  const p = produktFor(t);
  return p ? <img src={logo(p.id)} alt="" width={px} height={px} style={`width:${px}px;height:${px}px;flex-shrink:0;border-radius:${px * 0.225}px`} /> : <Ikon type={t.type} px={px} />;
}

export const vert = (u: string) => { try { return new URL(u).host; } catch { return u; } };
/** Adressen slik den vises i lista: vertsnavnet, eller «Hjemmenettet» for private adresser (full adresse i detaljene). */
export const visVert = (u: string) => { const h = vert(u); return privatVert(h) ? 'Hjemmenettet' : h; };
/** Notatet uten private adresser («· hjemme: 172.19.0.2:7979» → «· også hjemme»), og med produktnavn i stedet for kind. */
export function rentNotat(t: Tjeneste, p: Produkt | null): string {
  let n = (t.notat || '').replace(/\s*·\s*hjemme:\s*\S+/i, (m) => (privatVert(m.replace(/^.*hjemme:\s*/i, '')) ? ' · også hjemme' : m));
  if (p) n = n.replace(/^skjold-[a-z-]+/, p.navn);
  return n.trim();
}
export const opphav = (u: string) => { try { return new URL(u).origin; } catch { return ''; } };

/** På nett? Siden er https, så http-adresser (hjemmenettet) kan ikke sjekkes herfra. */
export function useStatus(url: string): 'sjekker' | 'oppe' | 'nede' | 'lokal' {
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
      <TjenesteIkon t={t} />
      <span style="flex:1;min-width:0;display:flex;flex-direction:column;gap:2px">
        <b style="font-size:15.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">{visningsnavn(t, produktFor(t))}</b>
        <span style={S.liten + ';white-space:nowrap;overflow:hidden;text-overflow:ellipsis'} title={t.url}>{rentNotat(t, produktFor(t)) || visVert(t.url)}</span>
        <span style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:3px">
          <span style={`display:inline-flex;align-items:center;gap:6px;font-size:11.5px;color:${prikk[0]}`}><i style={`width:7px;height:7px;border-radius:4px;background:${prikk[0]}`} />{prikk[1]}</span>
          {t.sted && <span class="mono" style="font-size:10px;letter-spacing:.08em;padding:2px 7px;border-radius:6px;background:#1d1d1f;color:var(--demp)">{t.sted.toUpperCase()}</span>}
          {skjold && <span class="mono" style="font-size:10px;letter-spacing:.08em;padding:2px 7px;border-radius:6px;background:rgba(240,196,106,.14);color:var(--gull)">LOGG INN MED SKJOLD</span>}
        </span>
      </span>
      {rediger ? <button onClick={rediger} style={S.knapp + ';position:relative;height:36px'}>Rediger</button> : <span style="color:var(--demp)">↗</span>}
    </div>);
}

export function Skjema({ t, lagre, slett, avbryt }: { t: Tjeneste; lagre: (t: Tjeneste) => void; slett?: () => void; avbryt: () => void }) {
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
          <p style={S.liten + ';font-size:14px'}>Homelab, hyttebackup, musikk, medier og smarthjem – samlet her, og like på alle enhetene du logger inn på. Adressen er <b>hjem.skjold-lab.com</b>.</p></div>
        <button onClick={() => setRediger(!rediger)} style={S.knapp}>{rediger ? 'Ferdig' : 'Rediger'}</button>
        <button onClick={() => setSkjema(ny())} style={S.gull}>Legg til</button>
      </div>

      <section style="display:flex;flex-direction:column;gap:10px">
        <span class="mono" style="font-size:11px;letter-spacing:.14em;color:var(--demp)">SKJOLD</span>
        <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:12px">
          {steder.map((s) => (
            <a key={s.id} href={'/lyd/?sted=' + encodeURIComponent(s.id)} style={S.kort + ';flex-direction:row;align-items:center;gap:14px;padding:16px 18px;text-decoration:none;color:var(--tekst)'}>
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
export function Deling({ srv, ferdig }: { srv: Server; ferdig: (s: Server | null) => void }) {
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
