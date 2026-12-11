#!/usr/bin/env bash
# Henter siste versjon fra de gamle repoene inn i samle-repoet (bare under overgangen, trinn 1 i docs/MIGRERING.md).
#
#   bash scripts/hent-fra-gamle-repoer.sh          # begge
#   bash scripts/hent-fra-gamle-repoer.sh musikk   # bare skjold-klang → musikk/
#   bash scripts/hent-fra-gamle-repoer.sh skriv    # bare latex-editor → skriv/
#   bash scripts/hent-fra-gamle-repoer.sh notat    # bare notat-program → notat/
#   bash scripts/hent-fra-gamle-repoer.sh lab      # bare torskenes-verden → lab/ (Skjoldlab og Skjold Kalender)
#
# Skjold Media (media/), Skjold Bilder (bilder/) og Skjold Backup (backup/, tidligere hytte/) har skjold som kilde og hentes ikke.
# Skjold Stack (stack/) hentes ikke lenger: skjold er nå kilden, og glass-dash brukes ikke.
# pult-forsterker havner på toppnivå (pi/, skjold/, docs/ …) og skjold-klang i musikk/. Det som bare finnes her
# (install/, scripts/, CLAUDE.md, CONTRIBUTING.md, .github/workflows/sjekk.yml, docs/MIGRERING.md) røres ikke, og heller ikke
# produktene som bare finnes her (bilder/, drive/, backup/).
# Arbeidsflytene fra de gamle repoene legges i .github/workflows-venter/. Etterpå: se over `git status` og commit.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
HVA="${1:-begge}"
TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
EGNE=(install scripts CLAUDE.md CONTRIBUTING.md docs/MIGRERING.md docs/produkter .github/workflows/sjekk.yml README.md)

if [ "$HVA" = begge ] || [ "$HVA" = core ]; then
  echo "== pult-forsterker"
  git clone -q --depth 1 https://github.com/SebastianKristo/pult-forsterker.git "$TMP/pf"
  echo "pult-forsterker $(git -C "$TMP/pf" rev-parse --short HEAD)"
  # fjern det gamle (unntatt våre egne filer og musikk/), og legg inn det nye
  for f in "$TMP"/pf/* "$TMP"/pf/.gitignore; do
    n=$(basename "$f")
    case " ${EGNE[*]} musikk skriv notat stack media bilder drive backup hytte " in *" $n "*) continue ;; esac
    rm -rf "./$n"; cp -a "$f" "./$n"
  done
  git checkout -- docs/MIGRERING.md docs/produkter 2>/dev/null || true   # våre egne, ligger i docs/ som ble byttet ut
  for w in "$TMP"/pf/.github/workflows/*.yml; do cp "$w" ".github/workflows-venter/$(basename "$w")"; done
  echo "README.md er ikke overskrevet – flett inn endringer fra pult-forsterker for hånd ved behov."
fi

if [ "$HVA" = begge ] || [ "$HVA" = musikk ]; then
  echo "== skjold-klang"
  git clone -q --depth 1 https://github.com/SebastianKristo/skjold-klang.git "$TMP/kl"
  echo "skjold-klang $(git -C "$TMP/kl" rev-parse --short HEAD)"
  rm -rf musikk && mkdir musikk
  (cd "$TMP/kl" && git archive HEAD) | tar -x -C musikk
  for w in musikk/.github/workflows/*.yml; do
    [ -f "$w" ] || continue
    echo "Merk: $(basename "$w") er ny/endret i skjold-klang – oppdater .github/workflows-venter/musikk-$(basename "$w") for hånd (stier under musikk/)."
  done
  rm -rf musikk/.github
fi
hent() {   # hent <repo> <mappe> <gren>
  echo "== $1"
  git clone -q --depth 1 -b "$3" "https://github.com/SebastianKristo/$1.git" "$TMP/$2"
  echo "$1 $(git -C "$TMP/$2" rev-parse --short HEAD)"
  rm -rf "$2" && mkdir "$2"
  (cd "$TMP/$2" && git archive HEAD) | tar -x -C "$2"
  for w in "$2"/.github/workflows/*.yml; do [ -f "$w" ] && echo "Merk: oppdater .github/workflows-venter/$2-$(basename "$w") for hånd (stier under $2/)."; done
  rm -rf "$2/.github"
  # Ikke med hit: designskissene (mange store skjermbilder). De blir liggende i det gamle repoet.
  if [ "$2" = lab ]; then rm -rf lab/design_handoff_homelab; fi
}
if [ "$HVA" = begge ] || [ "$HVA" = alle ] || [ "$HVA" = skriv ]; then hent latex-editor skriv main; fi
if [ "$HVA" = begge ] || [ "$HVA" = alle ] || [ "$HVA" = notat ]; then hent notat-program notat claude/great-heisenberg-06gg9m; fi
if [ "$HVA" = begge ] || [ "$HVA" = alle ] || [ "$HVA" = lab ]; then hent torskenes-verden lab main; fi
git status --short | head -40
