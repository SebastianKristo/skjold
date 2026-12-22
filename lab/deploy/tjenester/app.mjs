import { existsSync } from 'node:fs';
import '../../server/index.js';

if (process.env.NODE_ENV !== 'test' && process.env.OPS51_SANDBOX !== '1') {
  const app = process.env.SKJOLD_APP;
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
