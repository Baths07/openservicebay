"""OpenServiceBay local server. Runs on this computer only.
Fault records hold no customer data: every field is picked from a fixed list. Sample records are randomly generated.
Customer records are separate and encrypted; see customers.py."""
import json, os, random, secrets, socket, sqlite3, statistics, sys, threading, webbrowser
from contextlib import closing
from datetime import date
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import customers

ROOT = Path(__file__).resolve().parent
DB = ROOT / "records.db"
PORT = int(sys.argv[1]) if len(sys.argv) > 1 and sys.argv[1].isdigit() else 8765
KEEP_MONTHS = 24   # months; older records are deleted at startup
MIN_GROUP = 5         # smaller groups are hidden, counts are rounded to 5
SAMPLE = "sample-"    # id prefix of the made-up records that fill the page at first

GUIDE = json.loads((ROOT / "docs" / "guide.json").read_text(encoding="utf-8"))
SEGMENT = ["Small", "Medium", "Large", "SUV", "Light commercial", "Electric"]
KM = ["0-20k", "20-60k", "60-150k", "Over 150k"]
CONDITION = ["Always", "While braking", "When cold", "When hot", "At low speed", "At high speed", "In corners", "Over bumps"]
WAIT_REASON = ["Did not wait", "Parts", "Customer approval", "Queue", "Warranty approval"]
EXTRA_CAUSES = ["No fault found", "Not in list"]
LISTS = {"segment": SEGMENT, "km": KM, "condition": CONDITION, "wait_reason": WAIT_REASON}


def causes_for(system, symptom):
    return [n["name"] for n in GUIDE[system][symptom]] + EXTRA_CAUSES


def schema():
    allowed = lambda name, l: f"{name} TEXT NOT NULL CHECK({name} IN ({','.join(repr(x) for x in l)}))"
    symptom = sorted({b for s in GUIDE.values() for b in s})
    cause = sorted({n["name"] for s in GUIDE.values() for b in s.values() for n in b} | set(EXTRA_CAUSES))
    return "CREATE TABLE record(id TEXT PRIMARY KEY, month TEXT NOT NULL CHECK(month GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]'), " + ", ".join(
        [allowed(a, l) for a, l in LISTS.items()] + [allowed("system", GUIDE), allowed("symptom", symptom), allowed("cause", cause)]
    ) + ", stay_hours INTEGER NOT NULL CHECK(stay_hours BETWEEN 0 AND 2000), labour_hours REAL NOT NULL CHECK(labour_hours BETWEEN 0 AND 100))"


def connect():
    c = sqlite3.connect(DB)
    c.row_factory = sqlite3.Row
    c.execute("PRAGMA secure_delete = ON")
    return closing(c)


def validate(q):
    """Accepts listed values only. Rejects the record if any field is unknown."""
    fields = {*LISTS, "system", "symptom", "cause", "stay_hours", "labour_hours"}
    if set(q) != fields:
        raise ValueError("missing or unexpected fields")
    for a, l in LISTS.items():
        if q[a] not in l:
            raise ValueError(f"{a} is not in the list")
    if q["system"] not in GUIDE or q["symptom"] not in GUIDE[q["system"]] or q["cause"] not in causes_for(q["system"], q["symptom"]):
        raise ValueError("system, symptom or cause is not in the list")
    stay_hours, labour_hours = float(q["stay_hours"]), float(q["labour_hours"])
    if not (0 <= stay_hours <= 2000 and 0 <= labour_hours <= 100):
        raise ValueError("duration out of range")
    return {**q, "stay_hours": round(stay_hours), "labour_hours": round(labour_hours * 2) / 2}


def insert(c, q, month, prefix=""):
    k = {"id": prefix + secrets.token_hex(8), "month": month, **q}
    c.execute(f"INSERT INTO record({','.join(k)}) VALUES({','.join(':' + a for a in k)})", k)
    return k["id"]


def months_ago(n, today=None):
    b = today or date.today()
    t = b.year * 12 + b.month - 1 - n
    return f"{t // 12:04d}-{t % 12 + 1:02d}"


def migrate(c):
    """Rebuilds the table when the guide changes. Touches nothing if a record would be lost."""
    old = c.execute("SELECT COUNT(*) FROM record").fetchone()[0]
    c.execute("BEGIN")
    c.execute("ALTER TABLE record RENAME TO old")
    c.execute(schema())
    columns = "id, month, segment, km, condition, wait_reason, system, symptom, cause, stay_hours, labour_hours"
    c.execute(f"INSERT OR IGNORE INTO record({columns}) SELECT {columns} FROM old")
    if c.execute("SELECT COUNT(*) FROM record").fetchone()[0] != old:
        c.rollback()
        raise SystemExit("An option removed from the guide is still used by old records. Restore the option or move records.db elsewhere.")
    c.execute("DROP TABLE old")


def setup():
    is_new = not DB.exists()
    customers.private(DB)
    with connect() as c, c:
        if is_new:
            c.execute(schema())
            r = random.Random(7)
            for _ in range(600):
                system = r.choices(list(GUIDE), weights=[25 if x == "Service" else 6 for x in GUIDE])[0]
                symptom = r.choice(list(GUIDE[system]))
                n = r.choice(GUIDE[system][symptom])
                is_service = system == "Service"
                wait_reason = "Did not wait" if is_service or r.random() < .6 else r.choice(WAIT_REASON[1:])
                insert(c, {"segment": r.choice(SEGMENT), "km": r.choice(KM), "system": system, "symptom": symptom,
                         "condition": "Always" if is_service else r.choice(n["conditions"]), "cause": n["name"] if is_service or r.random() < .85 else r.choice(EXTRA_CAUSES),
                         "wait_reason": wait_reason, "stay_hours": r.randint(2, 8) if wait_reason == "Did not wait" else r.randint(20, 140),
                         "labour_hours": r.choice([.5, 1, 1, 1.5, 2, 3])}, months_ago(r.randrange(12)), SAMPLE)
        elif c.execute("SELECT sql FROM sqlite_master WHERE name = 'record'").fetchone()[0] != schema():
            migrate(c)
        c.execute("DELETE FROM record WHERE month < ?", (months_ago(KEEP_MONTHS),))


def round_count(n):
    return None if n < MIN_GROUP else 5 * ((n + 2) // 5)


def summarise(q):
    where, values = [], []
    for a in ("system", "symptom", "segment"):
        if q.get(a):
            where.append(f"{a} = ?"); values.append(str(q[a]))
    with connect() as c:
        l = c.execute("SELECT * FROM record" + (" WHERE " + " AND ".join(where) if where else ""), values).fetchall()
        samples = c.execute("SELECT EXISTS(SELECT 1 FROM record WHERE id LIKE ?)", (SAMPLE + "%",)).fetchone()[0] == 1
    if len(l) < MIN_GROUP:
        return {"n": None, "samples": samples}

    def tally(a):
        s = {}
        for x in l:
            s[x[a]] = s.get(x[a], 0) + 1
        shown = [{"name": k, "n": round_count(v)} for k, v in sorted(s.items(), key=lambda i: -i[1]) if v >= MIN_GROUP]
        return {"rows": shown, "hidden": len(shown) < len(s)}
    waiting = [x["stay_hours"] for x in l if x["wait_reason"] != "Did not wait"]
    return {"n": round_count(len(l)), "samples": samples, "cause": tally("cause"), "segment": tally("segment"), "wait_reason": tally("wait_reason"),
            "stay_hours": round(statistics.median(x["stay_hours"] for x in l)), "labour_hours": round(statistics.median(x["labour_hours"] for x in l), 1),
            "stay_hours_waiting": round(statistics.median(waiting)) if len(waiting) >= MIN_GROUP else None}


TYPES = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".woff": "font/woff", ".ttf": "font/ttf"}
FILES = {"/" + f: ROOT / "docs" / f for f in ("index.html", "style.css", "app.js", "customers.js", "core.js", "obd.js", "guide.json", "codes.json", "tr.json",
                                              "disc-light.png", "disc-dark.png", "fonts/fraunces.woff", "fonts/JosefinSans-SemiBold.ttf")}
FILES["/"] = FILES["/index.html"]


class Handler(BaseHTTPRequestHandler):
    def reply(self, status, body, content_type="application/json; charset=utf-8", cookie=None):
        b = body if isinstance(body, bytes) else json.dumps(body, ensure_ascii=False).encode()
        self.send_response(status)
        for a, d in {"Content-Type": content_type, "Content-Length": str(len(b)), "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer",
                     "Content-Security-Policy": "default-src 'none'; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; img-src 'self' data:; font-src 'self'; base-uri 'none'; frame-ancestors 'none'"}.items():
            self.send_header(a, d)
        if cookie is not None:  # page scripts cannot read it, other sites cannot send it
            self.send_header("Set-Cookie", f"osb_session={cookie}; Path=/api/customers; HttpOnly; SameSite=Strict" + ("" if cookie else "; Max-Age=0"))
        self.end_headers(); self.wfile.write(b)

    def is_local(self):  # refuse requests coming from other sites
        hosts = (f"127.0.0.1:{PORT}", f"localhost:{PORT}")
        return self.headers.get("Host") in hosts and self.headers.get("Origin", f"http://{hosts[0]}") in [f"http://{a}" for a in hosts]

    def do_GET(self):
        if not self.is_local():
            return self.reply(403, {"error": "not allowed"})
        if self.path in FILES:  # only listed files are served
            f = FILES[self.path]
            return self.reply(200, f.read_bytes(), TYPES[f.suffix] + ("" if f.suffix in (".png", ".woff", ".ttf") else "; charset=utf-8"))
        if self.path == "/api/lists":
            return self.reply(200, {**LISTS, "guide": {s: {b: causes_for(s, b) for b in v} for s, v in GUIDE.items()}})
        self.reply(404, {"error": "not found"})

    def do_POST(self):
        size = self.headers.get("Content-Length", "")
        size = int(size) if size.isdecimal() else 0
        body = self.rfile.read(min(size, 5000))  # read even if refused, or Windows drops the connection
        if not self.is_local() or self.headers.get("Content-Type") != "application/json":
            return self.reply(403, {"error": "not allowed"})
        try:
            if not 0 < size <= 5000:
                raise ValueError("bad request size")
            q = json.loads(body)
            if not isinstance(q, dict):
                raise ValueError("bad request format")
            if self.path.startswith("/api/customers/"):
                token = next((x.strip()[len('osb_session='):] for x in self.headers.get("Cookie", "").split(";") if x.strip().startswith("osb_session=")), "")
                answer, cookie = customers.handle(self.path[15:], q, token)
                return self.reply(200, answer, cookie=cookie)
            if self.path == "/api/summary":
                return self.reply(200, summarise(q))
            if self.path == "/api/add":
                k = validate(q)
                with connect() as c, c:
                    record_id = insert(c, k, months_ago(0))
                return self.reply(200, {"id": record_id})  # commit first, then answer
            if self.path == "/api/undo":
                with connect() as c, c:
                    n = c.execute("DELETE FROM record WHERE id = ?", (str(q["id"]),)).rowcount
                return self.reply(200, {"deleted": n})
            if self.path == "/api/remove_samples":
                with connect() as c, c:
                    c.execute("DELETE FROM record WHERE id LIKE ?", (SAMPLE + "%",))
                return self.reply(200, {})
        except customers.Problem as e:
            return self.reply(e.status, {"error": str(e)})
        except (ValueError, KeyError, TypeError, OverflowError) as e:
            return self.reply(400, {"error": str(e)})
        except Exception as e:  # answer in plain words; the kind of error goes to the server window, never its content
            print(f"Error in {self.path[:60]!a}: {type(e).__name__}", file=sys.stderr)
            return self.reply(500, {"error": "Something went wrong. Nothing was saved."})
        self.reply(404, {"error": "not found"})

    def log_message(self, *a):  # keep no request log
        pass


class Server(ThreadingHTTPServer):
    """Takes the port for itself. Windows would otherwise let two programs share one port."""
    allow_reuse_address = os.name != "nt"
    allow_reuse_port = False

    def server_bind(self):
        if os.name == "nt":
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        super().server_bind()


def main():
    address = f"http://127.0.0.1:{PORT}"
    try:
        s = Server(("127.0.0.1", PORT), Handler)
    except (OSError, OverflowError):
        raise SystemExit(f"Port {PORT} cannot be used. OpenServiceBay may already be running: open {address}\n"
                         "If it is not, put another port number at the end, for example: python server.py 8770 (or start.bat 8770)") from None
    with s:
        setup()
        customers.setup()
        print(f"OpenServiceBay is running: {address}\nClose this window to stop.", flush=True)
        if "--quiet" not in sys.argv:
            threading.Timer(.6, webbrowser.open, (address,)).start()
        try:
            s.serve_forever()
        except KeyboardInterrupt:
            print("Stopped.")


if __name__ == "__main__":
    main()
