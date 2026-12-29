# RattleTrace

An open-source guide that links car symptoms to their mechanical causes. It reads live data from an OBD-II adapter, measures vibration with a phone, and traces the rattle to the part that causes it. **It stores no customer data.**

The interface is in English, with a Turkish option.

![Demo](images/demo.gif)

> The car in the demo is a built-in simulator. This project has not yet been tried on a real car or with a real OBD adapter, and no technician has reviewed the guide yet.

## What it does

| Section | Purpose |
|---|---|
| **Guide** | Pick a symptom or fault code and see what to check first, with the physical reason |
| **Live** | Read speed, rpm, coolant temperature, voltage and fault codes. Measure vibration and see which rotating part it matches |
| **Calculate** | Wheel frequency, brake heat, imbalance, bearing life, bolt preload, spring stress |
| **Summary** | Local version only: most common causes, waiting reasons and durations |

**Example:** at 100 km/h a wheel (0.32 m radius) turns 13.8 times per second. If the phone also measures 13.8 Hz, check the wheel, disc and balance first.

## Run it

**Local version, keeps records** (Python 3.9+, no packages needed):

```
python server.py
```

**Web version only:** host the `docs` folder over HTTPS. For GitHub Pages: Settings → Pages → `main` / `docs`. It keeps no records and sends no data anywhere. Phones need HTTPS for the motion sensor and Bluetooth.

## OBD adapter

You need an ELM327 compatible adapter.

| Your device | Adapter | Browser |
|---|---|---|
| Android | Bluetooth LE | Chrome |
| Computer | USB, classic Bluetooth (COM) or Bluetooth LE | Chrome, Edge |
| iPhone | Not supported | Enter the speed by hand to measure vibration |

Only read commands are sent. Clearing codes, running control tests and reading the VIN are blocked in code and covered by tests. Cheap ELM327 clones may behave differently.

**Safety:** the driver must not look at the screen; let a passenger measure. Results are not a diagnosis. For brake or steering problems, contact a workshop before driving.

## Limits

- Phone sensors usually give about 60 samples per second, so vibration above 25 Hz is not visible.
- Faster vibration can show up at a wrong frequency. Measure again at a different speed.
- More than one part can match the same frequency.
- Live warning thresholds are generic and may not suit every car.
- The guide is ordered by condition. It is not a probability estimate.

## Privacy by design

- Records have no free text. Both the server and the database reject values that are not in the list.
- Name, phone, number plate, VIN, work order number, staff names and customer quotes are never asked for.
- It keeps the month instead of the date, a mileage range instead of the mileage, and a vehicle type instead of the model.
- Groups smaller than 5 are hidden and counts are rounded to 5. Records older than 24 months are deleted at startup.
- OBD and vibration data is never saved.

These measures reduce risk but do not by themselves make you compliant with GDPR or the Turkish KVKK. Someone with direct database access could still guess a vehicle by combining it with other records. Real use needs approval from your data protection officer, access control and disk encryption. The local version has no login; do not expose it to the internet.

## Tests

```
python -m unittest
node --test test/core.test.mjs
```

Bearing, spring and bolt calculations are checked against worked examples in *Shigley's Mechanical Engineering Design* (9th ed.).

## Contributing

You don't need to code: use the "Suggest a fault" form under Issues. See [CONTRIBUTING.md](CONTRIBUTING.md).

## Contact

- Email: [batuhanodabasoglu@gmail.com](mailto:batuhanodabasoglu@gmail.com)
- Website: [batuhanodabasoglu.com](https://batuhanodabasoglu.com)

## License

MIT
