"""Customer records for the local version. Names, phones, e-mails, plates and requests are encrypted
before they reach the database. The data key is stored only in locked form, one copy per user password."""
import hashlib, json, re, secrets, sqlite3, threading, time
from contextlib import closing
from datetime import date, datetime
from pathlib import Path

try:
    from cryptography.exceptions import InvalidTag
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
except ImportError:  # the rest of OpenServiceBay works without it
    AESGCM = None

ROOT = Path(__file__).resolve().parent
DB = ROOT / "customers.db"
IDLE_MINUTES = 15
MAX_TRIES, LOCK_MINUTES = 5, 5
MIN_PASSWORD = 12
KEEP_MONTHS = 24  # after the last visit; older customers are listed for deletion
STATUS = ["Waiting", "In work", "Ready", "Delivered"]

sessions, failures = {}, {}
guard, slow = threading.RLock(), threading.Lock()  # slow: one password check at a time, each needs 128 MB


class Problem(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status


def connect():
    c = sqlite3.connect(DB)
    c.row_factory = sqlite3.Row
    c.execute("PRAGMA foreign_keys = ON")
    c.execute("PRAGMA secure_delete = ON")
    return closing(c)


def private(path):
    """Creates the file if needed and lets only this computer user read it. On Windows the folder decides."""
    path.touch(mode=0o600)
    path.chmod(0o600)


def setup():
    private(DB)
    with connect() as c:
        if not c.execute("SELECT 1 FROM sqlite_master WHERE name = 'user'").fetchone():
            c.executescript("BEGIN;" + (ROOT / "customers.sql").read_text(encoding="utf-8") + "COMMIT;")
    with connect() as c, c:
        c.execute("DELETE FROM log WHERE time < ?", (cutoff(),))


def cutoff():
    t = date.today()
    m = t.year * 12 + t.month - 1 - KEEP_MONTHS
    return f"{m // 12:04d}-{m % 12 + 1:02d}-01"


# ---- locking and unlocking
def password_key(password, salt):
    with slow:
        return hashlib.scrypt(password.encode(), salt=salt, n=2**17, r=8, p=1, maxmem=2**28, dklen=32)


def lock(key, text, place):
    """place ties the value to its own row and column, so locked values cannot be swapped around."""
    nonce = secrets.token_bytes(12)
    return nonce + AESGCM(key).encrypt(nonce, text if isinstance(text, bytes) else text.encode(), place.encode())


def unlock(key, blob, place):
    return AESGCM(key).decrypt(blob[:12], blob[12:], place.encode())


def read(key, row, table, column):
    return unlock(key, row[column], f"{table}.{column}.{row['id']}").decode()


# ---- checks
def text(q, name, longest, needed=True):
    v = q.get(name, "")
    if not isinstance(v, str) or len(v.strip()) > longest or (needed and not v.strip()):
        raise Problem(400, "Fill in the required fields.")
    return v.strip()


def new_password(q, name="password"):
    v = q.get(name)
    if not isinstance(v, str) or not MIN_PASSWORD <= len(v) <= 200:
        raise Problem(400, "Use a password of at least 12 characters.")
    return v


def log(c, user, action, customer_id=""):
    c.execute("INSERT INTO log(time, user, action, customer_id) VALUES(?, ?, ?, ?)", (datetime.now().isoformat(" ", "seconds"), user, action, customer_id))


def add_user(c, name, role, password, key):
    salt = secrets.token_bytes(16)
    c.execute("INSERT INTO user VALUES(?, ?, ?, ?)", (name, role, salt, lock(password_key(password, salt), key, f"user.{name}")))


# ---- signing in
def session(token, touch=True):
    with guard:  # two clocks: on some systems the monotonic one stops while the computer sleeps
        for k in [k for k, s in sessions.items() if max(time.monotonic() - s["last"], time.time() - s["last_wall"]) > IDLE_MINUTES * 60]:
            del sessions[k]
        s = sessions.get(token)
        if s and touch:
            s["last"], s["last_wall"] = time.monotonic(), time.time()
        return s


def staosb_session(name, role, key):
    token = secrets.token_urlsafe(32)
    with guard:
        sessions[token] = {"user": name, "role": role, "key": key, "last": time.monotonic(), "last_wall": time.time()}
    return token


def check_password(name, password):
    """Returns (role, data key, salt). A wrong name and a wrong password look the same."""
    with guard:
        n, since = failures.get(name, (0, 0))
        if n >= MAX_TRIES and time.monotonic() - since < LOCK_MINUTES * 60:
            raise Problem(429, "Too many wrong tries. Wait 5 minutes.")
        if len(failures) > 1000:  # drop only old entries, so trying many names never lifts a running wait
            for k in [k for k, f in failures.items() if time.monotonic() - f[1] >= LOCK_MINUTES * 60]:
                del failures[k]
        failures[name] = (1 if n >= MAX_TRIES else n + 1, time.monotonic())  # counted before the check, cleared if it succeeds
    with connect() as c:
        u = c.execute("SELECT * FROM user WHERE name = ?", (name,)).fetchone()
    k = password_key(password, u["salt"] if u else b"0" * 16)
    try:
        key = unlock(k, u["wrapped_key"], f"user.{name}") if u else None
    except InvalidTag:
        key = None
    if key is None:
        with connect() as c, c:
            log(c, name if u else "?", "Wrong password")
        raise Problem(401, "Wrong name or password.")
    with guard:
        failures.pop(name, None)
    return u["role"], key, u["salt"]


# ---- customers
def add_visit(c, key, customer_id, q):
    plate = re.sub(r"\s+", " ", text(q, "plate", 15)).upper()
    request, km = text(q, "request", 500), str(q.get("km", ""))
    if not re.fullmatch(r"\d{1,7}", km, re.A) or int(km) > 2_000_000:
        raise Problem(400, "Fill in the required fields.")
    vehicle = next((v["id"] for v in c.execute("SELECT * FROM vehicle WHERE customer_id = ?", (customer_id,)).fetchall()
                    if read(key, v, "vehicle", "plate").replace(" ", "") == plate.replace(" ", "")), None)
    if not vehicle:
        vehicle = secrets.token_hex(8)
        c.execute("INSERT INTO vehicle VALUES(?, ?, ?, ?)", (vehicle, customer_id, lock(key, plate, f"vehicle.plate.{vehicle}"), q.get("segment")))
    v = secrets.token_hex(8)
    c.execute("INSERT INTO visit VALUES(?, ?, ?, ?, ?, 'Waiting')", (v, vehicle, date.today().isoformat(), int(km), lock(key, request, f"visit.request.{v}")))


def contact(key, customer_id, q):
    return [lock(key, text(q, a, n, a != "email"), f"customer.{a}.{customer_id}") for a, n in (("name", 80), ("phone", 25), ("email", 100))]


def add_customer(c, key, q):
    if q.get("notice") is not True:
        raise Problem(400, "Give the customer the privacy notice first.")
    i = secrets.token_hex(8)
    c.execute("INSERT INTO customer VALUES(?, ?, ?, ?, ?)", (i, *contact(key, i, q), date.today().isoformat()))
    add_visit(c, key, i, q)
    return i


def customer(c, key, i):
    k = c.execute("SELECT * FROM customer WHERE id = ?", (str(i),)).fetchone()
    if not k:
        raise Problem(404, "Customer not found.")
    visits = c.execute("SELECT v.*, a.plate, a.segment, a.id AS vehicle FROM visit v JOIN vehicle a ON a.id = v.vehicle_id WHERE a.customer_id = ? ORDER BY v.day DESC, v.rowid DESC", (k["id"],)).fetchall()
    return {"id": k["id"], "notice_date": k["notice_date"], **{a: read(key, k, "customer", a) for a in ("name", "phone", "email")},
            "visits": [{"id": v["id"], "day": v["day"], "km": v["km"], "status": v["status"], "segment": v["segment"],
                        "plate": unlock(key, v["plate"], f"vehicle.plate.{v['vehicle']}").decode(), "request": read(key, v, "visit", "request")} for v in visits]}


def customer_list(c, key, search):
    plain = lambda s: re.sub(r"\s", "", s).casefold()
    out = []
    for (i,) in c.execute("SELECT id FROM customer").fetchall():
        k = customer(c, key, i)
        last = k["visits"][0]
        if plain(search) in plain("|".join([k["name"], k["phone"], *(v["plate"] for v in k["visits"])])):
            out.append({"id": i, "name": k["name"], "phone": k["phone"], "plate": last["plate"], "day": last["day"], "status": last["status"], "due": last["day"] < cutoff()})
    return sorted(out, key=lambda x: x["day"], reverse=True)


def security(c):
    one = lambda sql, *v: c.execute(sql, v).fetchone()[0]
    sample = c.execute("SELECT name FROM customer LIMIT 1").fetchone()
    return {"customers": one("SELECT COUNT(*) FROM customer"), "users": one("SELECT COUNT(*) FROM user"),
            "wrong_passwords": one("SELECT COUNT(*) FROM log WHERE action = 'Wrong password' AND time >= ?", date.fromordinal(date.today().toordinal() - 30).isoformat()),
            "due": one("SELECT COUNT(*) FROM customer k WHERE (SELECT MAX(v.day) FROM visit v JOIN vehicle a ON a.id = v.vehicle_id WHERE a.customer_id = k.id) < ?", cutoff()),
            "sample": sample["name"].hex()[:48] if sample else None}


MANAGER_ONLY = {"delete", "export", "users", "add_user", "remove_user", "log"}


def handle(action, q, token):
    """Returns (answer, new session token or None). An empty token signs out."""
    if AESGCM is None:
        return {"ready": False}, None
    s = session(token, touch=action != "state")
    with connect() as c, c:
        first = not c.execute("SELECT 1 FROM user").fetchone()
        if action == "state":
            return {"ready": True, "first": first, "user": s and s["user"], "role": s and s["role"]}, None
    if action == "first_user":
        name, password, key = text(q, "name", 40), new_password(q), AESGCM.generate_key(256)
        with guard, connect() as c, c:
            if c.execute("SELECT 1 FROM user").fetchone():
                raise Problem(403, "Setup is already done.")
            add_user(c, name, "Manager", password, key)
            log(c, name, "Signed in")
        return {}, staosb_session(name, "Manager", key)
    if action == "login":
        name = text(q, "name", 40)
        role, key, salt = check_password(name, str(q.get("password", ""))[:200])
        with guard, connect() as c:  # the check is slow: the user may have been removed, or the password changed, meanwhile
            if not c.execute("SELECT 1 FROM user WHERE name = ? AND salt = ?", (name, salt)).fetchone():
                raise Problem(401, "Wrong name or password.")
            token = staosb_session(name, role, key)
        with connect() as c, c:
            log(c, name, "Signed in")
        return {}, token
    if not s:
        raise Problem(401, "Sign in first.")
    if action in MANAGER_ONLY and s["role"] != "Manager":
        raise Problem(403, "Only a manager can do this.")
    user, key = s["user"], s["key"]
    if action == "logout":
        with guard:
            sessions.pop(token, None)
        return {}, ""
    if action == "password":
        check_password(user, str(q.get("old", ""))[:200])
        password, salt = new_password(q), secrets.token_bytes(16)
        wrapped = lock(password_key(password, salt), key, f"user.{user}")
        with connect() as c, c:
            c.execute("UPDATE user SET salt = ?, wrapped_key = ? WHERE name = ?", (salt, wrapped, user))
            log(c, user, "Changed password")
        with guard:  # sign out this user's other windows
            for k in [k for k, x in sessions.items() if x["user"] == user and k != token]:
                del sessions[k]
        return {}, None
    try:
        with connect() as c, c:
            answer = act(c, action, q, user, key)
    except (sqlite3.IntegrityError, sqlite3.ProgrammingError, sqlite3.InterfaceError):  # not in the list, or not text at all
        raise Problem(400, "Pick a value from the list.") from None
    except InvalidTag:
        raise Problem(500, "A saved record is damaged or was changed outside OpenServiceBay. Go back to your copy of customers.db.") from None
    if action == "remove_user":  # after the removal is saved, so a sign-in at the same moment cannot slip through
        with guard:
            for k in [k for k, x in sessions.items() if x["user"] == str(q.get("name", ""))]:
                del sessions[k]
    return answer, None


def act(c, action, q, user, key):
    i = str(q.get("id", ""))
    if action == "list":
        return {"rows": customer_list(c, key, text(q, "search", 80, False))}
    if action == "security":
        return security(c)
    if action == "add":
        i = add_customer(c, key, q)
        log(c, user, "Added", i)
        return {"id": i}
    if action == "samples":
        for n, (segment, request) in enumerate((("SUV", "Vibration while braking"), ("Medium", "Humming noise at high speed"), ("Electric", "Yearly service")), 1):
            log(c, user, "Added", add_customer(c, key, {"name": f"Sample Customer {n}", "phone": f"000 000 00 0{n}", "email": "", "plate": f"00 TEST 0{n}", "segment": segment, "km": n * 20000, "request": request, "notice": True}))
        return {}
    if action in ("get", "export"):
        k = customer(c, key, i)
        log(c, user, "Viewed" if action == "get" else "Exported", i)
        return k
    if action in ("edit", "add_visit", "delete"):
        customer(c, key, i)
        if action == "edit":
            c.execute("UPDATE customer SET name = ?, phone = ?, email = ? WHERE id = ?", (*contact(key, i, q), i))
        elif action == "add_visit":
            add_visit(c, key, i, q)
        else:
            c.execute("DELETE FROM customer WHERE id = ?", (i,))
        log(c, user, {"edit": "Edited", "add_visit": "Added visit", "delete": "Deleted"}[action], i)
        return {}
    if action == "status":
        r = c.execute("SELECT a.customer_id FROM visit v JOIN vehicle a ON a.id = v.vehicle_id WHERE v.id = ?", (i,)).fetchone()
        if not r:
            raise Problem(404, "Customer not found.")
        c.execute("UPDATE visit SET status = ? WHERE id = ?", (q.get("status"), i))
        log(c, user, "Edited", r[0])
        return {}
    if action == "users":
        return {"rows": [dict(x) for x in c.execute("SELECT name, role FROM user ORDER BY name")]}
    if action == "add_user":
        name = text(q, "name", 40)
        if c.execute("SELECT 1 FROM user WHERE name = ?", (name,)).fetchone():
            raise Problem(400, "This name is already used.")
        add_user(c, name, q.get("role"), new_password(q), key)
        log(c, user, "Added user")
        return {}
    if action == "remove_user":
        name = str(q.get("name", ""))
        if name == user:
            raise Problem(400, "You cannot remove yourself.")
        c.execute("DELETE FROM user WHERE name = ?", (name,))
        log(c, user, "Removed user")
        return {}
    if action == "log":
        return {"rows": [dict(x) for x in c.execute("SELECT time, user, action, customer_id FROM log ORDER BY id DESC LIMIT 100")]}
    raise Problem(404, "Not found.")
