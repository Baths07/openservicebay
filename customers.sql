-- Customer database. Columns marked "locked" hold encrypted bytes, never readable text.

CREATE TABLE user (
    name        TEXT PRIMARY KEY,
    role        TEXT NOT NULL CHECK (role IN ('Manager', 'Advisor')),
    salt        BLOB NOT NULL,
    wrapped_key BLOB NOT NULL            -- the data key, locked with this user's password
);

CREATE TABLE customer (
    id          TEXT PRIMARY KEY,
    name        BLOB NOT NULL,           -- locked
    phone       BLOB NOT NULL,           -- locked
    email       BLOB NOT NULL,           -- locked
    notice_date TEXT NOT NULL            -- day the privacy notice was given
);

CREATE TABLE vehicle (
    id          TEXT PRIMARY KEY,
    customer_id TEXT NOT NULL REFERENCES customer (id) ON DELETE CASCADE,
    plate       BLOB NOT NULL,           -- locked
    segment     TEXT NOT NULL CHECK (segment IN ('Small', 'Medium', 'Large', 'SUV', 'Light commercial', 'Electric'))
);

CREATE TABLE visit (
    id          TEXT PRIMARY KEY,
    vehicle_id  TEXT NOT NULL REFERENCES vehicle (id) ON DELETE CASCADE,
    day         TEXT NOT NULL,
    km          INTEGER NOT NULL CHECK (km BETWEEN 0 AND 2000000),
    request     BLOB NOT NULL,           -- locked
    status      TEXT NOT NULL CHECK (status IN ('Waiting', 'In work', 'Ready', 'Delivered'))
);

-- Who did what and when. No customer names here, only the record number.
CREATE TABLE log (
    id          INTEGER PRIMARY KEY,
    time        TEXT NOT NULL,
    user        TEXT NOT NULL,
    action      TEXT NOT NULL,
    customer_id TEXT NOT NULL
);

CREATE INDEX vehicle_customer ON vehicle (customer_id);
CREATE INDEX visit_vehicle ON visit (vehicle_id);
