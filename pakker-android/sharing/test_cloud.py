from contextlib import closing
from pathlib import Path
import sqlite3
import tempfile
import unittest
from unittest.mock import patch
import server


class CloudTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        settings = patch.multiple(server, database=str(Path(folder.name)/"db"), cloud=True, preview=False)
        settings.start()
        self.addCleanup(settings.stop)
        server.setup()
        self.item = dict(id="ABC123", carrier="Posten", name="Test", created=1234,
                         title="Venter på sporing", date="Lagret", icon="package", stage=0)
    def call(self, action, who="ada", **data):
        identity=(who,who+"@example.org") if who else None
        with closing(sqlite3.connect(server.database,isolation_level=None)) as db:
            return server.request(db,action,data,"","test",identity)
    def test_storage(self):
        self.call("save",account="ada",revision=0,items=[self.item])
        self.assertEqual(self.call("library")["items"],[self.item])
        self.assertEqual(self.call("library","nora")["items"],[])
        with self.assertRaises(ValueError):self.call("save",account="ada",revision=0,items=[])
        with self.assertRaises(ValueError):self.call("save","nora",account="ada",revision=1,items=[])
        with self.assertRaises(ValueError):self.call("save",account="ada",revision=1,items=[{"id":"bad"}])
        self.call("save",account="ada",revision=1,items=[])
        self.assertEqual(self.call("library")["items"],[])
    def test_sharing(self):
        item=dict(id="ABC123",carrier="Posten",status="Lagret",demo=False)
        self.call("create",kind="app",recipient="nora@example.org",parcel=item)
        token=self.call("list","nora")["items"][0]["token"]
        self.assertEqual(self.call("list","olav")["items"],[])
        self.call("stop","nora",token=token)
        self.assertEqual(self.call("list")["items"][0]["parcel"],item)
        self.call("stop",token=token)
        self.assertEqual(self.call("list","nora")["items"],[])
        url=self.call("create",kind="link",parcel=item)["url"]
        self.assertEqual(self.call("open","",token=url.split("=")[1])["parcel"],item)
    def test_identity_required(self):
        for action in ("status","list","library","save","verify"):
            with self.assertRaises(ValueError):self.call(action,"")
        with self.assertRaises(ValueError):self.call("code",email="test@example.org")
        with patch.multiple(server,cloud=False,preview=True):
            code=self.call("code",email="ada@example.org")["testCode"]
            self.assertIn("session",self.call("verify",email="ada@example.org",code=code))


if __name__=="__main__": unittest.main()
