#!/usr/bin/env bash
# Skjold – installer web-appen som daemonen serverer på http://<pi>:8765/. Brukes av install.sh og update.sh.
#   bash pi/install_webapp.sh
set -uo pipefail
SRC="$(cd "$(dirname "$0")" && pwd)"
# web-app (PWA) på http://<pi>:8765/ – prioritet: lokal skjold/app/dist (bygd i kildetreet) > skjold-web-*.zip fra
# siste skjold-v*-utgivelse på GitHub > den enkle pi/webapp. Hele mappa serveres på / av daemonen.
WEBAPP=/usr/local/share/ki-amp/webapp; WEB_TMP="$(mktemp -d)"; WEB_OK=0
if [ -f "$SRC/../skjold/app/dist/index.html" ]; then
  cp -r "$SRC/../skjold/app/dist/." "$WEB_TMP/" && WEB_OK=1 && echo "web-app: lokal skjold/app/dist"
else
  # Utgivelsene ligger i SebastianKristo/skjold (samle-repoet) og i pult-forsterker (reserve, til overgangen er ferdig).
  # Begge har de samme skjold-v*-utgivelsene med de samme filene. skjold prøves først.
  GH=https://github.com/SebastianKristo; REPOS="skjold pult-forsterker"
  # Står kildetreet på en skjold-v*-tag (stabil oppdatering fra appen sjekker ut nyeste tag): ta zip-en for den
  # direkte, uten GitHub-API-et (60 spørringer i timen per IP, delt av alle enhetene i huset). Samme versjon som daemonen.
  WEB_URL=""
  HEAD_TAG="$(git -c safe.directory='*' -C "$SRC/.." tag --points-at HEAD -l 'skjold-v*' --sort=-v:refname 2>/dev/null | head -n1)"
  if [ -n "$HEAD_TAG" ]; then
    for R in $REPOS; do
      U="$GH/$R/releases/download/$HEAD_TAG/skjold-web-$HEAD_TAG.zip"
      if curl -fsSIL --max-time 20 -o /dev/null "$U"; then WEB_URL="$U"; break; fi
    done
  fi
  # Ellers: spør API-et i begge repoene og ta den høyeste versjonen (aldri bakover om det ene henger etter).
  # I skjold ligger mange andre utgivelser (lab-v*, *-latest), derfor 100 per side der.
  [ -n "$WEB_URL" ] || WEB_URL="$(for R in $REPOS; do
      N=30; [ "$R" = skjold ] && N=100
      curl -fsSL --max-time 20 -H 'Accept: application/vnd.github+json' "https://api.github.com/repos/SebastianKristo/$R/releases?per_page=$N" 2>/dev/null
      echo; echo "@@SLUTT@@"
    done | python3 -c '
import json, os, sys
def ver(t):   # skjold-v0.1.14 -> (0, 1, 14): høyeste versjon vinner, uansett rekkefølgen GitHub lister i
    try: return tuple(int(x) for x in t.split("skjold-v", 1)[1].split("."))
    except Exception: return (0,)
best = None
for i, part in enumerate(sys.stdin.read().split("@@SLUTT@@")):   # første repo (skjold) vinner ved lik versjon
    try: rels = json.loads(part)
    except Exception: continue
    if not isinstance(rels, list): continue
    for r in rels:
        if r.get("draft") or (r.get("prerelease") and os.environ.get("SKJOLD_CHANNEL") != "beta") or not str(r.get("tag_name", "")).startswith("skjold-v"): continue
        for a in r.get("assets", []):
            n = a.get("name", "")
            if n.startswith("skjold-web-") and n.endswith(".zip") and a.get("state", "uploaded") == "uploaded":
                if best is None or ver(r["tag_name"]) > best[0]: best = (ver(r["tag_name"]), a["browser_download_url"])
if best: print(best[1])
' 2>/dev/null || true)"
  # Uten svar fra API-et (403: GitHub begrenser spørringer uten innlogging til 60 i timen per IP – lett å nå med flere
  # Skjold-enheter på samme nett): ta versjonen fra kildetreets git-tagger eller fra omdirigeringen på /releases/latest
  # i pult-forsterker (i skjold er «latest» en annen utgivelse), og last ned zip-en direkte fra skjold eller
  # pult-forsterker (vanlige nedlastinger har ikke den grensen). Prøv de nyeste, i tilfelle den aller nyeste
  # utgivelsen fortsatt bygges.
  if [ -z "$WEB_URL" ]; then
    TAGS="$(git -C "$SRC/.." tag -l 'skjold-v*' --sort=-v:refname 2>/dev/null | head -n 4)"
    [ -n "$TAGS" ] || TAGS="$(curl -fsSI --max-time 20 "$GH/pult-forsterker/releases/latest" 2>/dev/null | tr -d '\r' | sed -n 's#^[Ll]ocation: .*/tag/\(skjold-v[0-9.]*\)$#\1#p')"
    for T in $TAGS; do
      for R in $REPOS; do
        U="$GH/$R/releases/download/$T/skjold-web-$T.zip"
        if curl -fsSL --max-time 120 -o "$WEB_TMP/web.zip" "$U"; then WEB_URL="$U"; echo "web-app: fant $T uten GitHub-API-et ($R)"; break 2; fi
      done
    done
    rm -f "$WEB_TMP/web.zip"
  fi
  if [ -n "$WEB_URL" ] && curl -fsSL --max-time 120 -o "$WEB_TMP/web.zip" "$WEB_URL" \
     && unzip -q -o "$WEB_TMP/web.zip" -d "$WEB_TMP/x" && rm -f "$WEB_TMP/web.zip"; then
    W="$WEB_TMP/x"; [ -f "$W/index.html" ] || W="$(dirname "$(find "$WEB_TMP/x" -maxdepth 3 -name index.html | head -n1)" 2>/dev/null)"   # zip med undermappe
    if [ -n "$W" ] && [ -f "$W/index.html" ]; then mv "$W" "$WEB_TMP/app" && WEB_OK=1 && echo "web-app: $WEB_URL"; fi
  fi
  [ "$WEB_OK" = 1 ] && { rm -rf "${WEB_TMP:?}/x"; cp -r "$WEB_TMP/app/." "$WEB_TMP/" && rm -rf "$WEB_TMP/app"; }
fi
# Ikke registrer en vellykket flytting med feil webversjon.
if [ "${SKJOLD_OVERGANG:-}" = 1 ] && [ "${SKJOLD_CHANNEL:-}" != beta ]; then
  if [ "$WEB_OK" != 1 ] || [ -z "${HEAD_TAG:-}" ] || [ "${WEB_URL:-}" != "$GH/skjold/releases/download/$HEAD_TAG/skjold-web-$HEAD_TAG.zip" ]; then
    echo "Fant ikke webappen for den nye utgivelsen i skjold." >&2
    rm -rf "${WEB_TMP:?}"
    exit 1
  fi
fi
if [ "$WEB_OK" != 1 ]; then echo "web-app: ingen utgivelse – bruker pi/webapp"; rm -rf "${WEB_TMP:?}"/*; cp -r "$SRC/webapp/." "$WEB_TMP/"; fi
# versjonen som er installert (vises og sammenlignes i Innstillinger → Oppdatering)
WEB_TAG="$(printf '%s' "${WEB_URL:-}" | sed -n 's#.*/download/\(skjold-v[0-9.]*\)/.*#\1#p')"
[ "$WEB_OK" = 1 ] && [ -z "$WEB_TAG" ] && WEB_TAG="lokal"
sudo mkdir -p /usr/local/share/ki-amp && printf '%s\n' "${WEB_TAG:-}" | sudo tee /usr/local/share/ki-amp/release >/dev/null
sudo rm -rf "$WEBAPP" && sudo mkdir -p "$WEBAPP" && sudo cp -r "$WEB_TMP/." "$WEBAPP/" \
  && sudo find "$WEBAPP" -type d -exec chmod 755 {} + && sudo find "$WEBAPP" -type f -exec chmod 644 {} +
rm -rf "$WEB_TMP"
