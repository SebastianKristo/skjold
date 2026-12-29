// Prøver det ferdige Hugin-bygget i en Android-emulator mot etterlignede servere. Alt er oppdiktet.
//   node hugin/test/enhet.mjs <forrige.apk> <ny.apk> <ut-mappe>
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
const [, , ett, to, ut = 'enhet'] = process.argv, P = 'no.skjold.hugin', VERT = '10.0.2.2', T = +(process.env.TREG || 1);
const OS = VERT + ':8443';
mkdirSync(ut + '/tls', { recursive: true });
const kjor = (f, ...a) => execFileSync(f, a, { encoding: 'utf8', maxBuffer: 5e7, stdio: ['ignore', 'pipe', 'pipe'] });
const adb = (...a) => kjor('adb', ...a), sh = c => adb('shell', c), vent = ms => new Promise(r => setTimeout(r, ms));
const bilde = n => writeFileSync(`${ut}/${n}.png`, execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 5e7 }));
let feil = 0;
const ok = (n, v, i = '') => { console.log((v ? 'OK    ' : 'FEIL  ') + n, v ? '' : JSON.stringify(i)?.slice(0, 900) ?? ''); if (!v) feil++; return v; };
const til = async (f, s = 30) => { for (const e = Date.now() + s * T * 1000; Date.now() < e; await vent(400)) { try { const v = await f(); if (v) return v; } catch { /* igjen */ } } return null; };
const xml = () => { sh('rm -f /sdcard/u.xml; uiautomator dump /sdcard/u.xml'); return sh('cat /sdcard/u.xml').replaceAll('&#10;', '\n').replaceAll('&amp;', '&'); };
const tekster = () => { try { return [...xml().matchAll(/(?:text|content-desc)="([^"]+)"/g)].map(m => m[1]); } catch { return ['(skjermen kunne ikke leses)']; } };
const finn = (x, t) => [...x.matchAll(/<node [^>]*>/g)].map(m => m[0]).find(n => (t instanceof RegExp ? [...n.matchAll(/(?:text|content-desc)="([^"]*)"/g)].some(m => t.test(m[1])) : n.includes(`text="${t}"`) || n.includes(`content-desc="${t}"`)));
const ser = (t, s = 30) => til(() => { const x = xml(); return finn(x, t) && x; }, s);
// Trykker først når posisjonen er lik to ganger på rad, så tastatur og overganger ikke flytter målet.
const plass = (x, t) => finn(x, t)?.match(/bounds="\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]"/).slice(1).map(Number);
const trykk = async (t, s = 30, langt = false) => {
  let f = ''; const k = await til(() => { const n = plass(xml(), t), lik = n && f === '' + n; f = '' + n; return lik && n; }, s); if (!k) return false;
  const p = `${(k[0] + k[2]) >> 1} ${(k[1] + k[3]) >> 1}`; sh(langt ? `input swipe ${p} ${p} 900` : `input tap ${p}`); return true;
};
// Skriver i tekstfeltet og trykker knappen. Posisjonene leses før feltet får fokus: den blinkende markøren holder ellers
// uiautomator opptatt i en treg emulator.
const skriv = async (t, knapp) => {
  const felt = x => x.match(/<node [^>]*class="android.widget.EditText"[^>]*>/)?.[0].match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/).slice(1).map(Number);
  const k = await til(() => { const x = xml(), f = felt(x), n = plass(x, knapp); return f && n && [f, n]; }, 60); if (!k) return false;
  const [f, n] = k.map(k => `${(k[0] + k[2]) >> 1} ${(k[1] + k[3]) >> 1}`);
  sh('input tap ' + f); await vent(2000 * T); sh(`input text '${t}'`); await vent(2000 * T); bilde('skrevet'); sh('input tap ' + n); return true;
};
const fremme = () => sh('dumpsys window | grep mCurrentFocus').includes(P + '/');
const apne = () => sh(`am start -W -n ${P}/.MainActivity`), stopp = () => sh('am force-stop ' + P);
const lager = () => sh(`cat /data/data/${P}/shared_prefs/hugin.xml`), okt = () => { try { return sh(`cat /data/data/${P}/shared_prefs/skjold.hugin.xml`); } catch { return ''; } };

// ── Kilder over HTTPS med egen utsteder ──
const m = ut + '/tls';
kjor('openssl', 'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '30', '-subj', '/CN=Hugin kilder', '-keyout', m + '/ca.key', '-out', m + '/ca.pem', '-addext', 'basicConstraints=critical,CA:TRUE', '-addext', 'keyUsage=critical,keyCertSign');
kjor('openssl', 'req', '-newkey', 'rsa:2048', '-nodes', '-subj', '/CN=' + VERT, '-keyout', m + '/s.key', '-out', m + '/s.csr');
writeFileSync(m + '/ext', `subjectAltName=IP:${VERT}\nextendedKeyUsage=serverAuth\n`);
kjor('openssl', 'x509', '-req', '-in', m + '/s.csr', '-CA', m + '/ca.pem', '-CAkey', m + '/ca.key', '-CAcreateserial', '-days', '30', '-extfile', m + '/ext', '-out', m + '/s.pem');
const servere = spawn(process.execPath, [new URL('servere.mjs', import.meta.url).pathname, m, VERT], { stdio: 'inherit' });
process.on('exit', () => servere.kill());
const styr = async (sti, data) => (await fetch('http://127.0.0.1:9444' + sti, data && { method: 'POST', body: JSON.stringify(data) })).json();
await til(() => styr('/spurt'));
const opml = '<?xml version="1.0"?><opml version="2.0"><body><outline text="Prøve"><outline text="Avisa" type="rss" xmlUrl="https://' + VERT + ':9443/rss"/></outline></body></opml>';

// ── Skjold OS: godkjenningen brukeren gjør i nettleseren ──
const skjold = { ref: () => styr('/ref'), godkjenn: (ref, kode) => styr('/godkjenn', { ref, kode }), okter: () => styr('/okter'), pc: data => styr('/konto', data) };

adb('root'); await vent(4000); adb('wait-for-device');
for (const c of [m + '/ca.pem']) {
  const navn = kjor('openssl', 'x509', '-subject_hash_old', '-noout', '-in', c).trim() + '.0', dir = '/data/misc/user/0/cacerts-added';
  sh('mkdir -p ' + dir); adb('push', c, `${dir}/${navn}`); sh(`chown -R system:system ${dir}; chmod 755 ${dir}; chmod 644 ${dir}/${navn}; restorecon -R ${dir}`);
}
// En treg emulator får ellers «svarer ikke»-dialoger fra Android selv over appen.
sh('settings put secure show_ime_with_hard_keyboard 0; settings put global hide_error_dialogs 1; settings put global window_animation_scale 0; settings put global transition_animation_scale 0; settings put global animator_duration_scale 0; settings put secure immersive_mode_confirmations confirmed; svc power stayon true; wm dismiss-keyguard');
try { adb('uninstall', P); } catch { /* ikke installert */ }
const nett = av => sh(`settings put global airplane_mode_on ${av ? 1 : 0}; am broadcast -a android.intent.action.AIRPLANE_MODE --ez state ${av} >/dev/null 2>&1; svc wifi ${av ? 'disable' : 'enable'}; svc data ${av ? 'disable' : 'enable'}`);
nett(false); // en avbrutt kjøring kan ha etterlatt flymodus
adb('logcat', '-c');

ok('ren installasjon', /Success/.test(adb('install', ett)));
apne(); ok('velkomsten vises', await ser('Velkommen til Hugin', 90), tekster().slice(0, 20)); bilde('1-velkommen');

// ── Innlogging mot ekte Skjold OS ──
const domene = async () => { await trykk('Andre innloggingsvalg'); await trykk('Bytt domene'); await ser('Fortsett'); };
await domene(); await skriv('http://eksempel.no', 'Fortsett');
ok('ugyldig domene avvises', await ser('Skriv et gyldig domene uten sti.'), tekster()); await trykk('Tøm feltet');
await skriv(OS, 'Fortsett');
let x = await ser('Godkjenn i Skjold', 40); ok('Skjold OS gir kode', x, tekster()); bilde('2-kode');
const kode = x?.match(/text="(\d{3}) (\d{3})"/)?.slice(1).join('') || '';
await trykk('Kopier koden og fortsett');
const ref = await skjold.ref();
const nettleser = await til(() => !fremme() && sh('dumpsys window | grep mCurrentFocus'), 30);
ok('nettleseren åpnes for godkjenning', ref && nettleser, [ref.length, nettleser]); bilde('2b-nettleser');
const feilKode = await skjold.godkjenn(ref, kode === '000000' ? '111111' : '000000'), riktig = await skjold.godkjenn(ref, kode);
ok('Skjold OS avviser feil kode og godtar riktig', feilKode === 403 && riktig === 200, [feilKode, riktig]);
await vent(5000 * T); if (!fremme()) sh('input keyevent 4'); await vent(1000 * T); if (!fremme()) apne();
ok('innlogget etter godkjenningen', await ser('Hva vil du lese om?', 60), tekster().slice(0, 20)); bilde('3-innlogget');
ok('nøkkelen er kryptert på enheten', /name="session"/.test(okt()) && !/skm_/.test(okt()));
await trykk('Lukk');

// ── OPML, RSS, fulltekst, bokmerke og lesing uten nett ──
ok('hjemmesiden', await ser(/^(I dag|Oppdag kilder|Legg til kilder)$/, 60), tekster().slice(0, 30)); bilde('4-hjem');
// Prøvebildet er grønt.
const gront = () => { const b = execFileSync('adb', ['exec-out', 'screencap'], { maxBuffer: 5e7 }), w = b.readUInt32LE(0), h = b.readUInt32LE(4), o = b.length - w * h * 4; let n = 0; for (let i = o; i < o + w * (h >> 2) * 4; i += 4) if (Math.abs(b[i] - 20) < 14 && Math.abs(b[i + 1] - 130) < 14 && Math.abs(b[i + 2] - 90) < 14) n++; return n > 200; };
ok('profilbildet vises', await til(gront, 60));
writeFileSync(ut + '/prove.opml', opml); adb('push', ut + '/prove.opml', '/sdcard/Download/prove.opml');
sh('am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE -d file:///sdcard/Download/prove.opml');
await trykk('Kilder'); await trykk(/^\s*Oppdag$/); await trykk('Importer OPML'); await trykk('Velg OPML-fil');
let valgt = await trykk('prove.opml', 8);
if (!valgt) { await trykk('Show roots'); await trykk('Downloads'); valgt = await trykk('prove.opml', 30); }
// Menyen i filvelgeren kan ligge over filen en stund etter valget.
for (let i = 0; valgt && i < 4; i++) { await vent(3000 * T); if (fremme()) break; await trykk('prove.opml', 5); }
 ok('filvelgeren viser OPML-filen', valgt, tekster().slice(0, 40));
ok('importen viser kilden', await ser('Importer 1', 40), tekster().slice(0, 30)); await trykk('Importer 1');
ok('kilden og mappen er lagret', await til(() => /Avisa/.test(lager()) && /9443\/rss/.test(lager())), lager().slice(0, 500)); bilde('5-kilder');
stopp(); apne(); ok('sakene vises', await ser(/Avisa sak 1/, 90), tekster().slice(0, 40)); bilde('6-saker');
ok('bokmerke', await trykk(/^(Lagre|Lagre artikkel|Bokmerke|Lagre sak|Lagre saken)$/) && await til(() => /name="saved"[\s\S]*sak\/\d/.test(lager())), tekster().slice(0, 40));
await trykk(/Avisa sak 2/); ok('fulltekst hentes', await ser(/Fulltekst nummer 2/, 60), tekster().slice(0, 40)); bilde('7-artikkel');
let spurt = await styr('/spurt'); ok('kilden får aldri innloggingsnøkkelen', spurt.length > 2 && !spurt.some(s => s.includes('NØKKEL')), spurt);
ok('uten Gemini Nano gis et merket utdrag', await trykk(/Oppsummer/) && await ser(/[Tt]ekstutdrag|TextRank|utdrag/, 40), tekster().slice(0, 40)); bilde('8-sammendrag');
nett(true); await vent(2000); await styr('/nullstill'); stopp(); await vent(2000); apne();
ok('sakene ligger der uten nett', await ser(/Avisa sak 1/, 60)); await trykk(/Avisa sak 2/); ok('fullteksten ligger der uten nett', await ser(/Fulltekst nummer 2/, 40), tekster().slice(0, 40));
spurt = await styr('/spurt'); ok('kildene ble ikke spurt uten nett', !spurt.length, spurt); nett(false); await vent(8000 * T);

// ── Oppgradering ──
const for_ = [lager(), okt()]; stopp();
ok('oppgradering over eldre bygg', /Success/.test(adb('install', '-r', to))); apne(); await ser(/Avisa sak 1/, 90);
const verdi = (s, n) => s.match(new RegExp(`name="${n}"[\\s\\S]*?(</set>|</string>|/>)`))?.[0];
ok('kilder, bokmerker og innlogging er bevart', ['sources', 'saved'].every(n => verdi(for_[0], n) && verdi(for_[0], n) === verdi(lager(), n)) && verdi(okt(), 'session') === verdi(for_[1], 'session'));
let nedgradert = ''; try { nedgradert = adb('install', '-r', ett); } catch (e) { nedgradert = String(e.stderr || e.stdout); } ok('eldre bygg kan ikke legges over', !/Success/.test(nedgradert), nedgradert);

// ── Samme konto på PC-en ──
const paKonto = f => til(async () => { const k = await skjold.pc(); return k.data && f(k.data) && k; }, 60);
let k = await paKonto(d => d.saved.length === 1 && d.items.some(x => d.saved.includes(x.id) && /sak\/\d/.test(x.link)) && d.feeds.some(f => /9443\/rss/.test(f.url)));
ok('saken og kilden fra før oppgraderingen finnes på kontoen', k, await skjold.pc()); const forst = k?.data.saved[0];
const PC = { id: 'r987654321', source: 'Avisa', title: 'Lagret på PC-en', body: 'Oppdiktet.', cat: 'RSS', feed: k?.data.feeds[0].feed, link: `https://${VERT}:9443/sak/9`, age: '24. des.' };
ok('PC-en lagrer en sak', k && await skjold.pc({ version: k.version, data: { ...k.data, saved: [PC.id, ...k.data.saved], items: [PC, ...k.data.items], shelves: ['Helg'], filed: { [PC.id]: 'Helg' } } }));
await trykk('Lagret'); ok('saken fra PC-en dukker opp under Lagret på telefonen', await ser(/Lagret på PC-en/, 100), tekster().slice(0, 40)); ok('samlingen følger med', await ser(/^Helg/, 20), tekster().slice(0, 40)); bilde('8b-lagret');
k = await skjold.pc(); await skjold.pc({ version: k.version, data: { ...k.data, saved: [forst], items: k.data.items.filter(x => x.id === forst), filed: {} } });
ok('sak fjernet på PC-en forsvinner fra Lagret', await til(() => !/sak\/9/.test(lager()), 100) && /sak\/\d/.test(lager()), lager().slice(0, 900));
stopp(); apne(); await ser(/Avisa sak 1/, 90);

// ── Skjermer: telefon, lukket og åpen Fold, nettbrett ──
for (const [n, st, d] of [['fold-lukket', '720x1680', 280], ['fold-apen', '1312x1456', 280], ['nettbrett', '1280x800', 160]]) {
  sh(`wm size ${st}; wm density ${d}`); await vent(4000 * T); apne(); const s = await ser(/Avisa sak 1/, 60);
  const [b] = st.split('x').map(Number), utenfor = [...(s || '').matchAll(/text="[^"]+"[^>]*bounds="\[(-?\d+),\d+\]\[(\d+),\d+\]"/g)].filter(k => +k[1] < 0 || +k[2] > Math.max(b, 2520));
  ok(n + ': sakene vises, ingenting utenfor', s && !utenfor.length, utenfor.map(u => u[0]).slice(0, 3)); bilde('9-' + n);
}
sh('wm size reset; wm density reset'); await vent(3000 * T);

// ── Widget, tilbakekalling og utlogging ──
ok('widgeten er registrert', /NewsWidget/.test(sh('dumpsys appwidget')));
const inne = await skjold.okter();
apne(); ok('innstillingene viser Skjold-profilen', await trykk('Profil og innstillinger') && await ser('Skjold-profil', 30), tekster().slice(0, 40)); await trykk('Skjold-profil'); bilde('10-profil');
ok('logg ut', await trykk('Logg ut') && await til(() => !/name="session"/.test(okt())), tekster().slice(0, 30)); bilde('11-utlogget');
const igjen = await skjold.okter(); ok('tilgangen er trukket tilbake i Skjold OS', igjen === inne - 1, [inne, igjen]);
ok('kildene ligger igjen etter utlogging', /9443\/rss/.test(lager()));
await trykk('Logg inn med Skjold'); ok('«Logg inn med Skjold» spør alltid om domenet', await ser('Finn ditt Skjold') && await ser('Fortsett'), tekster()); bilde('12-domene');
ok('ingen krasj', !/FATAL EXCEPTION[\s\S]{0,300}no\.skjold\.hugin/.test(adb('logcat', '-b', 'crash', '-d')), adb('logcat', '-b', 'crash', '-d').slice(0, 900));
console.log('feil', feil); process.exit(feil ? 1 : 0);
