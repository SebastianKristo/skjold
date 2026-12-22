// Cloud owns consent and mailbox access. Only the linked Lab user can receive the selected documents.
import { createHash } from 'node:crypto';
import { kv, OWNER, q } from '../db.js';
import { runAsUser, openSecret } from '../settings.js';
import { skjoldKontoFor } from '../cloud/konto.js';
import { cloudUrl, hentFraCloud } from '../cloud/kobling.js';
import { registerJob } from '../jobs/index.js';
import { importMessage } from './mail.js';

const key = 'fh_cloud_mail';
const pending = new Map();
const kinds = ['receipt', 'order', 'invoice', 'credit_note'];
const limit = 5;
const maxBytes = 12 * 1024 * 1024;
function link(user) {
  const account = skjoldKontoFor(user);
  const config = kv.get(OWNER, 'skjold_cloud', null);
  const server = config?.servere?.lab;
  const base = cloudUrl(config ?? {});
  if (!account || !server?.serverId || !base?.startsWith('https://')) return null;
  const stamp = createHash('sha256')
    .update(JSON.stringify([base, server.serverId, account.sub, account.kobletAt]))
    .digest('hex');
  return { stamp, sub: account.sub, server, base };
}
function previous(user, account) {
  const saved = kv.get(user, key, null);
  return saved?.stamp === account.stamp ? saved : { stamp: account.stamp, cursor: null, state: 'waiting' };
}
export function cloudMailSetup(user) {
  if (user !== OWNER) return null;
  try {
    const url = new URL(cloudUrl());
    if (url.protocol !== 'https:' || url.username || url.password) return null;
    return new URL('/konto/?side=oppsett', url).href;
  } catch {
    return null;
  }
}

export function cloudMailStatus(user) {
  const account = link(user);
  if (!account) return { state: 'unlinked' };
  const { state, lastCheck = null, imported = 0, empty = 0 } = previous(user, account);
  return { state, lastCheck, imported, empty };
}

async function fetchPage(account, cursor) {
  const { server, base, sub } = account;
  const secret = openSecret(server.hemmelighet);
  if (!secret) return { state: 'unlinked' };
  const url = base + '/api/cloud/servers/' + encodeURIComponent(server.serverId) + '/mail/finance/pull';
  const response = await hentFraCloud(url, {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(30000),
    headers: {
      accept: 'application/json',
      'content-type': 'application/json',
      authorization: 'Basic ' + Buffer.from(server.serverId + ':' + secret).toString('base64'),
    },
    body: JSON.stringify({ sub, cursor, limit, kinds }),
  });
  if (response.status !== 200) {
    await response.body?.cancel();
    return {
      state: { 403: 'disabled', 404: 'unsupported', 409: 'reset', 410: 'reset' }[response.status] ?? 'error',
    };
  }
  const chunks = [];
  let bytes = 0;
  for await (const chunk of response.body) {
    bytes += chunk.length;
    if (bytes > maxBytes) throw Error('size');
    chunks.push(chunk);
  }
  const page = JSON.parse(Buffer.concat(chunks).toString());
  if (page.sub !== sub) throw Error('subject');
  if (page.enabled === false) return { state: 'disabled' };
  if (
    page.enabled !== true ||
    !Array.isArray(page.messages) ||
    page.messages.length > limit ||
    typeof page.next !== 'string' ||
    !page.next.length ||
    page.next.length > 2048
  )
    throw Error('format');
  for (const message of page.messages) {
    if (
      !kinds.includes(message.kind) ||
      typeof message.eml !== 'string' ||
      !message.eml ||
      Buffer.from(message.eml, 'base64').toString('base64') !== message.eml
    )
      throw Error('message');
  }
  return { state: 'ready', page };
}

async function sync(user, account, ingest) {
  const old = previous(user, account);
  let state = 'error',
    cursor = old.cursor,
    imported = 0,
    empty = 0;
  const current = () => link(user)?.stamp === account.stamp;
  try {
    const result = await fetchPage(account, cursor);
    if (result.page) {
      for (const { kind, eml } of result.page.messages) {
        if (!current()) return;
        const row = await importMessage(Buffer.from(eml, 'base64'), {
          folder: 'Skjold Cloud',
          ingest: (item) => {
            if (!current()) throw Error('unlinked');
            return ingest({ ...item, meta: { ...item.meta, kind } });
          },
        });
        imported += row.imported;
        if (row.empty) empty++;
      }
      cursor = result.page.next;
    }
    state = result.state;
    if (state === 'reset') cursor = null;
  } catch {
    /* Keep the cursor for retry. Never persist response bodies or exceptions. */
  }
  if (current())
    kv.set(user, key, { stamp: account.stamp, state, cursor, imported, empty, lastCheck: Date.now() });
}

export async function pullMail(user, ingest) {
  const account = link(user);
  if (!account || process.env.MOCK_DATA === '1' || process.env.OPS51_SANDBOX === '1') return { state: 'unlinked' };
  if (!pending.has(user)) {
    pending.set(
      user,
      runAsUser(user, () => sync(user, account, ingest)).finally(() => pending.delete(user)),
    );
  }
  await pending.get(user);
  return cloudMailStatus(user);
}

export function startCloudMail(ingest) {
  registerJob(
    'finans.cloudmail',
    10 * 60_000,
    async () => {
      if (process.env.MOCK_DATA === '1') return;
      const users = q('SELECT user_id FROM skjold_konto WHERE user_id=? OR user_id IN (SELECT id FROM users)')
        .pluck()
        .all(OWNER);
      for (const user of users) await pullMail(user, ingest);
    },
    { note: 'Hent godkjente kjøpsbilag fra Skjold Cloud', firstRunAfterMs: 60_000 },
  );
}
