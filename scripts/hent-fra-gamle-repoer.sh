#!/usr/bin/env bash
# Henter siste versjon fra de gamle repoene inn i samle-repoet (bare under overgangen, trinn 1 i docs/MIGRERING.md).
#
#   bash scripts/hent-fra-gamle-repoer.sh          # begge
#   bash scripts/hent-fra-gamle-repoer.sh musikk   # bare skjold-klang → musikk/
#
# pult-forsterker havner på toppnivå (pi/, skjold/, docs/ …) og skjold-klang i musikk/. Det som bare finnes her
# (install/, scripts/, CLAUDE.md, CONTRIBUTING.md, .github/workflows/sjekk.yml, docs/MIGRERING.md) røres ikke.
# Arbeidsflytene fra de gamle repoene legges i .github/workflows-venter/. Etterpå: se over `git status` og commit.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
HVA="${1:-begge}"
TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
EGNE=(install scripts CLAUDE.md CONTRIBUTING.md docs/MIGRERING.md .github/workflows/sjekk.yml README.md)

if [ "$HVA" = begge ] || [ "$HVA" = core ]; then
  echo "== pult-forsterker"
  git clone -q --depth 1 https://github.com/SebastianKristo/pult-forsterker.git "$TMP/pf"
  echo "pult-forsterker $(git -C "$TMP/pf" rev-parse --short HEAD)"
  # fjern det gamle (unntatt våre egne filer og musikk/), og legg inn det nye
  for f in "$TMP"/pf/* "$TMP"/pf/.gitignore; do
    n=$(basename "$f")
    case " ${EGNE[*]} musikk " in *" $n "*) continue ;; esac
    rm -rf "./$n"; cp -a "$f" "./$n"
  done
  git checkout -- docs/MIGRERING.md 2>/dev/null || true   # vår egen, ligger i docs/ som ble byttet ut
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
git status --short | head -40
