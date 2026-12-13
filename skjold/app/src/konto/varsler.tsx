// «Varsler»: varslingssenteret i Skjold Cloud. Varsler fra tjenestene og statussjekken, push på denne enheten,
// e-postsammendrag, stille timer, Homey/webhook og hvilke tjenester og nivåer du vil ha.
// API: /api/hjem/konto/varsler … (skjold/sky, README «Varslingssenter»). Push vises av public/konto-sw.js.
import { useEffect, useState } from 'preact/hooks';
import { kall, S, tid, visMelding } from './felles';
import { Felt, Filter, IK, Kort, Logo as Flis, Pille, Prikkmeny, Rad, Sidehode, Statuser, Statuskort } from './ui';
import type { Tone } from './ui';
import type { MinTjeneste } from './tjenester';

type Nivaa = 'info' | 'advarsel' | 'kritisk';
export interface Varsel { id: string; nivå: Nivaa; tittel: string; tekst: string; lenke: string; tjeneste: string; kind: string; server: string; serverNavn: string; t: number; lest: boolean }
interface Valg {
  nivaa: Nivaa; epost: 'sammendrag' | 'av'; push: boolean; stille: { fra: string; til: string } | null; tz: string;
  tjenester: Record<string, false>; webhook: { url: string; type: 'homey' | 'json' } | null;
}
interface Abo { id: string; navn: string; laget: number; vert: string }
interface Svar { varsler: Varsel[]; ulest: number; innstillinger: Valg; abonnementer: Abo[]; push: { mulig: boolean; offentligNokkel: string | null } }

const NIVAA: Record<Nivaa, [string, Tone]> = { kritisk: ['KRITISK', 'rod'], advarsel: ['ADVARSEL', 'gull'], info: ['INFO', 'demp'] };
const SW = '/konto-sw.js', SCOPE = '/konto';

const tilBytes = (b64: string) => {
  const s = atob(b64.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (b64.length % 4)) % 4));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
};
const stottes = () => typeof navigator !== 'undefined' && 'serviceWorker' in navigator && typeof window !== 'undefined' && 'PushManager' in window && 'Notification' in window;
const enhetsnavn = () => {
  const ua = navigator.userAgent;
  const os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Mac OS X/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : 'Linux';
  const nl = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Nettleser';
  return nl + ' på ' + os;
};

export function VarslerSide() {
  const [d, setD] = useState<Svar | null>(null), [tjenester, setTjenester] = useState<MinTjeneste[]>([]);
  const [filter, setFilter] = useState<'alle' | 'ulest' | 'viktig'>('alle'), [herAbo, setHerAbo] = useState<string | null>(null);
  const [hook, setHook] = useState(''), [hookType, setHookType] = useState<'homey' | 'json'>('homey'), [jobber, setJobber] = useState(false);
  const last = async () => {
    try {
      const r = await kall<Svar>('GET', '/api/hjem/konto/varsler');
      setD(r); setHook(r.innstillinger.webhook?.url || ''); setHookType(r.innstillinger.webhook?.type || 'homey');
    } catch (e) { visMelding((e as Error).message); }
  };
  useEffect(() => {
    void last();
    kall<{ tjenester: MinTjeneste[] }>('GET', '/api/hjem/konto/mine-tjenester').then((r) => setTjenester(r.tjenester)).catch(() => {});
    if (stottes()) void navigator.serviceWorker.getRegistration(SCOPE).then((reg) => reg?.pushManager.getSubscription()).then((s) => setHerAbo(s ? s.endpoint : null)).catch(() => {});
  }, []);
  if (!d) return <div class="inn k-side"><Sidehode tittel="Varsler" /><span style={S.liten}>Henter …</span></div>;
  const v = d.innstillinger;
  const lagre = async (endring: Partial<Valg>, melding = 'Lagret') => {
    try { const r = await kall<{ valg: Valg }>('PUT', '/api/hjem/konto/varsler/innstillinger', endring); setD({ ...d, innstillinger: r.valg }); visMelding(melding); }
    catch (e) { visMelding((e as Error).message); }
  };
  const lesAlle = async () => { await kall('POST', '/api/hjem/konto/varsler/les', { alle: true }).catch((e) => visMelding((e as Error).message)); void last(); };
  const les = async (x: Varsel) => { if (!x.lest) { await kall('POST', '/api/hjem/konto/varsler/les', { ider: [x.id] }).catch(() => {}); void last(); } };
  const slett = async (id?: string) => {
    if (!id && !confirm('Slette alle varslene?')) return;
    await kall('DELETE', '/api/hjem/konto/varsler' + (id ? '/' + id : '')).catch((e) => visMelding((e as Error).message)); void last();
  };
  const slaPaPush = async () => {
    if (!d.push.offentligNokkel) return;
    setJobber(true);
    try {
      if ((await Notification.requestPermission()) !== 'granted') throw new Error('Du må tillate varsler i nettleseren');
      const reg = await navigator.serviceWorker.register(SW, { scope: SCOPE });
      await navigator.serviceWorker.ready;
      const s = (await reg.pushManager.getSubscription()) || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: tilBytes(d.push.offentligNokkel) });
      const j = s.toJSON();
      await kall('POST', '/api/hjem/konto/varsler/push', { endpoint: j.endpoint, keys: j.keys, navn: enhetsnavn() });
      setHerAbo(s.endpoint); visMelding('Push er på for denne enheten'); void last();
    } catch (e) { visMelding((e as Error).message); }
    setJobber(false);
  };
  const fjernAbo = async (a: Abo | null) => {
    try {
      if (!a || herAbo && new URL(herAbo).host === a.vert && d.abonnementer.length === 1) {
        const reg = await navigator.serviceWorker.getRegistration(SCOPE);
        const s = await reg?.pushManager.getSubscription();
        if (s) { await kall('DELETE', '/api/hjem/konto/varsler/push', { endpoint: s.endpoint }); await s.unsubscribe(); }
        setHerAbo(null);
      }
      if (a) await kall('DELETE', '/api/hjem/konto/varsler/push', { id: a.id });
      visMelding('Push er av'); void last();
    } catch (e) { visMelding((e as Error).message); }
  };
  const test = async () => {
    try {
      const r = await kall<{ levert: { push: number; webhook: number } }>('POST', '/api/hjem/konto/varsler/test', {});
      visMelding(`Testvarselet er sendt (${r.levert.push} push${r.levert.webhook ? ', webhook' : ''})`); void last();
    } catch (e) { visMelding((e as Error).message); }
  };
  const vis = d.varsler.filter((x) => filter === 'alle' || (filter === 'ulest' ? !x.lest : x.nivå !== 'info'));
  const kritiske = d.varsler.filter((x) => !x.lest && x.nivå === 'kritisk').length;
  const dempet = (id: string, kind: string) => v.tjenester[id] === false || v.tjenester[kind] === false;
  return (
    <div class="inn k-side">
      <Sidehode tittel="Varsler" under="Varsler fra tjenestene dine og fra statussjekken i Skjold Cloud. Du bestemmer hvor de kommer fram.">
        <button class="k-knapp" onClick={() => void test()}>Send et testvarsel</button>
      </Sidehode>
      <Statuser>
        <Statuskort etikett="Uleste" verdi={d.ulest} tone={d.ulest ? 'gull' : undefined} under={'av ' + d.varsler.length} onClick={() => setFilter('ulest')} />
        <Statuskort etikett="Kritiske" verdi={kritiske} tone={kritiske ? 'rod' : 'gronn'} under="uleste" />
        <Statuskort etikett="Push" verdi={d.abonnementer.length} tone={d.abonnementer.length ? 'gronn' : undefined} under={d.abonnementer.length === 1 ? 'enhet' : 'enheter'} />
        <Statuskort etikett="E-post" verdi={v.epost === 'sammendrag' ? 'På' : 'Av'} under="sammendrag" />
      </Statuser>
      <Kort tittel="Varslene" antall={vis.length}
        handl={<><Filter valg={[['alle', 'Alle'], ['ulest', 'Uleste'], ['viktig', 'Viktige']]} verdi={filter} endre={setFilter} />
          <Prikkmeny valg={[{ tekst: 'Merk alle som lest', gjor: () => void lesAlle(), av: !d.ulest }, { tekst: 'Slett alle', fare: true, gjor: () => void slett(), av: !d.varsler.length }]} /></>}>
        {vis.length ? vis.map((x) => (
          <Rad key={x.id} dempet={x.lest} onClick={() => void les(x)}
            ikon={<Flis d={IK.bjelle} tone={x.nivå === 'kritisk' ? 'rod' : x.nivå === 'advarsel' ? 'gull' : 'demp'} />}
            tittel={x.tittel}
            status={<><Pille tone={NIVAA[x.nivå][1]}>{NIVAA[x.nivå][0]}</Pille>{!x.lest && <Pille tone="gull">NY</Pille>}</>}
            linje={[x.tjeneste, x.serverNavn && x.serverNavn !== x.tjeneste ? x.serverNavn : '', tid(x.t)].filter(Boolean).join(' · ')}
            under={x.tekst ? <span style={S.liten}>{x.tekst}</span> : undefined}>
            {x.lenke && <a href={x.lenke} class="k-knapp liten" target={x.lenke.startsWith(location.origin) ? undefined : '_blank'} rel="noopener" onClick={() => void les(x)}>Åpne</a>}
            <Prikkmeny valg={[...(x.lest ? [] : [{ tekst: 'Merk som lest', gjor: () => void les(x) }]), { tekst: 'Slett', fare: true, gjor: () => void slett(x.id) }]} />
          </Rad>))
          : <span class="k-tom">{d.varsler.length ? 'Ingen varsler her.' : 'Ingen varsler ennå. Når en tjeneste eller statussjekken har noe å si, kommer det hit.'}</span>}
      </Kort>

      <Kort tittel="Push på enhetene" antall={d.abonnementer.length}
        hjelp="Push kommer fram selv om siden er lukket. På iPhone og iPad må du først legge siden til på Hjem-skjermen (Del → Legg til på Hjem-skjerm).">
        {!d.push.mulig ? <span style={S.liten}>Push er ikke satt opp på denne Skjold Cloud ennå (VAPID-nøklene mangler).</span>
          : !stottes() ? <span style={S.liten}>Denne nettleseren støtter ikke push. Prøv en annen, eller legg siden til på Hjem-skjermen.</span>
          : <Felt etikett="Denne enheten" handl={herAbo ? <button class="k-knapp" onClick={() => void fjernAbo(null)}>Slå av</button> : <button class="k-knapp gull" disabled={jobber} onClick={() => void slaPaPush()}>Slå på push</button>}>
            {herAbo ? <Pille tone="gronn">PÅ</Pille> : <span style={S.liten}>Av</span>}</Felt>}
        {d.abonnementer.map((a) => (
          <Rad key={a.id} ikon={<Flis d={IK.telefon} tone="demp" />} tittel={a.navn || a.vert} linje={'lagt til ' + tid(a.laget) + ' · ' + a.vert}>
            <Prikkmeny valg={[{ tekst: 'Fjern', fare: true, gjor: () => void fjernAbo(a) }]} />
          </Rad>))}
      </Kort>

      <Kort tittel="Innstillinger">
        <Felt etikett="Minste nivå"><Filter valg={[['info', 'Alt'], ['advarsel', 'Advarsler'], ['kritisk', 'Bare kritiske']]} verdi={v.nivaa} endre={(n) => void lagre({ nivaa: n })} /></Felt>
        <Felt etikett="Push" handl={<input type="checkbox" checked={v.push} onChange={(e) => void lagre({ push: e.currentTarget.checked })} style="accent-color:#f0c46a;width:18px;height:18px" />}>
          <span style={S.liten}>Push til enhetene over</span></Felt>
        <Felt etikett="E-postsammendrag" handl={<input type="checkbox" checked={v.epost === 'sammendrag'} onChange={(e) => void lagre({ epost: e.currentTarget.checked ? 'sammendrag' : 'av' })} style="accent-color:#f0c46a;width:18px;height:18px" />}>
          <span style={S.liten}>Advarsler og kritiske varsler du ikke har lest. Høyst hver 6. time, kritiske etter en time.</span></Felt>
        <Felt etikett="Stille timer" handl={<input type="checkbox" checked={!!v.stille} onChange={(e) => void lagre({ stille: e.currentTarget.checked ? { fra: '22:00', til: '07:00' } : null, tz: Intl.DateTimeFormat().resolvedOptions().timeZone })} style="accent-color:#f0c46a;width:18px;height:18px" />}>
          {v.stille ? <span style="display:flex;gap:8px;align-items:center">
            <input type="time" class="k-felt" style="width:110px" value={v.stille.fra} onChange={(e) => void lagre({ stille: { fra: e.currentTarget.value, til: v.stille!.til } })} />–
            <input type="time" class="k-felt" style="width:110px" value={v.stille.til} onChange={(e) => void lagre({ stille: { fra: v.stille!.fra, til: e.currentTarget.value } })} />
          </span> : <span style={S.liten}>Ingen push eller webhook om natta, bortsett fra kritiske varsler</span>}</Felt>
        <Felt etikett="Homey eller webhook" handl={<>
          <button class="k-knapp" onClick={() => void lagre({ webhook: hook.trim() ? { url: hook.trim(), type: hookType } : null }, hook.trim() ? 'Webhooken er lagret' : 'Webhooken er fjernet')}>Lagre</button></>}>
          <span style="display:flex;gap:8px;flex:1;min-width:0">
            <select class="k-felt" style="width:110px" value={hookType} onChange={(e) => setHookType(e.currentTarget.value as 'homey' | 'json')}><option value="homey">Homey</option><option value="json">JSON</option></select>
            <input class="k-felt" value={hook} onInput={(e) => setHook(e.currentTarget.value)} placeholder="https://webhook.homey.app/…/skjold" />
          </span></Felt>
        <span class="k-fot">Homey: lag en flyt med «Webhook» som utløser. Tittelen på varselet kommer som tag. JSON: vi sender {'{nivå, tittel, tekst, lenke, tjeneste, server, t}'}.</span>
      </Kort>

      <Kort tittel="Tjenestene" antall={tjenester.length} hjelp="Slå av en tjeneste, så får du ingen varsler fra den (heller ikke fra statussjekken).">
        {tjenester.length ? tjenester.map((t) => (
          <Rad key={t.id} ikon={<Flis d={IK.server} tone={dempet(t.id, t.kind) ? 'demp' : 'gull'} />} tittel={t.navn} linje={t.produkt} dempet={dempet(t.id, t.kind)}>
            <input type="checkbox" aria-label={'Varsler fra ' + t.navn} checked={!dempet(t.id, t.kind)} onChange={(e) => void lagre({ tjenester: { [t.id]: e.currentTarget.checked } as unknown as Record<string, false> })} style="accent-color:#f0c46a;width:18px;height:18px" />
          </Rad>))
          : <span class="k-tom">Ingen tjenester ennå.</span>}
      </Kort>
    </div>);
}
