// Skjold Huske · koblinger til oppgaver i andre apper, lagret på serveren så flere enheter ikke lager duplikater.
// Brukes av Apple-appen for Påminnelser (kilde «apple-paminnelser»): eksternId er calendarItemExternalIdentifier, som er
// lik på alle enhetene med samme iCloud-konto. Hver enhet slår opp her før den lager noe nytt.
//   GET  /api/huske/eksterne?kilde=…               → {items:[{eksternId, taskId, oppdatert, slettet}]}   slettet: oppgaven finnes ikke lenger
//   PUT  /api/huske/eksterne {kilde, items:[{eksternId, taskId}]}   → {ok, lagret}
//   POST /api/huske/eksterne/fjern {kilde, eksternIds:[…]}           → {ok, fjernet}
import { db, q } from './lab/db.js';
import { HttpFeil } from './feil.js';

db.exec(`CREATE TABLE IF NOT EXISTS eksterne_id (user_id TEXT NOT NULL, kilde TEXT NOT NULL, ekstern_id TEXT NOT NULL, task_id INTEGER NOT NULL,
  oppdatert INTEGER NOT NULL, PRIMARY KEY (user_id, kilde, ekstern_id));
CREATE INDEX IF NOT EXISTS eksterne_id_task ON eksterne_id(user_id, task_id);`);

const KILDE = /^[a-z0-9-]{2,40}$/;
const kildeAv = (v) => { const k = String(v ?? ''); if (!KILDE.test(k)) throw new HttpFeil(400, 'kilde må være små bokstaver, tall og bindestrek (2–40 tegn)'); return k; };
const idAv = (v) => { const s = String(v ?? '').trim(); if (!s || s.length > 300) throw new HttpFeil(400, 'eksternId mangler eller er for lang'); return s; };

/** Kan brukeren se oppgaven? Samme regel som i Gjøremål: i en liste brukeren eier eller er med i, eller egen uten liste. */
const synlig = (u, id) => !!q(`SELECT 1 FROM hl_tasks t WHERE t.id=@id AND (t.list IN (SELECT id FROM hl_task_lists WHERE owner=@u OR id IN (SELECT list_id FROM hl_task_list_members WHERE user_id=@u))
  OR (t.created_by=@u AND (t.list='' OR t.list NOT IN (SELECT id FROM hl_task_lists))))`).get({ id: Number(id), u });

export function eksterneRuter(u, metode, sti, query, kropp) {
  if (sti === '/api/huske/eksterne' && metode === 'GET') {
    const kilde = kildeAv(query.get('kilde'));
    const rader = q('SELECT * FROM eksterne_id WHERE user_id=? AND kilde=? ORDER BY oppdatert').all(u, kilde);
    return { items: rader.map((r) => ({ eksternId: r.ekstern_id, taskId: r.task_id, oppdatert: new Date(r.oppdatert).toISOString(), slettet: !synlig(u, r.task_id) })) };
  }
  if (sti === '/api/huske/eksterne' && metode === 'PUT') {
    const kilde = kildeAv(kropp.kilde), items = kropp.items;
    if (!Array.isArray(items) || items.length > 2000) throw new HttpFeil(400, 'Forventet {kilde, items:[{eksternId, taskId}]}');
    let lagret = 0;
    db.transaction(() => {
      for (const x of items) {
        const e = idAv(x?.eksternId), t = Number(x?.taskId);
        if (!Number.isInteger(t) || !synlig(u, t)) continue;
        q('INSERT INTO eksterne_id(user_id, kilde, ekstern_id, task_id, oppdatert) VALUES(?,?,?,?,?) ON CONFLICT(user_id, kilde, ekstern_id) DO UPDATE SET task_id=excluded.task_id, oppdatert=excluded.oppdatert')
          .run(u, kilde, e, t, Date.now());
        lagret++;
      }
    })();
    return { ok: true, lagret };
  }
  if (sti === '/api/huske/eksterne/fjern' && metode === 'POST') {
    const kilde = kildeAv(kropp.kilde), ids = kropp.eksternIds;
    if (!Array.isArray(ids) || ids.length > 2000) throw new HttpFeil(400, 'Forventet {kilde, eksternIds:[…]}');
    let fjernet = 0;
    db.transaction(() => { for (const e of ids) fjernet += q('DELETE FROM eksterne_id WHERE user_id=? AND kilde=? AND ekstern_id=?').run(u, kilde, idAv(e)).changes; })();
    return { ok: true, fjernet };
  }
  return null;
}
