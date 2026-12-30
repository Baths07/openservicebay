import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { liveWarnings, matchParts, calc as h, causesFor, analyseVibration } from "../docs/core.js";
import { Elm, ALLOWED, parseCodes, simulatedLine, simulatedVibration, parseData } from "../docs/obd.js";
const load = (f) => JSON.parse(readFileSync(new URL("../docs/" + f, import.meta.url), "utf8"));
const GUIDE = load("guide.json"), CODES = load("codes.json"), TR = load("tr.json");
const near = (a, b, p = 0.01) => assert.ok(Math.abs(a - b) <= Math.abs(b) * p, `${a} != ${b}`);
const LBF = 4.4482216, IN = 25.4;

test("Shigley Example 11-1: 5000 h bearing life", () => near(h.bearing({ c: 3211, p: 400, rpm: 1725 }), 5000));
test("Shigley Example 10-1: 146 kpsi spring wire stress", () => near(h.spring({ force: 6.46 * LBF, meanDiameter: 0.4 * IN, wire: 0.037 * IN }) / 6.894757, 146));
test("Shigley Chapter 8: 3750 lbf·in torque, 25 kip preload", () => near(h.bolt({ torque: 3750 * 0.1129848, diameter: 0.75 * IN, k: 0.2 }), (25000 * LBF) / 1000));
test("Brake and wheel match hand calculation", () => { near(h.wheel({ speed: 100, radius: 0.32 }), 13.82); const f = h.brake({ speed: 100, mass: 1800, disc: 8 }); near(f.kj, 694.4); near(f.degrees, 60.8); });

test("Decodes live OBD data", () => {
  assert.deepEqual(parseData("41 0C 1A F8\r\r", "0C", 2), [0x1a, 0xf8]);
  assert.deepEqual(parseData("SEARCHING...\r41 0D 64\r", "0D", 1), [100]);
  for (const m of ["NO DATA", "41 0C 1A", "", "7F 01 12"]) assert.equal(parseData(m, "0C", 2), null);
});
test("Fault codes: CAN, older protocols, multi-line, two ECUs, empty", () => {
  assert.deepEqual(parseCodes("43 01 01 33", true), ["P0133"]);
  assert.deepEqual(parseCodes("43 01 33 00 00 00 00", false), ["P0133"]);
  assert.deepEqual(parseCodes("008\r0:430301280301\r1:C100AAAAAAAAAA\r", true), ["P0128", "P0301", "U0100"]);
  assert.deepEqual(parseCodes("43010128\r43010500\r", true), ["P0128", "P0500"]);
  for (const m of ["4300", "NO DATA", "UNABLE TO CONNECT", "?"]) assert.deepEqual(parseCodes(m, true), []);
  assert.deepEqual(parseCodes("4701 0420", true, "07"), ["P0420"]);
});
test("Write, clear and VIN commands cannot be sent", async () => {
  const sent = [], line = { onData() {}, write: (s) => sent.push(s), close() {} }, e = new Elm(line);
  for (const k of ["04", "0902", "0800", "2F", "ATSH7E0", "03\r04", "010C\n04"]) { assert.ok(!ALLOWED.test(k), k); await assert.rejects(e.command(k)); }
  assert.deepEqual(sent, []);
});
test("A silent device gives an error, not a hang", async () => { const e = new Elm({ onData() {}, write() {}, close() {} }, 20); await assert.rejects(e.command("ATZ"), /did not answer/); await assert.rejects(e.command("ATE0"), /did not answer/); });
test("Joins answers that arrive in pieces", async () => { let send; const e = new Elm({ onData: (f) => (send = f), write() { for (const p of ["41 0", "D 6", "4\r\r", ">"]) setTimeout(() => send(p), 1); }, close() {} }); assert.deepEqual(parseData(await e.command("010D"), "0D", 1), [100]); });

test("End to end: simulated car + vibration = wheel", async () => {
  const e = new Elm(simulatedLine()); await e.start();
  assert.equal(e.can, true);
  const d = await e.read(), a = await e.readCodes();
  assert.equal(d.speed, 100); near(d.rpm, 2150, 0.02); near(d.voltage, 14.1, 0.02);
  assert.deepEqual(a, { stored: ["P0128", "P0301"], pending: [] });
  const t = analyseVibration(simulatedVibration(h.wheel({ speed: d.speed, radius: 0.32 })));
  assert.ok(t.clear); near(t.hz, 13.82, 0.02);
  assert.equal(matchParts(t.hz, { ...d, radius: 0.32 }, t.maxHz)[0].name, "Wheel, 1st order");
});
test("Vibration: finds nothing in noise, rejects short input", () => {
  for (let i = 0; i < 40; i++) assert.equal(analyseVibration(simulatedVibration(0)).clear, false);
  assert.ok(analyseVibration(simulatedVibration(10, 2)).error);
});
test("Vibration: uneven sampling and several frequencies", () => {
  for (const f of [6, 9.3, 17, 24]) { const s = simulatedVibration(f).filter((_, i) => i % 11 !== 3); near(analyseVibration(s).hz, f, 0.03); }
});
test("Frequencies beyond the sensor do not count as a match", () => assert.equal(matchParts(36, { rpm: 2160 }, 27).find((a) => a.name === "Engine, 1st order").matches, false));
test("Live warnings", () => { assert.equal(liveWarnings({ temperature: 90, voltage: 14, rpm: 800 }).length, 0); assert.equal(liveWarnings({ temperature: 118, voltage: 12, rpm: 800 }).length, 2); assert.equal(liveWarnings({ temperature: null, voltage: null, rpm: null }).length, 0); });

test("Cause order: fault code first, then condition", () => {
  assert.equal(causesFor(GUIDE, "Brakes", "Vibration", "When hot")[0].name, "Thermal distortion of the disc");
  assert.equal(causesFor(GUIDE, "Brakes", "Vibration", "When hot", "Disc runout")[0].name, "Disc runout");
});
test("Every fault code points to an existing cause", () => { for (const [k, v] of Object.entries(CODES)) { assert.match(k, /^[PCBU][0-3][0-9A-F]{3}$/); const l = GUIDE[v.system]?.[v.symptom]; assert.ok(l, k); if (v.cause) assert.ok(l.some((n) => n.name === v.cause), k); } });
test("Turkish translation is complete", () => {
  const s = new Set(), add = (x) => x && s.add(x), read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
  for (const [a, b] of Object.entries(GUIDE)) { add(a); for (const [c, l] of Object.entries(b)) { add(c); for (const n of l) { [n.name, n.why, n.check, ...n.conditions].forEach(add); if (!/^Shigley [\d]+$/.test(n.source)) add(n.source); if (/[a-z]{5}/.test(n.formula)) add(n.formula); } } }
  for (const v of Object.values(CODES)) add(v.name);
  for (const m of read("docs/index.html").matchAll(/data-t[^>]*>([^<]+)</g)) add(m[1].trim());
  const app = read("docs/app.js");
  for (const m of app.matchAll(/\bt\("([^"]+)"\)/g)) add(m[1]);
  for (const f of ["core.js", "obd.js"]) for (const m of read("docs/" + f).matchAll(/(?:name|error): "([^"]+)"|new Error\("([^"]+)"\)/g)) add(m[1] || m[2]);
  for (const m of app.slice(app.indexOf("const CALCULATIONS"), app.indexOf("function renderCalculations")).matchAll(/name: "([^"]+)"|\["([^"]+)", "/g)) add(m[1] || m[2]);
  for (const m of app.matchAll(/bars\("([^"]+)"|, "(All [^"]+)"\)/g)) add(m[1] || m[2]);
  const pages = read("docs/customers.js"), customers = read("customers.py");
  for (const m of pages.matchAll(/"([A-Z][^"<>]*)"|stat\([^,]+, "([^"]+)"/g)) add(m[1] || m[2]);
  for (const m of customers.matchAll(/Problem\(\d+, "([^"]+)"|log\(c, [^"\n]*?"([A-Z][^"]+)"|"(?:edit|add_visit|delete)": "([^"]+)"/g)) add(m[1] || m[2] || m[3]);
  for (const m of read("server.py").matchAll(/^(?:SEGMENT|KM|CONDITION|WAIT_REASON|EXTRA_CAUSES) = \[(.+)\]/gm)) for (const x of m[1].matchAll(/"([^"]+)"/g)) add(x[1]);
  assert.ok(s.size > 200);
  assert.deepEqual([...s].filter((x) => !TR[x] && x !== "SUV"), []);
});
test("No Turkish outside tr.json", () => {
  for (const f of ["server.py", "customers.py", "customers.sql", "test_server.py", "test_customers.py", "docs/customers.js", "README.md", "SECURITY.md", "CONTRIBUTING.md", ".github/ISSUE_TEMPLATE/suggest-a-fault.yml", "docs/index.html", "docs/app.js", "docs/core.js", "docs/obd.js", "docs/style.css", "docs/guide.json", "docs/codes.json"])
    assert.equal(readFileSync(new URL("../" + f, import.meta.url), "utf8").replace("[T\u00fcrk\u00e7e](README.tr.md)", "").match(/[\u011f\u0131\u015f\u011e\u0130\u015e\u00e7\u00f6\u00fc]/g), null, f);
});
