# Contributing

English and Turkish are both welcome.

## Without coding

Fill in the "Suggest a fault" form. **Do not share number plates, VINs, customer names, customer quotes, photos or company documents.**

## Editing the guide

English text is the key and `docs/tr.json` holds the Turkish translation.

1. Find the system and symptom in `docs/guide.json`.
2. Fill in `name`, `why` (physical reason, 1-2 short sentences), `check` (something measurable), `formula` (may be empty), `source` and `conditions`.
3. Add the Turkish text to `docs/tr.json`. If you don't write Turkish, open an issue and we will add it.
4. Run the tests: `python -m unittest` and `node --test test/core.test.mjs`

## Files

| File | Contents |
|---|---|
| `server.py` | local server and fault records |
| `customers.py` | customer records, passwords and encryption |
| `customers.sql` | tables of the customer database |
| `start.bat`, `start.sh` | one-step start |
| `docs/core.js` | calculations and vibration analysis |
| `docs/obd.js` | OBD adapter |
| `docs/app.js` | interface |
| `docs/customers.js` | customer screens |
| `docs/codes.json` | fault codes |

## Rules

- The OBD side only reads. Changes that write to the car, clear codes or read the VIN are not accepted.
- No free text and no customer details in fault records.
- Customer details are always encrypted before they are saved. Never put real customers in tests, screenshots or issues.
- Do not copy from closed manufacturer documents.
