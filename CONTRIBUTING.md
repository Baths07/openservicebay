# Contributing

English and Turkish are both welcome.

## Without coding

Fill in the "Suggest a fault" form. **Do not share number plates, VINs, customer names, customer quotes, photos or company documents.**

## Editing the guide

Turkish text is the key and English is the translation, so each entry needs both.

1. Find the system and symptom in `docs/mekanik.json`.
2. Fill in `ad` (name), `neden` (physical reason, 1-2 short sentences), `kontrol` (a measurable check), `formul` (formula, may be empty), `kaynak` (source) and `kosul` (conditions).
3. Add the English text to `docs/en.json`. If you don't write Turkish, open an issue and we will add it.
4. Run the tests: `python -m unittest` and `node --test test/cekirdek.test.mjs`

## File names

| File | Contents |
|---|---|
| `sunucu.py` | local server and database |
| `docs/cekirdek.js` | calculations and vibration analysis |
| `docs/obd.js` | OBD adapter |
| `docs/uygulama.js` | interface |
| `docs/kodlar.json` | fault codes |

## Rules

- The OBD side only reads. Changes that write to the car, clear codes or read the VIN are not accepted.
- No free text fields in records.
- Do not copy from closed manufacturer documents.
