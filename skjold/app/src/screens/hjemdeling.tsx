// Skjold-hjem: ark for deling og flytting, og «Uten hjem» (docs/HJEM-FAMILIE-KONTRAKT.md).
// Brukes av Innstillinger → Hjemmene dine (hjem.tsx).
import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { ApiError, PRODUCT_LABEL } from '../lib/api';
import { showToast } from '../lib/store';
import {
  aktivEnhet, hjem, loadSteder, sameOrigin, selectSted, skyUrl, stedId, steder, styrUtenHjem, utenHjem, UTEN_HJEM,
  type Medlem, type Sted, type UtenHjemEnhet
} from '../lib/hjem';

const A = '#d9a441';
const MONO = "font-family:'IBM Plex Mono',monospace";
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));
const BTN = (bd = '#2e2e30', fg = '#f2f2ee') => `height:32px;padding:0 12px;border-radius:8px;border:1px solid ${bd};background:#1b1b1c;color:${fg};font-size:12px;cursor:pointer;white-space:nowrap;flex-shrink:0`;
const box = 'display:flex;flex-direction:column;gap:12px;padding:16px;border-radius:16px;border:1px solid #242426;background:#121214';
const HUS = 'M3 11l9-7 9 7M5 10v10h14V10M10 20v-5h4v5';
const ESKE = 'M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8';
const FAMILIE = 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21a7 7 0 0 1 14 0M16 3.5a4 4 0 0 1 0 7.5M22 21a7 7 0 0 0-4.5-6.5';

/** Produktnavnet («Skjold S1» …) fra `produkt` i skyen. */
export function produktNavn(p: string): string {
  return (PRODUCT_LABEL as Record<string, string>)[p] ?? (p ? 'Skjold ' + p.charAt(0).toUpperCase() + p.slice(1) : 'Skjold');
}
/** Familie-siden i konto-web. */
export const familieUrl = (): string => (sameOrigin.value ? '' : skyUrl()) + '/konto/?side=familie';
export const gyldigEpost = (e: string): boolean => /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(e.trim());

const Svg = ({ d, px = 17, c = 'currentColor' }: { d: string; px?: number; c?: string }) => (
  <svg width={px} height={px} viewBox="0 0 24 24" fill="none" stroke={c} stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={d} /></svg>
);

/** Rund merke med bildet eller forbokstaven til et medlem. */
export function Initial({ m, px = 32 }: { m: { epost: string; navn?: string; bilde?: string; rolle?: string }; px?: number }) {
  const eier = m.rolle === 'eier';
  if (m.bilde) return <img src={m.bilde} alt="" style={`width:${px}px;height:${px}px;border-radius:50%;object-fit:cover;flex-shrink:0;border:1px solid ${eier ? '#5a4420' : '#2e2e30'}`} />;
  return <span style={`width:${px}px;height:${px}px;border-radius:50%;flex-shrink:0;background:${eier ? '#1c170d' : '#1b1b1c'};border:1px solid ${eier ? '#5a4420' : '#2e2e30'};color:${eier ? '#f0c46a' : '#c9c9c4'};display:flex;align-items:center;justify-content:center;font-size:${Math.round(px * 0.42)}px;font-weight:600`}>{(m.navn || m.epost)[0]?.toUpperCase()}</span>;
}
export const Pille = ({ t, gull = false }: { t: string; gull?: boolean }) => (
  <span style={`${MONO};font-size:9.5px;letter-spacing:.06em;padding:2px 7px;border-radius:999px;border:1px solid ${gull ? '#5a4420' : '#2e2e30'};color:${gull ? '#f0c46a' : '#c9c9c4'};background:${gull ? '#1c170d' : 'transparent'};white-space:nowrap`}>{t}</span>
);

/** Ark som glir opp nederst på telefon og står midt på skjermen når den er bred. Lukkes med Esc eller klikk utenfor. */
export function Ark({ tittel, over, lukk, children, testid }: { tittel: string; over?: string; lukk: () => void; children: ComponentChildren; testid?: string }) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') lukk(); };
    document.addEventListener('keydown', esc); return () => document.removeEventListener('keydown', esc);
  }, []);
  return (
    <div class="hj-ark-bak" onClick={(e) => { if (e.target === e.currentTarget) lukk(); }} data-testid={testid}>
      <div class="hj-ark" role="dialog" aria-modal="true" aria-label={tittel}>
        <div class="hj-ark-grep" aria-hidden="true" />
        <div style="display:flex;align-items:flex-start;gap:12px">
          <span style="flex:1;min-width:0;display:flex;flex-direction:column;gap:4px">
            {over && <span style={`${MONO};font-size:10px;letter-spacing:.14em;color:#8b8b86`}>{over}</span>}
            <span style="font-size:21px;font-weight:600;line-height:1.2;overflow-wrap:anywhere">{tittel}</span>
          </span>
          <button onClick={lukk} aria-label="Lukk" style="width:34px;height:34px;flex-shrink:0;border-radius:17px;border:1px solid #2e2e30;background:#1b1b1c;color:#c9c9c4;cursor:pointer;display:flex;align-items:center;justify-content:center">
            <Svg d="M6 6l12 12M18 6L6 18" px={14} /></button>
        </div>
        {children}
      </div>
    </div>);
}

/** Velg hvor en enhet skal: et annet hjem eller «Uten hjem» (POST …/enheter/{id}/flytt). */
export function FlyttArk({ fra, enhet, ferdig, lukk }: { fra: string; enhet: { id: string; navn: string; online: boolean }; ferdig: (tilNavn: string) => void; lukk: () => void }) {
  const [busy, setBusy] = useState(''), [feil, setFeil] = useState('');
  const fraUtenHjem = fra === utenHjem.value?.id;
  const mål = steder.value.filter((s) => s.id !== fra);
  const flytt = async (til: string) => {
    setBusy(til); setFeil('');
    try {
      const r = await hjem.flytt(fra, enhet.id, til);
      ferdig(r?.tilNavn || (til === UTEN_HJEM ? 'Uten hjem' : steder.value.find((s) => s.id === til)?.navn || 'hjemmet'));
    } catch (e) {
      setFeil(e instanceof ApiError && e.status === 409 ? enhet.navn + ' er ikke på nett. Slå den på og prøv igjen.'
        : e instanceof ApiError && e.status === 403 ? 'Du må være medlem av begge hjemmene.' : msg(e));
    } finally { setBusy(''); }
  };
  const ikon = (d: string, gull: boolean) => (
    <span style={`width:36px;height:36px;border-radius:11px;flex-shrink:0;display:flex;align-items:center;justify-content:center;${gull ? 'background:#1c170d;border:1px solid #5a4420;color:#f0c46a' : 'border:1px dashed #3a3a37;color:#8b8b86'}`}><Svg d={d} /></span>
  );
  const rad = (id: string, navn: string, sub: string, gull: boolean) => (
    <button key={id} disabled={!!busy} onClick={() => void flytt(id)} data-testid={'flytt-til-' + id} class="hj-velg">
      {ikon(gull ? HUS : ESKE, gull)}
      <span style="flex:1;min-width:0;display:flex;flex-direction:column;gap:2px"><span style="font-size:14.5px">{navn}</span><span style={`${MONO};font-size:10.5px;color:#8b8b86`}>{sub}</span></span>
      <span style={`font-size:12.5px;color:${A};white-space:nowrap`}>{busy === id ? 'Flytter …' : 'Flytt hit'}</span>
    </button>);
  return (
    <Ark tittel={'Flytt ' + enhet.navn} over="FLYTT ENHET" lukk={lukk} testid="flytt-ark">
      <span style="font-size:13px;color:#a9a9a3;line-height:1.5">Enheten bytter hjem med en gang. Navnet og innstillingene blir med.</span>
      {!enhet.online && <span style="font-size:12.5px;color:#c9b48a;line-height:1.45">{enhet.navn} er ikke på nett nå. Den må være på for å kunne flyttes.</span>}
      <div style="display:flex;flex-direction:column;border-radius:14px;border:1px solid #242426;overflow:hidden;background:#141415">
        {mål.map((s) => rad(s.id, s.navn, `${s.enheter} enhet${s.enheter === 1 ? '' : 'er'} · ${s.rolle === 'eier' ? 'du eier' : s.familie ? 'familien' : 'delt med deg'}`, true))}
        {!mål.length && <span style="padding:14px;font-size:12.5px;color:#8b8b86">Du har ingen andre hjem. Lag et under Hjemmene dine.</span>}
        {!fraUtenHjem && rad(UTEN_HJEM, 'Fjern fra hjemmet', 'Til «Uten hjem» – enheten blir på kontoen din', false)}
      </div>
      {feil && <span style="font-size:12.5px;color:#ff8a7a;line-height:1.45" role="alert">{feil}</span>}
    </Ark>);
}

/** «Uten hjem»: enheter som er satt opp med kontoen, men ikke lagt i et hjem. Hver står med sitt eget navn. */
export function UtenHjemKort() {
  const u = utenHjem.value;
  const [flytt, setFlytt] = useState<UtenHjemEnhet | null>(null);
  if (!u?.enheter.length) return null;
  return (
    <div style={box + ';border-style:dashed;border-color:#2e2e30;background:#101011'} data-testid="uten-hjem">
      <div style="display:flex;align-items:center;gap:12px">
        <span style="width:36px;height:36px;border-radius:11px;flex-shrink:0;display:flex;align-items:center;justify-content:center;border:1px dashed #3a3a37;color:#8b8b86"><Svg d={ESKE} /></span>
        <span style="flex:1;min-width:0;display:flex;flex-direction:column;gap:2px">
          <span style="font-size:15px;font-weight:600">Uten hjem</span>
          <span style="font-size:12px;color:#8b8b86;line-height:1.4">Satt opp med kontoen din, men ikke lagt i et hjem. Bare du ser dem.</span>
        </span>
      </div>
      <div style="display:flex;flex-direction:column;border-radius:12px;border:1px solid #242426;overflow:hidden">
        {u.enheter.map((e, i) => {
          const styres = stedId.value === u.id && aktivEnhet.value === e.id;
          return (
            <div key={e.id} data-testid={'uten-hjem-enhet-' + e.id} style={`display:flex;align-items:center;gap:10px;padding:10px 12px;border-top:1px solid ${i ? '#242426' : 'transparent'};flex-wrap:wrap`}>
              <i style={`width:7px;height:7px;border-radius:50%;flex-shrink:0;background:${e.online ? '#6fcf7f' : '#e05a4a'}`} title={e.online ? 'På nett' : 'Ikke på nett'} />
              <span style="flex:1;min-width:130px;display:flex;flex-direction:column;gap:2px">
                <span style={`font-size:14px;${styres ? 'color:#f0c46a' : ''}`}>{e.navn}</span>
                <span style={`${MONO};font-size:10.5px;color:#8b8b86`}>{produktNavn(e.produkt)}{e.rom && e.rom !== e.navn ? ' · ' + e.rom : ''}{styres ? ' · styres nå' : e.online ? '' : ' · offline'}</span>
              </span>
              <span style="display:flex;gap:6px">
                {!styres && <button onClick={() => void styrUtenHjem(e.id).catch((x) => showToast(msg(x)))} style={BTN()}>Styr</button>}
                <button onClick={() => setFlytt(e)} style={BTN('#5a4420', '#f0c46a')} data-testid="flytt-til-hjem">Flytt til hjem …</button>
              </span>
            </div>);
        })}
      </div>
      {flytt && <FlyttArk fra={u.id} enhet={flytt} lukk={() => setFlytt(null)}
        ferdig={(n) => { setFlytt(null); showToast(flytt.navn + ' er flyttet til ' + n); void loadSteder(); }} />}
    </div>);
}

/** Deling i et hjem-kort: én rad med hvem som har tilgang. Trykk åpner «Del hjemmet»-arket. */
export function Deling({ s }: { s: Sted }) {
  const [l, setL] = useState<Medlem[] | null>(null), [apen, setApen] = useState(false), [meg, setMeg] = useState('');
  const last = async () => { try { setL((await hjem.medlemmer(s.id)).medlemmer); } catch { setL([]); } };
  useEffect(() => { void last(); void hjem.meg().then((m) => setMeg(m.epost)).catch(() => undefined); }, [s.id]);
  const andre = (l ?? []).filter((m) => m.epost !== meg);
  const familie = andre.filter((m) => m.familie).length;
  return <>
    <span style={`${MONO};font-size:10px;letter-spacing:.12em;color:#8b8b86`}>DELT MED</span>
    <button onClick={() => setApen(true)} data-testid="del-hjemmet" style="display:flex;align-items:center;gap:12px;padding:12px;border-radius:12px;border:1px solid #242426;background:#141415;cursor:pointer;text-align:left;color:#f2f2ee">
      <span style="display:flex;flex-shrink:0">{(l ?? []).slice(0, 4).map((m, i) => <span key={m.epost} style={`margin-left:${i ? -9 : 0}px;border-radius:50%;box-shadow:0 0 0 2px #141415;display:flex`}><Initial m={m} px={28} /></span>)}</span>
      <span style="flex:1;min-width:0;display:flex;flex-direction:column;gap:2px">
        <span style="font-size:14px;font-weight:600">Del hjemmet</span>
        <span style="font-size:11.5px;color:#8b8b86;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">
          {l === null ? 'Henter …' : andre.length ? andre.length + (andre.length === 1 ? ' person har' : ' personer har') + ' tilgang' + (familie ? ' · ' + familie + ' via familien' : '') : 'Bare deg ennå'}</span>
      </span>
      <span style={`color:${A};font-size:18px`}>›</span>
    </button>
    {apen && <DelArk s={s} l={l} meg={meg} last={last} lukk={() => setApen(false)} />}
  </>;
}

/** «Del hjemmet»: e-post og «Send invitasjon på e-post», hvem som har tilgang (merket Familie), og lenke til familien. */
function DelArk({ s, l, meg, last, lukk }: { s: Sted; l: Medlem[] | null; meg: string; last: () => Promise<void>; lukk: () => void }) {
  const [ny, setNy] = useState(''), [busy, setBusy] = useState(false), [ok, setOk] = useState(''), [lenke, setLenke] = useState('');
  const eier = s.rolle === 'eier', gyldig = gyldigEpost(ny);
  const run = async (fn: () => Promise<unknown>, melding: string, ut = false): Promise<unknown> => {
    setBusy(true);
    try {
      const svar = await fn(); showToast(melding);
      if (ut) { lukk(); if (s.id === stedId.value) await selectSted(''); await loadSteder(); } else { await last(); await loadSteder(); }
      return svar ?? true;
    } catch (e) { showToast(e instanceof ApiError && e.status === 403 ? 'Bare eieren kan gjøre det' : msg(e)); return false; }
    finally { setBusy(false); }
  };
  const send = async () => {
    const e = ny.trim(); if (!gyldigEpost(e) || busy) return;
    setOk(''); setLenke('');
    const svar = await run(() => hjem.inviter(s.id, e, true), 'Hjemmet er delt med ' + e);
    if (!svar) return;
    setNy('');
    const inv = typeof svar === 'object' ? (svar as { invitasjon?: { sendt: boolean; grunn?: string; lenke?: string } }).invitasjon : undefined;
    if (inv && !inv.sendt) {
      setOk('Hjemmet er delt med ' + e + ', men e-posten ble ikke sendt' + (inv.grunn === 'for_mange' ? ' (for mange invitasjoner den siste timen)' : '') + '. Send lenken selv:');
      setLenke(inv.lenke || '');
    } else setOk('Invitasjonen er sendt til ' + e + '. Hen ser hjemmet straks hen logger inn.');
  };
  return (
    <Ark tittel={'Del ' + s.navn} over="DEL HJEMMET" lukk={lukk} testid="del-ark">
      {eier ? <>
        <span style="font-size:13px;color:#a9a9a3;line-height:1.5">Skriv e-postadressen. Personen får en lenke på e-post og ser hjemmet i appen når hen logger inn.</span>
        <div style="display:flex;flex-direction:column;gap:10px">
          <label class="hj-felt"><Svg d="M4 6h16v12H4zM4 7l8 6 8-6" px={16} c="#8b8b86" />
            <input type="email" value={ny} onInput={(e) => { setNy(e.currentTarget.value); setOk(''); }} onKeyDown={(e) => { if (e.key === 'Enter') void send(); }} placeholder="navn@eksempel.no"
              autoCapitalize="off" autoCorrect="off" spellcheck={false} data-testid="inviter-epost" aria-label="E-postadressen til den du vil dele med" /></label>
          <button disabled={busy || !gyldig} onClick={() => void send()} data-testid="send-invitasjon" class="hj-kapsel">{busy ? 'Sender …' : 'Send invitasjon på e-post'}</button>
          {ok && <span style={`font-size:12.5px;color:${lenke ? '#c9b48a' : '#6fcf7f'};line-height:1.45`}>{lenke ? '' : '✓ '}{ok}</span>}
          {lenke && <span style="display:flex;gap:8px;align-items:center"><code style={`${MONO};flex:1;min-width:0;font-size:11px;color:#c9c9c4;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:8px 10px;border-radius:8px;background:#141415;border:1px solid #242426`}>{lenke}</code>
            <button onClick={() => { void navigator.clipboard?.writeText(lenke).then(() => showToast('Lenken er kopiert')); }} style={BTN()}>Kopier</button></span>}
        </div>
      </> : <span style="font-size:13px;color:#a9a9a3;line-height:1.5">{s.familie ? 'Hjemmet er delt med deg via familien.' : 'Bare eieren kan dele hjemmet med flere.'}</span>}
      <span style={`${MONO};font-size:10px;letter-spacing:.12em;color:#8b8b86;margin-top:4px`}>HAR TILGANG{l ? ' · ' + l.length : ''}</span>
      <div style="display:flex;flex-direction:column;border-radius:14px;border:1px solid #242426;overflow:hidden;background:#141415" data-testid="deling">
        {(l ?? []).map((m, i) => (
          <div key={m.epost} style={`display:flex;align-items:center;gap:10px;padding:10px 12px;border-top:1px solid ${i ? '#242426' : 'transparent'}`}>
            <Initial m={m} />
            <span style="display:flex;flex-direction:column;gap:3px;flex:1;min-width:0">
              <span style="font-size:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">{m.navn || m.epost}{m.epost === meg ? <span style="color:#8b8b86"> (deg)</span> : null}</span>
              <span style="display:flex;gap:6px;align-items:center;min-width:0">
                {m.rolle === 'eier' ? <Pille t="EIER" gull /> : m.familie ? <Pille t="FAMILIE" gull /> : <Pille t="MEDLEM" />}
                {m.navn && <span style="font-size:11.5px;color:#8b8b86;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">{m.epost}</span>}
              </span>
            </span>
            {eier && m.rolle !== 'eier' && !m.familie && <button disabled={busy} onClick={() => { if (confirm(`Gjøre ${m.epost} til eier av ${s.navn}? Du blir medlem.`)) void run(() => hjem.nyEier(s.id, m.epost), 'Eierskapet er overført'); }} style={BTN()} class="hj-bred">Gjør til eier</button>}
            {eier && m.rolle !== 'eier' && <button disabled={busy} aria-label={'Fjern ' + m.epost}
              onClick={() => { if (confirm(m.familie ? `${m.epost} har tilgang via familien. Fjerne fra ${s.navn} likevel?` : `Fjerne ${m.epost} fra ${s.navn}?`)) void run(() => hjem.fjernMedlem(s.id, m.epost), 'Fjernet fra hjemmet'); }}
              style={BTN('#4a2420', '#e05a4a')}>Fjern</button>}
            {!eier && m.epost === meg && !m.familie && <button disabled={busy} onClick={() => { if (confirm(`Forlate ${s.navn}? Du mister tilgangen til enhetene der.`)) void run(() => hjem.fjernMedlem(s.id, m.epost), 'Du har forlatt hjemmet', true); }} style={BTN('#4a2420', '#e05a4a')}>Forlat</button>}
          </div>))}
        {l === null && <span style="padding:12px;font-size:12px;color:#8b8b86">Henter …</span>}
      </div>
      <a href={familieUrl()} target={sameOrigin.value ? undefined : '_blank'} rel="noreferrer" data-testid="familie-lenke"
        style="display:flex;align-items:center;gap:12px;padding:12px 14px;border-radius:14px;border:1px solid #3a2e17;background:linear-gradient(135deg,#1c170d,#141415 70%);color:#f2f2ee;text-decoration:none">
        <Svg d={FAMILIE} px={22} c="#f0c46a" />
        <span style="flex:1;display:flex;flex-direction:column;gap:2px"><span style="font-size:13.5px;font-weight:600">Familien har tilgang automatisk</span>
          <span style="font-size:11.5px;color:#a9a9a3;line-height:1.4">Alle i familien din ser alle hjemmene, også nye. Administrer familien på konto-siden.</span></span>
        <span style="color:#f0c46a">{sameOrigin.value ? '›' : '↗'}</span>
      </a>
    </Ark>);
}
