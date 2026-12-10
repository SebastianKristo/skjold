// Helsesjekk med forslag: Stack sjekker jevnlig serveren den kjører på og tjenestene den kjenner.
// Hvert funn har alvorlighet (advarsel eller kritisk), en kort tekst, et konkret forslag og kanskje en knapp.
// Funn kan utsettes en dag eller ignoreres. Nye kritiske funn varsles (ntfy eller webhook), maks én gang per døgn.
// Rask runde hvert 15. minutt: disk, tjenester, Docker, minne, last og backup. Daglig: sertifikater og nye Docker-image.
// Valgene (utsatt, ignorert, varslet, varsel-adressen) ligger i <data>/helse.json.
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), http = require('http'), tls = require('tls'), net = require('net');

const DAG = 864e5, TIME = 36e5;
// Tersklene. Kan ikke endres fra UI-et; de samme for alle.
const GRENSE = {
  disk: { advarsel: 85, kritisk: 95 },          // prosent brukt
  sert: { advarsel: 14, kritisk: 5 },           // dager til utløp (mindre enn)
  tregMs: 3000,                                  // svar tregere enn dette er en advarsel
  minne: { advarsel: 90, kritisk: 97 },          // prosent brukt (uten buffer/cache)
  last: { advarsel: 2, kritisk: 4 },             // snittlast over 5 min per CPU-kjerne
  backup: { advarsel: 26, kritisk: 72 },         // timer siden siste vellykkede backup
  restarter: 3                                   // så mange omstarter siste time regnes som en løkke
};
const NIVÅ = { info: 0, advarsel: 1, kritisk: 2 };
const verst = (a, b) => (NIVÅ[b] > NIVÅ[a] ? b : a);

// ── Rene regler (testes i test/helse.test.js) ────────────────────────────────

/** Nivå for en fyllingsgrad i prosent: '' (ok), 'advarsel' eller 'kritisk'. */
function diskNivå(prosent) {
  if (!(prosent >= 0)) return '';
  return prosent > GRENSE.disk.kritisk ? 'kritisk' : prosent > GRENSE.disk.advarsel ? 'advarsel' : '';
}
/** Hele dager til sertifikatet går ut (negativt når det har gått ut). validTo er en dato eller teksten fra Node. */
function sertDager(validTo, nå = Date.now()) {
  const t = validTo instanceof Date ? validTo.getTime() : Date.parse(validTo);
  if (!Number.isFinite(t)) return NaN;
  return Math.floor((t - nå) / DAG);
}
function sertNivå(dager) {
  if (!Number.isFinite(dager)) return '';
  return dager < GRENSE.sert.kritisk ? 'kritisk' : dager < GRENSE.sert.advarsel ? 'advarsel' : '';
}
const bytes = n => {
  if (!(n >= 0)) return '?';
  const e = ['B', 'kB', 'MB', 'GB', 'TB', 'PB']; let i = 0;
  while (n >= 1000 && i < e.length - 1) { n /= 1000; i++ }
  return (n >= 100 || i === 0 ? Math.round(n) : n.toFixed(1).replace('.', ',')) + ' ' + e[i];
};
const timerTekst = t => (t < 48 ? Math.round(t) + ' timer' : Math.round(t / 24) + ' døgn');
const vertAv = u => { try { return new URL(u).host } catch (e) { return String(u) } };

/**
 * Funn for diskene. disker: [{navn, størrelse, ledig, mapper?: [{sti, størrelse}], ufullstendig?}]
 * (størrelse og ledig i byte; mapper er de største mappene, om de er funnet).
 */
function diskFunn(disker) {
  const ut = [];
  for (const d of disker || []) {
    if (!(d.størrelse > 0)) continue;
    const prosent = Math.round((1 - d.ledig / d.størrelse) * 1000) / 10, nivå = diskNivå(prosent);
    if (!nivå) continue;
    const mapper = (d.mapper || []).slice(0, 3);
    const forslag = mapper.length
      ? (mapper.length === 1 ? 'Denne mappen' : 'Disse ' + mapper.length + ' mappene') + ' er størst' + (d.ufullstendig ? ' (rask skanning, kan være mer)' : '') + ': '
        + mapper.map(m => m.sti + ' (' + bytes(m.størrelse) + ')').join(', ') + '. Rydd der, eller flytt noe til en annen disk.'
      : 'Rydd gamle filer, tøm papirkurven og slett gamle Docker-image (docker image prune).';
    ut.push({ id: 'disk:' + d.navn, type: 'disk', nivå,
      tittel: 'Disken ' + d.navn + ' er ' + String(prosent).replace('.', ',') + ' % full',
      tekst: bytes(d.ledig) + ' ledig av ' + bytes(d.størrelse) + '.',
      forslag, knapp: mapper.length ? { tekst: 'Kopier stien', handling: 'kopier', verdi: mapper[0].sti } : null });
  }
  return ut;
}

/** Funn for sertifikatene. serter: [{url, vert, gyldigTil, feil?}] */
function sertFunn(serter, nå = Date.now()) {
  const ut = [];
  for (const s of serter || []) {
    if (s.feil) continue;   // en tjeneste som ikke svarer, fanges av tjenestesjekken
    const dager = sertDager(s.gyldigTil, nå), nivå = sertNivå(dager);
    if (!nivå) continue;
    const gått = dager < 0;
    ut.push({ id: 'sert:' + s.vert, type: 'sert', nivå,
      tittel: gått ? 'Sertifikatet for ' + s.vert + ' har gått ut' : 'Sertifikatet for ' + s.vert + ' går ut om ' + dager + (dager === 1 ? ' dag' : ' dager'),
      tekst: 'Gyldig til ' + new Date(s.gyldigTil).toISOString().slice(0, 10) + '.',
      forslag: 'Forny sertifikatet. Bruker du Let\'s Encrypt (f.eks. Nginx Proxy Manager eller Caddy), sjekk at fornyelsen virker og at port 80 eller DNS-utfordringen når fram.',
      knapp: { tekst: 'Åpne tjenesten', handling: 'lenke', verdi: s.url } });
  }
  return ut;
}

/**
 * Funn for tjenestene. svar: [{navn, url, ok, ms, status, feil}]. forrige: id → antall nedetider på rad før denne runden.
 * Ett bom gir en advarsel; to på rad (30 min) blir kritisk. Gir også de nye tellerne.
 */
function tjenesteFunn(svar, forrige = {}) {
  const ut = [], teller = {};
  for (const s of svar || []) {
    const id = 'tjeneste:' + s.url;
    if (!s.ok) {
      const n = (forrige[id] || 0) + 1; teller[id] = n;
      ut.push({ id, type: 'tjeneste', nivå: n >= 2 ? 'kritisk' : 'advarsel',
        tittel: (s.navn || vertAv(s.url)) + ' svarer ikke',
        tekst: (s.feil === 'timeout' ? 'Fikk ikke svar innen 6 sekunder' : s.status ? 'Svarte med feil ' + s.status : 'Fikk ikke kontakt') + (n >= 2 ? ', ' + n + ' sjekker på rad.' : '.'),
        forslag: 'Sjekk at containeren eller maskinen kjører, og se i loggen til tjenesten. Har adressen endret seg, rett den på flisen.',
        knapp: { tekst: 'Åpne tjenesten', handling: 'lenke', verdi: s.url } });
    } else if (s.ms > GRENSE.tregMs) {
      ut.push({ id: 'treg:' + s.url, type: 'tjeneste', nivå: 'advarsel',
        tittel: (s.navn || vertAv(s.url)) + ' svarer tregt',
        tekst: 'Svaret tok ' + (s.ms / 1000).toFixed(1).replace('.', ',') + ' sekunder.',
        forslag: 'Se om maskinen har nok minne og CPU, eller om tjenesten holder på med noe tungt (skanning, oppdatering).',
        knapp: { tekst: 'Åpne tjenesten', handling: 'lenke', verdi: s.url } });
    }
  }
  return { funn: ut, teller };
}

/**
 * Funn for Docker. containere: [{id, navn, tilstand, helse, restarter, startet, image, nyttImage}]
 * (tilstand fra Docker: running, restarting, exited …; helse: healthy, unhealthy, starting eller '';
 * restarter: RestartCount; startet: tidspunkt i ms; nyttImage: true når et nyere image finnes).
 */
function dockerFunn(containere, nå = Date.now()) {
  const ut = [];
  for (const c of containere || []) {
    const knapp = { tekst: 'Start på nytt', handling: 'restart', verdi: c.id };
    const løkke = c.tilstand === 'restarting' || (c.restarter >= GRENSE.restarter && c.startet && nå - c.startet < TIME);
    if (løkke) ut.push({ id: 'docker-løkke:' + c.navn, type: 'docker', nivå: 'kritisk',
      tittel: c.navn + ' starter på nytt i en løkke',
      tekst: 'Containeren har startet på nytt ' + (c.restarter || 'flere') + ' ganger.',
      forslag: 'Les loggen (docker logs ' + c.navn + '). Ofte mangler en innstilling, en mappe eller en database den venter på.', knapp: null });
    else if (c.helse === 'unhealthy') ut.push({ id: 'docker-helse:' + c.navn, type: 'docker', nivå: 'advarsel',
      tittel: c.navn + ' melder at den ikke har det bra',
      tekst: 'Docker sin helsesjekk for containeren feiler.',
      forslag: 'Start containeren på nytt. Hjelper ikke det, les loggen (docker logs ' + c.navn + ').', knapp });
    if (c.nyttImage) ut.push({ id: 'docker-image:' + c.navn, type: 'docker', nivå: 'info',
      tittel: 'Ny versjon av ' + c.navn,
      tekst: 'Det finnes et nyere image for ' + c.image + '.',
      forslag: 'Hent det nye imaget og lag containeren på nytt (docker compose pull && docker compose up -d), eller oppdater i Unraid/Portainer.', knapp: null });
  }
  return ut;
}

/** Funn for minne og last. m: {total, tilgjengelig} i byte; l: {last5, kjerner}. */
function minneFunn(m, l) {
  const ut = [];
  if (m && m.total > 0) {
    const p = Math.round((1 - m.tilgjengelig / m.total) * 100);
    const nivå = p >= GRENSE.minne.kritisk ? 'kritisk' : p >= GRENSE.minne.advarsel ? 'advarsel' : '';
    if (nivå) ut.push({ id: 'minne', type: 'minne', nivå, tittel: 'Minnet er nesten fullt (' + p + ' %)',
      tekst: bytes(m.tilgjengelig) + ' ledig av ' + bytes(m.total) + '.',
      forslag: 'Se hvilke containere eller VM-er som bruker mest (docker stats), og sett en grense for minnet på de største.', knapp: null });
  }
  if (l && l.kjerner > 0 && l.last5 >= 0) {
    const perKjerne = l.last5 / l.kjerner;
    const nivå = perKjerne >= GRENSE.last.kritisk ? 'kritisk' : perKjerne >= GRENSE.last.advarsel ? 'advarsel' : '';
    if (nivå) ut.push({ id: 'last', type: 'last', nivå, tittel: 'Serveren har mye å gjøre',
      tekst: 'Snittlast siste 5 min er ' + l.last5.toFixed(1).replace('.', ',') + ' på ' + l.kjerner + ' kjerner.',
      forslag: 'Se hva som bruker CPU (top eller docker stats). Skanning, transkoding og backup kan gi høy last en stund.', knapp: null });
  }
  return ut;
}

/** Funn for Skjold Backup. w: svaret fra /api/widget ({lastOk, jobs:{total, fail}}), eller {feil}. */
function backupFunn(w, url, nå = Date.now()) {
  if (!w) return [];
  const knapp = url ? { tekst: 'Åpne Skjold Backup', handling: 'lenke', verdi: url } : null;
  if (w.feil) return [{ id: 'backup-kontakt', type: 'backup', nivå: 'advarsel', tittel: 'Fikk ikke kontakt med Skjold Backup',
    tekst: w.feil, forslag: 'Sjekk at Skjold Backup kjører, og at adressen og API-nøkkelen under Secrets stemmer (HYTTE_URL og HYTTE_API_KEY, eller BACKUP_URL og BACKUP_KEY).', knapp }];
  const ut = [], jobs = w.jobs || {};
  if (jobs.total > 0) {
    const timer = w.lastOk ? (nå - w.lastOk) / TIME : Infinity;
    const nivå = timer > GRENSE.backup.kritisk ? 'kritisk' : timer > GRENSE.backup.advarsel ? 'advarsel' : '';
    if (nivå) ut.push({ id: 'backup-alder', type: 'backup', nivå,
      tittel: w.lastOk ? 'Siste backup er ' + timerTekst(timer) + ' gammel' : 'Ingen vellykket backup ennå',
      tekst: 'Skjold Backup har ' + jobs.total + (jobs.total === 1 ? ' jobb.' : ' jobber.'),
      forslag: 'Åpne Skjold Backup og se loggen. Er maskinen den henter fra borte, start den eller sjekk Tailscale.', knapp });
  }
  if (jobs.fail > 0) ut.push({ id: 'backup-feil', type: 'backup', nivå: 'advarsel',
    tittel: jobs.fail + (jobs.fail === 1 ? ' backupjobb feilet' : ' backupjobber feilet') + ' sist',
    tekst: 'Siste kjøring endte med feil.', forslag: 'Åpne Skjold Backup og les feilen på jobben. Kjør den på nytt når den er rettet.', knapp });
  return ut;
}

/**
 * Hva skal vises? valg: {utsatt: {id: {til, nivå}}, ignorert: {id: nivå}}.
 * Et utsatt funn vises igjen når fristen er ute, eller hvis det blir verre (advarsel → kritisk).
 * Et ignorert funn vises igjen bare hvis det blir verre enn da det ble ignorert.
 */
function synlige(funn, valg = {}, nå = Date.now()) {
  const aktive = [], skjulte = [];
  for (const f of funn || []) {
    const u = (valg.utsatt || {})[f.id], ig = (valg.ignorert || {})[f.id];
    if (ig && NIVÅ[f.nivå] <= NIVÅ[ig]) { skjulte.push({ ...f, skjult: 'ignorert' }); continue }
    if (u && u.til > nå && NIVÅ[f.nivå] <= NIVÅ[u.nivå || 'kritisk']) { skjulte.push({ ...f, skjult: 'utsatt', til: u.til }); continue }
    aktive.push(f);
  }
  const rekke = (a, b) => NIVÅ[b.nivå] - NIVÅ[a.nivå] || a.tittel.localeCompare(b.tittel, 'nb');
  aktive.sort(rekke); skjulte.sort(rekke);
  let nivå = '';
  for (const f of aktive) if (f.nivå !== 'info') nivå = verst(nivå || 'info', f.nivå);
  return { aktive, skjulte, nivå, antall: aktive.filter(f => f.nivå !== 'info').length };
}

/** Kritiske funn som skal varsles nå: synlige, og ikke varslet siste døgn. varslet: id → tidspunkt. */
function tilVarsel(aktive, varslet = {}, nå = Date.now()) {
  return (aktive || []).filter(f => f.nivå === 'kritisk' && !(varslet[f.id] > nå - DAG));
}

/** Rydder bort utsettelser som har gått ut, og varsler eldre enn et døgn. */
function rydd(valg, nå = Date.now()) {
  for (const [id, u] of Object.entries(valg.utsatt || {})) if (!(u.til > nå)) delete valg.utsatt[id];
  for (const [id, t] of Object.entries(valg.varslet || {})) if (!(t > nå - DAG)) delete valg.varslet[id];
  for (const [id, t] of Object.entries(valg.skyVarslet || {})) if (!(t > nå - DAG)) delete valg.skyVarslet[id];
  return valg;
}

/** Tjenestene Stack kjenner: fliser i oppsettet ({name, url}) og funnet i oppdagelsen. Bare http(s), uten dubletter. */
function tjenesterFraKv(kv, ekstra = []) {
  const ut = new Map();
  const legg = (navn, url) => {
    url = String(url || '').trim();
    if (!/^https?:\/\//i.test(url) || ut.has(url)) return;
    ut.set(url, { navn: String(navn || '').slice(0, 80), url });
  };
  const gå = (v, dybde) => {
    if (dybde > 12 || v == null) return;
    if (typeof v === 'string') {
      if (!/^\s*[[{]/.test(v)) return;
      try { gå(JSON.parse(v), dybde + 1) } catch (e) { /* vanlig tekst */ }
      return;
    }
    if (Array.isArray(v)) { for (const x of v) gå(x, dybde + 1); return }
    if (typeof v === 'object') {
      if (typeof v.url === 'string' && typeof v.name === 'string') legg(v.name, v.url);
      for (const x of Object.values(v)) gå(x, dybde + 1);
    }
  };
  for (const [k, v] of Object.entries(kv || {})) if (k !== 'labdeck-secrets') gå(v, 0);
  for (const i of ekstra || []) if (i && i.url) legg(i.name, i.url);
  return [...ut.values()].slice(0, 200);
}

/** Gyldig varsel-adresse (ntfy eller webhook): http(s), ikke metadata-adresser i skyen. Gir '' når tom, ellers kaster. */
function sjekkVarselUrl(u) {
  u = String(u || '').trim();
  if (!u) return '';
  let p; try { p = new URL(u) } catch (e) { throw new Error('Ugyldig adresse') }
  if (!/^https?:$/.test(p.protocol)) throw new Error('Adressen må begynne med https:// eller http://');
  if (/^(169\.254\.|\[?fe80:|metadata\.)/i.test(p.hostname) || p.username || p.password) throw new Error('Denne adressen kan ikke brukes');
  return p.href;
}

// ── Målinger (leser fra systemet) ────────────────────────────────────────────

const DISK_TYPER = /^(ext[234]|xfs|btrfs|zfs|f2fs|jfs|reiserfs|ntfs3?|exfat|fuseblk|fuse\.shfs|fuse\.mergerfs|nfs4?|cifs|smb3|virtiofs|9p)$/;
/** Monteringspunktene som er ekte disker (fra /proc/mounts). */
function monteringer(tekst) {
  const ut = [];
  for (const l of String(tekst || '').split('\n')) {
    const [, mp, type] = l.split(' ');
    if (!mp) continue;
    const sti = mp.replace(/\\040/g, ' ');
    if (/^\/(proc|sys|dev|run)(\/|$)/.test(sti) || /^\/etc\//.test(sti)) continue;
    if (DISK_TYPER.test(type) || (sti === '/' && type === 'overlay')) ut.push({ sti, type });
  }
  return ut;
}
/** Fyllingsgrad for hver disk. Samme disk montert flere steder telles én gang. */
function lesDisker({ mounts = () => fs.readFileSync('/proc/mounts', 'utf8'), statfs = fs.statfsSync, stat = fs.statSync, ekstra = [] } = {}) {
  let liste = [];
  try { liste = monteringer(mounts()) } catch (e) { liste = [{ sti: '/' }] }
  for (const s of ekstra) liste.push({ sti: s });
  const sett = new Set(), ut = [];
  for (const m of liste) {
    try {
      if (!stat(m.sti).isDirectory()) continue;
      const s = statfs(m.sti), størrelse = s.blocks * s.bsize, ledig = s.bavail * s.bsize;
      if (!(størrelse > 0)) continue;
      const nøkkel = s.blocks + ':' + s.bfree + ':' + s.bsize;
      if (sett.has(nøkkel)) continue;
      sett.add(nøkkel);
      ut.push({ navn: m.sti, størrelse, ledig });
    } catch (e) { /* ikke tilgang */ }
    if (ut.length >= 16) break;
  }
  return ut;
}

/**
 * De største mappene under røttene (bare ett nivå ned vises), med tidsgrense og grense for antall filer.
 * Gir {mapper: [{sti, størrelse}], ufullstendig}. Følger ikke symlenker og går ikke over til andre disker.
 */
async function størsteMapper(røtter, { frist = 4000, maksFiler = 200000, antall = 3 } = {}) {
  const slutt = Date.now() + frist, mapper = [];
  let filer = 0, ufullstendig = false;
  const mål = async (sti, dev) => {
    let sum = 0;
    const kø = [sti];
    while (kø.length) {
      if (Date.now() > slutt || filer > maksFiler) { ufullstendig = true; break }
      const d = kø.pop();
      let innhold;
      try { innhold = await fs.promises.readdir(d, { withFileTypes: true }) } catch (e) { continue }
      for (const e of innhold) {
        filer++;
        const p = path.join(d, e.name);
        if (e.isSymbolicLink()) continue;
        try {
          const s = await fs.promises.lstat(p);
          if (s.dev !== dev) continue;
          if (e.isDirectory()) kø.push(p); else sum += s.blocks ? s.blocks * 512 : s.size;
        } catch (er) { /* borte eller ikke tilgang */ }
      }
    }
    return sum;
  };
  for (const rot of røtter) {
    let barn, dev;
    try { dev = fs.statSync(rot).dev; barn = fs.readdirSync(rot, { withFileTypes: true }) } catch (e) { continue }
    for (const b of barn) {
      if (!b.isDirectory() || b.isSymbolicLink()) continue;
      const sti = path.join(rot, b.name);
      mapper.push({ sti, størrelse: await mål(sti, dev) });
      if (Date.now() > slutt) { ufullstendig = true; break }
    }
    if (Date.now() > slutt) break;
  }
  mapper.sort((a, b) => b.størrelse - a.størrelse);
  return { mapper: mapper.filter(m => m.størrelse > 0).slice(0, antall), ufullstendig };
}
/** Røttene som ligger på disken (lengste monteringspunkt som passer). */
function røtterFor(disk, røtter, disker) {
  const punkter = disker.map(d => d.navn).sort((a, b) => b.length - a.length);
  const hjem = sti => punkter.find(p => sti === p || sti.startsWith(p.replace(/\/$/, '') + '/')) || '/';
  const ut = røtter.filter(r => hjem(r) === disk.navn);
  return ut.length ? ut : [disk.navn];
}

/** Minne fra /proc/meminfo (MemAvailable regner med buffer og cache), ellers fra os. */
function lesMinne(tekst) {
  try {
    const t = tekst != null ? tekst : fs.readFileSync('/proc/meminfo', 'utf8');
    const f = n => { const m = new RegExp('^' + n + ':\\s+(\\d+)', 'm').exec(t); return m ? +m[1] * 1024 : NaN };
    const total = f('MemTotal'), tilgjengelig = f('MemAvailable');
    if (total > 0 && tilgjengelig >= 0) return { total, tilgjengelig };
  } catch (e) { /* ikke Linux */ }
  return { total: os.totalmem(), tilgjengelig: os.freemem() };
}

/** Sertifikatet til en https-adresse: {gyldigTil} eller {feil}. Godtar selvsignerte (vi leser bare datoen). */
function lesSert(url, ms = 5000) {
  return new Promise(ok => {
    let u; try { u = new URL(url) } catch (e) { return ok({ feil: 'ugyldig adresse' }) }
    const host = u.hostname.replace(/^\[|\]$/g, ''), port = +u.port || 443;
    const s = tls.connect({ host, port, servername: net.isIP(host) ? undefined : host, rejectUnauthorized: false, timeout: ms }, () => {
      const c = s.getPeerCertificate(); s.end();
      ok(c && c.valid_to ? { gyldigTil: c.valid_to } : { feil: 'fant ikke sertifikatet' });
    });
    s.on('timeout', () => { s.destroy(); ok({ feil: 'timeout' }) });
    s.on('error', e => ok({ feil: e.message }));
  });
}

/** Liten klient for Docker-socketen. */
function dockerKlient(sock) {
  const kall = (sti, metode = 'GET', ms = 8000) => new Promise((ok, nei) => {
    const rq = http.request({ socketPath: sock, path: sti, method: metode, timeout: ms }, r => {
      const c = []; r.on('data', d => c.push(d));
      r.on('end', () => {
        const t = Buffer.concat(c).toString();
        if (r.statusCode >= 400) return nei(new Error('Docker svarte ' + r.statusCode + (t ? ': ' + t.slice(0, 200) : '')));
        try { ok(t ? JSON.parse(t) : {}) } catch (e) { ok({}) }
      });
    });
    rq.on('timeout', () => rq.destroy(new Error('timeout'))); rq.on('error', nei); rq.end();
  });
  return { finnes: () => fs.existsSync(sock), kall };
}
/** Containerne med tilstand, helse og omstarter. Med medImage: spør registeret om et nyere image (daglig). */
async function lesDocker(d, { medImage = false, maks = 80 } = {}) {
  const liste = await d.kall('/containers/json?all=1');
  const ut = [];
  for (const c of liste.slice(0, maks)) {
    const navn = (c.Names && c.Names[0] || c.Id).replace(/^\//, '');
    const rad = { id: c.Id, navn, tilstand: c.State, helse: /\(unhealthy\)/.test(c.Status || '') ? 'unhealthy' : '', restarter: 0, startet: 0, image: c.Image, nyttImage: false };
    if (c.State === 'running' || c.State === 'restarting') {
      try {
        const i = await d.kall('/containers/' + c.Id + '/json');
        rad.restarter = i.RestartCount || 0;
        rad.startet = Date.parse(i.State && i.State.StartedAt) || 0;
        rad.helse = (i.State && i.State.Health && i.State.Health.Status) || rad.helse;
      } catch (e) { /* forsvant */ }
    }
    if (medImage && c.State === 'running' && c.Image && !/^sha256:/.test(c.Image)) {
      try {
        const img = await d.kall('/images/' + encodeURIComponent(c.ImageID) + '/json');
        const lokale = (img.RepoDigests || []).map(x => x.split('@')[1]);
        if (lokale.length) {
          const reg = await d.kall('/distribution/' + encodeURIComponent(c.Image) + '/json', 'GET', 15000);
          const fjern = reg && reg.Descriptor && reg.Descriptor.digest;
          rad.nyttImage = !!fjern && !lokale.includes(fjern);
        }
      } catch (e) { /* lokalt image, privat register eller uten nett */ }
    }
    ut.push(rad);
  }
  return ut;
}

// ── Selve tjenesten ──────────────────────────────────────────────────────────

/**
 * createHelse({dataDir, tjenester, ping, sub, dockerSock, backup, mapper, log, env})
 * tjenester(): [{navn, url}]; ping(url): {ok, ms, status, error}; sub(tekst): bytter inn ${HEMMELIGHETER};
 * backup(): {url, key} for Skjold Backup (tomt når den ikke er satt opp); mapper(): ekstra datamapper å skanne.
 * skyVarsel(liste): sender nye kritiske funn til Skjold Cloud (varslingssenteret); gir true når de er sendt.
 * Uavhengig av ntfy/webhook: hvert funn går dit høyst én gang per døgn.
 */
function createHelse({ dataDir, tjenester = () => [], ping, sub = s => s, dockerSock = '/var/run/docker.sock', backup = () => ({}), mapper = () => [],
  log = m => console.log('[Helse] ' + m), env = process.env, fetchImpl = fetch, målinger = {}, skyVarsel = null } = {}) {
  const FIL = path.join(dataDir, 'helse.json');
  const les = () => { try { return JSON.parse(fs.readFileSync(FIL, 'utf8')) } catch (e) { return {} } };
  const st = Object.assign({ utsatt: {}, ignorert: {}, varslet: {}, skyVarslet: {}, nede: {}, varselUrl: '', grupper: {} }, les());
  const lagre = () => { try { fs.writeFileSync(FIL + '.tmp', JSON.stringify(st, null, 2)); fs.renameSync(FIL + '.tmp', FIL) } catch (e) { log('Kunne ikke lagre: ' + e.message) } };
  const docker = målinger.docker || dockerKlient(dockerSock);
  const varselUrl = () => st.varselUrl || env.HELSE_VARSEL_URL || '';
  const mappeCache = {};   // disk → {t, mapper, ufullstendig}; skannes høyst én gang per døgn
  let kjører = null, tRask = null, tDag = null, dockerFeil = '', sisteDisker = [];

  async function sjekkDisk() {
    const disker = (målinger.disker || lesDisker)({ ekstra: String(env.HELSE_DISKER || '').split(',').map(s => s.trim()).filter(Boolean) });
    // Til hjerteslaget (helse.disk på statussiden i Skjold Cloud): høyst 10, de fulleste først.
    sisteDisker = disker.filter(d => d.størrelse > 0).map(d => ({ navn: String(d.navn).slice(0, 60), brukt: Math.max(0, d.størrelse - d.ledig), total: d.størrelse }))
      .sort((a, b) => b.brukt / b.total - a.brukt / a.total).slice(0, 10);
    const kjente = [dataDir, ...String(env.HELSE_MAPPER || '').split(',').map(s => s.trim()), ...mapper(),
      '/mnt/user/appdata', '/mnt/cache/appdata', '/var/lib/docker/volumes', '/srv', '/opt', '/home'].filter(s => s && fs.existsSync(s));
    for (const d of disker) {
      if (!diskNivå((1 - d.ledig / d.størrelse) * 100)) continue;
      const c = mappeCache[d.navn];
      if (!c || Date.now() - c.t > DAG) {
        const r = await størsteMapper(røtterFor(d, kjente, disker), { frist: +env.HELSE_SKANN_MS || 4000 });
        mappeCache[d.navn] = { t: Date.now(), ...r };
      }
      d.mapper = mappeCache[d.navn].mapper; d.ufullstendig = mappeCache[d.navn].ufullstendig;
    }
    return diskFunn(disker);
  }
  async function sjekkTjenester() {
    const liste = tjenester().slice(0, 100);
    const svar = [];
    for (let i = 0; i < liste.length; i += 8) {
      const bit = await Promise.all(liste.slice(i, i + 8).map(async t => {
        try { const r = await ping(t.url); return { ...t, ok: !!r.ok, ms: r.ms || 0, status: r.ok ? 0 : r.status, feil: r.error } }
        catch (e) { return { ...t, ok: false, feil: 'down' } }
      }));
      svar.push(...bit);
    }
    const { funn, teller } = tjenesteFunn(svar, st.nede);
    st.nede = teller;
    return funn;
  }
  async function sjekkDocker(medImage) {
    if (!docker.finnes()) return [];
    try { return dockerFunn(await lesDocker(docker, { medImage })) }
    catch (e) { if (e.message !== dockerFeil) log('Docker: ' + e.message); dockerFeil = e.message; return [] }
  }
  async function sjekkBackup() {
    const b = backup() || {};
    if (!b.url || !b.key) return [];
    const base = String(b.url).replace(/\/+$/, '');
    try {
      const r = await fetchImpl(base + '/api/widget', { headers: { 'x-api-key': b.key }, signal: AbortSignal.timeout(8000) });
      if (!r.ok) return backupFunn({ feil: r.status === 401 ? 'Feil API-nøkkel.' : 'Svarte med feil ' + r.status + '.' }, base);
      return backupFunn(await r.json(), base);
    } catch (e) { return backupFunn({ feil: 'Fikk ikke svar (' + (e.name === 'TimeoutError' ? 'timeout' : e.message) + ').' }, base) }
  }
  async function sjekkSerter() {
    const https = tjenester().filter(t => /^https:\/\//i.test(sub(t.url)));
    const sett = new Map();
    for (const t of https) { const u = sub(t.url); const v = vertAv(u); if (!sett.has(v)) sett.set(v, u) }
    const ut = [];
    // Knappen får bare vertsnavnet, så ingen hemmeligheter fra adressen havner i nettleseren.
    for (const [vert, url] of [...sett].slice(0, 60)) ut.push({ url: 'https://' + vert + '/', vert, ...(await (målinger.sert || lesSert)(url)) });
    return sertFunn(ut);
  }

  // Gruppene og hvor ofte de kjøres.
  const GRUPPER = {
    disk: { hvor: 'rask', kjør: sjekkDisk },
    tjenester: { hvor: 'rask', kjør: sjekkTjenester },
    docker: { hvor: 'rask', kjør: () => sjekkDocker(false) },
    minne: { hvor: 'rask', kjør: async () => minneFunn((målinger.minne || lesMinne)(), { last5: os.loadavg()[1], kjerner: os.cpus().length || 1 }) },
    backup: { hvor: 'rask', kjør: sjekkBackup },
    sert: { hvor: 'daglig', kjør: sjekkSerter },
    image: { hvor: 'daglig', kjør: async () => (await sjekkDocker(true)).filter(f => f.id.startsWith('docker-image:')) }
  };

  function alle() {
    const funn = [], sett = new Set();
    for (const [navn, g] of Object.entries(st.grupper)) {
      // Rask-gruppen docker gir ikke image-funn; image-gruppen gir bare dem. Ingen dubletter.
      for (const f of g.funn || []) if (!sett.has(f.id) && GRUPPER[navn]) { sett.add(f.id); funn.push({ ...f, sett: f.sett || g.t }) }
    }
    return funn;
  }

  async function varsle(liste) {
    const u = varselUrl();
    if (!u || !liste.length) return false;
    const tittel = liste.length === 1 ? liste[0].tittel : liste.length + ' kritiske funn i Skjold Stack';
    const tekst = liste.map(f => (liste.length > 1 ? '• ' + f.tittel + '\n' : '') + f.tekst + ' ' + f.forslag).join('\n\n');
    try {
      const r = await fetchImpl(sjekkVarselUrl(u), { method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(10000),
        headers: { Title: '=?UTF-8?B?' + Buffer.from(tittel).toString('base64') + '?=', Priority: '5', Tags: 'rotating_light', 'content-type': 'text/plain; charset=utf-8' },
        body: tekst });
      await r.arrayBuffer().catch(() => {});
      if (r.status >= 400) throw new Error('svarte ' + r.status);
      return true;
    } catch (e) { log('Varselet ble ikke sendt: ' + e.message); return false }
  }

  async function kjør(hvor = 'rask') {
    if (kjører) return kjører;
    kjører = (async () => {
      const nå = Date.now();
      for (const [navn, g] of Object.entries(GRUPPER)) {
        if (hvor !== 'alle' && g.hvor !== hvor) continue;
        try {
          const før = new Map(((st.grupper[navn] || {}).funn || []).map(f => [f.id, f.sett]));
          const funn = (await g.kjør()).map(f => ({ ...f, sett: før.get(f.id) || nå }));
          st.grupper[navn] = { t: nå, funn };
        } catch (e) { log(navn + ': ' + e.message) }
      }
      rydd(st, nå);
      const aktive = synlige(alle(), st, nå).aktive;
      const nye = tilVarsel(aktive, st.varslet, nå);
      if (nye.length && await varsle(nye)) for (const f of nye) st.varslet[f.id] = nå;
      const tilSky = skyVarsel ? tilVarsel(aktive, st.skyVarslet, nå) : [];
      if (tilSky.length) {
        try { if (await skyVarsel(tilSky)) for (const f of tilSky) st.skyVarslet[f.id] = nå }
        catch (e) { log('Varselet til Skjold Cloud ble ikke sendt: ' + e.message) }
      }
      lagre();
    })().finally(() => { kjører = null });
    return kjører;
  }

  function status() {
    const nå = Date.now(), s = synlige(alle(), st, nå), sist = Object.values(st.grupper).map(g => g.t || 0);
    return { ...s, sist: sist.length ? Math.max(...sist) : 0, kjører: !!kjører, varsel: !!varselUrl(), varselUrl: st.varselUrl,
      varselFraMiljø: !st.varselUrl && !!env.HELSE_VARSEL_URL, docker: docker.finnes(), handlinger: !/^(av|0|nei)$/i.test(env.HELSE_HANDLINGER || ''), backup: !!(backup() || {}).key, grenser: GRENSE };
  }
  const finn = id => alle().find(f => f.id === id);

  return {
    kjør, status,
    /** Diskene fra siste runde: [{navn, brukt, total}] (til hjerteslaget). */
    disker: () => sisteDisker.slice(),
    utsett(id, dager = 1) {
      const f = finn(id); if (!f) return { ok: false, feil: 'Fant ikke funnet' };
      st.utsatt[id] = { til: Date.now() + Math.min(Math.max(+dager || 1, 1), 30) * DAG, nivå: f.nivå }; lagre(); return { ok: true };
    },
    ignorer(id) { const f = finn(id); if (!f) return { ok: false, feil: 'Fant ikke funnet' }; st.ignorert[id] = f.nivå; lagre(); return { ok: true } },
    vis(id) { delete st.ignorert[id]; delete st.utsatt[id]; lagre(); return { ok: true } },
    settVarsel(u) {
      try { st.varselUrl = sjekkVarselUrl(u) } catch (e) { return { ok: false, feil: e.message } }
      lagre(); return { ok: true };
    },
    async testVarsel() {
      if (!varselUrl()) return { ok: false, feil: 'Ingen varsel-adresse er satt.' };
      const ok = await varsle([{ tittel: 'Test fra Skjold Stack', tekst: 'Varslene virker.', forslag: '' }]);
      return ok ? { ok: true } : { ok: false, feil: 'Varselet ble ikke sendt. Sjekk adressen.' };
    },
    // Knappen på et funn. Bare «Start på nytt» gjøres på serveren; resten gjør nettleseren.
    async handling(id) {
      const f = finn(id);
      if (!f || !f.knapp || f.knapp.handling !== 'restart') return { ok: false, feil: 'Denne handlingen finnes ikke' };
      if (/^(av|0|nei)$/i.test(env.HELSE_HANDLINGER || '')) return { ok: false, feil: 'Handlinger er slått av (HELSE_HANDLINGER=av).' };
      if (!docker.finnes()) return { ok: false, feil: 'Docker-socketen er ikke montert.' };
      try { await docker.kall('/containers/' + encodeURIComponent(f.knapp.verdi) + '/restart?t=10', 'POST', 30000) }
      catch (e) { return { ok: false, feil: 'Kunne ikke starte på nytt: ' + e.message } }
      log('Startet ' + f.tittel.split(' ')[0] + ' på nytt fra helsesjekken.');
      setTimeout(() => kjør('rask').catch(() => {}), 20000).unref?.();
      return { ok: true };
    },
    start() {
      if (/^(av|0|nei)$/i.test(env.HELSE || '')) { log('Helsesjekken er slått av (HELSE=av).'); return }
      const min = Math.max(+env.HELSE_MIN || 15, 1);
      const rask = () => kjør('rask').catch(e => log(e.message)), dag = () => kjør('daglig').catch(e => log(e.message));
      tRask = setTimeout(function løkke() { rask(); tRask = setTimeout(løkke, min * 60e3); tRask.unref?.() }, 30e3); tRask.unref?.();
      // Daglig: to minutter etter start hvis siste daglige runde er mer enn et døgn gammel, så hvert døgn.
      const sistDag = Math.max(0, ...['sert', 'image'].map(n => (st.grupper[n] || {}).t || 0));
      const først = Math.max(120e3, sistDag + DAG - Date.now());
      tDag = setTimeout(function løkke() { dag(); tDag = setTimeout(løkke, DAG); tDag.unref?.() }, først); tDag.unref?.();
    },
    stop() { clearTimeout(tRask); clearTimeout(tDag) }
  };
}

module.exports = { createHelse, GRENSE, diskNivå, sertDager, sertNivå, diskFunn, sertFunn, tjenesteFunn, dockerFunn, minneFunn, backupFunn,
  synlige, tilVarsel, rydd, tjenesterFraKv, sjekkVarselUrl, monteringer, lesDisker, størsteMapper, røtterFor, lesMinne, lesSert, bytes };
