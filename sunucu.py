"""Servis Hafızası: workshop records without customer data. Runs on this computer only.
Every field is picked from a fixed list; there is no free text. Sample records are randomly generated.
Identifiers and stored values are Turkish; docs/en.json holds the English text."""
import json, random, secrets, sqlite3, statistics, sys, threading, webbrowser
from contextlib import closing
from datetime import date
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

KLASOR = Path(__file__).resolve().parent
VT = KLASOR / "kayitlar.db"
PORT = int(sys.argv[1]) if len(sys.argv) > 1 and sys.argv[1].isdigit() else 8765
SAKLAMA_AY = 24   # months; older records are deleted at startup
EN_AZ = 5         # smaller groups are hidden, counts are rounded to 5

MEKANIK = json.loads((KLASOR / "docs" / "mekanik.json").read_text(encoding="utf-8"))
SEGMENT = ["Küçük", "Orta", "Büyük", "SUV", "Hafif ticari", "Elektrikli"]
KM = ["0-20 bin", "20-60 bin", "60-150 bin", "150 bin üstü"]
KOSUL = ["Her zaman", "Frenlerken", "Soğukken", "Sıcakken", "Düşük hızda", "Yüksek hızda", "Virajda", "Tümsekte"]
BEKLEME = ["Beklemedi", "Parça", "Müşteri onayı", "Sıra", "Garanti onayı"]
EK_BULGU = ["Arıza bulunamadı", "Listede yok"]
LISTE = {"segment": SEGMENT, "km": KM, "kosul": KOSUL, "bekleme": BEKLEME}


def bulgular(sistem, belirti):
    return [n["ad"] for n in MEKANIK[sistem][belirti]] + EK_BULGU


def sema():
    izin = lambda ad, l: f"{ad} TEXT NOT NULL CHECK({ad} IN ({','.join(repr(x) for x in l)}))"
    belirti = sorted({b for s in MEKANIK.values() for b in s})
    bulgu = sorted({n["ad"] for s in MEKANIK.values() for b in s.values() for n in b} | set(EK_BULGU))
    return "CREATE TABLE kayit(id TEXT PRIMARY KEY, ay TEXT NOT NULL CHECK(ay GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]'), " + ", ".join(
        [izin(a, l) for a, l in LISTE.items()] + [izin("sistem", MEKANIK), izin("belirti", belirti), izin("bulgu", bulgu)]
    ) + ", kalis INTEGER NOT NULL CHECK(kalis BETWEEN 0 AND 2000), calisma REAL NOT NULL CHECK(calisma BETWEEN 0 AND 100))"


def bagla():
    c = sqlite3.connect(VT)
    c.row_factory = sqlite3.Row
    c.execute("PRAGMA secure_delete = ON")
    return closing(c)


def dogrula(q):
    """Accepts listed values only. Rejects the record if any field is unknown."""
    alanlar = {*LISTE, "sistem", "belirti", "bulgu", "kalis", "calisma"}
    if set(q) != alanlar:
        raise ValueError("missing or unexpected fields")
    for a, l in LISTE.items():
        if q[a] not in l:
            raise ValueError(f"{a} is not in the list")
    if q["sistem"] not in MEKANIK or q["belirti"] not in MEKANIK[q["sistem"]] or q["bulgu"] not in bulgular(q["sistem"], q["belirti"]):
        raise ValueError("system, symptom or cause is not in the list")
    kalis, calisma = float(q["kalis"]), float(q["calisma"])
    if not (0 <= kalis <= 2000 and 0 <= calisma <= 100):
        raise ValueError("duration out of range")
    return {**q, "kalis": round(kalis), "calisma": round(calisma * 2) / 2}


def ekle(c, q, ay):
    k = {"id": secrets.token_hex(8), "ay": ay, **q}
    c.execute(f"INSERT INTO kayit({','.join(k)}) VALUES({','.join(':' + a for a in k)})", k)
    return k["id"]


def ay_once(n, bugun=None):
    b = bugun or date.today()
    t = b.year * 12 + b.month - 1 - n
    return f"{t // 12:04d}-{t % 12 + 1:02d}"


def tasi(c):
    """Rebuilds the table when the guide changes. Touches nothing if a record would be lost."""
    eski = c.execute("SELECT COUNT(*) FROM kayit").fetchone()[0]
    c.execute("BEGIN")
    c.execute("ALTER TABLE kayit RENAME TO eski")
    c.execute(sema())
    alan = "id, ay, segment, km, kosul, bekleme, sistem, belirti, bulgu, kalis, calisma"
    c.execute(f"INSERT OR IGNORE INTO kayit({alan}) SELECT {alan} FROM eski")
    if c.execute("SELECT COUNT(*) FROM kayit").fetchone()[0] != eski:
        c.rollback()
        raise SystemExit("An option removed from the guide is still used by old records. Restore the option or move kayitlar.db elsewhere.")
    c.execute("DROP TABLE eski")


def kur():
    yeni = not VT.exists()
    with bagla() as c, c:
        if yeni:
            c.execute(sema())
            r = random.Random(7)
            for _ in range(600):
                sistem = r.choices(list(MEKANIK), weights=[25 if x == "Bakım" else 6 for x in MEKANIK])[0]
                belirti = r.choice(list(MEKANIK[sistem]))
                n = r.choice(MEKANIK[sistem][belirti])
                bakim = sistem == "Bakım"
                bekleme = "Beklemedi" if bakim or r.random() < .6 else r.choice(BEKLEME[1:])
                ekle(c, {"segment": r.choice(SEGMENT), "km": r.choice(KM), "sistem": sistem, "belirti": belirti,
                         "kosul": "Her zaman" if bakim else r.choice(n["kosul"]), "bulgu": n["ad"] if bakim or r.random() < .85 else r.choice(EK_BULGU),
                         "bekleme": bekleme, "kalis": r.randint(2, 8) if bekleme == "Beklemedi" else r.randint(20, 140),
                         "calisma": r.choice([.5, 1, 1, 1.5, 2, 3])}, ay_once(r.randrange(12)))
        elif c.execute("SELECT sql FROM sqlite_master WHERE name = 'kayit'").fetchone()[0] != sema():
            tasi(c)
        c.execute("DELETE FROM kayit WHERE ay < ?", (ay_once(SAKLAMA_AY),))


def yuvarla(n):
    return None if n < EN_AZ else 5 * ((n + 2) // 5)


def ozet(q):
    kosul, deger = [], []
    for a in ("sistem", "belirti", "segment"):
        if q.get(a):
            kosul.append(f"{a} = ?"); deger.append(str(q[a]))
    with bagla() as c:
        l = c.execute("SELECT * FROM kayit" + (" WHERE " + " AND ".join(kosul) if kosul else ""), deger).fetchall()
    if len(l) < EN_AZ:
        return {"n": None}

    def say(a):
        s = {}
        for x in l:
            s[x[a]] = s.get(x[a], 0) + 1
        gorunen = [{"ad": k, "n": yuvarla(v)} for k, v in sorted(s.items(), key=lambda i: -i[1]) if v >= EN_AZ]
        return {"satir": gorunen, "gizli": len(gorunen) < len(s)}
    bekleyen = [x["kalis"] for x in l if x["bekleme"] != "Beklemedi"]
    return {"n": yuvarla(len(l)), "bulgu": say("bulgu"), "segment": say("segment"), "bekleme": say("bekleme"),
            "kalis": round(statistics.median(x["kalis"] for x in l)), "calisma": round(statistics.median(x["calisma"] for x in l), 1),
            "kalis_bekleyen": round(statistics.median(bekleyen)) if len(bekleyen) >= EN_AZ else None}


TIP = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json"}
DOSYA = {"/" + f: KLASOR / "docs" / f for f in ("index.html", "stil.css", "uygulama.js", "cekirdek.js", "obd.js", "mekanik.json", "kodlar.json", "en.json")}
DOSYA["/"] = DOSYA["/index.html"]


class Istek(BaseHTTPRequestHandler):
    def yanit(self, kod, govde, tip="application/json; charset=utf-8"):
        b = govde if isinstance(govde, bytes) else json.dumps(govde, ensure_ascii=False).encode()
        self.send_response(kod)
        for a, d in {"Content-Type": tip, "Content-Length": str(len(b)), "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer",
                     "Content-Security-Policy": "default-src 'none'; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; frame-ancestors 'none'"}.items():
            self.send_header(a, d)
        self.end_headers(); self.wfile.write(b)

    def yerel(self):  # refuse requests coming from other sites
        adres = (f"127.0.0.1:{PORT}", f"localhost:{PORT}")
        return self.headers.get("Host") in adres and self.headers.get("Origin", f"http://{adres[0]}") in [f"http://{a}" for a in adres]

    def do_GET(self):
        if not self.yerel():
            return self.yanit(403, {"hata": "not allowed"})
        if self.path in DOSYA:  # only listed files are served
            f = DOSYA[self.path]
            return self.yanit(200, f.read_bytes(), TIP[f.suffix] + "; charset=utf-8")
        if self.path == "/api/liste":
            return self.yanit(200, {**LISTE, "mekanik": {s: {b: bulgular(s, b) for b in v} for s, v in MEKANIK.items()}})
        self.yanit(404, {"hata": "not found"})

    def do_POST(self):
        boy = self.headers.get("Content-Length", "")
        boy = int(boy) if boy.isdecimal() else 0
        govde = self.rfile.read(min(boy, 5000))  # read even if refused, or Windows drops the connection
        if not self.yerel() or self.headers.get("Content-Type") != "application/json":
            return self.yanit(403, {"hata": "not allowed"})
        try:
            if not 0 < boy <= 5000:
                raise ValueError("bad request size")
            q = json.loads(govde)
            if not isinstance(q, dict):
                raise ValueError("bad request format")
            if self.path == "/api/ozet":
                return self.yanit(200, ozet(q))
            if self.path == "/api/ekle":
                k = dogrula(q)
                with bagla() as c, c:
                    no = ekle(c, k, ay_once(0))
                return self.yanit(200, {"id": no})  # commit first, then answer
            if self.path == "/api/geri":
                with bagla() as c, c:
                    n = c.execute("DELETE FROM kayit WHERE id = ?", (str(q["id"]),)).rowcount
                return self.yanit(200, {"silinen": n})
        except (ValueError, KeyError, TypeError, OverflowError) as e:
            return self.yanit(400, {"hata": str(e)})
        self.yanit(404, {"hata": "not found"})

    def log_message(self, *a):  # keep no request log
        pass


if __name__ == "__main__":
    kur()
    s = ThreadingHTTPServer(("127.0.0.1", PORT), Istek)
    print(f"Servis Hafızası is running: http://127.0.0.1:{PORT}\nClose this window to stop.")
    if "--sessiz" not in sys.argv:
        threading.Timer(.6, webbrowser.open, (f"http://127.0.0.1:{PORT}",)).start()
    s.serve_forever()
