// Skjold Touch: «Koble til Skjold Musikk» med adresse og innlogging (skjermtastaturet), og raden i Innstillinger.
// Vanligvis trengs ikke dette: enheten finner Musikk selv via Skjold Cloud eller innloggingen fra Skjold-appen.
import { signal } from '@preact/signals';
import { useEffect, useState } from 'preact/hooks';
import { glemMusikk, hentMusikkStatus, kobleTilMusikk, MUSIKK_LOGO, muStatus } from '../lib/musikk';
import { Keyboard, MONO, TekstFelt, useTekst } from './ui';

export const muKobleOpen = signal(false);

type Felt = 'url' | 'bruker' | 'pass' | 'kode';

export function MusikkKobleTil() {
  const url = useTekst(120, muStatus.value?.url || ''), bruker = useTekst(60), pass = useTekst(120), kode = useTekst(10);
  const [felt, setFelt] = useState<Felt>('url'), [tofaktor, setTofaktor] = useState(false);
  const [opptatt, setOpptatt] = useState(false), [feil, setFeil] = useState('');
  const t = { url, bruker, pass, kode }[felt];
  const send = async () => {
    if (!url.v.trim()) { setFelt('url'); setFeil('Skriv inn adressen, for eksempel 192.168.1.20 eller musikk.eksempel.no'); return; }
    if (!pass.v) { setFelt('pass'); setFeil('Skriv inn passordet'); return; }
    setOpptatt(true); setFeil('');
    try {
      const r = await kobleTilMusikk(url.v.trim(), bruker.v.trim(), pass.v, kode.v.trim());
      if (r === 'tofaktor') { setTofaktor(true); setFelt('kode'); setFeil('Skriv inn koden fra appen din'); }
      else muKobleOpen.value = false;
    } catch (e) { setFeil(e instanceof Error ? e.message : String(e)); }
    setOpptatt(false);
  };
  const neste = () => { const rekke: Felt[] = ['url', 'bruker', 'pass', ...(tofaktor ? ['kode' as Felt] : [])]; const i = rekke.indexOf(felt); if (i < rekke.length - 1) setFelt(rekke[i + 1]!); else void send(); };
  const rad = (f: Felt, navn: string, tom: string, d: string) => (
    <button class="flat" onClick={() => setFelt(f)} aria-label={navn} style={`height:46px;border-radius:12px;border:1px solid ${felt === f ? '#d9a441' : '#2e2e30'};background:#141415;display:flex;align-items:center;gap:10px;padding:0 14px;text-align:left;min-width:0`}>
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke={felt === f ? '#d9a441' : '#8b8b86'} stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0"><path d={d} /></svg>
      <span style={`font-family:${MONO};font-size:10px;letter-spacing:.12em;color:#8b8b86;width:86px;flex-shrink:0`}>{navn}</span>
      <TekstFelt t={{ url, bruker, pass, kode }[f]} skjul={f === 'pass'} tom={tom} size={15} />
    </button>
  );
  return (
    <div class="inn" style="position:absolute;inset:52px 0 0 0;z-index:7;background:#0b0b0c;display:flex;flex-direction:column">
      <div style="flex:1;min-height:0;display:flex;flex-direction:column;gap:8px;padding:10px 14px;overflow:hidden">
        <div style="display:flex;align-items:center;gap:12px;flex-shrink:0">
          <img src={MUSIKK_LOGO} alt="" width={36} height={36} style="border-radius:9px" />
          <span style="display:flex;flex-direction:column;flex:1;min-width:0"><span style="font-size:17px;font-weight:600">Koble til Skjold Musikk</span>
            <span style={`font-size:12px;color:${feil ? '#ff8a7a' : '#8b8b86'};white-space:nowrap;overflow:hidden;text-overflow:ellipsis`}>{feil || 'Adressen til serveren og innloggingen din. Passordet lagres ikke på enheten.'}</span></span>
          <button onClick={() => { muKobleOpen.value = false; }} style="height:44px;padding:0 16px;border-radius:22px;border:1px solid #2e2e30;background:#161617;font-size:13px;font-weight:600;flex-shrink:0">Avbryt</button>
          <button disabled={opptatt} onClick={() => void send()} style={`height:44px;padding:0 18px;border-radius:22px;border:none;background:#d9a441;color:#0b0b0c;font-size:13px;font-weight:600;flex-shrink:0;opacity:${opptatt ? 0.6 : 1}`}>{opptatt ? 'Kobler til …' : 'Koble til'}</button>
        </div>
        <div style={`display:grid;grid-template-columns:${tofaktor ? '1fr 1fr' : '1fr'};gap:8px;flex-shrink:0`}>
          {rad('url', 'ADRESSE', 'musikk.eksempel.no', 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3z')}
          {tofaktor && rad('kode', 'KODE', '6 siffer fra appen', 'M5 11h14v9H5zM8 11V7a4 4 0 0 1 8 0v4')}
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;flex-shrink:0">
          {rad('bruker', 'BRUKER', 'Brukernavn', 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0')}
          {rad('pass', 'PASSORD', 'Passord', 'M5 11h14v9H5zM8 11V7a4 4 0 0 1 8 0v4')}
        </div>
      </div>
      <Keyboard enter={felt === 'kode' || (felt === 'pass' && !tofaktor) ? 'Koble til' : 'Neste'} onKey={t.inn} onBack={t.slett} onFlytt={t.flytt} onEnter={neste} pw={felt === 'pass'} />
    </div>
  );
}

/** Teksten under «Skjold Musikk» i Innstillinger. */
export function musikkHint(): string {
  const m = muStatus.value;
  if (!m) return 'Sjekker …';
  if (m.available === false) return 'Krever oppdatering av enheten';
  if (m.koblet) return (m.kilde === 'skjold-cloud' ? 'Funnet via Skjold Cloud' : 'Koblet til') + (m.bruker ? ' som ' + m.bruker : '') + (m.url ? ' · ' + m.url.replace(/^https?:\/\//, '') : '');
  return m.feil || 'Ikke funnet. Koble til med adresse og innlogging, eller legg enheten i et hjem i Skjold Cloud';
}
/** Knappene i Innstillinger: «Let nå», «Koble til» eller «Glem». */
export function MusikkKnapper() {
  useEffect(() => { void hentMusikkStatus(); }, []);
  const m = muStatus.value;
  const k = 'height:34px;padding:0 14px;border-radius:9px;border:none;font-size:12px;font-weight:600;white-space:nowrap';
  return (
    <div style="display:flex;gap:4px;padding:3px;border-radius:12px;background:#0f0f10;border:1px solid #242426;align-items:center;flex-shrink:0">
      {!m?.koblet && <button onClick={() => void hentMusikkStatus(true)} style={k + ';background:transparent;color:#f2f2ee'}>Let nå</button>}
      {m?.manuell ? <button onClick={() => void glemMusikk()} style={k + ';background:#2a2a2c;color:#f2f2ee'}>Glem</button>
        : !m?.koblet && <button onClick={() => { muKobleOpen.value = true; }} style={k + ';background:#d9a441;color:#0b0b0c'}>Koble til</button>}
      {m?.koblet && !m.manuell && <img src={MUSIKK_LOGO} alt="" width={28} height={28} style="border-radius:7px;margin:0 3px" />}
    </div>
  );
}
