import { options } from './options.js';
import { badRequest } from '../util/misc.js';
import { db, run, get } from '../db.js';
db.exec('CREATE TABLE IF NOT EXISTS media_ai_usage(user_id TEXT PRIMARY KEY,day TEXT,n INTEGER)');
export async function generate(user: string, task: 'recaps' | 'descriptions' | 'translate' | 'test', input: string) {
  const cfg = options(),
    base = process.env.SKJOLD_MEDIA_AI_URL;
  const model = task === 'recaps' && cfg.recapModel ? cfg.recapModel : cfg.model;
  if (!cfg.ai || !base || !model || (task !== 'test' && !cfg[task]))
    throw badRequest('KI-tjenesten er ikke slått på for denne funksjonen');
  const day = new Date().toISOString().slice(0, 10);
  const used = get<{ n: number }>('SELECT n FROM media_ai_usage WHERE user_id=? AND day=?', user, day)?.n ?? 0;
  if (cfg.perDay && used >= cfg.perDay) throw badRequest('KI-kvoten er brukt opp i dag');
  run('INSERT OR REPLACE INTO media_ai_usage VALUES(?,?,?)', user, day, used + 1);
  const system = {
    recaps:
      'Gi et kort tilbakeblikk på norsk bokmål utelukkende fra replikkene. Ikke gjett på hendelser. Ikke bruk forhåndskunnskap.',
    descriptions: 'Oversett filmbeskrivelsen til norsk bokmål. Returner bare oversettelsen.',
    translate:
      'Oversett disse undertekstene til norsk bokmål. Behold nummer, linjeskift og tidskoder. Returner bare teksten.',
    test: 'Svar med OK.',
  }[task];
  try {
    const key = process.env.SKJOLD_MEDIA_AI_KEY;
    const res = await fetch(base.replace(/\/$/, '') + '/chat/completions', {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(45000),
      headers: { 'Content-Type': 'application/json', ...(key ? { Authorization: 'Bearer ' + key } : {}) },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: input.slice(0, 12000) },
        ],
        max_tokens: task === 'translate' ? 4096 : 500,
      }),
    });
    if (!res.ok) throw Error();
    const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const text = data.choices?.[0]?.message?.content;
    if (typeof text !== 'string' || !text.trim()) throw Error();
    return text.trim();
  } catch {
    throw badRequest('Ingen svar fra KI-tjenesten. Kontroller modellen og serveradressen.');
  }
}
