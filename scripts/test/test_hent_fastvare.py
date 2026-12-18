import os
from pathlib import Path
import sys
from unittest.mock import patch
import unittest
import tempfile

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "skjold" / "nettside"))
import hent_fastvare as hent


class TestOvergang(unittest.TestCase):
    def test_reserve_per_fil(self):
        def les(url, raw=False):
            if raw:
                return b'{"builds":[]}' if url == "ny" else b"pdf"
            gammel = "pult-forsterker" in url
            return [{"tag_name": "skjold-v1.0.1" if gammel else "skjold-v1.0.2", "assets": [
                {"name": "lys.json", "browser_download_url": "gammel" if gammel else "ny"},
                *([{"name": "Skjold_Byggeanvisning.pdf", "browser_download_url": "pdf"}] if gammel else [])
            ]}]

        with tempfile.TemporaryDirectory() as rot, patch.dict(os.environ, REPO="SebastianKristo/skjold"), \
                patch.object(hent, "HER", rot), patch.object(hent, "get", les), \
                patch.object(hent, "PRODUKTER", [("lys", "lys.json", "manifest.json")]):
            pdf = Path(rot, "assets", "pdf")
            pdf.mkdir(parents=True)
            hent.main()
            self.assertEqual((pdf / "Skjold_Byggeanvisning.pdf").read_bytes(), b"pdf")
            self.assertTrue(Path(rot, "flasher", "lys", "manifest.json").exists())

    def test_ingen_stabil_utgivelse(self):
        with patch.dict(os.environ, REPO="SebastianKristo/skjold"), patch.object(hent, "get", return_value=[
            {"tag_name": "app-v1.0.1"}, {"tag_name": "skjold-v1.0.1", "prerelease": True}
        ]):
            with self.assertRaises(RuntimeError):
                hent.main()


if __name__ == "__main__":
    unittest.main()
