// Konto-siden: passkeys og sikkerhetsnøkler (WebAuthn), påloggede enheter, godkjenning fra en annen enhet og profilbilde.
import { ringStil } from '../ring';
import { useEffect, useRef, useState } from 'preact/hooks';
import { render } from 'preact';
import { kall, S, visMelding, tid, type NyBekreftelse } from './felles';
import { Filter, IK, Kort, Logo, Pille, Prikkmeny, Rad, Status, Tabell, Td, Tr, spor, type Valg } from './ui';

// ---------- WebAuthn ----------
const fraB64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
const tilB64u = (b: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const harWebauthn = () => typeof window !== 'undefined' && !!window.PublicKeyCredential && !!navigator.credentials;

interface OpprettValg { challenge: string; rp: { name: string; id: string }; user: { id: string; name: string; displayName: string }; pubKeyCredParams: PublicKeyCredentialParameters[]; timeout: number; attestation: AttestationConveyancePreference; excludeCredentials: { type: 'public-key'; id: string }[]; authenticatorSelection: AuthenticatorSelectionCriteria }
export async function registrerNokkel(type: 'passkey' | 'nokkel', navn: string) {
  const o = await kall<OpprettValg>('POST', '/api/hjem/konto/passkey/start', { type });
  const c = (await navigator.credentials.create({ publicKey: {
    ...o, challenge: fraB64u(o.challenge), user: { ...o.user, id: fraB64u(o.user.id) },
    excludeCredentials: o.excludeCredentials.map((x) => ({ ...x, id: fraB64u(x.id) })),
  } })) as PublicKeyCredential | null;
  if (!c) throw new Error('avbrutt');
  const r = c.response as AuthenticatorAttestationResponse;
  return kall('POST', '/api/hjem/konto/passkey/registrer', { clientDataJSON: tilB64u(r.clientDataJSON), attestationObject: tilB64u(r.attestationObject), navn });
}
type Tillatte = { rpId: string; allowCredentials: { type: 'public-key'; id: string }[] };
/** Bekreft med passkey. Universelle nøkler (rpId = hoveddomenet) først; eldre nøkler (bare Skjold Cloud) som reserve. */
export async function loggInnMedNokkel() {
  const o = await kall<Tillatte & { challenge: string; timeout: number; userVerification: UserVerificationRequirement; andre?: Tillatte }>('POST', '/api/hjem/konto/passkey/login-start', {});
  const hent = (g: Tillatte) => navigator.credentials.get({ publicKey: { challenge: fraB64u(o.challenge), timeout: o.timeout, userVerification: o.userVerification, rpId: g.rpId, allowCredentials: g.allowCredentials.map((x) => ({ ...x, id: fraB64u(x.id) })) } }) as Promise<PublicKeyCredential | null>;
  let c: PublicKeyCredential | null;
  try { c = await hent(o); } catch (e) { if (!o.andre || (e as Error).name !== 'NotAllowedError') throw e; c = await hent(o.andre); }
  if (!c) throw new Error('avbrutt');
  const r = c.response as AuthenticatorAssertionResponse;
  return kall('POST', '/api/hjem/konto/passkey/login', { id: c.id, clientDataJSON: tilB64u(r.clientDataJSON), authenticatorData: tilB64u(r.authenticatorData), signature: tilB64u(r.signature) });
}
/** «Bekreft at det er deg» før en viktig endring (passord, totrinn, passkeys …). Gir true når økten er bekreftet. */
export function nyBekreftelseDialog(d: NyBekreftelse): Promise<boolean> {
  return new Promise((ferdig) => {
    const rot = document.createElement('div');
    document.body.appendChild(rot);
    const lukk = (ok: boolean) => { render(null, rot); rot.remove(); ferdig(ok); };
    render(<NyBekreftelseVindu d={d} lukk={lukk} />, rot);
  });
}
function NyBekreftelseVindu({ d, lukk }: { d: NyBekreftelse; lukk: (ok: boolean) => void }) {
  const nokkel = d.metoder.includes('passkey') && harWebauthn();
  const [modus, setModus] = useState<'passkey' | 'kode' | 'passord'>(nokkel ? 'passkey' : d.metoder.includes('kode') ? 'kode' : 'passord');
  const [v, setV] = useState(''), [feil, setFeil] = useState(''), [opptatt, setOpptatt] = useState(false);
  useEffect(() => { const tast = (e: KeyboardEvent) => { if (e.key === 'Escape') lukk(false); }; addEventListener('keydown', tast); return () => removeEventListener('keydown', tast); }, []);
  const kjor = async (f: () => Promise<unknown>) => {
    setOpptatt(true); setFeil('');
    try { await f(); lukk(true); } catch (e) { setFeil((e as Error).name === 'NotAllowedError' ? 'Avbrutt – prøv igjen eller velg en annen måte' : (e as Error).message); }
    setOpptatt(false);
  };
  const send = () => void kjor(() => modus === 'kode' ? kall('POST', '/api/hjem/konto/2fa/bekreft', { kode: v.trim() }, false) : kall('POST', '/api/hjem/konto/bekreft/passord', { passord: v }, false));
  const andre = (['passkey', 'kode', 'passord'] as const).filter((x) => x !== modus && d.metoder.includes(x) && (x !== 'passkey' || harWebauthn()));
  const navn = { passkey: 'Bruk passkey', kode: 'Bruk kode', passord: 'Bruk passord' };
  return (
    <div class="k-spor-bak" onClick={(e) => { if (e.target === e.currentTarget) lukk(false); }}>
      <form class="k-spor" role="dialog" aria-modal="true" aria-label="Bekreft at det er deg" onSubmit={(e) => { e.preventDefault(); if (modus === 'passkey') void kjor(loggInnMedNokkel); else send(); }}>
        <b class="k-spor-t">Bekreft at det er deg</b>
        <span class="k-spor-l">{d.melding || 'Bekreft før du endrer dette.'} Du slipper å bekrefte igjen de neste ti minuttene.</span>
        {modus === 'kode' && <input class="k-felt" value={v} onInput={(e) => setV(e.currentTarget.value)} autoFocus inputMode="numeric" autocomplete="one-time-code" placeholder="Kode fra kodeappen eller en reservekode" />}
        {modus === 'passord' && <input class="k-felt" type="password" value={v} onInput={(e) => setV(e.currentTarget.value)} autoFocus autocomplete="current-password" placeholder="Passordet ditt" />}
        {feil && <span style="color:var(--rod2);font-size:13px">ⓘ {feil}</span>}
        {andre.length > 0 && <span style="display:flex;gap:8px;flex-wrap:wrap">{andre.map((x) => <button key={x} type="button" class="k-knapp liten" onClick={() => { setModus(x); setV(''); setFeil(''); }}>{navn[x]}</button>)}</span>}
        <div class="k-spor-k">
          <button type="button" class="k-knapp" onClick={() => lukk(false)}>Avbryt</button>
          <button type="submit" class="k-knapp gull" disabled={opptatt || (modus !== 'passkey' && !v.trim())}>{opptatt ? 'Sjekker …' : modus === 'passkey' ? 'Bruk passkey' : 'Bekreft'}</button>
        </div>
      </form>
    </div>);
}
const webauthnFeil = (e: unknown) => { const n = (e as Error).name; return n === 'NotAllowedError' ? 'Avbrutt eller tidsavbrudd' : n === 'InvalidStateError' ? 'Denne nøkkelen er allerede lagt til' : (e as Error).message; };

/** «Godkjenn fra en annen enhet»: viser et tall som skal trykkes på den andre enheten. */
export function GodkjennHer({ ferdig, avbryt }: { ferdig: () => void; avbryt: () => void }) {
  const [f, setF] = useState<{ rid: string; tall: number; trykk?: boolean } | null>(null), [status, setStatus] = useState('starter');
  useEffect(() => {
    let slutt = false, id = 0;
    void kall<{ rid: string; tall: number; trykk?: boolean }>('POST', '/api/hjem/konto/godkjenn/start', {}).then((r) => {
      setF(r); setStatus('venter');
      const poll = async () => {
        if (slutt) return;
        try {
          const s = await kall<{ status: string }>('GET', '/api/hjem/konto/godkjenn/status?rid=' + r.rid);
          if (s.status === 'godkjent') { ferdig(); return; }
          if (s.status !== 'venter') { setStatus(s.status); return; }
        } catch { /* prøv igjen */ }
        id = window.setTimeout(() => void poll(), 2000);
      };
      void poll();
    }).catch((e) => { setStatus('feil'); visMelding((e as Error).message); });
    return () => { slutt = true; clearTimeout(id); };
  }, []);
  return (
    <div class="inn" style="display:flex;flex-direction:column;align-items:center;gap:12px;width:100%">
      {status === 'venter' && f && <>
        <span style={S.liten}>{f.trykk ? 'Åpne Skjold Musikk og godkjenn innloggingen. Bruker du en annen Skjold-app, velger du tallet under.' : 'Åpne Skjold Musikk eller kontosiden på en innlogget enhet og velg dette tallet:'}</span>
        <span class="mono" style="font-size:64px;font-weight:500;color:var(--gull);line-height:1">{f.tall}</span>
        <span style="display:flex;align-items:center;gap:8px;font-size:13px;color:var(--demp)"><i class="puls" />Venter på godkjenning …</span>
      </>}
      {status === 'avvist' && <span style="color:#ff9a8a">Innloggingen ble avvist på den andre enheten.</span>}
      {status === 'utlopt' && <span style="color:#ff9a8a">Forespørselen gikk ut. Prøv igjen.</span>}
      <button onClick={avbryt} class="k-knapp">Tilbake</button>
    </div>);
}

interface Ventende { rid: string; navn: string; sted: string; t: number; valg: number[] }
/** Innlogget enhet: «Er det deg som logger inn?» – trykk riktig tall. */
export function GodkjennVarsel() {
  const [l, setL] = useState<Ventende[]>([]);
  useEffect(() => {
    let id = 0;
    const poll = async () => { try { setL(await kall<Ventende[]>('GET', '/api/hjem/konto/godkjenn/ventende')); } catch { /* */ } id = window.setTimeout(() => void poll(), document.hidden ? 15000 : 4000); };
    void poll(); return () => clearTimeout(id);
  }, []);
  const f = l[0];
  if (!f) return null;
  const svar = async (s: number | 'avvis') => {
    try { const r = await kall<{ status: string }>('POST', '/api/hjem/konto/godkjenn/' + f.rid, { svar: s }); visMelding(r.status === 'godkjent' ? 'Innloggingen er godkjent' : 'Innloggingen ble avvist'); } catch (e) { visMelding((e as Error).message); }
    setL(l.slice(1));
  };
  return (
    <div style="position:fixed;inset:0;background:rgba(0,0,0,.6);backdrop-filter:blur(6px);z-index:30;display:flex;align-items:center;justify-content:center;padding:20px">
      <div class="inn" style={S.kort + ';max-width:400px;width:100%;align-items:center;text-align:center;padding:30px'}>
        <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="var(--gull)" stroke-width="1.6"><path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" /></svg>
        <h2 style="margin:0;font-size:21px">Prøver du å logge inn?</h2>
        <span style={S.liten}>{f.navn}{f.sted ? ' · ' + f.sted : ''} · {tid(f.t)}</span>
        <span style="font-size:14px">Trykk tallet som vises på den andre enheten.</span>
        <div style="display:flex;gap:12px">{f.valg.map((x) => <button key={x} onClick={() => void svar(x)} class="mono" style="width:76px;height:76px;border-radius:38px;border:1px solid var(--kant);background:#1b1b1c;font-size:26px;cursor:pointer">{x}</button>)}</div>
        <button onClick={() => void svar('avvis')} class="k-knapp fare">Nei, det er ikke meg</button>
      </div>
    </div>);
}

/** Navn på en ny passkey ut fra enheten: «iPhone», «Mac», «Android» … */
function enhetForPasskey() {
  const ua = navigator.userAgent;
  const ipad = /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  return /iPhone/.test(ua) ? 'iPhone' : ipad ? 'iPad' : /Android/.test(ua) ? 'Android' : /Mac OS X/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : 'Passkey';
}

export interface Nokkel { id: string; navn: string; type: 'passkey' | 'nokkel'; opprettet: number; sist: number | null; rpId?: string | null }
/**
 * Raden «Universell passkey» i Sikkerhet. Nøklene ligger i «⋯»-menyen (fjern én, eller legg til en sikkerhetsnøkkel).
 * `rot`: rpId-en for universelle passkeys (f.eks. skjold-lab.com), eller null når Cloud ikke ligger under hoveddomenet.
 */
export function PasskeyRad({ liste, last, rot }: { liste: Nokkel[]; last: () => void; rot?: string | null }) {
  const [opptatt, setOpptatt] = useState(false);
  const legg = async (type: 'passkey' | 'nokkel') => {
    // Passkey: rett til systemets passkey-vindu, som andre steder. Navnet blir enheten (f.eks. «iPhone»).
    // Sikkerhetsnøkkel: spør om navn, så du kan skille flere YubiKey-er.
    const navn = type === 'nokkel'
      ? await spor({ tittel: 'Ny sikkerhetsnøkkel', tekst: 'Gi nøkkelen et navn, så du kjenner den igjen.', verdi: 'Sikkerhetsnøkkel', plass: 'F.eks. YubiKey', knapp: 'Fortsett' })
      : enhetForPasskey();
    if (navn === null) return;
    setOpptatt(true);
    try { await registrerNokkel(type, navn); visMelding(type === 'nokkel' ? 'Sikkerhetsnøkkelen er lagt til' : 'Passkeyen er lagt til'); last(); } catch (e) { visMelding(webauthnFeil(e)); }
    setOpptatt(false);
  };
  const fjern = (n: Nokkel) => { if (confirm('Fjerne «' + n.navn + '»?')) void kall('DELETE', '/api/hjem/konto/passkey/' + encodeURIComponent(n.id)).then(() => { visMelding('Fjernet'); last(); }).catch((e) => visMelding((e as Error).message)); };
  const universell = (n: Nokkel) => !!rot && n.rpId === rot;
  const harUniversell = liste.some((n) => n.type === 'passkey' && universell(n));
  const kan = harWebauthn();
  const linje = liste.length
    ? liste.length + (liste.length === 1 ? ' nøkkel' : ' nøkler') + ' · ' + liste.map((n) => n.navn).join(', ')
    : kan ? 'Fingeren, ansiktet eller en YubiKey i stedet for kode' : 'Denne nettleseren støtter ikke passkeys';
  const valg: Valg[] = [
    ...(liste.length ? [{ tekst: 'Nøklene dine', overskrift: true }] : []),
    ...liste.map((n) => ({ tekst: `Fjern «${n.navn}»${rot && !universell(n) ? ' (bare Cloud)' : ''}`, fare: true, gjor: () => fjern(n) })),
    { tekst: 'Legg til', overskrift: true },
    { tekst: 'Legg til passkey', gjor: () => void legg('passkey'), av: !kan || opptatt },
    { tekst: 'Legg til sikkerhetsnøkkel', gjor: () => void legg('nokkel'), av: !kan || opptatt },
  ];
  return (
    <Rad ikon={<Logo d={IK.nokkel} tone={liste.length ? 'gull' : 'demp'} />} tittel={rot ? 'Universell passkey' : 'Passkeys og sikkerhetsnøkler'} status={<Status pa={liste.length > 0} />}
      hjelp={rot ? 'En universell passkey virker i hele Skjold: på Skjold Cloud og med «Logg inn med Skjold» i Drive, Bilder, Media, Musikk og de andre tjenestene. Du trenger bare én. Teller som totrinnsbekreftelse.' : 'Bekreft med fingeren, ansiktet eller en fysisk nøkkel i stedet for en kode. Teller som totrinnsbekreftelse.'}
      linje={linje}>
      {kan && (!liste.length || (rot && !harUniversell))
        ? <button disabled={opptatt} class={'k-knapp' + (liste.length ? '' : ' gull')} onClick={() => void legg('passkey')}>{rot && !harUniversell ? 'Lag universell' : 'Lag passkey'}</button>
        : null}
      <Prikkmeny valg={valg} tittel="Nøkler" />
    </Rad>);
}

/** Kort etikett for hvordan økten ble bekreftet. Hele teksten ligger i title. */
function kortMetode(m: string | null) {
  if (!m) return 'INNLOGGET';
  if (/passkey/i.test(m)) return 'PASSKEY';
  if (/annen enhet/i.test(m)) return 'ANNEN ENHET';
  if (/^invitasjon/i.test(m)) return 'INVITASJON';
  return m.toUpperCase();
}
interface Okt { sid: string; navn: string; sted: string; opprettet: number; sist: number; bekreftet: boolean; metode: string | null; denne: boolean }
/** Påloggede enheter som tabell: «Logg ut» per rad og «Logg ut overalt» i hodet. */
export function Okter() {
  const [l, setL] = useState<Okt[] | null>(null);
  const last = () => void kall<Okt[]>('GET', '/api/hjem/konto/okter').then(setL).catch(() => setL([]));
  useEffect(last, []);
  const ikon = (n: string) => /iPhone|Android|Skjold-appen/.test(n) ? IK.telefon : IK.skjerm;
  const overalt = () => { if (confirm('Logge ut på alle enheter, også denne? Alle må logge inn igjen og bekrefte når totrinnsbekreftelse er på.')) void kall('POST', '/api/hjem/konto/logg-ut-overalt', {}).then(() => { visMelding('Logget ut overalt'); setTimeout(() => location.reload(), 900); }); };
  return (
    <Kort tittel="Påloggede enheter" antall={l?.length} hjelp="Nettlesere og telefoner som er logget inn på Skjold-kontoen. Kjenner du ikke igjen en, logg den ut."
      handl={<button class="k-knapp fare liten" onClick={overalt}>Logg ut overalt</button>}>
      <Tabell kol={['Enhet', 'Sist aktiv', 'Bekreftet', '']} mal="minmax(0,2fr) 130px minmax(0,1fr) auto" tom={l === null ? 'Henter …' : 'Ingen påloggede enheter.'}>
        {(l || []).map((o) => <Tr key={o.sid}>
          <Td kl="hoved"><Logo d={ikon(o.navn)} tone={o.denne ? 'gronn' : 'demp'} /><span class="k-navn"><b>{o.navn}</b><span>{o.sted || (o.denne ? 'Denne enheten' : '–')}</span></span></Td>
          <Td e="Sist aktiv" kl="demp">{tid(o.sist)}</Td>
          <Td e="Bekreftet">{o.bekreftet ? <Pille tone="gronn" title={o.metode ? 'Bekreftet med ' + o.metode : 'Innlogget'}>{kortMetode(o.metode)}</Pille> : <Pille tone="gull">IKKE BEKREFTET</Pille>}</Td>
          <Td kl="slutt">{o.denne ? <Pille tone="gronn">DENNE</Pille> : <button class="k-knapp liten" onClick={() => void kall('DELETE', '/api/hjem/konto/okter/' + o.sid).then(() => { visMelding('Logget ut'); last(); })}>Logg ut</button>}</Td>
        </Tr>)}
      </Tabell>
    </Kort>);
}

// ---------- profilbilde ----------
/** Profilbildet, med Skjold-ringen rundt (ring=false for små lister der den blir for tett). */
export function Avatar({ bilde, navn, px = 36, ring = true }: { bilde?: string; navn: string; px?: number; ring?: boolean }) {
  const innhold = bilde ? <img src={bilde} alt="" style="width:100%;height:100%;object-fit:cover;display:block" />
    : <span style={`width:100%;height:100%;background:linear-gradient(135deg,#f3cf7f,#d9a441);color:#0b0b0c;display:flex;align-items:center;justify-content:center;font-weight:600;font-size:${Math.round(px * 0.4)}px`}>{(navn || '?')[0]?.toUpperCase()}</span>;
  if (!ring) return <span style={`width:${px}px;height:${px}px;border-radius:50%;overflow:hidden;flex-shrink:0;display:flex`}>{innhold}</span>;
  const r = ringStil(px);
  return <span style={r.ytre}><span style={r.indre}>{innhold}</span></span>;
}

/** Velg utsnitt: dra bildet under sirkelen, zoom med hjulet/klypa eller glidebryteren. Gir et 256 px JPEG-data-URL. */
export function BildeKutt({ fil, ferdig, avbryt }: { fil: File; ferdig: (dataUrl: string) => void; avbryt: () => void }) {
  const V = 300, R = 130;   // visningens størrelse og sirkelens radius
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [z, setZ] = useState(1), [pos, setPos] = useState({ x: 0, y: 0 });
  const drag = useRef<{ x: number; y: number; px: number; py: number } | null>(null), pekere = useRef(new Map<number, { x: number; y: number }>()), klyp = useRef(0);
  useEffect(() => {
    const u = URL.createObjectURL(fil), i = new Image();
    i.onload = () => setImg(i); i.onerror = () => { visMelding('Kunne ikke lese bildet'); avbryt(); };
    i.src = u; return () => URL.revokeObjectURL(u);
  }, [fil]);
  if (!img) return null;
  const grunn = (2 * R) / Math.min(img.width, img.height);   // minste skala som fyller sirkelen
  const sk = grunn * z, w = img.width * sk, h = img.height * sk;
  const klem = (p: { x: number; y: number }, s = sk) => { const mx = Math.max(0, (img.width * s) / 2 - R), my = Math.max(0, (img.height * s) / 2 - R); return { x: Math.min(mx, Math.max(-mx, p.x)), y: Math.min(my, Math.max(-my, p.y)) }; };
  const zoom = (nz: number) => { const zz = Math.min(5, Math.max(1, nz)); setZ(zz); setPos((p) => klem({ x: (p.x * zz) / z, y: (p.y * zz) / z }, grunn * zz)); };
  const lagre = () => {
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const g = c.getContext('2d')!, k = 256 / (2 * R);
    g.fillStyle = '#141415'; g.fillRect(0, 0, 256, 256);
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, (V / 2 + pos.x - w / 2 - (V / 2 - R)) * k, (V / 2 + pos.y - h / 2 - (V / 2 - R)) * k, w * k, h * k);
    let q = 0.86, u = c.toDataURL('image/jpeg', q);
    while (u.length > 88000 && q > 0.4) { q -= 0.1; u = c.toDataURL('image/jpeg', q); }
    ferdig(u);
  };
  return (
    <div style="position:fixed;inset:0;background:rgba(0,0,0,.7);backdrop-filter:blur(6px);z-index:30;display:flex;align-items:center;justify-content:center;padding:20px">
      <div class="inn" style={S.kort + ';align-items:center;max-width:380px;width:100%'}>
        <b style="font-size:17px">Velg utsnitt</b>
        <span style={S.liten}>Dra for å flytte, zoom med hjulet eller to fingre.</span>
        <div style={`position:relative;width:${V}px;height:${V}px;overflow:hidden;border-radius:16px;background:#0b0b0c;touch-action:none;cursor:grab;max-width:100%`}
          onWheel={(e) => { e.preventDefault(); zoom(z * (e.deltaY < 0 ? 1.08 : 1 / 1.08)); }}
          onPointerDown={(e) => { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); pekere.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); drag.current = { x: e.clientX, y: e.clientY, px: pos.x, py: pos.y }; klyp.current = 0; }}
          onPointerMove={(e) => {
            if (!pekere.current.has(e.pointerId)) return;
            pekere.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
            const p = [...pekere.current.values()];
            if (p.length === 2 && p[0] && p[1]) { const d = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y); if (klyp.current) zoom(z * (d / klyp.current)); klyp.current = d; return; }
            if (drag.current) setPos(klem({ x: drag.current.px + e.clientX - drag.current.x, y: drag.current.py + e.clientY - drag.current.y }));
          }}
          onPointerUp={(e) => { pekere.current.delete(e.pointerId); drag.current = null; klyp.current = 0; }}>
          <img src={img.src} alt="" draggable={false} style={`position:absolute;left:${V / 2 + pos.x - w / 2}px;top:${V / 2 + pos.y - h / 2}px;width:${w}px;height:${h}px;max-width:none;user-select:none;pointer-events:none`} />
          <svg width={V} height={V} style="position:absolute;inset:0;pointer-events:none"><defs><mask id="hull"><rect width={V} height={V} fill="#fff" /><circle cx={V / 2} cy={V / 2} r={R} fill="#000" /></mask></defs>
            <rect width={V} height={V} fill="rgba(11,11,12,.62)" mask="url(#hull)" /><circle cx={V / 2} cy={V / 2} r={R} fill="none" stroke="#f0c46a" stroke-width="2" /></svg>
        </div>
        <input type="range" min="1" max="5" step="0.01" value={z} onInput={(e) => zoom(Number(e.currentTarget.value))} style="width:100%;accent-color:var(--gull)" aria-label="Zoom" />
        <div style="display:flex;gap:8px"><button onClick={avbryt} class="k-knapp">Avbryt</button><button onClick={lagre} class="k-knapp gull">Bruk bildet</button></div>
      </div>
    </div>);
}

const AKT_NAVN: Record<string, string> = {
  innlogging: 'Ny innlogging', bekreftet: 'Bekreftet at det var deg', bekreft_feil: 'Feil kode eller avvist nøkkel', profil: 'Profilen ble endret',
  kodeapp_pa: 'Kodeappen ble slått på', kodeapp_av: 'Kodeappen ble slått av', nye_reservekoder: 'Nye reservekoder', passkey_ny: 'Ny passkey',
  passkey_fjernet: 'Passkey fjernet', godkjenning: 'Innlogging godkjent fra en annen enhet', utlogget: 'En enhet ble logget ut', logg_ut_overalt: 'Logget ut overalt',
  hjem_nytt: 'Nytt hjem', hjem_endret: 'Hjemmet ble endret', hjem_slettet: 'Hjem slettet', deling: 'Deling endret', eier_overfort: 'Eierskap overført',
  koblingskode: 'Koblingskode laget', enhet_koblet: 'Ny enhet koblet til', enhet_fjernet: 'Enhet fjernet', som_start: 'Skjold Lab-støtte logget inn som deg',
  som_handling: 'Skjold Lab-støtte gjorde en endring', som_slutt: 'Skjold Lab-støtte logget ut', sperret_forsok: 'Forsøk på å logge inn på sperret konto'
};
type AktFilter = 'alle' | 'inn' | 'sikkerhet' | 'hjem' | 'lab';
const AKT_GRUPPE: Record<string, AktFilter> = {
  innlogging: 'inn', bekreftet: 'inn', bekreft_feil: 'sikkerhet', godkjenning: 'inn', utlogget: 'inn', logg_ut_overalt: 'sikkerhet', sperret_forsok: 'sikkerhet',
  kodeapp_pa: 'sikkerhet', kodeapp_av: 'sikkerhet', nye_reservekoder: 'sikkerhet', passkey_ny: 'sikkerhet', passkey_fjernet: 'sikkerhet', profil: 'sikkerhet',
  hjem_nytt: 'hjem', hjem_endret: 'hjem', hjem_slettet: 'hjem', deling: 'hjem', eier_overfort: 'hjem', koblingskode: 'hjem', enhet_koblet: 'hjem', enhet_fjernet: 'hjem'
};
/** Kontoens aktivitet: innlogginger, sikkerhet, hjem og alt Skjold Lab har gjort på kontoen. Med filter. */
export function Aktivitet() {
  const [l, setL] = useState<{ t: number; type: string; tekst: string; by: string; land: string; skjoldLab: boolean }[] | null>(null);
  const [f, setF] = useState<AktFilter>('alle'), [alle, setAlle] = useState(false);
  useEffect(() => { void kall<typeof l>('GET', '/api/hjem/konto/aktivitet').then(setL).catch(() => setL([])); }, []);
  const passer = (h: NonNullable<typeof l>[number]) => f === 'alle' || (f === 'lab' ? h.skjoldLab || h.type.startsWith('admin_') || h.type.startsWith('som_') : AKT_GRUPPE[h.type] === f);
  const vis = (l || []).filter(passer);
  return (
    <Kort tittel="Nylig aktivitet" hjelp="Innlogginger, sikkerhetsendringer og hjem. Står det «Skjold Lab», var det støtte som hjalp deg.">
      <Filter valg={[['alle', 'Alle'], ['inn', 'Innlogging'], ['sikkerhet', 'Sikkerhet'], ['hjem', 'Hjem'], ['lab', 'Skjold Lab']]} verdi={f} endre={(v) => { setF(v); setAlle(false); }} />
      <div style="margin-top:8px">
        {(alle ? vis : vis.slice(0, 8)).map((h, i) => <Rad key={i}
          tittel={AKT_NAVN[h.type] || (h.type.startsWith('admin_') ? 'Skjold Lab: ' + h.type.slice(6).replace(/_/g, ' ') : h.type)}
          status={h.skjoldLab ? <Pille tone="gull">SKJOLD LAB</Pille> : undefined}
          linje={[tid(h.t), h.tekst, [h.by, h.land].filter(Boolean).join(', ')].filter(Boolean).join(' · ')} />)}
      </div>
      {l === null && <span class="k-tom">Henter …</span>}
      {l && !vis.length && <span class="k-tom">Ingen aktivitet{f === 'alle' ? ' ennå' : ' her'}.</span>}
      {vis.length > 8 && <button class="k-knapp tekst" style="align-self:flex-start;margin-top:6px" onClick={() => setAlle(!alle)}>{alle ? 'Vis færre' : `Vis alle (${vis.length})`}</button>}
    </Kort>);
}
