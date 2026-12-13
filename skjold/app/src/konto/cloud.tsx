// Skjold Cloud (dashbordet) og Tilkoblede apper («Logg inn med Skjold») på kontosiden.
// API: /api/hjem/konto/tjenester og /api/hjem/konto/apper (skjold/sky). Tjenestene ligger i kontoen, så de er de samme
// på alle enheter du logger inn på.
import { useEffect, useState } from 'preact/hooks';
import { kall, S, visMelding, tid } from './felles';
import { TilgangTabell } from './personer';
import { Avatar } from './nye';
import { Felt, Hjelp, Kort, Logo, Pille, Prikkmeny, Rad, Sidehode, Tabell, Td, Tr, spor } from './ui';
import type { Tone } from './ui';
import { FamilieKort, type Familie } from './familie';
import { logo, privatVert, produktFor, visningsnavn, type Produkt } from './produkter';

export interface Tjeneste { id: string; navn: string; url: string; type: string; notat: string; sted: string; server?: boolean; deltAv?: string; kind?: string }
export interface Medlem { epost: string; navn: string; bilde: string; rolle: 'owner' | 'admin' | 'member'; lagtTil: number }
/** Tilgang til de andre serverne som eieren velger (f.eks. at Skjold Backup kan lese dem). «arvet» = koblet før valget fantes: alle. */
interface Valgt { scope: string; tekst: string; til: string[] | '*' | 'arvet' }
export interface Server { id: string; name: string; kind: string; version: string; urls?: { remote?: string; local?: string[] }; remote: { hostname: string; url: string } | null; sist: number; laget?: number; medlemmer: Medlem[]; tilgang?: Valgt[] }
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
  bilder: { n: 'Bilder', farge: '#e0705a', ik: 'M4 5h16v14H4zM4 15l4-4 4 4 3-3 5 5M15 9.5h.01' },
  filer: { n: 'Filer', farge: '#e0705a', ik: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z' },
  dokumenter: { n: 'Dokumenter', farge: '#7a8cff', ik: 'M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6' },
  smarthjem: { n: 'Smarthjem', farge: '#e0952a', ik: 'M3 11l9-7 9 7M5 10v10h14V10M10 20v-5h4v5' },
  nettverk: { n: 'Nettverk', farge: '#2fa39a', ik: 'M12 20h.01M8.5 16.5a5 5 0 0 1 7 0M5 13a10 10 0 0 1 14 0M2 9.5a15 15 0 0 1 20 0' },
  annet: { n: 'Annet', farge: '#6b6b70', ik: 'M5 12h.01M12 12h.01M19 12h.01' },
};
const REKKE = ['homelab', 'backup', 'musikk', 'medier', 'bilder', 'filer', 'dokumenter', 'smarthjem', 'nettverk', 'annet'];

/** Hurtigvalg: vanlige tjenester med standard port og type. */
const FORSLAG: [string, string, string][] = [
  ['Skjold Musikk', 'musikk', ':4747'], ['Skjold Media', 'medier', ''], ['Skjold Bilder', 'bilder', ':2283'], ['Skjold Drive', 'filer', ':8484'], ['Skjold Kontor', 'dokumenter', ':9980'], ['Immich', 'bilder', ':2283'], ['Skjold Skriv', 'dokumenter', ':8080'], ['Skjold Notat', 'dokumenter', ''], ['Skjold Stack', 'homelab', ':7575'], ['Skjold Backup', 'backup', ':8090'], ['Proxmox', 'homelab', ':8006'], ['Proxmox Backup', 'backup', ':8007'],
  ['Portainer', 'homelab', ':9443'], ['Unraid', 'homelab', ''], ['TrueNAS', 'homelab', ''], ['Home Assistant', 'smarthjem', ':8123'],
  ['Homey', 'smarthjem', ''], ['Navidrome', 'musikk', ':4533'], ['Lyrion', 'musikk', ':9000'], ['Jellyfin', 'medier', ':8096'],
  ['Plex', 'medier', ':32400'], ['UniFi', 'nettverk', ''], ['Nextcloud', 'backup', ''],
];

/** Logoen til en Skjold-tjeneste ut fra navnet (eller null for andre tjenester). */
function logoFor(navn = ''): string | null {
  const n = navn.toLowerCase();
  for (const [re, l] of [[/musikk|klang/, 'musikk'], [/media/, 'media'], [/bilder/, 'bilder'], [/skriv|kobling/, 'skriv'], [/notat|marg/, 'notat'],
    [/stack|labdeck/, 'stack'], [/drive/, 'drive'], [/kontor/, 'kontor'], [/skjold backup|hytte/, 'backup'], [/glimt/, 'glimt'], [/kalender/, 'kalender'], [/skjold ?lab|homelab/, 'lab'], [/skjold-hjem/, 'hjem']] as [RegExp, string][]) if (re.test(n)) return l;
  return null;
}

export function Ikon({ type, px = 44, navn }: { type: string; px?: number; navn?: string }) {
  const logo = logoFor(navn);
  if (logo) return <img src={'/logo/tjenester/' + logo + '.png?v=6'} alt="" width={px} height={px} style={`width:${px}px;height:${px}px;flex-shrink:0;border-radius:${px * 0.28}px;object-fit:cover;background:#141415`} />;
  const t = TYPER[type] ?? TYPER.annet!;
  return <span style={`width:${px}px;height:${px}px;flex-shrink:0;border-radius:${px * 0.28}px;display:flex;align-items:center;justify-content:center;background:${t.farge}22;border:1px solid ${t.farge}55;color:${t.farge}`}>
    <svg width={px * 0.5} height={px * 0.5} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d={t.ik} /></svg></span>;
}

/** Logoen til Skjold-produktet, ellers typeikonet (Proxmox, Home Assistant …). */
export function TjenesteIkon({ t, px = 44 }: { t: Tjeneste; px?: number }) {
  const p = produktFor(t);
  return p ? <img src={logo(p.id)} alt="" width={px} height={px} style={`width:${px}px;height:${px}px;flex-shrink:0;border-radius:${px * 0.225}px`} /> : <Ikon type={t.type} px={px} navn={t.navn + ' ' + (t.notat || '')} />;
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
/** Status sjekket fra Skjold Cloud (Cloudflare). Hentes én gang i minuttet og deles av alle flisene. */
let skyStatus: { tid: number; p: Promise<Record<string, string>> } | null = null;
function hentSkyStatus(): Promise<Record<string, string>> {
  if (!skyStatus || Date.now() - skyStatus.tid > 60000) {
    skyStatus = { tid: Date.now(), p: kall<{ status: Record<string, string> }>('GET', '/api/hjem/konto/tjenester/status').then((r) => r.status || {}, () => ({})) };
  }
  return skyStatus.p;
}

/** Først fra nettleseren. Svarer den ikke (f.eks. fordi DNS-en hjemme ikke kjenner adressen ennå), spør vi Skjold Cloud. */
export function useStatus(url: string, id?: string): 'sjekker' | 'oppe' | 'nede' | 'lokal' {
  const [s, setS] = useState<'sjekker' | 'oppe' | 'nede' | 'lokal'>('sjekker');
  useEffect(() => {
    if (location.protocol === 'https:' && url.startsWith('http:')) { setS('lokal'); return; }
    let ferdig = false;
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 5000);
    const fraSky = () => (id ? hentSkyStatus() : Promise.resolve({} as Record<string, string>)).then((m) => { if (!ferdig) setS(m[id || ''] === 'oppe' ? 'oppe' : 'nede'); });
    fetch(url, { mode: 'no-cors', cache: 'no-store', signal: ctl.signal }).then(() => { if (!ferdig) setS('oppe'); }, fraSky).finally(() => clearTimeout(t));
    return () => { ferdig = true; ctl.abort(); clearTimeout(t); };
  }, [url, id]);
  return s;
}

function Flis({ t, skjold, rediger }: { t: Tjeneste; skjold: boolean; rediger?: () => void }) {
  const st = useStatus(t.url, t.id);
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
  const [navn, setNavn] = useState(''), [redir, setRedir] = useState(''), [ny, setNy] = useState<{ klient: Klient; hemmelighet: string } | null>(null), [skjemaApen, setSkjemaApen] = useState(false);
  const last = async () => { try { setD(await kall('GET', '/api/hjem/konto/apper')); } catch (e) { visMelding((e as Error).message); } };
  useEffect(() => { void last(); }, []);
  const lag = async () => {
    try {
      const r = await kall<{ klient: Klient; hemmelighet: string }>('POST', '/api/hjem/konto/apper', { navn, redirects: redir.split(/\s+/).filter(Boolean) });
      setNy(r); setNavn(''); setRedir(''); setSkjemaApen(false); await last();
    } catch (e) { visMelding((e as Error).message); }
  };
  const kopier = (t: string) => { void navigator.clipboard?.writeText(t).then(() => visMelding('Kopiert')); };
  const Kopi = ({ n, v }: { n: string; v: string }) => (
    <Felt etikett={n} handl={<button onClick={() => kopier(v)} class="k-knapp liten">Kopier</button>}><code style="min-width:0;overflow-wrap:anywhere;font-size:12.5px;white-space:normal">{v}</code></Felt>);
  if (!d) return <span style={S.liten}>Henter …</span>;
  const lagApen = !ny && (skjemaApen || d.klienter.length === 0);
  return (
    <div class="inn k-side">
      <Sidehode tittel="Tilkoblede apper" under="Med «Logg inn med Skjold» bruker du Skjold-kontoen i andre tjenester. Appene får navnet, profilbildet og e-postadressen din – aldri hjemmene eller enhetene." />
      <div class="k-to">
        <div class="k-kol">
          <Kort tittel="Apper du har godkjent" antall={d.samtykker.length}>
            {d.samtykker.length ? d.samtykker.map((x) => (
              <Rad key={x.klient} ikon={<Flate d={IKA.app} />} tittel={x.navn} status={(x.scopes || []).includes('skjold.godkjenn') ? <Pille tone="gull" title="Kan godkjenne innlogginger">GODKJENNER</Pille> : undefined} linje={x.vert + ' · godkjent ' + tid(x.t)}>
                <Prikkmeny valg={[{ tekst: 'Fjern tilgang', fare: true, gjor: () => void kall('DELETE', '/api/hjem/konto/apper/samtykke/' + x.klient).then(() => { visMelding('Tilgangen er fjernet'); void last(); }) }]} />
              </Rad>))
              : <span class="k-tom">Ingen ennå.</span>}
          </Kort>
        </div>
        <div class="k-kol">
          <Kort tittel="Dine apper" antall={d.klienter.length} hjelp={'For egne tjenester, for eksempel en Skjold Media-server på hjemmenettet. Appen kobles til med OpenID Connect: utsteder ' + location.origin + ', med klient-ID og hemmelighet herfra.'}
            handl={!lagApen && !ny ? <button class="k-knapp gull" onClick={() => setSkjemaApen(true)}>+ Lag app</button> : undefined}>
            {ny && <div style="display:flex;flex-direction:column;border:1px solid #5a4420;border-radius:14px;padding:4px 14px;margin-bottom:10px;background:#1c170d">
              <span style="font-size:13.5px;padding:10px 0 4px;color:var(--gull)">«{ny.klient.navn}» er laget. Hemmeligheten vises bare nå – kopier den til appen.</span>
              <Kopi n="Utsteder" v={location.origin} /><Kopi n="Klient-ID" v={ny.klient.id} /><Kopi n="Hemmelighet" v={ny.hemmelighet} />
              <button onClick={() => setNy(null)} class="k-knapp" style="align-self:flex-start;margin:10px 0">Ferdig</button></div>}
            {d.klienter.map((k) => (
              <Rad key={k.id} ikon={<Flate d={IKA.kode} />} tittel={k.navn} linje={<><span class="mono">{k.id}</span> · {k.redirects.join(' · ')}</>}>
                <Prikkmeny valg={[
                  { tekst: 'Kopier klient-ID', gjor: () => kopier(k.id) },
                  { tekst: 'Ny hemmelighet', gjor: () => { if (confirm('Lage ny hemmelighet? Den gamle slutter å virke med en gang.')) void kall<{ klient: Klient; hemmelighet: string }>('POST', '/api/hjem/konto/apper/' + k.id + '/ny-hemmelighet').then(setNy); } },
                  { tekst: 'Slett', fare: true, gjor: () => { if (confirm('Slette «' + k.navn + '»? Innloggingen i appen slutter å virke.')) void kall('DELETE', '/api/hjem/konto/apper/' + k.id).then(() => { visMelding('Slettet'); void last(); }); } }]} />
              </Rad>))}
            {lagApen && <div style="display:flex;flex-direction:column;gap:8px;margin-top:8px">
              <input value={navn} onInput={(e) => setNavn(e.currentTarget.value)} placeholder="Navn, f.eks. Skjold Media hjemme" class="k-felt" />
              <textarea value={redir} onInput={(e) => setRedir(e.currentTarget.value)} placeholder={'Redirect-URI (én per linje)\nhttps://media.eksempel.no/api/auth/skjold/callback'} rows={3} class="k-felt mono" style="height:auto;padding:10px 12px;font-size:12.5px" />
              <span style="display:flex;gap:8px"><button onClick={() => void lag()} disabled={!navn.trim() || !redir.trim()} class="k-knapp gull">Lag app</button>{d.klienter.length > 0 && <button class="k-knapp" onClick={() => { setNavn(''); setRedir(''); setSkjemaApen(false); }}>Avbryt</button>}</span>
            </div>}
          </Kort>
        </div>
      </div>
    </div>);
}

const IKA = { app: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z', kode: 'M8 8l-4 4 4 4M16 8l4 4-4 4M13 6l-2 12' };
const Flate = ({ d }: { d: string }) => <Logo d={d} tone="demp" />;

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

// ---------- Skjold Cloud-dashbordet (hele siden, som iCloud og Google: fliser for konto, hjem, apper og tjenester) ----------

export interface CloudKonto { epost: string; navn: string; bilde: string; tofa: { aktiv: boolean; passkeys: unknown[] } }

/**
 * En flis: tittel med ikon, valgfri lenke eller handlinger øverst til høyre og innhold.
 * `antall` og `hjelp` («?») står ved tittelen, så forklaringen ikke tar plass i flisen.
 */
function Widget({ tittel, under, ik, farge = '#f0c46a', lenke, handl, antall, hjelp, children, kl = '', id }: { tittel: string; under?: string; ik: string; farge?: string; lenke?: [string, string | (() => void)]; handl?: preact.ComponentChildren; antall?: number; hjelp?: string; children: preact.ComponentChildren; kl?: string; id?: string }) {
  return (
    <section class={'cw ' + kl} id={id} style={id ? 'scroll-margin-top:20px' : undefined}>
      <header class="cw-h">
        <span class="cw-ik" style={`background:${farge}22;border-color:${farge}55;color:${farge}`}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d={ik} /></svg></span>
        <span class="cw-t"><span class="cw-tn"><b>{tittel}</b>{antall !== undefined && <span class="k-antall">{antall}</span>}{hjelp && <Hjelp tekst={hjelp} />}</span>{under && <span class="cw-u">{under}</span>}</span>
        {lenke && (typeof lenke[1] === 'string' ? <a href={lenke[1]} class="cw-l">{lenke[0]}</a> : <button onClick={lenke[1]} class="cw-l">{lenke[0]}</button>)}
        {handl && <span class="cw-handl">{handl}</span>}
      </header>
      <div class="cw-b">{children}</div>
    </section>);
}

/** Skjold-tjenestene en koblet server kan være (samme liste som SERVERTYPER i skjold/sky), med logo og rekkefølge. */
const SERVERTYPER: Record<string, { navn: string; logo: string }> = {
  'skjold-media': { navn: 'Skjold Media', logo: 'media' }, 'skjold-musikk': { navn: 'Skjold Musikk', logo: 'musikk' },
  'skjold-bilder': { navn: 'Skjold Bilder', logo: 'bilder' }, 'skjold-drive': { navn: 'Skjold Drive', logo: 'drive' },
  'skjold-kontor': { navn: 'Skjold Kontor', logo: 'kontor' }, 'skjold-skriv': { navn: 'Skjold Skriv', logo: 'skriv' },
  'skjold-notat': { navn: 'Skjold Notat', logo: 'notat' }, 'skjold-stack': { navn: 'Skjold Stack', logo: 'stack' },
  'skjold-backup': { navn: 'Skjold Backup', logo: 'backup' }, 'skjold-lab': { navn: 'Skjold Lab', logo: 'lab' },
  'skjold-kalender': { navn: 'Skjold Kalender', logo: 'kalender' }, 'skjold-glimt': { navn: 'Skjold Glimt', logo: 'glimt' },
};
const SERVERREKKE = Object.keys(SERVERTYPER);

/** Servernavnet, hvis det sier noe mer enn produktet («Skjold», «Skjold Media» og container-ID-er sier ingenting). */
function egetNavn(sv: Server): string {
  const n = (sv.name || '').trim(), p = SERVERTYPER[sv.kind]?.navn || '';
  if (!n || /^skjold$/i.test(n) || /^([0-9a-f]{12}|[0-9a-f]{64})$/i.test(n)) return '';
  if (p && (n.toLowerCase() === p.toLowerCase() || n.toLowerCase() === p.replace(/^Skjold /, '').toLowerCase())) return '';
  return n;
}

/** Tid siden et tidspunkt (sekunder), kort: «nå», «12 min», «3 t», «4 d». */
function siden(t: number | null | undefined): string {
  if (!t) return '';
  const s = Math.max(0, Math.floor(Date.now() / 1000) - t);
  return s < 120 ? 'nå' : s < 3600 ? Math.floor(s / 60) + ' min' : s < 86400 ? Math.floor(s / 3600) + ' t' : s < 86400 * 60 ? Math.floor(s / 86400) + ' d' : tid(t);
}

/** Koblede servere: én rad per server, sortert etter tjeneste. Like tjenester skilles med servernavnet. */
function Serverliste({ servere, delMed, byttAdresse, fjern }: { servere: Server[]; delMed: (sv: Server) => void; byttAdresse: (sv: Server) => void; fjern: (sv: Server, navn: string) => void }) {
  const [sky, setSky] = useState<Record<string, string>>({});
  useEffect(() => { void hentSkyStatus().then(setSky); }, []);
  const rekke = (k: string) => { const i = SERVERREKKE.indexOf(k); return i < 0 ? 99 : i; };
  const sortert = [...servere].sort((a, b) => rekke(a.kind) - rekke(b.kind) || (egetNavn(a) || a.name).localeCompare(egetNavn(b) || b.name, 'nb'));
  const antall = (k: string) => servere.filter((x) => x.kind === k).length;
  return (
    <div class="cs-srv"><Tabell kol={['Tjeneste', 'Adresse', 'Delt med', 'Status', '']} mal="minmax(0,1.25fr) minmax(0,1.2fr) 132px 128px 36px">
      {sortert.map((sv, i) => {
        const p = SERVERTYPER[sv.kind], eget = egetNavn(sv);
        const like = antall(sv.kind) > 1;
        // Flere av samme tjeneste: «Backup · hytte». Ellers produktnavnet, med servernavnet under.
        const tittel = p ? (like ? p.navn.replace(/^Skjold /, '') + ' · ' + (eget || sv.remote?.hostname.split('.')[0] || String(i + 1)) : p.navn) : sv.name || sv.kind;
        const linje = [!like && eget ? eget : '', sv.version ? 'v' + sv.version.replace(/^v/, '') : ''].filter(Boolean).join(' · ');
        const andre = sv.medlemmer.filter((m) => m.rolle !== 'owner');
        const url = sv.remote?.url || sv.urls?.remote || sv.urls?.local?.[0] || '';
        // Uten Skjold-tunnel kan serveren ha sin egen offentlige adresse (f.eks. KLANG_PUBLIC_URL). Den vises i stedet for «Bare hjemmenettet».
        const egen = !sv.remote ? egenAdresse(sv.urls?.remote) : null;
        const nyss = !!sv.sist && Date.now() / 1000 - sv.sist < 900;
        const st: [Tone, string, string] = sky[sv.id] === 'oppe' || (!sky[sv.id] && nyss) ? ['gronn', 'PÅ NETT', 'Sist sett ' + tid(sv.sist)]
          : sky[sv.id] === 'nede' ? ['rod', 'SVARER IKKE', 'Sist sett ' + tid(sv.sist)]
          : ['demp', sv.sist ? 'SETT ' + siden(sv.sist).toUpperCase() : 'IKKE SETT', sv.sist ? 'Sist sett ' + tid(sv.sist) : 'Har ikke meldt seg ennå'];
        return (
          <Tr key={sv.id}>
            <Td kl="hoved">{p ? <img class="k-logo cs-logo" src={'/logo/tjenester/' + p.logo + '.png?v=6'} alt="" /> : <Logo d={IKS.server} tone="demp" />}
              <span class="k-navn"><b title={sv.name}>{tittel}</b>{linje && <span>{linje}</span>}</span></Td>
            <Td e="Adresse">{sv.remote ? <a href={sv.remote.url} target="_blank" rel="noopener noreferrer" class="cs-adr">{sv.remote.hostname}</a> : egen ? <span title="Serverens egen adresse, ikke en Skjold-tunnel"><a href={egen.url} target="_blank" rel="noopener noreferrer" class="cs-adr">{egen.vert}</a> <span class="cs-adr demp">· egen adresse</span></span>
              : <span class="cs-adr demp">Bare hjemmenettet</span>}</Td>
            <Td e="Delt med">{andre.length ? <span class="cs-av" title={andre.map((m) => m.navn || m.epost).join(', ')}>
              {andre.slice(0, 4).map((m) => <span key={m.epost} class="cs-av-i"><Avatar navn={m.navn || m.epost} px={24} ring={false} /></span>)}
              {andre.length > 4 && <span class="cs-av-i cs-pluss">+{andre.length - 4}</span>}</span>
              : <span class="cs-adr demp">Bare deg</span>}</Td>
            <Td e="Status"><span class={'k-status ' + st[0]} title={st[2]}><i />{st[1]}</span></Td>
            <Td kl="slutt"><Prikkmeny tittel={'Valg for ' + tittel} valg={[
              { tekst: 'Åpne', ik: MIK.apne, av: !url, gjor: () => { window.open(url, '_blank', 'noopener'); } },
              { tekst: 'Del med …', ik: MIK.del, gjor: () => delMed(sv) },
              { tekst: 'Endre adresse', ik: MIK.adresse, av: !sv.remote, gjor: () => byttAdresse(sv) },
              { tekst: 'Fjern fra kontoen …', ik: MIK.fjern, fare: true, skille: true, gjor: () => fjern(sv, tittel) }]} /></Td>
          </Tr>);
      })}
    </Tabell></div>);
}
/** Stack per bolig: én Skjold Stack per bolig (skjold/sky, /api/hjem/stack/boliger). */
interface Bolig { id: string; server_id: string; navn: string; url: string; lokal: string[]; nett: string[]; standard: boolean; her: boolean; sett: number | null; pa_nett: boolean }
const MIK_STJERNE = 'M12 3l2.8 5.7 6.2.9-4.5 4.4 1 6.2-5.5-2.9-5.5 2.9 1-6.2L3 9.6l6.2-.9z', MIK_NAVN = 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4';
/** Boligene under Skjold Stack: navn, standard bolig og fjern. «Åpne Stack her» går via /stack, som finner boligen du er i. */
function StackBoliger({ endret }: { endret: () => void }) {
  const [boliger, setBoliger] = useState<Bolig[] | null>(null);
  const last = () => kall<{ boliger: Bolig[] }>('GET', '/api/hjem/stack/boliger').then((r) => setBoliger(r.boliger)).catch(() => setBoliger([]));
  useEffect(() => { void last(); }, []);
  const endre = async (b: Bolig, data: { navn?: string; standard?: boolean }, melding: string) => {
    try { await kall('PUT', `/api/hjem/stack/boliger/${b.id}`, data); visMelding(melding); await last(); } catch (e) { visMelding((e as Error).message); }
  };
  const nyttNavn = async (b: Bolig) => {
    const navn = await spor({ tittel: 'Gi boligen nytt navn', tekst: 'F.eks. «Leiligheten» eller «Hytta». Tomt bruker navnet fra Stack.', verdi: b.navn, plass: 'Navnet fra Stack', knapp: 'Lagre' });
    if (navn !== null) void endre(b, { navn: navn.trim() }, navn.trim() ? 'Boligen heter nå ' + navn.trim() : 'Bruker navnet fra Stack');
  };
  const fjern = async (b: Bolig) => {
    if (!confirm(`Fjerne «${b.navn}» fra kontoen?\n\nStack-en i boligen kobles fra Skjold Cloud: Skjold-adressen og «Logg inn med Skjold» slutter å virke der. Selve Stack-en og dataene blir ikke rørt.`)) return;
    try { await kall('DELETE', `/api/hjem/stack/boliger/${b.id}`); visMelding(`«${b.navn}» er fjernet`); await last(); endret(); } catch (e) { visMelding((e as Error).message); }
  };
  if (!boliger || !boliger.length) return null;
  return (
    <Widget kl="span12 flat" tittel="Boliger" under="Én Skjold Stack per bolig" antall={boliger.length} ik={IKS.server} farge="#8b8b86"
      hjelp="Hver bolig har sin egen Skjold Stack. «Åpne Stack her» finner boligen du er i ut fra internettlinjen, og prøver adressen på hjemmenettet først. Uten treff åpnes boligen du brukte sist, ellers standardboligen. Navnet settes i Stack (Innstillinger) eller her."
      handl={<a href="/stack" class="k-knapp liten gull">Åpne Stack her</a>}>
      <div class="cs-srv"><Tabell kol={['Bolig', 'Adresse', 'Status', '']} mal="minmax(0,1.3fr) minmax(0,1.2fr) 150px 36px">
        {boliger.map((b) => {
          const st: [Tone, string, string] = b.her ? ['gronn', 'HER NÅ', 'Du er på samme internettlinje som denne boligen']
            : b.pa_nett ? ['gronn', 'PÅ NETT', 'Sist sett ' + tid(b.sett || 0)] : ['demp', b.sett ? 'SETT ' + siden(b.sett).toUpperCase() : 'IKKE SETT', b.sett ? 'Sist sett ' + tid(b.sett) : 'Har ikke meldt seg ennå'];
          return (
            <Tr key={b.id}>
              <Td kl="hoved"><img class="k-logo cs-logo" src="/logo/tjenester/stack.png?v=6" alt="" />
                <span class="k-navn"><b>{b.navn}</b><span>{[b.standard ? 'Standard' : '', b.nett.join(', ')].filter(Boolean).join(' · ') || 'Skjold Stack'}</span></span></Td>
              <Td e="Adresse">{b.url ? <a href={b.url} target="_blank" rel="noopener noreferrer" class="cs-adr">{vert(b.url)}</a>
                : <span class="cs-adr demp">{b.lokal[0] ? vert(b.lokal[0]) + ' · bare hjemmenettet' : 'Bare hjemmenettet'}</span>}</Td>
              <Td e="Status"><span class={'k-status ' + st[0]} title={st[2]}><i />{st[1]}</span></Td>
              <Td kl="slutt"><Prikkmeny tittel={'Valg for ' + b.navn} valg={[
                { tekst: 'Åpne', ik: MIK.apne, gjor: () => { window.open('/stack?bolig=' + encodeURIComponent(b.id), '_blank', 'noopener'); } },
                { tekst: 'Gi nytt navn …', ik: MIK_NAVN, gjor: () => nyttNavn(b) },
                b.standard ? { tekst: 'Ikke standard', ik: MIK_STJERNE, gjor: () => void endre(b, { standard: false }, 'Ingen standardbolig') }
                  : { tekst: 'Bruk som standard', ik: MIK_STJERNE, gjor: () => void endre(b, { standard: true }, b.navn + ' er standard') },
                { tekst: 'Fjern fra kontoen …', ik: MIK.fjern, fare: true, skille: true, gjor: () => void fjern(b) }]} /></Td>
            </Tr>);
        })}
      </Tabell></div>
    </Widget>);
}
/** Servere (f.eks. Skjold Backup) som kan lese de andre serverne: eieren haker av hvilke. Typen er det serveren sier selv. */
function ServerTilgang({ servere, endret }: { servere: Server[]; endret: (s: Server) => void }) {
  const lesere = servere.filter((s) => s.tilgang?.length);
  if (!lesere.length) return null;
  const lagre = async (s: Server, scope: string, til: string[] | '*', melding: string) => {
    try { endret(await kall<Server>('PUT', `/api/hjem/konto/servere/${s.id}/tilgang`, { scope, til })); visMelding(melding); } catch (e) { visMelding((e as Error).message); }
  };
  return (
    <Widget kl="span12 flat" tittel="Tilgang mellom serverne" ik={IKS.server} farge="#8b8b86"
      hjelp="Hvilke servere Skjold Backup kan lese status og databasekopier fra. Bare servere du haker av. Typen er det serveren sier om seg selv, så hak bare av for servere du kjenner.">
      <div style="display:flex;flex-direction:column;gap:14px">
        {lesere.map((s) => s.tilgang!.map((v) => {
          const andre = servere.filter((x) => x.id !== s.id);
          const alle = v.til === '*' || v.til === 'arvet';
          const valgt = (id: string) => alle || (Array.isArray(v.til) && v.til.includes(id));
          const liste = (): string[] => (Array.isArray(v.til) ? v.til : v.til === 'arvet' ? andre.map((x) => x.id) : []);
          return (
            <fieldset key={s.id + v.scope} style="border:1px solid var(--linje);border-radius:14px;padding:12px 14px;margin:0">
              <legend style="padding:0 6px"><b>{s.name}</b> kan {v.tekst} fra:</legend>
              {v.til === 'arvet' && <p style={S.liten + ';margin:0 0 8px;color:var(--gull)'}>Koblet til før du kunne velge, så den kan lese alle serverne dine. Hak av for å velge selv.</p>}
              <div style="display:flex;flex-direction:column;gap:6px">
                {andre.map((x) => (
                  <label key={x.id} style="display:flex;gap:10px;align-items:center">
                    <input type="checkbox" checked={valgt(x.id)} disabled={v.til === '*'} style="width:18px;height:18px;accent-color:var(--gull)"
                      onChange={(e) => { const p = e.currentTarget.checked; const ny = p ? [...new Set([...liste(), x.id])] : liste().filter((y) => y !== x.id); void lagre(s, v.scope, ny, p ? `${s.name} kan lese ${x.name}` : `${s.name} kan ikke lese ${x.name} lenger`); }} />
                    <span>{x.name}</span></label>))}
                {!andre.length && <span style={S.liten}>Du har ingen andre servere koblet til.</span>}
                <label style="display:flex;gap:10px;align-items:center;margin-top:4px">
                  <input type="checkbox" checked={v.til === '*'} style="width:18px;height:18px;accent-color:var(--gull)"
                    onChange={(e) => void lagre(s, v.scope, e.currentTarget.checked ? '*' : andre.map((x) => x.id), e.currentTarget.checked ? `${s.name} kan lese alle serverne, også nye` : 'Nye servere må velges her')} />
                  <span>Også servere jeg kobler til senere</span></label>
              </div>
            </fieldset>);
        }))}
      </div>
    </Widget>);
}
/** Serverens egen offentlige https-adresse (vertsnavn og lenke), eller null. */
function egenAdresse(u?: string): { url: string; vert: string } | null {
  if (!u) return null;
  try { const x = new URL(u); return x.protocol === 'https:' ? { url: x.href, vert: x.host } : null; } catch { return null; }
}
const IKS = { server: 'M4 5h16v5H4zM4 14h16v5H4zM7 7.5h.01M7 16.5h.01' };
/** Ikonene i ⋯-menyen for serverne. */
const MIK = {
  apne: 'M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5',
  del: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21a7 7 0 0 1 14 0M19 8v6M16 11h6',
  adresse: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18',
  fjern: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5',
};

type AutoNokkel = { id: string; navn: string; laget: number; sist: number | null; antall: number; slutt?: string };
/** Koble servere automatisk: én nøkkel i SKJOLD_CLOUD_KEY, så kobler Skjold-tjenestene seg til av seg selv. */
function Autokobling({ ik }: { ik: string }) {
  const [nokler, setNokler] = useState<AutoNokkel[] | null>(null), [fjern, setFjern] = useState(false), [alle, setAlle] = useState(false);
  const [ny, setNy] = useState<{ nokkel: string; navn: string } | null>(null), [navn, setNavn] = useState('Hjemmeserveren'), [kopiert, setKopiert] = useState(false);
  const last = async () => {
    try { const r = await kall<{ nokler: AutoNokkel[]; fjerntilgang: boolean }>('GET', '/api/hjem/konto/autokobling'); setNokler(r.nokler); setFjern(r.fjerntilgang); }
    catch (e) { visMelding((e as Error).message); setNokler([]); }
  };
  useEffect(() => { void last(); }, []);
  const lag = async () => {
    try { const r = await kall<{ nokkel: string; navn: string }>('POST', '/api/hjem/konto/autokobling', { navn }); setNy(r); setKopiert(false); await last(); }
    catch (e) { visMelding((e as Error).message); }
  };
  const slett = async (n: AutoNokkel) => {
    if (!confirm(`Trekke tilbake «${n.navn}»? Servere som allerede er koblet, beholder koblingen.`)) return;
    try { await kall('DELETE', '/api/hjem/konto/autokobling/' + n.id); await last(); } catch (e) { visMelding((e as Error).message); }
  };
  const kopier = async () => { try { await navigator.clipboard.writeText(ny!.nokkel); setKopiert(true); } catch { /* marker og kopier selv */ } };
  const hjelp = 'Lag én nøkkel og legg den inn som SKJOLD_CLOUD_KEY på serveren. Da kobler Skjold Musikk, Media, Bilder, Drive, Skriv, Notat og Stack seg til kontoen din av seg selv når de starter'
    + (fjern ? ', med fjerntilgang og egen Skjold-adresse' : '') + '. Ingen koder å skrive inn. En nøkkel du trekker tilbake, kan ikke koble nye servere, men de som er koblet, beholder koblingen.';
  // Nyeste først. Bare de tre siste vises til du ber om alle.
  const sortert = [...(nokler || [])].sort((a, b) => b.laget - a.laget), vist = alle ? sortert : sortert.slice(0, 3);
  return (
    <Widget kl="span12 flat" tittel="Koble servere automatisk" under="Én nøkkel i SKJOLD_CLOUD_KEY, så kobler Skjold-tjenestene seg til selv" hjelp={hjelp} ik={ik} farge="#8b8b86" antall={nokler?.length || undefined}>
      <div class="cs-ny">
        <input value={navn} onInput={(e) => setNavn((e.target as HTMLInputElement).value)} maxLength={40} placeholder="Navn, f.eks. Unraid" aria-label="Navn på nøkkelen" class="k-felt" />
        <button onClick={lag} class="k-knapp gull">Lag nøkkel</button>
      </div>
      {ny && (
        <div class="cs-nokkel">
          <span class="cs-nokkel-t"><b>«{ny.navn}» er laget</b><span>Kopier den nå. Den vises bare denne ene gangen, og skal behandles som et passord.</span></span>
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
            <code class="cs-kode">{ny.nokkel}</code>
            <button onClick={kopier} class="k-knapp">{kopiert ? 'Kopiert ✓' : 'Kopier'}</button>
          </div>
          <span class="cs-nokkel-h"><b>Unraid:</b> lim den inn i «Skjold Cloud-nøkkel» i hver Skjold-container og trykk Apply. <b>Docker, Portainer, Proxmox:</b> legg <span class="mono">SKJOLD_CLOUD_KEY=…</span> i <span class="mono">.env</span> og kjør <span class="mono">docker compose up -d</span>.</span>
          <button onClick={() => setNy(null)} class="k-knapp liten" style="align-self:flex-start">Ferdig</button>
        </div>)}
      {nokler && nokler.length > 0 && (
        <div class="cs-nok"><Tabell kol={['Nøkkel', 'Laget', 'Koblet', 'Sist brukt', '']} mal="minmax(0,1.4fr) minmax(0,1fr) minmax(0,1fr) minmax(0,1fr) 36px">
          {vist.map((n) => (
            <Tr key={n.id}>
              <Td kl="hoved"><Logo d={IK_NOKKEL} tone="demp" /><span class="k-navn"><b>{n.navn}</b>{n.slutt && <span class="mono">…{n.slutt}</span>}</span></Td>
              <Td e="Laget" kl="demp"><span title={tid(n.laget)}>{kortDato(n.laget)}</span></Td>
              <Td e="Koblet" kl={n.antall ? '' : 'demp'}>{n.antall ? `${n.antall} ${n.antall === 1 ? 'server' : 'servere'}` : 'Ikke brukt'}</Td>
              <Td e="Sist brukt" kl="demp">{n.sist ? <span title={tid(n.sist)}>{Date.now() / 1000 - n.sist < 120 ? 'Nå' : Date.now() / 1000 - n.sist < 86400 * 60 ? siden(n.sist) + ' siden' : kortDato(n.sist)}</span> : '–'}</Td>
              <Td kl="slutt"><Prikkmeny tittel={'Valg for ' + n.navn} valg={[{ tekst: 'Trekk tilbake', fare: true, gjor: () => void slett(n) }]} /></Td>
            </Tr>))}
        </Tabell></div>)}
      {sortert.length > 3 && <button class="k-knapp tekst cs-vis" onClick={() => setAlle(!alle)}>{alle ? 'Vis færre' : `Vis alle (${sortert.length})`}</button>}
    </Widget>);
}
const kortDato = (t: number) => new Date(t * 1000).toLocaleDateString('nb-NO', { day: 'numeric', month: 'short', year: new Date(t * 1000).getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
const IK_NOKKEL = 'M15 7a4 4 0 1 1-3.9 4.9L4 19v2h3v-2h2v-2h2l1.1-1.1A4 4 0 0 1 15 7zM16 10h.01';

/** En flis i Administrasjon: logo eller ikon, navn og én kort linje. Den lange forklaringen ligger i verktøytipset. */
function Adm({ navn, linje, om, href, ny = false, gjor, logo, ik }: { navn: string; linje: string; om?: string; href?: string; ny?: boolean; gjor?: () => void; logo?: string; ik?: string }) {
  const innhold = <>
    {logo ? <img class="k-logo cs-logo" src={'/logo/tjenester/' + logo + '.png?v=6'} alt="" /> : <Logo d={ik} tone="demp" />}
    <span class="k-navn"><b>{navn}</b><span>{linje}</span></span>
    <span class="cs-adm-p" aria-hidden="true">{gjor ? '+' : ny ? '↗' : '›'}</span>
  </>;
  const tips = om ? navn + ': ' + om : undefined;
  return href ? <a href={href} target={ny ? '_blank' : undefined} rel={ny ? 'noopener noreferrer' : undefined} class={'cs-adm' + (gjor ? ' mangler' : '')} title={tips}>{innhold}</a>
    : <button onClick={gjor} class="cs-adm mangler" title={tips}>{innhold}</button>;
}

/** En app i rutenettet (rund flis med etikett, som i Google sin appvelger). */
function App({ navn, href, farge, ik, ny = false, logo }: { navn: string; href: string; farge: string; ik: string; ny?: boolean; logo?: string }) {
  return (
    <a href={href} target={ny ? '_blank' : undefined} rel={ny ? 'noopener noreferrer' : undefined} class="ca">
      {logo ? <img class="ca-ik" src={'/logo/tjenester/' + logo + '.png?v=6'} alt="" style="object-fit:cover;background:#141415" />
        : <span class="ca-ik" style={`background:linear-gradient(145deg,${farge},${farge}aa)`}><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#0b0b0c" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d={ik} /></svg></span>}
      <span class="ca-n">{navn}</span>
    </a>);
}

/** Generisk navn («Skjold», eller container-ID-en Docker gir som vertsnavn) fra en server blir tjenestens navn ut fra notatet, f.eks. «Skjold Media». */
const visNavn = (t: Tjeneste) => (/^(skjold|[0-9a-f]{12}|[0-9a-f]{64})$/i.test(t.navn.trim()) && /^Skjold [A-ZÆØÅ][a-zæøå]+/.test(t.notat || '') ? (t.notat || '').match(/^Skjold [A-ZÆØÅ][a-zæøå]+/)![0] : t.navn);

function StatusRad({ t, skjold }: { t: Tjeneste; skjold: boolean }) {
  const st = useStatus(t.url, t.id);
  const farge = { sjekker: '#6b6b70', oppe: '#6fcf7f', nede: '#e8564a', lokal: '#8b8b86' }[st];
  return (
    <a href={t.url} target="_blank" rel="noopener noreferrer" class="cr">
      <Ikon type={t.type} px={34} navn={t.navn + ' ' + (t.notat || '')} />
      <span style="flex:1;min-width:0;display:flex;flex-direction:column"><b style="font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">{visNavn(t)}</b>
        <span style={S.liten + ';white-space:nowrap;overflow:hidden;text-overflow:ellipsis'}>{[t.deltAv ? 'Delt av ' + t.deltAv : '', t.sted, t.notat || vert(t.url)].filter(Boolean).join(' · ')}</span></span>
      {skjold && <span class="mono" style="font-size:9.5px;letter-spacing:.08em;color:var(--gull)">SKJOLD-ID</span>}
      <i title={{ sjekker: 'Sjekker', oppe: 'På nett', nede: 'Svarer ikke', lokal: 'Hjemmenettet' }[st]} style={`width:8px;height:8px;border-radius:4px;flex-shrink:0;background:${farge}`} />
    </a>);
}

export function CloudDashbord({ konto, steder, familie, utenHjem = 0, admin, tilKonto }: { konto: CloudKonto; steder: StedKort[]; familie?: Familie | null; utenHjem?: number; admin: boolean; tilKonto: (side: string) => void }) {
  const [liste, setListe] = useState<Tjeneste[] | null>(null), [apper, setApper] = useState<Klient[]>([]);
  const [skjema, setSkjema] = useState<Tjeneste | null>(null), [sok, setSok] = useState(''), [alle, setAlle] = useState(false), [rediger, setRediger] = useState(false);
  const [servere, setServere] = useState<Server[]>([]), [deler, setDeler] = useState<Server | null>(null), [inviter, setInviter] = useState(false);
  /** Bytt Skjold-adressen på en server. Samme tunnel, så serveren trenger ikke gjøre noe. */
  // Fjern en server fra kontoen (f.eks. en gammel som er flyttet). Adressen, «Logg inn med Skjold» og delingen forsvinner.
  const fjernServer = async (sv: Server, navn: string) => {
    const delt = sv.medlemmer.filter((m) => m.rolle !== 'owner').length;
    const nyss = !!sv.sist && Date.now() / 1000 - sv.sist < 900;
    if (!confirm(`Fjerne «${navn}» fra kontoen?\n\n`
      + (sv.remote ? `Adressen ${sv.remote.hostname} slutter å virke. ` : '')
      + '«Logg inn med Skjold» på serveren slutter å virke' + (delt ? `, og ${delt} ${delt === 1 ? 'person' : 'personer'} mister tilgangen` : '') + '.'
      + (nyss ? '\n\nServeren har vært på nett det siste kvarteret. Er du sikker på at det er den gamle?' : '')
      + '\n\nSelve serveren og dataene på den blir ikke rørt. Den kan kobles til igjen med en ny kode.')) return;
    try {
      await kall('DELETE', `/api/hjem/konto/servere/${sv.id}`);
      visMelding(`«${navn}» er fjernet fra kontoen`);
      setServere(servere.filter((x) => x.id !== sv.id));
    } catch (e) { visMelding((e as Error).message); }
  };
  const byttAdresse = async (sv: Server) => {
    const [pre = '', ...rest] = (sv.remote?.hostname || '').split('.')[0]!.split('-');
    const navn = await spor({ tittel: `Ny adresse for «${sv.name}»`, tekst: `Skriv navnet som kommer etter «${pre}-», eller «${pre}» for det korte (${pre}.${(sv.remote?.hostname || '').split('.').slice(1).join('.')}).`, verdi: rest.join('-') || pre, knapp: 'Bytt adresse' });
    if (navn === null) return;
    try {
      const r = await kall<{ hostname: string }>('PUT', `/api/hjem/konto/servere/${sv.id}/adresse`, { navn: navn.trim().toLowerCase() });
      visMelding('Ny adresse: ' + r.hostname);
      setServere((await kall<{ servere: Server[] }>('GET', '/api/hjem/konto/servere')).servere);
    } catch (e) { visMelding((e as Error).message); }
  };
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
  const bilder = navngitt('skjold bilder') || forst('bilder');
  const stack = navngitt('skjold stack') || navngitt('labdeck');
  const drive = navngitt('skjold drive') || forst('filer');
  const kontor = navngitt('skjold kontor');
  const lab = navngitt('skjold lab') || navngitt('skjoldlab'), kalender = navngitt('kalender') || forst('kalender'), glimt = navngitt('glimt') || forst('ki');
  const navn = konto.navn || konto.epost.split('@')[0] || '';
  const enheter = steder.reduce((a, x) => a + (x.enheter || 0), 0), paNett = steder.reduce((a, x) => a + (x.online || 0), 0);
  const IK = {
    hjem: 'M3 11l9-7 9 7M5 10v10h14V10M10 20v-5h4v5', konto: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0',
    sikker: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z', apper: 'M14 10a4 4 0 1 0-3.9 4.9L8 17v3h3v-2h2l1.2-1.2A4 4 0 0 0 14 10z',
    valhalla: 'M4 20h16M6 20V9l6-5 6 5v11M10 20v-5h4v5', koble: 'M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1',
    nokkel: IK_NOKKEL, grid: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z', cloud: 'M7 18h10a4 4 0 0 0 .5-7.97A6 6 0 0 0 6 9.5 4.25 4.25 0 0 0 7 18z',
  };
  const appListe: { navn: string; href: string; farge: string; ik: string; ny?: boolean; logo?: string }[] = [
    { navn: 'Skjold-hjem', href: '/lyd/', farge: '#f0c46a', ik: IK.hjem, logo: 'hjem' },
    ...(musikk ? [{ navn: 'Musikk', href: musikk.url, farge: '#d9a441', ik: TYPER.musikk!.ik, ny: true, logo: 'musikk' }] : []),
    ...(media ? [{ navn: 'Media', href: media.url, farge: '#b04a9a', ik: TYPER.medier!.ik, ny: true, logo: 'media' }] : []),
    ...(bilder ? [{ navn: 'Bilder', href: bilder.url, farge: '#e0705a', ik: TYPER.bilder!.ik, ny: true, logo: 'bilder' }] : []),
    ...(drive ? [{ navn: 'Drive', href: drive.url, farge: '#e0705a', ik: TYPER.filer!.ik, ny: true, logo: 'drive' }] : []),
    // Kontor-motoren (kontor.…) har ingen egen forside – den svarer bare «OK». Startvinduet ligger i Drive (/kontor/ny).
    ...(kontor ? [{ navn: 'Kontor', href: drive ? drive.url.replace(/\/+$/, '') + '/kontor/ny' : kontor.url, farge: '#c9913d', ik: TYPER.dokumenter!.ik, ny: true, logo: 'kontor' }] : []),
    ...(stack ? [{ navn: 'Stack', href: stack.url, farge: '#e8c46a', ik: IK.grid, ny: true, logo: 'stack' }] : []),
    ...(skriv ? [{ navn: 'Skriv', href: skriv.url, farge: '#7a8cff', ik: TYPER.dokumenter!.ik, ny: true, logo: 'skriv' }] : []),
    ...(notat ? [{ navn: 'Notat', href: notat.url, farge: '#5fb3a1', ik: 'M5 4h14v16H5zM8 8h8M8 12h8M8 16h5', ny: true, logo: 'notat' }] : []),
    ...(lab ? [{ navn: 'Skjold Lab', href: lab.url, farge: '#8a8a86', ik: IK.grid, ny: true, logo: 'lab' }] : []),
    ...(kalender ? [{ navn: 'Kalender', href: kalender.url, farge: '#e05a4a', ik: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4', ny: true, logo: 'kalender' }] : []),
    ...(glimt ? [{ navn: 'Glimt', href: glimt.url, farge: '#e3b04b', ik: 'M12 3l2 7 7 2-7 2-2 7-2-7-7-2 7-2z', ny: true, logo: 'glimt' }] : []),
    { navn: 'Konto', href: '/konto/?side=info', farge: '#3b6fd8', ik: IK.konto },
    { navn: 'Sikkerhet', href: '/konto/?side=sikkerhet', farge: '#2f9e6e', ik: IK.sikker },
    { navn: 'Apper', href: '/konto/?side=apper', farge: '#2fa39a', ik: IK.apper },
    { navn: 'Koble til', href: '/koble', farge: '#e0952a', ik: IK.koble },
    ...(admin ? [{ navn: 'Administrasjon', href: '/konto/?side=admin', farge: '#e8564a', ik: IK.valhalla }] : []),
    ...tj.filter((t) => t !== musikk && t !== media && t !== skriv && t !== notat && t !== bilder && t !== stack && t !== drive && t !== kontor && t !== lab && t !== kalender && t !== glimt).map((t) => ({ navn: t.navn, href: t.url, farge: (TYPER[t.type] ?? TYPER.annet!).farge, ik: (TYPER[t.type] ?? TYPER.annet!).ik, ny: true, logo: /skjold backup|hytte/i.test(t.navn) ? 'backup' : undefined })),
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

          <Widget kl="span8" tittel="Skjold-hjem" under={`${steder.length} hjem · ${enheter} enheter · ${paNett} på nett`} ik={IK.hjem} lenke={['Åpne', '/lyd/']}>
            <div class="cw-hjem">
              {steder.map((s) => (
                <a key={s.id} href={'/lyd/?sted=' + encodeURIComponent(s.id)} class="cw-sted">
                  <span style="display:flex;align-items:center;gap:8px"><i style={`width:8px;height:8px;border-radius:4px;background:${s.online ? 'var(--gronn)' : '#6b6b70'}`} /><b>{s.navn}</b></span>
                  <span style={S.liten}>{s.rolle === 'eier' ? 'Du eier' : 'Delt med deg'}</span>
                  <span style="font-size:26px;font-weight:600;margin-top:auto">{s.online}<span style="font-size:14px;color:var(--demp);font-weight:400"> / {s.enheter} enheter</span></span>
                </a>))}
              {utenHjem > 0 && (
                <a href="/konto/?side=deling" class="cw-sted" style="border-style:dashed">
                  <span style="display:flex;align-items:center;gap:8px"><i style="width:8px;height:8px;border-radius:4px;border:1px solid #6b6b70" /><b>Uten hjem</b></span>
                  <span style={S.liten}>Ikke lagt i et hjem ennå</span>
                  <span style="font-size:26px;font-weight:600;margin-top:auto">{utenHjem}<span style="font-size:14px;color:var(--demp);font-weight:400"> {utenHjem === 1 ? 'enhet' : 'enheter'}</span></span>
                </a>)}
              {!steder.length && !utenHjem && <span style={S.liten}>Ingen hjem ennå. <a href="/konto/?side=deling">Lag et hjem</a></span>}
            </div>
            {familie !== undefined && <div style="margin-top:12px"><FamilieKort f={familie} gaa={() => tilKonto('familie')} /></div>}
          </Widget>

          <Widget kl="span4" tittel="Apper" ik={IK.grid} lenke={['Alle', () => setAlle(true)]}>
            <div class="ca-grid liten">{appListe.filter((a) => a.logo).slice(0, 12).map((a) => <App key={a.navn + a.href} {...a} />)}</div>
          </Widget>

          <Widget kl="span8" tittel="Tjenester" under={liste ? `${tj.length} tjenester · homelab, backup, musikk og medier` : 'Henter …'} ik={IK.cloud}
            handl={<>
              {tj.length > 0 && <button onClick={() => setRediger(!rediger)} class={'k-knapp liten' + (rediger ? ' pa' : '')} aria-pressed={rediger}>{rediger ? 'Ferdig' : 'Tilpass'}</button>}
              <button onClick={() => setSkjema(ny())} class="k-knapp liten" title="Legg til tjeneste">+ Legg til</button></>}>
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

          {servere.length > 0 && <Widget kl="span12 flat" tittel="Koblede servere" antall={servere.length} hjelp="Serverne som er koblet til kontoen. Del dem med familien – de får egen bruker med navn og profilbilde, og logger inn med «Logg inn med Skjold»." ik={IK.koble} farge="#8b8b86"
            handl={<a href="/koble" class="k-knapp liten">Koble til ny</a>}>
            <Serverliste servere={servere} byttAdresse={(sv) => void byttAdresse(sv)} fjern={(sv, navn) => void fjernServer(sv, navn)}
              delMed={() => document.getElementById('tilgang')?.scrollIntoView({ behavior: 'smooth', block: 'start' })} />
          </Widget>}

          {(servere.length > 0 || steder.some((x) => x.rolle === 'eier')) && <Widget id="tilgang" kl="span12 flat" tittel="Hvem har tilgang til hva" hjelp="Hak av for å dele med en gang, fjern haken for å ta tilgangen bort. «Endre» velger rolle (medlem eller administrator) og lagringsgrense for Drive og Bilder." ik={IK.konto} farge="#8b8b86"
            handl={<><a href="/konto/?side=personer" class="k-knapp liten">Alle personer</a><button onClick={() => setInviter(true)} class="k-knapp liten gull">+ Inviter person</button></>}>
            <TilgangTabell utenKnapp inviter={inviter} lukkInviter={() => setInviter(false)} endret={() => void kall<{ servere: Server[] }>('GET', '/api/hjem/konto/servere').then((r) => setServere(r.servere)).catch(() => undefined)} />
          </Widget>}

          <ServerTilgang servere={servere} endret={(ny) => setServere(servere.map((x) => (x.id === ny.id ? { ...x, tilgang: ny.tilgang } : x)))} />

          {servere.some((x) => x.kind === 'skjold-stack') && <StackBoliger endret={() => void kall<{ servere: Server[] }>('GET', '/api/hjem/konto/servere').then((r) => setServere(r.servere)).catch(() => undefined)} />}

          <Autokobling ik={IK.nokkel} />

          <Widget kl="span12 flat" tittel="Administrasjon" hjelp="Brukere, tilgang og innstillinger for Skjold Cloud og hver tjeneste. Tjenestene administreres i sin egen app; flisen åpner den." ik={IK.sikker} farge="#8b8b86">
            <div class="cs-admin">
              {admin && <Adm href="/konto/?side=admin" ik={IK.valhalla} navn="Skjold Cloud" linje="Administrasjon" om="Alle kontoer, hjem, enheter, tjenester, drift, logg og vedlikehold." />}
              <Adm href="/konto/?side=apper" ik={IK.apper} navn="Tilkoblede apper" linje={apper.length ? `${apper.length} egne apper` : 'Logg inn med Skjold'} />
              <Adm href="/konto/?side=sikkerhet" ik={IK.sikker} navn="Sikkerhet" linje="Passkeys og økter" />
              <Adm logo="musikk" navn="Skjold Musikk" {...(musikk ? { href: musikk.url, ny: true, linje: 'Brukere og kilder', om: 'Bruker Navidrome i bakgrunnen. Brukere, kilder (Navidrome, Jellyfin, Plex) og Yubal ligger i Musikk under Innstillinger.' }
                : { gjor: () => setSkjema({ ...ny(), navn: 'Skjold Musikk', type: 'musikk', url: 'https://' }), linje: 'Legg til serveren' })} />
              <Adm logo="media" navn="Skjold Media" {...(media ? { href: media.url, ny: true, linje: 'Brukere og bibliotek', om: 'Basert på Silo og Jellyfin. Brukere, bibliotek og Skjold-ID ligger i Media under Innstillinger.' }
                : { href: '/koble', linje: 'Koble til med kode', om: 'Basert på Silo og Jellyfin. Koble til serveren med koden som vises i Media.' })} />
              <Adm logo="bilder" navn="Skjold Bilder" {...(bilder ? { href: bilder.url, ny: true, linje: 'Brukere og album', om: 'Basert på Immich. Brukere, biblioteker, ansikter og Immich-import ligger i Bilder under Administrasjon.' }
                : { href: '/koble', linje: 'Koble til med kode', om: 'Basert på Immich: bilder og videoer med personer, ting og kart. Koble til serveren med koden.' })} />
              <Adm logo="skriv" navn="Skjold Skriv" {...(skriv ? { href: skriv.url, ny: true, linje: 'Brukere og roller', om: 'Brukere, roller, e-post, backup og domene ligger i Skriv under Administrasjon.' }
                : { gjor: () => setSkjema({ ...ny(), navn: 'Skjold Skriv', type: 'dokumenter', url: 'https://' }), linje: 'Legg til serveren', om: 'LaTeX-rapporter med kretsskjema og samarbeid.' })} />
              <Adm logo="notat" navn="Skjold Notat" {...(notat ? { href: notat.url, ny: true, linje: 'Personer og backup', om: 'Personer, AI, backup og publisering ligger i Notat under Innstillinger.' }
                : { gjor: () => setSkjema({ ...ny(), navn: 'Skjold Notat', type: 'dokumenter', url: 'https://' }), linje: 'Legg til serveren', om: 'Notater, databaser og kalender.' })} />
              <Adm logo="stack" navn="Skjold Stack" {...(stack ? { href: stack.url, ny: true, linje: 'Fliser og widgets', om: 'Basert på Glance. Fliser, widgets og secrets ligger i Stack under Rediger.' }
                : { gjor: () => setSkjema({ ...ny(), navn: 'Skjold Stack', type: 'homelab', url: 'http://' }), linje: 'Legg til serveren', om: 'Dashbordet for homelabben, basert på Glance.' })} />
            </div>
          </Widget>
        </div>
      )}
      <div style="height:40px" />
      {deler && <Deling srv={deler} ferdig={(s) => { setDeler(null); if (s) setServere(servere.map((x) => (x.id === s.id ? s : x))); }} />}
      {skjema && <Skjema t={skjema} avbryt={() => setSkjema(null)}
        lagre={(t) => void lagreAlle(t.id ? tj.map((x) => (x.id === t.id ? t : x)) : [...tj, t])}
        slett={skjema.id ? () => void lagreAlle(tj.filter((x) => x.id !== skjema.id)) : undefined} />}
    </div>);
}
