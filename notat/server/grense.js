// Grense for feil passord og koder: innloggingen, «Bytt passord» og passordet på publiserte sider.
// Hver nøkkel (adresse, e-post, side …) får maks feil forsøk i vinduet. I tillegg en samlet grense for alle nøklene,
// så en ny adresse per forsøk (cf-connecting-ip og x-forwarded-for kan settes av hvem som helst på hjemmenettet)
// ikke gir fri gjetting. Vellykket innlogging nullstiller nøklene.

// Adressen forespørselen kom fra: Cloudflare-tunnelen, så omvendt proxy (Caddy), så tilkoblingen.
export const klientIp = req => String(req.headers?.['cf-connecting-ip'] || String(req.headers?.['x-forwarded-for'] || '').split(',')[0].trim() || req.socket?.remoteAddress || '');

export function lagGrense({ maks = 10, totalMaks = 200, vinduMs = 15 * 60e3, nå = () => Date.now() } = {}) {
  const feil = new Map();   // nøkkel → { n, fra }
  let alle = { n: 0, fra: 0 };
  const gyldig = x => x && nå() - x.fra < vinduMs;
  const rydd = () => { if (feil.size > 10000) for (const [k, x] of feil) if (!gyldig(x)) feil.delete(k); };
  return {
    /** Sann når en av nøklene (eller alle samlet) har brukt opp forsøkene. */
    sperret(nøkler) {
      if (gyldig(alle) && alle.n >= totalMaks) return true;
      return nøkler.filter(Boolean).some(k => { const x = feil.get(k); return gyldig(x) && x.n >= maks; });
    },
    feil(nøkler) {
      rydd();
      for (const k of nøkler.filter(Boolean)) { const x = feil.get(k); feil.set(k, gyldig(x) ? { n: x.n + 1, fra: x.fra } : { n: 1, fra: nå() }); }
      alle = gyldig(alle) ? { n: alle.n + 1, fra: alle.fra } : { n: 1, fra: nå() };
    },
    ok(nøkler) { for (const k of nøkler.filter(Boolean)) feil.delete(k); },
  };
}
export const SPERRET = 'For mange feil forsøk. Vent et kvarter og prøv igjen.';
