// Skjold Backup · Backupstedene: alle Skjold Backup-ene eieren har (f.eks. «Hjemme» og «Hytta»), til nedtrekkslista
// oppe til høyre. Hvert sted er en egen server med egen innlogging; lista bare åpner det andre stedet.
//
// Kildene:
//   1. tailnet    andre noder som svarer på http://<ip>:8090/api/health med app 'hytte' (sjekkes hvert 5. minutt)
//   2. oppsett    steder lagt inn for hånd (cfg.steder: [{ navn, url }])
//   3. Skjold Cloud  servere av typen skjold-backup hos samme eier (GET /api/cloud/servers/<id>/naboer, hvis Skjold Cloud har det)
'use strict';

const trim = u => String(u || '').replace(/\/+$/, '');

module.exports = function steder(ctx) {
  const fetchFn = ctx.fetch || fetch;
  let funnet = new Map();      // ip → { navn, ip, dns, url, online, port, at }
  let skyListe = [], skyAt = 0, sjekker = null;

  async function sjekkTailnet() {
    const tn = ctx.tailnet();
    if (!tn.ok) return;
    const nye = new Map();
    await Promise.all(tn.peers.filter(p => p.online && p.ip).map(async p => {
      const port = +process.env.SKJOLD_BACKUP_STED_PORT || 8090;
      try {
        const r = await fetchFn(`http://${p.ip}:${port}/api/health`, { signal: AbortSignal.timeout(3000) });
        const j = await r.json();
        if (j && j.app === 'hytte') nye.set(p.ip, { navn: j.name || p.name, node: p.name, ip: p.ip, dns: p.dns, url: trim(j.url), tailnetUrl: `http://${p.dns || p.ip}:${port}`, online: true, at: Date.now() });
      } catch (e) { /* ikke en Skjold Backup */ }
    }));
    // Steder som var der før, men ikke svarer nå, blir stående som offline.
    for (const [ip, s] of funnet) if (!nye.has(ip)) nye.set(ip, { ...s, online: false });
    funnet = nye;
  }
  async function sjekkSky() {
    const c = ctx.cloud && ctx.cloud();
    if (!c || !c.naboer || Date.now() - skyAt < 10 * 60e3) return;
    skyAt = Date.now();
    try { skyListe = await c.naboer('skjold-backup') } catch (e) { skyListe = [] }
  }
  function oppdater() {
    if (!sjekker) sjekker = Promise.all([sjekkTailnet(), sjekkSky()]).catch(() => {}).finally(() => { sjekker = null });
    return sjekker;
  }

  // Lista til nettsiden. Denne er alltid først og markert.
  function liste() {
    const meg = ctx.meg();   // { navn, url, tailnetUrl, ip }
    const ut = [{ navn: meg.navn, url: meg.url, tailnetUrl: meg.tailnetUrl, online: true, gjeldende: true, kilder: ['denne'] }];
    const finn = s => ut.find(x => (s.url && x.url && trim(x.url) === trim(s.url)) || (s.ip && x.ip === s.ip) || (s.tailnetUrl && x.tailnetUrl === s.tailnetUrl));
    const legg = (s, kilde) => {
      if (meg.ip && s.ip === meg.ip) return;
      if (meg.url && s.url && trim(s.url) === trim(meg.url)) return;
      const x = finn(s);
      if (x) { for (const k of ['navn', 'url', 'tailnetUrl', 'ip', 'node']) if (!x[k] && s[k]) x[k] = s[k]; if (s.online != null) x.online = !!(x.online || s.online); if (!x.kilder.includes(kilde)) x.kilder.push(kilde); return }
      ut.push({ navn: s.navn, url: s.url || '', tailnetUrl: s.tailnetUrl || '', ip: s.ip || '', node: s.node || '', online: s.online == null ? null : !!s.online, gjeldende: false, kilder: [kilde] });
    };
    for (const s of funnet.values()) legg(s, 'tailnet');
    for (const s of (ctx.cfg.steder || [])) if (s && s.url) legg({ navn: s.navn || s.url, url: trim(s.url), online: null }, 'oppsett');
    for (const s of skyListe) legg({ navn: s.name, url: trim(s.urls && s.urls.remote || ''), online: s.online != null ? !!s.online : null }, 'cloud');
    return ut.map(s => ({ ...s, adresse: s.url || s.tailnetUrl || '' }));
  }
  // Nodenavnene i tailnetet som er backupsteder (for filteret i Tailscale-visningen).
  const noder = () => [...funnet.values()].map(s => s.node).filter(Boolean);

  const t = setInterval(oppdater, 5 * 60e3); t.unref && t.unref();
  const t0 = setTimeout(oppdater, 8000); t0.unref && t0.unref();
  return { liste, noder, oppdater };
};
