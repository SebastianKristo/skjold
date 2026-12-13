// Familie på kontosiden: en gruppe kontoer som automatisk deler alle hjemmene sine med hverandre.
// API: /api/hjem/familie (docs/HJEM-FAMILIE-KONTRAKT.md). Eieren lager, gir navn, legger til, fjerner og oppløser.
// Et medlem kan forlate. Eieren kan ikke forlate (400) – eieren oppløser i stedet.
import { useEffect, useState } from 'preact/hooks';
import { kall, S, visMelding } from './felles';
import { Avatar } from './nye';
import { Brukerforslag, filtrer, glemKjente, useKjente } from './brukere';
import { IK, Kort, Logo as Flis, Pille, Prikkmeny, Rad, Sidehode, Statuser, Statuskort } from './ui';

export interface FamilieMedlem { epost: string; navn: string; rolle: 'eier' | 'medlem'; bilde?: string; type?: 'voksen' | 'barn'; tjenester?: string[]; admin?: string[]; grenser?: { alder?: number } }
export interface TjenesteValg { id: string; navn: string; kind: string; produkt: string }
export interface Familie { id: string; navn: string; eier: string; rolle: 'eier' | 'medlem'; medlemmer: FamilieMedlem[]; hjem: { id: string; navn: string; eier: string }[]; tjenesteValg?: TjenesteValg[] }
interface Tilgang { type: 'voksen' | 'barn'; tjenester: string[]; admin: string[]; alder: string }

/** Velg voksen/barn, tjenester (serverne til eieren) og aldersgrense for barn. Brukes når et medlem legges til og endres. */
function TilgangVelger({ t, endre, valg }: { t: Tilgang; endre: (t: Tilgang) => void; valg: TjenesteValg[] }) {
  const barn = t.type === 'barn';
  const veksle = (id: string) => endre({ ...t, tjenester: t.tjenester.includes(id) ? t.tjenester.filter((x) => x !== id) : [...t.tjenester, id], admin: t.admin.filter((x) => x !== id || !t.tjenester.includes(id)) });
  return (
    <div class="inn" style="display:flex;flex-direction:column;gap:10px;padding:14px;border-radius:14px;background:var(--flate);border:1px solid var(--kant)">
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
        <span style={S.liten}>Rolle</span>
        {(['voksen', 'barn'] as const).map((r) => <button key={r} class={'k-knapp liten' + (t.type === r ? ' gull' : '')} aria-pressed={t.type === r} onClick={() => endre({ ...t, type: r, admin: r === 'barn' ? [] : t.admin })}>{r === 'voksen' ? 'Voksen' : 'Barn'}</button>)}
        {barn && <label style="display:flex;gap:6px;align-items:center;font-size:13px">Aldersgrense
          <input value={t.alder} onInput={(e) => endre({ ...t, alder: e.currentTarget.value.replace(/\D/g, '').slice(0, 2) })} inputMode="numeric" placeholder="f.eks. 12" class="k-felt mono" style="width:90px" /></label>}
      </div>
      <span style={S.liten}>Tjenester {barn ? '(barnet kommer bare inn i disse)' : ''}</span>
      {valg.length ? <div style="display:flex;flex-direction:column;gap:6px">{valg.map((v) => (
        <label key={v.id} style="display:flex;gap:10px;align-items:center;font-size:13.5px">
          <input type="checkbox" checked={t.tjenester.includes(v.id)} onChange={() => veksle(v.id)} style="accent-color:#f0c46a" />
          <span style="flex:1">{v.navn}{v.navn !== v.produkt && <span style="color:var(--demp)"> · {v.produkt}</span>}</span>
          {!barn && t.tjenester.includes(v.id) && <label style="display:flex;gap:6px;align-items:center;font-size:12.5px;color:var(--demp)">
            <input type="checkbox" checked={t.admin.includes(v.id)} onChange={(e) => endre({ ...t, admin: e.currentTarget.checked ? [...t.admin, v.id] : t.admin.filter((x) => x !== v.id) })} style="accent-color:#f0c46a" />Administrator</label>}
        </label>))}</div> : <span style={S.liten}>Du har ingen koblede servere ennå. Hjemmene deles uansett.</span>}
    </div>);
}
const tilKropp = (t: Tilgang) => ({ rolle: t.type, tjenester: t.tjenester.map((id) => ({ id, admin: t.admin.includes(id) })), grenser: { alder: t.type === 'barn' && t.alder ? Number(t.alder) : null } });
const fraMedlem = (m: FamilieMedlem): Tilgang => ({ type: m.type || 'voksen', tjenester: m.tjenester || [], admin: m.admin || [], alder: m.grenser?.alder !== undefined ? String(m.grenser.alder) : '' });
export const MAKS_FAMILIE = 12;

const gyldig = (e: string) => /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(e.trim());

/** Hent familien (null = ingen). Brukes også av dashbordet og Hjem-siden. */
export async function hentFamilie(): Promise<Familie | null> {
  const r = await kall<{ familie: Familie | null }>('GET', '/api/hjem/familie');
  return r.familie;
}

/** Siden «Familie». `endret` kalles når hjemmene kan ha endret seg (inn/ut av familien). */
export function FamilieSide({ meg, endret, gaa }: { meg: string; endret: () => void; gaa: (side: string) => void }) {
  const [f, setF] = useState<Familie | null | undefined>(undefined);
  const [navn, setNavn] = useState(''), [epost, setEpost] = useState(''), [opptatt, setOpptatt] = useState(false), [nyttNavn, setNyttNavn] = useState<string | null>(null);
  // Familiekonto: tilgangen til et nytt medlem, og medlemmet som endres nå (e-post → valg)
  const [ny, setNy] = useState<Tilgang>({ type: 'voksen', tjenester: [], admin: [], alder: '' }), [endrer, setEndrer] = useState<{ epost: string; t: Tilgang } | null>(null);
  // Eksisterende brukere (de du deler med) som forslag i feltet for nye medlemmer.
  const kjente = useKjente(); const [fokus, setFokus] = useState(false);
  const last = async () => { try { setF(await hentFamilie()); } catch (e) { visMelding((e as Error).message); setF(null); } };
  useEffect(() => { void last(); }, []);
  const gjor = async (fn: () => Promise<{ familie?: Familie | null } | unknown>, ok: string, hjemEndret = true) => {
    setOpptatt(true);
    try {
      const r = await fn() as { familie?: Familie | null } | undefined;
      if (r && typeof r === 'object' && 'familie' in r) setF(r.familie ?? null); else await last();
      visMelding(ok); if (hjemEndret) endret();
      return true;
    } catch (e) {
      const st = (e as { status?: number }).status;
      visMelding(st === 409 ? (e as Error).message || 'Personen er alt i en annen familie' : st === 403 ? 'Bare eieren av familien kan gjøre det' : (e as Error).message);
      return false;
    } finally { setOpptatt(false); }
  };
  if (f === undefined) return <div class="inn k-side"><Sidehode tittel="Familie" /><span style={S.liten}>Henter …</span></div>;

  // Ingen familie ennå: forklar kort og la deg lage en
  if (!f) return (
    <div class="inn k-side">
      <Sidehode tittel="Familie" under="Del alle hjemmene dine med dem du bor med – automatisk, også hjem du lager senere." />
      <div class="k-to">
        <div class="k-kol">
          <Kort tittel="Lag en familie">
            <div class="fam-hero">
              <span class="fam-ring" aria-hidden="true">{['#f0c46a', '#7a8cff', '#5fb3a1', '#e0705a'].map((c, i) => <i key={i} style={`background:${c}`} />)}</span>
              <span style="display:flex;flex-direction:column;gap:6px;min-width:0">
                <b style="font-size:16px">Alle får tilgang til alle hjemmene</b>
                <span style={S.liten}>Du blir eier av familien og legger til opptil {MAKS_FAMILIE - 1} personer med e-post. Hver person er bare i én familie.</span>
              </span>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              <input value={navn} onInput={(e) => setNavn(e.currentTarget.value)} onKeyDown={(e) => { if (e.key === 'Enter' && navn.trim()) void gjor(() => kall('POST', '/api/hjem/familie', { navn: navn.trim() }), 'Familien er laget'); }}
                placeholder="Navn, f.eks. Familien Hansen" class="k-felt" style="flex:1;min-width:200px;max-width:340px" data-testid="familie-navn" />
              <button disabled={opptatt || !navn.trim()} onClick={() => void gjor(() => kall('POST', '/api/hjem/familie', { navn: navn.trim() }), 'Familien er laget')} class="k-knapp gull">Lag familie</button>
            </div>
          </Kort>
        </div>
        <div class="k-kol">
          <Kort tittel="Slik virker det">
            <Rad ikon={<Flis d={IK.hjem} tone="gull" />} tittel="Hjemmene deles av seg selv" linje="Alle i familien ser alle hjemmene, også nye" />
            <Rad ikon={<Flis d={IK.personer} tone="demp" />} tittel="Merket «Familie»" linje="Under deling ser du hvem som kom via familien" />
            <Rad ikon={<Flis d={IK.skjold} tone="demp" />} tittel="«Uten hjem» er bare ditt" linje="Enheter uten hjem deles aldri" />
          </Kort>
        </div>
      </div>
    </div>);

  const eier = f.rolle === 'eier', fullt = f.medlemmer.length >= MAKS_FAMILIE;
  const leggTil = async (hvem = epost) => { const e = hvem.trim(); if (!gyldig(e)) return; if (await gjor(() => kall('POST', '/api/hjem/familie/medlemmer', { epost: e, ...tilKropp(ny) }), e + ' er lagt til')) { setEpost(''); setNy({ type: 'voksen', tjenester: [], admin: [], alder: '' }); glemKjente(); } };
  const lagreTilgang = async () => { if (!endrer) return; if (await gjor(() => kall('PATCH', '/api/hjem/familie/medlemmer/' + encodeURIComponent(endrer.epost), tilKropp(endrer.t)), 'Tilgangen er lagret', false)) setEndrer(null); };
  const valg = f.tjenesteValg || [];
  const tjNavn = (ids: string[] = []) => ids.map((id) => valg.find((v) => v.id === id)?.navn).filter(Boolean).join(', ');
  const forslag = filtrer(kjente, epost, f.medlemmer.map((m) => m.epost));
  return (
    <div class="inn k-side">
      <Sidehode tittel={f.navn} under={eier ? 'Du eier familien. Alle her deler hjemmene sine med hverandre.' : 'Du er med i familien. Alle her deler hjemmene sine med hverandre.'}>
        {eier && (nyttNavn === null ? <button class="k-knapp" onClick={() => setNyttNavn(f.navn)}>Gi nytt navn</button>
          : <><input value={nyttNavn} autoFocus onInput={(e) => setNyttNavn(e.currentTarget.value)} class="k-felt" style="max-width:220px" aria-label="Nytt navn på familien" />
            <button class="k-knapp gull" disabled={!nyttNavn.trim() || nyttNavn.trim() === f.navn} onClick={() => void gjor(() => kall('PATCH', '/api/hjem/familie', { navn: nyttNavn.trim() }), 'Nytt navn er lagret', false).then((ok) => { if (ok) setNyttNavn(null); })}>Lagre</button>
            <button class="k-knapp" onClick={() => setNyttNavn(null)}>Avbryt</button></>)}
      </Sidehode>
      <Statuser>
        <Statuskort etikett="Medlemmer" verdi={f.medlemmer.length} under={`av ${MAKS_FAMILIE} mulige`} maler={f.medlemmer.length / MAKS_FAMILIE} />
        <Statuskort etikett="Delte hjem" tone={f.hjem.length ? 'gronn' : undefined} verdi={f.hjem.length} under="Alle ser alle" onClick={() => gaa('deling')} />
        <Statuskort etikett="Din rolle" verdi={eier ? 'Eier' : 'Medlem'} under={eier ? 'Du styrer familien' : 'Eier: ' + (f.medlemmer.find((m) => m.rolle === 'eier')?.navn || f.eier)} />
      </Statuser>
      <div class="k-to">
        <div class="k-kol">
          <Kort tittel="Medlemmer" antall={f.medlemmer.length}>
            <div class="fam-liste">
              {f.medlemmer.map((m) => (
                <Rad key={m.epost} ikon={<Avatar bilde={m.bilde} navn={m.navn || m.epost} px={38} ring={false} />} tittel={<>{m.navn || m.epost.split('@')[0]}{m.epost === meg ? <span style="color:var(--demp);font-weight:400"> (deg)</span> : null}</>}
                  status={<>{m.rolle === 'eier' ? <Pille tone="gull">EIER</Pille> : <Pille>MEDLEM</Pille>}{m.type === 'barn' ? <Pille tone="bla">BARN{m.grenser?.alder !== undefined ? ' · ' + m.grenser.alder + '+' : ''}</Pille> : m.rolle !== 'eier' && <Pille>VOKSEN</Pille>}</>}
                  linje={m.epost + (m.rolle !== 'eier' && (m.tjenester || []).length ? ' · ' + (tjNavn(m.tjenester) || m.tjenester!.length + ' tjenester') : '')}
                  under={endrer && endrer.epost === m.epost ? <div style="display:flex;flex-direction:column;gap:8px">
                    <TilgangVelger t={endrer.t} endre={(t) => setEndrer({ epost: m.epost, t })} valg={valg} />
                    <div style="display:flex;gap:8px"><button class="k-knapp gull" disabled={opptatt} onClick={() => void lagreTilgang()}>Lagre</button><button class="k-knapp" onClick={() => setEndrer(null)}>Avbryt</button></div>
                  </div> : undefined}>
                  {eier && m.rolle !== 'eier' && <Prikkmeny valg={[{ tekst: 'Endre rolle og tjenester', gjor: () => setEndrer({ epost: m.epost, t: fraMedlem(m) }) },
                    { tekst: 'Fjern fra familien', fare: true, gjor: () => { if (confirm(`Fjerne ${m.navn || m.epost} fra familien? Hen mister tilgangen til hjemmene og tjenestene som kom via familien.`)) void gjor(() => kall('DELETE', '/api/hjem/familie/medlemmer/' + encodeURIComponent(m.epost)), 'Fjernet fra familien'); } }]} />}
                </Rad>))}
            </div>
            {eier && (fullt ? <span class="k-fot">Familien er full ({MAKS_FAMILIE} personer).</span> : (
              <div style="display:flex;flex-direction:column;gap:10px;margin-top:10px">
                <div style="display:flex;gap:8px;flex-wrap:wrap">
                  <input type="email" value={epost} onInput={(e) => setEpost(e.currentTarget.value)} onKeyDown={(e) => { if (e.key === 'Enter') void leggTil(); }}
                    onFocus={() => setFokus(true)} onBlur={() => setTimeout(() => setFokus(false), 150)}
                    placeholder={kjente.length ? 'Skriv e-post eller velg en bruker' : 'navn@eksempel.no'} class="k-felt" style="flex:1;min-width:200px" autoCapitalize="off" spellcheck={false} data-testid="familie-epost"
                    role="combobox" aria-expanded={fokus && forslag.length > 0} aria-controls="familie-forslag" />
                  <button disabled={opptatt || !gyldig(epost)} onClick={() => void leggTil()} class="k-knapp gull">Legg til</button>
                </div>
                {fokus && <Brukerforslag id="familie-forslag" forslag={forslag} velg={(p) => void leggTil(p.epost)} hint={() => '+ Legg til'} />}
                {gyldig(epost) && <TilgangVelger t={ny} endre={setNy} valg={valg} />}
              </div>))}
            {eier && !fullt && <span class="k-fot">Personen legges rett til og får én e-post med invitasjonen. Har hen ikke konto, lager hen den med samme e-postadresse. Et barn kommer bare inn i tjenestene du velger, og tjenestene får vite at det er et barn (f.eks. aldersgrense i Skjold Media).</span>}
          </Kort>
        </div>
        <div class="k-kol">
          <Kort tittel="Hjem familien deler" antall={f.hjem.length}>
            {f.hjem.length ? f.hjem.map((h) => (
              <Rad key={h.id} ikon={<Flis d={IK.hjem} tone="gull" />} tittel={h.navn} linje={h.eier === meg ? 'Ditt hjem' : 'Eies av ' + (f.medlemmer.find((m) => m.epost === h.eier)?.navn || h.eier)}>
                <a href="/lyd/" class="k-knapp liten">Åpne</a></Rad>))
              : <span class="k-tom">Ingen hjem ennå. Hjem som lages, deles med familien med en gang.</span>}
            <span class="k-fot">«Uten hjem» deles aldri. Et hjem med 20 medlemmer deles ikke videre.</span>
          </Kort>
          <Kort tittel="Farlig sone" fare>
            {eier
              ? <Rad ikon={<Flis d={IK.soppel} tone="rod" />} tittel="Oppløs familien" linje="Tilgangene som kom via familien, forsvinner. Det du har delt for hånd, blir værende.">
                <button class="k-knapp fare" disabled={opptatt} onClick={() => { if (confirm(`Oppløse ${f.navn}? Alle mister tilgangen de fikk via familien.`)) void gjor(() => kall('DELETE', '/api/hjem/familie'), 'Familien er oppløst'); }}>Oppløs</button></Rad>
              : <Rad ikon={<Flis d={IK.personer} tone="rod" />} tittel="Forlat familien" linje="Du mister tilgangen til hjemmene du fikk via familien.">
                <button class="k-knapp fare" disabled={opptatt} onClick={() => { if (confirm(`Forlate ${f.navn}?`)) void gjor(() => kall('DELETE', '/api/hjem/familie/medlemmer/' + encodeURIComponent(meg)), 'Du har forlatt familien'); }}>Forlat</button></Rad>}
          </Kort>
        </div>
      </div>
    </div>);
}

/** Lite kort for Hjem-siden og dashbordet: familien din, eller en invitasjon til å lage en. */
export function FamilieKort({ f, gaa }: { f: Familie | null | undefined; gaa: () => void }) {
  if (f === undefined) return null;
  return (
    <button class="fam-kort" onClick={gaa} data-testid="familie-kort">
      <span class="fam-stabel">{(f?.medlemmer ?? []).slice(0, 4).map((m) => <span key={m.epost}><Avatar bilde={m.bilde} navn={m.navn || m.epost} px={30} ring={false} /></span>)}
        {!f && <span class="fam-tom"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d={IK.personer} /></svg></span>}</span>
      <span style="flex:1;min-width:0;display:flex;flex-direction:column;gap:2px;text-align:left">
        <b style="font-size:14.5px">{f ? f.navn : 'Lag en familie'}</b>
        <span style={S.liten}>{f ? `${f.medlemmer.length} ${f.medlemmer.length === 1 ? 'person' : 'personer'} · deler ${f.hjem.length} hjem automatisk` : 'Del alle hjemmene med dem du bor med – automatisk'}</span>
      </span>
      <span style="color:var(--gull);font-size:18px">›</span>
    </button>);
}
