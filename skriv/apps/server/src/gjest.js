// Deling med gjest uten konto (docs/epost.md i skjold-repoet, lik Drive, Kontor og Bilder):
// eieren deler et dokument med en e-postadresse, gjesten åpner lenken /g/<nøkkel>, skriver navnet sitt og kommer bare
// til det ene dokumentet. Ingen konto lages.
//
// Nøkkelen: base64url(JSON).base64url(HMAC-SHA256) med {v, s: 'skriv', i: invitasjon, r: dokument, e: sha256(e-post)
// de første 16 tegnene, x: utløp i sekunder}. HMAC-nøkkelen er avledet fra serverens hemmelighet.
// Gjesteøkten er en tilfeldig nøkkel i informasjonskapselen skjold_gjest; bare sha256 av den lagres.
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { getSetting, setSetting } from './db.js';

const DAG = 864e5, TIME = 36e5;
export const GJEST_COOKIE = 'skjold_gjest';
export const UGYLDIG = 'Lenken virker ikke lenger. Be avsenderen om en ny.';
const b64 = b => Buffer.from(b).toString('base64url');
const sha = s => createHash('sha256').update(s).digest('hex');
export const epostHash = e => sha(String(e).trim().toLowerCase()).slice(0, 16);

/** IP-en maskert til loggen: 192.168.1.x, eller de tre første leddene av en IPv6-adresse. */
export function maskerIp(ip) {
  const s = String(ip || '').replace(/^::ffff:/, '');
  if (/^\d+\.\d+\.\d+\.\d+$/.test(s)) return s.replace(/\.\d+$/, '.x');
  if (s.includes(':')) return s.split(':').slice(0, 3).join(':') + ':x';
  return '';
}

/** Enkle grenser i minnet: høyst `maks` hendelser per nøkkel i `vindu` ms. */
export function lagGrense(maks, vindu) {
  const m = new Map();
  return {
    tell(k) {
      const nå = Date.now(), l = (m.get(k) || []).filter(t => t > nå - vindu);
      if (l.length >= maks) { m.set(k, l); return false }
      l.push(nå); m.set(k, l);
      if (m.size > 5000) for (const [a, v] of m) if (!v.some(t => t > nå - vindu)) m.delete(a);
      return true;
    }
  };
}

export function lagGjest(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS invitasjoner (
      id TEXT PRIMARY KEY, doc_id TEXT NOT NULL, email TEXT NOT NULL, rolle TEXT NOT NULL, navn TEXT,
      invitert_av TEXT NOT NULL, melding TEXT, opprettet INTEGER NOT NULL, utloper INTEGER NOT NULL,
      trukket INTEGER, sendt_at INTEGER, apnet_at INTEGER, sist_sett INTEGER
    );
    CREATE TABLE IF NOT EXISTS gjeste_okter (
      hash TEXT NOT NULL, invitasjon_id TEXT NOT NULL, navn TEXT NOT NULL, utloper INTEGER NOT NULL, opprettet INTEGER NOT NULL,
      PRIMARY KEY (hash, invitasjon_id)
    );
    CREATE TABLE IF NOT EXISTS invitasjon_logg (
      id INTEGER PRIMARY KEY AUTOINCREMENT, invitasjon_id TEXT NOT NULL, tid INTEGER NOT NULL, hva TEXT NOT NULL, ip TEXT
    );
  `);
  let hemmelighet = getSetting(db, 'gjest_hemmelighet', '');
  if (!hemmelighet) { hemmelighet = randomBytes(32).toString('hex'); setSetting(db, 'gjest_hemmelighet', hemmelighet) }
  const nøkkel = createHmac('sha256', hemmelighet).update('skjold-invitasjon').digest();
  const signer = data => createHmac('sha256', nøkkel).update(data).digest();

  function lagNokkel(inv) {
    const data = b64(JSON.stringify({ v: 1, s: 'skriv', i: inv.id, r: inv.doc_id, e: epostHash(inv.email), x: Math.floor(inv.utloper / 1000) }));
    return data + '.' + b64(signer(data));
  }

  /** Invitasjonen når nøkkelen er gyldig (signatur, utløp, ikke trukket, samme dokument og e-post, dokumentet finnes). */
  function lesNokkel(nokkel) {
    if (typeof nokkel !== 'string' || nokkel.length > 1000) return null;
    const [data, sig] = nokkel.split('.');
    if (!data || !sig || nokkel.split('.').length !== 2) return null;
    const fasit = signer(data), gitt = Buffer.from(sig, 'base64url');
    if (gitt.length !== fasit.length || !timingSafeEqual(gitt, fasit)) return null;
    let p;
    try { p = JSON.parse(Buffer.from(data, 'base64url').toString('utf8')) } catch { return null }
    if (!p || p.v !== 1 || p.s !== 'skriv' || typeof p.x !== 'number' || p.x * 1000 < Date.now()) return null;
    const inv = db.prepare('SELECT * FROM invitasjoner WHERE id = ?').get(String(p.i));
    if (!inv || inv.trukket || inv.utloper < Date.now() || inv.doc_id !== p.r || epostHash(inv.email) !== p.e) return null;
    if (!db.prepare('SELECT 1 FROM documents WHERE id = ?').get(inv.doc_id)) return null;
    return inv;
  }

  const logg = (id, hva, ip) => db.prepare('INSERT INTO invitasjon_logg (invitasjon_id, tid, hva, ip) VALUES (?, ?, ?, ?)').run(id, Date.now(), hva, maskerIp(ip));

  function lag({ docId, email, rolle, av, melding, dager }) {
    const d = Math.min(365, Math.max(1, Math.round(Number(dager) || 30)));
    const inv = {
      id: randomBytes(12).toString('base64url'), doc_id: docId, email: String(email).trim().toLowerCase(), rolle,
      invitert_av: av, melding: String(melding || '').slice(0, 500), opprettet: Date.now(), utloper: Date.now() + d * DAG
    };
    db.prepare(`INSERT INTO invitasjoner (id, doc_id, email, rolle, invitert_av, melding, opprettet, utloper)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(inv.id, inv.doc_id, inv.email, inv.rolle, inv.invitert_av, inv.melding, inv.opprettet, inv.utloper);
    return db.prepare('SELECT * FROM invitasjoner WHERE id = ?').get(inv.id);
  }

  /** Trekker tilbake: lenken og gjesteøktene slutter å virke med en gang. */
  function trekk(id, ip) {
    db.prepare('UPDATE invitasjoner SET trukket = ? WHERE id = ?').run(Date.now(), id);
    db.prepare('DELETE FROM gjeste_okter WHERE invitasjon_id = ?').run(id);
    logg(id, 'fjernet', ip);
  }

  /** Starter (eller utvider) gjesteøkten for en invitasjon. Gir rånøkkelen til informasjonskapselen. */
  function åpne(inv, navn, gammel, ip) {
    const rå = gammel && /^[A-Za-z0-9_-]{43}$/.test(gammel) ? gammel : randomBytes(32).toString('base64url');
    db.prepare(`INSERT INTO gjeste_okter (hash, invitasjon_id, navn, utloper, opprettet) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(hash, invitasjon_id) DO UPDATE SET navn = excluded.navn, utloper = excluded.utloper`).run(sha(rå), inv.id, navn, inv.utloper, Date.now());
    db.prepare('UPDATE invitasjoner SET navn = ?, apnet_at = COALESCE(apnet_at, ?), sist_sett = ? WHERE id = ?').run(navn, Date.now(), Date.now(), inv.id);
    logg(inv.id, 'apnet', ip);
    return rå;
  }

  /** Gjesten bak en informasjonskapsel: { id, name, email, role: 'gjest', gjest: { docs: {docId: rolle} } } eller null. */
  function fraCookie(rå) {
    if (!rå || !/^[A-Za-z0-9_-]{43}$/.test(rå)) return null;
    const rader = db.prepare(`SELECT o.navn, o.opprettet, i.id, i.doc_id, i.rolle, i.email FROM gjeste_okter o JOIN invitasjoner i ON i.id = o.invitasjon_id
      WHERE o.hash = ? AND o.utloper > ? AND i.trukket IS NULL AND i.utloper > ? ORDER BY o.opprettet DESC`).all(sha(rå), Date.now(), Date.now());
    if (!rader.length) return null;
    const docs = {};
    for (const r of rader) if (!docs[r.doc_id]) docs[r.doc_id] = r.rolle;
    const nå = Date.now(), ids = rader.map(r => r.id);
    // «sist sett» høyst én gang i minuttet
    db.prepare(`UPDATE invitasjoner SET sist_sett = ? WHERE id IN (${ids.map(() => '?').join(',')}) AND (sist_sett IS NULL OR sist_sett < ?)`).run(nå, ...ids, nå - 60000);
    const f = rader[0];
    return { id: 'gjest:' + f.id, email: '', name: f.navn, role: 'gjest', picture: '', skjold: false, skjold_session: false, ring: false, gjest: { docs, hash: sha(rå) } };
  }

  function glem(rå, ip) {
    if (!rå || !/^[A-Za-z0-9_-]{43}$/.test(rå)) return;
    const h = sha(rå);
    for (const r of db.prepare('SELECT invitasjon_id FROM gjeste_okter WHERE hash = ?').all(h)) logg(r.invitasjon_id, 'glemt', ip);
    db.prepare('DELETE FROM gjeste_okter WHERE hash = ?').run(h);
  }

  /** Slik eieren ser invitasjonene til et dokument («Delt med»). */
  function liste(docId) {
    const nå = Date.now();
    return db.prepare('SELECT * FROM invitasjoner WHERE doc_id = ? AND trukket IS NULL ORDER BY opprettet DESC').all(docId).map(i => ({
      id: i.id, email: i.email, navn: i.navn || '', rolle: i.rolle, melding: i.melding || '',
      status: i.utloper < nå ? 'utlopt' : i.apnet_at ? 'apnet' : 'invitert',
      sendt_at: i.sendt_at, apnet_at: i.apnet_at, sist_sett: i.sist_sett, utloper: i.utloper
    }));
  }

  return { lagNokkel, lesNokkel, lag, trekk, åpne, fraCookie, glem, liste, logg, hent: id => db.prepare('SELECT * FROM invitasjoner WHERE id = ?').get(id) };
}

/** Rutene en gjest kan bruke. Alt annet gir 403, så en gjest aldri kommer utenfor dokumentet sitt. */
export function gjestTillatt(metode, sti) {
  const p = sti.split('?')[0];
  if (!p.startsWith('/api/')) return true; // web-klienten, /sync/:id (dokumentrollen sjekkes der), /dict, /g/…
  if (p.startsWith('/api/gjest/')) return true;
  if (metode === 'GET' && /^\/api\/(me|docs|mails|health|epost)$/.test(p)) return true;
  if (metode === 'GET' && /^\/api\/docs\/[^/]+(\/people|\/fig\/[^/]+)?$/.test(p)) return true;
  if (/^\/api\/compile(\/[^/]+\/(log|edit|view))?$/.test(p)) return true;
  if (metode === 'POST' && p === '/api/logout') return true;
  return false;
}

export const GRENSER = {
  apnePerInv: () => lagGrense(10, TIME), apnePerIp: () => lagGrense(20, TIME), feilPerIp: () => lagGrense(20, TIME),
  sendPerBruker: () => lagGrense(30, TIME), sendPerMottaker: () => lagGrense(5, TIME), sendIgjen: () => lagGrense(5, DAG)
};

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Siden gjesten lander på (/g/<nøkkel>): hvem som delte, hva, og et felt for navnet. Uten byggesteg og eksterne filer. */
export function gjesteside() {
  return `<!doctype html><html lang="nb"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="referrer" content="no-referrer"><meta name="robots" content="noindex"><meta name="color-scheme" content="dark"><title>Skjold Skriv</title>
<style>
*{box-sizing:border-box}html,body{margin:0;min-height:100%;background:#0b0b0c;color:#f2f2ee;font-family:Sora,-apple-system,'Segoe UI',Helvetica,Arial,sans-serif}
body{display:flex;flex-direction:column;min-height:100vh;overflow-x:hidden}
.glod{position:fixed;inset:0;pointer-events:none;background:radial-gradient(60% 45% at 15% 0%,rgba(122,140,255,.22),transparent 70%),radial-gradient(55% 40% at 90% 0%,rgba(240,196,106,.18),transparent 70%)}
header{position:relative;display:flex;align-items:center;gap:10px;padding:22px 24px}
.merke{display:flex;gap:3px;align-items:flex-start;height:22px}.merke i{display:block;width:4px;border-radius:2px;background:#f2f2ee}.merke i:nth-child(3){background:#f0c46a}
.ord{font-weight:600;letter-spacing:3.5px;font-size:14px}.prod{font-weight:300;color:#f0c46a;font-size:16px;margin-left:-4px}
main{position:relative;flex:1;display:flex;align-items:flex-end;justify-content:center;padding:24px 20px calc(32px + env(safe-area-inset-bottom))}
@media(min-width:700px){main{align-items:center}}
.kort{width:100%;max-width:440px}
h1{font-size:30px;line-height:1.15;font-weight:700;letter-spacing:-.02em;margin:0 0 10px;word-break:break-word}
p{color:#a1a19b;font-size:15px;line-height:1.55;margin:0 0 6px}
.rett{display:inline-block;margin:10px 0 22px;padding:5px 12px;border-radius:999px;background:rgba(240,196,106,.12);color:#f0c46a;font-size:13px;font-weight:500}
label{display:flex;align-items:center;gap:10px;height:56px;padding:0 16px;border-radius:16px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.11);backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px)}
label:focus-within{border-color:#f0c46a}label.feil{border-color:#ff6b5e}
label svg{flex:none;color:#f0c46a}
input{flex:1;min-width:0;height:100%;background:none;border:0;outline:0;color:#f2f2ee;font:inherit;font-size:16px}
input::placeholder{color:rgba(242,242,238,.42)}
button{width:100%;height:54px;margin-top:14px;border:0;border-radius:999px;background:#f2f2ee;color:#0b0b0c;font:inherit;font-size:16px;font-weight:600;cursor:pointer}
button:disabled{opacity:.6;cursor:default}
.melding{display:none;align-items:flex-start;gap:8px;color:#ff8a80;font-size:14px;line-height:1.45;margin:12px 0 0}.melding.vis{display:flex}
.liten{font-size:12.5px;color:rgba(242,242,238,.5);margin-top:16px}
.liten a{color:#f0c46a;cursor:pointer;text-decoration:none}
.skjult{display:none}
</style></head><body><div class="glod"></div>
<header><span class="merke" aria-hidden="true"><i style="height:11px"></i><i style="height:16px"></i><i style="height:22px"></i><i style="height:16px"></i><i style="height:11px"></i></span><span class="ord">SKJOLD</span><span class="prod">Skriv</span></header>
<main><div class="kort" id="kort" aria-live="polite">
<h1 id="tittel">Åpner invitasjonen …</h1><p id="tekst"></p><span class="rett skjult" id="rett"></span>
<form id="skjema" class="skjult" novalidate>
<label id="felt"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20.5a7.5 7.5 0 0 1 15 0"/></svg>
<input id="navn" name="navn" maxlength="60" autocomplete="name" placeholder="Navnet ditt" aria-label="Navnet ditt" required></label>
<p class="melding" id="feil" role="alert"></p>
<button id="knapp" type="submit">Åpne</button>
<p class="liten">Du trenger ingen konto. Navnet vises for de andre som skriver i dokumentet.</p>
</form>
<p class="liten skjult" id="glem"><a id="glemlenke">Glem meg på denne enheten</a></p>
</div></main>
<script>
(function(){
  var nokkel = decodeURIComponent(location.pathname.replace(/^\\/g\\//, '').split('/')[0] || '');
  history.replaceState(null, '', '/g/');
  var $ = function(id){ return document.getElementById(id) };
  var RETT = { 'Kan lese': 'Du kan lese', 'Kan kommentere': 'Du kan lese og kommentere', 'Kan redigere': 'Du kan lese og redigere' };
  function post(sti, kropp){ return fetch(sti, { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify(kropp) })
    .then(function(r){ return r.json().catch(function(){ return {} }).then(function(j){ if (!r.ok) throw new Error(j.error || 'Noe gikk galt. Prøv igjen.'); return j }) }) }
  function feil(t){ $('feil').textContent = t; $('feil').classList.add('vis'); $('felt').classList.add('feil') }
  post('/api/gjest/info', { nokkel: nokkel }).then(function(i){
    $('tittel').textContent = '«' + i.tittel + '»';
    $('tekst').textContent = i.eier + ' har delt et dokument med deg i Skjold Skriv.';
    $('rett').textContent = (RETT[i.rolle] || 'Du kan lese') + ' · til ' + new Date(i.utloper).toLocaleDateString('nb-NO', { day: 'numeric', month: 'long' });
    $('rett').classList.remove('skjult'); $('skjema').classList.remove('skjult');
    if (i.navn) { $('navn').value = i.navn; $('glem').classList.remove('skjult') }
    $('navn').focus();
  }, function(e){ $('tittel').textContent = 'Lenken virker ikke'; $('tekst').textContent = e.message });
  $('skjema').addEventListener('submit', function(e){
    e.preventDefault();
    var navn = $('navn').value.trim();
    $('feil').classList.remove('vis'); $('felt').classList.remove('feil');
    if (!navn) return feil('Skriv inn navnet ditt.');
    $('knapp').disabled = true; $('knapp').textContent = 'Åpner …';
    post('/api/gjest/apne', { nokkel: nokkel, navn: navn }).then(function(r){ location.replace(r.til) }, function(e){ feil(e.message); $('knapp').disabled = false; $('knapp').textContent = 'Åpne' });
  });
  $('glemlenke').addEventListener('click', function(){ post('/api/gjest/glem', {}).then(function(){ $('navn').value = ''; $('glem').classList.add('skjult') }) });
})();
</script></body></html>`;
}
export { esc as escHtml };
