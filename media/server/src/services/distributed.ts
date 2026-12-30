import type { FastifyInstance } from 'fastify';
import { statSync } from 'node:fs';
import { options } from './options.js';
import { encode, jobKey, validSlice, type Slice } from './encode.js';
import { nodeUrls, ticket, within } from './streamTicket.js';

type Job = {
  file: string;
  size: number;
  duration: number;
  params: Omit<Slice, 'n'>;
  touch: () => boolean;
  abort: AbortController;
  pending: Map<number, Promise<Buffer>>;
  last: number;
};
const jobs = new Map<string, Job>();
const pending = new Map<string,number>();
const cooldown = new Map<string, number>();
let cursor = 0,
  localBusy = 0;
export function closeDistributed(id: string) {
  jobs.get(id)?.abort.abort();
  jobs.delete(id);
}
setInterval(() => {
  for (const [id, j] of jobs) if (Date.now() - j.last > 600000) closeDistributed(id);
}, 60000).unref();

export function distributed(id: string, file: string, duration: number, params: Job['params'], touch: Job['touch']) {
  if (
    !options().remoteTranscode ||
    !jobKey() ||
    !nodeUrls().length ||
    !Number.isFinite(duration) ||
    duration <= 0 ||
    duration > 518400 ||
    !validSlice({ ...params, n: 0 })
  )
    return;
  try {
    within(process.env.SKJOLD_STREAM_ROOT!, file);
    const stat = statSync(file);
    if (!stat.isFile()) return;
    ticket(file, 'job', stat.size);
    jobs.set(id, {
      file,
      size: stat.size,
      duration,
      params,
      touch,
      abort: new AbortController(),
      last: Date.now(),
      pending: new Map(),
    });
    return '/api/hls/' + id + '/parts/index.m3u8';
  } catch {
    return;
  }
}
async function load(j: Job, n: number) {
  const urls = options().remoteTranscode ? nodeUrls() : [];
  const start = cursor++ % (urls.length||1),
    part = { ...j.params, n };
  const available = [...urls.slice(start),...urls.slice(0,start)]
    .filter(url=>(cooldown.get(url)??0)<=Date.now())
    .sort((a,b)=>(pending.get(a)??0)-(pending.get(b)??0));
  for(const url of available.slice(0,2)){
    pending.set(url,(pending.get(url)??0)+1);
    try {
      const response = await fetch(url + '/transcode', {
        method: 'POST',
        redirect: 'error',
        headers: { authorization: 'Bearer ' + jobKey(), 'content-type': 'application/json' },
        body: JSON.stringify({ part, ticket: ticket(j.file, 'job', j.size) }),
        signal: AbortSignal.any([j.abort.signal, AbortSignal.timeout(16000)]),
      });
      const length = Number(response.headers.get('content-length'));
      if (!response.ok || !length || length > 32000000 || length % 188 !== 0) {
        await response.body?.cancel();
        throw Error();
      }
      const buf = Buffer.from(await response.arrayBuffer());
      if (buf.length !== length || buf[0] !== 0x47) throw Error();
      return buf;
    } catch {
      if (j.abort.signal.aborted) throw Error();
      cooldown.set(url, Date.now() + 15000);
    }finally{pending.set(url,(pending.get(url)??1)-1);
    }
  }
  if (localBusy >= 2) throw Error('Lokal kø full');
  localBusy++;
  try {
    return await encode(j.file, part, j.abort.signal);
  } finally {
    localBusy--;
  }
}
export function installDistributed(app: FastifyInstance) {
  app.get<{ Params: { id: string; file: string } }>('/api/hls/:id/parts/:file', async (req, reply) => {
    const { id, file } = req.params,
      j = jobs.get(id);
    if (!j || !j.touch()) {
      closeDistributed(id);
      return reply.code(404).send();
    }
    j.last = Date.now();
    reply.header('Cache-Control', 'private, no-store');
    const count = Math.ceil(j.duration / 6);
    if (file === 'index.m3u8') {
      const lines = [
        '#EXTM3U',
        '#EXT-X-VERSION:3',
        '#EXT-X-TARGETDURATION:6',
        '#EXT-X-PLAYLIST-TYPE:VOD',
        '#EXT-X-MEDIA-SEQUENCE:0',
      ];
      for (let i = 0; i < count; i++) lines.push('#EXTINF:' + Math.min(6, j.duration - 6 * i).toFixed(3) + ',', i + '.ts');
      return reply.type('application/vnd.apple.mpegurl').send(lines.join('\n') + '\n#EXT-X-ENDLIST\n');
    }
    const n = Number(/^(\d{1,5})\.ts$/.exec(file)?.[1]);
    if (!Number.isInteger(n) || n >= count) return reply.code(404).send();
    if (!j.pending.has(n)) {
      if (j.pending.size >= 3) return reply.code(503).send();
      j.pending.set(
        n,
        load(j, n).finally(() => j.pending.delete(n))
      );
    }
    try {
      return reply.type('video/mp2t').send(await j.pending.get(n));
    } catch {
      return reply.code(503).send();
    }
  });
}
