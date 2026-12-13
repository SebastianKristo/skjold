// Felles for konto-siden: API-kall, stiler og meldinger. Komponentene (Kort, Rad, Pille …) ligger i ui.tsx.
/** Ny bekreftelse før viktige endringer (403 bekreft_igjen). main.tsx setter dialogen; uten den feiler kallet som før. */
export interface NyBekreftelse { metoder: string[]; melding?: string }
export const nyBekreftelse: { spor: (d: NyBekreftelse) => Promise<boolean> } = { spor: async () => false };
export async function kall<T>(metode: string, sti: string, kropp?: unknown, igjen = true): Promise<T> {
  const r = await fetch(sti, { method: metode, credentials: 'include', headers: kropp ? { 'content-type': 'application/json' } : {}, body: kropp ? JSON.stringify(kropp) : undefined });
  const ct = r.headers.get('content-type') || '';
  if (!ct.includes('json')) throw new Error('Logg inn på Skjold-hjem');
  const j = await r.json();
  // Viktig endring og økten er ikke bekreftet nylig: bekreft (passkey, kode eller passord), og prøv én gang til
  if (r.status === 403 && j.error === 'bekreft_igjen' && igjen && await nyBekreftelse.spor({ metoder: j.metoder || [], melding: j.melding })) return kall<T>(metode, sti, kropp, false);
  if (!r.ok) throw Object.assign(new Error(j.feil || j.melding || j.error || 'HTTP ' + r.status), { status: r.status, data: j });
  return j as T;
}
export const S = {
  kort: 'background:var(--kort);border:1px solid var(--kant);border-radius:20px;padding:22px 24px;display:flex;flex-direction:column;gap:12px',
  // Samme mål som .k-knapp i konto.css. Nye sider bruker klassene (class="k-knapp" / "k-knapp gull").
  knapp: 'height:38px;padding:0 16px;border-radius:19px;border:1px solid var(--kant);background:#19191b;cursor:pointer;font-size:13.5px;font-weight:600',
  gull: 'height:38px;padding:0 18px;border-radius:19px;border:1px solid var(--gull);background:var(--gull);color:#0b0b0c;cursor:pointer;font-size:13.5px;font-weight:600',
  felt: 'height:48px;border-radius:14px;border:1px solid var(--kant);background:#0f0f10;padding:0 16px;font-size:15px;width:100%;box-sizing:border-box',
  rad: 'display:flex;align-items:center;gap:14px;padding:14px 0;border-top:1px solid #1d1d1f',
  liten: 'font-size:12.5px;color:var(--demp);line-height:1.45'
};
export const melding = { vis: (_t: string) => {} };
export const visMelding = (t: string) => melding.vis(t);
export const tid = (t: number) => (t ? new Date(t * 1000).toLocaleString('nb-NO', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '–');
