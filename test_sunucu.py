import json, tempfile, threading, unittest, urllib.error, urllib.request
from http.server import ThreadingHTTPServer
from pathlib import Path

import sunucu


class ServisTesti(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.gecici = tempfile.TemporaryDirectory()
        sunucu.VT = Path(cls.gecici.name) / "test.db"
        sunucu.kur()
        cls.http = ThreadingHTTPServer(("127.0.0.1", 0), sunucu.Istek)
        sunucu.PORT = cls.http.server_port
        threading.Thread(target=cls.http.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.http.shutdown()
        cls.http.server_close()
        cls.gecici.cleanup()

    def iste(self, yol, veri=None, **baslik):
        govde = None if veri is None else json.dumps(veri).encode()
        r = urllib.request.Request(f"http://127.0.0.1:{sunucu.PORT}{yol}", govde, {"Content-Type": "application/json", **baslik})
        try:
            with urllib.request.urlopen(r, timeout=5) as y:
                return y.status, y.read().decode()
        except urllib.error.HTTPError as e:
            with e:
                return e.code, e.read().decode()

    DOGRU = {"segment": "SUV", "km": "20-60 bin", "sistem": "Fren", "belirti": "Titreme", "kosul": "Sıcakken",
             "bulgu": "Diskte ısıl bozulma", "bekleme": "Parça", "kalis": 30, "calisma": 1.2}

    def sayi(self):
        with sunucu.bagla() as c:
            return c.execute("SELECT COUNT(*) FROM kayit").fetchone()[0]

    def test_sayfa_acilir(self):
        kod, govde = self.iste("/")
        self.assertEqual(kod, 200)
        self.assertIn("Servis Hafızası", govde)

    def test_kaydet_ve_geri_al(self):
        once = self.sayi()
        kod, govde = self.iste("/api/ekle", self.DOGRU)
        self.assertEqual((kod, self.sayi()), (200, once + 1))
        self.iste("/api/geri", json.loads(govde))
        self.assertEqual(self.sayi(), once)

    def test_serbest_yazi_ve_kimlik_reddedilir(self):
        once = self.sayi()
        for bozuk in ({"bulgu": "Müşteri aradı"}, {"segment": "06 ABC 123"}, {"kosul": "' OR 1=1 --"}, {"plaka": "06 ABC 123"}, {"not": "x"}, {"kalis": "nan"}, {"kalis": -1}, {"sistem": ["Fren"]}):
            self.assertEqual(self.iste("/api/ekle", {**self.DOGRU, **bozuk})[0], 400, bozuk)
        self.assertEqual(self.sayi(), once)

    def test_veritabani_da_reddeder(self):
        with sunucu.bagla() as c, self.assertRaises(sunucu.sqlite3.IntegrityError):
            sunucu.ekle(c, {**self.DOGRU, "segment": "06 ABC 123"}, "2026-01")

    def test_tabloda_kimlik_alani_yok(self):
        with sunucu.bagla() as c:
            alan = {x["name"] for x in c.execute("PRAGMA table_info(kayit)")}
        self.assertEqual(alan, {"id", "ay", "segment", "km", "kosul", "bekleme", "sistem", "belirti", "bulgu", "kalis", "calisma"})

    def test_kucuk_grup_gizlenir(self):
        self.assertIsNone(sunucu.yuvarla(4))
        self.assertEqual([sunucu.yuvarla(n) for n in (5, 7, 8, 12, 13)], [5, 5, 10, 10, 15])
        r = json.loads(self.iste("/api/ozet", {})[1])
        self.assertTrue(all(x["n"] % 5 == 0 for a in ("bulgu", "segment", "bekleme") for x in r[a]["satir"]))
        self.assertEqual(json.loads(self.iste("/api/ozet", {"sistem": "yok"})[1]), {"n": None})

    def test_eski_kayit_silinir(self):
        with sunucu.bagla() as c, c:
            sunucu.ekle(c, self.DOGRU, sunucu.ay_once(25))
        once = self.sayi()
        sunucu.kur()
        self.assertEqual(self.sayi(), once - 1)

    def test_rehber_tutarli(self):
        for s, b in sunucu.MEKANIK.items():
            for ad, l in b.items():
                for n in l:
                    self.assertTrue(n["neden"] and n["kontrol"] and n["kaynak"], (s, ad))
                    self.assertLessEqual(set(n["kosul"]), set(sunucu.KOSUL), (s, ad))

    def test_dosyalar_ve_sinir(self):
        for yol in sunucu.DOSYA:
            self.assertEqual(self.iste(yol)[0], 200, yol)
        for yol in ("/kayitlar.db", "/../sunucu.py", "/sunucu.py", "/%2e%2e/sunucu.py", "/docs/index.html"):
            self.assertEqual(self.iste(yol)[0], 404, yol)

    def test_rehber_buyuyunce_kayit_korunur(self):
        once, yedek = self.sayi(), sunucu.MEKANIK["Fren"]
        yeni = {"ad": "Yeni neden", "neden": "x", "kontrol": "x", "formul": "", "kaynak": "x", "kosul": ["Her zaman"]}
        try:
            sunucu.MEKANIK["Fren"] = {**yedek, "Titreme": yedek["Titreme"] + [yeni]}
            sunucu.kur()
            self.assertEqual(self.sayi(), once)
            self.assertEqual(self.iste("/api/ekle", {**self.DOGRU, "bulgu": "Yeni neden"})[0], 200)
            sunucu.MEKANIK["Fren"] = yedek
            with self.assertRaises(SystemExit):
                sunucu.kur()
            self.assertEqual(self.sayi(), once + 1)
        finally:
            sunucu.MEKANIK["Fren"] = yedek
            with sunucu.bagla() as c, c:
                c.execute("DELETE FROM kayit WHERE bulgu = 'Yeni neden'")
            sunucu.kur()

    def test_baska_siteden_istek_reddedilir(self):
        self.assertEqual(self.iste("/api/ozet", {}, Origin="http://example.com")[0], 403)


if __name__ == "__main__":
    unittest.main()
