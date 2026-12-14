// Skjold Huske · serverens offentlige adresse, med samme form som serverUrls47() i Skjoldlab.
// PUBLIC_URL (miljøet) går foran Skjold-adressen fra Skjold Cloud (https://huske.skjold-lab.com når den er på).
// Lenkene i Home Assistant-varselet (Utsett og Ferdig) bruker den.
let skjoldAdresse = () => null;
/** server.js gir funksjonen som svarer med Skjold-adressen (cloud.publicUrl()). */
export const settSkjoldAdresse = (fn) => { skjoldAdresse = typeof fn === 'function' ? fn : () => null; };
const rens = (u) => { try { const x = new URL(String(u ?? '').trim()); return /^https?:$/.test(x.protocol) ? x.origin : null; } catch { return null; } };

export function serverUrls47() {
  const env = rens(process.env.PUBLIC_URL);
  let sky = null; try { sky = rens(skjoldAdresse()); } catch { sky = null; }
  const pub = env ?? sky;
  return { publicUrl: pub ?? '', localUrl: rens(process.env.SKJOLD_LOCAL_URL), source: { publicUrl: pub ? 'env' : 'none', localUrl: process.env.SKJOLD_LOCAL_URL ? 'env' : 'none' } };
}
