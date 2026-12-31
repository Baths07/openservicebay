import contextlib, io, json, tempfile, threading, unittest, urllib.error, urllib.request
from pathlib import Path

import server


class ServerTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        server.DB = Path(cls.tmp.name) / "test.db"
        server.setup()
        cls.http = server.Server(("127.0.0.1", 0), server.Handler)
        server.PORT = cls.http.server_port
        threading.Thread(target=cls.http.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.http.shutdown()
        cls.http.server_close()
        cls.tmp.cleanup()

    def request(self, path, data=None, **headers):
        body = None if data is None else json.dumps(data).encode()
        r = urllib.request.Request(f"http://127.0.0.1:{server.PORT}{path}", body, {"Content-Type": "application/json", **headers})
        try:
            with urllib.request.urlopen(r, timeout=5) as y:
                return y.status, y.read().decode(errors="replace")  # images and fonts are served too
        except urllib.error.HTTPError as e:
            with e:
                return e.code, e.read().decode()

    VALID = {"segment": "SUV", "km": "20-60k", "system": "Brakes", "symptom": "Vibration", "condition": "When hot",
             "cause": "Thermal distortion of the disc", "wait_reason": "Parts", "stay_hours": 30, "labour_hours": 1.2}

    def count(self):
        with server.connect() as c:
            return c.execute("SELECT COUNT(*) FROM record").fetchone()[0]

    def test_page_opens(self):
        status, body = self.request("/")
        self.assertEqual(status, 200)
        self.assertIn("OpenServiceBay", body)

    def test_save_and_undo(self):
        before = self.count()
        status, body = self.request("/api/add", self.VALID)
        self.assertEqual((status, self.count()), (200, before + 1))
        self.request("/api/undo", json.loads(body))
        self.assertEqual(self.count(), before)

    def test_free_text_and_identity_rejected(self):
        before = self.count()
        for bad in ({"cause": "Customer called"}, {"segment": "06 ABC 123"}, {"condition": "' OR 1=1 --"}, {"plate": "06 ABC 123"}, {"note": "x"}, {"stay_hours": "nan"}, {"stay_hours": -1}, {"system": ["Brakes"]}):
            self.assertEqual(self.request("/api/add", {**self.VALID, **bad})[0], 400, bad)
        self.assertEqual(self.count(), before)

    def test_database_rejects_too(self):
        with server.connect() as c, self.assertRaises(server.sqlite3.IntegrityError):
            server.insert(c, {**self.VALID, "segment": "06 ABC 123"}, "2026-01")

    def test_no_identity_columns(self):
        with server.connect() as c:
            columns = {x["name"] for x in c.execute("PRAGMA table_info(record)")}
        self.assertEqual(columns, {"id", "month", "segment", "km", "condition", "wait_reason", "system", "symptom", "cause", "stay_hours", "labour_hours"})

    def test_small_groups_hidden(self):
        self.assertIsNone(server.round_count(4))
        self.assertEqual([server.round_count(n) for n in (5, 7, 8, 12, 13)], [5, 5, 10, 10, 15])
        r = json.loads(self.request("/api/summary", {})[1])
        self.assertTrue(all(x["n"] % 5 == 0 for a in ("cause", "segment", "wait_reason") for x in r[a]["rows"]))
        self.assertEqual(json.loads(self.request("/api/summary", {"system": "none"})[1]), {"n": None, "samples": True})

    def test_old_records_deleted(self):
        with server.connect() as c, c:
            server.insert(c, self.VALID, server.months_ago(25))
        before = self.count()
        server.setup()
        self.assertEqual(self.count(), before - 1)

    def test_guide_consistent(self):
        for s, b in server.GUIDE.items():
            for name, l in b.items():
                for n in l:
                    self.assertTrue(n["why"] and n["check"] and n["source"], (s, name))
                    self.assertLessEqual(set(n["conditions"]), set(server.CONDITION), (s, name))

    def test_only_listed_files_served(self):
        for path in server.FILES:
            self.assertEqual(self.request(path)[0], 200, path)
        for path in ("/records.db", "/../server.py", "/server.py", "/%2e%2e/server.py", "/docs/index.html"):
            self.assertEqual(self.request(path)[0], 404, path)

    def test_records_survive_guide_changes(self):
        before, backup = self.count(), server.GUIDE["Brakes"]
        new_cause = {"name": "New cause", "why": "x", "check": "x", "formula": "", "source": "x", "conditions": ["Always"]}
        try:
            server.GUIDE["Brakes"] = {**backup, "Vibration": backup["Vibration"] + [new_cause]}
            server.setup()
            self.assertEqual(self.count(), before)
            self.assertEqual(self.request("/api/add", {**self.VALID, "cause": "New cause"})[0], 200)
            server.GUIDE["Brakes"] = backup
            with self.assertRaises(SystemExit):
                server.setup()
            self.assertEqual(self.count(), before + 1)
        finally:
            server.GUIDE["Brakes"] = backup
            with server.connect() as c, c:
                c.execute("DELETE FROM record WHERE cause = 'New cause'")
            server.setup()

    def test_other_origins_refused(self):
        self.assertEqual(self.request("/api/summary", {}, Origin="http://example.com")[0], 403)
        self.assertEqual(self.request("/", Host="example.com")[0], 403)

    def test_errors_say_nothing_about_the_inside(self):
        original, window = server.summarise, io.StringIO()
        def broken(q):
            raise RuntimeError("secret detail")
        server.summarise = broken
        try:
            with contextlib.redirect_stderr(window):
                status, body = self.request("/api/summary", {})
        finally:
            server.summarise = original
        self.assertEqual(status, 500)
        self.assertNotIn("secret", body + window.getvalue())

    def test_port_is_not_shared(self):
        with self.assertRaises(OSError):
            server.Server(("127.0.0.1", server.PORT), server.Handler)

    def test_made_up_records_can_be_removed(self):
        kept = json.loads(self.request("/api/add", self.VALID)[1])["id"]
        self.assertEqual(self.request("/api/remove_samples", {})[0], 200)
        self.assertEqual(self.count(), 1)
        self.assertFalse(json.loads(self.request("/api/summary", {})[1])["samples"])
        self.request("/api/undo", {"id": kept})
        server.DB.unlink()
        server.setup()


if __name__ == "__main__":
    unittest.main()
