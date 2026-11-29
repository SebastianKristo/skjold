// «Lyrion-spillere» i «Spill på»-arket: velg en Squeezebox (eller en annen ren Lyrion-spiller), så spilles
// Navidrome, YouTube Music, radio, podkaster og NRK der (lib/lytarget.ts). Spill/pause og volum per spiller.
import { useEffect, useState } from 'preact/hooks';
import { lms, type LmsSpiller, type LmsStatus } from '../lib/lms';
import { lyMaal, lyrionSpillere, velgLyMaal } from '../lib/lytarget';
import { showToast, status } from '../lib/store';
import type { Room } from './phone';

const A = '#d9a441';

export function LyrionMaalRows({ rooms }: { rooms: Room[] }) {
  const [spillere, setSpillere] = useState<LmsSpiller[]>([]);
  const [st, setSt] = useState<Record<string, LmsStatus>>({});
  const [feil, setFeil] = useState('');
  const lyrion = !!status.value?.lyrion;
  const skjold = [status.value?.lyrion_player, ...rooms.map((r) => r.st?.lyrion_player)].filter((x): x is string => !!x);
  const nøkkel = skjold.slice().sort().join(',');

  useEffect(() => {
    if (!lyrion) return undefined;
    let levende = true;
    const hent = async () => {
      try {
        const ps = await lyrionSpillere(skjold);
        const s: Record<string, LmsStatus> = {};
        await Promise.all(ps.map(async (p) => { try { s[p.playerid] = await lms<LmsStatus>(p.playerid, ['status', '-', 1]); } catch { /* spilleren svarer ikke */ } }));
        if (levende) { setSpillere(ps); setSt(s); setFeil(''); }
      } catch (e) { if (levende) setFeil(e instanceof Error ? e.message : String(e)); }
    };
    void hent();
    const t = window.setInterval(() => { if (!document.hidden) void hent(); }, 4000);
    return () => { levende = false; clearInterval(t); };
  }, [lyrion, nøkkel]);

  if (!lyrion || (!spillere.length && !feil)) return null;
  const maal = lyMaal.value;
  const kmd = async (id: string, cmd: (string | number)[], neste: LmsStatus) => {
    setSt((s) => ({ ...s, [id]: { ...s[id], ...neste } }));
    try { await lms(id, cmd); } catch (e) { showToast(e instanceof Error ? e.message : String(e)); }
  };
  return (
    <div style="display:flex;flex-direction:column;gap:6px">
      <div style="display:flex;justify-content:space-between;align-items:baseline;gap:8px">
        <span style="font-size:12px;letter-spacing:.06em;color:#8b8b86">LYRION-SPILLERE</span>
        {maal && <button onClick={() => velgLyMaal(null)} style="border:none;background:none;color:#f0c46a;font-size:12px;cursor:pointer;padding:0">Spill på Skjold igjen</button>}
      </div>
      {feil && <span style="font-size:12px;color:#8b8b86">{feil}</span>}
      {spillere.map((p) => {
        const s = st[p.playerid] ?? {}, valgt = maal?.id === p.playerid, spiller = s.mode === 'play';
        const v = Number(s['mixer volume'] ?? 0), av = !p.connected;
        return (
          <div key={p.playerid} style={`display:grid;grid-template-columns:minmax(0,1fr) 34px 26px;gap:10px;align-items:center;padding:8px 10px;border-radius:12px;background:#141415;border:1px solid ${valgt ? '#5a4420' : '#242426'}`}>
            <div style="display:flex;flex-direction:column;gap:4px;min-width:0">
              <button onClick={() => velgLyMaal(valgt ? null : { id: p.playerid, name: p.name })} style="border:none;background:none;padding:0;cursor:pointer;text-align:left;display:flex;justify-content:space-between;gap:8px;align-items:baseline;min-width:0">
                <span style={`flex:1 1 auto;min-width:0;font-size:14px;color:${valgt ? '#f2f2ee' : '#c9c9c4'};white-space:nowrap;overflow:hidden;text-overflow:ellipsis`}>{p.name}</span>
                <span style="flex-shrink:0;font-size:11px;color:#8b8b86;white-space:nowrap">{av ? 'Frakoblet' : valgt ? 'Spiller herfra' : spiller ? (s.current_title || 'Spiller') : p.modelname || 'Lyrion'}</span>
              </button>
              <input type="range" min={0} max={100} value={v} disabled={av} onChange={(e) => void kmd(p.playerid, ['mixer', 'volume', +e.currentTarget.value], { 'mixer volume': +e.currentTarget.value })} style="width:100%;accent-color:#d9a441;height:20px" aria-label={'Volum ' + p.name} />
            </div>
            <button disabled={av} onClick={() => void kmd(p.playerid, spiller ? ['pause', 1] : ['play'], { mode: spiller ? 'pause' : 'play' })} aria-label={spiller ? 'Pause' : 'Spill'} style="width:34px;height:34px;border-radius:50%;border:1px solid #2e2e30;background:#1b1b1c;color:#f2f2ee;cursor:pointer;padding:0;display:flex;align-items:center;justify-content:center">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">{spiller ? <path d="M6 4h4v16H6zM14 4h4v16h-4z" /> : <path d="M7 4l13 8-13 8z" />}</svg>
            </button>
            <button onClick={() => velgLyMaal(valgt ? null : { id: p.playerid, name: p.name })} aria-label={'Spill på ' + p.name} style={`width:26px;height:26px;border-radius:50%;border:1.5px solid ${valgt ? A : '#3a3a3c'};background:${valgt ? A : 'transparent'};color:#0b0b0c;cursor:pointer;padding:0;font-size:13px;font-weight:700`}>{valgt ? '✓' : ''}</button>
          </div>);
      })}
      <span style="font-size:11.5px;color:#8b8b86;line-height:1.4">Huk av en spiller, så spilles Navidrome, YouTube Music, radio og podkaster der.</span>
    </div>
  );
}
