#!/usr/bin/env bash
# Oppdaterer Skjold Musikk på Proxmox: henter fra GitHub og bygger Docker-containeren på nytt.
# Virker både i skjold (mappa musikk/, bare endringer der telles) og i en eldre klone av skjold-klang.
# Startes av systemd (skjold-klang-update.path/.timer) når appen ber om det, eller hver 6. time for å se etter nytt.
# Appen og serveren snakker med dette skriptet gjennom filer i data/updater/:
#   check.request / update.request  ← serveren legger dem der
#   status.json                     → skriptet skriver hvordan det går
#   update.log                      → siste oppdatering i sin helhet
set -uo pipefail

DIR="${KLANG_DIR:-$(cd "$(dirname "$0")/.." && pwd)}"
U="$DIR/data/updater"
COMPOSE_FILE="${KLANG_COMPOSE_FILE:-docker-compose.proxmox.yml}"
mkdir -p "$U"
exec 9>"$U/.lock"
flock -n 9 || exit 0   # en oppdatering kjører allerede
cd "$DIR" || exit 1

esc() { sed -e 's/\\/\\\\/g' -e 's/"/\\"/g' -e 's/\t/ /g' | tr -d '\r\n'; }
now() { date -u +%Y-%m-%dT%H:%M:%SZ; }

BRANCH="$(git rev-parse --abbrev-ref HEAD 2>/dev/null || echo main)"
STATE="idle"; ERROR=""; STARTED=""; FINISHED=""

write_status() {
  local cur_hash cur_date cur_subj behind commits
  cur_hash="$(git rev-parse --short HEAD 2>/dev/null)"
  cur_date="$(git log -1 --format=%cI 2>/dev/null)"
  cur_subj="$(git log -1 --format=%s 2>/dev/null | esc)"
  # «-- .»: bare endringer i denne mappa (musikk/ i skjold, hele repoet i skjold-klang).
  behind="$(git rev-list --count "HEAD..origin/$BRANCH" -- . 2>/dev/null || echo 0)"
  commits=""
  while IFS=$'\t' read -r h d s; do
    [ -z "$h" ] && continue
    s="$(printf '%s' "$s" | esc)"
    commits="${commits}${commits:+,}{\"hash\":\"$h\",\"date\":\"$d\",\"subject\":\"$s\"}"
  done < <(git log --format='%h%x09%cI%x09%s' -n 30 "HEAD..origin/$BRANCH" -- . 2>/dev/null)
  # Det som allerede er installert (endringsloggen bakover).
  history=""
  while IFS=$'\t' read -r h d s; do
    [ -z "$h" ] && continue
    s="$(printf '%s' "$s" | esc)"
    history="${history}${history:+,}{\"hash\":\"$h\",\"date\":\"$d\",\"subject\":\"$s\"}"
  done < <(git log --format='%h%x09%cI%x09%s' -n 25 HEAD -- . 2>/dev/null)
  cat > "$U/status.json.tmp" <<JSON
{"state":"$STATE","error":"$(printf '%s' "$ERROR" | esc)","startedAt":"$STARTED","finishedAt":"$FINISHED","checkedAt":"$(now)","branch":"$BRANCH","current":{"hash":"$cur_hash","date":"$cur_date","subject":"$cur_subj"},"behind":$behind,"commits":[$commits],"history":[$history]}
JSON
  mv "$U/status.json.tmp" "$U/status.json"
  chmod 644 "$U/status.json"
}

fetch() {
  if ! GIT_SSH_COMMAND="ssh -o BatchMode=yes" GIT_TERMINAL_PROMPT=0 git fetch --quiet origin "$BRANCH" 2>"$U/fetch.err"; then
    ERROR="Fikk ikke hentet fra GitHub: $(tail -n 2 "$U/fetch.err" | tr '\n' ' ')"
    return 1
  fi
}

MODE="check"
[ -e "$U/update.request" ] && MODE="update"
rm -f "$U/check.request" "$U/update.request"

if [ "$MODE" = "check" ]; then
  STATE="checking"; write_status
  if fetch; then STATE="idle"; else STATE="failed"; fi
  FINISHED="$(now)"; write_status
  exit 0
fi

# ---- Oppdater ----
STARTED="$(now)"; STATE="updating"; write_status
{
  echo "== Oppdatering startet $(date) =="
  echo "-- git pull"
} > "$U/update.log"
if ! fetch || ! GIT_SSH_COMMAND="ssh -o BatchMode=yes" GIT_TERMINAL_PROMPT=0 git pull --ff-only origin "$BRANCH" >>"$U/update.log" 2>&1; then
  [ -z "$ERROR" ] && ERROR="git pull feilet (se update.log)"
  STATE="failed"; FINISHED="$(now)"; write_status; exit 1
fi
STATE="building"; write_status
echo "-- docker compose up -d --build" >> "$U/update.log"
if docker compose -f "$COMPOSE_FILE" up -d --build >>"$U/update.log" 2>&1; then
  STATE="done"; ERROR=""
else
  STATE="failed"; ERROR="Byggingen feilet: $(tail -n 3 "$U/update.log" | tr '\n' ' ')"
fi
FINISHED="$(now)"
echo "== Ferdig $(date): $STATE ==" >> "$U/update.log"
chmod 644 "$U/update.log"
write_status
