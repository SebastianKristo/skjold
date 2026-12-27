// Prøver appen på en Android-enhet eller emulator med root (adb root), mot etterlignede servere:
//   node test/enhet.mjs <bygg1.apk> <bygg2.apk> [<signert.apk>] [mappe for bilder]
// bygg1 og bygg2 er feilsøkingsbygg med stigende HUGIN_BUILD. Det signerte bygget installeres og startes til slutt.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { FREMMED, HUGIN, OS, VERT, start as startServer } from './falsk-server.mjs';

const [, , ett, to, signert, ut = 'enhet'] = process.argv;
const P = 'no.skjold.hugin.debug';
mkdirSync(ut, { recursive: true });
const kjor = (f, ...a) => execFileSync(f, a, { encoding: 'utf8', maxBuffer: 5e7, stdio: ['ignore', 'pipe', 'pipe'] });
const adb = (...a) => kjor('adb', ...a), sh = c => adb('shell', c), vent = ms => new Promise(r => setTimeout(r, ms));
const bilde = n => writeFileSync(`${ut}/${n}.png`, execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 5e7 }));
let feil = 0;
const ok = (n, v, i = '') => { console.log((v ? 'OK    ' : 'FEIL  ') + n, v ? '' : JSON.stringify(i)?.slice(0, 900) ?? ''); if (!v) feil++; };
const til = async (f, s = 30) => {
  for (const slutt = Date.now() + s * 1000; Date.now() < slutt; await vent(500)) { try { const v = await f(); if (v) return v; } catch { /* prøv igjen */ } }
  return null;
};
const fremme = (pakke = P) => sh('dumpsys window | grep mCurrentFocus').includes(pakke + '/');
const apne = (pakke = P) => sh(`am start -W -n ${pakke}/no.skjold.hugin.MainActivity`);
const dialog = () => { sh('uiautomator dump /sdcard/u.xml'); return sh('cat /sdcard/u.xml'); };
const trykk = (xml, tekst) => {
  const m = xml.match(new RegExp(`text="${tekst}"[^>]*bounds="\\[(\\d+),(\\d+)\\]\\[(\\d+),(\\d+)\\]"`, 'i'));
  if (m) sh(`input tap ${(+m[1] + +m[3]) >> 1} ${(+m[2] + +m[4]) >> 1}`);
  return !!m;
};

// Feilsøkingsprotokollen i WebView. Playwright kan ikke koble seg til den.
const flate = async () => {
  adb('forward', 'tcp:9333', 'localabstract:webview_devtools_remote_' + sh('pidof ' + P).trim());
  return (await (await fetch('http://127.0.0.1:9333/json')).json()).find(x => x.type === 'page');
};
const adresse = async () => (await flate()).url;
const js = async f => {
  const w = new WebSocket((await flate()).webSocketDebuggerUrl);
  await new Promise((r, x) => { w.onopen = r; w.onerror = () => x(Error('ingen kontakt')); });
  try {
    const d = await new Promise((r, x) => {
      setTimeout(() => x(Error('tidsavbrudd')), 15000).unref();
      w.onmessage = e => { const m = JSON.parse(e.data); if (m.id === 1) r(m); };
      w.onclose = () => x(Error('lukket'));
      w.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: `(${f})()`, awaitPromise: true, returnByValue: true } }));
    });
    if (d.error || d.result.exceptionDetails) throw Error(JSON.stringify(d.error ?? d.result.exceptionDetails).slice(0, 300));
    return d.result.result.value;
  } finally { w.close(); }
};
const velger = () => js(`()=>!!document.querySelector('.hostPicker')?.open`);
const koble = a => js(`()=>{document.querySelector('.hostPicker input').value=${JSON.stringify(a)};document.querySelector('.hostPicker form button').click()}`);
const inne = () => js(`()=>document.querySelector('meta[name=skjold-konto]')?.dataset.epost==='ada@example.org'&&!!document.querySelector('nav')`);
const bredde = () => js(`()=>document.documentElement.scrollWidth<=innerWidth`);

// ── Servere med egen utsteder, som Skjold OS hjemme ──
const m = ut + '/tls';
mkdirSync(m, { recursive: true });
kjor('openssl', 'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '30', '-subj', '/CN=Hugin test', '-keyout', m + '/ca.key', '-out', m + '/ca.pem', '-addext', 'basicConstraints=critical,CA:TRUE', '-addext', 'keyUsage=critical,keyCertSign');
kjor('openssl', 'req', '-newkey', 'rsa:2048', '-nodes', '-subj', '/CN=' + VERT, '-keyout', m + '/server.key', '-out', m + '/server.csr');
writeFileSync(m + '/ext', `subjectAltName=IP:${VERT}\nextendedKeyUsage=serverAuth\n`);
kjor('openssl', 'x509', '-req', '-in', m + '/server.csr', '-CA', m + '/ca.pem', '-CAkey', m + '/ca.key', '-CAcreateserial', '-days', '30', '-extfile', m + '/ext', '-out', m + '/server.pem');
const server = startServer(m);
adb('root'); await vent(3000); adb('wait-for-device');
try { adb('uninstall', P); } catch { /* ikke installert */ }

// ── Ren installasjon, servervalg og bruk uten server ──
ok('ren installasjon', /Success/.test(adb('install', '-t', ett)));
apne();
ok('servervelgeren vises', await til(velger, 90));
console.log('WebView:', await js('()=>navigator.userAgent'));
bilde('1-velger');
await koble('http://' + HUGIN);
ok('http avvises', await js(`()=>/HTTPS/.test(document.querySelector('.hostPicker [role=alert]').textContent)`));
const lokal = async a => { await koble(a); await vent(5000); return (await adresse()).startsWith('file:') && velger(); };
ok('adresse uten svar åpnes ikke', await lokal('https://' + VERT + ':9'));
ok('ukjent sertifikat åpnes ikke', await lokal('https://' + HUGIN));
await js(`()=>document.querySelector('.hostPicker').lastElementChild.click()`);
ok('bruk uten server', await til(() => js(`()=>!document.querySelector('.hostPicker')&&!!document.querySelector('nav')`)));
await vent(1500); bilde('2-uten-server');
ok('lys flate når Android er lys', await js(`()=>!matchMedia('(prefers-color-scheme:dark)').matches`));
sh('cmd uimode night yes');
ok('mørk flate når Android er mørk', await til(() => js(`()=>matchMedia('(prefers-color-scheme:dark)').matches&&!!document.querySelector('#screen.dark')`), 40));
bilde('3-mork'); sh('cmd uimode night no');

// ── Utstederen legges inn, slik eieren gjør på telefonen ──
const navn = kjor('openssl', 'x509', '-subject_hash_old', '-noout', '-in', m + '/ca.pem').trim() + '.0', mappe = '/data/misc/user/0/cacerts-added';
sh('mkdir -p ' + mappe); adb('push', m + '/ca.pem', mappe + '/' + navn);
sh(`chown -R system:system ${mappe}; chmod 755 ${mappe}; chmod 644 ${mappe}/${navn}; restorecon -R ${mappe}; am force-stop ${P}`);
apne(); await til(velger, 60);
ok('en annen side enn Hugin åpnes ikke', await lokal('https://' + FREMMED));

// ── Innlogging ──
await koble('https://' + HUGIN);
ok('Hugin åpnes med kjent utsteder', await til(async () => (await adresse()) === `https://${HUGIN}/?ui=android`));
const loggInn = async () => {
  await til(() => js(`()=>document.title.startsWith('Skjold')&&!!document.querySelector('button')`));
  await js(`()=>document.querySelector('button').click()`);
  return til(() => { const x = dialog(); return x.includes('012 345') && x; });
};
let x = await loggInn();
ok('koden og adressen til Skjold OS vises', x?.includes(OS), x); bilde('4-kode');
server.adresse = 'https://hugin.eksempel.no/'; // Samme vert godtas, så dette skal fortsatt virke.
ok('nettleseren åpnes', trykk(x, 'Åpne nettleseren') && await til(() => !fremme(), 20));
server.godkjent = true; await vent(4000);
apne();
ok('logget inn etter godkjenning i nettleseren', await til(inne, 60)); await vent(1500); bilde('5-inne');
ok('nettsiden kan ikke lese tilgangen', !(await js('()=>document.cookie')).includes('skjold'));

// ── RSS og synkronisering ──
await js(`()=>{const f=document.createElement('form'),i=document.createElement('input');i.id='url';i.value='https://example.org/avisa';f.append(i);document.querySelector('main').append(f);f.requestSubmit()}`);
ok('RSS-kilde legges til', await til(() => js(`()=>JSON.parse(localStorage.stromKI).items.some(x=>x.title==='Avisa sak 1')`)));
ok('kilden synkroniseres', await til(() => server.lagret.data?.feeds.some(f => f.url === 'https://example.org/avisa')), server.lagret);

// ── Låst navigasjon ──
await js(`()=>{location.href='https://${FREMMED}/'}`); await vent(2500);
ok('fremmed side åpnes ikke', (await adresse()).startsWith(`https://${HUGIN}/`), await adresse());
await js(`()=>{location.href='intent://x#Intent;scheme=tel;end'}`); await vent(1500);
ok('intent-lenker virker ikke', fremme() && (await adresse()).startsWith(`https://${HUGIN}/`));

// ── Skjermer ──
apne(); await js(`()=>{window.merke=1}`);
sh('settings put system accelerometer_rotation 0; settings put system user_rotation 1');
ok('liggende, uten overløp', await til(() => js('()=>innerWidth>innerHeight')) && await bredde()); await vent(1000); bilde('6-liggende');
sh('settings put system user_rotation 0'); await til(() => js('()=>innerWidth<innerHeight'));
// Android begrenser «wm size» til tre ganger skjermen i emulatoren, så ingen side er over 1920.
const mal = () => js(`()=>[innerWidth,innerHeight,devicePixelRatio,document.documentElement.scrollWidth]`);
const passer = async b => Math.abs((await mal())[0] - b) <= 2;
const tetthet = +sh('wm density').match(/(\d+)\s*$/)[1];
for (const b of [600, 800, 411]) {
  sh(`wm size ${Math.round(b * tetthet / 160)}x${Math.round(840 * tetthet / 160)}`);
  ok(`ny størrelse mens appen er åpen: ${b}, uten overløp`, await til(() => passer(b), 40) && await bredde(), await mal());
}
ok('siden lastes ikke på nytt når bare størrelsen endres', await js('()=>window.merke===1'));
for (const [n, st, d, b] of [['nettbrett', '1920x1200', 240, 1280], ['fold-lukket', '822x1918', 320, 411], ['fold-apen', '1500x1664', 320, 750]]) {
  for (const lukk of [false, true]) {
    if (lukk) sh('am force-stop ' + P);
    sh(`wm size ${st}; wm density ${d}`); await vent(3000); apne();
    const klar = await til(async () => await inne() && await passer(b), 60);
    ok(`${n}, ${lukk ? 'ny start' : 'appen åpen'}: bredde ${b}, innlogget og uten overløp`, klar && await bredde(), await mal());
  }
  console.log('      ', n, (await mal()).join(' ')); await vent(1000); bilde('7-' + n);
}
sh(`am force-stop ${P}; wm size reset; wm density reset`); await vent(3000); apne(); await til(inne, 60);

// ── Tilbakeknapp ──
const innstillinger = () => js(`()=>!!document.querySelector('main [data-a^="section"],main [data-a=changeHost]')`);
const klar = () => js(`()=>document.readyState==='complete'&&typeof window.huginBack==='function'&&!!document.querySelector('[data-a=settings]')`);
let steg = [];
for (let i = 0; i < 5; i++) {
  await til(klar); await js(`()=>{window.merke=2;document.querySelector('[data-a=settings]').click()}`);
  const apnet = !!await til(innstillinger, 10);
  sh('input keyevent 4');
  const lukket = !!await til(async () => !(await innstillinger()), 10);
  steg.push([apnet, lukket, fremme(), await js('()=>window.merke===2')]);
  if (!fremme()) { apne(); await til(inne); }
}
ok('tilbake går ett steg i appen, fem ganger', steg.flat().every(Boolean), steg);
await til(async () => { sh('input keyevent 4'); await vent(1200); return !fremme(); }, 15);
ok('tilbake fra første side går ut av appen', !fremme());

// ── Oppdatering og omstart ──
ok('oppdatering over eldre bygg', /Success/.test(adb('install', '-r', '-t', to)) && /versionCode=2 /.test(sh('dumpsys package ' + P)));
apne();
ok('fortsatt innlogget etter oppdatering', await til(inne, 60));

// ── Utlogging, avvist tilgang og bytte av server ──
await js(`()=>fetch('/logout',{method:'POST'}).then(()=>{setTimeout(()=>location.reload(),50)})`);
x = await loggInn();
ok('utlogget: innloggingen vises igjen', !!x);
ok('avbryt lukker koden', trykk(x, 'Avbryt') && await til(() => !dialog().includes('012 345')));
await js(`()=>{location.href='hugin://choose-server'}`);
ok('bytt server', await til(velger));
apne(); sh('am force-stop ' + P); apne();
ok('valget er glemt etter bytte', await til(velger, 60));

// ── Domenet til Skjold OS i stedet for adressen til Hugin ──
const domene = async sted => {
  server.adresse = sted; server.godkjent = false;
  await koble(OS); const d = await til(() => { const y = dialog(); return y.includes('012 345') && y; });
  server.godkjent = true; return !!d;
};
ok('domenet til Skjold OS gir kode med en gang', await domene(`https://${FREMMED}/`));
ok('en adresse som ikke er Hugin brukes ikke, og tilgangen trekkes tilbake', await til(() => server.trukket) && (await adresse()).startsWith('file:') && await velger());
ok('ny kode', await domene(`https://${HUGIN}/`));
ok('Hugin åpnes innlogget på adressen Skjold OS oppgir', await til(inne, 60) && (await adresse()).startsWith(`https://${HUGIN}/`)); bilde('8-domene');
sh('am force-stop ' + P); apne();
ok('serveren huskes etter innlogging med domenet', await til(inne, 60));
ok('ingen krasj i appen', !/FATAL EXCEPTION[\s\S]{0,300}no\.skjold\.hugin/.test(adb('logcat', '-b', 'crash', '-d')));

// ── Det signerte utgivelsesbygget ──
if (signert) {
  const S = 'no.skjold.hugin';
  try { adb('uninstall', S); } catch { /* ikke installert */ }
  ok('signert bygg: ren installasjon', /Success/.test(adb('install', signert)));
  const starter = [];
  for (let i = 0; i < 5; i++) {
    sh('am force-stop ' + S); await vent(1500);
    const start = apne(S).trim().split('\n').slice(1).join(' '), klar = !!await til(() => fremme(S), 30);
    await vent(4000); // Den skal også bli stående.
    const pid = sh(`pidof ${S} || true`).trim();
    starter.push([klar && fremme(S) && !!pid, start, pid, sh('dumpsys window | grep mCurrentFocus').trim()]);
  }
  ok('signert bygg: starter og blir stående, fem ganger', starter.every(x => x[0]), starter.filter(x => !x[0]));
  bilde('9-signert');
  ok('signert bygg: ingen krasj', !/FATAL EXCEPTION[\s\S]{0,300}no\.skjold\.hugin,/.test(adb('logcat', '-b', 'crash', '-d')));
  adb('uninstall', S);
}
console.log('feil', feil);
process.exit(feil ? 1 : 0);
