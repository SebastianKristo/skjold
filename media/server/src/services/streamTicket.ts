import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';

function key() {
  const raw = process.env.SKJOLD_STREAM_KEY ?? '';
  if (!/^[0-9a-f]{64}$/i.test(raw)) throw Error('Ugyldig nodenøkkel');
  return Buffer.from(raw, 'hex');
}
export function within(root: string, file: string) {
  const rel = path.relative(fs.realpathSync(root), fs.realpathSync(file));
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) throw Error('Fil utenfor mediemappen');
  return rel;
}
export function nodeUrls() {
  return (process.env.SKJOLD_STREAM_NODES ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => /^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(s));
}
export function ticket(file: string, type: string, size: number, now = Date.now()) {
  const rel = within(process.env.SKJOLD_STREAM_ROOT!, file);
  const iv = randomBytes(12),
    c = createCipheriv('aes-256-gcm', key(), iv);
  const data = Buffer.concat([c.update(JSON.stringify({ rel, type, size, expires: now + 300000 })), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), data]).toString('base64url');
}
export function openTicket(id: string, now = Date.now()) {
  const buf = Buffer.from(id, 'base64url'),
    c = createDecipheriv('aes-256-gcm', key(), buf.subarray(0, 12));
  c.setAuthTag(buf.subarray(12, 28));
  const info = JSON.parse(Buffer.concat([c.update(buf.subarray(28)), c.final()]).toString()) as {
    rel: string;
    type: string;
    size: number;
    expires: number;
  };
  const root = process.env.SKJOLD_STREAM_ROOT!;
  const file = fs.realpathSync(path.join(root, info.rel));
  within(root, file);
  const st = fs.statSync(file);
  if (info.expires <= now || !st.isFile() || st.size !== info.size) throw Error('Ugyldig fil');
  return { ...info, file };
}
