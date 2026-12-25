import { trackingURL, shapes } from "./shared.js";
const $ = (q) => document.querySelector(q),
  root = $("#root");
const preview = location.origin === "http://127.0.0.1:48703";
const native = window.ReactNativeWebView;
const token = location.hash.match(/^#delt=([a-zA-Z0-9_-]{43})$/)?.[1];
const inner = parent !== window || !!native;
document.body.classList.toggle("embedded", inner);
const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
const svg = (k) =>
  '<svg width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true">' +
  shapes[k]
    .map(
      ([t, a]) =>
        "<" +
        t +
        " " +
        Object.entries(a)
          .filter(([k]) => k !== "key")
          .map(([k, v]) => k + '="' + v + '"')
          .join(" ") +
        "/>",
    )
    .join("") +
  "</svg>";
let cloudSession = false, account = "",
  parcel,
  choice = "link",
  link = "",
  recipient = "",
  login = "",
  locked = false;
const types = {
  link: ["share-2", "Lenke"],
  app: ["package", "I appen"],
  email: ["mail", "E-post"],
  sms: ["send", "SMS"],
};
const inform = (v) => ($("#feedback").textContent = v);
const date = (t) =>
  new Date(t * 1000).toLocaleDateString("nb-NO", {
    day: "numeric",
    month: "short",
  });
const api = async (action, payload = {}) => {
  const response = await fetch("/api/share/" + action, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(18000),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Deling er utilgjengelig.");
  return data;
};
const run = async (fn) => {
  if (locked) return;
  locked = true;
  root.inert = true;
  inform("Venter på Skjold …");
  try {
    await fn();
    if ($("#feedback").textContent === "Venter på Skjold …") inform("");
  } catch (e) {
    if (root.textContent === "Åpner deling …")
      root.textContent = "Skjold Pakker";
    inform(
      e instanceof TypeError || e.name === "TimeoutError"
        ? "Kunne ikke nå delingstjenesten. Prøv igjen."
        : e.message,
    );
  } finally {
    locked = false;
    root.inert = false;
  }
};
function summary(a) {
  return `<div class="summaryBox">${svg("package")}<div><strong>${esc(a.carrier)}${a.demo ? " · Demo" : ""}</strong><span>${esc(a.status)}</span><small>${esc(a.id)}</small></div></div>`;
}
const previewLabel = () =>
  preview
    ? '<div class="preview">Lokal demo · Ingen e-post sendes. Bruk testdata.</div>'
    : "";
function showLogin() {
  root.innerHTML =
    previewLabel() +
    (parcel ? summary(parcel) : "") +
    `<h3>Bekreft e-postadressen din</h3><p>Bruk samme adresse på mobil og nett for å se delte pakker. Du holder deg innlogget her i 14 dager.</p>
 <form id="login"><label>Din e-postadresse<input name="email" autocomplete="email" type="email" required placeholder="navn@eksempel.no" value="${esc(login)}"></label><button class="cta">${preview ? "Hent testkode" : "Send engangskode"}</button></form>${preview ? '<button data-act="test" class="secondary">Prøv som Sebastian</button>' : ""}`;
}
function showCode(testCode) {
  root.innerHTML =
    previewLabel() +
    `<h3>Bekreft innlogging</h3><p>${testCode ? "Testkode for " + esc(login) + " · <b>" + esc(testCode) + "</b>" : "Skriv inn koden vi sendte til " + esc(login) + "."}</p><form id="verify"><input aria-label="Engangskode" inputmode="numeric" autocomplete="one-time-code" name="code" pattern="[0-9]{8}" maxlength="8" required><button class="cta">Bekreft</button></form><button data-act="logout" class="secondary">Tilbake</button>`;
}
const footer = () =>
  `<div class="account"><small>${esc(account)}</small>${cloudSession ? "<small>Skjold Cloud</small>" : '<button data-act="logout">Logg ut</button>'}</div>`;
function composer() {
  const direct = choice === "app" || choice === "email";
  root.innerHTML =
    previewLabel() +
    summary(parcel) +
    `<div class="channels">${Object.entries(types)
      .map(
        ([k, [ico, label]]) =>
          `<button data-act="choose" data-value="${k}" aria-pressed="${k === choice}">${svg(ico)}${label}</button>`,
      )
      .join("")}</div>
<form id="create">${direct ? `<label>${choice === "app" ? "Brukerens e-postadresse" : "Mottakerens e-postadresse"}<input name="recipient" autocomplete="off" type="email" placeholder="navn@eksempel.no" value="${esc(recipient)}" required></label>` : ""}
<p>${{ app: "Pakken vises under «Delt med meg» når mottakeren bekrefter adressen. Ingen e-post sendes.", email: "Skjold Pakker sender en e-post med en lenke til pakken.", link: "Opprett en lenke du kan kopiere eller dele i andre apper.", sms: "Åpne Meldinger med en ferdig lenke. Du velger mottaker og sender selv." }[choice]}</p>
<button class="cta">${svg(types[choice][0])}${{ link: "Opprett lenke", sms: "Åpne Meldinger", app: "Del i appen", email: preview ? "Test e-post fra Skjold" : "Send fra Skjold" }[choice]}</button></form>
<small class="scope">Gyldig i sju dager. ${choice === "app" ? "Bare mottakeren" : "Alle med lenken"} kan se sporingsnummer, transportør og status ved deling. Adresse, notater og bilder holdes private.</small>
<button class="secondary" data-act="manage">Administrer delinger ${svg("chevron-right")}</button>` +
    footer();
}
async function manage() {
  const { items } = await api("list");
  const section = (title, arr, outgoing) =>
    `<h3>${title}</h3>${
      arr
        .map(
          (
            a,
          ) => `<article>${summary(a.parcel)}<small>${outgoing ? (a.recipient ? esc(a.recipient) : "Delingslenke") : esc(a.owner)} · Utløper ${date(a.expires)}</small>
 ${outgoing ? `<button class="stop" data-act="stop" data-value="${a.token}">Stopp deling</button>` : track(a.parcel)}</article>`,
        )
        .join("") || "<p>Ingen aktive delinger.</p>"
    }`;
  root.innerHTML =
    previewLabel() +
    (parcel
      ? '<button data-act="back" class="secondary">Tilbake til deling</button>'
      : "") +
    section(
      "Delt med meg",
      items.filter((a) => a.owner !== account),
      false,
    ) +
    section(
      "Delt av meg",
      items.filter((a) => a.owner === account),
      true,
    ) +
    footer();
}
function track(a) {
  const url = !a.demo && trackingURL(a.carrier, a.id);
  return url
    ? `<a rel="noreferrer" href="${esc(url)}" target="_blank">Spor hos transportøren ${svg("arrow-up-right")}</a>`
    : "";
}
const openSms = () => {
  const text = "Følg pakken i Skjold Pakker: " + link;
  if (native)
    return native.postMessage(JSON.stringify({ action: "sms", text }));
  location.href =
    "sms:" +
    (/iPhone|iPad/.test(navigator.userAgent) ? "&" : "?") +
    "body=" +
    encodeURIComponent(text);
};
function sent(data) {
  link = data.url;
  root.innerHTML =
    previewLabel() +
    `<h3>${svg("circle-check")} ${choice === "app" ? "Delt i appen" : choice === "email" ? (preview ? "E-post simulert" : "E-post sendt") : "Lenken er klar"}</h3>
 ${recipient && ["app", "email"].includes(choice) ? "<p>Til " + esc(recipient) + "</p>" : ""}
 ${link ? `<input readonly aria-label="Delingslenke" value="${esc(link)}"><button class="cta" data-act="copy">${svg("copy")}Kopier lenke</button>${choice === "sms" ? '<button class="secondary" data-act="sms">Åpne Meldinger igjen</button>' : ""}${native || navigator.share ? '<button class="secondary" data-act="system">Del via andre apper</button>' : ""}` : ""}
 <p>${preview ? "Lokale lenker virker bare på denne maskinen. " : ""}Du kan stoppe delingen når som helst under «Administrer delinger».</p>
 <button class="secondary" data-act="back">Del med flere</button><button class="secondary" data-act="manage">Administrer delinger</button>`;
  if (choice === "sms") openSms();
}
async function verify(code) {
  account = (await api("verify", { email: login, code })).user;
  if (parcel) composer();
  else await manage();
}
root.onsubmit = (e) => {
  e.preventDefault();
  const f = new FormData(e.target);
  run(async () => {
    if (e.target.id === "login") {
      login = f.get("email").trim();
      showCode((await api("code", { email: login })).testCode);
    } else if (e.target.id === "verify") await verify(f.get("code"));
    else if (e.target.id === "create") {
      recipient = f.get("recipient") || "";
      sent(await api("create", { kind: choice, recipient, parcel }));
    }
  });
};
root.onclick = (e) => {
  const b = e.target.closest("[data-act]");
  if (!b) return;
  const { act, value } = b.dataset;
  run(async () => {
    if (act === "test") {
      login = "sebastian@example.test";
      await verify((await api("code", { email: login })).testCode);
    }
    if (act === "choose") {
      recipient = root.querySelector("[name=recipient]")?.value || "";
      choice = value;
      composer();
    }
    if (act === "logout") {
      await api("logout");
      account = "";
      login = "";
      recipient = "";
      showLogin();
    }
    if (act === "back") composer();
    if (act === "manage") await manage();
    if (act === "stop") {
      await api("stop", { token: value });
      await manage();
      inform("Delingen er stoppet.");
    }
    if (act === "sms") openSms();
    if (act === "system") {
      if (native)
        native.postMessage(JSON.stringify({ action: "system", text: link }));
      else await navigator.share({ url: link });
    }
    if (act === "copy") {
      if (native)
        return native.postMessage(
          JSON.stringify({ action: "copy", text: link }),
        );
      try {
        await navigator.clipboard.writeText(link);
        inform("Lenken er kopiert.");
      } catch {
        root.inert = false;
        root.querySelector("input").select();
        inform("Kopier den markerte lenken.");
      }
    }
  });
};
async function start(info) {
  document.body.classList.toggle("night", !!info.dark);
  parcel = info.parcel;
  if (token) {
    const { parcel: a, expires } = await api("open", { token });
    root.innerHTML =
      (inner ? "" : "<h2>Skjold Pakker</h2>") +
      summary(a) +
      `<p>Status ved deling · Tilgjengelig til ${date(expires)}</p>` +
      track(a) +
      (inner
        ? ""
        : `<a class="cta" href="parcelpocket://share?token=${token}">Åpne i appen</a>`);
    return;
  }
  const session = await api("status");
  cloudSession = session.cloud;
  account = session.user;
  if (!account) showLogin();
  else if (parcel) composer();
  else await manage();
}
if (!inner || token)
  run(() =>
    start({ dark: matchMedia("(prefers-color-scheme:dark)").matches }),
  ).catch(() => {});
else {
  window.addEventListener("message", (e) => {
    if (
      e.source !== parent ||
      !(
        e.origin === location.origin ||
        (preview &&
          ["http://127.0.0.1:48627", "http://127.0.0.1:48702"].includes(
            e.origin,
          ))
      )
    )
      return;
    if (e.data?.type === "skjold-share") run(() => start(e.data));
  });
  if (native) {
    window.startSharing = (info) => run(() => start(info));
    native.postMessage('{"action":"ready"}');
  } else parent.postMessage("skjold-share-ready", "*");
}
