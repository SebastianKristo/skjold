// Skjold-konto-kortet på Hjem (mobil, PC og web-UI): vises når du ikke er logget inn på Skjold-hjem, eller når
// enheten ikke ligger i et hjem ennå.
// Har du konto: «Logg inn» og så «Velg hjem». Er du inne, men enheten ikke i et hjem: «Velg hjem».
// «Ikke nå» skjuler kortet for godt (kan gjøres senere fra Innstillinger → Skjold-hjem).
import { ringStil } from '../ring';
import { signal } from '@preact/signals';
import { useEffect as useEff, useState } from 'preact/hooks';
import { hjem, hjemState, sameOrigin, skyUrl, tofaMangler, vedlikehold } from '../lib/hjem';
import { VedlikeholdBanner } from '../lib/vedlikehold';
import { KONTO_HOPPET, leggIHjem } from './onboard';
import { SkyInn, VelgHjem } from './onboardsky';
import { api } from '../lib/api';
import { deviceName } from '../lib/store';

export function KontoKort() {
  if (hjemState.value === 'ok' || hjemState.value === 'login') sjekkSky();
  const [skjult, setSkjult] = useState(() => { try { return !!localStorage.getItem(KONTO_HOPPET); } catch { return false; } });
  if (vedlikehold.value?.aktiv) return <VedlikeholdBanner v={vedlikehold.value} />;
  if (tofaMangler.value) return (
    <a href={skyUrl() + '/konto?fra=app'} target="_blank" rel="noreferrer" style="display:flex;align-items:center;gap:14px;padding:14px 18px;border-radius:16px;border:1px solid #5a4420;background:linear-gradient(135deg,#1c170d,#141415 70%);color:#f2f2ee;text-decoration:none" data-testid="konto-2fa">
      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#f0c46a" stroke-width="1.7"><path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" /></svg>
      <span style="flex:1;display:flex;flex-direction:column;gap:2px"><b style="font-size:14.5px">Bekreft at det er deg</b><span style="font-size:12.5px;color:#a9a9a3">Skjold-kontoen har totrinnsbekreftelse. Bekreft med passkey, kode eller fra en annen enhet for å styre hjemmefra.</span></span>
      <span style="color:#f0c46a;font-size:20px">›</span>
    </a>);
  const inne = hjemState.value === 'ok';
  if (skjult || (!inne && hjemState.value !== 'login') || (inne ? koblet.value !== false : koblet.value === true)) return null;
  const hopp = () => { try { localStorage.setItem(KONTO_HOPPET, String(Date.now())); } catch { /* privat modus */ } setSkjult(true); };
  const enhet = deviceName.value || 'enheten';
  const knapp = 'height:40px;padding:0 16px;border-radius:20px;font-size:13.5px;font-weight:600;display:flex;align-items:center;white-space:nowrap;flex-shrink:0;cursor:pointer;text-decoration:none';
  return (
    <div class="konto-kort" style="display:flex;align-items:center;gap:16px;padding:16px 18px;border-radius:16px;border:1px solid #5a4420;background:linear-gradient(135deg,#1c170d,#141415 70%);flex-wrap:wrap" data-testid="konto-kort">
      <span style="display:flex;gap:3px;align-items:flex-start;height:22px;flex-shrink:0">{[11, 16, 21, 16, 11].map((h, i) => <i key={i} style={`width:3.6px;height:${h}px;border-radius:2px;background:${i === 2 ? '#d9a441' : '#f2f2ee'}`} />)}</span>
      <span style="display:flex;flex-direction:column;gap:2px;flex:1;min-width:200px">
        <span style="font-size:15px;font-weight:600">{inne ? `Legg ${enhet} i et hjem` : 'Koble til Skjold-kontoen'}</span>
        <span style="font-size:12.5px;color:#a9a9a3;line-height:1.4">{inne
          ? 'Du er logget inn, men enheten ligger ikke i et hjem ennå. Velg et av hjemmene dine, så kan alle med tilgang styre den, også hjemmefra.'
          : 'Logg inn med kontoen du har, og legg enheten i et av hjemmene dine. Har du ikke konto, lager du en på et øyeblikk.'}</span>
      </span>
      <span style="display:flex;align-items:center;gap:10px;flex-shrink:0;margin-left:auto">
        <button onClick={() => åpneArk(inne ? 'hjem' : 'inn')} style={knapp + ';border:none;background:#f0c46a;color:#0b0b0c'} data-testid="konto-kort-knapp">{inne ? 'Velg hjem' : 'Logg inn'}</button>
        {!inne && <a href={skyUrl() + '/konto?velkommen=1&fra=app'} target="_blank" rel="noreferrer" style={knapp + ';border:1px solid #5a4420;background:transparent;color:#f2f2ee'}>Lag konto</a>}
        <button onClick={hopp} aria-label="Ikke nå" style="border:none;background:none;color:#8b8b86;font-size:13px;cursor:pointer;flex-shrink:0">Ikke nå</button>
      </span>
    </div>
  );
}

// ---------- Arket «Legg i et hjem» (fra kortet over og fra Innstillinger) ----------
/** Er denne enheten koblet til Skjold Cloud? null = vet ikke ennå. */
const koblet = signal<boolean | null>(null);
let skySjekket = 0;
function sjekkSky() {
  if (Date.now() - skySjekket < 30000) return;
  skySjekket = Date.now();
  void api.sky().then((s) => { koblet.value = !!s.koblet; }).catch(() => { koblet.value = null; });
}

/** Åpne arket: logg inn først ('inn') eller rett til «Velg hjem» ('hjem'). */
export function åpneArk(steg: 'inn' | 'hjem') {
  leggIHjem.value = { steg, lukk: () => { leggIHjem.value = null; skySjekket = 0; sjekkSky(); } };
}

/** Selve arket. Ligger én gang i appen (pages/desk) og vises når leggIHjem er satt. */
export function LeggIHjemArk() {
  const a = leggIHjem.value;
  useEff(() => {
    if (!a) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') a.lukk(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [!!a]);
  if (!a) return null;
  return (
    <div role="dialog" aria-modal="true" aria-label="Legg i et hjem" onClick={(e) => { if (e.target === e.currentTarget) a.lukk(); }}
      style="position:fixed;inset:0;z-index:200;background:rgba(0,0,0,.62);display:flex;align-items:center;justify-content:center;padding:16px;animation:arkInn .18s ease-out">
      <div class="ark-hjem" style="width:min(480px,100%);height:min(760px,100%);border-radius:24px;overflow:hidden;border:1px solid #2a2a2d;box-shadow:0 30px 80px rgba(0,0,0,.6);display:flex">
        <div style="flex:1;display:flex;min-width:0">{a.steg === 'inn' ? <SkyInn back={a.lukk} /> : <VelgHjem back={() => { leggIHjem.value = { ...a, steg: 'inn' }; }} />}</div>
      </div>
    </div>
  );
}

// ---------- Profilbildet øverst til høyre: Skjold-kontoen (eller «Logg inn») ----------
const kontoInfo = signal<{ navn: string; bilde: string; epost: string } | null>(null);
let hentet = 0;
export function KontoAvatar({ px = 36 }: { px?: number }) {
  const ok = hjemState.value === 'ok';
  useEff(() => {
    if (!ok || Date.now() - hentet < 60000) return;
    hentet = Date.now();
    void hjem.konto().then((k) => { kontoInfo.value = k; }).catch(() => { kontoInfo.value = null; });
  }, [ok]);
  const k = ok ? kontoInfo.value : null;
  const url = (sameOrigin.value ? '' : skyUrl()) + '/konto' + (k ? '' : '?fra=app');
  const tittel = k ? (k.navn ? k.navn + ' · ' : '') + k.epost + ' – Skjold-konto' : tofaMangler.value ? 'Bekreft at det er deg' : 'Logg inn på Skjold-kontoen';
  return (
    <a href={url} target={sameOrigin.value ? undefined : '_blank'} rel="noreferrer" title={tittel} aria-label={tittel} data-testid="konto-avatar"
      style={k ? ringStil(px).ytre + ';text-decoration:none' : `width:${px}px;height:${px}px;border-radius:50%;flex-shrink:0;display:flex;align-items:center;justify-content:center;overflow:hidden;text-decoration:none;border:1px solid #2e2e30;background:#141415;color:#8b8b86`}>
      {k ? <span style={ringStil(px).indre}>{k.bilde ? <img src={k.bilde} alt="" style="width:100%;height:100%;object-fit:cover" />
        : <span style={`width:100%;height:100%;display:flex;align-items:center;justify-content:center;background:linear-gradient(135deg,#f3cf7f,#d9a441);color:#0b0b0c;font-weight:600;font-size:${Math.round(px * 0.4)}px`}>{(k.navn || k.epost || '?')[0]?.toUpperCase()}</span>}</span>
        : <svg width={px * 0.55} height={px * 0.55} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0" /></svg>}
    </a>);
}
