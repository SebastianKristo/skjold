import { randomUUID } from 'node:crypto';
import { realpathSync, statSync } from 'node:fs';
import { join, sep } from 'node:path';
import type { Sql } from './db.js';

/**
 * Flett en tidligere Skjold Bilder inn i denne: bilder, album, personer, ansikter, stikkord, stabler og avlukkede mapper.
 *
 * `gammel` er alltid en KOPI av den gamle databasen, oppgradert til samme skjema (gammel.ts). Originalene blir liggende
 * der de er, og bare stien til dem lagres her. Alt som finnes fra før, beholdes. Importen kan kjøres igjen: bilder kjennes
 * igjen på sjekksummen, og album, personer og mapper på ID-en.
 *
 * Tas ikke med: papirkurven, passord og økter, delte lenker, gjester, meldinger, delingsregler og skjermsparere. Ingenting
 * som var delt ut av huset, skal bli tilgjengelig igjen av seg selv.
 */
export interface FlettResultat {
  nye: number;
  fantes: number;
  /** Bilder i den gamle databasen der filen ikke finnes i mappen (eller har feil størrelse). */
  mangler: number;
  album: number;
  personer: number;
  mapper: number;
}

type Rad = Record<string, any>;
const BUNT = 400;
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const EGEN = new RegExp(`/((?:(?:thumbs|encoded-video)/)?${UUID}/.+)$`, 'i');

/**
 * Finner filene fra den gamle installasjonen i mappen som er valgt. Den gamle stien (f.eks. /data/upload/<bruker>/2024/…)
 * prøves mot opplastingsmappene som ble funnet, og ellers mot `rot` og de andre bibliotekmappene med stadig kortere sti.
 * Et treff må ligge inne i en av mappene, også når lenker følges, så en gammel database ikke kan peke på andre filer.
 */
export function filfinner(opplasting: string[], rotter: string[]) {
  const ekte = (p: string) => { try { return realpathSync(p); } catch { return null; } };
  const lov = [...new Set([...opplasting, ...rotter].map(ekte).filter((x): x is string => Boolean(x)))];
  const prøv = (kandidat: string, størrelse?: number): string | null => {
    const p = ekte(kandidat);
    if (!p || !lov.some((r) => p === r || p.startsWith(r.endsWith(sep) ? r : r + sep))) return null;
    try {
      const st = statSync(p);
      return st.isFile() && (størrelse === undefined || st.size === størrelse) ? kandidat : null;
    } catch { return null; }
  };
  const lært = new Map<string, string>();
  return (sti: string, størrelse?: number): string | null => {
    const egen = EGEN.exec(sti)?.[1];
    if (egen) for (const o of opplasting) { const t = prøv(join(o, egen), størrelse); if (t) return t; }
    for (const [fra, til] of lært) if (sti.startsWith(fra)) { const t = prøv(til + sti.slice(fra.length), størrelse); if (t) return t; }
    const deler = sti.split('/').filter(Boolean);
    for (let bort = 0; bort <= deler.length - 2; bort++) {
      for (const r of rotter) {
        const t = prøv(join(r, ...deler.slice(bort)), størrelse);
        if (t) { lært.set(`/${deler.slice(0, bort).map((d) => `${d}/`).join('')}`, r.endsWith('/') ? r : `${r}/`); return t; }
      }
    }
    return null;
  };
}

const json = (r: Rad[]) => JSON.stringify(r);
/** Rader som JSON, så alle typene (vektor, tid, lister) går uendret fra den ene databasen til den andre. */
async function les(sql: Sql, tabell: string, hvor: string, p: unknown[]): Promise<Rad[]> {
  return (await sql.query<{ r: Rad }>(`SELECT to_jsonb(t) AS r FROM ${tabell} t WHERE ${hvor}`, p)).map((x) => x.r);
}
async function skriv(q: Sql, tabell: string, rader: Rad[]) {
  if (rader.length) await q.query(`INSERT INTO ${tabell} SELECT * FROM jsonb_populate_recordset(null::${tabell}, $1::jsonb) ON CONFLICT DO NOTHING`, [json(rader)]);
}

export interface FlettValg {
  /** Gammel bruker → bruker her. Brukere som ikke er med, hoppes over. */
  brukere: Map<string, string>;
  finn: (sti: string, størrelse?: number) => string | null;
  /** Bildet mangler miniatyr eller behandling: legg det i kø. */
  behandle: (id: string, jobb: 'metadata' | 'thumbnail' | 'video') => Promise<void>;
  fremdrift?: (r: FlettResultat) => void;
}

export async function flett(gammel: Sql, ny: Sql, v: FlettValg): Promise<FlettResultat> {
  const analysetabeller = (await gammel.query<{ t: string }>("SELECT table_name AS t FROM information_schema.tables WHERE table_schema = current_schema() AND table_name IN ('clip_motiv', 'video_tekst')")).map((r) => r.t);
  const res: FlettResultat = { nye: 0, fantes: 0, mangler: 0, album: 0, personer: 0, mapper: 0 };
  /** Gammel ID → ID her, for det som er med. */
  const bilde = new Map<string, string>();
  const album = new Map<string, string>();

  /**
   * ID-en en gammel rad får her. Den gamle beholdes når den er ledig eller alt er vår. Er den brukt hos en annen (samme
   * mappe er importert til en annen bruker før), lages en fast avledet ID, så en ny import treffer samme rad.
   */
  const idFor = async (tabell: string, id: string, eier: string): Promise<{ id: string; finnes: boolean }> => {
    const [r] = await ny.query<{ owner_id: string }>(`SELECT owner_id FROM ${tabell} WHERE id = $1`, [id]);
    if (!r) return { id, finnes: false };
    if (r.owner_id === eier) return { id, finnes: true };
    const [a] = await ny.query<{ id: string; finnes: boolean }>(
      `SELECT x.id, EXISTS (SELECT 1 FROM ${tabell} t WHERE t.id = x.id) AS finnes FROM (SELECT md5($1 || $2)::uuid AS id) x`, [id, eier]);
    return a;
  };

  for (const [fra, til] of v.brukere) {
    // ---- avlukkede mapper først: et bilde fra en slik mappe skal aldri innom det vanlige biblioteket ----
    const mappe = new Map<string, string>();
    for (const m of await les(gammel, 'folders', 'owner_id = $1', [fra])) {
      const n = await idFor('folders', m.id, til);
      mappe.set(m.id, n.id);
      if (n.finnes) continue;
      await skriv(ny, 'folders', [{ ...m, id: n.id, owner_id: til }]);
      res.mapper++;
    }

    // ---- personer og stikkord ----
    const person = new Map<string, string>();
    const forside = new Map<string, string>(); // gammelt ansikt → person her som mangler forside
    for (const p of await les(gammel, 'people', 'owner_id = $1', [fra])) {
      if (p.folder_id && !mappe.has(p.folder_id)) continue;
      const n = await idFor('people', p.id, til);
      if (!n.finnes && p.name?.trim() && !p.folder_id) {
        // Samme navn hos brukeren fra før, og bare én med det navnet: samme person.
        const like = await ny.query<{ id: string }>('SELECT id FROM people WHERE owner_id = $1 AND folder_id IS NULL AND lower(trim(name)) = lower(trim($2)) LIMIT 2', [til, p.name]);
        if (like.length === 1) { person.set(p.id, like[0].id); continue; }
      }
      person.set(p.id, n.id);
      if (n.finnes) continue;
      const bruker = p.user_id ? v.brukere.get(p.user_id) ?? null : null;
      const [opptatt] = await ny.query<{ sub: boolean; bruker: boolean }>(
        `SELECT EXISTS (SELECT 1 FROM people WHERE owner_id = $1 AND skjold_sub = $2) AS sub,
                EXISTS (SELECT 1 FROM people WHERE owner_id = $1 AND user_id = $3) AS bruker`, [til, p.skjold_sub ?? null, bruker]);
      await skriv(ny, 'people', [{
        ...p, id: n.id, owner_id: til, folder_id: p.folder_id ? mappe.get(p.folder_id) : null, cover_face_id: null,
        user_id: opptatt.bruker ? null : bruker, skjold_sub: opptatt.sub ? null : p.skjold_sub, share_photos: false,
      }]);
      if (p.cover_face_id) forside.set(p.cover_face_id, n.id);
      if (p.name?.trim()) res.personer++;
    }
    const stikkord = new Map<string, string>();
    for (const s of await les(gammel, 'tags', 'owner_id = $1', [fra])) {
      const [r] = await ny.query<{ id: string }>(
        `INSERT INTO tags (owner_id, name) VALUES ($1, $2) ON CONFLICT (owner_id, lower(name)) DO UPDATE SET name = tags.name RETURNING id`, [til, s.name]);
      stikkord.set(s.id, r.id);
    }

    // ---- bildene, i bunter ----
    let etter = '00000000-0000-0000-0000-000000000000';
    for (;;) {
      const rader = await les(gammel, 'assets', 'owner_id = $1 AND id > $2 ORDER BY id LIMIT ' + BUNT, [fra, etter]);
      if (!rader.length) break;
      etter = rader[rader.length - 1].id;
      const aktuelle: Rad[] = [];
      for (const a of rader) {
        if (a.is_trashed) continue;
        const sti = v.finn(a.original_path, Number(a.file_size));
        if (!sti) { res.mangler++; continue; }
        aktuelle.push({ ...a, original_path: sti });
      }
      const køes: { id: string; jobb: 'metadata' | 'thumbnail' | 'video' }[] = [];
      await ny.tx(async (q) => {
        const finnes = new Map((await q.query<{ id: string; checksum: string; folder_id: string | null }>(
          'SELECT id, checksum, folder_id FROM assets WHERE owner_id = $1 AND checksum = ANY($2::text[])', [til, aktuelle.map((a) => a.checksum)])).map((r) => [r.checksum, r]));
        /** Bilder der ansiktene ikke skal med: i en avlukket mappe i den ene, men ikke i den andre. */
        const ulikMappe = new Set<string>();
        const opptatt = new Set((await q.query<{ id: string }>('SELECT id FROM assets WHERE id = ANY($1::uuid[])', [aktuelle.map((a) => a.id)])).map((r) => r.id));
        const nye: Rad[] = [];
        for (const a of aktuelle) {
          const treff = finnes.get(a.checksum);
          if (treff) {
            const her = treff.id;
            if (a.folder_id || treff.folder_id) ulikMappe.add(a.id);
            bilde.set(a.id, her);
            res.fantes++;
            // Hjerte og beskrivelse følger med til et bilde som fantes, men ikke når det kom fra en tidligere import
            // (da kan brukeren ha endret det her siden).
            if (her !== a.id) await q.query('UPDATE assets SET is_favorite = is_favorite OR $2, description = COALESCE(description, $3) WHERE id = $1', [her, Boolean(a.is_favorite), a.description ?? null]);
            continue;
          }
          const id = opptatt.has(a.id) ? randomUUID() : a.id;
          bilde.set(a.id, id);
          nye.push({
            ...a, id, owner_id: til, library_id: null, source: 'library', is_offline: false, offline_reason: null, stack_id: null, live_photo_video_id: null,
            // En mappe som ikke fulgte med, kan ikke bli til «vanlig bibliotek». Det skal ikke skje, så da stopper vi.
            folder_id: a.folder_id ? krev(mappe.get(a.folder_id), 'Et bilde i en avlukket mappe mangler mappen sin') : null,
          });
        }
        await skriv(q, 'assets', nye);
        res.nye += nye.length;
        const nyeId = new Set(nye.map((n) => n.id));
        const nyeGamle = aktuelle.filter((a) => nyeId.has(bilde.get(a.id))).map((a) => a.id as string);
        const barn = async (tabell: string, om: (r: Rad) => Rad | null) =>
          skriv(q, tabell, (await les(gammel, tabell, 'asset_id = ANY($1::uuid[])', [nyeGamle])).map((r) => om({ ...r, asset_id: bilde.get(r.asset_id) })).filter((r): r is Rad => Boolean(r)));

        // Miniatyrene brukes der de ligger. Mangler de, lages de på nytt her.
        const filer = (await les(gammel, 'asset_files', 'asset_id = ANY($1::uuid[])', [nyeGamle]))
          .map((r) => ({ ...r, asset_id: bilde.get(r.asset_id)!, kind: r.kind as string, path: v.finn(r.path) }))
          .filter((r) => r.path);
        await skriv(q, 'asset_files', filer);
        const status = new Map((await les(gammel, 'asset_job_status', 'asset_id = ANY($1::uuid[])', [nyeGamle])).map((r) => [bilde.get(r.asset_id)!, r]));
        for (const n of nye) {
          const har = new Set(filer.filter((f) => f.asset_id === n.id).map((f) => f.kind));
          const s = status.get(n.id);
          if (!s?.metadata_at) køes.push({ id: n.id, jobb: 'metadata' });
          else if (n.type === 'video' ? !(har.has('thumb') && har.has('preview') && har.has('still') && har.has('video_web')) : !(har.has('thumb') && har.has('preview')))
            køes.push({ id: n.id, jobb: n.type === 'video' ? 'video' : 'thumbnail' });
        }
        await barn('asset_job_status', (r) => r);
        await barn('asset_ocr', (r) => r);
        await barn('clip_embeddings', (r) => r);
        // Tabellene fra videoanalysen finnes ikke i en eldre installasjon.
        for (const t of analysetabeller) await barn(t, (r) => r);
        await barn('objects', (r) => ({ ...r, id: randomUUID() }));
        await barn('asset_tags', (r) => (stikkord.has(r.tag_id) ? { ...r, tag_id: stikkord.get(r.tag_id) } : null));

        // Ansiktene: på nye bilder, og på bilder som fantes her uten noen ansikter.
        const alle = aktuelle.map((a) => a.id as string);
        const harAnsikt = new Set((await q.query<{ id: string }>('SELECT DISTINCT asset_id AS id FROM faces WHERE asset_id = ANY($1::uuid[])', [alle.map((a) => bilde.get(a)!)])).map((r) => r.id));
        const ansikter: Rad[] = [];
        const nyForside: [string, string][] = [];
        for (const r of await les(gammel, 'faces', 'asset_id = ANY($1::uuid[])', [alle])) {
          const her = bilde.get(r.asset_id)!;
          if (harAnsikt.has(her) || ulikMappe.has(r.asset_id)) continue;
          const id = randomUUID();
          if (forside.has(r.id)) nyForside.push([forside.get(r.id)!, id]);
          ansikter.push({ ...r, id, asset_id: her, owner_id: til, person_id: r.person_id ? person.get(r.person_id) ?? null : null });
        }
        await skriv(q, 'faces', ansikter);
        for (const [her, id] of nyForside) await q.query('UPDATE people SET cover_face_id = $2 WHERE id = $1 AND cover_face_id IS NULL', [her, id]);
      });
      for (const k of køes) await v.behandle(k.id, k.jobb);
      v.fremdrift?.(res);
    }

    // ---- levende bilder og stabler ----
    for (const r of await gammel.query<{ id: string; v: string }>('SELECT id, live_photo_video_id AS v FROM assets WHERE owner_id = $1 AND live_photo_video_id IS NOT NULL', [fra])) {
      if (bilde.has(r.id) && bilde.has(r.v)) await ny.query('UPDATE assets SET live_photo_video_id = $2 WHERE id = $1 AND live_photo_video_id IS NULL AND id <> $2', [bilde.get(r.id), bilde.get(r.v)]);
    }
    for (const s of await les(gammel, 'stacks', 'owner_id = $1', [fra])) {
      const med = (await gammel.query<{ id: string }>('SELECT id FROM assets WHERE stack_id = $1', [s.id])).map((r) => bilde.get(r.id)).filter((x): x is string => Boolean(x));
      if (med.length < 2) continue;
      const fri = (await ny.query<{ id: string }>('SELECT id FROM assets WHERE id = ANY($1::uuid[]) AND owner_id = $2 AND stack_id IS NULL AND stack_left_at IS NULL', [med, til])).map((r) => r.id);
      if (fri.length < 2) continue;
      const cover = s.cover_asset_id ? bilde.get(s.cover_asset_id) : undefined;
      await ny.tx(async (q) => {
        const id = randomUUID();
        await skriv(q, 'stacks', [{ ...s, id, owner_id: til, immich_id: null, cover_asset_id: cover && fri.includes(cover) ? cover : fri[0] }]);
        await q.query('UPDATE assets SET stack_id = $1 WHERE id = ANY($2::uuid[])', [id, fri]);
      });
    }

    // ---- album (ikke de automatiske «del med personen»-albumene: de lages på nytt hvis delingen slås på her) ----
    for (const al of await les(gammel, 'albums', 'owner_id = $1 AND person_id IS NULL', [fra])) {
      const n = await idFor('albums', al.id, til);
      album.set(al.id, n.id);
      if (n.finnes) continue;
      await skriv(ny, 'albums', [{ ...al, id: n.id, owner_id: til, cover_asset_id: null }]);
      res.album++;
    }
  }

  // Innholdet i albumene til slutt: et delt album kan ha bilder fra flere av brukerne.
  for (const [gammelt, her] of album) {
    const inn = (await les(gammel, 'album_assets', 'album_id = $1', [gammelt]))
      .filter((r) => bilde.has(r.asset_id))
      .map((r) => ({ ...r, album_id: her, asset_id: bilde.get(r.asset_id), added_by: r.added_by ? v.brukere.get(r.added_by) ?? null : null }));
    for (let i = 0; i < inn.length; i += BUNT) await skriv(ny, 'album_assets', inn.slice(i, i + BUNT));
    const [eier] = await ny.query<{ owner_id: string }>('SELECT owner_id FROM albums WHERE id = $1', [her]);
    const medlemmer = (await les(gammel, 'album_members', 'album_id = $1', [gammelt]))
      .map((r) => ({ ...r, album_id: her, user_id: v.brukere.get(r.user_id) }))
      .filter((r) => r.user_id && r.user_id !== eier.owner_id);
    await skriv(ny, 'album_members', medlemmer);
    const [cov] = await gammel.query<{ c: string | null }>('SELECT cover_asset_id AS c FROM albums WHERE id = $1', [gammelt]);
    if (cov?.c && bilde.has(cov.c)) await ny.query('UPDATE albums SET cover_asset_id = $2 WHERE id = $1 AND cover_asset_id IS NULL', [her, bilde.get(cov.c)]);
  }
  v.fremdrift?.(res);
  return res;
}

function krev<T>(x: T | undefined, feil: string): T {
  if (x === undefined) throw new Error(feil);
  return x;
}
