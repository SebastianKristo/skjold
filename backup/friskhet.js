// Friskhetsvakten: varsler når en jobb ikke har en ny versjon på for lenge, og melder «alt er ferskt» til en
// ekstern overvåker (Uptime Kuma push, Healthchecks eller lignende).
//
// En feilet jobb varsles allerede når den feiler. Denne vakten tar det som ellers glipper: kilden har vært borte i
// flere dager (jobben venter), planen er slått av ved en feil, eller Skjold Backup har stått stille. Den siste fanges av
// den eksterne overvåkeren: får den ikke pinget, varsler den selv.
//
// Grensen per jobb: «maksAlderTimer» i innstillingene (0 = automatisk ut fra planen):
//   hver time → 7 t, hver 6. time → 12 t, daglig → 36 t, ukentlig → 252 t (10,5 døgn).
// Samme jobb varsles høyst én gang i døgnet. Når den er fersk igjen, varsles neste gang med en gang.
'use strict';

const PLAN_TIMER = { hourly: 1, '6h': 6, daily: 24, weekly: 168 };
const DØGN = 864e5;

function grenseTimer(job, maks) {
  if (+maks > 0) return +maks;
  const p = PLAN_TIMER[(job.schedule || {}).type] || 24;
  return p + Math.max(6, p / 2);
}

// sisteOk(job) → tidspunktet (ms) for nyeste versjon eller vellykkede kjøring, eller 0.
function lagFriskhet({ jobber, sisteOk, innstillinger, varsle, glem = () => {}, ping, log = () => {}, nå = Date.now }) {
  const varslet = new Map();   // jobb → når den sist ble varslet
  let sistSjekk = 0;

  function vurder(job) {
    if (job.enabled === false || job.fraKryss || job.blokkert) return null;   // av, mottatt kopi, eller allerede varslet av vakten
    const grense = grenseTimer(job, (innstillinger() || {}).maksAlderTimer);
    const siden = Math.max(+sisteOk(job) || 0, 0) || +job.created || 0;      // ny jobb uten versjon: fra den ble laget
    if (!siden) return null;
    const timer = (nå() - siden) / 36e5;
    return timer > grense ? { id: job.id, timer: Math.floor(timer), grense, siden } : null;
  }

  function sjekk() { return jobber().map(vurder).filter(Boolean) }

  function status(id) { const j = jobber().find(x => x.id === id); return j ? vurder(j) : null }

  // Kalles ofte (hvert 30. sekund); gjør jobben høyst hvert 10. minutt.
  function tikk() {
    const t = nå(); if (t - sistSjekk < 10 * 60e3) return null; sistSjekk = t;
    const gamle = sjekk(), ider = new Set(gamle.map(g => g.id));
    for (const g of gamle) {
      if (t - (varslet.get(g.id) || 0) < DØGN) continue;
      varslet.set(g.id, t);
      const tekst = `Nyeste versjon av ${g.id} er ${g.timer} timer gammel (grensen er ${g.grense}). Sjekk at kilden er oppe og at jobben går.`;
      log(`${g.id}: ingen ny versjon på ${g.timer} timer`, 'warn');
      varsle(`Skjold Backup: ${g.id} er utdatert`, tekst, g.id);
    }
    for (const id of [...varslet.keys()]) if (!ider.has(id)) { varslet.delete(id); glem(id) }
    // Ekstern overvåker: ping bare når ingen jobb er utdatert, blokkert eller feilet sist.
    const url = (innstillinger() || {}).helsePingUrl;
    const feil = jobber().some(j => j.enabled !== false && !j.fraKryss && (j.blokkert || (j.last && j.last.status === 'fail')));
    if (url && !gamle.length && !feil && ping) Promise.resolve().then(() => ping(url)).catch(e => log('Helse-ping feilet: ' + e.message, 'warn'));
    return gamle;
  }

  return { sjekk, status, tikk, grenseTimer };
}

module.exports = lagFriskhet;
module.exports.grenseTimer = grenseTimer;
