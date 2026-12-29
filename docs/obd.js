// ELM327 compatible OBD-II reader. READ-ONLY: clear codes (04), control tests (08) and VIN (09) cannot be sent.
export const ALLOWED = /^(ATZ|ATE0|ATL0|ATS0|ATH0|ATSP0|ATDPN|0100|0104|0105|010C|010D|0142|03|07)$/;
const FAILED = /NO ?DATA|UNABLE|ERROR|STOPPED|\?/;
const lines = (m) => m.toUpperCase().split(/[\r\n]+/).map((s) => s.replace(/\s/g, "").replace(/^SEARCHING\.*/, "")).filter(Boolean);

/** "41 0C 1A F8" -> [0x1A, 0xF8]; null when there is no answer */
export function parseData(text, pid, count) {
  for (const s of lines(text)) {
    const i = s.indexOf("41" + pid);
    if (i === 0 && s.length >= 4 + count * 2) {
      const b = Array.from({ length: count }, (_, k) => parseInt(s.slice(4 + k * 2, 6 + k * 2), 16));
      if (b.every(Number.isFinite)) return b;
    }
  }
  return null;
}

/** Fault codes. can: on CAN the first byte is the number of codes. */
export function parseCodes(text, can, mode = "03") {
  if (FAILED.test(text.toUpperCase())) return [];
  const prefix = mode === "07" ? "47" : "43", messages = [];
  let current = -1;
  for (const s of lines(text)) {
    const c = s.match(/^([0-9A-F]):([0-9A-F]*)$/);
    if (c) { if (c[1] === "0" && current < 0) current = messages.push("") - 1; if (current >= 0) messages[current] += c[2]; }
    else if (s.startsWith(prefix)) messages.push(s);
  }
  const found = new Set();
  for (const s of messages) {
    if (!s.startsWith(prefix)) continue;
    const count = can ? parseInt(s.slice(2, 4), 16) : 3, data = s.slice(can ? 4 : 2);
    for (let i = 0; i < count; i++) {
      const h = data.slice(i * 4, i * 4 + 4);
      if (!/^[0-9A-F]{4}$/.test(h) || h === "0000") continue;
      const first = parseInt(h[0], 16);
      found.add("PCBU"[first >> 2] + (first & 3) + h.slice(1));
    }
  }
  return [...found];
}

export class Elm {
  constructor(line, timeout = 6000) { this.line = line; this.timeout = timeout; this.queue = Promise.resolve(); this.buffer = ""; line.onData((m) => this.#receive(m)); }
  #receive(m) { this.buffer += m.replace(/\0/g, ""); if (this.buffer.includes(">") && this.resolveAnswer) { const c = this.resolveAnswer; this.resolveAnswer = null; const t = this.buffer.split(">")[0]; this.buffer = ""; c(t); } }
  command(k) {
    if (!ALLOWED.test(k)) return Promise.reject(new Error("Command not allowed: " + k));
    const job = this.queue.then(() => new Promise((resolve, reject) => {
      this.buffer = "";
      const z = setTimeout(() => { this.resolveAnswer = null; reject(new Error("The device did not answer")); }, this.timeout);
      this.resolveAnswer = (t) => { clearTimeout(z); resolve(t); };
      Promise.resolve(this.line.write(k + "\r")).catch((e) => { clearTimeout(z); this.resolveAnswer = null; reject(e); });
    }));
    this.queue = job.catch(() => {});
    return job;
  }
  async start() {
    for (const k of ["ATZ", "ATE0", "ATL0", "ATS0", "ATH0", "ATSP0"]) await this.command(k);
    if (!parseData(await this.command("0100"), "00", 4)) throw new Error("The vehicle did not answer. Turn the ignition on.");
    this.can = parseInt((await this.command("ATDPN")).replace(/[^0-9A-F]/gi, "").slice(-1), 16) >= 6;
  }
  async read() {
    const get = async (p, n, f) => { const b = parseData(await this.command("01" + p), p, n); return b ? f(...b) : null; };
    return { rpm: await get("0C", 2, (a, b) => (a * 256 + b) / 4), speed: await get("0D", 1, (a) => a), temperature: await get("05", 1, (a) => a - 40), voltage: await get("42", 2, (a, b) => (a * 256 + b) / 1000), load: await get("04", 1, (a) => (a * 100) / 255) };
  }
  async readCodes() { return { stored: parseCodes(await this.command("03"), this.can), pending: parseCodes(await this.command("07"), this.can, "07") }; }
  close() { return this.line.close(); }
}

/** USB, or classic Bluetooth paired with the computer (Chrome, Edge) */
export async function serialLine(baudRate) {
  const port = await navigator.serial.requestPort();
  await port.open({ baudRate });
  const reader = port.readable.getReader(), writer = port.writable.getWriter(), decoder = new TextDecoder();
  let receive = () => {};
  const loop = (async () => { try { for (;;) { const { value, done } = await reader.read(); if (done) break; receive(decoder.decode(value, { stream: true })); } } catch { /* connection lost */ } })();
  return { onData: (f) => (receive = f), write: (s) => writer.write(new TextEncoder().encode(s)), async close() { await reader.cancel().catch(() => {}); await loop; reader.releaseLock(); await writer.close().catch(() => {}); await port.close().catch(() => {}); } };
}

/** Bluetooth LE adapter (Chrome on Android or desktop). Not supported on iPhone. */
export async function bleLine() {
  const services = [0xfff0, 0xffe0, 0x18f0, "e7810a71-73ae-499d-8c15-faa9aef0c3f2", "49535343-fe7d-4ae5-8fa9-9fafd205e455"];
  const device = await navigator.bluetooth.requestDevice({ acceptAllDevices: true, optionalServices: services });
  const gatt = await device.gatt.connect();
  let reader, writer;
  try {
    for (const s of await gatt.getPrimaryServices()) {
      const k = await s.getCharacteristics(), o = k.find((c) => c.properties.notify || c.properties.indicate), y = k.find((c) => c.properties.write || c.properties.writeWithoutResponse);
      if (o && y) { reader = o; writer = y; break; }
    }
    if (!reader) throw new Error("Device not recognised");
    await reader.startNotifications();
  } catch (e) { gatt.disconnect(); throw e; }
  const decoder = new TextDecoder();
  let receive = () => {};
  reader.addEventListener("characteristicvaluechanged", (e) => receive(decoder.decode(e.target.value)));
  return { onData: (f) => (receive = f), async write(s) { const b = new TextEncoder().encode(s); for (let i = 0; i < b.length; i += 20) await (writer.properties.write ? writer.writeValueWithResponse(b.slice(i, i + 20)) : writer.writeValueWithoutResponse(b.slice(i, i + 20))); }, async close() { gatt.disconnect(); } };
}

/** Simulated car for trying without a device: 100 km/h, two fault codes. */
export function simulatedLine() {
  let receive = () => {};
  const x = (n, u = 2) => Math.round(n).toString(16).toUpperCase().padStart(u, "0"), b = Date.now();
  const answers = { ATZ: "ELM327 v1.5", ATDPN: "A6", "0100": "4100BE3FA813", "03": "430201280301", "07": "4700" };
  return { onData: (f) => (receive = f), async close() {}, async write(s) {
    const k = s.trim(), t = (Date.now() - b) / 1000;
    const c = answers[k] ?? (k === "010C" ? "410C" + x((2150 + 25 * Math.sin(t)) * 4, 4) : k === "010D" ? "410D" + x(100) : k === "0105" ? "4105" + x(68 + 40 + Math.min(4, t / 10)) : k === "0142" ? "4142" + x(14100 + 60 * Math.sin(t / 2), 4) : k === "0104" ? "4104" + x(82 + 8 * Math.sin(t / 3)) : "OK");
    setTimeout(() => receive(c + "\r\r>"), 15);
  } };
}

/** Simulated phone measurement: vibration at a given frequency plus noise. */
export function simulatedVibration(hz, duration = 8, fs = 60) {
  return Array.from({ length: Math.round(duration * fs) }, (_, i) => { const t = i / fs, g = () => (Math.random() - 0.5) * 0.3; return { t, x: g(), y: 0.35 * Math.sin(2 * Math.PI * hz * t) + g(), z: 9.81 + 0.15 * Math.sin(2 * Math.PI * hz * t + 1) + g() }; });
}
