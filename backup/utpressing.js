// Skjold Backup · vakt mot løsepengevirus
//
// Før en ny versjon lagres, sammenlignes den med forrige versjon. Ser det ut som filene er kryptert av et
// løsepengevirus, lagres IKKE versjonen som vanlig. Den legges til side («venter på godkjenning»), forrige versjon
// står urørt, eieren varsles, og jobben venter til noen har sett på det i Skjold Backup.
//
// Tegnene:
//   1. Endelser som løsepengevirus bruker (.locked, .encrypted, .crypt …)
//   2. Løsepengebrev (README/HOW_TO_DECRYPT … .txt/.html) i flere mapper
//   3. En uvanlig stor andel av filene er endret eller borte
//   4. Mange filer har fått en ekstra endelse (rapport.docx → rapport.docx.xyz)
//   5. Filer som var lesbare (lav entropi) er plutselig tilfeldige bytes (høy entropi)
//   6. Mange nye filer med en endelse som aldri har vært her før
'use strict';

const UTVIDELSER = new Set(['locked', 'lock', 'encrypted', 'enc', 'crypt', 'crypted', 'crypto', 'cry', 'cryp1', 'crypz', 'locky', 'zepto', 'odin',
  'thor', 'aesir', 'zzzzz', 'osiris', 'cerber', 'cerber2', 'cerber3', 'wncry', 'wnry', 'wcry', 'wncryt', 'ryk', 'ryuk', 'conti', 'lockbit', 'blackcat',
  'hive', 'akira', 'royal', 'basta', 'phobos', 'makop', 'stop', 'djvu', 'onion', 'ransom', 'pay', 'paym', 'xtbl', 'vvv', 'ccc', 'zzz', 'xxx', 'ttt',
  'micro', 'ecc', 'ezz', 'exx', 'r5a', 'kraken', 'darkness', 'nochance', 'encrypt', 'enc1', 'locked1', 'deadbolt', 'qlocker', 'ech0raix', 'eking',
  'crypted000007', 'kodg', 'gefest', 'wallet', 'dharma', 'arena', 'java', 'combo', 'adobe', 'bip', 'harma', 'gdcb', 'gandcrab', 'krab', 'sodinokibi']);
// Løsepengebrev: tekst- eller nettsidefiler med navn som ber deg dekryptere eller gjenopprette filene.
const NOTAT = /(^|\/)[^/]*(decrypt|ransom|restore[_ -]?(my[_ -])?files|recover[_ -]?(my[_ -])?files|how[_ -]?to[_ -]?(restore|recover|back)|files[_ -]?encrypted|your[_ -]?files)[^/]*\.(txt|html?|hta|url|rtf)$/i;
// Filtyper som vanligvis er tekst (lav entropi). Blir de tilfeldige bytes, er det et sterkt tegn.
const TEKST = new Set(['txt', 'csv', 'json', 'xml', 'html', 'htm', 'md', 'log', 'sql', 'ini', 'conf', 'cfg', 'yml', 'yaml', 'js', 'ts', 'py', 'sh',
  'svg', 'rtf', 'tex', 'eml', 'srt', 'css', 'php', 'java', 'c', 'h', 'go', 'rs', 'toml', 'vcf', 'ics', 'nfo', 'cue', 'm3u', 'lrc']);

// Vanlige filtyper (video, lyd, bilder, dokumenter, arkiver). Løsepengevirus gir filene nye, ukjente endelser,
// så at mange filer av en kjent type dukker opp (f.eks. nedlastede videoer) er ikke mistenkelig alene.
const VANLIGE = new Set(['mp4', 'm4v', 'mkv', 'mov', 'avi', 'webm', 'ts', 'm2ts', 'mpg', 'mpeg', 'wmv', 'flv', '3gp',
  'mp3', 'm4a', 'aac', 'flac', 'ogg', 'oga', 'opus', 'wav', 'aiff', 'alac', 'wma',
  'jpg', 'jpeg', 'png', 'gif', 'webp', 'avif', 'heic', 'heif', 'tif', 'tiff', 'bmp', 'dng', 'cr2', 'cr3', 'nef', 'arw', 'raf', 'orf', 'rw2',
  'pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'odt', 'ods', 'odp', 'epub', 'cbz', 'cbr',
  'zip', 'gz', 'tgz', 'bz2', 'xz', 'zst', '7z', 'rar', 'tar', 'db', 'sqlite', 'sqlite3', 'wal', 'shm', 'bak', 'tmp', 'part', 'vtt', 'ass', 'bif', 'trickplay']);

const STANDARD = { andel: 0.4, minFiler: 50, utvidelser: 3, notater: 3, omdøpt: 10, entropi: 10, nyEndelse: 20 };

const endelse = p => { const n = p.slice(p.lastIndexOf('/') + 1), i = n.lastIndexOf('.'); return i > 0 ? n.slice(i + 1).toLowerCase() : '' };
const mappe = p => p.slice(0, Math.max(0, p.lastIndexOf('/')));

// Shannon-entropi i bits per byte (0–8). Komprimert eller kryptert data ligger nær 8.
function entropi(buf) {
  if (!buf || !buf.length) return 0;
  const n = new Uint32Array(256); for (let i = 0; i < buf.length; i++) n[buf[i]]++;
  let h = 0; const L = buf.length; for (let i = 0; i < 256; i++) if (n[i]) { const p = n[i] / L; h -= p * Math.log2(p) }
  return Math.round(h * 100) / 100;
}

// forrige: Map sti → oppføring (fra forrige versjon), eller null. nye: alle oppføringene i den nye versjonen.
// endrede: filene som ble hentet på nytt (nye eller endret). Oppføringene er [sti, type, størrelse, mtime, modus, blokker, sha, entropi].
function vurder({ forrige, nye, endrede, terskler = {} }) {
  const T = { ...STANDARD, ...terskler };
  const tall = { filerFør: 0, endret: 0, borte: 0, nye: 0, utvidelser: 0, notater: 0, notatMapper: 0, omdøpt: 0, entropi: 0, nyEndelse: 0, eksempler: [] };
  const grunner = [];
  const nyeStier = new Set(nye.filter(e => e[1] === 'f').map(e => e[0]));
  const før = new Set(), endelserFør = new Set();
  if (forrige) for (const [p, e] of forrige) if (e[1] === 'f') { tall.filerFør++; før.add(p); endelserFør.add(endelse(p)) }
  const borte = new Set(); for (const p of før) if (!nyeStier.has(p)) borte.add(p);
  tall.borte = borte.size;
  const notatMapper = new Set(), nyeEndelser = new Map(), eks = (hva, p) => { if (tall.eksempler.length < 8) tall.eksempler.push(hva + ': ' + p) };
  for (const e of endrede) {
    const p = e[0], ext = endelse(p), fantes = før.has(p);
    if (fantes) tall.endret++; else tall.nye++;
    if (UTVIDELSER.has(ext)) { tall.utvidelser++; eks('endelse', p) }
    if (!fantes && NOTAT.test(p)) { tall.notater++; notatMapper.add(mappe(p)); eks('brev', p) }
    // rapport.docx.xyz der rapport.docx er borte
    if (!fantes && ext) { const uten = p.slice(0, -(ext.length + 1)); if (borte.has(uten)) { tall.omdøpt++; eks('omdøpt', p) } }
    if (forrige && !fantes && ext && !endelserFør.has(ext) && !VANLIGE.has(ext)) nyeEndelser.set(ext, (nyeEndelser.get(ext) || 0) + 1);
    // Entropi: var fila lesbar før (eller er det en teksttype), og er den nå tilfeldige bytes?
    if (fantes && e[7] != null) {
      const g = forrige.get(p), var_ = g && g[7];
      if ((var_ != null && var_ < 6 && e[7] > 7.5) || (var_ == null && TEKST.has(ext) && e[7] > 7.5)) { tall.entropi++; eks('entropi', p) }
    }
  }
  tall.notatMapper = notatMapper.size;
  const [toppEndelse, toppAntall] = [...nyeEndelser].sort((a, b) => b[1] - a[1])[0] || ['', 0];
  tall.nyEndelse = toppAntall;

  if (tall.utvidelser >= T.utvidelser) grunner.push(`${tall.utvidelser} filer har endelser som løsepengevirus bruker`);
  if (tall.notater >= T.notater || (tall.notater >= 2 && tall.notatMapper >= 2)) grunner.push(`Mulige løsepengebrev i ${tall.notatMapper} ${tall.notatMapper === 1 ? 'mappe' : 'mapper'}`);
  const berørt = tall.endret + tall.borte;
  if (tall.filerFør >= T.minFiler && berørt >= T.minFiler && berørt / tall.filerFør >= T.andel)
    grunner.push(`${Math.round(berørt / tall.filerFør * 100)} % av filene er endret eller borte (${berørt} av ${tall.filerFør})`);
  if (tall.omdøpt >= T.omdøpt || (tall.omdøpt >= 3 && tall.filerFør && tall.omdøpt / tall.filerFør >= 0.1)) grunner.push(`${tall.omdøpt} filer har fått en ny endelse`);
  if (tall.entropi >= T.entropi && tall.entropi / Math.max(1, tall.endret) >= 0.3) grunner.push(`${tall.entropi} filer som var lesbare, ser nå krypterte ut`);
  if (toppAntall >= T.nyEndelse && toppAntall / Math.max(1, endrede.length) >= 0.3) grunner.push(`${toppAntall} nye filer med endelsen .${toppEndelse}, som ikke fantes før`);
  return { mistenkelig: grunner.length > 0, grunner, tall, terskler: T };
}

module.exports = { vurder, entropi, endelse, UTVIDELSER, NOTAT, STANDARD, VANLIGE };
