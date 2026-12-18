#!/usr/bin/env bash
# Henter siste versjon fra de gamle repoene inn i samle-repoet (bare under overgangen, trinn 1 i docs/MIGRERING.md).
#
#   bash scripts/hent-fra-gamle-repoer.sh          # begge
#
# Skjold Skriv (skriv/) hentes ikke lenger: skjold er kilden fra 12.12.2026, og latex-editor endres ikke. skriv/ har endringer
# som ikke finnes i latex-editor, så en henting derfra ville slettet dem.
# Skjold Media (media/), Skjold Bilder (bilder/) og Skjold Backup (backup/, tidligere hytte/) har skjold som kilde og hentes ikke.
# Skjold Notat (notat/) hentes ikke lenger: skjold er kilden fra 12.12.2026, og notat-program endres ikke.
# Skjold-hjem / Skjold Cloud (skjold/sky og skjold/app) hentes ikke lenger: skjold er kilden fra 13.12.2026, og Workeren
# rulles ut herfra (.github/workflows/sky.yml). Utrullingen i pult-forsterker er slått av.
# Skjold Stack (stack/) hentes ikke lenger: skjold er nå kilden, og glass-dash brukes ikke.
# Skjoldlab og Skjold Kalender (lab/) hentes ikke lenger: skjold er kilden fra 11.12.2026, og torskenes-verden endres ikke.
# Skjold Musikk (musikk/) hentes ikke lenger: skjold er kilden fra 11.12.2026, og skjold-klang endres ikke. musikk/ har endringer
# som ikke finnes i skjold-klang, så en henting derfra ville slettet dem.
# pult-forsterker havner på toppnivå (pi/, skjold/, docs/ …). Det som bare finnes her
# (install/, scripts/, CLAUDE.md, CONTRIBUTING.md, .github/workflows/sjekk.yml, docs/MIGRERING.md) røres ikke, og heller ikke
# produktene som bare finnes her (bilder/, drive/, backup/, lab/, musikk/).
# Arbeidsflytene fra de gamle repoene legges i .github/workflows-venter/. Etterpå: se over `git status` og commit.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
HVA="${1:-begge}"
if [ "$HVA" = begge ] || [ "$HVA" = core ]; then
  echo "Skjold er nå kilden. Import fra pult-forsterker kan overskrive endringer. Se docs/MIGRERING.md." >&2
  exit 2
fi
TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
EGNE=(install scripts CLAUDE.md CONTRIBUTING.md docs/MIGRERING.md docs/produkter .github/workflows/sjekk.yml README.md)

if [ "$HVA" = begge ] || [ "$HVA" = core ]; then
  echo "== pult-forsterker"
  git clone -q --depth 1 https://github.com/SebastianKristo/pult-forsterker.git "$TMP/pf"
  echo "pult-forsterker $(git -C "$TMP/pf" rev-parse --short HEAD)"
  # fjern det gamle (unntatt våre egne filer og musikk/), og legg inn det nye
  for f in "$TMP"/pf/* "$TMP"/pf/.gitignore; do
    n=$(basename "$f")
    case " ${EGNE[*]} musikk skriv notat stack media bilder drive backup hytte lab " in *" $n "*) continue ;; esac
    rm -rf "./$n"; cp -a "$f" "./$n"
  done
  git checkout -- docs/MIGRERING.md docs/produkter 2>/dev/null || true   # våre egne, ligger i docs/ som ble byttet ut
  # skjold/sky og skjold/app har skjold som kilde: legg tilbake vår versjon og fjern filer som bare finnes i pult-forsterker
  git checkout -- skjold/sky skjold/app && git clean -fdq -- skjold/sky skjold/app
  for w in "$TMP"/pf/.github/workflows/*.yml; do
    [ "$(basename "$w")" = sky.yml ] && continue   # ligger i .github/workflows/ her
    cp "$w" ".github/workflows-venter/$(basename "$w")"
  done
  echo "README.md er ikke overskrevet – flett inn endringer fra pult-forsterker for hånd ved behov."
fi

hent() {   # hent <repo> <mappe> <gren>
  echo "== $1"
  git clone -q --depth 1 -b "$3" "https://github.com/SebastianKristo/$1.git" "$TMP/$2"
  echo "$1 $(git -C "$TMP/$2" rev-parse --short HEAD)"
  rm -rf "$2" && mkdir "$2"
  (cd "$TMP/$2" && git archive HEAD) | tar -x -C "$2"
  for w in "$2"/.github/workflows/*.yml; do [ -f "$w" ] && echo "Merk: oppdater .github/workflows-venter/$2-$(basename "$w") for hånd (stier under $2/)."; done
  rm -rf "$2/.github"
}
if [ "$HVA" = skriv ]; then echo "Skjold Skriv hentes ikke lenger: skjold er kilden (se docs/MIGRERING.md)." >&2; exit 2; fi
git status --short | head -40
