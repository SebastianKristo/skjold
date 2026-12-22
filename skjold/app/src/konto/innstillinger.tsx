// Innstillinger i Skjold Cloud: innstillingsvisningen for serverne, personene og tilgangen. Sidemeny til venstre på
// bred skjerm, liste med push-navigasjon på mobil (som Innstillinger på macOS og iOS). Adressen er
// /konto/?side=innstillinger&del=<seksjon>[&vis=tjeneste][&id=<server, person eller tjeneste>]. Ankerne som ikke lenger
// finnes på dashbordet (#boliger o.l.) sendes hit. «Administrasjon» (side=admin) er noe annet: Skjold Lab sin. API: /api/hjem/konto/servere, /personer, /autokobling og /api/hjem/stack/boliger.
import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { kall, tid, visMelding } from './felles';
import { Avatar } from './nye';
import { Inviter, LOGO, PRODUKT, kjenn, navnPa, settTilgang, visGrense, type Mal, type Person, type Svar } from './personer';
import { IK, Ik, Kort, Logo, Pille, Prikkmeny, Rad, Sidehode, Sok, Statuser, Statuskort, Tabell, Td, Tr, spor, type Tone } from './ui';

export interface Medlem { epost: string; navn: string; bilde: string; rolle: 'owner' | 'admin' | 'member'; lagtTil: number }
/** Tilgang til de andre serverne som eieren velger (f.eks. at Skjold Backup kan lese dem). «arvet» = koblet før valget fantes: alle. */
export interface Valgt { scope: string; tekst: string; til: string[] | '*' | 'arvet' }
export interface Server { id: string; name: string; kind: string; version: string; urls?: { remote?: string; local?: string[] }; remote: { hostname: string; url: string } | null; sist: number; medlemmer: Medlem[]; tilgang?: Valgt[] }
export interface StedKort { id: string; navn: string; rolle: string; enheter: number; online: number }

/** Status sjekket fra Skjold Cloud (Cloudflare). Hentes én gang i minuttet og deles av alle som spør. */
let skyStatus: { tid: number; p: Promise<Record<string, string>> } | null = null;
export function hentSkyStatus(): Promise<Record<string, string>> {
  if (!skyStatus || Date.now() - skyStatus.tid > 60000) {
    skyStatus = { tid: Date.now(), p: kall<{ status: Record<string, string> }>('GET', '/api/hjem/konto/tjenester/status').then((r) => r.status || {}, () => ({})) };
  }
  return skyStatus.p;
}

/** Skjold-tjenestene en koblet server kan være (samme liste som SERVERTYPER i skjold/sky), med logo og rekkefølge. */
export const SERVERTYPER: Record<string, { navn: string; logo: string }> = {
  'skjold-media': { navn: 'Skjold Media', logo: 'media' }, 'skjold-musikk': { navn: 'Skjold Musikk', logo: 'musikk' },
  'skjold-bilder': { navn: 'Skjold Bilder', logo: 'bilder' }, 'skjold-drive': { navn: 'Skjold Drive', logo: 'drive' },
  'skjold-kontor': { navn: 'Skjold Kontor', logo: 'kontor' }, 'skjold-skriv': { navn: 'Skjold Skriv', logo: 'skriv' },
  'skjold-notat': { navn: 'Skjold Notat', logo: 'notat' }, 'skjold-stack': { navn: 'Skjold Stack', logo: 'stack' },
  'skjold-backup': { navn: 'Skjold Backup', logo: 'backup' }, 'skjold-lab': { navn: 'Skjold Lab', logo: 'lab' },
  'skjold-finans': { navn: 'Skjold Finans', logo: 'finans' },
  'skjold-kalender': { navn: 'Skjold Kalender', logo: 'kalender' }, 'skjold-glimt': { navn: 'Skjold Glimt', logo: 'glimt' },
  'skjold-torden': { navn: 'Skjold Torden', logo: 'torden' }, 'skjold-huske': { navn: 'Skjold Huske', logo: 'huske' },
};
const SERVERREKKE = Object.keys(SERVERTYPER);
const rekke = (k: string) => { const i = SERVERREKKE.indexOf(k); return i < 0 ? 99 : i; };

/** Gruppene tjenestene vises i (brytere per person, lister og serverlista). */
const GRUPPER: [string, string[]][] = [
  ['Medier', ['skjold-media', 'skjold-musikk', 'skjold-bilder']],
  ['Filer og dokumenter', ['skjold-drive', 'skjold-kontor', 'skjold-skriv', 'skjold-notat']],
  ['Hjem og homelab', ['skjold-stack', 'skjold-lab', 'skjold-kalender', 'skjold-finans']],
  ['KI', ['skjold-glimt']],
  ['Vær', ['skjold-torden']],
  ['Påminnelser', ['skjold-huske']],
  ['Drift og backup', ['skjold-backup']],
];
const gruppeFor = (kind: string) => GRUPPER.find(([, k]) => k.includes(kind))?.[0] || 'Annet';
/** Deler en liste i gruppene over, i fast rekkefølge, og hopper over tomme grupper. */
function gruppert<T extends { kind: string }>(liste: T[]): [string, T[]][] {
  const navn = [...GRUPPER.map(([g]) => g), 'Annet'];
  return navn.map((g) => [g, liste.filter((x) => gruppeFor(x.kind) === g)] as [string, T[]]).filter(([, l]) => l.length > 0);
}

/** Servernavnet, hvis det sier noe mer enn produktet («Skjold», «Skjold Media» og container-ID-er sier ingenting). */
export function egetNavn(sv: Server): string {
  const n = (sv.name || '').trim(), p = SERVERTYPER[sv.kind]?.navn || '';
  if (!n || /^skjold$/i.test(n) || /^([0-9a-f]{12}|[0-9a-f]{64})$/i.test(n)) return '';
  if (p && (n.toLowerCase() === p.toLowerCase() || n.toLowerCase() === p.replace(/^Skjold /, '').toLowerCase())) return '';
  return n;
}
/** Navnet på serveren i lister: produktet, og servernavnet når det er flere av samme tjeneste («Backup · hytte»). */
export function serverTittel(sv: Server, alle: Server[]): string {
  const p = SERVERTYPER[sv.kind];
  if (!p) return sv.name || sv.kind;
  const like = alle.filter((x) => x.kind === sv.kind);
  if (like.length < 2) return p.navn;
  return p.navn.replace(/^Skjold /, '') + ' · ' + (egetNavn(sv) || sv.remote?.hostname.split('.')[0] || String(like.indexOf(sv) + 1));
}
const sorter = (l: Server[]) => [...l].sort((a, b) => rekke(a.kind) - rekke(b.kind) || (egetNavn(a) || a.name).localeCompare(egetNavn(b) || b.name, 'nb'));

/** Tid siden et tidspunkt (sekunder), kort: «nå», «12 min», «3 t», «4 d». */
export function siden(t: number | null | undefined): string {
  if (!t) return '';
  const s = Math.max(0, Math.floor(Date.now() / 1000) - t);
  return s < 120 ? 'nå' : s < 3600 ? Math.floor(s / 60) + ' min' : s < 86400 ? Math.floor(s / 3600) + ' t' : s < 86400 * 60 ? Math.floor(s / 86400) + ' d' : tid(t);
}
/** Status for en server: fra Skjold Cloud, ellers ut fra når den sist meldte seg. */
export function serverStatus(sv: Server, sky: Record<string, string>): [Tone, string, string] {
  const nyss = !!sv.sist && Date.now() / 1000 - sv.sist < 900;
  return sky[sv.id] === 'oppe' || (!sky[sv.id] && nyss) ? ['gronn', 'PÅ NETT', 'Sist sett ' + tid(sv.sist)]
    : sky[sv.id] === 'nede' ? ['rod', 'SVARER IKKE', 'Sist sett ' + tid(sv.sist)]
    : ['demp', sv.sist ? 'SETT ' + siden(sv.sist).toUpperCase() : 'IKKE SETT', sv.sist ? 'Sist sett ' + tid(sv.sist) : 'Har ikke meldt seg ennå'];
}
/** Serverens egen offentlige https-adresse (vertsnavn og lenke), eller null. */
function egenAdresse(u?: string): { url: string; vert: string } | null {
  if (!u) return null;
  try { const x = new URL(u); return x.protocol === 'https:' ? { url: x.href, vert: x.host } : null; } catch { return null; }
}
const vert = (u: string) => { try { return new URL(u).host; } catch { return u; } };
const kortDato = (t: number) => new Date(t * 1000).toLocaleDateString('nb-NO', { day: 'numeric', month: 'short', year: new Date(t * 1000).getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });

export const AIK = {
  server: 'M4 5h16v5H4zM4 14h16v5H4zM7 7.5h.01M7 16.5h.01', nokkel: IK.nokkel, oversikt: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
  mellom: 'M4 8h13l-3-3M20 16H7l3 3', koble: 'M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1',
  innstillinger: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.8 1.2V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-2.9-1.2l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0-1.2-2.9H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.2-2.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.7 1.7 0 0 0 10 3.1V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 2.9 1.2l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0 1.2 2.9h.1a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  apne: 'M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5',
  adresse: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18',
  fjern: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5', del: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21a7 7 0 0 1 14 0M19 8v6M16 11h6',
  stjerne: 'M12 3l2.8 5.7 6.2.9-4.5 4.4 1 6.2-5.5-2.9-5.5 2.9 1-6.2L3 9.6l6.2-.9z', navn: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4', post: IK.post,
};

// ---------- Navigasjon ----------

export type Del = 'oversikt' | 'boliger' | 'servere' | 'personer' | 'mellom' | 'autokobling';
/** Hvor i innstillingene: seksjon ('' = lista over seksjoner på mobil), visning i Personer og valgt element. */
export interface Nav { del: Del | ''; vis?: 'tjeneste'; id?: string }
const DELER: { id: Del; navn: string; ik: string; ord: string }[] = [
  { id: 'oversikt', navn: 'Oversikt', ik: AIK.oversikt, ord: 'status nede snarveier sammendrag innstillinger tjenestene valhalla sikkerhet apper' },
  { id: 'boliger', navn: 'Boliger', ik: IK.hjem, ord: 'skjold stack bolig hytta leiligheten standard' },
  { id: 'servere', navn: 'Servere', ik: AIK.server, ord: 'koblede servere adresse status del med fjern' },
  { id: 'personer', navn: 'Personer og tilgang', ik: IK.personer, ord: 'personer inviter deling tilgang rolle administrator grense hjem familie' },
  { id: 'mellom', navn: 'Tilgang mellom servere', ik: AIK.mellom, ord: 'backup hente lese databasekopier mellom' },
  { id: 'autokobling', navn: 'Koble servere automatisk', ik: AIK.nokkel, ord: 'nøkkel nokkel skjold_cloud_key unraid docker automatisk' },
];
const DEL_IDER = DELER.map((d) => d.id);
/** Gamle ankere som ikke finnes på dashbordet lenger. #tjenester, #servere, #tilgang og #hjem er seksjoner der og blir der. */
const FRA_ANKER: Record<string, Del> = { personer: 'personer', 'koblede-servere': 'servere', boliger: 'boliger', autokobling: 'autokobling', 'tilgang-mellom': 'mellom', 'tilgang-servere': 'mellom', innstillinger: 'oversikt' };
export function lesNav(): Nav | null {
  const q = new URLSearchParams(location.search), h = decodeURIComponent(location.hash.slice(1));
  if (h && FRA_ANKER[h]) return { del: FRA_ANKER[h] };
  if (q.get('side') !== 'innstillinger') return null;
  const d = q.get('del') as Del | null;
  return { del: d && DEL_IDER.includes(d) ? d : '', ...(q.get('vis') === 'tjeneste' ? { vis: 'tjeneste' as const } : {}), ...(q.get('id') ? { id: q.get('id')! } : {}) };
}
export function navUrl(n: Nav | null): string {
  if (!n) return location.pathname + '?side=cloud';
  const q = new URLSearchParams({ side: 'innstillinger' });
  if (n.del) q.set('del', n.del);
  if (n.vis) q.set('vis', n.vis);
  if (n.id) q.set('id', n.id);
  return location.pathname + '?' + q.toString();
}

/** Smal skjerm: lista og push-navigasjon i stedet for sidemenyen. */
function useSmal(px = 860) {
  const mq = `(max-width: ${px}px)`;
  const [s, setS] = useState(() => matchMedia(mq).matches);
  useEffect(() => { const m = matchMedia(mq), f = () => setS(m.matches); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, []);
  return s;
}

// ---------- Små byggeklosser ----------

/** Bryter (av/på) i Skjold-stil. Viser ønsket verdi mens den lagrer. */
export function Bryter({ pa, endre, jobber = false, av = false, etikett }: { pa: boolean; endre: (v: boolean) => void; jobber?: boolean; av?: boolean; etikett: string }) {
  return <input type="checkbox" role="switch" class={'k-bryter' + (jobber ? ' jobber' : '')} checked={pa} disabled={av || jobber} aria-label={etikett} aria-busy={jobber}
    onChange={(e) => endre(e.currentTarget.checked)} />;
}
/** Segmentkontroll («Per person / Per tjeneste»). */
function Segment<T extends string>({ valg, verdi, endre, etikett }: { valg: [T, string][]; verdi: T; endre: (v: T) => void; etikett: string }) {
  return <div class="k-segment" role="tablist" aria-label={etikett}>{valg.map(([id, n]) => <button key={id} role="tab" aria-selected={verdi === id} class={verdi === id ? 'pa' : ''} onClick={() => endre(id)}>{n}</button>)}</div>;
}
const LogoBilde = ({ logo, px = 36 }: { logo?: string; px?: number }) => logo
  ? <img class="k-logo adm-logo" src={'/logo/tjenester/' + logo + '.png?v=6'} alt="" style={`width:${px}px;height:${px}px`} />
  : <Logo d={AIK.server} tone="demp" />;
const srvLogo = (sv: { kind: string }) => SERVERTYPER[sv.kind]?.logo;

/** Ark (dialog) med hode, rullbart innhold og knapper nederst. Nedenfra på mobil. Lukkes med Esc eller klikk utenfor. */
function Ark({ tittel, under, lukk, fot, children }: { tittel: string; under?: ComponentChildren; lukk: () => void; fot?: ComponentChildren; children: ComponentChildren }) {
  useEffect(() => { const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') lukk(); }; addEventListener('keydown', esc); return () => removeEventListener('keydown', esc); }, []);
  return (
    <div class="adm-ark-bak" onClick={(e) => { if (e.target === e.currentTarget) lukk(); }}>
      <div class="adm-ark" role="dialog" aria-modal="true" aria-label={tittel}>
        <div class="adm-ark-h"><b>{tittel}</b>{under && <span>{under}</span>}</div>
        <div class="adm-ark-b">{children}</div>
        {fot && <div class="adm-ark-f">{fot}</div>}
      </div>
    </div>);
}

// ---------- Hovedvisningen ----------

export interface InnstillingerProps {
  nav: Nav; gaa: (n: Nav | null, erstatt?: boolean) => void; sok: string; settSok: (s: string) => void;
  servere: Server[]; settServere: (f: (l: Server[]) => Server[]) => void; lastServere: () => void;
  steder: StedKort[]; tjenester: { id: string; navn: string }[]; egne: ComponentChildren;
  byttAdresse: (sv: Server) => void; fjernServer: (sv: Server, navn: string) => void;
}

export function Innstillinger(p: InnstillingerProps) {
  const { nav, gaa, servere, sok } = p;
  const smal = useSmal();
  const [d, setD] = useState<Svar | null>(null), [feil, setFeil] = useState('');
  const [sky, setSky] = useState<Record<string, string>>({});
  const [inviter, setInviter] = useState(false), [endre, setEndre] = useState<Person | null>(null);
  const [ark, setArk] = useState<{ s: Server; v: Valgt } | null>(null);
  const lastPersoner = async () => { try { setD(await kall<Svar>('GET', '/api/hjem/konto/personer')); setFeil(''); } catch (e) { setFeil((e as Error).message); } };
  useEffect(() => { void lastPersoner(); void hentSkyStatus().then(setSky); }, []);
  // Etter endringer i deling: personene og serverne (medlemslistene) på nytt.
  const oppdater = async () => { await lastPersoner(); p.lastServere(); };
  const del: Del = nav.del || 'oversikt';
  const harStack = servere.some((x) => x.kind === 'skjold-stack');
  const lesere = sorter(servere.filter((s) => s.tilgang?.length));
  const synlige = DELER.filter((x) => x.id !== 'boliger' || harStack);
  const q = sok.trim().toLowerCase();

  // Søket: seksjoner, personer, tjenester og servere
  const tjListe: (Mal & { logo?: string; under: string; kind: string })[] = d ? [
    ...d.servere.map((s) => ({ type: 'srv' as const, id: s.id, navn: navnPa(s), logo: LOGO[s.kind], under: gruppeFor(s.kind), kind: s.kind })),
    ...d.steder.map((s) => ({ type: 'hjem' as const, id: 'hjem:' + s.id, navn: s.navn, logo: 'hjem', under: 'Hjem', kind: 'hjem' }))] : [];
  const treff = q ? {
    deler: synlige.filter((x) => (x.navn + ' ' + x.ord).toLowerCase().includes(q)),
    personer: (d?.personer || []).filter((x) => (x.navn + ' ' + x.epost).toLowerCase().includes(q)),
    tjenester: tjListe.filter((x) => x.navn.toLowerCase().includes(q) || x.under.toLowerCase().includes(q)),
    servere: sorter(servere).filter((x) => (serverTittel(x, servere) + ' ' + x.name + ' ' + (x.remote?.hostname || '')).toLowerCase().includes(q)),
  } : null;
  const menyTreff = treff ? synlige.filter((x) => treff.deler.includes(x) || (x.id === 'personer' && (treff.personer.length || treff.tjenester.length)) || (x.id === 'servere' && treff.servere.length) || (x.id === 'mellom' && treff.servere.some((s) => s.tilgang?.length))) : synlige;
  const antall: Partial<Record<Del, number | undefined>> = { servere: servere.length, personer: d?.personer.length, mellom: lesere.length || undefined };

  const meny = (
    <nav class="adm-meny" aria-label="Innstillinger">
      <span class="adm-meny-t mono">INNSTILLINGER</span>
      <div class="adm-meny-l">
        {menyTreff.map((x) => (
          <button key={x.id} class={'adm-mk' + (!smal && del === x.id ? ' pa' : '')} aria-current={!smal && del === x.id ? 'page' : undefined} onClick={() => { p.settSok(''); gaa({ del: x.id }); }}>
            <span class="adm-mk-ik"><Ik d={x.ik} px={16} /></span><span class="adm-mk-n">{x.navn}</span>
            {antall[x.id] !== undefined && <span class="adm-mk-a">{antall[x.id]}</span>}<span class="adm-mk-p" aria-hidden="true">›</span>
          </button>))}
        {!menyTreff.length && <span class="adm-tom">Ingen seksjoner passer.</span>}
      </div>
      <a href="/koble" class="adm-mk adm-mk-ut"><span class="adm-mk-ik"><Ik d={AIK.koble} px={16} /></span><span class="adm-mk-n">Koble til en server</span><span class="adm-mk-p" aria-hidden="true">↗</span></a>
    </nav>);

  const tilbake = (tekst: string, n: Nav) => <button class="adm-tilbake" onClick={() => gaa(n)}><span aria-hidden="true">‹</span> {tekst}</button>;
  const tilbakeRot = smal ? tilbake('Innstillinger', { del: '' }) : null;

  let innhold: ComponentChildren;
  if (treff) innhold = <Treff treff={treff} servere={servere} gaa={(n) => { p.settSok(''); gaa(n); }} />;
  else if (del === 'oversikt') innhold = <Oversikt {...p} d={d} sky={sky} lesere={lesere} harStack={harStack} inviter={() => setInviter(true)} tilbake={tilbakeRot} />;
  else if (del === 'boliger') innhold = <>{tilbakeRot}<Sidehode tittel="Boliger" under="Én Skjold Stack per bolig. «Åpne Stack her» finner boligen du er i ut fra internettlinjen." /><StackBoliger endret={p.lastServere} /></>;
  else if (del === 'servere') {
    const sv = nav.id ? servere.find((x) => x.id === nav.id) : undefined;
    innhold = sv ? <ServerDetalj sv={sv} {...p} d={d} sky={sky} oppdater={oppdater} endreHenting={(v) => setArk({ s: sv, v })} tilbake={tilbake('Servere', { del: 'servere' })} />
      : <ServerListe servere={servere} sky={sky} gaa={gaa} tilbake={tilbakeRot} />;
  } else if (del === 'personer') innhold = <PersonerOgTilgang nav={nav} gaa={gaa} d={d} feil={feil} oppdater={oppdater} inviter={() => setInviter(true)} endre={setEndre} tilbake={tilbakeRot} />;
  else if (del === 'mellom') innhold = <>{tilbakeRot}<Sidehode tittel="Tilgang mellom servere" under="Hvilke servere en server kan hente fra, for eksempel at Skjold Backup tar kopi av databasene. Bare servere du velger." />
    {lesere.length ? lesere.map((s) => s.tilgang!.map((v) => <HenteKort key={s.id + v.scope} s={s} v={v} servere={servere} endre={() => setArk({ s, v })} apne={() => gaa({ del: 'servere', id: s.id })} />))
      : <Kort><span class="adm-tom">Ingen servere ber om tilgang til andre ennå. Skjold Backup gjør det når den kobles til.</span></Kort>}</>;
  else innhold = <>{tilbakeRot}<Sidehode tittel="Koble servere automatisk" under="Én nøkkel i SKJOLD_CLOUD_KEY, så kobler Skjold-tjenestene seg til kontoen av seg selv når de starter." /><Autokobling /></>;

  const nokkel = (treff ? 'sok' : '') + del + (nav.vis || '') + (nav.id || '');
  return (<>
    <div class={'adm' + (smal ? ' smal' : '')}>
      {(!smal || (!nav.del && !treff)) && meny}
      {(!smal || nav.del || treff) && <div class="adm-innhold" key={nokkel}>{innhold}</div>}
    </div>
    {/* Vinduene ligger utenfor .adm-innhold: animasjonen der gir en transform, og da plasseres position:fixed feil. */}
    {ark && <VelgServere s={ark.s} v={ark.v} servere={servere} lukk={() => setArk(null)} lagret={(ny) => p.settServere((l) => l.map((x) => (x.id === ny.id ? { ...x, tilgang: ny.tilgang } : x)))} />}
    {inviter && d && <Inviter d={d} velg={(x) => { setInviter(false); setEndre(x); }} ferdig={(ok) => { setInviter(false); if (ok) void oppdater(); }} />}
    {endre && d && <Inviter d={d} person={endre} ferdig={(ok) => { setEndre(null); if (ok) void oppdater(); }} />}
  </>);
}

// ---------- Oversikt ----------

function Oversikt({ d, sky, servere, steder, tjenester, lesere, harStack, gaa, inviter, egne, tilbake }: InnstillingerProps & { d: Svar | null; sky: Record<string, string>; lesere: Server[]; harStack: boolean; inviter: () => void; tilbake: ComponentChildren }) {
  const nede = [...tjenester.filter((t) => sky[t.id] === 'nede').map((t) => t.navn), ...servere.filter((s) => sky[s.id] === 'nede').map((s) => serverTittel(s, servere))];
  const enheter = steder.reduce((a, x) => a + (x.enheter || 0), 0), paNett = steder.reduce((a, x) => a + (x.online || 0), 0);
  const invitert = d?.personer.filter((x) => x.invitert).length || 0;
  return (<>
    {tilbake}
    <Sidehode tittel="Oversikt" under="Serverne, personene og tilgangen i Skjold Cloud. Velg en seksjon for å endre." />
    <Statuser>
      <Statuskort etikett="Tjenester" verdi={tjenester.length} under={servere.length + (servere.length === 1 ? ' koblet server' : ' koblede servere')} onClick={() => gaa({ del: 'servere' })} />
      <Statuskort etikett="Nede nå" tone={nede.length ? 'rod' : 'gronn'} verdi={nede.length} under={nede.length ? nede.slice(0, 3).join(' · ') + (nede.length > 3 ? ' …' : '') : 'Alt svarer'} onClick={() => gaa({ del: 'servere' })} />
      <Statuskort etikett="Hjem" verdi={steder.length} under={enheter + ' enheter · ' + paNett + ' på nett'} onClick={() => { location.href = '/?app'; }} />
      <Statuskort etikett="Personer" tone={invitert ? 'gull' : undefined} verdi={d ? d.personer.length : '…'} under={!d ? 'Henter …' : invitert ? invitert + ' venter på invitasjon' : d.personer.length ? 'Du deler med dem' : 'Du deler ikke med noen'} onClick={() => gaa({ del: 'personer' })} />
    </Statuser>
    <div class="adm-to">
      <Kort tittel="Snarveier">
        <Rad ikon={<Logo d={AIK.del} tone="gull" />} tittel="Inviter en person" linje="Konto, tilgang og e-post i ett steg" onClick={inviter} />
        <Rad ikon={<Logo d={IK.personer} tone="demp" />} tittel="Personer og tilgang" linje={d ? `${d.personer.length} personer · ${d.servere.length} tjenester · ${d.steder.length} hjem` : 'Henter …'} onClick={() => gaa({ del: 'personer' })} />
        <Rad ikon={<Logo d={AIK.server} tone="demp" />} tittel="Servere" linje={`${servere.length} koblet${nede.length ? ' · ' + nede.length + ' svarer ikke' : ''}`} onClick={() => gaa({ del: 'servere' })} />
        {lesere.length > 0 && <Rad ikon={<Logo d={AIK.mellom} tone="demp" />} tittel="Tilgang mellom servere" linje={lesere.map((s) => serverTittel(s, servere)).join(' · ')} onClick={() => gaa({ del: 'mellom' })} />}
        {harStack && <Rad ikon={<Logo d={IK.hjem} tone="demp" />} tittel="Boliger" linje="Skjold Stack per bolig" onClick={() => gaa({ del: 'boliger' })} />}
        <Rad ikon={<Logo d={AIK.nokkel} tone="demp" />} tittel="Lag en koblingsnøkkel" linje="SKJOLD_CLOUD_KEY for Unraid, Docker og Proxmox" onClick={() => gaa({ del: 'autokobling' })} />
      </Kort>
      <Kort tittel="Tjenestenes egne innstillinger" hjelp="Brukere, bibliotek og innstillinger i hver tjeneste. Flisen åpner tjenesten.">
        <div class="cs-admin adm-egne">{egne}</div>
      </Kort>
    </div>
  </>);
}

// ---------- Søk ----------

function Treff({ treff, servere, gaa }: { treff: { deler: typeof DELER; personer: Person[]; tjenester: (Mal & { logo?: string; under: string })[]; servere: Server[] }; servere: Server[]; gaa: (n: Nav) => void }) {
  const tomt = !treff.deler.length && !treff.personer.length && !treff.tjenester.length && !treff.servere.length;
  return (<>
    <Sidehode tittel="Søk" under={tomt ? 'Ingen treff. Prøv et navn, en e-post, en tjeneste eller en server.' : undefined} />
    {treff.deler.length > 0 && <Kort tittel="Seksjoner">{treff.deler.map((x) => <Rad key={x.id} ikon={<Logo d={x.ik} tone="demp" />} tittel={x.navn} onClick={() => gaa({ del: x.id })} />)}</Kort>}
    {treff.personer.length > 0 && <Kort tittel="Personer" antall={treff.personer.length}>{treff.personer.slice(0, 20).map((x) => <Rad key={x.epost} ikon={<Avatar navn={x.navn || x.epost} px={36} ring={false} />} tittel={x.navn || x.epost.split('@')[0]} linje={x.epost} onClick={() => gaa({ del: 'personer', id: x.epost })} />)}</Kort>}
    {treff.tjenester.length > 0 && <Kort tittel="Hvem har tilgang til" antall={treff.tjenester.length}>{treff.tjenester.slice(0, 20).map((x) => <Rad key={x.id} ikon={<LogoBilde logo={x.logo} />} tittel={x.navn} linje={x.under} onClick={() => gaa({ del: 'personer', vis: 'tjeneste', id: x.id })} />)}</Kort>}
    {treff.servere.length > 0 && <Kort tittel="Servere" antall={treff.servere.length}>{treff.servere.slice(0, 20).map((x) => <Rad key={x.id} ikon={<LogoBilde logo={srvLogo(x)} />} tittel={serverTittel(x, servere)} linje={x.remote?.hostname || egetNavn(x) || 'Bare hjemmenettet'} onClick={() => gaa({ del: 'servere', id: x.id })} />)}</Kort>}
  </>);
}

// ---------- Servere ----------

function ServerListe({ servere, sky, gaa, tilbake }: { servere: Server[]; sky: Record<string, string>; gaa: (n: Nav) => void; tilbake: ComponentChildren }) {
  const nede = servere.filter((s) => sky[s.id] === 'nede').length;
  return (<>
    {tilbake}
    <Sidehode tittel="Servere" under={`${servere.length} koblet til kontoen${nede ? ' · ' + nede + ' svarer ikke' : ''}. Velg en server for å se hvem som har tilgang, dele den og velge hva den kan hente fra.`}>
      <a href="/koble" class="k-knapp gull">+ Koble til ny</a>
    </Sidehode>
    {!servere.length ? <Kort><span class="adm-tom">Ingen servere er koblet til ennå. Koble til med koden som vises i tjenesten, eller med en nøkkel under «Koble servere automatisk».</span></Kort>
      : gruppert(sorter(servere)).map(([g, l]) => (
        <Kort key={g} tittel={g} antall={l.length} tett>
          <div class="adm-srv-liste">
            {l.map((sv) => {
              const st = serverStatus(sv, sky), egen = !sv.remote ? egenAdresse(sv.urls?.remote) : null;
              const andre = sv.medlemmer.filter((m) => m.rolle !== 'owner');
              const adr = sv.remote ? sv.remote.hostname : egen ? egen.vert : 'Bare hjemmenettet';
              const linje = [egetNavn(sv) && serverTittel(sv, servere) === SERVERTYPER[sv.kind]?.navn ? egetNavn(sv) : '', sv.version ? 'v' + sv.version.replace(/^v/, '') : ''].filter(Boolean).join(' · ');
              return (
                <button key={sv.id} class="adm-srv" onClick={() => gaa({ del: 'servere', id: sv.id })}>
                  <span class="adm-srv-n"><LogoBilde logo={srvLogo(sv)} />
                    <span class="k-navn"><b title={sv.name}>{serverTittel(sv, servere)}</b><span>{linje || adr}</span><span class="adm-smal-linje">{adr}</span></span></span>
                  <span class={'adm-srv-adr' + (sv.remote || egen ? ' mono' : ' demp')} title={egen ? 'Serverens egen adresse, ikke en Skjold-tunnel' : undefined}>{adr}</span>
                  <span class="adm-srv-delt">{andre.length ? <span class="cs-av" title={andre.map((m) => m.navn || m.epost).join(', ')}>
                    {andre.slice(0, 3).map((m) => <span key={m.epost} class="cs-av-i"><Avatar navn={m.navn || m.epost} px={22} ring={false} /></span>)}
                    {andre.length > 3 && <span class="cs-av-i cs-pluss">+{andre.length - 3}</span>}</span> : <span class="demp">Bare deg</span>}</span>
                  <span class={'k-status ' + st[0]} title={st[2]}><i />{st[1]}</span>
                  <span class="adm-pil" aria-hidden="true">›</span>
                </button>);
            })}
          </div>
        </Kort>))}
  </>);
}

function ServerDetalj({ sv, servere, sky, d, oppdater, settServere, gaa, byttAdresse, fjernServer, endreHenting, tilbake }: InnstillingerProps & { sv: Server; sky: Record<string, string>; d: Svar | null; oppdater: () => Promise<void>; endreHenting: (v: Valgt) => void; tilbake: ComponentChildren }) {
  const tittel = serverTittel(sv, servere), st = serverStatus(sv, sky), egen = !sv.remote ? egenAdresse(sv.urls?.remote) : null;
  const url = sv.remote?.url || sv.urls?.remote || sv.urls?.local?.[0] || '';
  const [epost, setEpost] = useState(''), [admin, setAdmin] = useState(false), [jobber, setJobber] = useState('');
  const rolle = { owner: 'EIER', admin: 'ADMINISTRATOR', member: 'MEDLEM' };
  const endret = (s: Server) => settServere((l) => l.map((x) => (x.id === s.id ? { ...x, ...s } : x)));
  const leggTil = async () => {
    setJobber('+'); kjenn();
    try { endret(await kall<Server>('POST', `/api/hjem/konto/servere/${sv.id}/medlemmer`, { epost: epost.trim(), admin })); visMelding('Delt med ' + epost.trim()); setEpost(''); setAdmin(false); void oppdater(); }
    catch (e) { visMelding((e as Error).message); } finally { setJobber(''); }
  };
  const fjern = async (m: Medlem) => {
    if (!confirm(`Ta tilgangen til ${tittel} fra ${m.navn || m.epost}?`)) return;
    setJobber(m.epost);
    try { endret(await kall<Server>('DELETE', `/api/hjem/konto/servere/${sv.id}/medlemmer/${encodeURIComponent(m.epost)}`)); visMelding((m.navn || m.epost) + ' har ikke tilgang lenger'); void oppdater(); }
    catch (e) { visMelding((e as Error).message); } finally { setJobber(''); }
  };
  // Servere som kan hente fra denne
  const hentesAv = servere.filter((x) => x.id !== sv.id && (x.tilgang || []).some((v) => v.til === '*' || v.til === 'arvet' || (Array.isArray(v.til) && v.til.includes(sv.id))));
  const harKvote = d?.servere.find((x) => x.id === sv.id)?.kvote;
  return (<>
    {tilbake}
    <div class="adm-hode">
      <LogoBilde logo={srvLogo(sv)} px={56} />
      <div class="adm-hode-t"><h1>{tittel}</h1>
        <p>{[egetNavn(sv), SERVERTYPER[sv.kind]?.navn !== tittel ? SERVERTYPER[sv.kind]?.navn : '', sv.version ? 'v' + sv.version.replace(/^v/, '') : ''].filter(Boolean).join(' · ') || sv.kind}</p>
        <span class={'k-status ' + st[0]}><i />{st[1]}<span class="adm-hode-sett">{st[2]}</span></span></div>
      <div class="k-handl">
        {url && <a href={url} target="_blank" rel="noopener noreferrer" class="k-knapp">Åpne ↗</a>}
        <Prikkmeny tittel={'Valg for ' + tittel} valg={[
          { tekst: 'Endre adresse', ik: AIK.adresse, av: !sv.remote, gjor: () => byttAdresse(sv) },
          { tekst: 'Fjern fra kontoen …', ik: AIK.fjern, fare: true, skille: true, gjor: () => { fjernServer(sv, tittel); } }]} />
      </div>
    </div>
    <div class="adm-to">
      <div class="k-kol">
        <Kort tittel="Hvem har tilgang" antall={sv.medlemmer.length} hjelp="De du deler med, får en bruker på serveren med navn og profilbilde fra Skjold-kontoen sin, og ser den i Skjold Cloud. De logger inn med «Logg inn med Skjold».">
          {sv.medlemmer.map((m) => (
            <Rad key={m.epost} ikon={<Avatar navn={m.navn || m.epost} px={36} ring={false} />} tittel={m.navn || m.epost.split('@')[0]} linje={m.epost}
              status={<Pille tone={m.rolle === 'member' ? 'demp' : 'gull'}>{rolle[m.rolle]}</Pille>}>
              {m.rolle !== 'owner' && <button class={'k-knapp liten fare' + (jobber === m.epost ? ' jobber' : '')} disabled={!!jobber} onClick={() => void fjern(m)}>Fjern</button>}
            </Rad>))}
          <form class="adm-del" onSubmit={(e) => { e.preventDefault(); if (epost.includes('@')) void leggTil(); }}>
            <b>Del med …</b>
            <div class="adm-del-r">
              <input value={epost} onInput={(e) => setEpost(e.currentTarget.value)} placeholder="E-post til Skjold-kontoen" type="email" inputMode="email" autoComplete="off" class="k-felt" aria-label="E-post" />
              <label class="adm-del-a"><Bryter pa={admin} endre={setAdmin} etikett="Administrator" />Administrator</label>
              <button type="submit" class={'k-knapp gull' + (jobber === '+' ? ' jobber' : '')} disabled={!epost.includes('@') || !!jobber}>Del</button>
            </div>
          </form>
          {harKvote && <span class="k-fot">Lagringsgrensen per person settes under <button class="adm-lenke" onClick={() => gaa({ del: 'personer', vis: 'tjeneste', id: sv.id })}>Personer og tilgang</button>.</span>}
        </Kort>
      </div>
      <div class="k-kol">
        <Kort tittel="Adresse">
          <div class="k-felt-rad"><span class="k-felt-e">Skjold-adresse</span><span class="k-felt-v">{sv.remote ? <a href={sv.remote.url} target="_blank" rel="noopener noreferrer" class="cs-adr adm-brekk">{sv.remote.hostname}</a> : <span class="demp">Ingen</span>}</span>
            {sv.remote && <span class="k-handl"><button class="k-knapp liten" onClick={() => byttAdresse(sv)}>Endre</button></span>}</div>
          {egen && <div class="k-felt-rad"><span class="k-felt-e">Egen adresse</span><span class="k-felt-v"><a href={egen.url} target="_blank" rel="noopener noreferrer" class="cs-adr adm-brekk">{egen.vert}</a></span></div>}
          {(sv.urls?.local || []).length > 0 && <div class="k-felt-rad"><span class="k-felt-e">Hjemmenettet</span><span class="k-felt-v mono adm-brekk">{sv.urls!.local!.map(vert).join(' · ')}</span></div>}
          <div class="k-felt-rad"><span class="k-felt-e">Sist sett</span><span class="k-felt-v">{sv.sist ? tid(sv.sist) : 'Har ikke meldt seg ennå'}</span></div>
        </Kort>
        {(sv.tilgang || []).map((v) => <HenteKort key={v.scope} s={sv} v={v} servere={servere} endre={() => endreHenting(v)} />)}
        {hentesAv.length > 0 && <Kort tittel="Hentes av" hjelp="Servere som kan hente fra denne, for eksempel Skjold Backup. Endres på serveren som henter.">
          {hentesAv.map((x) => <Rad key={x.id} ikon={<LogoBilde logo={srvLogo(x)} />} tittel={serverTittel(x, servere)} linje={(x.tilgang || []).map((v) => 'Kan ' + v.tekst).join(' · ')} onClick={() => gaa({ del: 'servere', id: x.id })} />)}
        </Kort>}
      </div>
    </div>
  </>);
}

// ---------- Tilgang mellom servere ----------

/** Én kildeserver: hvilke servere den kan hente fra, som brikker, og «Endre». Lange lister vises aldri utbrettet. */
function HenteKort({ s, v, servere, endre, apne }: { s: Server; v: Valgt; servere: Server[]; endre: () => void; apne?: () => void }) {
  const andre = sorter(servere.filter((x) => x.id !== s.id));
  const valgte = v.til === '*' || v.til === 'arvet' ? andre : andre.filter((x) => (v.til as string[]).includes(x.id));
  const MAKS = 6, vis = valgte.slice(0, MAKS);
  return (
    <section class="k-kort adm-hent">
      <header class="adm-hent-h">
        {apne ? <button class="adm-hent-k" onClick={apne}><LogoBilde logo={srvLogo(s)} /><span class="k-navn"><b>{serverTittel(s, servere)}</b><span>Kan {v.tekst} fra:</span></span></button>
          : <span class="adm-hent-k"><Logo d={AIK.mellom} tone="demp" /><span class="k-navn"><b>Kan hente fra</b><span>Kan {v.tekst} fra:</span></span></span>}
        <button class="k-knapp liten" onClick={endre}>Endre</button>
      </header>
      {v.til === 'arvet' && <p class="adm-merk">Koblet til før du kunne velge, så den kan lese alle serverne dine. Trykk «Endre» for å velge selv.</p>}
      <div class="adm-brikker">
        {v.til === '*' ? <span class="adm-brikke gull">Alle {andre.length} serverne, også nye</span>
          : <>{vis.map((x) => <span key={x.id} class="adm-brikke" title={x.name}>{srvLogo(x) ? <img src={'/logo/tjenester/' + srvLogo(x) + '.png?v=6'} alt="" /> : <i />}{serverTittel(x, servere)}</span>)}
            {valgte.length > MAKS && <button class="adm-brikke mer" onClick={endre}>+{valgte.length - MAKS} til</button>}
            {!valgte.length && <span class="adm-tom">Ingen ennå. Trykk «Endre» for å velge.</span>}</>}
      </div>
    </section>);
}

/** Arket for å velge hvilke servere en server kan hente fra: avkrysning, «Velg alle / ingen» og «også nye». */
function VelgServere({ s, v, servere, lukk, lagret }: { s: Server; v: Valgt; servere: Server[]; lukk: () => void; lagret: (s: Server) => void }) {
  const andre = sorter(servere.filter((x) => x.id !== s.id));
  const [valgt, setValgt] = useState<Set<string>>(() => new Set(v.til === '*' || v.til === 'arvet' ? andre.map((x) => x.id) : v.til));
  const [senere, setSenere] = useState(v.til === '*'), [f, setF] = useState(''), [jobber, setJobber] = useState(false);
  const navn = serverTittel(s, servere), q = f.trim().toLowerCase();
  const synlige = andre.filter((x) => !q || (serverTittel(x, servere) + ' ' + x.name).toLowerCase().includes(q));
  const vipp = (id: string, pa: boolean) => { const n = new Set(valgt); if (pa) n.add(id); else n.delete(id); setValgt(n); };
  const lagre = async () => {
    setJobber(true);
    try {
      const r = await kall<Server>('PUT', `/api/hjem/konto/servere/${s.id}/tilgang`, { scope: v.scope, til: senere ? '*' : andre.filter((x) => valgt.has(x.id)).map((x) => x.id) });
      lagret(r); kjenn([10, 60, 18]); visMelding(senere ? `${navn} kan hente fra alle serverne, også nye` : `${navn} kan hente fra ${valgt.size} ${valgt.size === 1 ? 'server' : 'servere'}`); lukk();
    } catch (e) { visMelding((e as Error).message); } finally { setJobber(false); }
  };
  return (
    <Ark tittel={`${navn} kan ${v.tekst} fra`} under="Bare servere du kjenner. Typen er det serveren sier om seg selv." lukk={lukk}
      fot={<><span class="adm-ark-tell">{senere ? 'Alle, også nye' : `${valgt.size} av ${andre.length} valgt`}</span><button class="k-knapp" onClick={lukk}>Avbryt</button><button class={'k-knapp gull' + (jobber ? ' jobber' : '')} disabled={jobber} onClick={() => void lagre()}>Lagre</button></>}>
      <label class="adm-velg-r senere"><span class="k-navn"><b>Også servere jeg kobler til senere</b><span>Gir tilgang til alle, også nye</span></span><Bryter pa={senere} endre={setSenere} etikett="Også servere jeg kobler til senere" /></label>
      <div class="adm-ark-verktoy">
        <Sok verdi={f} endre={setF} plass="Finn en server" />
        <button class="k-knapp liten" disabled={senere} onClick={() => setValgt(new Set(andre.map((x) => x.id)))}>Velg alle</button>
        <button class="k-knapp liten" disabled={senere} onClick={() => setValgt(new Set())}>Ingen</button>
      </div>
      <div class="adm-velg">
        {synlige.map((x) => (
          <label key={x.id} class={'adm-velg-r' + (senere ? ' av' : '')}>
            <input type="checkbox" checked={senere || valgt.has(x.id)} disabled={senere} onChange={(e) => vipp(x.id, e.currentTarget.checked)} />
            <LogoBilde logo={srvLogo(x)} px={30} />
            <span class="k-navn"><b>{serverTittel(x, servere)}</b><span>{x.remote?.hostname || egetNavn(x) || 'Bare hjemmenettet'}</span></span>
          </label>))}
        {!andre.length && <span class="adm-tom">Du har ingen andre servere koblet til.</span>}
        {andre.length > 0 && !synlige.length && <span class="adm-tom">Ingen treff for «{f}».</span>}
      </div>
    </Ark>);
}

// ---------- Personer og tilgang ----------

function PersonerOgTilgang({ nav, gaa, d, feil, oppdater, inviter, endre, tilbake: tilbakeRot }: { nav: Nav; gaa: (n: Nav) => void; d: Svar | null; feil: string; oppdater: () => Promise<void>; inviter: () => void; endre: (p: Person) => void; tilbake: ComponentChildren }) {
  const tilbake = (tekst: string, n: Nav) => <button class="adm-tilbake" onClick={() => gaa(n)}><span aria-hidden="true">‹</span> {tekst}</button>;
  const vis = nav.vis === 'tjeneste' ? 'tjeneste' : 'person';
  const [jobber, setJobber] = useState('');
  const hode = <Sidehode tittel="Personer og tilgang" under="Hvem som har tilgang til tjenestene og hjemmene dine. Endringer gjelder med en gang.">
    <button class="k-knapp gull" disabled={!d} onClick={() => { kjenn(); inviter(); }}>+ Inviter en person</button>
  </Sidehode>;
  if (feil && !d) return <>{tilbakeRot}{hode}<Kort><span style="color:var(--rod2);font-size:13.5px">ⓘ {feil}</span></Kort></>;
  if (!d) return <>{tilbakeRot}{hode}<Kort><span class="adm-tom">Henter …</span></Kort></>;

  const tjenester: (Mal & { logo?: string; under: string; kind: string })[] = d.servere.map((s) => ({ type: 'srv' as const, id: s.id, navn: PRODUKT[s.kind] ? 'Skjold ' + PRODUKT[s.kind] : s.name, logo: LOGO[s.kind], kind: s.kind,
    under: PRODUKT[s.kind] && s.name !== 'Skjold ' + PRODUKT[s.kind] && s.name !== PRODUKT[s.kind] && !/^skjold$/i.test(s.name) && !/^([0-9a-f]{12}|[0-9a-f]{64})$/i.test(s.name) ? s.name : '' }));
  const hjem: (Mal & { logo: string; under: string })[] = d.steder.map((s) => ({ type: 'hjem' as const, id: s.id, navn: s.navn, logo: 'hjem', under: 'Hjem' }));
  const har = (p: Person, k: Mal) => (k.type === 'srv' ? p.servere.find((s) => s.id === k.id) : p.steder.find((s) => s.id === k.id));
  const vipp = async (p: Person, k: Mal, pa: boolean) => {
    const n = p.epost + '|' + k.type + k.id + '|' + (pa ? 1 : 0);
    kjenn(); setJobber(n);
    try { await settTilgang(d, p, k, pa); kjenn([10, 60, 18]); visMelding(`${p.navn || p.epost} ${pa ? 'har fått' : 'har mistet'} tilgang til ${k.navn}`); await oppdater(); }
    catch (e) { kjenn([30, 50, 30]); visMelding((e as Error).message); } finally { setJobber(''); }
  };
  /** Bryteren for én person og én tjeneste/ett hjem. Viser ønsket verdi mens den lagrer. */
  const bryter = (p: Person, k: Mal) => {
    const pref = p.epost + '|' + k.type + k.id + '|', venter = jobber.startsWith(pref);
    return <Bryter pa={venter ? jobber.endsWith('|1') : !!har(p, k)} jobber={venter} av={!!jobber && !venter} etikett={`${k.navn} for ${p.navn || p.epost}`} endre={(v) => void vipp(p, k, v)} />;
  };
  const segment = <Segment etikett="Visning" valg={[['person', 'Per person'], ['tjeneste', 'Per tjeneste']]} verdi={vis} endre={(v) => gaa({ del: 'personer', ...(v === 'tjeneste' ? { vis: 'tjeneste' as const } : {}) })} />;
  const merker = (p: Person) => <>{p.invitert && <Pille tone="gull" title={'Invitert ' + kortDato(p.invitert.laget)}>INVITERT</Pille>}{p.servere.some((s) => s.rolle === 'admin') && <Pille tone="gull">ADMIN</Pille>}</>;

  // --- Én person: tjenestene som brytere i grupper, og hjemmene ---
  if (vis === 'person' && nav.id) {
    const p = d.personer.find((x) => x.epost === nav.id);
    if (!p) return <>{tilbake('Personer', { del: 'personer' })}<Kort><span class="adm-tom">Fant ikke {nav.id}. Personen er kanskje fjernet.</span></Kort></>;
    const nyLenke = async () => {
      try {
        const r = await kall<{ sendt: boolean; lenke: string }>('POST', `/api/hjem/konto/personer/${encodeURIComponent(p.epost)}/invitasjon`);
        if (r.sendt) visMelding('Ny invitasjon er sendt til ' + p.epost);
        else { void navigator.clipboard?.writeText(r.lenke); void spor({ tittel: 'Send lenken selv', tekst: 'E-post er ikke satt opp. Lenken er kopiert, send den til personen.', verdi: r.lenke, kun: true, knapp: 'Ferdig' }); }
        await oppdater();
      } catch (e) { visMelding((e as Error).message); }
    };
    const fjern = async () => {
      if (!confirm(`Fjerne ${p.navn || p.epost}? Personen mister tilgangen til alle tjenestene og hjemmene dine. Kontoen deres slettes ikke.`)) return;
      try { await kall('DELETE', `/api/hjem/konto/personer/${encodeURIComponent(p.epost)}`); visMelding('Fjernet ' + (p.navn || p.epost)); gaa({ del: 'personer' }); await oppdater(); }
      catch (e) { visMelding((e as Error).message); }
    };
    return (<>
      {tilbake('Personer', { del: 'personer' })}
      <div class="adm-hode">
        <Avatar navn={p.navn || p.epost} px={56} ring={false} />
        <div class="adm-hode-t"><h1>{p.navn || p.epost.split('@')[0]}</h1><p>{p.epost}</p><span class="k-piller">{merker(p)}{!p.invitert && <Pille tone="gronn">AKTIV</Pille>}</span></div>
        <div class="k-handl">
          <button class="k-knapp" onClick={() => { kjenn(); endre(p); }}>Rolle og grense …</button>
          <Prikkmeny tittel={'Valg for ' + (p.navn || p.epost)} valg={[
            { tekst: p.invitert ? 'Send invitasjon på nytt' : 'Send invitasjon', ik: AIK.post, gjor: () => void nyLenke() },
            { tekst: 'Fjern personen …', ik: AIK.fjern, fare: true, skille: true, gjor: () => void fjern() }]} />
        </div>
      </div>
      {!tjenester.length && !hjem.length && <Kort><span class="adm-tom">Du har ingen tjenester eller hjem å dele ennå.</span></Kort>}
      <div class="adm-grupper">
        {gruppert(tjenester).map(([g, l]) => (
          <Kort key={g} tittel={<>{g}<span class="k-antall">{l.filter((k) => har(p, k)).length} av {l.length}</span></>} tett>
            {l.map((k) => { const s = p.servere.find((x) => x.id === k.id); return (
              <Rad key={k.id} ikon={<LogoBilde logo={k.logo} />} tittel={k.navn} linje={k.under || undefined}
                status={<>{s?.rolle === 'admin' && <Pille tone="gull">ADMIN</Pille>}{s?.kvote ? <Pille>{visGrense(s.kvote)}</Pille> : null}</>}>{bryter(p, k)}</Rad>); })}
          </Kort>))}
        {hjem.length > 0 && <Kort tittel={<>Hjemmene<span class="k-antall">{hjem.filter((k) => har(p, k)).length} av {hjem.length}</span></>} tett>
          {hjem.map((k) => <Rad key={k.id} ikon={<LogoBilde logo="hjem" />} tittel={k.navn} linje="Skjold-enhetene i hjemmet">{bryter(p, k)}</Rad>)}
        </Kort>}
      </div>
      <span class="adm-fot">Rolle (medlem eller administrator) og lagringsgrense for Drive og Bilder endres med «Rolle og grense».</span>
    </>);
  }

  // --- Én tjeneste eller ett hjem: hvem har tilgang ---
  if (vis === 'tjeneste' && nav.id) {
    const k = nav.id.startsWith('hjem:') ? hjem.find((x) => 'hjem:' + x.id === nav.id) : tjenester.find((x) => x.id === nav.id);
    if (!k) return <>{tilbake('Tjenester', { del: 'personer', vis: 'tjeneste' })}<Kort><span class="adm-tom">Fant ikke tjenesten.</span></Kort></>;
    const med = d.personer.filter((p) => har(p, k));
    return (<>
      {tilbake('Tjenester', { del: 'personer', vis: 'tjeneste' })}
      <div class="adm-hode">
        <LogoBilde logo={k.logo} px={56} />
        <div class="adm-hode-t"><h1>{k.navn}</h1><p>{[k.under, `${med.length} av ${d.personer.length} har tilgang`].filter(Boolean).join(' · ')}</p></div>
        <div class="k-handl">
          {k.type === 'srv' && <button class="k-knapp" onClick={() => gaa({ del: 'servere', id: k.id })}>Serveren ›</button>}
          <button class="k-knapp gull" onClick={() => { kjenn(); inviter(); }}>+ Inviter</button>
        </div>
      </div>
      <Kort tittel="Hvem har tilgang" antall={med.length}>
        {d.personer.map((p) => { const s = k.type === 'srv' ? p.servere.find((x) => x.id === k.id) : undefined; return (
          <Rad key={p.epost} ikon={<Avatar navn={p.navn || p.epost} px={36} ring={false} />} tittel={p.navn || p.epost.split('@')[0]} linje={p.epost}
            status={<>{s?.rolle === 'admin' && <Pille tone="gull">ADMIN</Pille>}{s?.kvote ? <Pille>{visGrense(s.kvote)}</Pille> : null}{p.invitert && <Pille tone="gull">INVITERT</Pille>}</>}>
            {k.type === 'srv' && s && <button class="k-knapp liten" onClick={() => { kjenn(); endre(p); }}>Rolle</button>}{bryter(p, k)}</Rad>); })}
        {!d.personer.length && <span class="adm-tom">Du deler ikke med noen ennå. Inviter en person, så dukker de opp her.</span>}
      </Kort>
    </>);
  }

  // --- Listene ---
  return (<>
    {tilbakeRot}{hode}
    <div class="adm-verktoy">{segment}</div>
    {vis === 'person' ? (
      <Kort tittel="Personer" antall={d.personer.length}>
        {d.personer.map((p) => {
          const tj = [...new Set(p.servere.map((s) => PRODUKT[s.kind] || s.name))];
          const linje = [tj.length ? tj.slice(0, 3).join(', ') + (tj.length > 3 ? ` +${tj.length - 3}` : '') : '', p.steder.length ? p.steder.length + (p.steder.length === 1 ? ' hjem' : ' hjem') : ''].filter(Boolean).join(' · ') || 'Bare konto';
          return <Rad key={p.epost} ikon={<Avatar navn={p.navn || p.epost} px={36} ring={false} />} tittel={p.navn || p.epost.split('@')[0]} status={merker(p)} linje={<><span class="adm-skjul-smal">{p.epost} · </span>{linje}</>} onClick={() => gaa({ del: 'personer', id: p.epost })} />;
        })}
        {!d.personer.length && <span class="adm-tom">Du deler ikke med noen ennå. Trykk «Inviter en person» for å begynne.</span>}
      </Kort>
    ) : (<div class="adm-grupper">
      {[...gruppert(tjenester), ...(hjem.length ? [['Hjemmene', hjem.map((k) => ({ ...k, kind: 'hjem' }))] as [string, typeof tjenester]] : [])].map(([g, l]) => (
        <Kort key={g} tittel={g} tett>
          <div class="adm-srv-liste">
            {l.map((k) => { const med = d.personer.filter((p) => har(p, k)), id = k.type === 'hjem' ? 'hjem:' + k.id : k.id; return (
              <button key={id} class="adm-srv adm-tj" onClick={() => gaa({ del: 'personer', vis: 'tjeneste', id })}>
                <span class="adm-srv-n"><LogoBilde logo={k.logo} /><span class="k-navn"><b>{k.navn}</b><span>{[k.under, med.length ? `${med.length} ${med.length === 1 ? 'person' : 'personer'}` : 'Bare deg'].filter(Boolean).join(' · ')}</span></span></span>
                <Stabel personer={med} />
                <span class="adm-pil" aria-hidden="true">›</span>
              </button>); })}
          </div>
        </Kort>))}
      {!tjenester.length && !hjem.length && <Kort><span class="adm-tom">Ingen tjenester eller hjem å dele ennå.</span></Kort>}
    </div>)}
  </>);

}

/** Små profilbilder på rad (hvem har tilgang). Skjules på smal skjerm. */
function Stabel({ personer }: { personer: Person[] }) {
  if (!personer.length) return null;
  return <span class="cs-av adm-skjul-smal" title={personer.map((m) => m.navn || m.epost).join(', ')}>
    {personer.slice(0, 4).map((m) => <span key={m.epost} class="cs-av-i"><Avatar navn={m.navn || m.epost} px={22} ring={false} /></span>)}
    {personer.length > 4 && <span class="cs-av-i cs-pluss">+{personer.length - 4}</span>}</span>;
}

// ---------- Boliger (Skjold Stack per bolig) ----------

/** Stack per bolig: én Skjold Stack per bolig (skjold/sky, /api/hjem/stack/boliger). */
interface Bolig { id: string; server_id: string; navn: string; url: string; lokal: string[]; nett: string[]; standard: boolean; her: boolean; sett: number | null; pa_nett: boolean }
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
  return (
    <Kort tittel="Boliger" antall={boliger?.length}
      hjelp="Hver bolig har sin egen Skjold Stack. «Åpne Stack her» finner boligen du er i ut fra internettlinjen, og prøver adressen på hjemmenettet først. Uten treff åpnes boligen du brukte sist, ellers standardboligen. Navnet settes i Stack (Innstillinger) eller her."
      handl={<a href="/stack" class="k-knapp liten gull">Åpne Stack her</a>}>
      <div class="cs-srv adm-bol"><Tabell kol={['Bolig', 'Adresse', 'Status', '']} mal="minmax(0,1.3fr) minmax(0,1.2fr) 150px 36px" tom={!boliger ? 'Henter …' : 'Ingen boliger ennå. Koble Skjold Stack til kontoen, så dukker boligen opp her.'}>
        {(boliger || []).map((b) => {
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
                { tekst: 'Åpne', ik: AIK.apne, gjor: () => { window.open('/stack?bolig=' + encodeURIComponent(b.id), '_blank', 'noopener'); } },
                { tekst: 'Gi nytt navn …', ik: AIK.navn, gjor: () => void nyttNavn(b) },
                b.standard ? { tekst: 'Ikke standard', ik: AIK.stjerne, gjor: () => void endre(b, { standard: false }, 'Ingen standardbolig') }
                  : { tekst: 'Bruk som standard', ik: AIK.stjerne, gjor: () => void endre(b, { standard: true }, b.navn + ' er standard') },
                { tekst: 'Fjern fra kontoen …', ik: AIK.fjern, fare: true, skille: true, gjor: () => void fjern(b) }]} /></Td>
            </Tr>);
        })}
      </Tabell></div>
    </Kort>);
}

// ---------- Koble servere automatisk ----------

type AutoNokkel = { id: string; navn: string; laget: number; sist: number | null; antall: number; slutt?: string };
/** Koble servere automatisk: én nøkkel i SKJOLD_CLOUD_KEY, så kobler Skjold-tjenestene seg til av seg selv. */
function Autokobling() {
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
  return (<>
    <Kort tittel="Lag en nøkkel" hjelp={hjelp}>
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
    </Kort>
    <Kort tittel="Nøklene" antall={nokler?.length}>
      <div class="cs-nok"><Tabell kol={['Nøkkel', 'Laget', 'Koblet', 'Sist brukt', '']} mal="minmax(0,1.4fr) minmax(0,1fr) minmax(0,1fr) minmax(0,1fr) 36px" tom={!nokler ? 'Henter …' : 'Ingen nøkler ennå.'}>
        {vist.map((n) => (
          <Tr key={n.id}>
            <Td kl="hoved"><Logo d={AIK.nokkel} tone="demp" /><span class="k-navn"><b>{n.navn}</b>{n.slutt && <span class="mono">…{n.slutt}</span>}</span></Td>
            <Td e="Laget" kl="demp"><span title={tid(n.laget)}>{kortDato(n.laget)}</span></Td>
            <Td e="Koblet" kl={n.antall ? '' : 'demp'}>{n.antall ? `${n.antall} ${n.antall === 1 ? 'server' : 'servere'}` : 'Ikke brukt'}</Td>
            <Td e="Sist brukt" kl="demp">{n.sist ? <span title={tid(n.sist)}>{Date.now() / 1000 - n.sist < 120 ? 'Nå' : Date.now() / 1000 - n.sist < 86400 * 60 ? siden(n.sist) + ' siden' : kortDato(n.sist)}</span> : '–'}</Td>
            <Td kl="slutt"><Prikkmeny tittel={'Valg for ' + n.navn} valg={[{ tekst: 'Trekk tilbake', fare: true, gjor: () => void slett(n) }]} /></Td>
          </Tr>))}
      </Tabell></div>
      {sortert.length > 3 && <button class="k-knapp tekst cs-vis" onClick={() => setAlle(!alle)}>{alle ? 'Vis færre' : `Vis alle (${sortert.length})`}</button>}
    </Kort>
  </>);
}
