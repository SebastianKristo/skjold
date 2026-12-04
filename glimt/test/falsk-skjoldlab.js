// En falsk Skjoldlab med Glimt-tjenesten (/api/ai/glimt-tjeneste) for testene og skjermbildene. Den sjekker nøkkelen, lenken og
// samtykket som den ekte, og husker minnet og samtalene i minnet. Kontrakten: Skjoldlabs docs/glimt-tjeneste.md.
//   node test/falsk-skjoldlab.js [port]
'use strict';
const http = require('http');
const crypto = require('crypto');

function start({ port = 0, nokkel = 'skl_testnokkel-som-er-lang-nok-1234', rett = true } = {}) {
  const T = {
    forespørsler: [], rett, samtykke: true,
    kode: 'ABCD-EFGH', subs: { 'sub_kari_123456': 'kari' }, lenker: new Map(),
    brukere: { kari: { navn: 'Kari', minne: [{ id: 'm1', tekst: 'Kari liker kanelboller', kilde: 'Chat', opprettet: '2026-12-01T10:00:00.000Z', endret: '2026-12-01T10:00:00.000Z' }],
      holdtTilbake: 2, glimt: { navn: 'Glimt', figur: 'glimt', tone: 'little' },
      samtaler: [{ id: 'c1', tittel: 'Turplan', modell: 'qwen3:8b', festet: false, mappe: null, kilde: 'Skjoldlab', opprettet: Date.now() - 3600e3, endret: Date.now() - 3600e3,
        meldinger: [{ id: 'm0', rolle: 'bruker', innhold: 'Hvor skal vi gå på tur?', opprettet: Date.now() - 3600e3 }, { id: 'm1', rolle: 'assistent', innhold: 'Prøv Vettakollen.', modell: 'qwen3:8b', opprettet: Date.now() - 3600e3 }] }] } },
  };
  let n = 0;
  const server = http.createServer((req, res) => {
    let b = '';
    req.on('data', d => { b += d });
    req.on('end', () => {
      const u = new URL(req.url, 'http://x'), p = u.pathname.replace(/^\/api\/ai\/glimt-tjeneste/, ''), m = req.method;
      const kropp = b ? JSON.parse(b) : {};
      T.forespørsler.push({ metode: m, sti: p, kropp, nokkel: req.headers.authorization || '', lenke: req.headers['x-skjold-glimt-lenke'] || '' });
      const send = (s, d) => { res.writeHead(s, { 'content-type': 'application/json' }); res.end(JSON.stringify(d)) };
      if (!u.pathname.startsWith('/api/ai/glimt-tjeneste')) return send(404, { error: 'Finnes ikke' });
      if (req.headers.authorization !== `Bearer ${nokkel}`) return send(401, { error: 'Ugyldig tjenestenøkkel' });
      if (!T.rett) return send(403, { error: 'Nøkkelen «Skjold Glimt» har ikke rettigheten «Glimt for brukere».', rett: false });
      if (p === '/koble' && m === 'POST') {
        const hvem = kropp.kode ? (kropp.kode.toUpperCase() === T.kode ? 'kari' : null) : T.subs[kropp.sub];
        if (!hvem) return send(kropp.kode ? 403 : 404, { error: kropp.kode ? 'Koden er feil eller gått ut.' : 'Ingen bruker i Skjoldlab har koblet denne Skjold-kontoen.' });
        if (!T.samtykke) return send(403, { error: 'Brukeren har ikke slått på «La Skjold Glimt bruke Glimt-minnet og samtalene mine» i Skjoldlab.', samtykke: false });
        const lenke = 'sgl_' + crypto.randomBytes(12).toString('base64url');
        T.lenker.set(lenke, hvem);
        return send(201, { lenke, via: kropp.kode ? 'kode' : 'skjold', bruker: { navn: T.brukere[hvem].navn } });
      }
      const hvem = T.lenker.get(req.headers['x-skjold-glimt-lenke'] || '');
      if (!hvem) return send(401, { error: 'Ukjent lenke. Brukeren må kobles på nytt.' });
      if (!T.samtykke) return send(403, { error: 'Brukeren har slått av «La Skjold Glimt bruke Glimt-minnet og samtalene mine» i Skjoldlab.', samtykke: false });
      const B = T.brukere[hvem];
      let x;
      if (p === '/koble' && m === 'DELETE') { T.lenker.delete(req.headers['x-skjold-glimt-lenke']); return send(200, { ok: true }) }
      if (p === '/meg' && m === 'GET') return send(200, { bruker: { navn: B.navn }, glimt: B.glimt, figurer: [{ id: 'glimt', navn: 'Glimt' }, { id: 'ugle', navn: 'Ugle' }], toner: [{ id: 'off', navn: 'Av' }, { id: 'little', navn: 'Litt' }, { id: 'full', navn: 'Full rakker' }] });
      if (p === '/meg' && m === 'PATCH') { if (kropp.tone) B.glimt.tone = kropp.tone; if (kropp.figur) { B.glimt.figur = kropp.figur; B.glimt.navn = kropp.figur === 'ugle' ? 'Ugle' : 'Glimt' } return send(200, { bruker: { navn: B.navn }, glimt: B.glimt }) }
      if (p === '/minne' && m === 'GET') return send(200, { punkter: B.minne, holdtTilbake: B.holdtTilbake });
      if (p === '/minne' && m === 'POST') {
        if (/lønn|konto/i.test(kropp.tekst)) { B.holdtTilbake++; return send(200, { ok: true, holdtTilbake: true }) }
        const punkt = { id: 'm' + (100 + ++n), tekst: kropp.tekst, kilde: 'Skjold Glimt', opprettet: new Date().toISOString(), endret: new Date().toISOString() };
        B.minne.push(punkt); return send(201, { punkt });
      }
      if ((x = /^\/minne\/([\w-]+)$/.exec(p))) {
        const i = B.minne.findIndex(y => y.id === x[1]);
        if (i < 0) return send(404, { error: 'Fant ikke punktet' });
        if (m === 'DELETE') { B.minne.splice(i, 1); return send(200, { ok: true }) }
        B.minne[i].tekst = kropp.tekst; return send(200, { punkt: B.minne[i] });
      }
      const ut = s => { const { meldinger, ...r } = s; return r };
      if (p === '/samtaler' && m === 'GET') return send(200, { samtaler: B.samtaler.map(ut) });
      if (p === '/samtaler' && m === 'POST') { const s = { id: 'c' + (100 + ++n), tittel: '', modell: '', festet: false, mappe: 'Skjold Glimt', kilde: 'Skjold Glimt', opprettet: Date.now(), endret: Date.now(), meldinger: [] }; B.samtaler.push(s); return send(201, ut(s)) }
      if ((x = /^\/samtaler\/([\w-]+)(\/svar|\/stopp)?$/.exec(p))) {
        const s = B.samtaler.find(y => y.id === x[1]);
        if (!s) return send(404, { error: 'Fant ikke samtalen' });
        if (x[2] === '/stopp') return send(200, { ok: true });
        if (x[2] === '/svar') {
          res.writeHead(200, { 'content-type': 'application/x-ndjson' });
          const skriv = o => res.write(JSON.stringify(o) + '\n');
          let tittel = null;
          if (kropp.handling !== 'pa-nytt') {
            const bm = { id: 'm' + s.meldinger.length, rolle: 'bruker', innhold: kropp.innhold, opprettet: Date.now() };
            s.meldinger.push(bm); skriv({ t: 'bruker', melding: bm });
            if (!s.tittel) { s.tittel = tittel = kropp.innhold.slice(0, 40) }
          } else if (s.meldinger.at(-1)?.rolle === 'assistent') s.meldinger.pop();
          const am = { id: 'm' + s.meldinger.length, rolle: 'assistent', innhold: '', modell: 'qwen3:8b', opprettet: Date.now() };
          skriv({ t: 'start', melding: am, modell: 'qwen3:8b' });
          skriv({ t: 'ko', status: 'venter', plass: 2 });
          skriv({ t: 'ko', status: 'i_gang' });
          const svar = `${B.glimt.navn} fra Skjoldlab: ${s.meldinger.filter(y => y.rolle === 'bruker').at(-1).innhold}`;
          for (const bit of svar.match(/.{1,6}/g)) skriv({ t: 'tekst', d: bit });
          am.innhold = svar; s.meldinger.push(am); s.endret = Date.now();
          skriv({ t: 'ferdig', melding: am });
          if (tittel) skriv({ t: 'tittel', tittel });
          return res.end();
        }
        if (m === 'GET') return send(200, { samtale: ut(s), meldinger: s.meldinger });
        if (m === 'PATCH') { if (kropp.tittel !== undefined) s.tittel = kropp.tittel; if (kropp.festet !== undefined) s.festet = kropp.festet; return send(200, ut(s)) }
        if (m === 'DELETE') { B.samtaler.splice(B.samtaler.indexOf(s), 1); return send(200, { ok: true }) }
      }
      return send(404, { error: `Finnes ikke i Glimt-tjenesten: ${m} ${p}` });
    });
  });
  return new Promise(r => server.listen(port, '127.0.0.1', () => r({
    url: 'http://127.0.0.1:' + server.address().port, nokkel, T, forespørsler: T.forespørsler,
    lukk: () => new Promise(ok => { server.closeAllConnections && server.closeAllConnections(); server.close(ok) }),
  })));
}

module.exports = { start };
if (require.main === module) start({ port: Number(process.argv[2]) || 3000 }).then(f => console.log('Falsk Skjoldlab på ' + f.url));
