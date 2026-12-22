import { existsSync } from 'node:fs';
import '../../server/index.js';

if (process.env.NODE_ENV !== 'test' && process.env.OPS51_SANDBOX !== '1') {
  const app = process.env.SKJOLD_APP;
  const { egenInnlogging } = await import('../../server/cloud/kobling.js');
  const o = egenInnlogging();
  if (o?.serverId && o.serverSecret) {
    const { settTunnel } = await import('../../server/cloud/tunnel.js');
    const { puls } = await import('./cloud.mjs');
    async function meld() {
      try { await puls(o,settTunnel); }
      catch { console.error('Kunne ikke melde tjenesten til Cloud.'); }
      finally { setTimeout(meld,120000); }
    }
    void meld();
  }
  if (app==='finans') {
    const { synk } = await import('../../server/cloud/finanspost.js');
    const { readFile } = await import('node:fs/promises');
    async function lesPost() {
      try {
        if (existsSync('/data/finanspost.json')) await synk(JSON.parse(await readFile('/data/finanspost.json','utf8')));
      } catch { console.error('Kunne ikke hente bilag. Kontroller Cloud og Bridge.'); }
      finally { setTimeout(lesPost,120000); }
    }
    void lesPost();
  }
}
