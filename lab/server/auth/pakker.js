// Egen tokenfamilie. Godtas bare av /api/pakker og følger Cloud-koblingen.
import { randomBytes, createHash } from "node:crypto";
import { db, q } from "../db.js";
import { skjoldKontoFor } from "../cloud/konto.js";
import { userInfo } from "./session.js";

db.exec(
  "CREATE TABLE IF NOT EXISTS pakker_okter (hash TEXT PRIMARY KEY, bruker TEXT NOT NULL, binding TEXT NOT NULL, utlop INTEGER NOT NULL)",
);
const hash = (t) => createHash("sha256").update(t).digest("hex");
function binding(u) {
  const k = skjoldKontoFor(u);
  return k && hash(JSON.stringify([k.sub, k.kobletAt]));
}
export function nyPakkeOkt(u) {
  const b = binding(u);
  if (!b || !userInfo(u)) return null;
  const token = "pk_" + randomBytes(32).toString("base64url");
  const expires = Date.now() + 30 * 86400000;
  q("DELETE FROM pakker_okter WHERE utlop<=?").run(Date.now());
  q("INSERT INTO pakker_okter VALUES(?,?,?,?)").run(hash(token), u, b, expires);
  return { token, expires, app: "skjoldpakker", scopes: ["pakker"] };
}
export function pakkeBruker(c) {
  const t = /^Bearer (pk_[A-Za-z0-9_-]{43})$/.exec(
    c.req.header("authorization") || "",
  )?.[1];
  if (!t) return null;
  const r = q("SELECT * FROM pakker_okter WHERE hash=? AND utlop>?").get(
    hash(t),
    Date.now(),
  );
  if (!r || !userInfo(r.bruker) || binding(r.bruker) !== r.binding) return null;
  return r;
}
