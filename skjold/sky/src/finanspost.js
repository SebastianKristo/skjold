// Én lokal leser per konto og Lab. Bare eksplisitt valgte bilag går via Cloud.
// Lab kvitterer med «next» først etter vellykket lokal import.
const typer = ["receipt", "order", "invoice", "credit_note"];
const svar = (data, status = 200) => Response.json(data, { status, headers: { "cache-control": "no-store" } });
const feil = (error, status = 400) => svar({ error }, status);
const ny = () => crypto.randomUUID();
const dag = 86400000;
const deler = (id, n) => Array.from({ length: n }, (_, i) => "bilag:" + id + ":" + i);

export async function ryddPost(st) {
  const alle = await st.list({ prefix: "postkasse:" });
  let neste = Infinity;
  for (const [key, v] of alle) {
    if (!v.venter) continue;
    if (v.venter.ut > Date.now()) { neste = Math.min(neste, v.venter.ut); continue; }
    await st.delete(deler(v.id, v.venter.n));
    v.venter = null;
    await st.put(key, v);
  }
  if (Number.isFinite(neste)) await st.setAlarm(neste);
}

export async function postkasse(ctx, op, b, laas, apne) {
  const st = ctx.storage;
  const key = "postkasse:" + b.id;
  if (op === "liste") {
    const liste = await st.list({ prefix: "postkasse:" });
    return svar([...liste.values()].map(({ id, provider, kinds, sist, venter, opprettet }) =>
      ({ id, provider, kinds, sist, venter: !!venter, opprettet })));
  }
  const v = await st.get(key);
  if (op === "slett") {
    if (v) await st.delete([key, ...deler(b.id, v.venter?.n || 0)]);
    return svar({ ok: true });
  }
  if (op === "ny") {
    if (v) return feil("finnes", 409);
    if (!["proton", "gmail"].includes(b.provider) || b.samtykke !== true ||
        !Array.isArray(b.kinds) || !b.kinds.length || b.kinds.some(k => !typer.includes(k))) return feil("ugyldig");
    await st.put(key, { id: b.id, provider: b.provider, kinds: [...new Set(b.kinds)], hash: b.hash,
      cursor: ny(), opprettet: Date.now(), sist: null, venter: null });
    return svar({ ok: true });
  }
  if (!v) return feil("consent_required", 403);
  if (op === "sjekk") return svar({}, b.hash === v.hash ? 200 : 403);
  if (op === "pull") {
    if (!Number.isInteger(b.limit) || b.limit < 1 || b.limit > 5 || !Array.isArray(b.kinds)) return feil("ugyldig");
    if (v.venter && b.cursor === v.venter.next) {
      await st.delete(deler(b.id, v.venter.n));
      v.cursor = b.cursor;
      v.venter = null;
      await st.put(key, v);
    }
    if (b.cursor != null && b.cursor !== v.cursor) return feil("cursor_expired", 410);
    const tom = { sub: b.sub, enabled: true, next: v.cursor, messages: [] };
    if (!v.venter || v.venter.ut <= Date.now() || !b.kinds.includes(v.venter.kind)) return svar(tom);
    const { kind, next, n, iv } = v.venter;
    const keys = deler(b.id, n);
    const data = await st.get(keys);
    const eml = await apne(b.id + "|" + next, { iv, ct: keys.map(k => data.get(k)).join("") });
    if (!eml) return feil("utilgjengelig", 503);
    return svar({ ...tom, next, messages: [{ kind, eml }] });
  }
  if (op !== "inn" || b.hash !== v.hash) return feil("access_denied", 403);
  if (b.provider !== v.provider) return feil("feil_leverandor", 409);
  const status = () => svar({ kinds: v.kinds, busy: !!v.venter, cursor: v.cursor, next: v.venter?.next });
  if (b.eml === undefined) {
    if (!b.probe && (!v.sist || Date.now() - v.sist > 60000)) await st.put(key, { ...v, sist: Date.now() });
    return status();
  }
  if (v.venter || b.cursor !== v.cursor) return feil("opptatt", 409);
  if (!v.kinds.includes(b.kind) || typeof b.eml !== "string" || !b.eml.length ||
      b.eml.length > 8 * 1024 * 1024 || !/^[a-zA-Z0-9+/]+={0,2}$/.test(b.eml) || b.eml.length % 4) return feil("ugyldig");
  const next = ny();
  const { iv, ct } = await laas(b.id + "|" + next, b.eml);
  const n = Math.ceil(ct.length / 120000);
  const chunks = Object.fromEntries(deler(b.id, n).map((k, i) => [k, ct.slice(i * 120000, (i + 1) * 120000)]));
  v.venter = { next, kind: b.kind, iv, n, ut: Date.now() + dag };
  v.sist = Date.now();
  if (!await st.getAlarm()) await st.setAlarm(v.venter.ut);
  await st.put({ ...chunks, [key]: v });
  return status();
}
