import { samtaler } from './samtaler.js';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { App } from '../app.js';
import { one } from '../db.js';
import { IN_LIBRARY } from '../assets.js';
import { validEmail } from '../auth.js';
import { HttpError, baseUrl, isUuid, requireUser, uuidList } from '../http.js';
import { epostOppsett, lagDelSender } from '../delEpost.js';
import { lagDeltLenke, lenkeVisning } from './shared.js';

/**
 * «Del med en person» (arket som åpnes fra «Del», se bilder/docs/KONTRAKT.md):
 *
 * - `GET /api/deling/forslag` → brukerne på serveren og tidligere mottakere, og om serveren kan sende e-post.
 * - `POST /api/deling/person {email, asset_ids?, album_id?, rolle?, melding?, expires_at?, password?, allow_download?}`
 *   - E-posten er en bruker på serveren: bildene deles i et album med personen. Er et album valgt, deles det albumet.
 *     Ellers legges bildene i albumet «Delt med <navn>» (det lages første gang). `rolle` er `viewer` («Kan se») eller
 *     `editor` («Kan legge til»). Personen får en e-post når serveren kan sende.
 *   - Ellers: en delt lenke (valgfri utløpsdato og passord) som sendes på e-post når serveren kan. Svaret har alltid
 *     lenken, så appen kan vise «Kopier» og «Del via …» når e-posten ikke ble sendt.
 */

/** Ekte adresser (ikke plassholderne `<sub>@skjold` for Skjold-kontoer uten e-post). */
const ekteEpost = (e: string | null | undefined) => Boolean(e && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e));

export const deltMedNavn = (navn: string) => `Delt med ${navn.trim() || 'deg'}`.slice(0, 200);

export function delMedPersonRoutes(f: FastifyInstance, app: App) {
  samtaler(f, app);
  const { ctx } = app;
  const { sql } = ctx;
  const send = lagDelSender(app);
  const base = (req: FastifyRequest) => (ctx.config.publicUrl ?? app.cloud.publicUrl() ?? baseUrl(req)).replace(/\/+$/, '');

  f.get('/api/deling/forslag', async (req) => {
    const u = requireUser(req);
    const brukere = (await sql.query<{ id: string; name: string; email: string; avatar_url: string | null; skjold: boolean }>(
      'SELECT id, name, email, avatar_url, (skjold_sub IS NOT NULL) AS skjold FROM users WHERE NOT is_disabled AND id <> $1 ORDER BY name, email',
      [u.id],
    )).filter((b) => ekteEpost(b.email));
    // Tidligere mottakere: lenker sendt med «Del med en person», gjesteinvitasjoner og medlemmer av egne album.
    const tidligere = await sql.query<{ email: string; navn: string | null; sist: Date }>(
      `SELECT lower(email) AS email, max(navn) AS navn, max(sist) AS sist FROM (
         SELECT mottaker_epost AS email, NULL::text AS navn, created_at AS sist FROM shared_links WHERE owner_id = $1 AND mottaker_epost IS NOT NULL
         UNION ALL
         SELECT email, navn, created_at FROM album_invitasjoner WHERE owner_id = $1 AND fjernet_at IS NULL
         UNION ALL
         SELECT us.email, us.name, al.updated_at FROM album_members m JOIN albums al ON al.id = m.album_id JOIN users us ON us.id = m.user_id
          WHERE al.owner_id = $1 AND NOT us.is_disabled
       ) t GROUP BY lower(email) ORDER BY max(sist) DESC LIMIT 30`,
      [u.id],
    );
    return {
      brukere,
      tidligere: tidligere.filter((t) => ekteEpost(t.email) && t.email !== String(u.email ?? '').toLowerCase()),
      epost: await epostOppsett(app),
    };
  });

  f.post('/api/deling/person', async (req) => {
    const u = requireUser(req);
    const b = (req.body ?? {}) as Record<string, unknown>;
    const email = String(b.email ?? '').trim().toLowerCase();
    if (!validEmail(email) || !ekteEpost(email)) throw new HttpError(400, 'Skriv en gyldig e-postadresse');
    if (email === String(u.email ?? '').toLowerCase()) throw new HttpError(400, 'Det er din egen e-post. Skriv adressen til den du vil dele med.');
    const melding = typeof b.melding === 'string' ? b.melding.trim().slice(0, 500) || undefined : undefined;
    const albumId = typeof b.album_id === 'string' && b.album_id ? b.album_id : null;
    const ids = albumId ? (b.asset_ids === undefined ? [] : uuidList(b.asset_ids)) : uuidList(b.asset_ids);
    if (!albumId && !ids.length) throw new HttpError(400, 'Velg minst ett bilde');
    const avsender = { id: u.id, name: u.name || u.email };

    const mottaker = await one<{ id: string; name: string; email: string }>(
      sql, 'SELECT id, name, email FROM users WHERE lower(email) = $1 AND NOT is_disabled', [email],
    );

    // ---------- en bruker på serveren: del i et album ----------
    if (mottaker) {
      const rolle = b.rolle === 'editor' ? 'editor' : 'viewer';
      const navn = mottaker.name?.trim() || mottaker.email;
      let album: { id: string; name: string };
      let nyttAlbum = false;
      if (albumId) {
        const al = isUuid(albumId)
          ? await one<{ id: string; name: string; person_id: string | null }>(sql, 'SELECT id, name, person_id FROM albums WHERE id = $1 AND owner_id = $2', [albumId, u.id])
          : undefined;
        if (!al) throw new HttpError(404, 'Bare eieren kan dele albumet');
        if (al.person_id) throw new HttpError(400, 'Albumet følger personen automatisk. Endre delingen under Personer.');
        album = al;
      } else {
        // Samme album hver gang du deler med samme person, så bildene samles ett sted.
        const finnes = await one<{ id: string; name: string }>(
          sql,
          `SELECT al.id, al.name FROM albums al JOIN album_members m ON m.album_id = al.id AND m.user_id = $2
            WHERE al.owner_id = $1 AND al.person_id IS NULL AND al.name = $3
              AND NOT EXISTS (SELECT 1 FROM album_members andre WHERE andre.album_id=al.id AND andre.user_id<>$2)
              AND NOT EXISTS (SELECT 1 FROM shared_links l WHERE l.album_id=al.id)
              ORDER BY al.created_at LIMIT 1`,
          [u.id, mottaker.id, deltMedNavn(navn)],
        );
        if (finnes) album = finnes;
        else {
          const egne = await sql.query<{ id: string }>(`SELECT a.id FROM assets a WHERE a.id = ANY($1::uuid[]) AND a.owner_id = $2 AND ${IN_LIBRARY}`, [ids, u.id]);
          if (!egne.length) throw new HttpError(400, 'Du kan bare dele dine egne bilder, og ikke bilder i en avlukket mappe.');
          [album] = await sql.query<{ id: string; name: string }>('INSERT INTO albums (owner_id, name) VALUES ($1, $2) RETURNING id, name', [u.id, deltMedNavn(navn)]);
          nyttAlbum = true;
        }
      }
      let lagtTil = 0;
      if (ids.length) {
        const r = await sql.query(
          `INSERT INTO album_assets (album_id, asset_id, added_by)
           SELECT $1, a.id, $3 FROM assets a WHERE a.id = ANY($2::uuid[]) AND a.owner_id = $3 AND ${IN_LIBRARY}
           ON CONFLICT DO NOTHING RETURNING asset_id`,
          [album.id, ids, u.id],
        );
        lagtTil = r.length;
      }
      const før = await one<{ role: string }>(sql, 'SELECT role FROM album_members WHERE album_id = $1 AND user_id = $2', [album.id, mottaker.id]);
      await sql.query(
        `INSERT INTO album_members (album_id, user_id, role) VALUES ($1, $2, $3) ON CONFLICT (album_id, user_id) DO UPDATE SET role = EXCLUDED.role`,
        [album.id, mottaker.id, rolle],
      );
      await sql.query('UPDATE albums SET updated_at = now() WHERE id = $1', [album.id]);
      if (!før || lagtTil || melding || ids.length) {
        await sql.query(`INSERT INTO meldinger (fra,til,tekst,album_id,bilder)
          SELECT $1,$2,$3,$4,ARRAY(SELECT asset_id FROM album_assets WHERE album_id=$4
          AND (cardinality($5::uuid[])=0 OR asset_id=ANY($5::uuid[])) ORDER BY added_at)`,
          [u.id,mottaker.id,melding ?? '',album.id,ids]);
      }
      // E-post bare når noe er nytt for mottakeren (ny tilgang eller nye bilder), og bare når serveren kan sende.
      const epost = !før || lagtTil > 0
        ? await send({
            avsender,
            til: mottaker.email,
            tittel: album.name,
            hva: 'et album',
            rettighet: rolle === 'editor' ? 'legge_til' : 'se',
            rettighetTekst: rolle === 'editor' ? 'Du kan se og legge til bilder.' : 'Du kan se bildene.',
            nedlasting: true,
            melding,
            url: `${base(req)}/album/${album.id}`,
            utloper: null,
            bunntekst: 'Du har en konto i Skjold Bilder. Albumet ligger under Delt.',
          })
        : { sent: false as const, reason: 'uendret' };
      return {
        type: 'bruker' as const,
        bruker: { id: mottaker.id, name: mottaker.name, email: mottaker.email },
        album: { id: album.id, name: album.name },
        nytt_album: nyttAlbum,
        lagt_til: lagtTil,
        rolle,
        email: epost,
      };
    }

    // ---------- ikke en bruker: en delt lenke ----------
    let expires: string | null = null;
    if (b.expires_at) {
      const t = new Date(String(b.expires_at));
      if (!Number.isFinite(t.getTime())) throw new HttpError(400, 'Ugyldig utløpsdato');
      if (t.getTime() <= Date.now()) throw new HttpError(400, 'Utløpsdatoen må være fram i tid');
      expires = t.toISOString();
    }
    const passord = typeof b.password === 'string' ? b.password : '';
    if (passord && (passord.length < 4 || passord.length > 200)) throw new HttpError(400, 'Passordet må ha minst 4 tegn');
    const allowDownload = b.allow_download !== false;
    const l = await lagDeltLenke(
      sql,
      u.id,
      { album_id: albumId ?? undefined, asset_ids: albumId ? undefined : ids, description: melding ?? '', password: passord || undefined, expires_at: expires, allow_download: allowDownload },
      email,
    );
    const lenke = lenkeVisning(baseUrl(req, app.cloud.publicUrl()), l);
    const albumNavn = albumId ? (await one<{ name: string }>(sql, 'SELECT name FROM albums WHERE id = $1', [albumId]))?.name : undefined;
    const n = ids.length;
    const epost = await send({
      avsender,
      til: email,
      tittel: albumNavn ?? (n === 1 ? 'Et bilde' : `${n} bilder`),
      hva: albumNavn ? 'et album' : n === 1 ? 'et bilde' : `${n} bilder`,
      rettighet: 'se',
      nedlasting: allowDownload,
      melding,
      tillegg: passord ? `Lenken har passord. Du får det av ${avsender.name}.` : undefined,
      url: lenke.url,
      utloper: l.expires_at ? new Date(l.expires_at).getTime() : null,
      bunntekst: 'Du trenger ingen konto. Lenken åpnes i nettleseren.',
    });
    if (epost.sent) await sql.query('UPDATE shared_links SET sendt_at = now() WHERE id = $1', [l.id]);
    return { type: 'lenke' as const, lenke, url: lenke.url, email: epost };
  });
}
