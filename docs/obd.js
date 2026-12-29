// ELM327 compatible OBD-II reader. READ-ONLY: clear codes (04), control tests (08) and VIN (09) cannot be sent.
export const IZINLI = /^(ATZ|ATE0|ATL0|ATS0|ATH0|ATSP0|ATDPN|0100|0104|0105|010C|010D|0142|03|07)$/;
const HATA = /NO ?DATA|UNABLE|ERROR|STOPPED|\?/;
const satirlar = (m) => m.toUpperCase().split(/[\r\n]+/).map((s) => s.replace(/\s/g, "").replace(/^SEARCHING\.*/, "")).filter(Boolean);

/** "41 0C 1A F8" -> [0x1A, 0xF8]; null when there is no answer */
export function veri(metin, pid, adet) {
  for (const s of satirlar(metin)) {
    const i = s.indexOf("41" + pid);
    if (i === 0 && s.length >= 4 + adet * 2) {
      const b = Array.from({ length: adet }, (_, k) => parseInt(s.slice(4 + k * 2, 6 + k * 2), 16));
      if (b.every(Number.isFinite)) return b;
    }
  }
  return null;
}

/** Fault codes. can: on CAN the first byte is the number of codes. */
export function kodlar(metin, can, mod = "03") {
  if (HATA.test(metin.toUpperCase())) return [];
  const bas = mod === "07" ? "47" : "43", mesaj = [];
  let uzun = -1;
  for (const s of satirlar(metin)) {
    const c = s.match(/^([0-9A-F]):([0-9A-F]*)$/);
    if (c) { if (c[1] === "0" && uzun < 0) uzun = mesaj.push("") - 1; if (uzun >= 0) mesaj[uzun] += c[2]; }
    else if (s.startsWith(bas)) mesaj.push(s);
  }
  const sonuc = new Set();
  for (const s of mesaj) {
    if (!s.startsWith(bas)) continue;
    const adet = can ? parseInt(s.slice(2, 4), 16) : 3, veri = s.slice(can ? 4 : 2);
    for (let i = 0; i < adet; i++) {
      const h = veri.slice(i * 4, i * 4 + 4);
      if (!/^[0-9A-F]{4}$/.test(h) || h === "0000") continue;
      const ilk = parseInt(h[0], 16);
      sonuc.add("PCBU"[ilk >> 2] + (ilk & 3) + h.slice(1));
    }
  }
  return [...sonuc];
}

export class Elm {
  constructor(hat, bekle = 6000) { this.hat = hat; this.bekle = bekle; this.sira = Promise.resolve(); this.tampon = ""; hat.alinca((m) => this.#al(m)); }
  #al(m) { this.tampon += m.replace(/\0/g, ""); if (this.tampon.includes(">") && this.coz) { const c = this.coz; this.coz = null; const t = this.tampon.split(">")[0]; this.tampon = ""; c(t); } }
  komut(k) {
    if (!IZINLI.test(k)) return Promise.reject(new Error("Bu komuta izin yok: " + k));
    const is = this.sira.then(() => new Promise((tamam, red) => {
      this.tampon = "";
      const z = setTimeout(() => { this.coz = null; red(new Error("Cihaz cevap vermedi")); }, this.bekle);
      this.coz = (t) => { clearTimeout(z); tamam(t); };
      Promise.resolve(this.hat.yaz(k + "\r")).catch((e) => { clearTimeout(z); this.coz = null; red(e); });
    }));
    this.sira = is.catch(() => {});
    return is;
  }
  async baslat() {
    for (const k of ["ATZ", "ATE0", "ATL0", "ATS0", "ATH0", "ATSP0"]) await this.komut(k);
    if (!veri(await this.komut("0100"), "00", 4)) throw new Error("Araç cevap vermedi. Kontağı aç.");
    this.can = parseInt((await this.komut("ATDPN")).replace(/[^0-9A-F]/gi, "").slice(-1), 16) >= 6;
  }
  async oku() {
    const al = async (p, n, f) => { const b = veri(await this.komut("01" + p), p, n); return b ? f(...b) : null; };
    return { devir: await al("0C", 2, (a, b) => (a * 256 + b) / 4), hiz: await al("0D", 1, (a) => a), sicaklik: await al("05", 1, (a) => a - 40), gerilim: await al("42", 2, (a, b) => (a * 256 + b) / 1000), yuk: await al("04", 1, (a) => (a * 100) / 255) };
  }
  async arizalar() { return { kayitli: kodlar(await this.komut("03"), this.can), bekleyen: kodlar(await this.komut("07"), this.can, "07") }; }
  kapat() { return this.hat.kapat(); }
}

/** USB, or classic Bluetooth paired with the computer (Chrome, Edge) */
export async function seriHat(hiz) {
  const port = await navigator.serial.requestPort();
  await port.open({ baudRate: hiz });
  const oku = port.readable.getReader(), yaz = port.writable.getWriter(), kod = new TextDecoder();
  let al = () => {};
  const dongu = (async () => { try { for (;;) { const { value, done } = await oku.read(); if (done) break; al(kod.decode(value, { stream: true })); } } catch { /* connection lost */ } })();
  return { alinca: (f) => (al = f), yaz: (s) => yaz.write(new TextEncoder().encode(s)), async kapat() { await oku.cancel().catch(() => {}); await dongu; oku.releaseLock(); await yaz.close().catch(() => {}); await port.close().catch(() => {}); } };
}

/** Bluetooth LE adapter (Chrome on Android or desktop). Not supported on iPhone. */
export async function bleHat() {
  const servisler = [0xfff0, 0xffe0, 0x18f0, "e7810a71-73ae-499d-8c15-faa9aef0c3f2", "49535343-fe7d-4ae5-8fa9-9fafd205e455"];
  const cihaz = await navigator.bluetooth.requestDevice({ acceptAllDevices: true, optionalServices: servisler });
  const gatt = await cihaz.gatt.connect();
  let oku, yaz;
  try {
    for (const s of await gatt.getPrimaryServices()) {
      const k = await s.getCharacteristics(), o = k.find((c) => c.properties.notify || c.properties.indicate), y = k.find((c) => c.properties.write || c.properties.writeWithoutResponse);
      if (o && y) { oku = o; yaz = y; break; }
    }
    if (!oku) throw new Error("Bu cihaz tanınmadı");
    await oku.startNotifications();
  } catch (e) { gatt.disconnect(); throw e; }
  const kod = new TextDecoder();
  let al = () => {};
  oku.addEventListener("characteristicvaluechanged", (e) => al(kod.decode(e.target.value)));
  return { alinca: (f) => (al = f), async yaz(s) { const b = new TextEncoder().encode(s); for (let i = 0; i < b.length; i += 20) await (yaz.properties.write ? yaz.writeValueWithResponse(b.slice(i, i + 20)) : yaz.writeValueWithoutResponse(b.slice(i, i + 20))); }, async kapat() { gatt.disconnect(); } };
}

/** Simulated car for trying without a device: 100 km/h, two fault codes. */
export function sahteHat() {
  let al = () => {};
  const x = (n, u = 2) => Math.round(n).toString(16).toUpperCase().padStart(u, "0"), b = Date.now();
  const cevap = { ATZ: "ELM327 v1.5", ATDPN: "A6", "0100": "4100BE3FA813", "03": "430201280301", "07": "4700" };
  return { alinca: (f) => (al = f), async kapat() {}, async yaz(s) {
    const k = s.trim(), t = (Date.now() - b) / 1000;
    const c = cevap[k] ?? (k === "010C" ? "410C" + x((2150 + 25 * Math.sin(t)) * 4, 4) : k === "010D" ? "410D" + x(100) : k === "0105" ? "4105" + x(68 + 40 + Math.min(4, t / 10)) : k === "0142" ? "4142" + x(14100 + 60 * Math.sin(t / 2), 4) : k === "0104" ? "4104" + x(82 + 8 * Math.sin(t / 3)) : "OK");
    setTimeout(() => al(c + "\r\r>"), 15);
  } };
}

/** Simulated phone measurement: vibration at a given frequency plus noise. */
export function sahteTitresim(hz, sure = 8, fs = 60) {
  return Array.from({ length: Math.round(sure * fs) }, (_, i) => { const t = i / fs, g = () => (Math.random() - 0.5) * 0.3; return { t, x: g(), y: 0.35 * Math.sin(2 * Math.PI * hz * t) + g(), z: 9.81 + 0.15 * Math.sin(2 * Math.PI * hz * t + 1) + g() }; });
}
