<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/banner-dark.png">
  <img src="images/banner-light.png" alt="OpenServiceBay. Every part shakes at its own speed. A brake disc drawn in tiny letters.">
</picture>

[Türkçe](README.tr.md) · [Try it in the browser](https://baths07.github.io/openservicebay/)

A rattle is a clue. OpenServiceBay follows it back to the part that can cause it, and says what to check first and why. It also keeps the workshop's customer book, locked with a password.

It is free, it runs on your own computer, and nothing is sent to the internet. The screen is in English or Turkish, light or dark.

> **New, and not proven in a workshop yet.** The car and the customers shown here are made up. It has not been tried on a real car or with a real OBD adapter. No technician and no security expert has reviewed it.

![A short tour: customers, live data, guide and security](images/demo.gif)

## Start it

**Just the guide and the measurements?** Open the [web version](https://baths07.github.io/openservicebay/). Nothing to install, also on a phone. It has no customer book and keeps nothing.

**The full version, on your own computer:**

1. Install [Python](https://www.python.org/downloads/) 3.9 or newer. On Windows, tick "Add python.exe to PATH".
2. On this page press **Code**, then **Download ZIP**, and unzip it into a folder such as Documents.
3. Windows: open **start.bat**. macOS or Linux: open a terminal in the folder and run `sh start.sh`.

The first start needs the internet once, to install one package into a private `.venv` folder. After that it works without a connection. Your browser opens by itself. To stop, close the black window.

If you would rather do it by hand: `pip install -r requirements.txt`, then `python server.py`.

To look around safely:

1. Open **Customers**. Choose a name and a password.
2. Press **Add 3 made-up customers to try it**.
3. Open **Security** and see what a thief would find in the file.
4. Before you add your own fault records, open **Records** and press **Remove the made-up records**.

## Find the cause

**Start from the symptom.** Pick what the car is doing. You get the likely causes, the physical reason for each, and the first check.

**Read the car.** A small OBD adapter gives speed, engine speed, temperature and fault codes.

**Measure the shake.** At 100 km/h a wheel turns about 14 times a second. If a phone in the cabin also feels 14 shakes a second, look at the wheel first.

**Do the sums.** Wheel speed, brake heat, imbalance, bearing life, bolt preload and spring stress.

## Keep the customer book

![One made-up customer: contact details on the left, visits on the right](images/customers.png)

**It asks for customer details because a workshop cannot open a job without them.** Name, phone, plate, mileage and the request are required. E-mail is optional. It never asks for an ID number, bank details or health information.

- Find anyone by name, phone or plate.
- Mark each car as waiting, in work, ready or delivered.
- Give every worker their own password. Advisors add and edit. Only managers delete, download and manage users.

The **Records** page is separate. It shows which faults are common and why cars wait, with no names, phones or plates.

## How the data is protected

| If this happens | This is what we do | Based on |
|---|---|---|
| Someone steals the file | Names, phones, e-mails, plates and requests are locked. Without a password they cannot be read | AES-256-GCM, NIST SP 800-38D |
| Someone guesses the password | Each guess is slow on purpose. Five wrong tries mean a five minute wait | scrypt, OWASP |
| Someone leaves the screen open | It signs out after 15 minutes without use | KVKK 12, GDPR 32 |
| A worker looks at too much | Who opened which record is written down | KVKK 12, GDPR 32 |
| Data is kept forever | Customers with no visit for 24 months are marked for deletion | KVKK 7, GDPR 5 |
| A customer asks for their data | A manager downloads or deletes it with one button. The downloaded file is not locked | KVKK 11, GDPR 15 and 17 |
| The customer does not know | Nothing is saved until the privacy notice has been given | KVKK 10, GDPR 13 |

KVKK is the Turkish data protection law, GDPR the European one. The numbers are the articles.

Not locked: dates, mileage, vehicle type, visit status, and the names of the workers who sign in.

### Before you use real customers

This follows the rules above, but it is **not a certificate**.

1. Get approval from your company and its data protection officer. Decide with them how long to keep records.
2. Write the password down somewhere safe. **If every password is lost, nobody can open the records.**
3. Turn on disk encryption (BitLocker on Windows).
4. Keep a copy of `customers.db` in a safe place. The copy is locked too, but a customer you delete stays in old copies.
5. Use it on one computer only. Do not open it to a network or the internet.
6. Keep the folder where only you can read it. On a shared computer, use your own Windows, macOS or Linux account.
7. Give a password only to people you trust. Everyone with a password can open the whole file with other tools; "Advisor" is a limit inside the app. A removed user's old password still opens old copies of the file.

More in [SECURITY.md](SECURITY.md).

## Under the hood

The customer book is an SQL database (SQLite). Its tables are in [customers.sql](customers.sql):

```
CUSTOMER ──< VEHICLE ──< VISIT        USER        LOG
who          which car   what and     who may     who did
                         when         sign in     what
```

One customer can have several cars, and each car several visits. The fault records live in their own file, `records.db`.

**Web version:** put the `docs` folder on any HTTPS host. On GitHub: fork this project, then Settings, Pages, branch `main`, folder `/docs`. It has the guide, live and calculate pages. It has no customer book and keeps nothing.

## Make it yours

- **Faults and causes:** edit `docs/guide.json`. The Turkish text is in `docs/tr.json`. [CONTRIBUTING.md](CONTRIBUTING.md) explains the fields.
- **Fault codes:** edit `docs/codes.json`.
- **Waiting times, lock time, how long to keep records:** the first lines of `customers.py` and `server.py`. `KEEP_MONTHS` is in both files. The security page says 5 tries, 15 minutes and 24 months, so change that text too.
- **Colours:** the `:root` line in `docs/style.css`.
- **Contact address in the footer:** the last lines of `docs/index.html`. Change it if you publish your own copy.

## If something goes wrong

| You see | Do this |
|---|---|
| OpenServiceBay needs Python 3.9 or newer | Install Python, tick "Add python.exe to PATH", open start.bat again |
| Unzip the whole folder first | You opened start.bat inside the ZIP. Unzip it, then open it from the new folder |
| Port 8765 cannot be used | It is probably open already: go to http://127.0.0.1:8765. Otherwise run `start.bat 8770` or `sh start.sh 8770` |
| Could not install the package | Check the internet connection and start again. A company network may block it |
| One extra package is needed to lock customer data | Run `pip install -r requirements.txt`, or use start.bat |
| OpenServiceBay does not answer | The black window was closed. Start it again |
| Too many wrong tries | Wait 5 minutes |
| A saved record is damaged | Stop OpenServiceBay and put back your copy of `customers.db` |
| An option removed from the guide is still used by old records | Put the option back in `docs/guide.json`, or move `records.db` elsewhere |
| No motion sensor | Open the web version on a phone |
| The vehicle did not answer | Turn the ignition on. Then try another speed, such as 115200 |
| Forgotten password | Another manager can remove you and add you again. If every password is lost, the records stay locked |

## Costs

OpenServiceBay is free and has no account or subscription. An OBD adapter is the only thing you might buy.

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
- Searching opens every record, so a very large customer book will be slow. It was only tried with a few made-up customers.
- `start.sh` was checked with a stand-in for Python, not on a real Mac or Linux computer.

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

MIT. The fonts, Fraunces and Josefin Sans, have their own [open licence](docs/fonts).
