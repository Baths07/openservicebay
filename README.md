# RattleTrace

A free, open-source helper for car workshops. It does two jobs:

1. **Finds the cause.** The car makes a noise or shakes. RattleTrace shows which part to check first, and why.
2. **Keeps the customer book.** Who came, with which car, and what they wanted. Everything is in one place and locked with a password.

It runs on your own computer. Nothing is sent to the internet. The screen is in English, with a Turkish option.

![Demo](images/demo.gif)

> **Not yet proven in a workshop.** The car and customers shown here are made up. It has not been tried on a real car or with a real OBD adapter, and neither a technician nor a security expert has reviewed it.

## What is on each page?

| Page | What it is for |
|---|---|
| **Customers** | Name, phone, plate, mileage, and what the customer wants. Search, add visits, mark the car as ready |
| **Guide** | Pick a problem or fault code and see what to check first |
| **Live** | See speed, engine speed and temperature from the car. Measure shaking with a phone |
| **Calculate** | Small calculators for wheels, brakes, bearings, bolts and springs |
| **Records** | Which faults are common, how long cars wait, and why. No customer details here |
| **Security** | How the data is protected, in plain words |

**Example:** at 100 km/h a wheel turns about 14 times per second. If the phone also feels 14 shakes per second, look at the wheel first.

![Customers](images/customers.png)

## Start it

You need Python 3.9 or newer.

```
pip install -r requirements.txt
python server.py
```

Open **Customers**, choose a name and a password, and press **Add 3 made-up customers to try it**.

**Web version:** host the `docs` folder over HTTPS (GitHub Pages works). It has the guide, live and calculate pages only. It has no customer book and keeps nothing.

## How is customer data protected?

| What could go wrong? | What we do | Standard or law |
|---|---|---|
| Someone steals the file | Name, phone, e-mail, plate and request are locked. Without a password they are only random letters | AES-256-GCM (NIST SP 800-38D) |
| Someone guesses the password | Each guess is slow on purpose. After 5 wrong tries there is a 5 minute wait | scrypt, OWASP settings |
| Someone leaves the screen open | Signs out after 15 minutes without use | KVKK 12, GDPR 32 |
| A worker looks at too much | Everyone has their own password and role. Who opened which record is written down | KVKK 12, GDPR 32 |
| Data is kept forever | Customers with no visit for 24 months are marked for deletion | KVKK 7, GDPR 5 |
| A customer asks for their data | Download or delete one customer with one button | KVKK 11, GDPR 15 and 17 |
| The customer does not know | Nothing is saved until the privacy notice has been given | KVKK 10, GDPR 13 |

KVKK is the Turkish data protection law. GDPR is the European one.

**This is not a certificate.** Before using it with real customers:

1. Get approval from your company and its data protection officer. Decide with them how long to keep records.
2. Turn on disk encryption (BitLocker on Windows).
3. Keep a copy of `customers.db` somewhere safe. The copy is locked too. Deleting a customer does not delete them from old copies.
4. Write the password down in a safe place. **If every password is lost, nobody can open the records.**
5. Use it on one computer only. Do not open it to a network or the internet.

Not locked: dates, mileage, vehicle type, visit status, and the names of the workers who sign in.

## The database

It uses SQL (SQLite). The tables are in [customers.sql](customers.sql):

```
customer  →  vehicle  →  visit
user         log
```

One customer can have several cars, and each car can have several visits. Fault records are in a separate file, `records.db`, with no names, phones or plates.

## OBD adapter

You need an ELM327 compatible adapter.

| Your device | Adapter | Browser |
|---|---|---|
| Android | Bluetooth LE | Chrome |
| Computer | USB, classic Bluetooth (COM) or Bluetooth LE | Chrome, Edge |
| iPhone | Not supported | Enter the speed by hand to measure vibration |

Only read commands are sent. It cannot clear codes, change settings or read the VIN. Cheap ELM327 clones may behave differently.

**Safety:** the driver must not look at the screen; let a passenger measure. Results are not a diagnosis. For brake or steering problems, contact a workshop before driving.

## Limits

- Phone sensors usually give about 60 samples per second, so vibration above 25 Hz is not visible.
- Faster vibration can show up at a wrong frequency. Measure again at a different speed.
- More than one part can match the same frequency.
- Live warning thresholds are generic and may not suit every car.
- The guide is ordered by condition. It is not a probability estimate.

## Tests

```
python -m unittest
node --test test/core.test.mjs
```

The customer tests check that the saved file contains no readable name, phone or plate. Bearing, spring and bolt calculations are checked against worked examples in *Shigley's Mechanical Engineering Design* (9th ed.).

## Contributing

You don't need to code: use the "Suggest a fault" form under Issues. See [CONTRIBUTING.md](CONTRIBUTING.md).

## Contact

- Email: [batuhanodabasoglu@gmail.com](mailto:batuhanodabasoglu@gmail.com)
- Website: [batuhanodabasoglu.com](https://batuhanodabasoglu.com)

## License

MIT
