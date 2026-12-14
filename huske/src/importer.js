// Skjold Huske · flytting: eksport til fil, import fra fil og «Hent fra Skjoldlab».
//
// Formatet (format «skjold-huske», versjon 1) er et øyeblikksbilde av det API-et gir (lab/docs/huske-kontrakt.md), så samme
// import virker for en fil fra Huske og for det som hentes fra Skjoldlab:
//   { format, versjon, laget, kilde, bruker:{id, username, name}, lists, items, layout:{groups, ungrouped}, places, settings }
//
// Importen går gjennom de vanlige rutene (POST /api/tasks/lists, POST /api/tasks, …) som brukeren selv, så alle regler gjelder.
// - Lister med samme navn som en av dine lister slås sammen. Ellers lages en ny liste.
// - Oppgavene som er importert før, huskes (kv «flytting_kart»), så en ny import lager ikke dubletter.
// - Oppgaver som var tildelt deg, blir tildelt deg her. Tildelinger til andre og deling må settes opp på nytt.
// - Grupper, rekkefølgen i listene, steder og innstillingene for påminnelser følger med.
// Skjoldlab endres ikke: «Hent fra Skjoldlab» bare leser (med et midlertidig app-token som trekkes tilbake etterpå).
import { kv } from './lab/db.js';
import { HttpFeil } from './feil.js';

export const FORMAT = 'skjold-huske';
const MAKS_OPPGAVER = 5000;
const FELT = ['title', 'due', 'time', 'rep', 'early', 'flag', 'note', 'prio', 'urgent', 'tags', 'dl', 'geo', 'place', 'done'];
const tekst = (s, n = 200) => String(s ?? '').trim().slice(0, n);

/** Adressen til Skjoldlab: http(s), uten sti. */
export function rensAdresse(a) {
  let u;
  try { u = new URL(/^https?:\/\//i.test(String(a ?? '').trim()) ? String(a).trim() : `https://${String(a ?? '').trim()}`); } catch { throw new HttpFeil(400, 'Skriv adressen til Skjoldlab, for eksempel https://lab.eksempel.no'); }
  if (!/^https?:$/.test(u.protocol) || !u.hostname || u.username || u.password) throw new HttpFeil(400, 'Adressen må være http:// eller https://');
  return u.origin;
}

/**
 * kall(userId, metode, sti, kropp?) → {status, data}: kjører en API-rute som brukeren (src/app.js).
 * hent: fetch (byttes i testene).
 */
export function lagFlytting({ kall, hent = fetch, log = () => {} }) {
  const ok = (r, hva) => { if (r.status >= 400) throw new HttpFeil(r.status, `${hva}: ${r.data?.error ?? r.status}`); return r.data; };

  /** Øyeblikksbildet for brukeren her (eksport). */
  async function eksport(userId) {
    const huske = ok(await kall(userId, 'GET', '/api/huske'), 'Oversikten');
    const lists = ok(await kall(userId, 'GET', '/api/tasks/lists'), 'Listene').lists;
    const items = ok(await kall(userId, 'GET', '/api/tasks'), 'Oppgavene').items;
    const layout = ok(await kall(userId, 'GET', '/api/huske/layout'), 'Gruppene');
    const places = ok(await kall(userId, 'GET', '/api/huske/places'), 'Stedene').places;
    const settings = ok(await kall(userId, 'GET', '/api/huske/settings'), 'Innstillingene');
    return { format: FORMAT, versjon: 1, laget: new Date().toISOString(), kilde: 'huske', bruker: { id: huske.me?.id ?? userId, name: huske.me?.name ?? '' },
      lists, items, layout: { groups: layout.groups, ungrouped: layout.ungrouped }, places, settings };
  }

  /** Leser inn et øyeblikksbilde for brukeren. → {lister:{nye, slattSammen}, oppgaver:{nye, hoppetOver, feil}, grupper, steder, innstillinger} */
  async function importer(userId, snap) {
    if (!snap || typeof snap !== 'object' || snap.format !== FORMAT) throw new HttpFeil(400, 'Fila er ikke en eksport fra Skjold Huske eller Skjoldlab.');
    if (!Array.isArray(snap.lists) || !Array.isArray(snap.items)) throw new HttpFeil(400, 'Eksporten mangler lister eller oppgaver.');
    if (snap.items.length > MAKS_OPPGAVER) throw new HttpFeil(413, `Høyst ${MAKS_OPPGAVER} oppgaver per import.`);
    const kilde = tekst(snap.kilde, 20) + ':' + tekst(snap.server ?? '', 200) + ':' + tekst(snap.bruker?.id, 80);
    const kart = kv.get(userId, 'flytting_kart', {}) ?? {};
    const k = (kart[kilde] ??= { lister: {}, oppgaver: {} });
    const rapport = { lister: { nye: 0, slattSammen: 0 }, oppgaver: { nye: 0, hoppetOver: 0, feil: 0 }, grupper: 0, steder: 0, innstillinger: false, feil: [] };

    // 1. Listene: kjent fra før, samme navn, eller ny.
    let mine = ok(await kall(userId, 'GET', '/api/tasks/lists'), 'Listene').lists;
    const finnes = (id) => mine.some((l) => l.id === id);
    for (const l of snap.lists) {
      const id = tekst(l?.id, 80), navn = tekst(l?.name, 40);
      if (!id || !navn) continue;
      if (k.lister[id] && finnes(k.lister[id])) continue;
      const lik = mine.find((x) => x.name.toLowerCase() === navn.toLowerCase());
      if (lik) { k.lister[id] = lik.id; rapport.lister.slattSammen++; continue; }
      const r = await kall(userId, 'POST', '/api/tasks/lists', { name: navn, ...(/^#[0-9a-f]{6}$/i.test(l.color ?? '') ? { color: l.color } : {}) });
      if (r.status >= 400) { rapport.feil.push(`Listen «${navn}»: ${r.data?.error ?? r.status}`); continue; }
      k.lister[id] = r.data.list.id; mine = r.data.lists; rapport.lister.nye++;
    }

    // 2. Oppgavene (ikke arkiverte). Rekkefølgen (pos) settes etterpå per liste.
    const rekkefølge = new Map(); // ny liste → [{pos, id}]
    // Din egen eksport tilbake til samme Huske: oppgavene som fortsatt finnes (samme id og tittel), lages ikke på nytt.
    const egne = new Set();
    if (snap.kilde === 'huske' && snap.bruker?.id === userId) for (const x of ok(await kall(userId, 'GET', '/api/tasks'), 'Oppgavene').items) egne.add(`${x.id}|${x.title}`);
    for (const it of snap.items) {
      if (!it || it.archived || !tekst(it.title)) continue;
      const nøkkel = String(it.id);
      if (k.oppgaver[nøkkel] || egne.has(`${it.id}|${it.title}`)) { rapport.oppgaver.hoppetOver++; continue; }
      const liste = it.list ? k.lister[it.list] : null;
      const b = {};
      for (const f of FELT) if (it[f] !== undefined && it[f] !== null) b[f] = it[f];
      b.title = tekst(it.title);
      if (Array.isArray(it.subs)) b.subs = it.subs.map((s) => ({ n: tekst(s?.n, 200), done: !!s?.done })).filter((s) => s.n);
      if (b.tags && !Array.isArray(b.tags)) delete b.tags;
      if (typeof b.geo === 'string') { try { b.geo = JSON.parse(b.geo); } catch { delete b.geo; } }
      if (liste) b.list = liste;
      if (it.assignee && snap.bruker?.id && it.assignee === snap.bruker.id) b.assignee = userId;
      let r = await kall(userId, 'POST', '/api/tasks', b);
      if (r.status >= 400 && (b.geo || b.place)) { delete b.geo; delete b.place; r = await kall(userId, 'POST', '/api/tasks', b); }
      if (r.status >= 400) { rapport.oppgaver.feil++; if (rapport.feil.length < 20) rapport.feil.push(`«${b.title}»: ${r.data?.error ?? r.status}`); continue; }
      k.oppgaver[nøkkel] = r.data.item.id; rapport.oppgaver.nye++;
      if (it.pos != null && !it.done) { const l = r.data.item.list; if (!rekkefølge.has(l)) rekkefølge.set(l, []); rekkefølge.get(l).push({ pos: +it.pos, id: r.data.item.id }); }
    }
    for (const [liste, rad] of rekkefølge) {
      const åpne = ok(await kall(userId, 'GET', `/api/tasks?list=${encodeURIComponent(liste)}`), 'Lista').items.filter((x) => !x.done && !x.archived);
      const sortert = rad.sort((a, b) => a.pos - b.pos).map((x) => x.id);
      const resten = åpne.filter((x) => !sortert.includes(x.id)).sort((a, b) => (a.pos ?? 1e12) - (b.pos ?? 1e12)).map((x) => x.id);
      await kall(userId, 'PUT', `/api/huske/lists/${encodeURIComponent(liste)}/order`, { ids: [...resten, ...sortert] });
    }

    // 3. Gruppene: samme navn brukes, ellers en ny gruppe. Listene legges i gruppen de var i.
    if (snap.layout && Array.isArray(snap.layout.groups)) {
      let lay = ok(await kall(userId, 'GET', '/api/huske/layout'), 'Gruppene');
      for (const g of snap.layout.groups) {
        const navn = tekst(g?.name, 40);
        if (!navn) continue;
        const ider = (Array.isArray(g.lists) ? g.lists : []).map((id) => k.lister[id]).filter(Boolean);
        let mål = lay.groups.find((x) => x.name.toLowerCase() === navn.toLowerCase());
        if (!mål) {
          const r = await kall(userId, 'POST', '/api/huske/groups', { name: navn });
          if (r.status >= 400) { rapport.feil.push(`Gruppen «${navn}»: ${r.data?.error ?? r.status}`); continue; }
          lay = r.data; mål = r.data.group; rapport.grupper++;
        }
        if (!ider.length) continue;
        const flytt = new Set(ider), fjern = (a) => a.filter((x) => !flytt.has(x));
        const r = await kall(userId, 'PUT', '/api/huske/layout', { groups: lay.groups.map((x) => ({ id: x.id, lists: x.id === mål.id ? [...fjern(x.lists), ...ider] : fjern(x.lists) })), ungrouped: fjern(lay.ungrouped) });
        if (r.status < 400) lay = ok(await kall(userId, 'GET', '/api/huske/layout'), 'Gruppene');
      }
    }

    // 4. Stedene (samme navn hoppes over).
    if (Array.isArray(snap.places)) {
      const har = new Set(ok(await kall(userId, 'GET', '/api/huske/places'), 'Stedene').places.map((p) => p.name.toLowerCase()));
      for (const p of snap.places) {
        if (!p?.name || har.has(String(p.name).toLowerCase())) continue;
        const r = await kall(userId, 'POST', '/api/huske/places', { name: p.name, lat: p.lat, lon: p.lon, radius: p.radius, place: p.place ?? null });
        if (r.status < 400) { rapport.steder++; har.add(String(p.name).toLowerCase()); }
      }
    }

    // 5. Innstillingene for påminnelser (ikke Home Assistant-tjenesten, den hører til serveren).
    const s = snap.settings;
    if (s && typeof s === 'object') {
      const b = {};
      for (const f of ['allDayTime', 'eveningTime', 'morningTime', 'defaultEarly', 'snoozeDefault']) if (typeof s[f] === 'string') b[f] = s[f];
      if (s.channels && typeof s.channels === 'object') b.channels = Object.fromEntries(['web', 'app'].filter((x) => typeof s.channels[x] === 'boolean').map((x) => [x, s.channels[x]]));
      if (s.defaultList && k.lister[s.defaultList]) b.defaultList = k.lister[s.defaultList];
      { const r = await kall(userId, "PUT", "/api/huske/settings", b); rapport.innstillinger = r.status < 400; if (r.status >= 400) rapport.feil.push(`Innstillingene: ${r.data?.error ?? r.status}`); }
    }

    kv.set(userId, 'flytting_kart', kart);
    log(`Import: ${rapport.lister.nye} nye lister, ${rapport.oppgaver.nye} nye oppgaver (${rapport.oppgaver.hoppetOver} fantes fra før).`);
    return { ok: true, ...rapport };
  }

  /** Henter øyeblikksbildet fra Skjoldlab med et app-token, eller brukernavn og passord (midlertidig token). */
  async function hentFraLab(userId, b = {}) {
    const base = rensAdresse(b.adresse);
    const get = async (sti, token, valg = {}) => {
      let r;
      try { r = await hent(base + sti, { ...valg, redirect: 'error', headers: { accept: 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...(valg.headers ?? {}) }, signal: AbortSignal.timeout(20000) }); }
      catch (e) { throw new HttpFeil(502, `Fikk ikke kontakt med Skjoldlab på ${base} (${e.cause?.code ?? e.name ?? 'feil'}).`); }
      const d = await r.json().catch(() => null);
      if (r.status === 401) throw new HttpFeil(401, 'Skjoldlab godtok ikke innloggingen. Sjekk app-tokenet eller passordet.');
      if (!r.ok || !d || typeof d !== 'object') throw new HttpFeil(502, `Skjoldlab svarte ${r.status} på ${sti}. Er dette adressen til Skjoldlab?`);
      return d;
    };
    let token = tekst(b.token, 300), midlertidig = false, bruker = null;
    if (!token) {
      if (!b.brukernavn || !b.passord) throw new HttpFeil(400, 'Skriv et app-token, eller brukernavn og passord i Skjoldlab.');
      const r = await get('/finans/api/login', null, { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ username: String(b.brukernavn), password: String(b.passord), ...(b.kode ? { code: String(b.kode) } : {}), deviceName: 'Flytting til Skjold Huske' }) });
      if (!r.token) throw new HttpFeil(r.needsTotp ? 401 : 502, r.needsTotp ? 'Skjoldlab ber om kode fra tofaktor. Skriv koden og prøv igjen.' : 'Skjoldlab ga ikke noe token.', r.needsTotp ? { needsTotp: true } : {});
      token = r.token; midlertidig = true; bruker = r.user ?? null;
    }
    try {
      const huske = await get('/api/huske', token);
      const [lists, items, layout, places, settings] = await Promise.all([
        get('/api/tasks/lists', token), get('/api/tasks', token), get('/api/huske/layout', token), get('/api/huske/places', token), get('/api/huske/settings', token)]);
      const snap = { format: FORMAT, versjon: 1, laget: new Date().toISOString(), kilde: 'skjoldlab', server: base,
        bruker: { id: huske.me?.id ?? bruker?.id ?? null, name: huske.me?.name ?? bruker?.name ?? '' },
        lists: lists.lists ?? [], items: items.items ?? [], layout: { groups: layout.groups ?? [], ungrouped: layout.ungrouped ?? [] }, places: places.places ?? [], settings };
      return { ...(await importer(userId, snap)), kilde: base };
    } finally {
      if (midlertidig) await hent(base + '/finans/api/auth/logout', { method: 'POST', headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(8000) }).catch(() => {});
    }
  }

  return { eksport, importer, hentFraLab };
}
