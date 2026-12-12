// Skjermbilder av Skjold Dokument og Skjold Regneark slik de ser ut i Mac-programmet (kontor/desktop), tatt mot det
// ekte motor-imaget i CI (.github/workflows/kontor-royktest.yml). Brukes til å se over utseendet i en PR.
//
// Slik virker det: motoren kjører på 127.0.0.1:9980 (docker --network host). Dette skriptet er en liten WOPI-vert på
// 127.0.0.1:8484 i Drive sitt sted: CheckFileInfo, GetFile, PutFile og låsene, og en side som legger motoren i en
// ramme som Drive gjør (med Skjold_Tilstand). Dokumentene lages av motoren selv (convert-to). Programmets flagg
// (window.__skjoldSkrivebord, os: mac) legges inn før sidene lastes, som programmet gjør. Trafikklysene tegnes på
// siden, siden det ikke er et ekte Mac-vindu.
//
//   node kontor/test/skjermbilder.mjs <ut-mappe> [kontor/desktop/dist]
//
// Med dist (byggingen av Mac-programmets sider) tas også bilder av «Lagre en kopi» over dokumentet.
//
// Uten avhengigheter utover playwright (installeres i arbeidsflyten).
import http from 'node:http';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';

const MOTOR = 'http://127.0.0.1:9980';
const VERT = 'http://127.0.0.1:8484';
const UT = process.argv[2] || 'skjermbilder';
const DIST = process.argv[3] ? path.resolve(process.argv[3]) : '';
const LAGRE = DIST ? `${VERT}/lagre.html` : '';
const TYPER = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.woff': 'font/woff', '.svg': 'image/svg+xml', '.png': 'image/png' };
const vent = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- dokumentene ----------
const RAPPORT = `<!doctype html><html><head><meta charset="utf-8"><style>
body { font-family: 'Source Serif 4', serif; font-size: 11pt; }
h1 { font-family: Sora, sans-serif; font-size: 22pt; }
h2 { font-family: Sora, sans-serif; font-size: 14pt; }
</style></head><body>
<h1>Kvartalsrapport for Skjold Lab</h1>
<p><i>Tredje kvartal 2026. Utkast til styremøtet.</i></p>
<h2>Sammendrag</h2>
<p>Kvartalet ga flere brukere enn ventet, særlig for Skjold Drive og Skjold Kontor. Flyttingen til det felles repoet er
nesten ferdig, og de gamle repoene kan arkiveres når utgivelsene er flyttet.</p>
<p>Inntektene økte med 18 prosent fra forrige kvartal. Kostnadene holdt seg innenfor budsjettet, bortsett fra
maskinvaren til de nye enhetene.</p>
<h2>Viktige tall</h2>
<table border="1" cellpadding="4"><tr><th>Tjeneste</th><th>Brukere</th><th>Endring</th></tr>
<tr><td>Skjold Drive</td><td>1 240</td><td>+22 %</td></tr>
<tr><td>Skjold Kontor</td><td>860</td><td>+31 %</td></tr>
<tr><td>Skjold Musikk</td><td>2 015</td><td>+9 %</td></tr></table>
<h2>Neste steg</h2>
<ul><li>Gi ut Skjold Dokument og Skjold Regneark for Mac.</li><li>Flytte utgivelsene til det felles repoet.</li>
<li>Rydde i dokumentasjonen.</li></ul>
</body></html>`;

const BUDSJETT = [
  'Post,Januar,Februar,Mars,April,Mai,Juni',
  'Lønn,182000,182000,185000,185000,185000,190000',
  'Husleie,24500,24500,24500,24500,24500,24500',
  'Maskinvare,12000,8000,31000,4000,6500,9000',
  'Programvare,3200,3200,3400,3400,3400,3600',
  'Reise,4500,2100,7800,1200,3300,5600',
  'Markedsføring,8000,12000,9500,15000,11000,7000',
].join('\n');

async function konverter(innhold, navn, format) {
  const fd = new FormData();
  fd.append('data', new Blob([innhold]), navn);
  for (let i = 0; i < 30; i++) {
    const r = await fetch(`${MOTOR}/cool/convert-to/${format}`, { method: 'POST', body: fd }).catch(() => null);
    if (r?.ok) return Buffer.from(await r.arrayBuffer());
    await vent(2000);
  }
  throw new Error(`convert-to ${format} svarte ikke`);
}

const filer = {
  1: { navn: 'Kvartalsrapport.docx', data: null, endret: Date.now() },
  2: { navn: 'Budsjett 2027.xlsx', data: null, endret: Date.now() },
};

// ---------- WOPI-verten ----------
let oppdagelse = '';
async function handling(ext) {
  if (!oppdagelse) oppdagelse = await (await fetch(`${MOTOR}/hosting/discovery`)).text();
  const m = [...oppdagelse.matchAll(/<action\b[^>]*>/g)].map((t) => t[0]).find((t) => new RegExp(`ext="${ext}"`).test(t) && /name="edit"/.test(t));
  if (!m) throw new Error(`ingen handling for ${ext}`);
  return m.match(/urlsrc="([^"]+)"/)[1].replace(/&amp;/g, '&').replace(/<[^>]*>/g, '').replace(/[?&]+$/, '');
}

async function side(id, lys) {
  const f = filer[id];
  const ext = f.navn.split('.').pop();
  const src = await handling(ext);
  const p = new URLSearchParams({
    WOPISrc: `${VERT}/wopi/files/${id}`,
    lang: 'nb-NO',
    ui_defaults: `UIMode=tabbed;UITheme=${lys ? 'light' : 'dark'};TextRuler=false;TextSidebar=false;SpreadsheetSidebar=false;PresentationSidebar=true`,
    theme: 'skjold',
  });
  const action = `${src}${src.includes('?') ? '&' : '?'}${p}`;
  return `<!doctype html><html lang="nb"><head><meta charset="utf-8"><title>${f.navn}</title><style>
html, body { margin: 0; height: 100%; background: #1b1b1d; overflow: hidden; }
iframe { border: 0; width: 100%; height: 100%; display: block; }
.trafikklys { position: fixed; top: 16px; left: 16px; display: flex; gap: 8px; z-index: 10; pointer-events: none; }
.trafikklys i { width: 12px; height: 12px; border-radius: 50%; box-shadow: inset 0 0 0 .5px rgba(0,0,0,.25); }
#ark { position: fixed; left: 50%; top: 44px; transform: translateX(-50%); width: 520px; height: 480px; border: 0; z-index: 20;
  border-radius: 0 0 12px 12px; box-shadow: 0 22px 60px -10px rgba(0,0,0,.7), 0 0 0 1px #303034; display: none; }
</style></head><body>
<div class="trafikklys"><i style="background:#ff5f57"></i><i style="background:#febc2e"></i><i style="background:#28c840"></i></div>
<form id="skjema" action="${action.replace(/"/g, '&quot;')}" method="post" target="kontor-ramme">
<input type="hidden" name="access_token" value="skjermbilde-${id}"><input type="hidden" name="access_token_ttl" value="0"></form>
<iframe name="kontor-ramme" title="${f.navn}" allow="clipboard-read; clipboard-write; fullscreen"></iframe>
<iframe id="ark" title="Lagre en kopi"></iframe>
<script>
var motor = ${JSON.stringify(MOTOR)};
var r = document.querySelector('iframe[name="kontor-ramme"]');
var tilstand = { status: '', endret: false, lagret: Date.now() - 120000, modus: 'rediger', lastNed: true, del: true, mer: true };
function til(id, v) { r.contentWindow.postMessage(JSON.stringify({ MessageId: id, SendTime: Date.now(), Values: v || {} }), motor); }
addEventListener('message', function (e) {
  if (e.origin !== motor || e.source !== r.contentWindow) return;
  var m; try { m = typeof e.data === 'string' ? JSON.parse(e.data) : e.data; } catch (x) { return; }
  if (!m) return;
  var v = m.Values || {};
  if (m.MessageId === 'App_LoadingStatus' && v.Status === 'Frame_Ready') til('Host_PostmessageReady');
  if (m.MessageId === 'App_LoadingStatus' && v.Status === 'Document_Loaded') window.__lastet = true;
  if (m.MessageId === 'Skjold_Fanerad') { window.__fanerad = true; til('Skjold_Tilstand', tilstand); }
  if (m.MessageId === 'Doc_ModifiedStatus') {
    tilstand.endret = !!v.Modified;
    if (!v.Modified) tilstand.lagret = Date.now();
    if (window.__fanerad) til('Skjold_Tilstand', tilstand);
  }
});
document.getElementById('skjema').submit();
</script></body></html>`;
}

const server = http.createServer(async (req, res) => {
  try {
    const u = new URL(req.url, VERT);
    const m = u.pathname.match(/^\/wopi\/files\/(\d+)(\/contents)?$/);
    // Mac-programmets sider (lagre.html og assets/) fra byggingen.
    if (DIST && (u.pathname === '/lagre.html' || u.pathname.startsWith('/assets/'))) {
      const fil = path.join(DIST, path.normalize(u.pathname));
      if (!fil.startsWith(DIST)) throw new Error('utenfor dist');
      const data = await readFile(fil).catch(() => null);
      res.writeHead(data ? 200 : 404, { 'content-type': TYPER[path.extname(fil)] || 'application/octet-stream' });
      return res.end(data);
    }
    if (u.pathname.startsWith('/kontor/')) {
      const id = u.pathname.split('/')[2];
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      return res.end(await side(id, u.searchParams.get('tema') === 'lys'));
    }
    if (!m || !filer[m[1]]) {
      res.writeHead(404);
      return res.end();
    }
    const f = filer[m[1]];
    if (m[2] && req.method === 'GET') {
      res.writeHead(200, { 'content-type': 'application/octet-stream', 'x-wopi-itemversion': String(f.endret) });
      return res.end(f.data);
    }
    if (m[2] && req.method === 'POST') {
      const deler = [];
      for await (const d of req) deler.push(d);
      f.data = Buffer.concat(deler);
      f.endret = Date.now();
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ LastModifiedTime: new Date(f.endret).toISOString() }));
    }
    if (req.method === 'POST') {
      // Låser og gi nytt navn: bare godta.
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end('{}');
    }
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({
      BaseFileName: f.navn, OwnerId: 'kari', Size: f.data.length, UserId: 'kari', UserFriendlyName: 'Kari Nordmann',
      Version: String(f.endret), LastModifiedTime: new Date(f.endret).toISOString(), UserCanWrite: true, ReadOnly: false,
      UserCanNotWriteRelative: true, UserCanRename: true, SupportsRename: true, SupportsLocks: true, SupportsGetLock: true,
      SupportsUpdate: true, IsOwner: true, EnableShare: true, PostMessageOrigin: VERT, EnableInsertRemoteImage: false,
    }));
  } catch (e) {
    console.error(e);
    res.writeHead(500);
    res.end(String(e));
  }
});

// ---------- bildene ----------
async function åpne(context, id, lys = false) {
  const page = await context.newPage();
  page.on('pageerror', (e) => console.log(`[side ${id}] ${e.message}`));
  await page.goto(`${VERT}/kontor/${id}${lys ? '?tema=lys' : ''}`);
  await page.waitForFunction(() => window.__fanerad === true, null, { timeout: 180000 });
  const motor = page.frameLocator('iframe[name="kontor-ramme"]');
  await motor.locator('#skjold-topp').waitFor({ timeout: 60000 });
  await vent(4000);
  // Omvisningen første gang («Velkommen …») ligger over alt. Lukk den, som en bruker ville gjort.
  for (let i = 0; i < 5; i++) {
    const borte = await page.frame({ name: 'kontor-ramme' }).evaluate(() => {
      const d = document.querySelectorAll('[id^="modal-dialog-onboarding"], .jsdialog-overlay');
      d.forEach((e) => e.remove());
      return d.length === 0;
    });
    if (borte) break;
    await vent(1000);
  }
  await vent(500);
  return { page, motor };
}

async function bilde(page, navn) {
  const fil = `${UT}/${navn}.png`;
  await page.screenshot({ path: fil });
  console.log(`tok ${fil}`);
}

async function fane(page, motor, id, navn) {
  const f = motor.locator(`#${id}-tab-label`);
  if (!(await f.count()) || !(await f.isVisible())) return console.log(`(fanen ${id} finnes ikke her)`);
  await f.click();
  await vent(1200);
  await bilde(page, navn);
}

async function main() {
  await mkdir(UT, { recursive: true });
  filer[1].data = await konverter(RAPPORT, 'rapport.html', 'docx');
  filer[2].data = await konverter(BUDSJETT, 'budsjett.csv', 'xlsx');
  await new Promise((r) => server.listen(8484, '127.0.0.1', r));

  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.5, locale: 'nb-NO', colorScheme: 'dark' });
  // Som Mac-programmet: flagget i alle rammer før sidene lastes.
  await context.addInitScript(() => {
    window.__skjoldSkrivebord = { os: 'mac', app: 'kontor' };
  });

  // Skjold Dokument
  {
    const { page, motor } = await åpne(context, 1);
    await bilde(page, 'dok-01-hjem');
    const faner = [['Insert', 'sett-inn'], ['Draw', 'tegn'], ['Format', 'utforming'], ['Layout', 'oppsett'], ['References', 'referanser'], ['Review', 'korrektur'], ['View', 'visning']];
    let nr = 2;
    for (const [id, navn] of faner) await fane(page, motor, id, `dok-${String(nr++).padStart(2, '0')}-${navn}`);
    await motor.locator('#Home-tab-label').click();
    await vent(800);
    // Redigerer-menyen.
    await motor.locator('#skjold-modus').click();
    await vent(500);
    await bilde(page, 'dok-10-modusmeny');
    await page.keyboard.press('Escape');
    // «Lagre automatisk» av, og en endring: «Ikke lagret».
    await motor.locator('#skjold-auto').click();
    await motor.locator('#document-container').click({ position: { x: 700, y: 420 } });
    await page.keyboard.type(' Ny setning.');
    await vent(2500);
    await bilde(page, 'dok-11-ikke-lagret');
    // Lagre-dialogen over dokumentet (lagre.html fra programmet, med eksempelmapper).
    if (LAGRE) {
      await page.evaluate((src) => {
        const a = document.getElementById('ark');
        a.src = src;
        a.style.display = 'block';
      }, `${LAGRE}?vindu=dok-1&navn=Kvartalsrapport.docx&os=mac`);
      await vent(2500);
      await bilde(page, 'dok-12-lagre-en-kopi');
    }
    await page.close();
  }

  // Skjold Regneark
  {
    const { page, motor } = await åpne(context, 2);
    // Merk et område, så statuslinja viser gjennomsnitt, antall og sum.
    const navneboks = motor.locator('#addressInput input');
    if (await navneboks.count()) {
      await navneboks.click();
      await navneboks.fill('B2:G7');
      await navneboks.press('Enter');
      await vent(1500);
    }
    await bilde(page, 'regneark-01-hjem');
    const faner = [['Insert', 'sett-inn'], ['Draw', 'tegn'], ['Layout', 'sideoppsett'], ['Formula', 'formler'], ['Data', 'data'], ['Review', 'se-gjennom'], ['View', 'visning']];
    let nr = 2;
    for (const [id, navn] of faner) await fane(page, motor, id, `regneark-${String(nr++).padStart(2, '0')}-${navn}`);
    await motor.locator('#Home-tab-label').click();
    await vent(800);
    await motor.locator('#skjold-modus').click();
    await vent(500);
    await bilde(page, 'regneark-10-modusmeny');
    await page.keyboard.press('Escape');
    if (LAGRE) {
      await page.evaluate((src) => {
        const a = document.getElementById('ark');
        a.src = src;
        a.style.display = 'block';
      }, `${LAGRE}?vindu=dok-2&navn=Budsjett%202027.xlsx&os=mac`);
      await vent(2500);
      await bilde(page, 'regneark-11-lagre-en-kopi');
    }
    await page.close();
  }

  // Lyst tema (Dokument), til sammenligning.
  {
    const { page } = await åpne(context, 1, true);
    await bilde(page, 'dok-20-lyst-tema');
    await page.close();
  }

  await browser.close();
  server.close();
  await writeFile(`${UT}/LESMEG.txt`, 'Skjold Dokument og Skjold Regneark i Mac-oppsettet, tatt mot motor-imaget i CI. Trafikklysene er tegnet på siden.\n');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
