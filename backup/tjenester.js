// Skjold Backup · Skjold-tjenestene: finnes av seg selv, og backupen settes opp med ett trykk.
//
// Når Backup er koblet til Skjold Cloud, spør den Skjold Cloud om de andre serverne på samme konto
// (GET /api/cloud/servers/<id>/naboer): Musikk, Drive, Bilder, Notat, Skriv, Media, Stack, Glimt og Skjoldlab. Ingen adresser
// eller nøkler å skrive inn. For hver tjeneste:
//
//   status     svarer den på /api/health (Tailscale-adressen først, så hjemmenettet, så Skjold-adressen)?
//   maskin     hvor den kjører: «Denne serveren» (mappa finnes i den lokale kilden), en maskin i tailnetet
//              (adressen er maskinens Tailscale-IP eller -navn), en maskin lagt til for hånd, eller hjemmemaskinen
//              til reserven.
//   forslag    jobber for Nattkopi-mappene (<data>/hytte/, databasekopiene hver natt), musikkspeilet (Musikk)
//              og reserven på hytta (Drive, Skriv, Notat, Bilder, Stack) når tjenesten kjører på en annen maskin.
//
// Skjold Musikk: Backup henter et tjenestetoken (scope backup.les) fra Skjold Cloud og spør Musikk om klyngen
// (GET /api/skjold/klynge). Klyngenøkkelen og adressen trengs ikke lenger.
//
// Skjold Drive: diskene medlemmene har koblet til Drive med Skjold Drive Lager (f.eks. TrueNAS hjemme hos dem) og
// slått på «Ta med i backup» for, blir forslag her (GET /api/skjold/lager med tjenestetoken). Jobben leser gjennom
// Drive (drive-disker.js), så Backup trenger ikke å nå TrueNAS.
'use strict';
const fs = require('fs'), path = require('path'), os = require('os');
const STANDARD_MBIT = (() => { try { return require('./drive-disker').STANDARD_MBIT } catch (e) { return 20 } })();

// Hvor Nattkopi legger databasekopiene (Unraid-malene i install/unraid). Flere tjenester kan dele mappe.
// filer: jobben tar hele mappa over nattkopi-mappa (databasekopiene og de opplastede filene), med unntakene i «unntak».
// Skjoldlab lager kopiene selv (data/hytte/db/, kl. 02:20), og de levende databasene øverst i data-mappa hoppes over.
const LAB_UNNTAK = ['/*.db', '/*.db-wal', '/*.db-shm', '/*.db-journal', '/*.sqlite', '/*.sqlite3', '/*.sqlite-wal', '/*.sqlite-shm', '/*.sqlite3-wal', '/*.sqlite3-shm',
  '/system-backups/', '/backups/', '/update/', '/.ops51-stage/', '/.ops51-cache/', '/.ops51-restore/', '/.restore-*/', '/.old-*/', '/hytte/.ny-*/', '/hytte/.gammel-*/',
  '/cache/', '/img-cache/', '/tts-cache/', '*.tmp'];
const KATALOG = {
  'skjold-musikk': { navn: 'Skjold Musikk', gruppe: 'skjold', nattkopi: '/mnt/user/appdata/skjold/hytte', speil: '/mnt/user/media/musikk' },
  'skjold-media': { navn: 'Skjold Media', gruppe: 'skjold', nattkopi: '/mnt/user/appdata/skjold/hytte' },
  'skjold-stack': { navn: 'Skjold Stack', gruppe: 'skjold', nattkopi: '/mnt/user/appdata/skjold/hytte', reserve: 'stack' },
  'skjold-drive': { navn: 'Skjold Drive', gruppe: 'drive', nattkopi: '/mnt/user/appdata/skjold-drive/hytte', reserve: 'drive' },
  'skjold-skriv': { navn: 'Skjold Skriv', gruppe: 'dokumenter', nattkopi: '/mnt/user/appdata/skjold-dokumenter/hytte', reserve: 'skriv' },
  'skjold-notat': { navn: 'Skjold Notat', gruppe: 'dokumenter', nattkopi: '/mnt/user/appdata/skjold-dokumenter/hytte', reserve: 'notat' },
  'skjold-bilder': { navn: 'Skjold Bilder', gruppe: 'bilder', nattkopi: '/mnt/user/appdata/skjold-bilder/hytte', reserve: 'bilder' },
  'skjold-glimt': { navn: 'Skjold Glimt', gruppe: 'glimt', nattkopi: '/mnt/user/appdata/skjold-glimt/hytte' },
  'skjold-lab': { navn: 'Skjoldlab', gruppe: 'lab', nattkopi: '/mnt/user/appdata/homelab-os/hytte', filer: true, unntak: LAB_UNNTAK },
};
const REKKEFØLGE = Object.keys(KATALOG);
const trim = u => String(u || '').replace(/\/+$/, '');
const vert = u => { try { return new URL(u).hostname.replace(/^\[|\]$/g, '') } catch (e) { return '' } };
const egneIp = () => new Set(Object.values(os.networkInterfaces()).flat().filter(Boolean).map(a => a.address));

module.exports = function tjenester(ctx) {
  const { cfg, saveCfg, log } = ctx;
  const fetchFn = ctx.fetch || fetch;
  let liste = [], at = 0, feil = '', henter = null;
  let disker = [];           // [{ server_id, drive, disk }] fra Skjold Drive (disker med «Ta med i backup»)
  const helse = new Map();   // server_id → { ok, url, at, versjon }

  // Adressene vi prøver, i rekkefølge: Tailscale, hjemmenettet (ikke Docker-interne 172.17–31), Skjold-adressen.
  const adresser = s => [...(s.urls.tailscale || []), ...(s.urls.local || []).filter(u => !/^172\.(1[7-9]|2\d|3[01])\./.test(vert(u))), s.urls.remote].filter(Boolean).map(trim);

  async function sjekkHelse(s) {
    for (const u of adresser(s)) {
      try {
        const r = await fetchFn(u + '/api/health', { signal: AbortSignal.timeout(3000) });
        if (r.ok) { const j = await r.json().catch(() => ({})); helse.set(s.server_id, { ok: true, url: u, at: Date.now(), versjon: j.version || '' }); return }
      } catch (e) { /* prøv neste */ }
    }
    helse.set(s.server_id, { ok: false, url: '', at: Date.now() });
  }

  async function oppdater() {
    const c = ctx.cloud && ctx.cloud();
    if (!c || !c.connected()) { liste = []; feil = ''; return liste }
    if (henter) return henter;
    henter = (async () => {
      try {
        liste = (await c.naboer('')).filter(s => KATALOG[s.kind]);
        feil = ''; at = Date.now();
        await Promise.all(liste.map(sjekkHelse));
        disker = await hentDisker(c);
      } catch (e) { feil = e.message }
      ctx.emit && ctx.emit('tjenester', {});
      return liste;
    })().finally(() => { henter = null });
    return henter;
  }

  // Diskene i Skjold Drive som er med i backup. En Drive som ikke svarer eller er eldre (404), gir ingen disker.
  async function hentDisker(c) {
    const ut = [];
    for (const s of liste.filter(x => x.kind === 'skjold-drive')) {
      const h = helse.get(s.server_id);
      if (!h || !h.ok) continue;
      try {
        const { token } = await c.tjenestetoken(s.server_id, 'backup.les');
        const r = await fetchFn(h.url + '/api/skjold/lager', { headers: { authorization: 'Bearer ' + token }, signal: AbortSignal.timeout(6000) });
        if (!r.ok) continue;
        const j = await r.json();
        for (const d of j.disks || []) ut.push({ server_id: s.server_id, drive: s.navn || s.name || 'Skjold Drive', disk: d });
      } catch (e) { /* Drive uten disker, eller ikke koblet */ }
    }
    return ut;
  }

  /** Adressen til Drive og et ferskt tjenestetoken (backup.les), for jobbene i drive-disker.js. */
  async function tilgang(serverId) {
    const c = ctx.cloud && ctx.cloud();
    if (!c || !c.connected()) throw new Error('Skjold Backup er ikke koblet til Skjold Cloud');
    if (!liste.some(s => s.server_id === serverId)) await oppdater();
    const s = liste.find(x => x.server_id === serverId);
    if (!s) throw new Error('Finner ikke Skjold Drive på Skjold-kontoen');
    let h = helse.get(serverId);
    if (!h || !h.ok) { await sjekkHelse(s); h = helse.get(serverId) }
    if (!h || !h.ok) throw new Error('Skjold Drive svarer ikke');
    const { token } = await c.tjenestetoken(serverId, 'backup.les');
    return { url: h.url, token };
  }

  // Hvor tjenesten kjører, sett herfra. Gir { node, sti, hvorfor } eller { node: '' } når vi ikke vet.
  function maskin(s, sti) {
    // 1. Mappa finnes i den lokale kilden (Backup kjører på samme Unraid, /kilde = /mnt/user)
    if (ctx.LOCAL && ctx.SOURCE_ROOT && sti.startsWith('/mnt/user/')) {
      const lokal = path.join(ctx.SOURCE_ROOT, sti.slice('/mnt/user/'.length));
      if (fs.existsSync(path.dirname(lokal))) return { node: ctx.LOCAL, sti: lokal, hvorfor: 'denne serveren' };
    }
    const verter = new Set(adresser(s).map(vert).filter(Boolean));
    const tn = ctx.tailnet ? ctx.tailnet() : { peers: [] };
    // 2. En maskin i tailnetet (Tailscale-IP eller -navn)
    const peer = (tn.peers || []).find(p => verter.has(p.ip) || (p.dns && verter.has(p.dns)) || verter.has(p.name));
    if (peer) return { node: peer.name, sti, hvorfor: 'tailnet' };
    // 3. En maskin lagt til for hånd med samme adresse
    const manuell = Object.entries(cfg.nodes || {}).find(([, n]) => n.host && verter.has(n.host));
    if (manuell) return { node: manuell[0], sti, hvorfor: 'maskin' };
    // 4. Denne maskinen (samme IP), men uten lokal kilde: ingen jobb her
    if ([...verter].some(v => egneIp().has(v))) return { node: '', sti, hvorfor: 'samme maskin uten lokal kilde' };
    // 5. Hjemmemaskinen til reserven
    const r = cfg.reserve || {};
    if (r.hjemNode) return { node: r.hjemNode, sti, hvorfor: 'reserven' };
    return { node: '', sti, hvorfor: 'ukjent' };
  }

  // Forslagene til veiviseren: alle merket, utenom det som allerede finnes.
  function forslag() {
    const ut = [], sett = new Set();
    const jobbFinnes = (node, sti) => (cfg.jobs || []).some(j => j.node === node && trim(j.path) === trim(sti));
    const r = cfg.reserve || { tjenester: {} };
    for (const kind of REKKEFØLGE) for (const s of liste.filter(x => x.kind === kind)) {
      const k = KATALOG[kind], m = maskin(s, k.nattkopi);
      if (!m.node) continue;
      // Nattkopi-mappa: én jobb per maskin og mappe, selv om flere tjenester deler den. Med «filer» hele data-mappa.
      const sti = k.filer ? path.dirname(m.sti) : m.sti;
      const nøkkel = 'jobb|' + m.node + '|' + sti;
      if (!sett.has(nøkkel)) {
        sett.add(nøkkel);
        const deler = liste.filter(x => KATALOG[x.kind] && KATALOG[x.kind].nattkopi === k.nattkopi && maskin(x, k.nattkopi).node === m.node).map(x => KATALOG[x.kind].navn);
        ut.push({ id: ctx.slug('nattkopi-' + k.gruppe + (m.node === ctx.LOCAL ? '' : '-' + m.node)), type: 'jobb', node: m.node, path: sti, excludes: k.unntak || [],
          label: (k.filer ? 'Databasene og filene: ' : 'Databasene: ') + [...new Set(deler)].join(', '),
          why: k.filer ? `Data-mappa ${sti} på ${m.node}: databasekopiene fra hver natt (${path.basename(m.sti)}/db/) og de opplastede filene, uten de levende databasene`
            : `Nattkopi-mappa ${m.sti} på ${m.node} (kopiene fra hver natt)`, finnes: jobbFinnes(m.node, sti) });
      }
      const borte = m.node !== ctx.LOCAL;
      // Musikkspeilet: musikkfilene hit, så Skjold Musikk her har alle sangene (bare fra en annen maskin)
      if (k.speil && borte) {
        const finnes = (cfg.mirrors || []).some(x => x.node === m.node && trim(x.path) === trim(k.speil));
        ut.push({ id: ctx.slug('musikk-' + m.node), type: 'speil', node: m.node, path: k.speil, dest: path.join(ctx.DEST_ROOT, 'reserve', 'musikk', 'musikk'),
          label: 'Musikkspeil fra ' + m.node, why: `Musikkfilene i ${k.speil} hit hvert 15. minutt, for Skjold Musikk på dette stedet`, finnes });
      }
      // Reserven: kopi av tjenesten her, som kan ta over hvis hjemmeserveren går ned
      if (k.reserve && borte && ctx.reserveTjenester && ctx.reserveTjenester[k.reserve]) {
        const o = (r.tjenester || {})[k.reserve] || {};
        ut.push({ id: 'reserve-' + k.reserve, type: 'reserve', node: m.node, reserve: k.reserve, label: 'Reserve: ' + k.navn,
          why: `Kopi av databasen og filene hvert 5. og 15. minutt fra ${m.node}. Kan ta over med «Ta over nå».`, finnes: !!(r.på && o.på) });
      }
    }
    // Eksterne disker i Drive (medlemmet har slått på «Ta med i backup»). Leses gjennom Drive, om natten.
    for (const x of disker) {
      const d = x.disk, eier = (d.owner && (d.owner.name || d.owner.username)) || '';
      ut.push({ id: ctx.slug('disk-' + d.name + '-' + d.id.slice(0, 6)), type: 'disk', node: 'Skjold Drive', path: '/disker/' + d.name,
        label: `Disk: ${d.name}${eier ? ' (' + eier + ')' : ''}`,
        why: `Filene på disken ${eier ? 'til ' + eier + ' ' : ''}gjennom ${x.drive}${d.online ? '' : ' (ikke tilkoblet nå)'}. Hver natt kl. 01:30, høyst ${STANDARD_MBIT} Mbit/s, fortsetter etter brudd.`,
        finnes: (cfg.jobs || []).some(j => j.kilde && j.kilde.disk_id === d.id),
        kilde: { type: 'drive-disk', server_id: x.server_id, disk_id: d.id, navn: d.name, eier, mbit: STANDARD_MBIT } });
    }
    return ut;
  }

  // Lager det som er valgt. valgt: id-ene fra forslag(). Gir { laget: [...], feil: [...] }.
  function settOpp(valgt, { time = '03:15', retentionDays = 30 } = {}) {
    const vil = new Set(valgt), laget = [], feilet = [];
    let reserveEndret = false;
    for (const f of forslag()) {
      if (!vil.has(f.id) || f.finnes) continue;
      if (f.type === 'jobb') {
        const r = ctx.upsertJob({ node: f.node, path: f.path, id: f.id, excludes: f.excludes || [], level: cfg.settings.defaultLevel || 6, retentionDays, schedule: { type: 'daily', time } });
        if (r.error) feilet.push({ id: f.id, label: f.label, error: r.error }); else laget.push({ id: f.id, type: f.type, label: f.label });
      } else if (f.type === 'speil') {
        cfg.mirrors = cfg.mirrors || [];
        let id = f.id, n = 2;
        while (cfg.mirrors.some(x => x.id === id)) id = f.id + '-' + n++;
        cfg.mirrors.push({ id, node: f.node, path: f.path, dest: f.dest, every: 15, delete: false, skjold: true, enabled: true, created: Date.now() });
        laget.push({ id, type: f.type, label: f.label });
      } else if (f.type === 'disk') {
        const r = ctx.upsertJob({ node: f.node, path: f.path, id: f.id, kilde: f.kilde, excludes: [], level: cfg.settings.defaultLevel || 6, retentionDays, schedule: { type: 'daily', time: '01:30' } });
        if (r.error) feilet.push({ id: f.id, label: f.label, error: r.error }); else laget.push({ id: f.id, type: f.type, label: f.label });
      } else if (f.type === 'reserve') {
        const R = cfg.reserve; R.tjenester = R.tjenester || {};
        R.tjenester[f.reserve] = { ...(R.tjenester[f.reserve] || {}), på: true };
        if (!R.hjemNode) R.hjemNode = f.node;
        R.på = true; reserveEndret = true;
        laget.push({ id: f.id, type: f.type, label: f.label });
      }
    }
    saveCfg();
    if (reserveEndret && ctx.startReserve) ctx.startReserve();
    if (laget.length) log('Skjold-tjenester: satt opp ' + laget.map(x => x.label).join(', '), 'ok');
    return { laget, feil: feilet };
  }

  // Skjold Musikk-klyngen med tjenestetoken. Gir null når Musikk ikke er funnet.
  async function musikkStatus() {
    const c = ctx.cloud && ctx.cloud();
    if (!c || !c.connected()) return null;
    if (!at || Date.now() - at > 10 * 60e3) await oppdater();
    const m = liste.find(s => s.kind === 'skjold-musikk');
    if (!m) return null;
    const { token } = await c.tjenestetoken(m.server_id, 'backup.les');
    const h = helse.get(m.server_id);
    const kandidater = [...new Set([h && h.url, ...adresser(m)].filter(Boolean))];
    let sisteFeil = 'svarer ikke';
    for (const u of kandidater) {
      try {
        const r = await fetchFn(u + '/api/skjold/klynge', { headers: { authorization: 'Bearer ' + token }, signal: AbortSignal.timeout(6000) });
        if (r.status === 404) { sisteFeil = 'Skjold Musikk må oppdateres for å vise klyngen uten nøkkel'; continue }
        if (!r.ok) { sisteFeil = 'Skjold Musikk svarte ' + r.status; continue }
        const j = await r.json();
        helse.set(m.server_id, { ok: true, url: u, at: Date.now(), versjon: j.version || (h && h.versjon) || '' });
        return { url: u, navn: m.navn || m.name, klynge: !!j.enabled, data: j.enabled ? j : null };
      } catch (e) { sisteFeil = e.message }
    }
    throw new Error(sisteFeil);
  }

  function visning() {
    const c = ctx.cloud && ctx.cloud();
    return {
      cloud: !!(c && c.connected()), at, feil,
      tjenester: liste.map(s => {
        const h = helse.get(s.server_id) || null, m = maskin(s, (KATALOG[s.kind] || {}).nattkopi || '');
        return { server_id: s.server_id, kind: s.kind, produkt: KATALOG[s.kind].navn, navn: s.navn || s.name, versjon: (h && h.versjon) || s.version || '',
          adresse: (h && h.url) || s.urls.remote || (s.urls.local || [])[0] || '', svarer: h ? h.ok : null, sist_sett: s.sist_sett || null, maskin: m.node, hvorfor: m.hvorfor };
      }),
      forslag: forslag(),
      disker: disker.map(x => ({ server_id: x.server_id, drive: x.drive, id: x.disk.id, navn: x.disk.name, eier: x.disk.owner, online: !!x.disk.online })),
    };
  }

  const t = setInterval(() => oppdater().catch(() => {}), 10 * 60e3); t.unref && t.unref();
  return { oppdater, forslag, settOpp, musikkStatus, visning, tilgang, KATALOG, liste: () => liste, disker: () => disker };
};
module.exports.KATALOG = KATALOG;
