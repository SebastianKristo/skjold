import { filterSql } from './bibliotekFilter.js';
import { normalize, toVector } from './ml.js';
import { slaSammen, lagPlan } from './sokeplan.js';
import { datotekst, linje } from './skjoldSok.js';
import { eget, status, valg } from './analyse.js';
import type { Ctx } from './context.js';
import { HttpError } from './http.js';
import { LOCAL } from './routes/assets.js';

/** Lenger unna enn dette ligner ikke bildet på søket. Målt med ekte CLIP på 400 fotografier: litt strammere enn vanlig søk. */
const LIGNER = 0.82;
/** Så mye svakere enn det beste treffet kan et bilde være. Uten dette blir «hund på stranden» også alle hunder og alle strender. */
const MARGIN = 0.06;
/** Er selv det beste treffet så svakt, finnes trolig ikke motivet i biblioteket («pingvin»). Da tas bare de aller nærmeste med. */
const SVAKT = 0.79;
const MARGIN_SVAKT = 0.02;
const rx = (s: string) => s.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&');

/**
 * Finner egne bilder og videoer etter innhold. `q` er søket, eventuelt slik Glimt tolket det. `opprinnelig` er det
 * brukeren selv skrev. Det presise i søket kommer alltid derfra, se slaSammen.
 */
export async function innhold(ctx: Ctx, id: string, query: Record<string, string | undefined>, q: string, limit: number, opprinnelig = q, los = false) {
  const v = await valg(ctx, id);
  const st = await status(ctx, id);
  if (!q && !query.from && !query.to && !query.type) return { items: [], status: st };
  if (q.split(/\s+/).length > 24) throw new HttpError(400, 'Bruk høyst 24 søkeord');
  const [personer, stedrader] = q ? await Promise.all([
    ctx.sql.query<{ id: string; name: string | null; skjold_name: string | null }>(
      `SELECT id,name,skjold_name FROM people WHERE owner_id=$1 AND NOT is_hidden AND folder_id IS NULL
        AND (nullif(name,'') IS NOT NULL OR nullif(skjold_name,'') IS NOT NULL)`, [id]),
    ctx.sql.query<{ city: string | null; country: string | null }>(
      `SELECT DISTINCT a.city,a.country FROM assets a WHERE ${eget} AND (a.city IS NOT NULL OR a.country IS NOT NULL)`, [id]),
  ]) : [[], []];
  const steder = new Set(stedrader.flatMap((r) => [r.city, r.country]).flatMap((s) => (s ?? '').toLowerCase().split(/[^\p{L}\p{N}’-]+/u)).filter((s) => s.length > 2));
  const egen = lagPlan(opprinnelig, personer, steder);
  const felles = opprinnelig === q ? undefined : slaSammen(egen, lagPlan(q, personer, steder));
  // En tolkning som mistet noe, brukes bare når brukerens egne ord ikke ga treff (`los`). En som la til noe, brukes aldri.
  const plan = felles && (felles.svar === 'brukt' || (los && felles.svar === 'mangler')) ? felles.plan : egen;
  const param: unknown[] = [id, limit];
  const bind = (x: unknown) => {
    param.push(x);
    return '$' + param.length;
  };
  const filter = [eget];
  if (query.type && !['image', 'video'].includes(query.type)) throw new HttpError(400, 'Ugyldig medietype');
  // Valget i appen går foran ordet «video» i søket.
  const type = query.type ?? plan.type;
  if (type) filter.push('a.type=' + bind(type));
  if (plan.skjermbilde) filter.push(`(${filterSql('screenshot')} OR (${v.motiv} AND EXISTS (SELECT 1 FROM clip_motiv sk WHERE sk.asset_id=a.id AND sk.label='skjermbilde')))`);
  for (const [key, op] of [
    ['from', '>='],
    ['to', '<'],
  ] as const) {
    const verdi = query[key];
    if (!verdi) continue;
    if (!/^\d{4}-\d\d-\d\d(?:T.*)?$/.test(verdi) || !Number.isFinite(Date.parse(verdi)))
      throw new HttpError(400, 'Ugyldig dato');
    filter.push('a.taken_at ' + op + ' ' + bind(new Date(verdi).toISOString()) + '::timestamptz');
  }
  if (plan.dato) filter.push(`${LOCAL} >= ${bind(plan.dato.fra)}::date AND ${LOCAL} < ${bind(plan.dato.til)}::date`);

  // Motivet som helhet. Uten ML-tjenesten, eller når motiv er slått av, blir det bare sikre treff.
  let vec: number[] | null = null;
  if (plan.motiv && v.motiv) {
    try { vec = normalize(await ctx.ml.clipText(plan.motiv)); } catch { ctx.log.warn('Innholdssøk uten CLIP'); }
  }
  const vektor = vec ? bind(toVector(vec)) + '::vector' : null;

  // ---------- hva hvert ord kan treffe ----------
  const TEKSTFELT = ['navn', 'sted', 'tekst', 'tale'] as const;
  /** Et helt ord, også bøyd. Lange ord kan i tillegg være del av et sammensatt ord («fjell» i «fjelltur»). */
  const iTekst = (f: string, w: string, stammer: string[]) => {
    const hel = bind('(^|[^[:alnum:]])(' + stammer.map(rx).join('|') + ')(en|et|er|ene|a|e|ne|n|s|ens|ets)?([^[:alnum:]]|$)');
    const del = w.length > 3 ? bind(w) : null;
    return (felt: string) => `(${felt} ~* ${hel}${del ? ` OR strpos(lower(${felt}),${del})>0` : ''})`;
  };
  // «Snakker om Bergen» skal finne talen, ikke alle videoer fra Bergen. Er tale slått av, søkes det som vanlig.
  const bareTale = plan.tale && v.tale;
  /**
   * Bildene som i det hele tatt kan ha ordet. Slås opp samlet, så teksten bare settes sammen for dem og ikke for hele
   * biblioteket. Listen er romslig: eier, valg og nøyaktig treff avgjøres under.
   */
  const kanHa = (i: (f: string) => string, merket: string) => `a.id IN (SELECT asset_id FROM video_tekst WHERE ${i('tekst')} UNION ALL ${merket}
    ${bareTale ? '' : `UNION ALL SELECT id FROM assets WHERE owner_id=$1 AND (${['original_name', 'city', 'country', 'description'].map((f) => i(f)).join(' OR ')})
    UNION ALL SELECT asset_id FROM asset_ocr WHERE ${i('tekst')}
    UNION ALL SELECT z.asset_id FROM asset_tags z JOIN tags g ON g.id=z.tag_id WHERE g.owner_id=$1 AND ${i('g.name')}`})`;
  type Krav = { i: (f: string) => string; grovt: string; utdrag: string; motiv?: string; ramme?: string; strengt: boolean; konflikt?: string };
  const krav: Krav[] = plan.ord.map((o) => {
    const t = iTekst('', o.ord, o.former);
    const etiketter = bind(o.former);
    if (!o.farge) return {
      strengt: o.strengt, grovt: kanHa(t, `SELECT asset_id FROM objects WHERE lower(label)=ANY(${etiketter}::text[]) UNION ALL SELECT asset_id FROM clip_motiv WHERE lower(label)=ANY(${etiketter}::text[])`), i: t, utdrag: t('utdrag'),
      motiv: `etiketter && ${etiketter}::text[]`, ramme: `lower(utdrag)=ANY(${etiketter}::text[])`,
    };
    // Fargen må høre til tingen. Er tingen funnet med en annen farge, er det ikke dette bildet.
    const farge = bind(o.farge.navn), ft = iTekst('', '', o.farge.ord);
    const ting = `SELECT 1 FROM objects o WHERE o.asset_id=felt.id AND o.score>=0.4 AND lower(o.label)=ANY(${etiketter}::text[])`;
    return {
      strengt: false, grovt: kanHa(t, `SELECT asset_id FROM objects WHERE lower(label)=ANY(${etiketter}::text[]) AND color=${farge}`), i: (f) => `(${t(f)} AND ${ft(f)})`, utdrag: `(${t('utdrag')} AND ${ft('utdrag')})`,
      motiv: `(${v.motiv} AND EXISTS (${ting} AND o.color=${farge}))`,
      ramme: `(lower(utdrag)=ANY(${etiketter}::text[]) AND farge=${farge})`,
      konflikt: `(EXISTS (${ting} AND o.color IS NOT NULL) AND NOT EXISTS (${ting} AND (o.color=${farge} OR o.color IS NULL)))`,
    };
  });
  const folk = plan.personer.map((p) => {
    const t = iTekst('', p.navn, [p.navn]);
    const id = bind(p.id);
    return { ansikt: `person_id && ${id}::uuid[]`, i: t, grovt: kanHa(t, `SELECT asset_id FROM faces WHERE person_id=ANY(${id}::uuid[])`) };
  });
  const felter = bareTale ? (['tale'] as const) : TEKSTFELT;
  const iFelt = (i: (f: string) => string) => felter.map((f) => i(f));
  const sikkert = (k: Krav) => '(' + [...iFelt(k.i), ...(k.motiv && !bareTale ? [k.motiv] : [])].join(' OR ') + ')';
  const strenge = krav.filter((k) => k.strengt).map(sikkert);
  const motiver = krav.filter((k) => !k.strengt);
  const alleSikre = motiver.map(sikkert).join(' AND ') || 'true';
  const konflikt = motiver.flatMap((k) => k.konflikt ?? []);
  // CASE låser rekkefølgen: etter bytte av CLIP-modell ligger det vektorer med ulik lengde i basen, og de kan ikke sammenlignes.
  const avstandTil = `CASE WHEN vector_dims(ce.embedding)=vector_dims(${vektor}) THEN ce.embedding <=> ${vektor} END`;
  const ligner = vektor ? `(avstand < ${LIGNER}${konflikt.map((k) => ` AND NOT ${k}`).join('')})` : 'false';
  const hvor = [
    ...strenge,
    ...folk.map((p) => `(${p.ansikt} OR ${iFelt(p.i).join(' OR ')})`),
    `(${alleSikre}${vektor ? ` OR ${ligner}` : ''})`,
  ].join(' AND ');
  const grovt = motiver.map((k) => k.grovt).join(' AND ') || 'true';
  filter.push(...krav.filter((k) => k.strengt).map((k) => k.grovt), ...folk.map((k) => k.grovt),
    vektor ? `((${grovt}) OR a.id IN (SELECT ce.asset_id FROM clip_embeddings ce WHERE ${avstandTil} < ${LIGNER}))` : `(${grovt})`);
  const rang = [
    ...krav.map((k) => `CASE WHEN ${k.motiv ?? 'false'} THEN 2 WHEN ${iFelt(k.i).join(' OR ')} THEN 1 ELSE 0 END`),
    ...folk.map((p) => `CASE WHEN ${p.ansikt} THEN 2 ELSE 1 END`),
  ].join('+') || '0';
  const alle = [...krav, ...folk];
  const noen = (deler: string[]) => deler.join(' OR ') || 'false';
  const why = !alle.length ? "'dato'::text" : `CASE WHEN ${noen(alle.map((k) => k.i('tale')))} THEN 'tale'
    WHEN ${noen(alle.map((k) => k.i('tekst')))} THEN 'tekst' WHEN ${noen(krav.flatMap((k) => k.motiv ?? []))} THEN 'motiv'
    WHEN ${noen(folk.map((p) => p.ansikt))} THEN 'person' WHEN ${noen(krav.map((k) => k.i('sted')))} THEN 'sted'
    WHEN ${noen(alle.map((k) => k.i('navn')))} THEN 'navn' ELSE 'motiv' END`;
  const iRamme = noen([...krav.flatMap((k) => (k.ramme ? [`(slag='motiv' AND ${k.ramme})`] : [])),
    ...alle.map((k) => `(slag='tekst' AND ${k.i('utdrag')})`), ...folk.map((p) => `(slag='person' AND ${p.ansikt.replace('person_id', 'ARRAY[pid]')})`)]);
  const synlig = `fa.owner_id=$1 AND p.owner_id=$1 AND NOT p.is_hidden AND p.folder_id IS NULL AND ${v.ansikter}`;
  const rows = await ctx.sql.query(
    `WITH felt AS MATERIALIZED (
    SELECT a.id,a.original_name,a.type,a.duration_ms,a.is_favorite,a.taken_at,${LOCAL} lokal,
      concat_ws(', ',nullif(a.city,''),nullif(a.country,'')) sted,
      concat_ws(' ',a.original_name,(SELECT string_agg(t.name,' ') FROM tags t JOIN asset_tags z ON z.tag_id=t.id
        WHERE z.asset_id=a.id AND t.owner_id=$1 AND (z.source<>'clip' OR ${v.motiv}))) navn,
      ARRAY(SELECT DISTINCT fa.person_id FROM faces fa JOIN people p ON p.id=fa.person_id WHERE fa.asset_id=a.id AND ${synlig}) person_id,
      ARRAY(SELECT lower(o.label) FROM objects o WHERE o.asset_id=a.id AND o.score>=0.4 AND ${v.motiv}
        UNION SELECT lower(c.label) FROM clip_motiv c WHERE c.asset_id=a.id AND ${v.motiv}) etiketter,
      concat_ws(' ',a.description,CASE WHEN ${v.tekst} THEN (SELECT tekst FROM asset_ocr WHERE asset_id=a.id) END,
        (SELECT string_agg(tekst,' ' ORDER BY video_ms) FROM video_tekst WHERE asset_id=a.id AND kilde='tekst' AND ${v.tekst})) tekst,
      coalesce((SELECT string_agg(tekst,' ' ORDER BY video_ms) FROM video_tekst WHERE asset_id=a.id AND kilde='tale' AND ${v.tale}),'') tale,
      ${vektor ? `(SELECT ${avstandTil} FROM clip_embeddings ce WHERE ce.asset_id=a.id)` : 'NULL::float'} avstand
    FROM assets a WHERE ${filter.join(' AND ')}
  ), kandidat AS MATERIALIZED (SELECT *,(${alleSikre}) sikkert FROM felt WHERE ${hvor}
  ), treff AS (SELECT *,${why} why,${rang} relevans FROM kandidat felt WHERE sikkert OR avstand <= (SELECT min(avstand)+CASE WHEN min(avstand)<${SVAKT} THEN ${MARGIN} ELSE ${MARGIN_SVAKT} END FROM kandidat)
    ORDER BY sikkert DESC,relevans DESC,${plan.motiv ? 'avstand ASC NULLS LAST,' : ''}lokal DESC,id LIMIT $2)
  SELECT t.*,tid.video_ms,tid.utdrag,
    ARRAY(SELECT DISTINCT coalesce(nullif(p.name,''),p.skjold_name) FROM people p WHERE p.id=ANY(t.person_id)) personer
  FROM treff t LEFT JOIN LATERAL (
    SELECT video_ms,min(utdrag) utdrag FROM (
      SELECT 'tekst' slag,video_ms,tekst utdrag,NULL::text farge,NULL::uuid pid FROM video_tekst WHERE asset_id=t.id AND kilde=t.why
        AND ((kilde='tekst' AND ${v.tekst}) OR (kilde='tale' AND ${v.tale}))
      UNION ALL SELECT 'motiv',video_ms,label,color,NULL FROM objects WHERE asset_id=t.id AND t.why='motiv' AND score>=0.4
      UNION ALL SELECT 'motiv',video_ms,label,NULL,NULL FROM clip_motiv WHERE asset_id=t.id AND t.why='motiv'
      UNION ALL SELECT 'person',fa.video_ms,NULL,NULL,fa.person_id FROM faces fa JOIN people p ON p.id=fa.person_id
        WHERE fa.asset_id=t.id AND ${synlig} AND t.why='person'
    ) del WHERE video_ms IS NOT NULL AND (${iRamme})
    -- Øyeblikket der flest av ordene passer, ellers det første.
    GROUP BY video_ms ORDER BY count(DISTINCT coalesce(utdrag,pid::text)) DESC,video_ms LIMIT 1
  ) tid ON t.type='video' ORDER BY t.sikkert DESC,t.relevans DESC,${plan.motiv ? 't.avstand ASC NULLS LAST,' : ''}t.lokal DESC,t.id`,
    param,
  );
  const ord = [...plan.ord.map((o) => o.ord), ...plan.personer.map((p) => p.navn), ...plan.ord.flatMap((o) => o.former)];
  return {
    items: rows.map((r) => {
      const at = r.type === 'video' && r.video_ms != null ? r.video_ms / 1000 : undefined;
      const tekst = r.why === 'tekst' || r.why === 'tale' ? r.utdrag || r[r.why] || '' : '';
      const indeks = ord.map((o) => tekst.toLowerCase().indexOf(o)).find((i) => i >= 0) ?? 0;
      const start = Math.max(0, indeks - 120);
      const people = r.personer.filter(Boolean);
      return {
        title: r.original_name || undefined,
        sub: linje(datotekst(r.lokal), r.sted),
        why: r.why,
        url: '/bilde/' + r.id + (at == null ? '' : '?t=' + at),
        at,
        id: r.id,
        type: r.type,
        duration_ms: r.duration_ms ?? undefined,
        is_favorite: r.is_favorite,
        taken_at: r.taken_at ?? undefined,
        place: r.sted || undefined,
        people: people.length ? people : undefined,
        labels: r.etiketter.length ? r.etiketter : undefined,
        excerpt: tekst.slice(start, start + 1200).trim() || undefined,
        thumb: '/api/assets/' + r.id + '/thumb',
      };
    }),
    status: st, tolkning: felles?.svar,
  };
}
