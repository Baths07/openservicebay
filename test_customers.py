import re, tempfile, unittest
from pathlib import Path

import customers, server

PASSWORD = "made-up test password"
CUSTOMER = {"name": "Sample Customer", "phone": "000 111", "email": "sample@example.com", "plate": "00 test 01", "segment": "SUV", "km": "1000", "request": "Humming noise", "notice": True}


class CustomersTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        customers.DB = Path(self.tmp.name) / "customers.db"
        customers.sessions.clear(); customers.failures.clear()
        customers.setup()
        self.manager = customers.handle("first_user", {"name": "Boss", "password": PASSWORD}, "")[1]
        self.id = self.call("add", CUSTOMER)["id"]

    def tearDown(self):
        self.tmp.cleanup()

    def call(self, action, q={}, token=None):
        return customers.handle(action, q, self.manager if token is None else token)[0]

    def refused(self, status, action, q={}, token=None):
        with self.assertRaises(customers.Problem) as e:
            self.call(action, q, token)
        self.assertEqual(e.exception.status, status, action)

    def test_file_holds_no_readable_customer_data(self):
        raw = customers.DB.read_bytes().lower()
        for a in ("name", "phone", "email", "plate", "request"):
            self.assertNotIn(CUSTOMER[a].lower().encode(), raw, a)
        self.assertNotIn(PASSWORD.encode(), raw)
        self.assertNotIn(customers.sessions[self.manager]["key"], customers.DB.read_bytes())

    def test_swapped_or_changed_values_are_noticed(self):
        with customers.connect() as c, c:
            c.execute("UPDATE customer SET phone = name")
        with self.assertRaises(customers.InvalidTag):
            self.call("get", {"id": self.id})

    def test_nothing_without_signing_in(self):
        source = Path(customers.__file__).read_text(encoding="utf-8")
        actions = set(re.findall(r'action == "(\w+)"', source)) | customers.MANAGER_ONLY | {"edit", "get"}
        for a in actions - {"state", "login", "first_user"}:
            self.refused(401, a, {"id": self.id}, "")
            self.refused(401, a, {"id": self.id}, "invented")
        self.refused(403, "first_user", {"name": "Thief", "password": PASSWORD}, "")

    def test_wrong_passwords_are_slowed(self):
        for _ in range(customers.MAX_TRIES):
            self.refused(401, "login", {"name": "Boss", "password": "wrong"}, "")
        self.refused(429, "login", {"name": "Boss", "password": PASSWORD}, "")
        self.assertEqual(self.call("security")["wrong_passwords"], customers.MAX_TRIES)

    def test_advisor_limits(self):
        self.call("add_user", {"name": "Ann", "role": "Advisor", "password": PASSWORD})
        advisor = customers.handle("login", {"name": "Ann", "password": PASSWORD}, "")[1]
        self.assertEqual(self.call("get", {"id": self.id}, advisor)["name"], "Sample Customer")
        for a in customers.MANAGER_ONLY:
            self.refused(403, a, {"id": self.id}, advisor)
        self.call("remove_user", {"name": "Ann"})
        self.refused(401, "list", {}, advisor)
        self.refused(400, "remove_user", {"name": "Boss"})

    def test_idle_sign_out(self):
        customers.sessions[self.manager]["last"] -= customers.IDLE_MINUTES * 60 + 1
        self.refused(401, "list")

    def test_change_password(self):
        new = "another made-up password"
        self.call("password", {"old": PASSWORD, "password": new})
        self.refused(401, "login", {"name": "Boss", "password": PASSWORD}, "")
        token = customers.handle("login", {"name": "Boss", "password": new}, "")[1]
        self.assertEqual(len(self.call("list", {}, token)["rows"]), 1)

    def test_visits_and_search(self):
        self.call("add_visit", {"id": self.id, "plate": "00TEST01", "segment": "SUV", "km": "2000", "request": "Service"})
        k = self.call("get", {"id": self.id})
        self.assertEqual((len(k["visits"]), {v["plate"] for v in k["visits"]}), (2, {"00 TEST 01"}))
        self.call("status", {"id": k["visits"][0]["id"], "status": "Ready"})
        for search, n in (("sample", 1), ("test01", 1), ("000111", 1), ("nobody", 0)):
            self.assertEqual(len(self.call("list", {"search": search})["rows"]), n, search)

    def test_bad_values_refused(self):
        for bad in ({"notice": False}, {"name": " "}, {"km": "-1"}, {"segment": "Tank"}, {"request": "x" * 501}, {"phone": None}):
            self.refused(400, "add", {**CUSTOMER, **bad})
        self.assertEqual(self.call("security")["customers"], 1)
        self.refused(400, "add_user", {"name": "Ann", "role": "Advisor", "password": "short"})

    def test_delete_removes_everything(self):
        self.call("delete", {"id": self.id})
        with customers.connect() as c:
            self.assertEqual([c.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0] for t in ("customer", "vehicle", "visit")], [0, 0, 0])

    def test_old_customers_marked(self):
        with customers.connect() as c, c:
            c.execute("UPDATE visit SET day = '2001-01-01'")
        self.assertTrue(self.call("list")["rows"][0]["due"])
        self.assertEqual(self.call("security")["due"], 1)

    def test_log_has_no_customer_details(self):
        self.call("get", {"id": self.id})
        l = self.call("log")["rows"]
        self.assertEqual([x["action"] for x in l], ["Viewed", "Added", "Signed in"])
        self.assertNotIn("Sample", str(l))

    def test_lists_match_the_tables(self):
        sql = (customers.ROOT / "customers.sql").read_text(encoding="utf-8")
        for l in (server.SEGMENT, customers.STATUS):
            self.assertIn("IN (" + ", ".join(f"'{x}'" for x in l) + ")", sql)


if __name__ == "__main__":
    unittest.main()
