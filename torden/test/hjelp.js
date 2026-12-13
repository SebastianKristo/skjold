// Felles for servertestene: en Torden-server på en tilfeldig port med fiktive data (ingen nettkall).
'use strict';
const { lagApp } = require('../src/app');

async function startServer(env = {}) {
  const app = lagApp({ dataDir: ':memory:', env: { TORDEN_DATA: 'falsk', ...env }, log: () => {} });
  const server = app.server();
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port;
  const klient = () => {
    let cookie = '';
    return async (metode, sti, kropp, hoder = {}) => {
      const r = await fetch(base + sti, { method: metode, headers: { 'content-type': 'application/json', cookie, ...hoder }, body: kropp === undefined ? undefined : JSON.stringify(kropp) });
      const sc = r.headers.get('set-cookie');
      if (sc) cookie = sc.split(';')[0];
      const tekst = await r.text();
      let data; try { data = JSON.parse(tekst) } catch (e) { data = tekst }
      return { status: r.status, data, hoder: r.headers };
    };
  };
  return { app, base, klient, stopp: () => new Promise(r => { server.close(r); app.stopp() }) };
}

module.exports = { startServer };
