import { watch, type FSWatcher } from 'node:fs';
import type { Ctx } from './context.js';
import { normPath, parentPath } from './store.js';

/**
 * Finner endringer gjort direkte i /filer (f.eks. over SMB eller med en filbehandler på serveren):
 * fs.watch på hele mappa (skanner bare mappa der noe skjedde) og en full skanning hver time.
 */
export class Scanner {
  private watcher: FSWatcher | null = null;
  private pending = new Map<string, NodeJS.Timeout>();
  private timer: NodeJS.Timeout | null = null;
  private running: Promise<unknown> | null = null;

  constructor(private ctx: Ctx) {}

  private users() {
    return this.ctx.db.all<{ id: string; username: string }>('SELECT id, username FROM users WHERE disabled = 0');
  }

  /** Full skanning av alle brukere. */
  async scanAll() {
    if (this.running) return this.running as Promise<{ added: number; changed: number; removed: number }>;
    const run = (async () => {
      const sum = { added: 0, changed: 0, removed: 0 };
      for (const u of this.users()) {
        try {
          const r = await this.ctx.store.scan(u.id, '/', true);
          sum.added += r.added;
          sum.changed += r.changed;
          sum.removed += r.removed;
        } catch (e) {
          this.ctx.log.warn(`Skanning av ${u.username} feilet: ${String(e)}`);
        }
      }
      if (sum.added + sum.changed + sum.removed) this.ctx.log.info(`Skanning: ${sum.added} nye, ${sum.changed} endret, ${sum.removed} borte`);
      return sum;
    })().finally(() => {
      this.running = null;
    });
    this.running = run;
    return run;
  }

  start() {
    const { config, log } = this.ctx;
    if (config.scanMinutes > 0) {
      this.timer = setInterval(() => void this.scanAll(), config.scanMinutes * 60_000);
      this.timer.unref?.();
    }
    if (!config.watch) return;
    try {
      this.watcher = watch(config.filesDir, { recursive: true }, (_ev, file) => {
        if (!file) return;
        const rel = String(file).replace(/\\/g, '/');
        if (rel.startsWith('.skjold')) return;
        const i = rel.indexOf('/');
        const username = i < 0 ? rel : rel.slice(0, i);
        const inner = i < 0 ? '/' : parentPath(`/${rel.slice(i + 1)}`);
        this.queue(username, inner);
      });
      this.watcher.on('error', (e) => log.warn(`Overvåkingen av ${config.filesDir} stoppet: ${String(e)}. Full skanning hver time fortsetter.`));
    } catch (e) {
      log.warn(`Kan ikke overvåke ${config.filesDir} (${String(e)}). Full skanning hver time fortsetter.`);
    }
  }

  /** Vent litt (flere hendelser på rad blir én skanning), og skann bare mappa det gjelder. */
  queue(username: string, dir: string, ms = 1500) {
    const key = `${username}:${dir}`;
    clearTimeout(this.pending.get(key));
    const t = setTimeout(() => {
      this.pending.delete(key);
      const u = this.ctx.db.get<{ id: string }>('SELECT id FROM users WHERE username = ? AND disabled = 0', username);
      if (!u) return;
      let p: string;
      try {
        p = normPath(dir);
      } catch {
        return;
      }
      this.ctx.store.scan(u.id, p, false).catch((e) => this.ctx.log.warn(`Skanning av ${username}${p} feilet: ${String(e)}`));
    }, ms);
    t.unref?.();
    this.pending.set(key, t);
  }

  stop() {
    this.watcher?.close();
    this.watcher = null;
    if (this.timer) clearInterval(this.timer);
    for (const t of this.pending.values()) clearTimeout(t);
    this.pending.clear();
  }
}
