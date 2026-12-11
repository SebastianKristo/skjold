// Glimt-tjenesten: Skjold Glimt er et vindu inn til Glimt i Skjoldlab, for brukere som har koblet seg og sagt ja.
// Skjoldlab eier minnet, samtalene og personligheten. Skjold Glimt har sitt eget utseende, men leser og skriver her (én kopi).
// Kontrakten står i docs/glimt-tjeneste.md.
//
// Tilgang, sjekket på hvert kall:
//   1. «Authorization: Bearer skl_…»: en tjenestenøkkel som admin har gitt rettigheten «Glimt for brukere» (tjenestenokler.js).
//   2. «X-Skjold-Glimt-Lenke: sgl_…»: lenken til én bruker (lenker.js), laget med den samme nøkkelen.
//   3. Brukeren har slått på «La Skjold Glimt bruke Glimt-minnet og samtalene mine» (av som standard).
// Ingen kall kan nå en annen bruker: brukeren kommer bare fra lenken, aldri fra en id i forespørselen.
//
// Personvern (filter.js): økonomi, helse og hemmeligheter sendes aldri til Skjold Glimt. Svarene lages uten verktøy, med en lokal
// modell (aldri sky) gjennom AI-gaten med prioriteten «ekstern», så Skjoldlabs egne kall går foran.
//
// Ruter (montert på /api/ai/glimt-tjeneste):
//   POST   /koble {sub | kode, glimtBruker?}        → 201 {lenke:'sgl_…', bruker:{navn}}     (bare nøkkel, ingen lenke ennå)
//   DELETE /koble                                    → {ok}                                    (fjerner lenken i forespørselen)
//   GET    /meg                                      → {bruker:{navn}, glimt:{navn, figur, tone}, figurer, toner}
//   PATCH  /meg {figur?, tone?}                      → samme som GET
//   GET    /minne                                    → {punkter:[{id, tekst, kilde, opprettet, endret}], holdtTilbake:N}
//   POST   /minne {tekst}                            → 201 {punkt} | 200 {holdtTilbake:true} (lagret i Skjoldlab, vises ikke her)
//   PATCH  /minne/:id {tekst}                        → {punkt}
//   DELETE /minne/:id                                → {ok}
//   GET    /samtaler                                 → {samtaler:[samtale]}
//   POST   /samtaler {tittel?}                       → 201 samtale (i mappen «Skjold Glimt» i Chat)
//   GET    /samtaler/:id                             → {samtale, meldinger:[melding]}
//   PATCH  /samtaler/:id {tittel?, festet?}          → samtale
//   DELETE /samtaler/:id                             → {ok}
//   POST   /samtaler/:id/svar {innhold, handling?:'ny'|'pa-nytt'} → NDJSON, samme hendelser som Skjold Glimt:
//            {t:'bruker', melding} {t:'start', melding, modell} {t:'ko', status, plass} {t:'tekst', d} {t:'ferdig', melding}
//            {t:'feil', feil, melding} {t:'tittel', tittel}
//   POST   /samtaler/:id/stopp                       → {ok}
import { Hono } from 'hono';
import { randomUUID } from 'node:crypto';
import { q } from '../../db.js';
import { userInfo } from '../../auth/session.js';
import { tjenesteNokkelFra, harGlimtRett, slippInn } from '../../ai/tjenestenokler.js';
import { gateChat, maskSecrets } from '../../ai/gate.js';
import { resolveTask, jobStart, jobEnd, jobUpdate } from '../../ai/run.js';
import { osloNowLine } from '../../ai/tool-router.js';
import { memoryOf43, addMemory43, removeMemory43 } from '../../ai/memory.js';
import { listMemory, deleteMemory } from '../memory/remember.js';
import { personalityOf, setPersonality, PERSONALITIES, PERSONALITY_LABELS, PERSONA_PROMPT } from '../personality.js';
import { glimtSettingsOf, cleanGlimtPatch, saveGlimtSettings, charName, CHARS } from '../settings.js';
import { isExplicitMemory52 } from '../last-visit.js';
import { minneSkjult, huskerSkjult, samtaleSkjult } from './filter.js';
import { lagLenke, lenkeFra, fjernLenkeMedToken } from './lenker.js';

const NS = { 'Cache-Control': 'no-store' };
const feil = (c, error, status, extra = {}) => c.json({ error, ...extra }, status, NS);
export const MAPPE = 'Skjold Glimt';
export const KILDE = 'Skjold Glimt';
const mappeId = (u) => `glimt:${u}`;
const parse = (s, d) => { try { return JSON.parse(s) ?? d; } catch { return d; } };
const navnPa = (u) => { const i = userInfo(u); return i?.displayName || i?.name || i?.username || 'deg'; };

// Mislykkede koblinger per nøkkel (gjetting på koder): maks 10 per 10 minutter.
const bomKoble = new Map();
const KOBLE_MAKS = 10, KOBLE_VINDU = 10 * 60_000;
const forMangeBom = (id, naa = Date.now()) => (bomKoble.get(id) ?? []).filter((t) => naa - t < KOBLE_VINDU).length >= KOBLE_MAKS;
const bom = (id, naa = Date.now()) => bomKoble.set(id, [...(bomKoble.get(id) ?? []).filter((t) => naa - t < KOBLE_VINDU), naa]);
const aktive = new Map(); // samtale-id → {ac, user}
/** Tester: tøm tellerne og de aktive svarene. */
export const _nullstillTjeneste = () => { bomKoble.clear(); aktive.clear(); };

export const glimtTjenesteApi = new Hono();

glimtTjenesteApi.use('*', async (c, next) => {
  const k = tjenesteNokkelFra(c);
  if (!k) return feil(c, c.req.header('authorization') ? 'Ugyldig tjenestenøkkel' : 'Tjenestenøkkel mangler (Authorization: Bearer …)', 401);
  if (!harGlimtRett(k)) return feil(c, `Nøkkelen «${k.navn}» har ikke rettigheten «Glimt for brukere». Admin slår den på i Innstillinger → Glimt og AI → AI → Tjenester.`, 403, { rett: false });
  c.set('tjenestenokkel', k);
  if (c.req.method === 'POST' && /\/koble\/?$/.test(c.req.path)) return next();
  const l = lenkeFra(c.req.header('x-skjold-glimt-lenke'), k);
  if (l.error) return feil(c, l.error, l.status, l.samtykke === false ? { samtykke: false } : {});
  c.set('user', l.user);
  c.set('lenke', l.lenke);
  await next();
});

/* ---------------- Kobling ---------------- */

glimtTjenesteApi.post('/koble', async (c) => {
  const k = c.get('tjenestenokkel');
  if (forMangeBom(k.id)) return c.json({ error: 'For mange forsøk. Vent litt.' }, 429, { ...NS, 'Retry-After': '600' });
  const b = await c.req.json().catch(() => ({}));
  const r = lagLenke({ nokkel: k, kode: b?.kode ? String(b.kode) : null, sub: !b?.kode && b?.sub ? String(b.sub) : null, glimtNavn: b?.glimtBruker });
  if (r.error) { if (r.status !== 400) bom(k.id); return feil(c, r.error, r.status, r.samtykke === false ? { samtykke: false } : {}); }
  console.info(`[glimt-tjeneste] «${k.navn}» koblet en bruker (${r.lenke.via})`);
  return c.json({ lenke: r.token, via: r.lenke.via, bruker: { navn: navnPa(r.lenke.user) } }, 201, NS);
});
glimtTjenesteApi.delete('/koble', (c) => { fjernLenkeMedToken(c.req.header('x-skjold-glimt-lenke')); return c.json({ ok: true }, 200, NS); });

/* ---------------- Glimt: navn, figur og tone ---------------- */

function meg(u) {
  const s = glimtSettingsOf(u);
  return { bruker: { navn: navnPa(u) }, glimt: { navn: charName(s.char), figur: s.char, tone: personalityOf(u) },
    figurer: CHARS.map((x) => ({ id: x.id, navn: x.name })), toner: PERSONALITIES.map((id) => ({ id, navn: PERSONALITY_LABELS[id] })) };
}
glimtTjenesteApi.get('/meg', (c) => c.json(meg(c.get('user')), 200, NS));
glimtTjenesteApi.patch('/meg', async (c) => {
  const u = c.get('user'), b = await c.req.json().catch(() => ({}));
  if (b?.tone !== undefined) { if (!PERSONALITIES.includes(b.tone)) return feil(c, `tone må være ${PERSONALITIES.join(', ')}`, 400); setPersonality(u, b.tone); }
  if (b?.figur !== undefined) {
    const { next, errors } = cleanGlimtPatch({ char: b.figur }, glimtSettingsOf(u), u);
    if (errors.length) return feil(c, errors.join('. '), 400);
    saveGlimtSettings(u, next);
  }
  return c.json(meg(u), 200, NS);
});

/* ---------------- Minne ---------------- */

// To kilder, begge Skjoldlabs: AI-minnet (m…, det Chat og Glimt bruker) og «Glimt husker» (g…, fakta og navn).
const punktM = (m) => ({ id: `m${m.id}`, tekst: m.text, kilde: m.src, opprettet: m.created, endret: m.updated });
const tekstG = (m) => (m.kind === 'alias' ? `«${m.match}» er ${m.title || m.type}` : [m.title, m.match, m.note].filter(Boolean)[0] ?? m.match);
const punktG = (m) => ({ id: `g${m.id}`, tekst: tekstG(m), kilde: 'Glimt husker', opprettet: new Date(m.created).toISOString(), endret: new Date(m.created).toISOString(), bareLes: m.kind === 'alias' });
/** Det Skjold Glimt får se, og hvor mye som er holdt tilbake. */
export function synligMinne(u) {
  const a = memoryOf43(u), g = listMemory(u);
  const punkter = [...a.filter((m) => !minneSkjult(m)).map(punktM), ...g.filter((m) => !huskerSkjult(m)).map(punktG)];
  return { punkter, holdtTilbake: a.length + g.length - punkter.length };
}
const finnM = (u, id) => { const m = /^m(\d+)$/.exec(String(id)); return m ? memoryOf43(u).find((x) => x.id === Number(m[1]) && !minneSkjult(x)) ?? null : null; };
const finnG = (u, id) => { const m = /^g(\d+)$/.exec(String(id)); return m ? listMemory(u).find((x) => x.id === Number(m[1]) && !huskerSkjult(x)) ?? null : null; };

glimtTjenesteApi.get('/minne', (c) => c.json(synligMinne(c.get('user')), 200, NS));
glimtTjenesteApi.post('/minne', async (c) => {
  const u = c.get('user'), b = await c.req.json().catch(() => ({}));
  const t = String(b?.tekst ?? '').trim();
  if (t.length < 2) return feil(c, 'Skriv hva Glimt skal huske', 400);
  const r = addMemory43(u, [t], KILDE);
  const p = r.added[0];
  if (!p) return c.json({ ok: true, fantes: true }, 200, NS);
  if (minneSkjult(p)) return c.json({ ok: true, holdtTilbake: true }, 200, NS); // lagret i Skjoldlab, men vises ikke i Skjold Glimt
  return c.json({ punkt: punktM(p) }, 201, NS);
});
glimtTjenesteApi.patch('/minne/:id', async (c) => {
  const u = c.get('user'), m = finnM(u, c.req.param('id'));
  if (!m) return feil(c, /^g/.test(c.req.param('id')) ? 'Dette punktet endres i Skjoldlab' : 'Fant ikke punktet', /^g\d+$/.test(c.req.param('id')) && finnG(u, c.req.param('id')) ? 400 : 404);
  const b = await c.req.json().catch(() => ({}));
  const t = String(b?.tekst ?? '').replace(/\s+/g, ' ').trim().slice(0, 1000);
  if (t.length < 2) return feil(c, 'Teksten er for kort', 400);
  q('UPDATE ai_memory43 SET text=?, updated=? WHERE id=? AND user_id=?').run(t, Date.now(), m.id, u);
  const ny = memoryOf43(u).find((x) => x.id === m.id);
  if (minneSkjult(ny)) return c.json({ ok: true, holdtTilbake: true }, 200, NS);
  return c.json({ punkt: punktM(ny) }, 200, NS);
});
glimtTjenesteApi.delete('/minne/:id', (c) => {
  const u = c.get('user'), id = c.req.param('id');
  const m = finnM(u, id), g = m ? null : finnG(u, id);
  if (m) removeMemory43(u, [m.id]);
  else if (g) deleteMemory(u, g.id);
  else return feil(c, 'Fant ikke punktet', 404);
  return c.json({ ok: true }, 200, NS);
});

/* ---------------- Samtaler ---------------- */

const fraGlimt = (m) => m?.meta?.kilde === KILDE;
/** Skjult for Skjold Glimt? Meldinger som kom fra Skjold Glimt, er allerede der og teller ikke med i tekstsjekken. */
function skjult(r) {
  if (!r) return true;
  if (r.folder_id && q('SELECT sys FROM hl_chat_folders WHERE id=?').get(r.folder_id)?.sys) return true;
  const ms = parse(r.messages, []);
  return samtaleSkjult({ ...r, title: fraGlimt(ms[0]) ? '' : r.title }, ms.map((m) => (fraGlimt(m) ? { ...m, content: '' } : m)));
}
const rad = (u, id) => { const r = q('SELECT * FROM hl_chats WHERE id=? AND user_id=?').get(String(id ?? ''), u); return r && !skjult(r) ? r : null; };
const tid = (t) => (typeof t === 'number' ? t : Date.parse(t) || null);
const samtaleUt = (r) => ({ id: r.id, tittel: r.title === 'Ny samtale' ? '' : r.title, modell: r.model || '', festet: !!r.pinned, mappe: r.folder_id === mappeId(r.user_id) ? MAPPE : null,
  kilde: parse(r.settings, {}).kilde === KILDE ? KILDE : 'Skjoldlab', opprettet: r.created, endret: r.updated });
const meldingUt = (m, i) => ({ id: `m${i}`, rolle: m.role === 'assistant' ? 'assistent' : 'bruker', innhold: String(m.content ?? ''), tenking: '', modell: m.meta?.model ?? m.model ?? null,
  vedlegg: [], info: m.meta?.kilde === KILDE ? { kilde: KILDE } : {}, feil: m.meta?.error ?? null, opprettet: tid(m.ts) });
const meldingerUt = (r) => parse(r.messages, []).map((m, i) => [m, i]).filter(([m]) => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string').map(([m, i]) => meldingUt(m, i));

function sikreMappe(u) {
  const id = mappeId(u);
  if (!q('SELECT 1 FROM hl_chat_folders WHERE id=?').get(id)) q('INSERT INTO hl_chat_folders(id,user_id,name,open,created) VALUES(?,?,?,1,?)').run(id, u, MAPPE, Date.now());
  return id;
}
function lagSamtale(u, tittel = '') {
  const id = randomUUID(), now = Date.now();
  q('INSERT INTO hl_chats(id,user_id,title,model,folder_id,settings,messages,created,updated) VALUES(?,?,?,?,?,?,?,?,?)')
    .run(id, u, String(tittel || '').trim().slice(0, 200) || 'Ny samtale', null, sikreMappe(u), JSON.stringify({ kilde: KILDE }), '[]', now, now);
  return q('SELECT * FROM hl_chats WHERE id=?').get(id);
}

glimtTjenesteApi.get('/samtaler', (c) => {
  const u = c.get('user');
  const rows = q('SELECT * FROM hl_chats WHERE user_id=? ORDER BY pinned DESC, updated DESC LIMIT 500').all(u).filter((r) => !skjult(r));
  return c.json({ samtaler: rows.map(samtaleUt) }, 200, NS);
});
glimtTjenesteApi.post('/samtaler', async (c) => {
  const b = await c.req.json().catch(() => ({}));
  return c.json(samtaleUt(lagSamtale(c.get('user'), b?.tittel)), 201, NS);
});
glimtTjenesteApi.get('/samtaler/:id', (c) => {
  const r = rad(c.get('user'), c.req.param('id'));
  return r ? c.json({ samtale: samtaleUt(r), meldinger: meldingerUt(r) }, 200, NS) : feil(c, 'Fant ikke samtalen', 404);
});
glimtTjenesteApi.patch('/samtaler/:id', async (c) => {
  const r = rad(c.get('user'), c.req.param('id'));
  if (!r) return feil(c, 'Fant ikke samtalen', 404);
  const b = await c.req.json().catch(() => ({}));
  if (b?.tittel !== undefined) q('UPDATE hl_chats SET title=? WHERE id=?').run(String(b.tittel).trim().slice(0, 200) || 'Ny samtale', r.id);
  if (b?.festet !== undefined) q('UPDATE hl_chats SET pinned=? WHERE id=?').run(b.festet ? 1 : 0, r.id);
  return c.json(samtaleUt(q('SELECT * FROM hl_chats WHERE id=?').get(r.id)), 200, NS);
});
glimtTjenesteApi.delete('/samtaler/:id', (c) => {
  const r = rad(c.get('user'), c.req.param('id'));
  if (!r) return feil(c, 'Fant ikke samtalen', 404);
  q('DELETE FROM hl_chats WHERE id=? AND user_id=?').run(r.id, r.user_id);
  return c.json({ ok: true }, 200, NS);
});
glimtTjenesteApi.post('/samtaler/:id/stopp', (c) => {
  const a = aktive.get(c.req.param('id'));
  if (a && a.user === c.get('user')) a.ac.abort(new Error('Stoppet'));
  return c.json({ ok: true }, 200, NS);
});

/* ---------------- Svar ---------------- */

const TONE = { off: 'Svar nøkternt og saklig, uten spøk.', little: 'Du kan ha litt humor, høyst én kort spøk, og aldri om alvorlige ting.', full: 'Du er en leken rakker med mye humor, men alltid snill, og aldri spøk om alvorlige ting.' };
/** Systemprompten: Glimt-personligheten, tiden og minnet (filtrert, så økonomi og helse aldri er med). */
export function systemFor(u, now = Date.now()) {
  const s = glimtSettingsOf(u), navn = charName(s.char), tone = personalityOf(u);
  const minne = synligMinne(u).punkter.map((p) => `- ${p.tekst}`).slice(0, 80);
  let m = '';
  for (const l of minne) { if (m.length + l.length > 4000) break; m += `\n${l}`; }
  return [
    tone === 'off' ? 'Du er Glimt, en hjelpsom assistent. Korte, klare svar på norsk bokmål.' : PERSONA_PROMPT,
    navn !== 'Glimt' ? `Brukeren har valgt figuren ${navn}. Du heter fortsatt Glimt, men kan gjerne ha litt av ${navn} i deg.` : '',
    TONE[tone] ?? '',
    `Du snakker med ${navnPa(u)} i Skjold Glimt. Du har ingen verktøy her: ikke økonomi, helse, kalender eller nett. Spør brukeren om å åpne Skjoldlab for det.`,
    osloNowLine(now),
    m ? `Det du vet om brukeren (minne, bruk når det er relevant):${m}` : '',
  ].filter(Boolean).join('\n');
}
/** Lokal modell for chat (aldri sky), innenfor nøkkelens modelliste. → navn | null */
async function modellFor(u, k) {
  const r = await resolveTask('chat', { user: u, localOnly: true });
  const lokale = (r.list ?? []).filter((x) => x.provider === 'ollama' && !x.engine);
  const lov = (k.modeller ?? []).length ? lokale.filter((x) => k.modeller.some((m) => m === x.id || `${m}:latest` === x.id || m === `${x.id}:latest`)) : lokale;
  return lov[0]?.id ?? null;
}
const midlertidigTittel = (t) => { const s = String(t ?? '').replace(/\s+/g, ' ').trim(); return s.length > 48 ? `${s.slice(0, 45).replace(/\s+\S*$/, '')} …` : s || 'Ny samtale'; };
const huskTekst = (t) => String(t ?? '').replace(/^(?:husk\s+at|husk:|noter\s+at|lagre\s+at)\s*/i, '').trim();

glimtTjenesteApi.post('/samtaler/:id/svar', async (c) => {
  const u = c.get('user'), k = c.get('tjenestenokkel');
  const r0 = rad(u, c.req.param('id'));
  if (!r0) return feil(c, 'Fant ikke samtalen', 404);
  if (aktive.has(r0.id)) return feil(c, 'Det skrives allerede et svar i denne samtalen.', 409);
  const b = await c.req.json().catch(() => ({}));
  const handling = b?.handling ?? 'ny';
  let meldinger = parse(r0.messages, []);
  const now = Date.now();
  let brukerMelding = null, tittel = null;
  if (handling === 'ny') {
    const tekst = String(b?.innhold ?? '').trim().slice(0, 32_000);
    if (!tekst) return feil(c, 'Skriv en melding først.', 400);
    meldinger.push({ role: 'user', content: tekst, ts: now, meta: { kilde: KILDE } });
    brukerMelding = meldingUt(meldinger.at(-1), meldinger.length - 1);
    if (!meldinger.some((m, i) => m.role === 'user' && i < meldinger.length - 1) && (r0.title === 'Ny samtale' || !r0.title)) tittel = midlertidigTittel(tekst);
    if (isExplicitMemory52(tekst)) { const t = huskTekst(tekst); if (t) addMemory43(u, [t], KILDE); }
  } else if (handling === 'pa-nytt') {
    while (meldinger.length && meldinger.at(-1).role === 'assistant') meldinger.pop();
    if (!meldinger.length || meldinger.at(-1).role !== 'user') return feil(c, 'Det er ingen melding å svare på.', 400);
  } else return feil(c, 'Ukjent handling.', 400);

  let modell;
  try { modell = await modellFor(u, k); } catch (e) { return feil(c, maskSecrets(e?.message ?? String(e)), 502); }
  if (!modell) return feil(c, 'Fant ingen lokal modell for Chat i Skjoldlab.', 503);
  const slipp = slippInn(k);
  if (!slipp.ok) return c.json({ error: slipp.grunn }, 429, { ...NS, 'Retry-After': String(slipp.ventS) });

  // Lagre brukerens melding før svaret, så den ikke går tapt om svaret feiler.
  q('UPDATE hl_chats SET messages=?, updated=?, title=coalesce(?, title) WHERE id=?').run(JSON.stringify(meldinger), now, tittel, r0.id);
  const historikk = meldinger.filter((m) => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content).slice(-30).map((m) => ({ role: m.role, content: m.content }));
  const body = { messages: [{ role: 'system', content: systemFor(u) }, ...historikk], think: false };
  const ac = new AbortController();
  aktive.set(r0.id, { ac, user: u });
  const jobb = jobStart({ user: u, task: 'chat', title: `Skjold Glimt · ${tittel ?? r0.title}`.slice(0, 160), model: modell, provider: 'ollama' });
  const assistentIndex = meldinger.length;

  const enc = new TextEncoder();
  let ctrl = null, innhold = '', lukket = false;
  const skriv = (o) => { if (lukket || !ctrl) return; try { ctrl.enqueue(enc.encode(`${JSON.stringify(o)}\n`)); } catch { /* lukket */ } };
  const lagreSvar = (ekstra = {}) => {
    const r = q('SELECT messages FROM hl_chats WHERE id=?').get(r0.id);
    if (!r) return null;
    const ms = parse(r.messages, []);
    const m = { role: 'assistant', content: innhold, ts: Date.now(), meta: { kilde: KILDE, model: modell, ...ekstra } };
    ms.splice(assistentIndex, ms.length - assistentIndex, m);
    q('UPDATE hl_chats SET messages=?, updated=?, model=? WHERE id=?').run(JSON.stringify(ms), Date.now(), modell, r0.id);
    return meldingUt(m, assistentIndex);
  };
  const strom = new ReadableStream({
    async start(cc) {
      ctrl = cc;
      if (brukerMelding) skriv({ t: 'bruker', melding: brukerMelding });
      skriv({ t: 'start', melding: { id: `m${assistentIndex}`, rolle: 'assistent', innhold: '', tenking: '', modell, vedlegg: [], info: { kilde: KILDE }, feil: null, opprettet: Date.now() }, modell, evner: ['completion'] });
      let feilen = null, stoppet = false;
      try {
        await gateChat({ model: modell, body, priority: 'ekstern', backend: 'ollama', short: false, allowThink: false, signal: ac.signal, label: `Skjold Glimt · ${k.navn}`,
          onQueue: ({ position }) => skriv({ t: 'ko', status: 'venter', plass: position }),
          onStart: ({ cold }) => skriv({ t: 'ko', status: 'i_gang', kald: !!cold }),
          onChunk: (j) => { const d = j?.message?.content; if (d) { innhold += d; skriv({ t: 'tekst', d }); } } });
      } catch (e) {
        if (e?.kind === 'cancelled' || ac.signal.aborted) stoppet = true;
        else feilen = maskSecrets(e?.message ?? String(e));
      } finally { aktive.delete(r0.id); slipp.ferdig(); }
      const ferdig = lagreSvar(feilen ? { error: feilen } : stoppet ? { stopped: true } : {});
      if (feilen) { jobUpdate(jobb, { status: 'fail', error: feilen }); skriv({ t: 'feil', feil: feilen, kode: '', melding: ferdig }); }
      else { jobEnd(jobb, { model: modell }); skriv({ t: 'ferdig', melding: ferdig }); }
      if (tittel) skriv({ t: 'tittel', tittel });
      lukket = true;
      try { cc.close(); } catch { /* */ }
    },
    cancel() { lukket = true; ac.abort(new Error('Klienten lukket forbindelsen')); },
  });
  return new Response(strom, { status: 200, headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' } });
});

glimtTjenesteApi.all('*', (c) => feil(c, `Finnes ikke i Glimt-tjenesten: ${c.req.method} ${c.req.path}`, 404));

