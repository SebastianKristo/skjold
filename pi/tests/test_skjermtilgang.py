"""Tilgang for S1 etter overgangen fra pult-forsterker. Ingen sudo i testene."""
from pathlib import Path
import subprocess

PI = Path(__file__).resolve().parents[1]


def sjekk(tmp_path, navn="skjold-src-3b5wt1yl", modus="0:700", feil=False):
    rot = tmp_path / navn
    (rot / "pi/tools").mkdir(parents=True, exist_ok=True)
    (rot / "pi/skjold-kilde").touch()
    skript = rot / "pi/tools/skjermtilgang.sh"
    skript.write_text((PI / "tools/skjermtilgang.sh").read_text().replace("/opt/skjold/", str(tmp_path) + "/"))
    # Simuler Linux-bruker, stat og ACL i en isolert mappe, også på Mac.
    ramme = """
    runuser() {
      [ "$2" = skjold ] && [ -f "$rot/tilgang" ] && [ "$FEIL" = 0 ] || return 1
      shift 3
      "$@"
    }
    stat() { echo "$MODUS"; }
    id() { echo 1000; }
    setfacl() {
      [ "$*" = "-m u:1000:--x $rot" ] || return 1
      echo passering >> "$rot/tilgang"
    }
    apt-get() { exit 90; }
    source "$0" skjold
    """
    (rot / "pi/skjold_ui").mkdir(exist_ok=True)
    (rot / "pi/skjold_ui/__main__.py").touch()
    return subprocess.run(["bash", "-c", ramme, str(skript)], capture_output=True, text=True,
                          env={"MODUS": modus, "FEIL": str(int(feil)), "PATH": "/usr/bin:/bin"})


def test_lukket_overgangsmappe_repareres_en_gang(tmp_path):
    for _ in range(2):
        svar = sjekk(tmp_path)
        assert svar.returncode == 0, svar.stderr
    assert (tmp_path / "skjold-src-3b5wt1yl/tilgang").read_text() == "passering\n"


def test_andre_mapper_og_eiere_beholdes(tmp_path):
    assert sjekk(tmp_path, "src").returncode == 1
    assert sjekk(tmp_path, modus="1000:700").returncode == 1
    assert not list(tmp_path.glob("*/tilgang"))


def test_stopp_hvis_programmet_fortsatt_er_utilgjengelig(tmp_path):
    svar = sjekk(tmp_path, feil=True)
    assert svar.returncode == 1
    assert "Beholder gjeldende tjeneste" in svar.stderr


def test_sjekk_for_kildebytte_og_installasjon():
    oppdater = (PI / "update.sh").read_text()
    installer = (PI / "install_skjold_ui.sh").read_text()
    assert oppdater.index("--sjekk-tilgang") < oppdater.index("tee /usr/local/share/ki-amp/src")
    assert installer.index("tools/skjermtilgang.sh") < installer.index("--sjekk-tilgang") < installer.index("> /etc/systemd/system/skjold-ui.service")
