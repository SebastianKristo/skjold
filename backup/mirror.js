// Skjold Backup · Speil og Skjold Musikk
//
// «Speil» er vanlige filkopier (ikke det komprimerte arkivet): en mappe på en node hentes med rsync over SSH
// (eller rett fra disken når noden er den lokale kilden, «Denne serveren») til en mappe her, så filene kan brukes direkte. Brukes til musikkbiblioteket, slik at Navidrome på
// hytta har de samme sangene som hjemme og Skjold Musikk kan ta over hvis hjemmeserveren går ned.
//
// Skjold Musikk-koblingen: Skjold Backup viser hvem som leder klyngen, og Skjold ber Skjold Backup sende musikk som ble
// lastet ned her mens hytta ledet, tilbake hjem («send tilbake») før hjem tar over igjen.
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { spawn } = require('child_process');

module.exports = function mirror(ctx) {
  const { cfg, saveCfg, log, emit, sshArgs, sshTarget, nodeByName, DEST_ROOT } = ctx;
  const isLocal = ctx.isLocal || (() => false);
  cfg.mirrors = cfg.mirrors || [];
  cfg.skjold = cfg.skjold || {};
  if (!cfg.skjoldKey) { cfg.skjoldKey = crypto.randomBytes(20).toString('hex'); saveCfg() }
  let running = null; const queue = [];
  let skjoldState = { at: 0, data: null, error: null };

  const destOf = m => m.dest || path.join(DEST_ROOT, 'speil', m.id);
  const view = m => ({
    id: m.id, node: m.node, path: m.path, dest: destOf(m), every: m.every || 15, delete: !!m.delete, skjold: !!m.skjold, enabled: m.enabled !== false,
    last: m.last || null, lastPush: m.lastPush || null, stats: m.stats || null,
    status: running && running.id === m.id ? 'running' : queue.some(x => x.id === m.id) ? 'queued' : m.last ? m.last.status : 'scheduled',
    running: running && running.id === m.id ? { dir: running.dir, start: running.start } : null,
    nextAt: m.enabled === false ? null : (m.lastStart || 0) + (m.every || 15) * 60e3,
  });

  function rsync(args) {
    return new Promise((ok, no) => {
      const p = spawn('rsync', args); let out = '', err = '';
      p.stdout.on('data', d => { out += d; if (out.length > 4e6) out = out.slice(-1e6) });
      p.stderr.on('data', d => { err += d; if (err.length > 1e6) err = err.slice(-2e5) });
      p.on('error', e => no(new Error(e.code === 'ENOENT' ? 'rsync er ikke installert her' : e.message)));
      p.on('close', code => (code === 0 || code === 24) ? ok({ out, vanished: code === 24 }) : no(new Error((err.trim().split('\n').pop() || `rsync avsluttet med ${code}`))));
      if (running) running.proc = p;
    });
  }
  const stat = (out, label) => { const m = new RegExp(label + ':\\s*([\\d,.]+)').exec(out); return m ? Number(m[1].replace(/[,.](?=\d{3})/g, '').replace(',', '.')) : null };

  // Speilet er vanlige filkopier: eier og gruppe settes ikke. På en nettverksdisk (SMB/NFS) eller i en container uten
  // fulle rettigheter (LXC) feiler chown, og rsync avsluttet da med kode 23 hver gang selv om alle filene kom over.
  const EIER = ['--no-owner', '--no-group'];

  // dir: 'pull' (node → her) eller 'push' (her → node, aldri sletting, overskriver ikke nyere filer der)
  async function run(m, dir) {
    const lokal = isLocal(m.node), local = destOf(m).replace(/\/+$/, '') + '/';
    let remote, base;
    if (lokal) {
      // Lokal kilde: vanlig rsync mellom to mapper i containeren, uten SSH.
      if (!ctx.under(m.path, ctx.SOURCE_ROOT)) throw new Error(`Mappa må ligge under ${ctx.SOURCE_ROOT}`);
      remote = m.path.replace(/\/+$/, '') + '/'; base = ['-a', ...EIER, '--partial', '--stats', '-W'];
    } else {
      const t = sshTarget(m.node), e = 'ssh ' + sshArgs(t).slice(0, -1).map(a => /[\s'"]/.test(a) ? `'${a}'` : a).join(' ');
      remote = `${t.addr}:${m.path.replace(/\/+$/, '')}/`; base = ['-a', ...EIER, '--partial', '--stats', ...(ctx.rsyncValg ? ctx.rsyncValg(m.node) : []), '-e', e];
    }
    fs.mkdirSync(local, { recursive: true });
    const args = dir === 'pull'
      ? [...base, ...(m.delete ? ['--delete-after'] : []), remote, local]
      : [...base, '--update', local, remote];
    let r;
    try { r = await rsync(args) }
    catch (e) {
      if (dir === 'push' && require('./lesetilgang').avvist(e.message)) throw new Error(`${m.node} gir bare lesetilgang (slik det skal være). Skjold Musikk hjemme henter musikken fra hytta selv, eller kopier mappa ${destOf(m)} hjem.`);
      throw e;
    }
    const reg = /Number of files:[^\n]*?reg: ([\d,.]+)/.exec(r.out);
    return { files: reg ? Number(reg[1].replace(/[,.]/g, '')) : stat(r.out, 'Number of files'), sent: stat(r.out, 'Number of regular files transferred'), bytes: stat(r.out, 'Total file size'), moved: stat(r.out, 'Total transferred file size'), vanished: r.vanished };
  }

  function enqueue(m, dir, why) {
    if ((running && running.id === m.id && running.dir === dir) || queue.some(x => x.id === m.id && x.dir === dir)) return false;
    const n = nodeByName(m.node); if (n && !n.online) { log(m.node, `speil ${m.id} venter på node`, 'warn'); return 'waiting' }
    queue.push({ id: m.id, dir, why }); setImmediate(next); emit('mirror.status', { id: m.id, status: 'queued' }); return true;
  }
  async function next() {
    if (running || !queue.length) return;
    const { id, dir, why } = queue.shift(), m = cfg.mirrors.find(x => x.id === id); if (!m) return next();
    running = { id, dir, start: Date.now() }; if (dir === 'pull') m.lastStart = running.start;
    log(ctx.selfName(), dir === 'pull' ? `speiler ${m.node}:${m.path} → ${destOf(m)} (${why})` : `sender ${m.id} tilbake til ${m.node} (${why})`, 'run');
    emit('mirror.status', { id, status: 'running' });
    let rec;
    try {
      const s = await run(m, dir);
      rec = { status: s.vanished ? 'warn' : 'ok', end: Date.now(), message: `${s.sent ?? 0} ${s.sent === 1 ? 'fil' : 'filer'} overført · ${fmtB(s.moved)}`, files: s.files, bytes: s.bytes };
      if (dir === 'pull') m.stats = { files: s.files, bytes: s.bytes, at: Date.now() };
    } catch (e) { rec = { status: 'fail', end: Date.now(), message: e.message } }
    if (dir === 'pull') m.last = rec; else m.lastPush = rec;
    saveCfg(); log(ctx.selfName(), `${m.id}: ${rec.message}`, rec.status);
    running = null; emit('mirror.status', { id, status: rec.status }); next();
  }

  setInterval(() => {
    for (const m of cfg.mirrors) if (m.enabled !== false && Date.now() - (m.lastStart || 0) >= (m.every || 15) * 60e3) enqueue(m, 'pull', 'plan');
  }, 30e3).unref();

  // ── Skjold Musikk-klyngen: hent status med klyngenøkkelen (samme signering som Skjold bruker) ──
  function signed(urlPath, method = 'GET') {
    const now = Date.now(), mac = crypto.createHmac('sha256', cfg.skjold.key).update(`${now}\n${method}\n${urlPath}`).digest('base64url');
    return { 'x-skjold-cluster': `${now}.${mac}`, 'x-skjold-from': 'hytte' };
  }
  async function pollSkjold() {
    // Uten adresse og nøkkel for hånd: finn Skjold Musikk via Skjold Cloud og spør med tjenestetoken (tjenester.js).
    if (!cfg.skjold.url || !cfg.skjold.key) {
      const prev = skjoldState.data && skjoldState.data.leader;
      try {
        const r = ctx.autoMusikk ? await ctx.autoMusikk() : null;
        skjoldState = r ? { at: Date.now(), data: r.data, error: null, auto: true, autoUrl: r.url, klynge: r.klynge, navn: r.navn } : { at: 0, data: null, error: null };
      } catch (e) { skjoldState = { at: Date.now(), data: skjoldState.data, error: e.message, auto: true } }
      if (prev && skjoldState.data && skjoldState.data.leader !== prev) log('skjold', `Skjold Musikk: ${skjoldState.data.leader || 'ingen'} leder nå (før: ${prev})`, skjoldState.data.leader ? 'ok' : 'warn');
      emit('skjold.status', {});
      return;
    }
    try {
      const r = await require('./trygg-url').tryggFetch(cfg.skjold.url.replace(/\/+$/, '') + '/cluster/status', { headers: signed('/cluster/status'), signal: AbortSignal.timeout(6000) });
      if (!r.ok) throw new Error('Skjold svarte ' + r.status);
      const prev = skjoldState.data && skjoldState.data.leader;
      skjoldState = { at: Date.now(), data: await r.json(), error: null };
      if (prev && skjoldState.data.leader !== prev) log('skjold', `Skjold Musikk: ${skjoldState.data.leader || 'ingen'} leder nå (før: ${prev})`, skjoldState.data.leader ? 'ok' : 'warn');
    } catch (e) { skjoldState = { at: Date.now(), data: skjoldState.data, error: e.message } }
    emit('skjold.status', {});
  }
  setInterval(pollSkjold, 30e3).unref(); setTimeout(pollSkjold, 3000).unref();

  const fmtB = b => b == null ? '—' : b >= 1e12 ? (b / 1e12).toFixed(2) + ' TB' : b >= 1e9 ? (b / 1e9).toFixed(1) + ' GB' : b >= 1e6 ? Math.round(b / 1e6) + ' MB' : b >= 1e3 ? Math.round(b / 1e3) + ' kB' : b + ' B';
  const keyOk = req => { const k = String(req.headers['x-hytte-key'] || ''); return k.length === cfg.skjoldKey.length && crypto.timingSafeEqual(Buffer.from(k), Buffer.from(cfg.skjoldKey)) };

  return {
    state: () => ({ mirrors: cfg.mirrors.map(view), skjold: { url: cfg.skjold.url || '', hasKey: !!cfg.skjold.key, status: skjoldState.data, error: skjoldState.error, at: skjoldState.at,
      auto: !!skjoldState.auto, autoUrl: skjoldState.autoUrl || '', klynge: skjoldState.klynge ?? null, navn: skjoldState.navn || '' }, skjoldKey: cfg.skjoldKey }),
    busy: () => !!running,
    pollSkjold,
    // Før innlogging: Skjold Musikk snakker med Skjold Backup med egen nøkkel.
    async publicRoute(p, req, res, json) {
      if (!p.startsWith('/api/skjold/')) return false;
      if (!keyOk(req)) { json(res, 401, { error: 'Feil backup-nøkkel (KLANG_HYTTE_KEY)' }); return true }
      if (p === '/api/skjold/status') { json(res, 200, { node: ctx.selfName(), mirrors: cfg.mirrors.filter(m => m.skjold).map(view) }); return true }
      if (p === '/api/skjold/pushback' && req.method === 'POST') {
        const list = cfg.mirrors.filter(m => m.skjold && m.enabled !== false); let n = 0;
        for (const m of list) if (enqueue(m, 'push', 'Skjold Musikk bytter leder') === true) n++;
        json(res, 200, { ok: true, queued: n }); return true;
      }
      json(res, 404, { error: 'Ukjent' }); return true;
    },
    // Etter innlogging: GUI-et.
    async route(p, req, res, json, body) {
      let m;
      if (p === '/api/mirrors' && req.method === 'POST') {
        const b = await body(req); if (!b.node || !b.path) { json(res, 400, { error: 'Velg node og mappe' }); return true }
        if (typeof b.path !== 'string' || !b.path.startsWith('/') || /[\0\n\r]/.test(b.path)) { json(res, 400, { error: 'Mappa må være en absolutt sti' }); return true }
        if (isLocal(b.node) && !ctx.under(b.path, ctx.SOURCE_ROOT)) { json(res, 400, { error: `Mappa må ligge under ${ctx.SOURCE_ROOT} på denne serveren` }); return true }
        const id = String(b.id || (b.node + '-' + path.basename(b.path))).toLowerCase().normalize('NFKD').replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'speil';
        let x = b.orig && cfg.mirrors.find(y => y.id === b.orig);
        if (cfg.mirrors.some(y => y !== x && y.id === id)) { json(res, 400, { error: `Speil «${id}» finnes allerede` }); return true }
        const dest = String(b.dest || '').trim();
        if (dest && !path.resolve(dest).startsWith(path.resolve(DEST_ROOT) + path.sep)) { json(res, 400, { error: `Målmappa må ligge under ${DEST_ROOT}` }); return true }
        // Aldri i arkivet: et speil med sletting kunne ellers fjernet versjonene.
        const st = path.resolve(ctx.storeRoot || path.join(DEST_ROOT, '.hytte-store'));
        if (dest && (path.resolve(dest) === st || path.resolve(dest).startsWith(st + path.sep))) { json(res, 400, { error: 'Målmappa kan ikke ligge i arkivet (.hytte-store)' }); return true }
        if (!x) { x = { created: Date.now() }; cfg.mirrors.push(x) }
        Object.assign(x, { id, node: String(b.node), path: String(b.path), dest: dest || undefined, every: [5, 15, 30, 60, 360, 1440].includes(+b.every) ? +b.every : 15, delete: !!b.delete, skjold: !!b.skjold, enabled: b.enabled !== false });
        saveCfg(); log(ctx.selfName(), `speil ${id} lagret (${x.node}:${x.path} → ${destOf(x)})`);
        if (b.runNow) enqueue(x, 'pull', 'manuell'); json(res, 200, { ok: true, mirror: view(x) }); return true;
      }
      if ((m = /^\/api\/mirrors\/([\w-]+)$/.exec(p)) && req.method === 'DELETE') { cfg.mirrors = cfg.mirrors.filter(x => x.id !== m[1]); saveCfg(); log(ctx.selfName(), `speil ${m[1]} fjernet (filene ligger igjen)`); json(res, 200, { ok: true }); return true }
      if ((m = /^\/api\/mirrors\/([\w-]+)\/(run|push)$/.exec(p)) && req.method === 'POST') {
        const x = cfg.mirrors.find(y => y.id === m[1]); if (!x) { json(res, 404, { error: 'Fant ikke speilet' }); return true }
        json(res, 200, { ok: enqueue(x, m[2] === 'run' ? 'pull' : 'push', 'manuell') }); return true;
      }
      if (p === '/api/skjold' && req.method === 'POST') {
        const b = await body(req); cfg.skjold.url = String(b.url || '').trim().replace(/\/+$/, '') || undefined; if ('mainUrl' in b) cfg.skjold.mainUrl = String(b.mainUrl || '').trim().replace(/\/+$/, '') || undefined; if (b.key) cfg.skjold.key = String(b.key); if (b.clearKey) delete cfg.skjold.key;
        saveCfg(); await pollSkjold(); json(res, 200, { ok: true, skjold: { status: skjoldState.data, error: skjoldState.error } }); return true;
      }
      return false;
    },
  };
};
