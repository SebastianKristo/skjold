# Skriver ut tråden som krasjet i en rapport fra macOS.
import json, sys

hode, _, kropp = open(sys.argv[1], errors="replace").read().partition("\n")
r = json.loads(kropp)
print(json.loads(hode).get("app_name"), r.get("exception"), r.get("asi"))
bilder = r.get("usedImages", [])
for t in r.get("threads", []):
    if t.get("triggered"):
        for f in t["frames"][:45]:
            b = bilder[f["imageIndex"]].get("name", "?") if f.get("imageIndex", -1) < len(bilder) else "?"
            print(" ", b, f.get("symbol", hex(f.get("imageOffset", 0))), f.get("sourceFile", ""), f.get("sourceLine", ""))
