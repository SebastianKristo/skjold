// Skjold Backup · lesetilgang på maskinene vi henter fra (bare henting, «pull only»)
//
// Hytta skal bare kunne LESE hjemme. Nøkkelen til hytta legges inn på Unraid med en tvungen kommando
// (command=…) og restrict i authorized_keys, låst til hyttas Tailscale-adresse (from=…). Den tvungne kommandoen er et
// lite sh-skript som bare slipper gjennom lesing:
//
//   : skjold-les info                       vertsnavn og versjoner (Test tilkobling)
//   : skjold-les ping                       svarer 0 (reserven sjekker at hjem lever)
//   : skjold-les liste   <sti>              filene i en mappe (find)
//   : skjold-les mapper  <sti>              undermappene (mappevelgeren)
//   : skjold-les tar     <sti>              tar-strøm av filene som kommer på stdin (NUL-delt, relative)
//   : skjold-les sjekksum <sti>             sha256 av filene som kommer på stdin (NUL-delt, relative)
//   : skjold-les varsel  <tittel> <tekst> <nivå>     Unraid-varsel
//   : skjold-les sqlite  <container> <fil>  konsistent kopi av en SQLite-database i en skjold-*-container
//   : skjold-les pgdump  <container> <bruker> <db>   pg_dump fra en skjold-*-container
//   : skjold-les docker                     Docker-versjonen (Test overtakelse)
//   rsync --server --sender …               rsync som bare sender (speil og reserve), uten -s og farlige valg
//
// Stier og tekster sendes base64-kodet, så skriptet aldri tolker tegn fra hytta som kommandoer.
//
// Kommandoene vi sender er laget slik at de også virker der nøkkelen IKKE har den tvungne kommandoen (eldre oppsett):
// «: skjold-les liste <b64>; cd '/sti' && find …». Uten den tvungne kommandoen er «:» en tom kommando, og resten kjøres
// som før. Med den leser skriptet bare de første ordene og kjører sin egen, faste kommando.
'use strict';
const VERSJON = 1;

const q = s => "'" + String(s).replace(/'/g, "'\\''") + "'";
const b64 = s => Buffer.from(String(s), 'utf8').toString('base64');
const NUL_FILTER = "grep -zvE '^/|(^|/)\\.\\.(/|$)'";
const FIND_LISTE = "find . -xdev -mindepth 1 \\( -type f -o -type d -o -type l \\) -printf '%y\\t%s\\t%T@\\t%m\\t%l\\t%P\\0'";
const FIND_MAPPER = "find . -mindepth 1 -maxdepth 1 -type d ! -name '.*' -printf '%f\\n' | sort -f";
const UNRAID_NOTIFY = '/usr/local/emhttp/webGui/scripts/notify';

// ── Kommandoene hytta sender (med reserve for nøkler uten tvungen kommando) ──
const kmd = {
  info: () => `: skjold-les info; hostname; (tar --version 2>&1 | head -1); (sha256sum --version | head -1)`,
  ping: () => `: skjold-les ping; true`,
  liste: sti => `: skjold-les liste ${b64(sti)}; cd ${q(sti)} && ${FIND_LISTE}`,
  mapper: sti => `: skjold-les mapper ${b64(sti)}; cd ${q(sti)} && ${FIND_MAPPER}`,
  tar: sti => `: skjold-les tar ${b64(sti)}; cd ${q(sti)} && ${NUL_FILTER} | tar -cf - --null --no-recursion --ignore-failed-read -T - 2>/dev/null; true`,
  sjekksum: sti => `: skjold-les sjekksum ${b64(sti)}; cd ${q(sti)} && ${NUL_FILTER} | xargs -0 -r sha256sum -- 2>/dev/null; true`,
  varsel: (tittel, tekst, nivå) => {
    const n = ['normal', 'warning', 'alert'].includes(nivå) ? nivå : 'normal';
    return `: skjold-les varsel ${b64(tittel)} ${b64(tekst)} ${n}; ${UNRAID_NOTIFY} -e ${q('Skjold Backup')} -s ${q(tittel)} -d ${q(tekst)} -i ${q(n)}`;
  },
  docker: () => `: skjold-les docker; docker version --format '{{.Server.Version}}'`,
};

// ── Skriptet i authorized_keys ──
// sqliteSh/sqliteJs: de samme skriptene som reserve.js bruker for en konsistent databasekopi i containeren.
function skript({ røtter = ['/mnt/user'], sqliteSh = '', sqliteJs = '' } = {}) {
  const R = røtter.map(r => String(r).replace(/\/+$/, '')).filter(Boolean);
  for (const r of R) if (!/^\/[\w.\/@+-]+$/.test(r) || r.split('/').includes('..')) throw new Error('Ugyldig rotmappe: ' + r);
  if (!R.length) throw new Error('Velg minst én mappe hytta kan lese');
  const linjer = [
    'set -f',
    `R=${q(R.join(' '))}`,
    `nei(){ echo "Skjold: $1. Hytta har bare lesetilgang her." >&2; exit 3; }`,
    // Base64 inn → $p. Bare base64-tegn slipper gjennom, og stien kan ikke ha .. eller . som ledd.
    `ut(){ case $1 in ''|*[!A-Za-z0-9+/=]*) nei 'ugyldig verdi';; esac; p=$(printf %s "$1" | base64 -d 2>/dev/null) || nei 'ugyldig verdi'; }`,
    `rot(){ case $1 in /*) ;; *) nei 'stien må være absolutt';; esac; case /$1/ in */../*|*/./*) nei 'ugyldig sti';; esac; for r in $R; do case $1/ in "$r"/*) return 0;; esac; done; nei "$1 er utenfor $R"; }`,
    `sti(){ ut "$1"; rot "$p"; cd "$p" 2>/dev/null || nei "fant ikke $p"; }`,
    `navn(){ case $1 in ''|*[!A-Za-z0-9_.-]*) nei 'ugyldig navn';; esac; }`,
    `beholder(){ navn "$1"; case $1 in skjold-*) ;; *) nei 'bare skjold-containere';; esac; }`,
    `c=$SSH_ORIGINAL_COMMAND`,
    `[ "$(printf %s "$c" | wc -l)" -eq 0 ] || nei 'ugyldig kommando'`,
    'set -- $c',
    // rsync: bare avsender (--sender), ingen -s (da kommer valgene utenom kommandolinja) og ingen valg som sletter
    // eller skriver filer. Stiene må ligge under røttene.
    `if [ "$1" = rsync ]; then`,
    `  r=$(printf %s "$c" | sed 's/\\\\.//g')`,
    `  case $r in *[\\;\\&\\|\\\`\\$\\<\\>\\(\\)\\{\\}\\'\\"\\!\\#\\*\\?\\[\\]\\~]*) nei 'ugyldige tegn i rsync';; esac`,
    `  eval "set -- $c"`,
    `  [ "$2" = --server ] && [ "$3" = --sender ] || nei 'rsync kan bare hente herfra'`,
    '  shift 3',
    '  for x in "$@"; do case $x in',
    '    --compress-choice=*|--compress-level=*|--checksum-choice=*|--numeric-ids|--ignore-errors|--size-only) ;;',
    `    --*) nei "rsync-valget $x er ikke tillatt";;`,
    `    -*) o=\${x%%.*}; o=\${o%e}; case $o in *s*) nei 'rsync -s er ikke tillatt';; esac;;`,
    '    .) ;;',
    '    *) rot "$x";;',
    '  esac; done',
    '  exec rsync --server --sender "$@"',
    'fi',
    // Bare ordene før første ; teller. Resten (reserven for eldre oppsett) kjøres aldri.
    'set -- ${c%%;*}',
    `[ "$1" = : ] && [ "$2" = skjold-les ] || nei 'kommandoen er ikke tillatt'`,
    'case $3 in',
    `  info) hostname; (tar --version 2>&1 | head -1); (sha256sum --version | head -1); echo 'skjold-les ${VERSJON}'; exit 0;;`,
    '  ping) exit 0;;',
    `  liste) sti "$4"; exec ${FIND_LISTE};;`,
    `  mapper) sti "$4"; ${FIND_MAPPER}; exit 0;;`,
    `  tar) sti "$4"; ${NUL_FILTER} | tar -cf - --null --no-recursion --ignore-failed-read -T - 2>/dev/null; exit 0;;`,
    `  sjekksum) sti "$4"; ${NUL_FILTER} | xargs -0 -r sha256sum -- 2>/dev/null; exit 0;;`,
    `  varsel) ut "$4"; s=$p; ut "$5"; d=$p; case $6 in normal|warning|alert) ;; *) nei 'ugyldig nivå';; esac; exec ${UNRAID_NOTIFY} -e 'Skjold Backup' -s "$s" -d "$d" -i "$6";;`,
  ];
  if (sqliteSh) linjer.push(
    `  sqlite) beholder "$4"; ut "$5"; case $p in /*) ;; *) nei 'ugyldig fil';; esac; case /$p/ in */../*) nei 'ugyldig fil';; esac; exec docker exec "$4" sh -c ${q(sqliteSh)} sh "$p" ${q(sqliteJs)};;`,
    `  pgdump) beholder "$4"; navn "$5"; navn "$6"; exec docker exec "$4" pg_dump -U "$5" -d "$6" -Fc;;`,
    `  docker) exec docker version --format '{{.Server.Version}}';;`);
  linjer.push('esac', `nei 'kommandoen er ikke tillatt'`);
  return linjer.join('\n');
}

// Skriptet på én linje til authorized_keys: linjeskift blir «; » der det trengs, og " escapes som \".
function enLinje(s) {
  // Hver linje er en hel kommando eller en del av if/case/for. Linjeskift kan byttes med mellomrom etter «then», «do»,
  // «in» og «;;», ellers med «;».
  const ut = [];
  for (const l of s.split('\n').map(x => x.trim()).filter(Boolean)) {
    const forrige = ut.length ? ut[ut.length - 1] : '';
    const åpen = /(\bthen|\bdo|\bin|;;|\{|\|\||&&)$/.test(forrige) || !forrige;
    ut.push((åpen ? '' : '; ') + l);
  }
  return ut.join(' ').replace(/ ; /g, '; ');
}

// Hele linjen: restrict, no-pty, from=<hyttas Tailscale-adresser> og command=<skriptet>, så nøkkelen.
function authorizedKeysLinje({ pubkey, fra = [], røtter, sqliteSh, sqliteJs } = {}) {
  const k = String(pubkey || '').trim();
  if (!/^ssh-(ed25519|rsa) [A-Za-z0-9+/=]+( [^\n"]*)?$/.test(k)) throw new Error('Mangler SSH-nøkkelen til Skjold Backup');
  const ip = [...new Set((fra || []).map(String).filter(x => /^[0-9a-fA-F.:/]+$/.test(x)))];
  const cmd = enLinje(skript({ røtter, sqliteSh, sqliteJs }));
  const opts = ['restrict', 'no-pty'];
  if (ip.length) opts.push(`from="${ip.join(',')}"`);
  opts.push(`command="${cmd.replace(/"/g, '\\"')}"`);
  return `${opts.join(',')} ${k}`;
}

// Er svaret fra noden en avvisning fra den tvungne kommandoen?
const avvist = msg => /Hytta har bare lesetilgang her/.test(String(msg || ''));

module.exports = { VERSJON, kmd, skript, enLinje, authorizedKeysLinje, avvist, b64, q };
