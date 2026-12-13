# Oppsett for dmgbuild (https://github.com/dmgbuild/dmgbuild): Skjold-vinduet i en .dmg uten å styre Finder.
# Brukes av lag-dmg.sh. Målene står i oppsett.json (lages av lag-dmg-bakgrunner.mjs fra dmg.mjs).
#   -D app=<sti til .app>  -D bakgrunn=<.tiff>  -D oppsett=<oppsett.json>  [-D volikon=<.icns>]  [-D lesmeg=<fil>]
import json
import os.path

_o = json.load(open(defines["oppsett"], encoding="utf-8"))
_app = defines["app"]
_navn = os.path.basename(_app)

format = "UDZO"
files = [_app]
symlinks = {"Programmer": "/Applications"}
hide_extensions = [_navn]
background = defines["bakgrunn"]
icon = defines.get("volikon") or None
default_view = "icon-view"
show_status_bar = False
show_tab_view = False
show_toolbar = False
show_pathbar = False
show_sidebar = False
window_rect = ((200, 120), (_o["bredde"], _o["hoyde"]))
icon_size = _o["ikon"]
text_size = _o["tekst"]
icon_locations = {
    _navn: (_o["app"]["x"], _o["app"]["y"]),
    "Programmer": (_o["programmer"]["x"], _o["programmer"]["y"]),
}
# En LES MEG-fil (f.eks. hva appen bygger på) øverst til høyre
if defines.get("lesmeg"):
    files.append(defines["lesmeg"])
    icon_locations[os.path.basename(defines["lesmeg"])] = (_o["lesmeg"]["x"], _o["lesmeg"]["y"])
