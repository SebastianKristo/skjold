// Status for alle boligene: serverne og tjenestene gruppert per bolig, med oppe/nede (hjerteslag), tunnel (sjekket fra
// Cloud hvert 5. minutt), diskplass og siste backup. API: GET /api/hjem/konto/status (skjold/sky, README «Statusside»).
import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { kall, S, tid, visMelding } from './felles';
import { IK, Kort, Logo as Flis, Maler, Pille, Rad, Sidehode, Status, Statuser, Statuskort, type Tone } from './ui';

export interface StatusServer {
  id: string; navn: string; kind: string; produkt: string; versjon: string; rolle: string; deltAv: string; sist: number | null; alder: number | null;
  tilstand: 'oppe' | 'nede' | 'stille'; overvaket: boolean; intervall: number | null;
  tunnel: { vert: string; ok: boolean | null; status: number | null; t: number | null; feil: string; ms: number | null } | null;
  disk: { navn: string; brukt: number; total: number; andel: number }[]; backup_sist: number | null; backup_alder: number | null;
  // Oppdateringer med ett trykk (README «Oppdateringer med ett trykk»)
  siste_versjon?: string; ny_versjon?: boolean; kan_oppdatere?: boolean; kan_rulle_tilbake?: boolean; forrige_versjon?: string;
  kommando?: { id: string; type: 'oppdater' | 'rull-tilbake'; status: 'venter' | 'sendt' | 'startet' | 'ok' | 'feil' | 'tidsavbrudd'; t: number; ferdig: number | null; melding: string; versjon: string } | null;
}
export interface StatusSvar { boliger: { id: string; navn: string; servere: StatusServer[] }[]; oppsummering: { servere: number; oppe: number; nede: number; stille: number; tunnelFeil: number; diskFull: number; nyVersjon?: number }; t: number }

export const varighet = (s: number | null) => {
  if (s === null) return '–';
  if (s < 90) return 'nå nettopp';
  if (s < 3600) return Math.round(s / 60) + ' min siden';
  if (s < 2 * 86400) return Math.round(s / 3600) + ' t siden';
  return Math.round(s / 86400) + ' døgn siden';
};
const gb = (b: number) => (b >= 1024 ** 4 ? (b / 1024 ** 4).toFixed(1) + ' TB' : Math.round(b / 1024 ** 3) + ' GB');
const TILSTAND: Record<'oppe' | 'nede' | 'stille', [string, Tone]> = { oppe: ['OPPE', 'gronn'], nede: ['NEDE', 'rod'], stille: ['STILLE', 'demp'] };

const KOMMANDO: Record<string, [string, Tone]> = { venter: ['VENTER PÅ SERVEREN', 'gull'], sendt: ['SENDT', 'gull'], startet: ['OPPDATERER …', 'gull'],
  ok: ['FERDIG', 'gronn'], feil: ['FEILET', 'rod'], tidsavbrudd: ['INGEN SVAR', 'rod'] };
const pågår = (x: StatusServer) => !!x.kommando && ['venter', 'sendt', 'startet'].includes(x.kommando.status);

/** «Oppdater» og «Rull tilbake» (eieren og administratorer, når serveren støtter det), og status for siste kommando. */
function Oppdatering({ x, last }: { x: StatusServer; last: () => void }) {
  const [jobber, setJobber] = useState(false);
  const kan = x.rolle === 'owner' || x.rolle === 'admin';
  const send = async (type: 'oppdater' | 'rull-tilbake') => {
    if (type === 'rull-tilbake' && !confirm(`Rulle ${x.navn} tilbake til ${x.forrige_versjon || 'forrige versjon'}?`)) return;
    setJobber(true);
    try { await kall('POST', `/api/hjem/konto/servere/${x.id}/kommando`, { type }); visMelding('Sendt. Serveren starter ved neste hjerteslag.'); last(); }
    catch (e) { visMelding((e as Error).message); }
    setJobber(false);
  };
  const k = x.kommando, nylig = k && (pågår(x) || (k.ferdig && Date.now() / 1000 - k.ferdig < 7 * 86400));
  if (!x.ny_versjon && !nylig && !(kan && x.kan_rulle_tilbake)) return null;
  return (
    <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center">
      {x.ny_versjon && <span style={S.liten}>Versjon <b class="mono">{x.siste_versjon}</b> er klar{x.versjon ? ' (har ' + x.versjon + ')' : ''}.</span>}
      {k && nylig && <span style={S.liten}><Pille tone={(KOMMANDO[k.status] || KOMMANDO.venter!)[1]}>{(KOMMANDO[k.status] || KOMMANDO.venter!)[0]}</Pille>{' '}
        {k.type === 'oppdater' ? 'Oppdatering' : 'Tilbakerulling'}{k.versjon ? ' til ' + k.versjon : ''} · {tid(k.ferdig || k.t)}{k.melding ? ' · ' + k.melding : ''}</span>}
      <span style="flex:1" />
      {kan && x.kan_oppdatere && x.ny_versjon && <button class="k-knapp liten gull" disabled={jobber || pågår(x)} onClick={() => void send('oppdater')}>Oppdater</button>}
      {kan && x.kan_rulle_tilbake && <button class="k-knapp liten" disabled={jobber || pågår(x)} onClick={() => void send('rull-tilbake')}>Rull tilbake</button>}
      {!kan && x.ny_versjon && <span style={S.liten}>Eieren kan oppdatere.</span>}
      {kan && x.ny_versjon && !x.kan_oppdatere && <span style={S.liten}>Oppdater på serveren (den støtter ikke oppdatering fra Skjold Cloud ennå).</span>}
    </div>);
}

function ServerRad({ x, ekstra, last }: { x: StatusServer; ekstra?: ComponentChildren; last: () => void }) {
  const [t, tone] = TILSTAND[x.tilstand] || TILSTAND.stille!;
  const backupTone: Tone = x.backup_alder === null ? 'demp' : x.backup_alder > 2 * 86400 ? 'rod' : x.backup_alder > 86400 ? 'gull' : 'gronn';
  return (
    <Rad ikon={<Flis d={IK.server} tone={x.tilstand === 'nede' ? 'rod' : x.tilstand === 'oppe' ? 'gull' : 'demp'} />} tittel={x.navn}
      status={<>{x.navn !== x.produkt && <Pille>{x.produkt.toUpperCase()}</Pille>}<Status pa={x.tilstand === 'oppe'} tekst={t} tone={tone} />
        {x.tunnel && <Pille tone={x.tunnel.ok === null ? 'demp' : x.tunnel.ok ? 'gronn' : 'rod'} title={x.tunnel.vert + (x.tunnel.t ? ' · sjekket ' + tid(x.tunnel.t) : '')}>
          {x.tunnel.ok === null ? 'TUNNEL ?' : x.tunnel.ok ? 'TUNNEL OK' : 'TUNNEL FEIL'}</Pille>}
        {x.ny_versjon && <Pille tone="gull">NY VERSJON</Pille>}</>}
      linje={[x.versjon ? 'v' + x.versjon : '', 'meldt seg ' + varighet(x.alder), x.tilstand === 'stille' ? 'melder seg ikke jevnlig' : '',
        x.tunnel && x.tunnel.ok === false ? (x.tunnel.feil || 'svar ' + x.tunnel.status) : '', x.deltAv ? 'delt av ' + x.deltAv : ''].filter(Boolean).join(' · ')}
      under={(x.disk.length || x.backup_sist !== null || ekstra || x.ny_versjon || x.kommando || x.kan_rulle_tilbake) ? <div style="display:flex;flex-direction:column;gap:8px">
        {x.disk.map((d) => <div key={d.navn} style="display:grid;grid-template-columns:minmax(80px,140px) minmax(0,1fr) auto;gap:10px;align-items:center;font-size:12.5px">
          <span class="mono" style="color:var(--demp);overflow:hidden;text-overflow:ellipsis">{d.navn}</span><Maler andel={d.andel} tone={d.andel >= 0.9 ? 'rod' : 'gull'} />
          <span class="mono">{gb(d.brukt)} / {gb(d.total)}</span></div>)}
        {x.backup_sist !== null && <span style={S.liten}><Pille tone={backupTone}>BACKUP</Pille> {x.backup_sist ? 'siste ' + varighet(x.backup_alder) + ' (' + tid(x.backup_sist) + ')' : 'ingen ennå'}</span>}
        <Oppdatering x={x} last={last} />
        {ekstra}
      </div> : undefined} />);
}

export function StatusSide({ ekstra }: { ekstra?: (x: StatusServer, last: () => void) => ComponentChildren }) {
  const [d, setD] = useState<StatusSvar | null>(null);
  const last = async () => { try { setD(await kall<StatusSvar>('GET', '/api/hjem/konto/status')); } catch (e) { visMelding((e as Error).message); } };
  useEffect(() => { void last(); const id = setInterval(() => void last(), 60000); return () => clearInterval(id); }, []);
  if (!d) return <div class="inn k-side"><Sidehode tittel="Status" /><span style={S.liten}>Henter …</span></div>;
  const o = d.oppsummering;
  return (
    <div class="inn k-side">
      <Sidehode tittel="Status" under="Alle serverne og tjenestene, gruppert per bolig. Tunnelene sjekkes fra Skjold Cloud hvert 5. minutt.">
        <button class="k-knapp" onClick={() => void last()}>Oppdater</button>
      </Sidehode>
      <Statuser>
        <Statuskort etikett="Oppe" tone={o.nede ? 'rod' : 'gronn'} verdi={o.oppe + ' / ' + o.servere} under={o.nede ? o.nede + ' nede' : o.stille ? o.stille + ' melder seg ikke jevnlig' : 'Alt svarer'} />
        <Statuskort etikett="Tunneler" tone={o.tunnelFeil ? 'rod' : 'gronn'} verdi={o.tunnelFeil ? o.tunnelFeil + ' feil' : 'OK'} under="Offentlige adresser" />
        <Statuskort etikett="Disk" tone={o.diskFull ? 'gull' : undefined} verdi={o.diskFull ? o.diskFull + ' nesten full' : 'OK'} under="Over 90 % regnes som full" />
        <Statuskort etikett="Oppdateringer" tone={o.nyVersjon ? 'gull' : 'gronn'} verdi={o.nyVersjon ? o.nyVersjon + ' klare' : 'Alt er nytt'} under="Ny versjon på serverne" />
      </Statuser>
      {d.boliger.length ? d.boliger.map((b) => (
        <Kort key={b.id || 'ingen'} tittel={b.navn} antall={b.servere.length}
          hjelp={b.id ? 'Serverne på samme internettlinje som Skjold Stack i boligen, eller som har meldt denne boligen selv.' : 'Serverne Cloud ikke vet hvor står. Send bolig: {navn} i hjerteslaget, eller koble en Skjold Stack i boligen.'}>
          {b.servere.map((x) => <ServerRad key={x.id} x={x} last={() => void last()} ekstra={ekstra?.(x, () => void last())} />)}
        </Kort>))
        : <Kort><span class="k-tom">Ingen servere ennå. Koble en server i Skjold Cloud.</span></Kort>}
      <span style={S.liten}>«Stille» betyr at serveren bare melder seg av og til (eldre versjon). Den varsles ikke som nede. Sist hentet {tid(d.t)}.</span>
    </div>);
}
