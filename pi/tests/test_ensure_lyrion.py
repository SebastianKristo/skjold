"""pi/ensure_lyrion.sh på Skjold Core (PC/Proxmox): Core har KI_AMP_BOARD=node, men sin egen Lyrion-server.
Før ble den tatt for en Node, og serveren som install_x86.sh installerte, ble slått av ved hver oppdatering."""
import os
import subprocess

HER = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def _kjør(tmp_path, env_linjer, enabled=True, annen=""):
    bin_ = tmp_path / "bin"
    bin_.mkdir()
    logg = tmp_path / "systemctl.log"
    stubs = {
        "sudo": 'exec "$@"',
        "dpkg": "exit 0",   # lyrionmusicserver er installert
        "systemctl": f'echo "$*" >> "{logg}"; case "$1" in is-enabled) exit {0 if enabled else 1} ;; esac; exit 0',
    }
    for navn, kropp in stubs.items():
        f = bin_ / navn
        f.write_text("#!/bin/sh\n" + kropp + "\n")
        f.chmod(0o755)
    envfil = tmp_path / "ki-amp.env"
    envfil.write_text("\n".join(env_linjer) + "\n")
    miljø = {"PATH": f"{bin_}:/usr/bin:/bin", "KI_AMP_ENV_FILE": str(envfil), "HOME": str(tmp_path), "KI_AMP_TEST_ANNEN": annen}
    r = subprocess.run(["bash", os.path.join(HER, "ensure_lyrion.sh")], env=miljø, capture_output=True, text=True, timeout=30)
    assert r.returncode == 0, r.stderr
    return envfil.read_text(), (logg.read_text() if logg.exists() else ""), r.stdout


def test_core_beholder_egen_lyrion(tmp_path):
    env, logg, _ = _kjør(tmp_path, ["KI_AMP_BOARD=node", "KI_AMP_PRODUCT=core", "KI_AMP_PLATFORM=x86", "KI_AMP_LMS_SERVER="])
    assert "disable" not in logg
    assert "KI_AMP_LMS_SERVER=127.0.0.1" in env


def test_core_slaar_paa_avslaatt_lyrion(tmp_path):
    _, logg, _ = _kjør(tmp_path, ["KI_AMP_BOARD=node", "KI_AMP_PRODUCT=core", "KI_AMP_PLATFORM=x86"], enabled=False)
    assert "enable --now lyrionmusicserver" in logg


def test_node_bruker_fortsatt_serveren_paa_nettet(tmp_path):
    env, logg, out = _kjør(tmp_path, ["KI_AMP_BOARD=node", "KI_AMP_LMS_SERVER="])
    assert "Node bruker en server" in out
    assert "KI_AMP_LMS_SERVER=127.0.0.1" not in env


def test_core_med_server_paa_nettet_beholder_den(tmp_path):
    """Core som allerede bruker en Lyrion på nettet (S1 med Squeezeboxene): den innebygde slås ikke på, og Core bytter ikke."""
    env, logg, out = _kjør(tmp_path, ["KI_AMP_BOARD=node", "KI_AMP_PRODUCT=core", "KI_AMP_PLATFORM=x86"], enabled=False, annen="10.68.2.113")
    assert "enable --now lyrionmusicserver" not in logg
    assert "KI_AMP_LMS_SERVER=127.0.0.1" not in env
    assert "10.68.2.113" in out
