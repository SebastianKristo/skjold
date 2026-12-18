"""Skjold Touch: «Lydutgang» velger DAC-kortet, Pi-ens 3,5 mm eller Auto."""


def _d(monkeypatch, kort, tout):
    import ki_amp_daemon as d
    monkeypatch.setenv("KI_AMP_PRODUCT", "touch")
    monkeypatch.setattr(d, "BOARD", "node")
    monkeypatch.setattr(d, "DSP_PLAYBACK", "hw:sndrpihifiberry")
    monkeypatch.setattr(d, "alsa_card_exists", lambda dev: any(k in dev for k in kort))
    monkeypatch.setattr(d, "state", {"settings": {"tOut": tout}})
    return d


def test_auto_bruker_dac_nar_det_finnes(monkeypatch):
    d = _d(monkeypatch, ["sndrpihifiberry", "Headphones"], 2)
    assert d.node_output() is None   # installasjonens utgang (DAC-kortet)


def test_auto_uten_dac_bruker_pi_jack(monkeypatch):
    d = _d(monkeypatch, ["Headphones"], 2)
    assert d.node_output() == ("plughw:Headphones", "S16LE")


def test_valgt_pi_jack(monkeypatch):
    d = _d(monkeypatch, ["sndrpihifiberry", "Headphones"], 1)
    assert d.dsp_playback() == "plughw:Headphones" and d.dsp_format() == "S16LE"


def test_valgt_dac(monkeypatch):
    d = _d(monkeypatch, ["sndrpihifiberry", "Headphones"], 0)
    assert d.dsp_playback() == "hw:sndrpihifiberry"
