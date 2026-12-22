// Skjold Cloud-dashbordet på hjem.skjold-lab.com/ (roten), også på /konto/?side=cloud. Det eneste Cloud-dashbordet. Sidestolpe til venstre, innholdet i midten (tjenester,
// koblede servere og Skjold-hjem nederst) og kontoen til høyre. På iPad og mobil flyttes kontopanelet under innholdet, og
// sidestolpen blir en meny. Lys og mørk modus følger systemet, og kan byttes (huskes i nettleseren).
// Bare ekte data fra API-et: /api/hjem/konto/tjenester, /apper og /servere (skjold/sky). Tomme lister vises som tomme.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import './dashbord.css';
import { kall, visMelding, tid } from './felles';
import { Avatar } from './nye';
import { Autokobling, Deling, IK_NOKKEL, Ikon, ServerTilgang, Skjema, StackBoliger, TYPER, opphav, rentNotat, vert, type Klient, type Samtykke, type Server, type Tjeneste } from './cloud';
import { TilgangTabell } from './personer';
import { FamilieKort, type Familie } from './familie';
import { AIK, Innstillinger, lesNav, navUrl, type Nav } from './innstillinger';
import { spor } from './ui';
import { PRODUKT, PRODUKTER, PRODUKTSIDE, TORGET_APK, logo, privatVert, produktFor, visningsnavn, type Produkt } from './produkter';

export interface CloudKonto { epost: string; navn: string; bilde: string; tofa: { aktiv: boolean; passkeys: unknown[] } }
interface StedKort { id: string; navn: string; rolle: string; enheter: number; online: number }
type St = 'sjekker' | 'oppe' | 'nede' | 'lokal';
type Tema = 'system' | 'lys' | 'mork';

const ls = {
  get: (k: string) => { try { return localStorage.getItem(k) || ''; } catch { return ''; } },
  set: (k: string, v: string) => { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch { /* privat vindu */ } },
};
const TEMA_KEY = 'skjold-cloud-tema';

/** Strekikoner (24 × 24) for det som ikke er produkter: menyen, kontosidene og knappene. */
const IK = {
  oversikt: 'M3 11l9-7 9 7M5 10v10h14V10', hjem: 'M3 11l9-7 9 7M5 10v10h14V10M10 20v-5h4v5', apper: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
  sky: 'M7 18h10a4 4 0 0 0 .5-7.97A6 6 0 0 0 6 9.5 4.25 4.25 0 0 0 7 18z', lenke: 'M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1',
  skjold: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z', konto: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0',
  nokkel: 'M14 10a4 4 0 1 0-3.9 4.9L8 17v3h3v-2h2l1.2-1.2A4 4 0 0 0 14 10z', sok: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4',
  sol: 'M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4',
  mane: 'M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z', auto: 'M12 3a9 9 0 1 0 0 18zM12 3a9 9 0 0 1 0 18',
  meny: 'M4 7h16M4 12h16M4 17h16', lukk: 'M6 6l12 12M18 6L6 18', pil: 'M9 6l6 6-6 6', pluss: 'M12 5v14M5 12h14', blyant: 'M4 20h4L19 9l-4-4L4 16zM14 6l4 4',
  admin: 'M4 20h16M6 20V9l6-5 6 5v11M10 20v-5h4v5', prikker: 'M5 12h.01M12 12h.01M19 12h.01',
};
function Svg({ d, px = 18, w = 1.9 }: { d: string; px?: number; w?: number }) {
  return <svg width={px} height={px} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width={w} stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={d} /></svg>;
}

/** Status for alle adressene (no-cors-forespørsel: svarer serveren i det hele tatt). http-adresser kan ikke sjekkes fra https. */
function useStatuser(urls: string[]): Record<string, St> {
  const [s, setS] = useState<Record<string, St>>({});
  const nokkel = [...new Set(urls)].sort().join('|');
  useEffect(() => {
    let ferdig = false;
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 6000);
    const start: Record<string, St> = {};
    for (const u of new Set(urls)) start[u] = location.protocol === 'https:' && u.startsWith('http:') ? 'lokal' : 'sjekker';
    setS(start);
    for (const u of Object.keys(start)) {
      if (start[u] !== 'sjekker') continue;
      fetch(u, { mode: 'no-cors', cache: 'no-store', signal: ctl.signal })
        .then(() => { if (!ferdig) setS((x) => ({ ...x, [u]: 'oppe' })); }, () => { if (!ferdig) setS((x) => ({ ...x, [u]: 'nede' })); });
    }
    return () => { ferdig = true; ctl.abort(); clearTimeout(t); };
  }, [nokkel]);
  return s;
}

const hilsen = (d = new Date()) => { const h = d.getHours(); return h < 5 ? 'God natt' : h < 10 ? 'God morgen' : h < 18 ? 'God dag' : 'God kveld'; };
const versjonFra = (n: string) => /\b\d+\.\d+(?:\.[\w-]+)*\b/.exec(n || '')?.[0] || '';
const flertall = (n: number, en: string, flere: string) => n + ' ' + (n === 1 ? en : flere);

interface Rad { t: Tjeneste; p: Produkt | null; navn: string; st: St; skjoldId: boolean; srv?: Server; stille?: number; gammel: boolean; under: string }
interface AppFlis { navn: string; href: string; bilde?: string; ik?: string; ny?: boolean; tittel?: string }

function App({ a }: { a: AppFlis }) {
  return (
    <a href={a.href} target={a.ny ? '_blank' : undefined} rel={a.ny ? 'noopener noreferrer' : undefined} class={'sc-app' + (a.bilde ? '' : ' sc-app-konto')} title={a.tittel}>
      {a.bilde ? <img src={a.bilde} alt="" width={52} height={52} /> : <span class="sc-app-ik"><Svg d={a.ik || IK.apper} px={22} /></span>}
      <span>{a.navn}</span>
    </a>);
}

const STATUS: Record<St, [string, string]> = { oppe: ['Kjører', 'ok'], nede: ['Nede', 'nede'], lokal: ['Hjemmenettet', 'demp'], sjekker: ['Sjekker', 'demp'] };

export function CloudDashbord({ konto, steder, familie, utenHjem = 0, admin, tilKonto: tilKontoSide, start = false }: { konto: CloudKonto; steder: StedKort[]; familie?: Familie | null; utenHjem?: number; admin: boolean; tilKonto: (side: string) => void; start?: boolean }) {
  const [liste, setListe] = useState<Tjeneste[] | null>(null), [klienter, setKlienter] = useState<Klient[]>([]), [samtykker, setSamtykker] = useState<Samtykke[]>([]);
  const [servere, setServere] = useState<Server[] | null>(null);
  const [skjema, setSkjema] = useState<Tjeneste | null>(null), [deler, setDeler] = useState<Server | null>(null), [srvMeny, setSrvMeny] = useState('');
  const [sok, setSok] = useState(''), [visning, setVisning] = useState<'oversikt' | 'apper'>('oversikt'), [fane, setFane] = useState<'alle' | 'oppe' | 'nede' | 'id'>('alle');
  const [inviter, setInviter] = useState(false);
  const [meny, setMeny] = useState(false), [tema, setTema] = useState<Tema>((ls.get(TEMA_KEY) as Tema) || 'system');
  const sokRef = useRef<HTMLInputElement>(null);
  // Innstillinger (servere, personer og tilgang): null = dashbordet. Adressen følger med, så lenker og tilbake-knappen virker.
  const [adm, setAdm] = useState<Nav | null>(() => lesNav() ?? (start ? { del: '' } : null));
  const gaaAdm = (n: Nav | null, erstatt = false) => {
    history[erstatt ? 'replaceState' : 'pushState'](null, '', navUrl(n));
    setAdm(n); setSok(''); setVisning('oversikt'); setMeny(false); scrollTo({ top: 0 });
  };
  useEffect(() => {
    if (adm && (location.hash || new URLSearchParams(location.search).get('side') !== 'innstillinger')) history.replaceState(null, '', navUrl(adm));
    const pop = () => setAdm(lesNav());
    addEventListener('popstate', pop); return () => removeEventListener('popstate', pop);
  }, []);
  const tilKonto = (side: string) => { if (adm) history.replaceState(null, '', location.pathname + '?side=' + side); tilKontoSide(side); };
  const last = async () => {
    try {
      const [t, a] = await Promise.all([kall<{ tjenester: Tjeneste[] }>('GET', '/api/hjem/konto/tjenester'), kall<{ klienter: Klient[]; samtykker: Samtykke[] }>('GET', '/api/hjem/konto/apper')]);
      setListe(t.tjenester); setKlienter(a.klienter || []); setSamtykker(a.samtykker || []);
      setServere((await kall<{ servere: Server[] }>('GET', '/api/hjem/konto/servere').catch(() => ({ servere: [] as Server[] }))).servere);
    } catch (e) { visMelding((e as Error).message); setListe([]); setServere([]); }
  };
  useEffect(() => { void last(); }, []);
  useEffect(() => {   // ⌘K / Ctrl+K: søk
    const f = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); sokRef.current?.focus(); } if (e.key === 'Escape') { setSok(''); setMeny(false); setSrvMeny(''); } };
    addEventListener('keydown', f); return () => removeEventListener('keydown', f);
  }, []);
  const hentServere = () => void kall<{ servere: Server[] }>('GET', '/api/hjem/konto/servere').then((x) => setServere(x.servere)).catch(() => undefined);
  /** Bytt Skjold-adressen på en server. Samme tunnel, så serveren trenger ikke gjøre noe. */
  const byttAdresse = async (sv: Server) => {
    const [pre = '', ...rest] = (sv.remote?.hostname || '').split('.')[0]!.split('-');
    const navn = await spor({ tittel: `Ny adresse for «${sv.name}»`, tekst: `Skriv navnet som kommer etter «${pre}-», eller «${pre}» for det korte (${pre}.${(sv.remote?.hostname || '').split('.').slice(1).join('.')}).`, verdi: rest.join('-') || pre, knapp: 'Bytt adresse' });
    if (navn === null) return;
    try {
      const x = await kall<{ hostname: string }>('PUT', `/api/hjem/konto/servere/${sv.id}/adresse`, { navn: navn.trim().toLowerCase() });
      visMelding('Ny adresse: ' + x.hostname); hentServere();
    } catch (e) { visMelding((e as Error).message); }
  };
  /** Fjern en server fra kontoen (f.eks. en gammel som er flyttet). Adressen, «Logg inn med Skjold» og delingen forsvinner. */
  const fjernServer = async (sv: Server, _navn?: string) => {
    const delt = sv.medlemmer.filter((m) => m.rolle !== 'owner').length, nyss = !!sv.sist && Date.now() / 1000 - sv.sist < 900;
    if (!confirm(`Fjerne «${sv.name}» fra kontoen?\n\n`
      + (sv.remote ? `Adressen ${sv.remote.hostname} slutter å virke. ` : '')
      + '«Logg inn med Skjold» på serveren slutter å virke' + (delt ? `, og ${delt} ${delt === 1 ? 'person' : 'personer'} mister tilgangen` : '') + '.'
      + (nyss ? '\n\nServeren har vært på nett det siste kvarteret. Er du sikker på at det er den gamle?' : '')
      + '\n\nSelve serveren og dataene på den blir ikke rørt. Den kan kobles til igjen med en ny kode.')) return;
    try { await kall('DELETE', `/api/hjem/konto/servere/${sv.id}`); visMelding(`«${sv.name}» er fjernet fra kontoen`); setServere((l) => (l || []).filter((x) => x.id !== sv.id)); if (adm?.id === sv.id) gaaAdm({ del: 'servere' }, true); }
    catch (e) { visMelding((e as Error).message); }
  };
  const byttTema = () => { const n: Tema = tema === 'system' ? 'lys' : tema === 'lys' ? 'mork' : 'system'; setTema(n); ls.set(TEMA_KEY, n === 'system' ? '' : n); };
  const lagreAlle = async (ny: Tjeneste[]) => {
    try { const r = await kall<{ tjenester: Tjeneste[] }>('PUT', '/api/hjem/konto/tjenester', { tjenester: ny }); setListe(r.tjenester); setSkjema(null); visMelding('Lagret'); }
    catch (e) { visMelding((e as Error).message); }
  };

  const tj = liste || [], srvListe = servere || [];
  const naa = Date.now() / 1000, srvAv = new Map(srvListe.map((x) => [x.id, x]));
  const net = useStatuser(tj.map((t) => t.url));
  const idOpphav = new Set(klienter.flatMap((k) => k.redirects.map(opphav))), idVert = new Set(samtykker.map((s) => s.vert));
  const rader: Rad[] = useMemo(() => {
    const ut = tj.map((t) => {
      const p = produktFor(t), srv = t.server ? srvAv.get(t.id) : undefined;
      const stille = srv && srv.sist && naa - srv.sist > 600 ? srv.sist : undefined;
      // En koblet server sender hjerteslag: det avgjør. Ellers svarer adressen eller ikke.
      const st: St = srv ? (stille ? 'nede' : 'oppe') : net[t.url] || 'sjekker';
      const h = vert(t.url), offentlig = !privatVert(h);
      const adresse = offentlig ? h : srv?.remote ? srv.remote.hostname : 'Bare på hjemmenettet';
      const versjon = srv?.version || versjonFra(t.notat);
      const tekst = p ? [versjon, t.sted, adresse] : [t.sted, rentNotat(t, p) || adresse];
      return { t, p, navn: visningsnavn(t, p), st, srv, stille, gammel: false, skjoldId: idOpphav.has(opphav(t.url)) || idVert.has(h),
        under: [t.deltAv ? 'Delt av ' + t.deltAv : '', ...tekst].filter(Boolean).join(' · ') };
    });
    // Stille server med samme produkt som en som er i live: trolig en gammel registrering (ny kobling gir ny id). Vises, slettes ikke.
    for (const r of ut) r.gammel = !!(r.p && r.stille && ut.some((x) => x !== r && x.p?.id === r.p!.id && x.srv && !x.stille));
    return ut;
  }, [liste, servere, net, klienter, samtykker]);
  const antall = { alle: rader.length, oppe: rader.filter((r) => r.st === 'oppe').length, nede: rader.filter((r) => r.st === 'nede').length, id: rader.filter((r) => r.skjoldId).length };
  const synlige = rader.filter((r) => fane === 'alle' || (fane === 'id' ? r.skjoldId : r.st === fane));

  // Appene: Skjold Lyd og produktene du har (én per adresse), så kontosidene (ikke produkter), så andre tjenester
  const forstAv = (id: string) => rader.find((r) => r.p?.id === id && !r.stille)?.t;
  const sett = new Set<string>();
  const produktApper: AppFlis[] = [{ navn: 'Skjold Lyd', href: '/lyd/', bilde: logo('lyd'), tittel: 'Høyttalerne og forsterkerne dine' }];
  for (const r of rader) {
    if (!r.p || r.p.id === 'lyd' || r.stille) continue;
    const k = r.p.id + '|' + opphav(r.t.url); if (sett.has(k)) continue; sett.add(k);
    const flere = rader.filter((x) => x.p?.id === r.p!.id && !x.stille).length > 1;
    produktApper.push({ navn: flere && r.t.sted ? r.p.kort + ' · ' + r.t.sted : r.p.kort, href: r.t.url, bilde: logo(r.p.id), ny: true, tittel: r.navn });
  }
  const kontoApper: AppFlis[] = [
    { navn: 'Konto', href: '/konto/?side=info', ik: IK.konto }, { navn: 'Sikkerhet', href: '/konto/?side=sikkerhet', ik: IK.skjold },
    { navn: 'Tilkoblede apper', href: '/konto/?side=apper', ik: IK.nokkel }, { navn: 'Koble til', href: '/koble', ik: IK.lenke },
    ...(admin ? [{ navn: 'Administrasjon', href: '/konto/?side=admin', ik: IK.admin }] : []),
  ];
  const andreApper: AppFlis[] = rader.filter((r) => !r.p).map((r) => ({ navn: r.navn, href: r.t.url, ik: (TYPER[r.t.type] ?? TYPER.annet!).ik, ny: true }));
  const har = new Set(rader.map((r) => r.p?.id).filter(Boolean));
  const hentFlere: AppFlis[] = PRODUKTER.filter((x) => x.id !== 'lyd' && !har.has(x.id)).map((x) => ({ navn: x.kort, href: x.side, bilde: logo(x.id), ny: true, tittel: x.navn + ': ' + x.om }));

  const q = sok.trim().toLowerCase();
  const treffApper = q ? [...produktApper, ...kontoApper, ...andreApper].filter((a) => a.navn.toLowerCase().includes(q)) : [];
  const treffRader = q ? rader.filter((r) => (r.navn + ' ' + r.under + ' ' + (r.p?.navn || '')).toLowerCase().includes(q)) : [];

  const fornavn = (konto.navn || konto.epost.split('@')[0] || '').split(' ')[0] || '';
  const enheter = steder.reduce((a, x) => a + (x.enheter || 0), 0), paNett = steder.reduce((a, x) => a + (x.online || 0), 0);
  const valgtSted = steder.find((s) => s.id === ls.get('skjold-sted'))?.id || steder[0]?.id;
  const snarveier = (['musikk', 'media', 'skriv', 'notat'] as const).map((id) => ({ p: PRODUKT[id]!, t: forstAv(id) })).filter((x) => x.t);
  const ny = (): Tjeneste => ({ id: '', navn: '', url: '', type: 'homelab', notat: '', sted: '' });
  const til = (id: string) => { setVisning('oversikt'); setMeny(false); requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })); };

  // Administrasjon i hver tjeneste: Skjold Cloud (bare med rolle), kontosidene og admin-sidene i tjenestene du har
  const adminLenker: { navn: string; om: string; href: string; bilde?: string; ik?: string; ny?: boolean }[] = [
    ...(admin ? [{ navn: 'Skjold Cloud – Administrasjon', om: 'Brukere, hjem, enheter, tjenester, sikkerhet og logg', href: '/konto/?side=admin', bilde: logo('cloud') }] : []),
    { navn: 'Tilkoblede apper', om: `«Logg inn med Skjold»: godkjente og egne apper (${samtykker.length + klienter.length})`, href: '/konto/?side=apper', ik: IK.nokkel },
    { navn: 'Sikkerhet', om: 'Passkeys, kodeapp, påloggede enheter og aktivitet', href: '/konto/?side=sikkerhet', ik: IK.skjold },
    ...([['musikk', 'Brukere, kilder og Yubal – under Innstillinger'], ['media', 'Brukere, bibliotek og Skjold-ID – under Innstillinger'],
      ['skriv', 'Brukere, roller, e-post og backup – under Administrasjon'], ['notat', 'Personer, KI, backup og publisering – under Innstillinger'],
      ['drive', 'Brukere, lagring og deling – under Administrasjon'], ['bilder', 'Brukere, bibliotek og maskinlæring – under Administrasjon']] as const)
      .map(([id, om]) => ({ id, om, t: forstAv(id) })).filter((x) => x.t).map((x) => ({ navn: PRODUKT[x.id]!.navn, om: x.om, href: x.t!.url, bilde: logo(x.id), ny: true })),
  ];

  const Meny = () => (
    <nav class="sc-nav" aria-label="Skjold Cloud">
      {([['oversikt', 'Oversikt', IK.oversikt], ['hjem', 'Skjold-hjem', IK.hjem], ['apper', 'Apper', IK.apper], ['tjenester', 'Tjenester', IK.sky], ['servere', 'Koblede servere', IK.lenke], ['tilgang', 'Tilgang og deling', IK.nokkel]] as const).map(([id, n, ik]) => (
        <button key={id} class={!adm && (id === 'apper' ? visning === 'apper' : visning === 'oversikt' && id === 'oversikt') ? 'paa' : ''}
          onClick={() => { if (adm) gaaAdm(null); if (id === 'apper') { setVisning('apper'); setMeny(false); scrollTo({ top: 0 }); } else if (id === 'oversikt') { setVisning('oversikt'); setMeny(false); scrollTo({ top: 0, behavior: 'smooth' }); } else til(id); }}>
          <Svg d={ik} />{n}</button>))}
      <button class={adm ? 'paa' : ''} onClick={() => gaaAdm(adm ? null : { del: '' })}><Svg d={AIK.innstillinger} />Innstillinger</button>
      {admin && <a href="/konto/?side=admin"><Svg d={IK.admin} />Administrasjon</a>}
      {snarveier.length > 0 && <><span class="sc-nav-t">SNARVEIER</span>
        {snarveier.map(({ p, t }) => <a key={p.id} href={t!.url} target="_blank" rel="noopener noreferrer"><img src={logo(p.id)} alt="" width={20} height={20} />{p.kort}</a>)}</>}
    </nav>);

  return (
    // Innstillingene har bare mørk modus (som resten av kontosiden), og bruker hele bredden uten høyrespalten.
    <div class={'sc' + (adm ? ' sc-innst' : '')} data-tema={adm ? 'mork' : tema === 'system' ? undefined : tema}>
      <aside class={'sc-side' + (meny ? ' apen' : '')}>
        <div class="sc-merke">
          <a href="/" class="sc-merke-l"><img src={logo('cloud')} alt="" width={30} height={30} /><span>Skjold <b>Cloud</b></span></a>
          <button class="sc-rund sc-menyknapp" onClick={() => setMeny(!meny)} aria-label={meny ? 'Lukk menyen' : 'Meny'} aria-expanded={meny}><Svg d={meny ? IK.lukk : IK.meny} /></button>
        </div>
        {Meny()}
        <div class="sc-hilsen">
          <Avatar bilde={konto.bilde} navn={konto.navn || konto.epost} px={38} />
          <span><span class="sc-demp">{hilsen()}!</span><br /><b>{fornavn}</b></span>
        </div>
      </aside>

      <main class="sc-midt">
        <header class="sc-topp">
          <div class="sc-tittel">
            <span class="sc-mono sc-aksent">SKJOLD CLOUD</span>
            <h1>{adm ? 'Innstillinger' : 'Hei ' + fornavn}</h1>
            <span class="sc-demp">{liste ? flertall(tj.length, 'tjeneste', 'tjenester') : '…'} · {flertall(steder.length, 'hjem', 'hjem')} · {servere ? flertall(srvListe.length, 'koblet server', 'koblede servere') : '…'}</span>
          </div>
          <label class="sc-sok"><Svg d={IK.sok} px={17} /><input ref={sokRef} value={sok} onInput={(e) => setSok(e.currentTarget.value)} placeholder={adm ? 'Søk i innstillingene' : 'Finn en tjeneste'} aria-label={adm ? 'Søk i innstillingene' : 'Finn en tjeneste'} /><kbd class="sc-mono">⌘K</kbd></label>
          <button class="sc-rund" title="Alle apper" aria-label="Alle apper" onClick={() => { if (adm) gaaAdm(null); setVisning(visning === 'apper' && !adm ? 'oversikt' : 'apper'); }}><Svg d={IK.apper} /></button>
          <button class="sc-rund" title={'Tema: ' + { system: 'følger systemet', lys: 'lyst', mork: 'mørkt' }[tema]} aria-label="Bytt tema" onClick={byttTema}><Svg d={tema === 'lys' ? IK.sol : tema === 'mork' ? IK.mane : IK.auto} /></button>
        </header>

        {adm ? (
          <Innstillinger nav={adm} gaa={gaaAdm} sok={sok} settSok={setSok} servere={srvListe} settServere={(f) => setServere((l) => f(l || []))} lastServere={hentServere}
            steder={steder} tjenester={tj} byttAdresse={(sv) => void byttAdresse(sv)} fjernServer={(sv, n) => void fjernServer(sv, n)}
            egne={<div class="sc-admin">{adminLenker.map((x) => (
              <a key={x.navn} href={x.href} target={x.ny ? '_blank' : undefined} rel={x.ny ? 'noopener noreferrer' : undefined}>
                {x.bilde ? <img src={x.bilde} alt="" width={34} height={34} /> : <span class="sc-admin-ik"><Svg d={x.ik!} /></span>}
                <span><b>{x.navn}</b><br /><span class="sc-demp">{x.om}</span></span><Svg d={IK.pil} px={16} /></a>))}</div>} />
        ) : q ? (
          <section class="sc-seksjon">
            <h2>Treff for «{sok}»</h2>
            {treffApper.length > 0 && <div class="sc-appnett">{treffApper.map((a) => <App key={a.navn + a.href} a={a} />)}</div>}
            {treffRader.length > 0 && <div class="sc-rader">{treffRader.map((r) => <TjenesteRad key={r.t.id} r={r} endre={() => setSkjema(r.t)} />)}</div>}
            {!treffApper.length && !treffRader.length && <p class="sc-tom">Ingen treff.</p>}
          </section>
        ) : visning === 'apper' ? (
          <section class="sc-seksjon">
            <div class="sc-h"><h2>Alle apper</h2><button class="sc-lenke" onClick={() => setVisning('oversikt')}>Tilbake til oversikten</button></div>
            <span class="sc-undertittel sc-mono">SKJOLD-APPENE DINE</span>
            <div class="sc-appnett">{produktApper.map((a) => <App key={a.navn + a.href} a={a} />)}</div>
            {andreApper.length > 0 && <><span class="sc-undertittel sc-mono">ANDRE TJENESTER</span><div class="sc-appnett">{andreApper.map((a) => <App key={a.navn + a.href} a={a} />)}</div></>}
            <span class="sc-undertittel sc-mono">KONTO</span>
            <div class="sc-appnett">{kontoApper.map((a) => <App key={a.navn} a={a} />)}</div>
            {hentFlere.length > 0 && <><span class="sc-undertittel sc-mono">HENT FLERE</span><div class="sc-appnett">{hentFlere.map((a) => <App key={a.navn} a={a} />)}</div></>}
            <div class="sc-last">
              <a href={TORGET_APK} class="sc-kort sc-lastned"><img src={logo('torget')} alt="" width={40} height={40} /><span><b>Skjold Torget</b><br /><span class="sc-demp">Appbutikken for Android. Last ned én gang, så henter du resten derfra.</span></span></a>
              <a href={PRODUKTSIDE} target="_blank" rel="noopener noreferrer" class="sc-kort sc-lastned"><img src={logo('cloud')} alt="" width={40} height={40} /><span><b>Last ned og installer</b><br /><span class="sc-demp">Alle produktene: iPhone, Mac, Windows, Linux og serveren.</span></span></a>
            </div>
          </section>
        ) : (<>
          <section class="sc-seksjon" id="tjenester">
            <div class="sc-h"><h2>Tjenester</h2><span class="sc-demp">Homelab, backup, musikk og medier</span><button class="sc-lenke" onClick={() => setSkjema(ny())}>Legg til</button></div>
            <div class="sc-faner" role="tablist">
              {([['alle', 'Alle'], ['oppe', 'Kjører'], ['nede', 'Nede'], ['id', 'Skjold-ID']] as const).map(([id, n]) => (
                <button key={id} role="tab" aria-selected={fane === id} class={fane === id ? 'paa' : ''} onClick={() => setFane(id)}>{n}<span class="sc-mono">{antall[id]}</span></button>))}
            </div>
            {liste === null ? <p class="sc-tom">Henter …</p> : !tj.length ? (
              <div class="sc-kort sc-tomkort"><b>Legg til tjenestene dine</b><span class="sc-demp">Proxmox, backupen på hytta, Skjold Musikk, Skjold Media og resten. Du ser alt her, og om det svarer.</span>
                <span class="sc-knapper"><button class="sc-knapp sc-gull" onClick={() => setSkjema(ny())}>Legg til en tjeneste</button><a href="/koble" class="sc-knapp">Koble til en server med kode</a></span></div>
            ) : synlige.length ? <div class="sc-rader">{synlige.map((r) => <TjenesteRad key={r.t.id} r={r} endre={() => setSkjema(r.t)} />)}</div>
              : <p class="sc-tom">{fane === 'nede' ? 'Ingen tjenester er nede.' : fane === 'oppe' ? 'Ingen tjenester svarer akkurat nå.' : 'Ingen tjenester bruker Skjold-ID ennå.'}</p>}
          </section>

          <section class="sc-seksjon" id="servere">
            <div class="sc-h"><h2>Koblede servere</h2><span class="sc-demp">Del med familien – de får egen bruker med navn og profilbilde</span><a href="/koble" class="sc-lenke">Koble til ny</a></div>
            {servere === null ? <p class="sc-tom">Henter …</p> : !srvListe.length ? (
              <div class="sc-kort sc-tomkort"><b>Ingen koblede servere</b><span class="sc-demp">Skjold-tjenestene på serveren din viser en kode. Skriv den inn her, så kobles serveren til kontoen.</span>
                <span class="sc-knapper"><a href="/koble" class="sc-knapp sc-gull">Koble til en server</a></span></div>
            ) : <div class="sc-servernett">{srvListe.map((sv) => {
              const p = produktFor({ kind: sv.kind, navn: sv.name }), delt = Math.max(0, sv.medlemmer.length - 1);
              // Offentlig adresse (tunnel eller serverens egen), ellers «Bare på hjemmenettet». Lokale IP-er vises ikke.
              const ute = sv.remote?.url || (sv.urls?.remote && !privatVert(vert(sv.urls.remote)) ? sv.urls.remote : ''), url = ute;
              const stille = sv.sist && naa - sv.sist > 600;
              return (
                <div key={sv.id} class={'sc-kort sc-server' + (stille ? ' stille' : '')}>
                  <span class="sc-server-topp">
                    {p ? <img src={logo(p.id)} alt="" width={40} height={40} /> : <Ikon type="homelab" px={40} />}
                    <button class="sc-rund liten" aria-label={'Mer for ' + sv.name} onClick={() => setSrvMeny(srvMeny === sv.id ? '' : sv.id)}><Svg d={IK.prikker} w={3} /></button>
                    {srvMeny === sv.id && <span class="sc-flyt" onClick={() => setSrvMeny('')}>
                      {url && <a href={url} target="_blank" rel="noopener noreferrer">Åpne</a>}
                      {url && <button onClick={() => { void navigator.clipboard?.writeText(url).then(() => visMelding('Adressen er kopiert')); }}>Kopier adressen</button>}
                      <button onClick={() => setDeler(sv)}>Del med …</button>
                      {sv.remote && <button onClick={() => void byttAdresse(sv)}>Ny adresse …</button>}
                      <button class="fare" onClick={() => void fjernServer(sv)}>Fjern fra kontoen …</button>
                      <span class="sc-demp">Koblet {tid(sv.laget || 0)} · sist hørt fra {tid(sv.sist)}</span>
                    </span>}
                  </span>
                  <b>{visningsnavn({ navn: sv.name }, p)}</b>
                  <span class="sc-demp sc-kutt">{ute ? vert(ute) : 'Bare på hjemmenettet'}{stille ? ' · stille siden ' + tid(sv.sist) : ''}</span>
                  <span class="sc-delt">
                    <span class="sc-avatarer">{sv.medlemmer.slice(0, 5).map((m) => <span key={m.epost} title={m.navn || m.epost}><Avatar navn={m.navn || m.epost} px={24} /></span>)}</span>
                    <span class="sc-demp">{delt ? 'Delt med ' + delt : 'Ikke delt'}</span>
                  </span>
                  <button class="sc-lenke" onClick={() => setDeler(sv)}>Del med …</button>
                </div>);
            })}</div>}
          </section>

          {(srvListe.length > 0 || steder.some((x) => x.rolle === 'eier')) && <section class="sc-seksjon" id="tilgang">
            <div class="sc-h"><h2>Tilgang og deling</h2><span class="sc-demp">Hak av for å dele, fjern haken for å ta tilgangen bort</span><a href="/konto/?side=personer" class="sc-lenke">Alle personer</a></div>
            <div class="sc-kort sc-tilgang">
              <TilgangTabell utenKnapp inviter={inviter} lukkInviter={() => setInviter(false)} endret={hentServere} />
              <span class="sc-knapper"><button class="sc-knapp sc-gull" onClick={() => setInviter(true)}>Inviter en person</button></span>
            </div>
          </section>}

          <div class="sc-cw cloud-grid">
            <ServerTilgang servere={srvListe} endret={(n) => setServere(srvListe.map((x) => (x.id === n.id ? { ...x, tilgang: n.tilgang } : x)))} />
            {srvListe.some((x) => x.kind === 'skjold-stack') && <StackBoliger endret={hentServere} />}
            <Autokobling ik={IK_NOKKEL} />
          </div>

          <section class="sc-seksjon" id="hjem">
            <div class="sc-h"><h2>Skjold-hjem</h2><span class="sc-demp">{flertall(steder.length, 'hjem', 'hjem')} · {flertall(enheter, 'enhet', 'enheter')} · {paNett} på nett</span><a href="/lyd/" class="sc-lenke">Åpne Skjold Lyd</a></div>
            {steder.length || utenHjem > 0 ? <div class="sc-hjemnett">{steder.map((s) => {
              const andel = s.enheter ? Math.round((100 * (s.online || 0)) / s.enheter) : 0;
              return (
                <a key={s.id} href={'/lyd/?sted=' + encodeURIComponent(s.id)} class={'sc-kort sc-hjem' + (s.id === valgtSted ? ' valgt' : '')}>
                  <span class="sc-hjem-ik"><Svg d={IK.hjem} px={16} /></span>
                  <span class="sc-hjem-n">{s.navn}</span>
                  <b class="sc-hjem-tall">{flertall(s.enheter || 0, 'enhet', 'enheter')}</b>
                  <span class="sc-linje" role="progressbar" aria-valuenow={andel} aria-valuemin={0} aria-valuemax={100} aria-label="På nett"><i style={`width:${andel}%`} /></span>
                  <span class="sc-hjem-fot"><span>{s.rolle === 'eier' ? 'Du eier' : 'Medlem'}</span><span>{s.online || 0} av {s.enheter || 0} på nett</span></span>
                  <span class="sc-hjem-apne">Åpne<Svg d={IK.pil} px={14} /></span>
                </a>);
            })}
              {utenHjem > 0 && <a href="/konto/?side=deling" class="sc-kort sc-hjem uten">
                <span class="sc-hjem-ik"><Svg d={IK.hjem} px={16} /></span>
                <span class="sc-hjem-n">Uten hjem</span>
                <b class="sc-hjem-tall">{flertall(utenHjem, 'enhet', 'enheter')}</b>
                <span class="sc-hjem-fot"><span>Ikke lagt i et hjem ennå</span></span>
                <span class="sc-hjem-apne">Velg hjem<Svg d={IK.pil} px={14} /></span>
              </a>}</div>
              : <div class="sc-kort sc-tomkort"><b>Ingen Skjold-hjem ennå</b><span class="sc-demp">Et hjem samler høyttalerne dine, så du kan styre dem herfra og fra appen.</span>
                <span class="sc-knapper"><a href="/konto/?side=deling" class="sc-knapp sc-gull">Lag et hjem</a><a href="/lyd/" class="sc-knapp">Åpne Skjold Lyd</a></span></div>}
            {familie !== undefined && <div class="sc-familie"><FamilieKort f={familie} gaa={() => tilKonto('familie')} /></div>}
          </section>
        </>)}
      </main>

      {!adm && <aside class="sc-hoyre">
        <div class="sc-profil">
          <span class="sc-ring"><Avatar bilde={konto.bilde} navn={konto.navn || konto.epost} px={104} /></span>
          <b class="sc-profil-n">{konto.navn || fornavn}</b>
          <span class="sc-demp">{konto.epost}</span>
          <span class="sc-brikke sc-mono">SKJOLD-KONTO</span>
          {konto.tofa.aktiv ? <span class="sc-ok">✓ Totrinnsbekreftelse er på</span> : <a href="/konto/?side=sikkerhet" class="sc-varsel">Slå på totrinnsbekreftelse ›</a>}
        </div>
        <div class="sc-tall">
          <button class="sc-kort aksent" onClick={() => til('tjenester')}><span>Tjenester</span><b>{liste ? tj.length : '–'}</b></button>
          <button class="sc-kort" onClick={() => til('hjem')}><span>Hjem</span><b>{steder.length}</b></button>
          <button class="sc-kort" onClick={() => { setFane('nede'); til('tjenester'); }}><span>Nede nå</span><b class={antall.nede ? 'rod' : ''}>{liste ? antall.nede : '–'}</b></button>
          <a class="sc-kort" href="/konto/?side=apper"><span>Tilkoblede apper</span><b>{samtykker.length + klienter.length}</b></a>
        </div>
        <div class="sc-knapper">
          <button class="sc-knapp" onClick={() => tilKonto('sikkerhet')}>Sikkerhet</button>
          <button class="sc-knapp" onClick={() => tilKonto('oppsett')}>E-post og backup</button>
          <button class="sc-knapp sc-gull" onClick={() => tilKonto('hjem')}>Administrer konto</button>
          <button class="sc-knapp" onClick={() => gaaAdm({ del: '' })}>Innstillinger</button>
        </div>
        <div class="sc-h"><h2>Apper</h2><button class="sc-lenke" onClick={() => { setVisning('apper'); scrollTo({ top: 0 }); }}>Alle</button></div>
        <div class="sc-appnett tett">{produktApper.slice(0, 6).map((a) => <App key={a.navn + a.href} a={a} />)}</div>
        <div class="sc-skille" />
        <div class="sc-appnett tett konto">{kontoApper.map((a) => <App key={a.navn} a={a} />)}</div>
        <span class="sc-demp sc-smaa"><a href={TORGET_APK}>Last ned Torget</a> · <a href={PRODUKTSIDE} target="_blank" rel="noopener noreferrer">Alle produktene</a></span>
        <div class="sc-h"><h2>Administrasjon</h2></div>
        <span class="sc-demp sc-smaa">Brukere, tilgang og innstillinger for Skjold Cloud og tjenestene dine</span>
        <div class="sc-admin">{adminLenker.map((x) => (
          <a key={x.navn} href={x.href} target={x.ny ? '_blank' : undefined} rel={x.ny ? 'noopener noreferrer' : undefined}>
            {x.bilde ? <img src={x.bilde} alt="" width={34} height={34} /> : <span class="sc-admin-ik"><Svg d={x.ik!} /></span>}
            <span><b>{x.navn}</b><br /><span class="sc-demp">{x.om}</span></span><Svg d={IK.pil} px={16} /></a>))}</div>
        <button class="sc-knapp" style="margin-top:10px" onClick={() => gaaAdm({ del: '' })}>Innstillinger: servere, personer og tilgang</button>
      </aside>}

      {deler && <Deling srv={deler} ferdig={(s) => { setDeler(null); if (s) setServere(srvListe.map((x) => (x.id === s.id ? s : x))); }} />}
      {skjema && <Skjema t={skjema} avbryt={() => setSkjema(null)}
        lagre={(t) => void lagreAlle(t.id ? tj.map((x) => (x.id === t.id ? t : x)) : [...tj, t])}
        slett={skjema.id ? () => void lagreAlle(tj.filter((x) => x.id !== skjema.id)) : undefined} />}
    </div>);
}

/** Én tjeneste: logo, navn, versjon og adresse (aldri private IP-er), Skjold-ID og status. Full adresse i detaljene. */
function TjenesteRad({ r, endre }: { r: Rad; endre: () => void }) {
  const [tekst, kl] = STATUS[r.st];
  const detaljer = [r.navn, r.t.notat, r.t.url, r.stille ? 'Sist hørt fra ' + tid(r.stille) : ''].filter(Boolean).join('\n');
  return (
    <div class={'sc-kort sc-rad' + (r.stille ? ' stille' : '')}>
      <a href={r.t.url} target="_blank" rel="noopener noreferrer" class="sc-rad-l" title={detaljer} aria-label={'Åpne ' + r.navn} />
      {r.p ? <img src={logo(r.p.id)} alt="" width={38} height={38} class="sc-rad-logo" /> : <Ikon type={r.t.type} px={38} />}
      <span class="sc-rad-t"><b>{r.navn}</b><span class="sc-demp">{r.gammel ? 'Trolig en gammel registrering · sist ' + tid(r.stille!) : r.under}</span></span>
      {r.skjoldId && <span class="sc-brikke sc-mono" title="Logg inn med Skjold">SKJOLD-ID</span>}
      <span class={'sc-status ' + kl}><i />{tekst}</span>
      <button class="sc-rund liten sc-endre" onClick={endre} aria-label={'Endre ' + r.navn} title="Endre"><Svg d={IK.blyant} px={15} /></button>
    </div>);
}
