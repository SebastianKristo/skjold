// Falsk ssh for testene: kjører kommandoen her, slik sshd ville gjort. Med en tvungen kommando (fila i
// FALSK_SSH_TVUNGET) settes SSH_ORIGINAL_COMMAND og den tvungne kommandoen kjøres i stedet, akkurat som command=… i
// authorized_keys. Brukes av rsync (-e ssh …) og av serveren (ssh i PATH).
'use strict';
const fs = require('fs'), path = require('path');

function falskSsh(dir) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'ssh'), `#!/bin/bash
while [ $# -gt 0 ]; do case "$1" in -i|-p|-o|-c|-l|-F|-E|-S) shift 2;; -*) shift;; *) break;; esac; done
shift
cmd="$*"
[ -n "$FALSK_SSH_LOGG" ] && printf '%s\\n' "$cmd" >> "$FALSK_SSH_LOGG"
if [ -n "$FALSK_SSH_TVUNGET" ] && [ -f "$FALSK_SSH_TVUNGET" ]; then export SSH_ORIGINAL_COMMAND="$cmd"; exec bash -c "$(cat "$FALSK_SSH_TVUNGET")"; fi
exec bash -c "$cmd"
`, { mode: 0o755 });
  return dir;
}

// Kommandoen fra en authorized_keys-linje, slik sshd leser den (\\" blir ").
function tvungenKommando(linje) {
  // Samme som opt_dequote i OpenSSH (auth-options.c): bare \" er en escape, og første " uten \ foran avslutter.
  const i = linje.indexOf('command="'); if (i < 0) throw new Error('ingen command=');
  let s = i + 9, ut = '';
  while (s < linje.length && linje[s] !== '"') { if (linje[s] === '\\' && linje[s + 1] === '"') s++; ut += linje[s++] }
  if (linje[s] !== '"') throw new Error('command= mangler slutt');
  return ut;
}

module.exports = { falskSsh, tvungenKommando };
