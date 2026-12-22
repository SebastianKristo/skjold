// Egen prosess i et isolert volum. Ingen tilgang til Lab-databasen eller til den gamle importen.
import { ImapFlow } from 'imapflow';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { readFile, writeFile, rename } from 'node:fs/promises';
import { setTimeout as pause } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { probeCert, tlsOptions } from './imap-tls.js';

const mapper = { receipt: 'Kvitteringer', order: 'Ordre', invoice: 'Faktura', credit_note: 'Kreditnota' };
const fil = '/data/finanspost.json';
async function lagre(c) {
  await writeFile(fil + '.ny', JSON.stringify(c), { mode: 0o600 });
  await rename(fil + '.ny', fil);
}
async function sky(c, data = {}) {
  const r = await fetch(c.origin + '/api/cloud/servers/' + c.server + '/mail/finance/inn', {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(30000),
    headers: { ...(c.konto ? { 'x-skjold-konto': c.konto, 'x-skjold-provider': c.provider } : {}), authorization: 'Bearer ' + c.token, 'content-type': 'application/json' },
    body: JSON.stringify({ provider: c.provider, ...data }),
  });
  if (!r.ok) throw Error('Cloud svarte ' + r.status);
  return r.json();
}
function adresse(provider) {
  return provider === 'proton' ? { host: 'protonmail-bridge', port: 143, security: 'starttls' }
    : { host: 'imap.gmail.com', port: 993, security: 'tls' };
}
async function medPost(c, fn) {
  const { host, port } = adresse(c.provider);
  const proton = c.provider === 'proton';
  const client = new ImapFlow({ host, port, secure: !proton, doSTARTTLS: proton || undefined,
    auth: { user: c.user, pass: c.pass }, logger: false, tls: tlsOptions(c.pin),
    connectionTimeout: 12000, socketTimeout: 45000 });
  client.on('error', () => client.close());
  try {
    await client.connect();
    return await fn(client);
  } finally { client.close(); }
}
export function finnMapper(list, kinds) {
  return Object.fromEntries(kinds.map(kind => {
    const navn = 'Skjold-' + mapper[kind];
    const hit = list.find(x => x.path === navn || x.path === 'Folders/' + navn);
    if (!hit || !mapper[kind]) throw Error('Opprett mappen ' + navn);
    return [kind, hit.path];
  }));
}

export async function neste(client, c) {
  for (const [kind, path] of Object.entries(c.folders)) {
    const box = await client.mailboxOpen(path, { readOnly: true });
    if (!box.exists) continue;
    const key = kind + ':' + String(box.uidValidity);
    const last = c.positions[key] || 0;
    const ids = await client.search({ uid: (last + 1) + ':*' }, { uid: true });
    if (!Array.isArray(ids)) throw Error('IMAP-søk feilet');
    const uid = ids.filter(id => id > last).sort((a, b) => a - b)[0];
    if (!uid) continue;
    const meta = await client.fetchOne(String(uid), { size: true, envelope: true }, { uid: true });
    if (!meta?.envelope?.messageId || !meta.size || meta.size > 6 * 1024 * 1024)
      throw Error('Bilag mangler Message-ID eller er større enn 6 MiB');
    const msg = await client.fetchOne(String(uid), { source: true }, { uid: true });
    if (!msg?.source?.length || msg.source.length !== meta.size) throw Error('Ufullstendig melding');
    return { kind, eml: msg.source.toString('base64'), key, uid };
  }
}

export async function synk(c, send = sky, les = medPost, skriv = lagre) {
  const s = await send(c);
  if (s.busy) return;
  // Vent på kvittering fra Finans. En utløpt levering sendes på nytt.
  if (c.pending && s.cursor === c.pending.next) {
    c.positions[c.pending.key] = c.pending.uid;
    delete c.pending;
    await skriv(c);
  }
  const bilag = await les(c, client => neste(client, c));
  if (!bilag) return;
  const { key, uid, kind, eml } = bilag;
  if (c.server === 'srv_lokal') {
    if (!s.kinds.includes(kind) || process.env.SKJOLD_APP !== 'finans') throw Error('Mangler tilgang');
    const { importMessage } = await import('../finans/mail.js');
    const { ingestReceipt } = await import('../finans/routes.js');
    const { runAsUser } = await import('../settings.js');
    const { OWNER } = await import('../db.js');
    await runAsUser(OWNER, () => importMessage(Buffer.from(eml, 'base64'), {
      folder: 'Skjold Cloud',
      ingest: item => ingestReceipt({ ...item, meta: { ...item.meta, kind } }),
    }));
    c.positions[key] = uid;
    return skriv(c);
  }
  const r = await send(c, { cursor: s.cursor, kind, eml });
  if (!r.next) throw Error('Mangler kvittering');
  c.pending = { key, uid, next: r.next };
  await skriv(c);
}
async function oppsett() {
  if (!process.stdin.isTTY) throw Error('Kjør kommandoen i en interaktiv terminal');
  let skjult = false;
  const output = new Writable({ write(data, enc, done) { if (!skjult) process.stdout.write(data); done(); } });
  const rl = createInterface({ input: process.stdin, output, terminal: true, historySize: 0 });
  const hemmelig = async navn => {
    console.log(navn + ' (skjult)');
    skjult = true;
    const verdi = (await rl.question('')).trim();
    skjult = false;
    console.log();
    return verdi;
  };
  try {
    const url = new URL(await rl.question('HTTPS-adresse til din Skjold Cloud: '));
    if (url.protocol !== 'https:' || url.username || url.password) throw Error('Bruk HTTPS uten brukernavn');
    const provider = (await rl.question('Leverandør (proton/gmail): ')).trim();
    const kode = await hemmelig('Lesernøkkel fra Cloud');
    if (!['proton','gmail'].includes(provider) || !/^srv_[a-z0-9]+\.[A-Za-z0-9]{48}$/.test(kode)) throw Error('Sjekk leverandør og nøkkel');
    const [server, token] = kode.split('.');
    const c = { origin: url.origin, server, token, provider, positions: {} };
    if (server === 'srv_lokal') {
      if (process.env.SKJOLD_APP !== 'finans') throw Error('Kjør oppsett i skjold-finans');
      c.konto = (await rl.question('Skjold-kontoens e-postadresse (bilag lagres hos lokal hovedbruker): ')).trim();
    }
    const s = await sky(c, { probe: true });
    if (provider === 'proton') {
      c.pin = await probeCert(adresse(provider));
      console.log('Sertifikat fra lokal Bridge:', c.pin.fingerprint);
      if ((await rl.question('Har du kontrollert fingeravtrykket? Skriv ja: ')).trim() !== 'ja') return;
    }
    c.user = (await rl.question('IMAP-brukernavn: ')).trim();
    c.pass = await hemmelig(provider === 'proton' ? 'IMAP-passord fra Bridge' : 'App-passord fra Google');
    if (provider === 'gmail') c.pass = c.pass.replaceAll(' ', '');
    c.folders = await medPost(c, async client => finnMapper(await client.list(), s.kinds));
    console.log('Bare disse mappene blir delt med Finans:', Object.values(c.folders).join(', '));
    if ((await rl.question('Tillat deling av alt i disse mappene? Skriv ja: ')).trim() !== 'ja') return;
    await lagre(c);
    console.log(c.konto ? 'Postkassen er kontrollert. Finans starter leseren automatisk.' : 'Postkassen er kontrollert. Start finanspost i Docker Compose.');
  } finally { rl.close(); }
}
async function start() {
  if (process.argv[2] === 'oppsett') return oppsett();
  for (;;) {
    try { await synk(JSON.parse(await readFile(fil, 'utf8'))); }
    catch (e) { console.error('Import stoppet.', /^(Cloud svarte \d+|Bilag mangler)/.test(e.message) ? e.message : 'Kontroller tilkobling og mapper.'); }
    await pause(120000);
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  start().catch(e => {
    console.error(/^(Opprett mappen Skjold-|Cloud svarte |Sjekk leverandør)/.test(e.message) ? e.message : 'Kunne ikke koble til. Sjekk HTTPS-adressen, innloggingen og IMAP-serveren.');
    process.exitCode = 1;
  });
