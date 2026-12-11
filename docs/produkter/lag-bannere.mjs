// Lager bannerne og ikonene til produktsidene i docs/produkter/img/.
//
//   node docs/produkter/lag-bannere.mjs           (alle)
//   node docs/produkter/lag-bannere.mjs notat     (bare de som er nevnt: banner og ikon)
//
// Trenger Playwright med Chromium (npm i -D playwright && npx playwright install chromium) og nett til Google Fonts.
// Bannerne er tegnet her i koden (HTML og SVG), så alt er vårt eget design.
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const HER = dirname(fileURLToPath(import.meta.url));
const UT = join(HER, 'img');
// Skjold Bilder har eget merke (vifta), se bilder/merke/.
// Skjold Skriv, Skjold Notat og Skjold Media har egne logoer (docs/produkter/logo/; Media lages av media/brand/lag-ikoner.mjs).
const produktLogo = (id) => `data:image/svg+xml;base64,${readFileSync(join(HER, 'logo', 'skjold-' + id + '-ikon.svg')).toString('base64')}`;
const EGEN_LOGO = new Set(['skriv', 'notat', 'media']);
// Skjold Drive har eget merke (en mappe med fargede kapsler i vifte), se drive/merke/.
const driveMerke = (navn) => `data:image/svg+xml;base64,${readFileSync(join(HER, '../../drive/merke', navn)).toString('base64')}`;
const bildeMerke = (navn) => `data:image/svg+xml;base64,${readFileSync(join(HER, '../../bilder/merke', navn)).toString('base64')}`;
mkdirSync(UT, { recursive: true });

// Skjold-merket: fem stolper, toppjustert, midterste i gull.
const merke = (f = '#f2f2ee', g = '#d9a441', s = 1) => `<svg width="${36 * s}" height="${28 * s}" viewBox="0 0 36 28">${
  [[0, 14.7], [7.8, 22], [15.6, 28], [23.4, 22], [31.2, 14.7]].map(([x, h], i) =>
    `<rect x="${x}" y="0" width="4.5" height="${h}" rx="2.25" fill="${i === 2 ? g : f}"/>`).join('')}</svg>`;

const kort = (innhold, stil = '') => `<div class="kort" style="${stil}">${innhold}</div>`;
const linje = (b, f = '#2a2a2d', h = 8) => `<i style="display:block;height:${h}px;width:${b};border-radius:${h / 2}px;background:${f}"></i>`;

// Illustrasjonene til høyre i hvert banner.
const tegn = {
  lyd: (a) => `
    <div style="display:flex;gap:18px;align-items:flex-end">
      ${[['S1', 150, 120], ['Node', 110, 80], ['Røst', 120, 170], ['Touch', 170, 115]].map(([n, b, h]) => `
        <div style="text-align:center">
          <div style="width:${b}px;height:${h}px;border-radius:18px;background:linear-gradient(160deg,#1c1c1e,#111);border:1px solid #2a2a2d;
            display:flex;align-items:center;justify-content:center;box-shadow:0 20px 40px #0008">
            <div style="display:flex;gap:4px;align-items:flex-end;height:40px">${[14, 26, 38, 22, 30, 12].map((v, i) =>
              `<i style="width:5px;height:${v}px;border-radius:3px;background:${i === 2 ? a : '#3a3a3e'}"></i>`).join('')}</div>
          </div>
          <div class="mono" style="margin-top:10px;font-size:11px;color:#8b8b86;letter-spacing:.14em">${n.toUpperCase()}</div>
        </div>`).join('')}
    </div>`,
  musikk: (a) => `
    <div style="display:grid;grid-template-columns:repeat(3,96px);gap:14px">
      ${['#3b2a14', '#14283b', '#2b1430', '#1d3320', '#33231a', '#1a2233'].map((c, i) =>
        `<div style="height:96px;border-radius:14px;background:linear-gradient(135deg,${c},#111);border:1px solid #2a2a2d;position:relative">
           ${i === 1 ? `<i style="position:absolute;right:10px;bottom:10px;width:28px;height:28px;border-radius:14px;background:${a}"></i>` : ''}</div>`).join('')}
    </div>
    ${kort(`<div style="display:flex;align-items:center;gap:14px">
      <div style="width:44px;height:44px;border-radius:10px;background:linear-gradient(135deg,#14283b,#111)"></div>
      <div style="flex:1">${linje('70%', '#f2f2ee44', 9)}<div style="height:8px"></div>${linje('45%', '#2a2a2d', 7)}</div>
      <svg width="26" height="26" viewBox="0 0 24 24" fill="${a}"><path d="M7 4l13 8-13 8z"/></svg></div>
      <div style="margin-top:14px;height:4px;border-radius:2px;background:#2a2a2d"><i style="display:block;height:4px;width:38%;border-radius:2px;background:${a}"></i></div>`,
      'width:316px;margin-top:16px')}`,
  media: (a) => `
    <div style="display:flex;gap:14px;align-items:flex-end">
      ${[['#2b1430', 1.1], ['#14283b', 1], ['#33231a', 1.2], ['#1d3320', 1], ['#3b1420', 1.05]].map(([c, s], i) =>
        `<div style="width:${92 * s}px;height:${138 * s}px;border-radius:12px;background:linear-gradient(170deg,${c},#0e0e0f);border:1px solid #2a2a2d;
           box-shadow:0 18px 36px #0009;position:relative;overflow:hidden">
           ${i === 2 ? `<div style="position:absolute;left:0;right:0;bottom:0;height:5px;background:#2a2a2d"><i style="display:block;height:5px;width:62%;background:${a}"></i></div>` : ''}
         </div>`).join('')}
    </div>
    <div style="display:flex;gap:10px;margin-top:22px">
      ${['Fortsett å se', 'Filmer', 'Serier'].map((t, i) => `<span class="pille" style="${i === 0 ? `background:${a}26;color:${a};border-color:${a}55` : ''}">${t}</span>`).join('')}
    </div>`,
  bilder: (a) => `
    <div style="display:flex;gap:16px">
      <div style="display:grid;grid-template-columns:repeat(4,64px);grid-auto-rows:64px;gap:6px">
        ${['#3b2a14', '#14283b', '#1d3320', '#2b1430', '#33231a', '#14283b', '#3b1420', '#1d3320', '#1a2233', '#33231a', '#2b1430', '#3b2a14']
          .map((c, i) => `<div style="border-radius:8px;background:linear-gradient(135deg,${c},#111);${i === 0 ? 'grid-column:span 2;grid-row:span 2' : ''}${i === 5 ? `;outline:2px solid ${a}` : ''}"></div>`).join('')}
      </div>
      ${kort(`<svg width="150" height="150" viewBox="0 0 150 150">
          <path d="M10 40 Q50 20 80 45 T140 30 M5 95 Q60 70 95 100 T145 90 M40 5 Q55 70 35 145 M110 5 Q95 80 120 145" stroke="#2a2a2d" stroke-width="2" fill="none"/>
          ${[[48, 52], [96, 74], [70, 112]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="9" fill="${a}"/><circle cx="${x}" cy="${y}" r="17" fill="${a}" opacity=".18"/>`).join('')}
        </svg>
        <div style="display:flex;gap:8px;margin-top:10px">${[0, 1, 2].map((i) => `<i style="width:30px;height:30px;border-radius:15px;background:linear-gradient(135deg,${['#4a3a2a', '#2a3a4a', '#3a2a4a'][i]},#1a1a1a);border:2px solid ${i === 0 ? a : '#2a2a2d'}"></i>`).join('')}</div>`,
        'padding:14px')}
    </div>`,
  skriv: (a) => `
    <div style="display:flex;gap:16px">
      ${kort(`<div class="mono" style="font-size:11px;color:${a};letter-spacing:.12em">1 INNLEDNING</div><div style="height:12px"></div>
        ${linje('100%')}<div style="height:7px"></div>${linje('92%')}<div style="height:7px"></div>${linje('70%')}
        <div style="margin:16px 0;text-align:center;font:italic 22px 'Times New Roman',serif;color:#f2f2ee">U = R · I</div>
        <svg width="190" height="56" viewBox="0 0 190 56"><path d="M5 28 H45 l5 -10 l10 20 l10 -20 l10 20 l10 -20 l5 10 H125 M125 14 V42 M135 14 V42 M135 28 H185" stroke="#f2f2ee" stroke-width="2" fill="none"/></svg>`,
        'width:220px')}
      ${kort(`<div style="width:150px;height:200px;background:#f2f2ee;border-radius:6px;padding:16px;box-sizing:border-box">
          <div style="height:9px;width:60%;background:#222;border-radius:2px"></div><div style="height:12px"></div>
          ${[100, 95, 88, 100, 70].map((w) => `<div style="height:5px;width:${w}%;background:#bbb;border-radius:2px;margin-bottom:6px"></div>`).join('')}
          <div style="height:40px;border:1px solid #bbb;border-radius:3px;margin-top:10px"></div></div>
          <div class="mono" style="font-size:10px;color:#8b8b86;letter-spacing:.14em;margin-top:10px">PDF · LATEXMK</div>`, 'padding:14px')}
    </div>`,
  notat: (a) => `
    <div style="display:flex;gap:16px">
      ${kort(`<div style="font:700 20px Sora;color:#f2f2ee">Ukeplan</div><div style="height:14px"></div>
        ${[1, 1, 0, 0].map((v, i) => `<div style="display:flex;align-items:center;gap:10px;margin-bottom:10px">
          <i style="width:16px;height:16px;border-radius:5px;border:2px solid ${v ? a : '#3a3a3e'};background:${v ? a : 'transparent'}"></i>${linje(`${[70, 55, 80, 60][i]}%`)}</div>`).join('')}
        <div class="mono" style="font-size:12px;color:#8b8b86;margin-top:10px">/ tabell</div>`, 'width:220px')}
      ${kort(`<div style="display:grid;grid-template-columns:repeat(3,44px);gap:5px">
        ${Array.from({ length: 15 }, (_, i) => `<div style="height:30px;border-radius:5px;background:${[4, 8, 11].includes(i) ? `${a}55` : '#1d1d1f'}"></div>`).join('')}</div>
        <div class="mono" style="font-size:10px;color:#8b8b86;letter-spacing:.14em;margin-top:12px">KALENDER</div>`, 'padding:14px')}
    </div>`,
  stack: (a) => `
    <div style="display:flex;gap:14px">
      ${kort(`<div class="mono" style="font-size:10px;color:#8b8b86;letter-spacing:.14em;margin-bottom:12px">TJENESTER</div>
        ${['Proxmox', 'Plex', 'Home Assistant', 'Immich'].map((n, i) => `<div style="display:flex;align-items:center;gap:10px;margin-bottom:11px">
          <i style="width:26px;height:26px;border-radius:7px;background:${i % 2 ? '#2a2a2d' : a + '33'}"></i>
          <div style="flex:1;font:600 13px Sora;color:#f2f2ee">${n}</div>
          <span class="mono" style="font-size:10px;color:#6fcf8f">OK · ${[12, 31, 8, 22][i]}ms</span></div>`).join('')}`, 'width:250px')}
      <div style="display:flex;flex-direction:column;gap:14px">
        ${kort(`<div class="mono" style="font-size:10px;color:#8b8b86;letter-spacing:.14em">CPU · RAM · DISK</div>
          ${[42, 67, 81].map((v) => `<div style="height:6px;border-radius:3px;background:#2a2a2d;margin-top:12px"><i style="display:block;height:6px;width:${v}%;border-radius:3px;background:${a}"></i></div>`).join('')}`, 'width:200px')}
        ${kort(`<div class="mono" style="font-size:10px;color:#8b8b86;letter-spacing:.14em">DNS BLOKKERT</div>
          <div style="font:800 30px Sora;color:#f2f2ee;margin-top:6px">18,4 %</div>`, 'width:200px')}
      </div>
    </div>`,
  drive: (a) => `
    <div style="display:flex;gap:16px">
      ${kort(`<div class="mono" style="font-size:10px;color:#8b8b86;letter-spacing:.14em;margin-bottom:12px">MIN DRIVE</div>
        ${['Dokumenter', 'Bilder', 'Prosjekter'].map((n, i) => `<div style="display:flex;align-items:center;gap:10px;margin-bottom:10px">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="#f0c46a"><path d="M4 7.5a2 2 0 0 1 2-2h3.6l1.8 2H18a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/></svg>
          <div style="flex:1;font:600 13px Sora;color:#f2f2ee">${n}</div>${i === 2 ? `<span class="mono" style="font-size:10px;color:${a}">DELT</span>` : ''}</div>`).join('')}
        <div style="display:grid;grid-template-columns:repeat(3,58px);gap:6px;margin-top:8px">
          ${['#3b2a14', '#2b1430', '#14283b'].map((c) => `<div style="height:44px;border-radius:7px;background:linear-gradient(135deg,${c},#111)"></div>`).join('')}</div>`, 'width:230px')}
      <div style="display:flex;flex-direction:column;gap:14px">
        ${kort(`<div class="mono" style="font-size:10px;color:#8b8b86;letter-spacing:.14em">LASTER OPP · 3 FILER</div>
          <div style="height:6px;border-radius:3px;background:#2a2a2d;margin-top:12px"><i style="display:block;height:6px;width:64%;border-radius:3px;background:linear-gradient(90deg,#f0c46a,#e0705a,#b04a9a,#7a8cff)"></i></div>`, 'width:220px')}
        ${kort(`<div class="mono" style="font-size:10px;color:#8b8b86;letter-spacing:.14em">SYNK · MAC · WINDOWS · WEBDAV</div>
          <div style="display:flex;align-items:center;gap:8px;margin-top:10px;font:600 13px Sora;color:#6fcf8f"><i style="width:8px;height:8px;border-radius:4px;background:#6fcf8f"></i>Oppdatert</div>`, 'width:220px')}
      </div>
    </div>`,
  cloud: (a) => `
    <div style="display:grid;grid-template-columns:repeat(3,150px);gap:12px">
      ${[['Musikk', '#d9a441'], ['Media', '#b07cff'], ['Bilder', '#e0705a'], ['Skriv', '#7a8cff'], ['Notat', '#5fb3a1'], ['Backup', '#2f9e6e']].map(([n, c]) => kort(`
        <div style="display:flex;align-items:center;gap:10px">
          <i style="width:34px;height:34px;border-radius:10px;background:${c}22;border:1px solid ${c}66;display:flex;align-items:center;justify-content:center">
            <i style="width:12px;height:12px;border-radius:6px;background:${c}"></i></i>
          <div><div style="font:600 14px Sora;color:#f2f2ee">${n}</div>
          <div style="display:flex;align-items:center;gap:5px;font:500 10px 'IBM Plex Mono';color:#6fcf8f"><i style="width:6px;height:6px;border-radius:3px;background:#6fcf8f"></i>PÅ</div></div>
        </div>`, 'padding:14px')).join('')}
    </div>
    <div style="display:flex;gap:10px;margin-top:16px"><span class="pille" style="background:${a}22;color:#f0c46a;border-color:#5a4420">LOGG INN MED SKJOLD</span></div>`,
};

const PRODUKTER = [
  { id: 'lyd', navn: 'Lyd', tag: 'Musikk i alle rom', farge: '#f0c46a', tekst: 'Forsterkere, spillere og høyttalere som spiller sammen.' },
  { id: 'musikk', navn: 'Musikk', tag: 'Biblioteket og podkastene', farge: '#d9a441', tekst: 'Navidrome, Jellyfin og Plex samlet. Cast til rommene.' },
  { id: 'media', navn: 'Media', tag: 'Filmer og serier', farge: '#b07cff', tekst: 'Din egen medieserver, på alle skjermer.' },
  { id: 'bilder', navn: 'Bilder', tag: 'Bilder og video', farge: '#e0705a', tekst: 'Personer, steder, ting og kart. Backup fra telefonen.' },
  { id: 'skriv', navn: 'Skriv', tag: 'LaTeX uten LaTeX', farge: '#7a8cff', tekst: 'Rapporter med ekte PDF, kretsskjema og samarbeid.' },
  { id: 'notat', navn: 'Notat', tag: 'Notater og databaser', farge: '#5fb3a1', tekst: 'Sider, tabeller og kalender på din egen server.' },
  { id: 'stack', navn: 'Stack', tag: 'Dashbordet for homelabben', farge: '#e8c46a', tekst: 'Alle tjenestene og serverne på én side. Redigeres i nettleseren.' },
  { id: 'drive', navn: 'Drive', tag: 'Filene dine', farge: '#e0705a', tekst: 'Mapper, deling, versjoner og synk. WebDAV for Finder og Utforsker.' },
  { id: 'cloud', navn: 'Cloud', tag: 'Alt på ett sted', farge: '#5b8cf0', tekst: 'Én konto og ett dashbord for alle tjenestene.' },
];

const STIL = `
  @import url('https://fonts.googleapis.com/css2?family=Sora:wght@400;600;700;800&family=IBM+Plex+Mono:wght@500&display=block');
  *{box-sizing:border-box} body{margin:0;background:#0b0b0c;color:#f2f2ee;font-family:Sora,sans-serif}
  .mono{font-family:'IBM Plex Mono',monospace}
  .kort{background:#141415;border:1px solid #242426;border-radius:16px;padding:18px;box-shadow:0 18px 40px #0007}
  .pille{font:500 11px 'IBM Plex Mono';letter-spacing:.08em;padding:6px 12px;border-radius:999px;border:1px solid #2a2a2d;color:#8b8b86;background:#141415}`;

const banner = (p) => `<!doctype html><html><head><meta charset="utf-8"><style>${STIL}
  .b{width:1280px;height:400px;position:relative;overflow:hidden;display:flex;align-items:center;padding:0 72px;
     background:radial-gradient(700px 420px at 88% 40%, ${p.farge}2e, transparent 70%),radial-gradient(500px 300px at 0% 100%, #ffffff08, transparent 70%),#0b0b0c}
  .b:after{content:'';position:absolute;inset:0;border:1px solid #ffffff10;border-radius:0}
</style></head><body><div class="b">
  <div style="flex:1;position:relative;z-index:1">
    <div style="display:flex;align-items:center;gap:14px">${p.id === 'bilder' ? `<img src="${bildeMerke('skjold-bilder-merke.svg')}" height="34">` : p.id === 'drive' ? `<img src="${driveMerke('skjold-drive-ikon.svg')}" height="40" style="border-radius:10px">` : EGEN_LOGO.has(p.id) ? `<img src="${produktLogo(p.id)}" height="40" style="border-radius:10px">` : merke('#f2f2ee', p.farge, 1)}
      <span class="mono" style="font-size:13px;letter-spacing:.32em;color:#8b8b86">SKJOLD LAB</span></div>
    <div style="font-weight:800;font-size:72px;letter-spacing:-.03em;line-height:1;margin-top:26px">
      <span style="color:#f2f2ee">Skjold</span> <span style="color:${p.farge}">${p.navn}</span></div>
    <div style="font-size:22px;color:#c9c9c4;margin-top:18px;font-weight:600">${p.tag}</div>
    <div style="font-size:16px;color:#8b8b86;margin-top:8px;max-width:470px;line-height:1.5">${p.tekst}</div>
  </div>
  <div style="position:relative;z-index:1">${tegn[p.id](p.farge)}</div>
</div></body></html>`;

const STACK_IKON = `data:image/png;base64,${readFileSync(join(HER, '../../install/unraid/skjold-stack.png')).toString('base64')}`;
const ikon = (p) => EGEN_LOGO.has(p.id) ? `<!doctype html><html><body style="margin:0;background:transparent"><img src="${produktLogo(p.id)}" width="96" height="96"></body></html>` : p.id === 'stack' ? `<!doctype html><html><body style="margin:0;background:transparent"><img src="${STACK_IKON}" width="96" height="96"></body></html>` : p.id === 'bilder' ? `<!doctype html><html><body style="margin:0;background:transparent"><img src="${bildeMerke('skjold-bilder-ikon.svg')}" width="96" height="96"></body></html>` : p.id === 'drive' ? `<!doctype html><html><body style="margin:0;background:transparent"><img src="${driveMerke('skjold-drive-ikon.svg')}" width="96" height="96"></body></html>` : `<!doctype html><html><head><meta charset="utf-8"><style>${STIL} body{background:transparent}</style></head><body>
  <div style="width:96px;height:96px;border-radius:24px;display:flex;align-items:center;justify-content:center;
    background:linear-gradient(135deg, ${p.farge}70, #141415 58%, #0b0b0c);border:1px solid #ffffff18">${merke('#f2f2ee', p.farge === '#f0c46a' ? '#d9a441' : p.farge === '#d9a441' ? '#f0c46a' : '#d9a441', 1.45)}</div>
</body></html>`;

const forside = () => `<!doctype html><html><head><meta charset="utf-8"><style>${STIL}</style></head><body>
  <div style="width:1280px;height:460px;position:relative;overflow:hidden;display:flex;flex-direction:column;align-items:center;justify-content:center;
    background:radial-gradient(800px 380px at 50% 0%, #d9a44130, transparent 70%),#0b0b0c">
    ${merke('#f2f2ee', '#d9a441', 2.6)}
    <div style="font-weight:800;font-size:78px;letter-spacing:-.035em;margin-top:30px">Skjold</div>
    <div style="font-size:22px;color:#c9c9c4;margin-top:12px;font-weight:600">Lyd, musikk, film, bilder og dokumenter. På din egen server.</div>
    <div style="display:flex;gap:10px;margin-top:30px">
      ${PRODUKTER.map((p) => `<span class="pille" style="color:${p.farge};border-color:${p.farge}55;background:${p.farge}14;font-size:12px">${p.navn.toUpperCase()}</span>`).join('')}
    </div>
  </div></body></html>`;

const nettleser = await chromium.launch();
const side = await nettleser.newPage({ deviceScaleFactor: 2 });
async function bilde(html, fil, b, h, gjennomsiktig = false) {
  await side.setViewportSize({ width: b, height: h });
  await side.setContent(html, { waitUntil: 'networkidle' });
  await side.evaluate(() => document.fonts.ready);
  await side.screenshot({ path: join(UT, fil), omitBackground: gjennomsiktig, clip: { x: 0, y: 0, width: b, height: h } });
  console.log('✓', fil);
}
const BARE = process.argv.slice(2);
if (!BARE.length) await bilde(forside(), 'forside.png', 1280, 460);
for (const p of PRODUKTER) {
  if (BARE.length && !BARE.includes(p.id)) continue;
  await bilde(banner(p), `${p.id}.png`, 1280, 400);
  await bilde(ikon(p), `${p.id}-ikon.png`, 96, 96, true);
}
// Backup har bare ikon (ingen egen tjeneste).
if (!BARE.length || BARE.includes('backup')) await bilde(ikon({ id: 'backup', farge: '#2f9e6e' }), 'backup-ikon.png', 96, 96, true);
await nettleser.close();
