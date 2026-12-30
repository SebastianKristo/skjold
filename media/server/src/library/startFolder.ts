/** Der mappevelgeren starter: mappen(e) som er montert inn i containeren, ikke roten av containeren. */
import path from 'node:path';
import type { MountInfo } from '../engine/jellyfin/partialScan.js';

const SYSTEM = ['/proc', '/sys', '/dev', '/etc', '/run', '/var/run', '/tmp', '/config', '/app', '/usr', '/opt', '/lib', '/cache', '/transcode'];
const under = (p: string, root: string) => p === root || p.startsWith(`${root}/`);

/**
 * Skjold OS monterer mediemappen på samme sti som på verten (f.eks. /srv/lagring/media), Docker-oppsettet på /media.
 * Én montering: der. Flere: den nærmeste felles mappen. Ingen, eller ingen felles mappe: roten.
 */
export function startFolder(mounts: Pick<MountInfo, 'mountPoint'>[], isDir: (p: string) => boolean, own: string[] = []): string {
  const skip = [...SYSTEM, ...own];
  const points = [...new Set(mounts.map((m) => path.posix.resolve(m.mountPoint)))].filter((p) => p !== '/' && !skip.some((s) => under(p, s)) && isDir(p));
  if (!points.length) return '/';
  let common = points[0]!;
  for (const p of points.slice(1)) while (!under(p, common) && common !== '/') common = path.posix.dirname(common);
  return common;
}
