import { badRequest, HttpError } from '../util/misc.js';
import { getSettings, onSettingsChange } from '../settings.js';

let retryAfter = 0;
onSettingsChange(keys => {
  if (keys.some(k => k.startsWith('qbittorrent'))) {
    session = undefined;
    retryAfter = 0;
  }
});
let session: Promise<string> | undefined;
const failure = () => new HttpError(502, 'Fikk ikke kontakt med qBittorrent. Sjekk WebUI og innlogging.');
async function call(path: string, form?: Record<string, string>, retry = true): Promise<Response> {
  const settings = getSettings();
  const base = settings.qbittorrentUrl?.replace(/\/+$/, '');
  if (!base || !settings.qbittorrentUsername || !settings.qbittorrentPassword) throw new HttpError(409, 'qBittorrent er ikke satt opp på serveren');
  const headers: Record<string, string> = { Referer: base + '/' };
  if (path !== 'auth/login') {
    if (Date.now() < retryAfter) throw failure();
    session ??= call('auth/login', {
      username: settings.qbittorrentUsername,
      password: settings.qbittorrentPassword,
    }).then(r => {
      const cookie = r.headers.get('set-cookie')?.split(';')[0];
      if (!r.ok || !cookie || !/^(?:QBT_)?SID(?:_[0-9]+)?=.+/i.test(cookie)) {
        retryAfter = Date.now() + 300_000;
        throw failure();
      }
      return cookie;
    }).catch(e => { session = undefined; throw e; });
    headers.Cookie = await session;
  }
  const response = await fetch(base + '/api/v2/' + path, {
    headers, redirect: 'error', signal: AbortSignal.timeout(12000),
    method: form ? 'POST' : 'GET', body: form ? new URLSearchParams(form) : undefined,
  }).catch(() => { throw failure(); });
  if (headers.Cookie && response.status === 403 && retry) {
    session = undefined;
    return call(path, form, false);
  }
  return response;
}
async function read(path: string) {
  const r = await call(path);
  if (!r.ok) throw failure();
  return r.json().catch(() => { throw failure(); });
}
function validate(hash: string) {
  if (!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/i.test(hash)) throw badRequest('Ugyldig torrent');
}
export async function torrents() {
  const rows = await read('torrents/info');
  if (!Array.isArray(rows)) throw failure();
  return rows.map(({ hash, name, size, state, progress, dlspeed, upspeed, eta, num_seeds, num_leechs, ratio, downloaded, uploaded, category }) =>
    ({ hash, name, size, state, progress, down: dlspeed, up: upspeed, eta: eta >= 8640000 ? null : eta,
      seeds: num_seeds, peers: num_leechs, ratio, downloaded, uploaded, category }));
}
export async function torrentDetail(hash: string) {
  validate(hash);
  const [sync, files] = await Promise.all([read('sync/torrentPeers?hash=' + hash), read('torrents/files?hash=' + hash)]);
  return {
    peers: Object.values<any>(sync.peers ?? {}).map(({ country, client, progress, dl_speed, up_speed }) =>
      ({ country, client, progress, down: dl_speed, up: up_speed })),
    files: files.map(({ name, size, progress }: any) => ({ name, size, progress })),
  };
}
export async function control(hash: string, action: string) {
  validate(hash);
  if (action !== 'start' && action !== 'stop') throw badRequest('Ugyldig handling');
  let r = await call('torrents/' + action, { hashes: hash });
  if (r.status === 404) r = await call('torrents/' + (action === 'start' ? 'resume' : 'pause'), { hashes: hash });
  if (!r.ok) throw failure();
  return { ok: true };
}
