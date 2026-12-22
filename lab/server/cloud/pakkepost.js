// Kjøres separat fra Lab. Ingen database eller tilgang til Finans-køen.
import { createHash } from "node:crypto";
import { readFile, writeFile, rename } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";
import { tlsOptions } from "./imap-tls.js";
import { formater } from "../sporing/utland.js";

const hash = (s) => createHash("sha256").update(s).digest("hex");
const kjennetegn = [
  ["posten", /posten(?:\.no| norge)/i],
  ["postnord", /postnord/i],
  ["bring", /\bbring\b/i],
  ["helthjem", /helthjem/i],
  ["porterbuddy", /porterbuddy/i],
  ["instabox", /instabox/i],
  ["budbee", /budbee/i],
  ["schenker", /schenker/i],
  ["dhl", /\bdhl\b/i],
  ["ups", /\bups\b/i],
  ["fedex", /fedex/i],
  ["gls", /\bgls\b/i],
  ["aliexpress", /cainiao|aliexpress/i],
  ...formater.map(([id, name]) => [
    id,
    new RegExp("\\b" + name.replaceAll(" ", "\\s*") + "\\b", "i"),
  ]),
];
function selskap(n, t) {
  if (/^1Z/.test(n)) return "ups";
  if (/^(LP\d{12,}|AEG?\d{10,}|[A-Z]{2}\d{9}CN)$/.test(n)) return "aliexpress";
  if (/^[A-Z]{2}\d{9}NO$/.test(n)) return "posten";
  if (/^[A-Z]{2}\d{9}(SE|DK)$/.test(n)) return "postnord";
  return (
    formater.find((c) => c[5].some((r) => r.test(n)))?.[0] ||
    kjennetegn.find(([, r]) => r.test(t))?.[0] ||
    "other"
  );
}
function status(s) {
  for (const [kode, re] of [
    ["returned", /returnert|returned to sender|retur til avsender/i],
    [
      "delayed",
      /ikke levert|not delivered|delivery failed|delay|forsink|nicht zugestellt|no entregado/i,
    ],
    [
      "ready_for_pickup",
      /klar (?:til|for) henting|kan hentes|ready for (?:pickup|collection)|abholbereit|listo para recoger|kan hämtas/i,
    ],
    [
      "out_for_delivery",
      /ute for levering|out for delivery|in zustellung|en reparto|onderweg naar je/i,
    ],
    [
      "delivered",
      /er levert|ble levert|has been delivered|^delivered\b|wurde zugestellt|ha sido entregado|is bezorgd|har levererats/i,
    ],
    [
      "in_transit",
      /in transit|på vei|på väg|unterwegs|en camino|on (?:its|the) way/i,
    ],
    ["picked_up", /shipped|er sendt|versandt|enviado|verzonden/i],
  ])
    if (re.test(s)) return kode;
  return "registered";
}
// Les strukturerte ParcelDelivery-felt uten å åpne lenker, bilder eller vedlegg.
function strukturerte(html) {
  const funn = [];
  for (const m of String(html || "")
    .slice(0, 300000)
    .matchAll(
      /<script\b[^>]{0,500}application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi,
    )) {
    let data;
    try {
      data = JSON.parse(m[1]);
    } catch {
      continue;
    }
    const liste = [data];
    for (let i = 0; i < liste.length && i < 200; i++) {
      const d = liste[i];
      if (!d || typeof d !== "object") continue;
      if (
        d["@type"] === "ParcelDelivery" &&
        typeof d.trackingNumber === "string" &&
        /^[a-z0-9-]{6,40}$/i.test(d.trackingNumber)
      )
        funn.push("Tracking number: " + d.trackingNumber);
      for (const v of Object.values(d))
        if (v && typeof v === "object" && liste.length < 200) liste.push(v);
    }
  }
  return funn.join("\n");
}
export function trekkUt(
  { html, subject = "", text = "", date, messageId, from },
  key,
) {
  const t = (subject + "\n" + strukturerte(html) + "\n" + text).slice(
    0,
    150000,
  );
  const avsender = from?.value?.[0]?.address?.split("@").pop() || "";
  const nos = new Set();
  const lokal =
    /(?:last[ -]mile|local|lokalt) (?:tracking (?:number|no\.?)|sporingsnummer)[: #]*([a-z0-9]{6,40})\b/i
      .exec(t)?.[1]
      ?.toUpperCase();
  for (const m of t.matchAll(
    /\b(?:sporingsnummer|sporingsnr\.?|sendingsnummer|kollinummer|spårningsnummer|försändelse-id|pakkenummer|tracking(?: (?:number|id|no\.?|code))?|sendungsnummer|sendungsnr\.?|número de seguimiento|código de seguimiento|track & trace code|zendingsnummer|numéro de suivi)\s*[:#-]?\s*([a-z0-9-]{6,40})\b/gi,
  )) {
    const n = m[1].replaceAll("-", "").toUpperCase();
    if (/\d{4}/.test(n) && n.length >= 6) nos.add(n);
  }
  if (
    /pakke|parcel|shipment|tracking|sendung|envío|sporing|delivery|forsendelse/i.test(
      t,
    )
  )
    for (const m of t
      .toUpperCase()
      .matchAll(
        /\b(?:[A-Z]{2}\d{9}[A-Z]{2}|1Z[A-Z0-9]{16}|LP\d{12,20}|YT\d{16}|TBA\d{9,16}|00370\d{15}|70\d{15}|HH\d{8,20})\b/g,
      ))
      nos.add(m[0]);
  if (nos.size === 2 && lokal && /\d{4}/.test(lokal)) nos.delete(lokal);
  return [...nos].slice(0, 10).map((trackingNo) => ({
    id: hash(JSON.stringify([messageId || key, trackingNo])),
    trackingNo,
    carrier: selskap(
      trackingNo,
      avsender + " " + subject + " " + t.slice(0, 2000),
    ),
    status: status(subject),
    at: new Date(date || 0).toISOString(),
    ...(nos.size === 1 && lokal && /\d{4}/.test(lokal) && lokal !== trackingNo
      ? { localNo: lokal, localCarrier: selskap(lokal, "") }
      : {}),
  }));
}
export function mapper(list) {
  return list
    .filter(
      (x) =>
        typeof x.path === "string" &&
        x.path.length <= 180 &&
        x.path.trim() === x.path &&
        !/[\x00-\x1f\x7f*%]/.test(x.path) &&
        x.path.split("/").every((s) => s && s !== "." && s !== "..") &&
        !x.specialUse &&
        !x.flags?.has("\\Noselect") &&
        !/^(?:inbox|trash|spam|junk|drafts|sent|archive|all mail|innboks|søppelpost|papirkurv|sendt|utkast|\[gmail\])(?:$|[/.])/i.test(
          x.path,
        ),
    )
    .map((x) => x.path);
}
export async function synk(client, sky, pos, lagre, provider) {
  const cfg = await sky("config", {});
  if (cfg.provider !== provider) throw Error("Feil konto");
  const valg = mapper(await client.list());
  if (cfg.enabled !== true) {
    const folders = [];
    let bytes = 2;
    for (const path of valg) {
      bytes +=
        Buffer.byteLength(JSON.stringify(path)) + (folders.length ? 1 : 0);
      if (bytes > 40000 || folders.length >= 200) break;
      folders.push(path);
    }
    await sky("config", { folders });
    return;
  }
  if (!valg.includes(cfg.folder)) throw Error("Ukjent mappe");
  const b = await client.mailboxOpen(cfg.folder, { readOnly: true });
  if (!b.exists) return;
  const key = hash(JSON.stringify([cfg.folder, String(b.uidValidity)]));
  const last = pos[key] || 0;
  const ids = await client.search({ uid: last + 1 + ":*" }, { uid: true });
  if (!Array.isArray(ids)) throw Error("Søk feilet");
  for (const uid of ids
    .filter((n) => n > last)
    .sort((a, b) => a - b)
    .slice(0, 30)) {
    const sjekk = await sky("config", {});
    if (
      sjekk.enabled !== true ||
      sjekk.folder !== cfg.folder ||
      sjekk.provider !== provider
    )
      return;
    const meta = await client.fetchOne(
      String(uid),
      { size: true, internalDate: true },
      { uid: true },
    );
    if (!meta?.size || meta.size > 6 * 1024 * 1024)
      throw Error("Kontroller meldingsstørrelse");
    const msg = await client.fetchOne(
      String(uid),
      { source: true },
      { uid: true },
    );
    if (!msg?.source?.length || msg.source.length !== meta.size)
      throw Error("Mangler melding");
    const mail = await simpleParser(msg.source, {
      skipImageLinks: true,
      skipTextToHtml: true,
    });
    mail.date ||= meta.internalDate;
    for (const x of trekkUt(mail, key + ":" + uid)) {
      if ((await sky("inn", x)).ok !== true)
        throw Error("Avventer bekreftelse");
    }
    await lagre({ ...pos, [key]: uid });
    pos[key] = uid;
  }
}
async function start() {
  const c = JSON.parse(await readFile("/run/secrets/pakkepost.json", "utf8"));
  const [server, sub, secret, ...rest] = c.code.split(".");
  if (
    rest.length ||
    !/^[\w-]+$/.test(server) ||
    !/^[a-z0-9]{32}$/i.test(sub) ||
    !/^[a-z0-9]{48}$/i.test(secret) ||
    !c.origin.startsWith("https://") ||
    new URL(c.origin).origin !== c.origin
  )
    throw Error();
  const sky = async (path, data) => {
    const r = await fetch(
      c.origin + "/api/cloud/servers/" + server + "/mail/packages/" + path,
      {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(20000),
        headers: {
          authorization: "Bearer " + sub + "." + secret,
          "content-type": "application/json",
        },
        body: JSON.stringify(data),
      },
    );
    if (!r.ok) throw Error();
    return r.json();
  };
  const fil = "/data/" + hash(c.code) + ".json",
    konto = hash(JSON.stringify([c.provider, c.user]));
  const state = await readFile(fil, "utf8")
    .then(JSON.parse)
    .catch((e) => {
      if (e.code !== "ENOENT") throw e;
      return { konto, pos: {} };
    });
  if (state.konto !== konto || !["proton", "gmail"].includes(c.provider))
    throw Error();
  const lagre = async (pos) => {
    await writeFile(fil + ".ny", JSON.stringify({ konto, pos }), {
      mode: 0o600,
    });
    await rename(fil + ".ny", fil);
  };
  await lagre(state.pos);
  const proton = c.provider === "proton";
  if (proton && (!c.pin?.pem || !c.pin.fingerprint)) throw Error();
  const client = new ImapFlow({
    host: proton ? "protonmail-bridge" : "imap.gmail.com",
    port: proton ? 143 : 993,
    secure: !proton,
    doSTARTTLS: proton || undefined,
    tls: tlsOptions(proton ? c.pin : null),
    logger: false,
    auth: { user: c.user, pass: c.pass },
  });
  client.on("error", () => client.close());
  try {
    await client.connect();
    await synk(client, sky, state.pos, lagre, c.provider);
  } finally {
    client.close();
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  start().catch(() => {
    console.error(
      "Pakkepost stoppet. Kontroller samtykke, mappe, tilkobling og kø.",
    );
    process.exitCode = 1;
  });
