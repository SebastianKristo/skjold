import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { extname, join, relative, resolve, sep, basename } from 'node:path';

/**
 * Hvor filene ligger under UPLOAD_DIR:
 *   <bruker-id>/<år>/<måned>/<filnavn>          opplastinger og kopier fra Immich
 *   thumbs/<bruker-id>/<ab>/<cd>/<id>-thumb.webp miniatyrer, forhåndsvisninger og stillbilder
 *   encoded-video/<bruker-id>/<ab>/<cd>/<id>.mp4 videoer som er gjort om til h264
 *   encoded-video/<bruker-id>/<ab>/<cd>/<id>-live.mp4 videoen hentet ut av et levende bilde
 *   .tmp/                                      opplastinger som pågår
 */
export class Storage {
  readonly root: string;
  constructor(root: string) {
    this.root = resolve(root);
  }

  get tmpDir() {
    return join(this.root, '.tmp');
  }

  /** Ledig filnavn i <bruker>/<år>/<måned>/. Finnes navnet, legges «-1», «-2» … til. */
  async uploadPath(userId: string, when: Date, name: string): Promise<string> {
    const d = Number.isFinite(when.getTime()) ? when : new Date();
    const dir = join(this.root, userId, String(d.getUTCFullYear()), String(d.getUTCMonth() + 1).padStart(2, '0'));
    await mkdir(dir, { recursive: true });
    const clean = safeName(name);
    const ext = extname(clean);
    const stem = clean.slice(0, clean.length - ext.length) || 'fil';
    let candidate = join(dir, `${stem}${ext}`);
    for (let i = 1; existsSync(candidate); i++) candidate = join(dir, `${stem}-${i}${ext}`);
    return candidate;
  }

  private derived(kind: 'thumbs' | 'encoded-video', ownerId: string, id: string, file: string) {
    return join(this.root, kind, ownerId, id.slice(0, 2), id.slice(2, 4), file);
  }
  thumbPath(ownerId: string, id: string) {
    return this.derived('thumbs', ownerId, id, `${id}-thumb.webp`);
  }
  previewPath(ownerId: string, id: string) {
    return this.derived('thumbs', ownerId, id, `${id}-preview.webp`);
  }
  stillPath(ownerId: string, id: string) {
    return this.derived('thumbs', ownerId, id, `${id}-still.jpg`);
  }
  videoPath(ownerId: string, id: string) {
    return this.derived('encoded-video', ownerId, id, `${id}.mp4`);
  }
  /** Videoen hentet ut av et levende bilde (Google/Samsung). `id` er bildets ID. Originalen røres ikke. */
  motionPath(ownerId: string, id: string) {
    return this.derived('encoded-video', ownerId, id, `${id}-live.mp4`);
  }

  /** Er filen vår (under UPLOAD_DIR), så vi kan slette den? Filer i eksterne biblioteker røres aldri. */
  owns(path: string): boolean {
    const rel = relative(this.root, resolve(path));
    return Boolean(rel) && !rel.startsWith('..') && !rel.startsWith(sep) && !rel.split(sep).includes('..');
  }
}

export function safeName(name: string): string {
  const b = basename(String(name || 'fil')).replace(/[\u0000-\u001f/\\:*?"<>|]/g, '_').trim();
  return (b.replace(/^\.+/, '') || 'fil').slice(0, 200);
}
