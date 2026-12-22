// «Personer»: alle du deler med, og «Inviter person» – deler tjenester og hjem og sender invitasjonen fra
// noreply@ i ett steg. Den inviterte trykker på lenken, lager en passkey og er i gang. API: /api/hjem/konto/personer.
import { useEffect, useState } from 'preact/hooks';
import { kall, S, visMelding } from './felles';
import { Avatar } from './nye';
import { Brukerforslag } from './brukere';
import { IK, Kort, Pille, Prikkmeny, Sidehode, Sok, Statuser, Statuskort, Tabell, Td, Tr, spor } from './ui';

export interface Person { epost: string; navn: string; servere: { id: string; name: string; kind: string; rolle: string; kvote?: number | null }[]; steder: { id: string; navn: string }[]; invitert: { laget: number; utloper: number } | null }
export interface Svar { personer: Person[]; servere: { id: string; name: string; kind: string; kvote: boolean }[]; steder: { id: string; navn: string }[]; post: boolean }
interface Invitert { ok: boolean; sendt: boolean; grunn?: string; lenke: string }

export const PRODUKT: Record<string, string> = {
  'skjold-drive': 'Drive', 'skjold-bilder': 'Bilder', 'skjold-media': 'Media', 'skjold-musikk': 'Musikk', 'skjold-kontor': 'Kontor',
  'skjold-skriv': 'Skriv', 'skjold-notat': 'Notat', 'skjold-backup': 'Backup', 'skjold-stack': 'Stack', 'skjold-lab': 'Lab', 'skjold-kalender': 'Kalender', 'skjold-finans': 'Finans', 'skjold-glimt': 'Glimt',
  'skjold-torden': 'Torden', 'skjold-huske': 'Huske'
};
/** Logoen i /logo/tjenester/ for hver servertype (kolonneoverskriftene i «Hvem har tilgang til hva»). */
export const LOGO: Record<string, string> = { 'skjold-drive': 'drive', 'skjold-bilder': 'bilder', 'skjold-media': 'media', 'skjold-musikk': 'musikk', 'skjold-kontor': 'kontor', 'skjold-skriv': 'skriv', 'skjold-notat': 'notat', 'skjold-backup': 'backup', 'skjold-stack': 'stack', 'skjold-lab': 'lab', 'skjold-kalender': 'kalender', 'skjold-finans': 'finans', 'skjold-glimt': 'glimt', 'skjold-torden': 'torden', 'skjold-huske': 'huske' };
export const navnPa = (s: { name: string; kind: string }) => { const p = PRODUKT[s.kind]; return p && s.name && s.name !== p && s.name !== 'Skjold ' + p ? `${p} · ${s.name}` : p ? 'Skjold ' + p : s.name; };
const GB = 1024 ** 3;
export const visGrense = (b: number | null) => (b == null ? '' : b >= 1024 * GB && b % (1024 * GB) === 0 ? b / 1024 / GB + ' TB' : Math.round((b / GB) * 10) / 10 + ' GB');
const VALG_GB = [5, 10, 25, 50, 100, 250, 500, 1024, 2048];
/** kvote: undefined = styres i tjenesten (Drive/Bilder bestemmer), null = ingen grense, tall = byte. */
type Tilgang = { rolle: 'av' | 'medlem' | 'admin'; kvote?: number | null };

/** Lagringsgrense: «Styres i tjenesten» (grensen settes i Drive/Bilder), ingen grense, vanlige størrelser eller «Egen» i GB. */
function Grense({ verdi, endre }: { verdi: number | null | undefined; endre: (b: number | null | undefined) => void }) {
  const fast = verdi == null || VALG_GB.includes(verdi / GB);
  const [egen, setEgen] = useState(!fast);
  return (
    <span style="display:flex;gap:6px;align-items:center" onClick={(e) => e.preventDefault()}>
      <select value={egen ? 'egen' : verdi === undefined ? 'tjeneste' : verdi === null ? '' : String(verdi / GB)} title="Lagringsgrense"
        onChange={(e) => { const v = e.currentTarget.value; if (v === 'egen') { setEgen(true); endre(verdi ?? 100 * GB); } else { setEgen(false); endre(v === 'tjeneste' ? undefined : v ? Number(v) * GB : null); } }}
        style={S.felt + ';width:auto;height:34px;font-size:13px'}>
        <option value="tjeneste">Grense i tjenesten</option><option value="">Ingen grense</option>{VALG_GB.map((g) => <option key={g} value={String(g)}>{visGrense(g * GB)}</option>)}<option value="egen">Egen …</option>
      </select>
      {egen && <><input type="number" min={1} max={1000000} value={verdi ? Math.round(verdi / GB) : ''} onInput={(e) => { const n = Number(e.currentTarget.value); endre(n > 0 ? Math.round(n * GB) : null); }} style={S.felt + ';width:84px;height:34px;font-size:13px'} /><span style={S.liten}>GB</span></>}
    </span>);
}
const dato = (t: number) => new Date(t * 1000).toLocaleDateString('nb-NO', { day: 'numeric', month: 'short' });

function Valg({ pa, tekst, under, endre }: { pa: boolean; tekst: string; under?: preact.ComponentChildren; endre: (v: boolean) => void }) {
  return (
    <label style={`display:flex;align-items:center;gap:12px;padding:12px 14px;border-radius:14px;cursor:pointer;border:1px solid ${pa ? '#5a4420' : 'var(--kant)'};background:${pa ? '#1c170d' : '#101011'}`}>
      <input type="checkbox" checked={pa} onChange={(e) => endre(e.currentTarget.checked)} style="accent-color:#f0c46a;width:18px;height:18px" />
      <span style="flex:1;min-width:0;font-size:14.5px">{tekst}</span>{under}
    </label>);
}

export function Inviter({ d, ferdig, person, velg }: { d: Svar; ferdig: (ok: boolean) => void; person?: Person; velg?: (p: Person) => void }) {
  const [epost, setEpost] = useState(person?.epost ?? ''), [melding, setMelding] = useState(''), [fokus, setFokus] = useState(false);
  // Brukerne du alt deler med, som forslag i feltet. Velger du en, åpnes tilgangen deres i stedet for en ny invitasjon.
  const q = epost.trim().toLowerCase();
  const forslag = d.personer.filter((p) => !q || p.epost.toLowerCase().includes(q) || (p.navn || '').toLowerCase().includes(q)).slice(0, 6);
  const [sv, setSv] = useState<Record<string, Tilgang>>(() => Object.fromEntries((person?.servere ?? []).map((x) => [x.id, { rolle: x.rolle === 'admin' ? 'admin' : 'medlem', kvote: x.kvote }])));
  const [st, setSt] = useState<Record<string, boolean>>(() => Object.fromEntries((person?.steder ?? []).map((x) => [x.id, true])));
  const tg = (id: string): Tilgang => sv[id] ?? { rolle: 'av' };
  const tjenester = () => Object.entries(sv).filter(([, v]) => v.rolle !== 'av').map(([id, v]) => ({ id, rolle: v.rolle === 'admin' ? 'admin' : 'member', admin: v.rolle === 'admin', ...(d.servere.find((s) => s.id === id)?.kvote ? { kvote: v.kvote === undefined ? 'tjeneste' : v.kvote } : {}) }));
  const [jobber, setJobber] = useState(false), [feil, setFeil] = useState(''), [svar, setSvar] = useState<Invitert | null>(null);
  const ok = /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(epost.trim());
  const send = async () => {
    setJobber(true); setFeil('');
    try {
      const steder = Object.entries(st).filter(([, v]) => v).map(([id]) => id);
      if (person) {
        await kall('PUT', `/api/hjem/konto/personer/${encodeURIComponent(person.epost)}`, { servere: tjenester(), steder });
        kjenn([10, 60, 18]); visMelding('Tilgangen til ' + (person.navn || person.epost) + ' er lagret'); ferdig(true); return;
      }
      setSvar(await kall<Invitert>('POST', '/api/hjem/konto/personer', { epost: epost.trim(), melding: melding.trim(), servere: tjenester(), steder }));
      kjenn([10, 60, 18]);
    } catch (e) { kjenn([30, 50, 30]); setFeil((e as Error).message); } finally { setJobber(false); }
  };
  const kopier = (t: string) => void navigator.clipboard?.writeText(t).then(() => visMelding('Lenken er kopiert'));
  return (
    <div style="position:fixed;inset:0;background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;padding:16px;z-index:30;overflow:auto" onClick={(e) => { if (e.target === e.currentTarget) ferdig(!!svar); }}>
      <div style={S.kort + ';max-width:560px;width:100%;gap:14px;max-height:calc(100vh - 32px);overflow:auto'}>
        {svar ? <>
          <span class="mono" style="font-size:11px;letter-spacing:.18em;color:var(--gull)">{svar.sendt ? 'INVITASJONEN ER SENDT' : 'DELT – SEND LENKEN SELV'}</span>
          <b style="font-size:20px">{svar.sendt ? `${epost.trim()} har fått en e-post` : `${epost.trim()} har fått tilgang`}</b>
          <span style={S.liten}>{svar.sendt
            ? 'E-posten kommer fra noreply@. Personen trykker på «Kom i gang», lager en passkey og er inne. Lenken virker i 7 dager og kan brukes én gang.'
            : 'E-post fra Skjold er ikke satt opp, eller sendingen feilet. Send lenken under på SMS eller melding. Den virker i 7 dager og kan brukes én gang.'}</span>
          {!svar.sendt && <div style="display:flex;gap:8px;align-items:center"><input readOnly value={svar.lenke} style={S.felt + ';font-family:var(--mono,monospace);font-size:12.5px'} onFocus={(e) => e.currentTarget.select()} /><button onClick={() => kopier(svar.lenke)} class="k-knapp">Kopier</button></div>}
          <button onClick={() => ferdig(true)} class="k-knapp gull" style="align-self:flex-start">Ferdig</button>
        </> : <>
          <b style="font-size:20px">{person ? 'Tilgang for ' + (person.navn || person.epost) : 'Inviter person'}</b>
          <span style={S.liten}>{person ? person.epost + ' · Kryss av det personen skal ha. Det du tar bort, mister personen med en gang. Ingen e-post sendes.' : 'Velg hva personen skal få tilgang til. Skjold lager kontoen, deler alt og sender en invitasjon på e-post. Personen logger inn med passkey i alle Skjold-appene.'}</span>
          {!person && (
            <label class="k-ikonfelt">
              <span>E-post</span>
              <div>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={IK.post} /></svg>
                <input value={epost} onInput={(e) => setEpost(e.currentTarget.value)} onFocus={() => setFokus(true)} onBlur={() => setTimeout(() => setFokus(false), 150)}
                  placeholder="Skriv e-post eller velg en bruker" type="email" inputMode="email" autoComplete="off" autoFocus style={S.felt}
                  role="combobox" aria-expanded={fokus && forslag.length > 0} aria-controls="k-brukerforslag" />
              </div>
            </label>
          )}
          {!person && fokus && <Brukerforslag id="k-brukerforslag" forslag={forslag.map((p) => ({ epost: p.epost, navn: p.navn, delt: p.servere.length + p.steder.length, invitert: Boolean(p.invitert) }))}
            velg={(k) => { kjenn(); const p = d.personer.find((x) => x.epost === k.epost); if (p && velg) velg(p); else setEpost(k.epost); }}
            hint={(k) => `${k.invitert ? 'Invitert' : `${k.delt} delt`} · Endre`} />}
          {d.servere.length > 0 && <>
            <b style="font-size:14px;margin-top:4px">Tjenester</b>
            {d.servere.map((s) => (
              <Valg key={s.id} pa={tg(s.id).rolle !== 'av'} tekst={navnPa(s)} endre={(v) => setSv({ ...sv, [s.id]: { ...tg(s.id), rolle: v ? 'medlem' : 'av' } })}
                under={tg(s.id).rolle !== 'av' && <span style="display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end">
                  {s.kvote && <Grense verdi={tg(s.id).kvote} endre={(k) => setSv({ ...sv, [s.id]: { ...tg(s.id), kvote: k } })} />}
                  <select value={tg(s.id).rolle} onClick={(e) => e.preventDefault()} onChange={(e) => setSv({ ...sv, [s.id]: { ...tg(s.id), rolle: e.currentTarget.value as 'medlem' | 'admin' } })} style={S.felt + ';width:auto;height:34px;font-size:13px'}><option value="medlem">Medlem</option><option value="admin">Administrator</option></select>
                </span>} />))}
            {d.servere.some((s) => s.kvote) && <span style={S.liten}>Lagringsgrensen gjelder Drive og Bilder, og når serveren innen fem minutter. «Grense i tjenesten» betyr at grensen settes i Drive eller Bilder (Administrasjon).</span>}
          </>}
          {d.steder.length > 0 && <>
            <b style="font-size:14px;margin-top:4px">Hjem (Skjold-enhetene)</b>
            {d.steder.map((s) => <Valg key={s.id} pa={!!st[s.id]} tekst={s.navn} endre={(v) => setSt({ ...st, [s.id]: v })} />)}
          </>}
          {!d.servere.length && !d.steder.length && <span style={S.liten}>Du har ingen tjenester eller hjem å dele ennå. Personen får bare en Skjold-konto.</span>}
          {!person && <textarea value={melding} onInput={(e) => setMelding(e.currentTarget.value)} placeholder="Melding (valgfritt), f.eks. «Her er bildene fra hytta»" rows={2} maxLength={500} style={S.felt + ';height:auto;padding:12px 14px'} />}
          {!person && !d.post && <span style={S.liten}>E-post fra Skjold er ikke satt opp. Du får en lenke du kan sende selv.</span>}
          {feil && <span style="color:#ff9a8a;font-size:13.5px">ⓘ {feil}</span>}
          <div style="display:flex;gap:8px"><button onClick={() => { kjenn(); void send(); }} disabled={(!person && !ok) || jobber} class={'k-knapp gull' + (jobber ? ' jobber' : '')}>{person ? (jobber ? 'Lagrer …' : 'Lagre') : jobber ? 'Inviterer …' : d.post ? 'Send invitasjon' : 'Del og lag lenke'}</button><button onClick={() => ferdig(false)} class="k-knapp">Avbryt</button></div>
        </>}
      </div>
    </div>);
}

/** Kort vibrasjon der det finnes (Android); iOS Safari har ingen, der er det bare den synlige trykkfølelsen. */
export const kjenn = (ms: number | number[] = 12) => { try { navigator.vibrate?.(ms); } catch { /* ingen vibrasjon */ } };

export function Personer({ start = false }: { start?: boolean }) {
  const [d, setD] = useState<Svar | null>(null), [inviter, setInviter] = useState(start), [feil, setFeil] = useState(''), [endre, setEndre] = useState<Person | null>(null);
  // Hvilken knapp jobber eller er nettopp ferdig: «<epost>|send» / «<epost>|fjern»
  const [jobber, setJobber] = useState(''), [ferdig, setFerdig] = useState('');
  const vis = (n: string) => { setFerdig(n); setTimeout(() => setFerdig((x) => (x === n ? '' : x)), 2200); };
  // versjon: tegner tabellen på nytt når listen under endres (fjern, invitasjon)
  const [versjon, setVersjon] = useState(0);
  const last = async () => { try { setD(await kall<Svar>('GET', '/api/hjem/konto/personer')); } catch (e) { setFeil((e as Error).message); } };
  const lastBegge = async () => { await last(); setVersjon((v) => v + 1); };
  useEffect(() => { void last(); }, []);
  const nyLenke = async (p: Person) => {
    const n = p.epost + '|send';
    kjenn(); setJobber(n);
    try {
      const r = await kall<Invitert>('POST', `/api/hjem/konto/personer/${encodeURIComponent(p.epost)}/invitasjon`);
      setJobber(''); kjenn([10, 60, 18]); vis(n);
      if (r.sendt) visMelding('Ny invitasjon er sendt til ' + p.epost);
      else { void navigator.clipboard?.writeText(r.lenke); void spor({ tittel: 'Send lenken selv', tekst: 'E-post er ikke satt opp. Lenken er kopiert, send den til personen.', verdi: r.lenke, kun: true, knapp: 'Ferdig' }); }
      await lastBegge();
    } catch (e) { setJobber(''); kjenn([30, 50, 30]); visMelding((e as Error).message); }
  };
  const fjern = async (p: Person) => {
    kjenn();
    if (!confirm(`Fjerne ${p.navn || p.epost}? Personen mister tilgangen til alle tjenestene og hjemmene dine. Kontoen deres slettes ikke.`)) return;
    setJobber(p.epost + '|fjern');
    try { await kall('DELETE', `/api/hjem/konto/personer/${encodeURIComponent(p.epost)}`); kjenn([10, 60, 18]); visMelding('Fjernet ' + (p.navn || p.epost)); await lastBegge(); }
    catch (e) { kjenn([30, 50, 30]); visMelding((e as Error).message); }
    finally { setJobber(''); }
  };
  const [sok, setSok] = useState('');
  const q = sok.trim().toLowerCase();
  const treff = (d?.personer || []).filter((p) => !q || (p.navn + ' ' + p.epost + ' ' + p.servere.map((x) => x.name).join(' ') + ' ' + p.steder.map((x) => x.navn).join(' ')).toLowerCase().includes(q));
  const admins = (d?.personer || []).filter((p) => p.servere.some((x) => x.rolle === 'admin')).length, invitert = (d?.personer || []).filter((p) => p.invitert).length;
  // Vinduene ligger utenfor .inn: animasjonen der gir en transform, og da plasseres position:fixed feil.
  return (<>
    <div class="inn k-side">
      <Sidehode tittel="Personer" under="Alle du deler tjenester og hjem med. En invitasjon gir konto, tilgang og en e-post i ett steg." />
      {d && <Statuser>
        <Statuskort etikett="Personer" verdi={d.personer.length} under={admins ? `${admins} administrator${admins === 1 ? '' : 'er'}` : 'Ingen administratorer'} />
        <Statuskort etikett="Invitert" tone={invitert ? 'gull' : undefined} verdi={invitert} under={invitert ? 'Venter på at de logger inn' : 'Alle har logget inn'} />
        <Statuskort etikett="Tjenester" verdi={d.servere.length} under={d.servere.map((x) => PRODUKT[x.kind] || x.name).join(' · ') || 'Ingen koblet'} />
        <Statuskort etikett="Hjem" verdi={d.steder.length} under={d.steder.map((x) => x.navn).join(' · ') || 'Ingen å dele'} />
      </Statuser>}
      <Kort tittel="Personer" antall={d?.personer.length}
        handl={<><Sok verdi={sok} endre={setSok} plass="Søk etter person" /><button onClick={() => { kjenn(); setInviter(true); }} disabled={!d} class="k-knapp gull">+ Inviter person</button></>}>
        {feil && <span style="color:var(--rod2);font-size:13.5px">ⓘ {feil}</span>}
        <Tabell kol={['Person', 'Tilgang', 'Status', '']} mal="minmax(0,1.2fr) minmax(0,1.6fr) 150px 40px"
          tom={!d ? (feil ? '' : 'Henter …') : d.personer.length ? `Ingen treff for «${sok}».` : 'Du deler ikke med noen ennå. Trykk «Inviter person» for å begynne.'}>
          {treff.map((p) => {
            const jobb = jobber.startsWith(p.epost + '|');
            return (
              <Tr key={p.epost}>
                <Td kl="hoved"><Avatar navn={p.navn || p.epost} px={32} ring={false} /><span class="k-navn"><b>{p.navn || p.epost.split('@')[0]}</b><span>{p.epost}</span></span></Td>
                <Td e="Tilgang"><span class="k-piller">
                  {p.servere.map((x) => <Pille key={x.id} tone={x.rolle === 'admin' ? 'gull' : 'demp'} title={navnPa(x)}>{(PRODUKT[x.kind] || x.name).toUpperCase()}{x.rolle === 'admin' ? ' · ADMIN' : ''}{x.kvote ? ' · ' + visGrense(x.kvote) : ''}</Pille>)}
                  {p.steder.map((x) => <Pille key={x.id} tone="bla">HJEM · {x.navn.toUpperCase()}</Pille>)}
                  {!p.servere.length && !p.steder.length && <span style={S.liten}>Bare konto</span>}
                </span></Td>
                <Td e="Status">{jobb ? <span class="k-status gull"><i class="puls" />{jobber.endsWith('|fjern') ? 'FJERNER' : 'SENDER'}</span>
                  : ferdig === p.epost + '|send' ? <Pille tone="gronn">✓ SENDT</Pille>
                  : p.invitert ? <Pille tone="gull" title={'Invitert ' + dato(p.invitert.laget)}>INVITERT {dato(p.invitert.laget).toUpperCase()}</Pille> : <Pille tone="gronn">AKTIV</Pille>}</Td>
                <Td kl="slutt"><Prikkmeny av={!!jobber || !d} tittel={'Valg for ' + (p.navn || p.epost)} valg={[
                  { tekst: 'Endre tilgang', gjor: () => { kjenn(); setEndre(p); } },
                  { tekst: p.invitert ? 'Send invitasjon på nytt' : 'Send invitasjon', gjor: () => void nyLenke(p) },
                  { tekst: 'Fjern', fare: true, gjor: () => void fjern(p) }]} /></Td>
              </Tr>);
          })}
        </Tabell>
      </Kort>
      <Kort tittel="Hvem har tilgang til hva" hjelp="Hak av for å dele med en gang, fjern haken for å ta tilgangen bort. «Endre» velger rolle (medlem eller administrator) og lagringsgrense for Drive og Bilder.">
        <TilgangTabell key={versjon} utenKnapp endret={() => void last()} />
      </Kort>
    </div>
      {endre && d && <Inviter d={d} person={endre} ferdig={(ok) => { setEndre(null); if (ok) void lastBegge(); }} />}
      {inviter && d && <Inviter d={d} velg={(p) => { setInviter(false); setEndre(p); }} ferdig={(ok) => { setInviter(false); if (ok) void lastBegge(); }} />}
  </>);
}

/** Hva tilgangen gjelder: en koblet server (tjeneste) eller et hjem. */
export type Mal = { type: 'srv' | 'hjem'; id: string; navn: string };
/** Gi eller ta bort tilgangen til én tjeneste eller ett hjem for én person. Resten av tilgangen (rolle, grense) beholdes. */
export async function settTilgang(d: Svar, p: Person, k: Mal, pa: boolean) {
  const servere = p.servere.filter((s) => k.type !== 'srv' || s.id !== k.id).map((s) => ({ id: s.id, rolle: s.rolle, ...(d.servere.find((x) => x.id === s.id)?.kvote ? { kvote: s.kvote } : {}) }));
  if (k.type === 'srv' && pa) servere.push({ id: k.id, rolle: 'member' });
  const steder = p.steder.map((s) => s.id).filter((id) => k.type !== 'hjem' || id !== k.id);
  if (k.type === 'hjem' && pa) steder.push(k.id);
  await kall('PUT', `/api/hjem/konto/personer/${encodeURIComponent(p.epost)}`, { servere, steder });
}

/**
 * «Hvem har tilgang til hva»: én rad per person, én kolonne per tjeneste og hjem. Hak av, så deles det med en gang;
 * fjern haken, så mister personen tilgangen. Rolle og lagringsgrense endres med «Endre» på raden.
 */
export function TilgangTabell({ endret, utenKnapp = false, inviter: inviterUte, lukkInviter }: { endret?: () => void; utenKnapp?: boolean; inviter?: boolean; lukkInviter?: () => void }) {
  const [d, setD] = useState<Svar | null>(null), [feil, setFeil] = useState(''), [jobber, setJobber] = useState('');
  const [endre, setEndre] = useState<Person | null>(null), [inviterInne, setInviter] = useState(false);
  // «+ Inviter person» kan ligge i hodet utenfor tabellen (Skjold Cloud); da styres vinduet derfra.
  const inviter = inviterUte ?? inviterInne;
  const lukk = () => { setInviter(false); lukkInviter?.(); };
  const last = async () => { try { setD(await kall<Svar>('GET', '/api/hjem/konto/personer')); } catch (e) { setFeil((e as Error).message); } };
  useEffect(() => { void last(); }, []);
  if (feil) return <span style="color:#ff9a8a;font-size:13.5px">ⓘ {feil}</span>;
  if (!d) return <span style={S.liten}>Henter …</span>;
  const kolonner = [...d.servere.map((s) => ({ type: 'srv' as const, id: s.id, navn: PRODUKT[s.kind] || s.name, logo: LOGO[s.kind], under: PRODUKT[s.kind] && s.name !== 'Skjold ' + PRODUKT[s.kind] && s.name !== PRODUKT[s.kind] && !/^skjold$/i.test(s.name) ? s.name : '' })),
    ...d.steder.map((s) => ({ type: 'hjem' as const, id: s.id, navn: s.navn, logo: 'hjem', under: 'Hjem' }))];
  const vippe = async (p: Person, k: (typeof kolonner)[number], pa: boolean) => {
    const n = p.epost + '|' + k.id;
    kjenn(); setJobber(n);
    try {
      await settTilgang(d, p, k, pa);
      kjenn([10, 60, 18]); visMelding(`${p.navn || p.epost} ${pa ? 'har fått' : 'har mistet'} tilgang til ${k.navn}`);
      await last(); endret?.();
    } catch (e) { kjenn([30, 50, 30]); visMelding((e as Error).message); } finally { setJobber(''); }
  };
  const har = (p: Person, k: (typeof kolonner)[number]) => (k.type === 'srv' ? p.servere.find((s) => s.id === k.id) : p.steder.find((s) => s.id === k.id));
  const celle = 'padding:10px 8px;text-align:center;border-top:1px solid var(--linje)';
  return (<>
    {!d.personer.length ? <span style={S.liten}>Du deler ikke med noen ennå. Inviter en person, så dukker de opp her.</span> : (
      <div class="k-rull">
        <table class="k-tilgang">
          <thead><tr>
            <th class="k-tt-p">Person</th>
            {kolonner.map((k) => <th key={k.id} class="k-tt-k" title={k.under ? k.navn + ' · ' + k.under : k.navn}>
              {k.logo ? <img src={'/logo/tjenester/' + k.logo + '.png?v=6'} alt="" /> : <i />}
              <span>{k.navn}</span>{k.under && <span class="u">{k.under}</span>}</th>)}
            <th />
          </tr></thead>
          <tbody>{d.personer.map((p) => (
            <tr key={p.epost}>
              <td class="k-tt-p" style={celle + ';text-align:left'}>
                <span style="display:flex;align-items:center;gap:10px"><Avatar navn={p.navn || p.epost} px={30} ring={false} /><span class="k-navn"><b>{p.navn || p.epost.split('@')[0]}</b><span>{p.epost}</span></span></span></td>
              {kolonner.map((k) => {
                const h = har(p, k), n = p.epost + '|' + k.id, srv = k.type === 'srv' ? p.servere.find((s) => s.id === k.id) : undefined;
                return (
                  <td key={k.id} style={celle}>
                    <label title={`${h ? 'Fjern' : 'Gi'} tilgang til ${k.navn}`} style="display:inline-flex;flex-direction:column;align-items:center;gap:3px;cursor:pointer">
                      {jobber === n ? <span class="jobber" style="display:inline-block;width:20px;height:20px;border-radius:50%;border:2px solid var(--gull);border-right-color:transparent;animation:snurr .7s linear infinite" />
                        : <input type="checkbox" checked={!!h} disabled={!!jobber} onChange={(e) => void vippe(p, k, e.currentTarget.checked)} style="accent-color:#f0c46a;width:20px;height:20px;cursor:pointer" />}
                      {srv?.rolle === 'admin' && <Pille tone="gull">ADMIN</Pille>}{srv?.kvote ? <Pille>{visGrense(srv.kvote)}</Pille> : null}
                    </label>
                  </td>);
              })}
              <td style={celle + ';text-align:right'}><button onClick={() => { kjenn(); setEndre(p); }} disabled={!!jobber} class="k-knapp liten">Endre</button></td>
            </tr>))}</tbody>
        </table>
      </div>)}
    <span style={`display:${utenKnapp ? 'none' : 'flex'};gap:10px;align-items:center;flex-wrap:wrap;margin-top:12px`}>
      {!utenKnapp && <button onClick={() => { kjenn(); setInviter(true); }} class="k-knapp gull">+ Inviter person</button>}
      {!utenKnapp && <span style={S.liten}>Hak av for å dele med en gang. «Endre» velger rolle og lagringsgrense.</span>}
    </span>
    {endre && <Inviter d={d} person={endre} ferdig={(ok) => { setEndre(null); if (ok) { void last(); endret?.(); } }} />}
    {inviter && <Inviter d={d} velg={(p) => { lukk(); setEndre(p); }} ferdig={(ok) => { lukk(); if (ok) { void last(); endret?.(); } }} />}
  </>);
}
