// GET /l/:code – siden systemkameraet åpner når QR-koden for innlogging skannes (https://<vert>/l/<sid>.<nonce>).
//
// Før gikk mobilen rett til PWA-en (/finans/#/l/<kode>). Uten App Links / universal links for vertsnavnet (f.eks. en
// Skjold Cloud-adresse) havnet eieren da i nettleseren, der hen ikke er logget inn, i stedet for i Skjoldlab-appen.
// Nå får mobilen en liten side som åpner appen:
//   Android: intent://login?c=<kode>#Intent;scheme=homelab;package=<pakken>;S.browser_fallback_url=<PWA>;end
//            (prøves med en gang, og knappen gjør det samme). Uten appen sender Chrome videre til PWA-en.
//   iPhone/iPad: knappen «Åpne i Skjoldlab-appen» (homelab://login?c=<kode>). Safari åpner ikke et eget skjema uten et trykk.
//   Begge: lenken «Fortsett i nettleseren» (PWA-en, #/l/<kode>).
// Siden godkjenner aldri noe. Den viser bare koden som alt står i QR-en (sid.nonce, ikke et token), og sender den til appen,
// der eieren godkjenner med biometri eller passord. Datamaskiner og ugyldige koder går til /login som før.
//
// Registreres i server/index.js FØR secureHeaders (som starting.html), så siden beholder sin egen strenge CSP:
// bare det ene innebygde skriptet (sha256-hash), stilark fra samme opphav og fontene, ingen fetch, ingen skjema, ingen ramme.
import { createHash } from 'node:crypto';
import { hostOf46 } from './server-address.js';

const CODE_RE = /^([A-Za-z0-9_-]{16,64})\.([A-Za-z0-9_-]{16,64})$/;
const MOBILE_RE = /iPhone|iPad|iPod|Android|Mobile/i;

// Lyst eller mørkt etter systemet (tokens.css: data-hl="2c" + data-mode), og på Android prøves appen med en gang.
const SCRIPT = "(function(){var r=document.documentElement,d=window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches;"
  + "r.setAttribute('data-hl','2c');r.setAttribute('data-mode',d?'dark':'light');"
  + "var a=document.getElementById('ql-app');if(a&&a.getAttribute('data-auto')==='1'){setTimeout(function(){window.location.href=a.href;},80);}})();";
const SCRIPT_HASH = createHash('sha256').update(SCRIPT).digest('base64');

export const QR_LENKE_CSP = [
  "default-src 'none'",
  `script-src 'sha256-${SCRIPT_HASH}'`,
  "style-src 'self' https://fonts.googleapis.com",
  'font-src https://fonts.gstatic.com',
  "img-src 'self'",
  "connect-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');

const esc = (s) => String(s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);

/** Android-pakken som skal åpnes (samme som assetlinks.json: ANDROID_PACKAGE, ellers no.kristo.finanshub). */
export const androidPackage = () => (/^[a-z][\w.]{2,100}$/i.test(process.env.ANDROID_PACKAGE ?? '') ? process.env.ANDROID_PACKAGE : 'no.kristo.finanshub');

/** Adressene siden bruker for en gyldig kode. Vertsnavnet er det mobilen kom inn på (samme som i QR-en). */
export function qrLenker(code, host) {
  const pwa = `https://${host}/finans/#/l/${code}`;
  return {
    deepLink: `homelab://login?c=${code}`,
    intent: `intent://login?c=${code}#Intent;scheme=homelab;package=${androidPackage()};S.browser_fallback_url=${encodeURIComponent(pwa)};end`,
    pwa,
    browser: `/finans/#/l/${code}`,
  };
}

function side({ appHref, auto, browser, android }) {
  const hint = android
    ? 'Åpnes ikke appen, trykker du på knappen. Uten appen går du videre i nettleseren.'
    : 'Trykk på knappen for å åpne appen. Har du ikke appen, fortsetter du i nettleseren og logger inn der først.';
  return `<!doctype html>
<html lang="nb">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="referrer" content="no-referrer">
<meta name="robots" content="noindex">
<title>Godkjenn innloggingen · Skjoldlab</title>
<link rel="icon" href="/assets/icons/icon.svg" type="image/svg+xml">
<link href="https://fonts.googleapis.com/css2?family=Newsreader:opsz,wght@6..72,500&family=Manrope:wght@400;600;700&family=IBM+Plex+Mono:wght@500;600&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/assets/css/tokens.css">
<link rel="stylesheet" href="/assets/css/pages/qr-lenke.css">
</head>
<body class="ql-body">
<main class="ql-kort">
  <span class="ql-merke">Skjoldlab</span>
  <span class="ql-kick">QR-innlogging</span>
  <h1 class="ql-tittel">Godkjenn i appen</h1>
  <p class="ql-tekst">Skjoldlab-appen viser hvilken enhet som vil logge inn. Der godkjenner du med Face ID, fingeravtrykk eller passordet. Ingenting er godkjent før du gjør det.</p>
  <a class="ql-knapp" id="ql-app" href="${esc(appHref)}" data-auto="${auto ? '1' : '0'}">Åpne i Skjoldlab-appen</a>
  <a class="ql-lenke" href="${esc(browser)}">Fortsett i nettleseren</a>
  <p class="ql-hint">${hint}</p>
</main>
<script>${SCRIPT}</script>
</body>
</html>`;
}

export function qrLinkHandler(c) {
  const code = String(c.req.param('code') ?? '');
  const ua = c.req.header('user-agent') ?? '';
  if (!CODE_RE.test(code) || !MOBILE_RE.test(ua)) return c.redirect('/login');
  const l = qrLenker(code, hostOf46(c));
  const android = /Android/i.test(ua);
  const html = side({ appHref: android ? l.intent : l.deepLink, auto: android, browser: l.browser, android });
  return c.body(html, 200, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Security-Policy': QR_LENKE_CSP,
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
  });
}
