import pg from 'pg';
import { MIGRATIONS } from './migrations.js';

/**
 * En tynn felles grensesnitt mot Postgres. I drift er det `pg` mot Postgres 16 med pgvector.
 * I tester (og uten DATABASE_URL) er det PGlite, som er Postgres i WebAssembly i samme prosess.
 *
 * Regler for SQL i koden: tell alltid med `::int` (pg gir ellers tekst for bigint), og send
 * vektorer som tekst `'[1,2,3]'` med `::vector`.
 */
export interface Sql {
  query<T = Record<string, any>>(text: string, params?: unknown[]): Promise<T[]>;
  /** Kjør flere setninger i én transaksjon. */
  tx<T>(fn: (q: Sql) => Promise<T>): Promise<T>;
  close(): Promise<void>;
  readonly kind: 'pg' | 'pglite';
}

export async function one<T = Record<string, any>>(sql: Sql, text: string, params?: unknown[]): Promise<T | undefined> {
  const rows = await sql.query<T>(text, params);
  return rows[0];
}

class PgSql implements Sql {
  readonly kind = 'pg' as const;
  constructor(private pool: pg.Pool | pg.PoolClient, private isClient = false) {}

  async query<T>(text: string, params: unknown[] = []): Promise<T[]> {
    const r = await this.pool.query(text, params as any[]);
    return r.rows as T[];
  }

  async tx<T>(fn: (q: Sql) => Promise<T>): Promise<T> {
    if (this.isClient) return fn(this);
    const client = await (this.pool as pg.Pool).connect();
    try {
      await client.query('BEGIN');
      const out = await fn(new PgSql(client, true));
      await client.query('COMMIT');
      return out;
    } catch (e) {
      await client.query('ROLLBACK').catch(() => {});
      throw e;
    } finally {
      client.release();
    }
  }

  async close() {
    if (!this.isClient) await (this.pool as pg.Pool).end();
  }
}

/** PGlite har bare én forbindelse, så transaksjoner køes etter hverandre. */
class PgliteSql implements Sql {
  readonly kind = 'pglite' as const;
  private chain: Promise<unknown> = Promise.resolve();
  constructor(private db: any, private inTx = false) {}

  async query<T>(text: string, params: unknown[] = []): Promise<T[]> {
    if (this.inTx) return (await this.db.query(text, params)).rows as T[];
    // Vent til en eventuell transaksjon er ferdig.
    const run = this.chain.then(() => this.db.query(text, params));
    this.chain = run.catch(() => {});
    return ((await run) as any).rows as T[];
  }

  async tx<T>(fn: (q: Sql) => Promise<T>): Promise<T> {
    if (this.inTx) return fn(this);
    const run = this.chain.then(() => this.db.transaction((t: any) => fn(new PgliteSql(t, true))));
    this.chain = run.catch(() => {});
    return run as Promise<T>;
  }

  async close() {
    await this.db.close();
  }
}

export async function openDatabase(url: string): Promise<Sql> {
  if (url) {
    // Datoer uten tidssone (local_taken_at) skal komme ut som tekst, ikke tolkes i serverens tidssone.
    pg.types.setTypeParser(1114, (v) => v);
    pg.types.setTypeParser(1082, (v) => v);
    // Søkene er store, men korte. JIT brukte rundt to sekunder på å kompilere et søk som selv tar en halv (50 000 bilder).
    const pool = new pg.Pool({ connectionString: url, max: 10, options: '-c jit=off' });
    return new PgSql(pool);
  }
  // PGlite er bare en utviklingsavhengighet; i Docker-imaget brukes alltid DATABASE_URL.
  const { PGlite, types } = await import('@electric-sql/pglite');
  const { vector } = await import('@electric-sql/pglite/vector');
  const db = await PGlite.create({
    extensions: { vector },
    parsers: { [types.TIMESTAMP]: (v: string) => v, [types.DATE]: (v: string) => v },
  });
  return new PgliteSql(db);
}

/** Kjører migrasjonene som ikke er kjørt ennå. */
export async function migrate(sql: Sql): Promise<number> {
  await sql.query(`CREATE TABLE IF NOT EXISTS schema_migrations (version int PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`);
  const done = new Set((await sql.query<{ version: number }>('SELECT version FROM schema_migrations')).map((r) => r.version));
  let n = 0;
  for (const m of MIGRATIONS) {
    if (done.has(m.version)) continue;
    await sql.tx(async (q) => {
      for (const stmt of splitSql(m.sql)) await q.query(stmt);
      await q.query('INSERT INTO schema_migrations (version) VALUES ($1)', [m.version]);
    });
    n++;
  }
  return n;
}

/** Deler et SQL-skript på «;» på slutten av linjer (migrasjonene har ingen funksjoner med semikolon inni). */
export function splitSql(s: string): string[] {
  return s
    .split(/;\s*$/m)
    .map((x) => x.replace(/^\s*--.*$/gm, '').trim())
    .filter(Boolean);
}
