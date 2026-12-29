import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { canliYorum, esle, hesaplar as h, nedenler, titresim } from "../docs/cekirdek.js";
import { Elm, IZINLI, kodlar, sahteHat, sahteTitresim, veri } from "../docs/obd.js";
const oku = (f) => JSON.parse(readFileSync(new URL("../docs/" + f, import.meta.url), "utf8"));
const M = oku("mekanik.json"), K = oku("kodlar.json"), EN = oku("en.json");
const yakin = (a, b, p = 0.01) => assert.ok(Math.abs(a - b) <= Math.abs(b) * p, `${a} != ${b}`);
const LBF = 4.4482216, IN = 25.4;

test("Shigley Örnek 11-1: 5000 saat rulman ömrü", () => yakin(h.rulman({ c: 3211, p: 400, devir: 1725 }), 5000));
test("Shigley Örnek 10-1: yay teli gerilmesi 146 kpsi", () => yakin(h.yay({ kuvvet: 6.46 * LBF, ortcap: 0.4 * IN, tel: 0.037 * IN }) / 6.894757, 146));
test("Shigley Bölüm 8: 3750 lbf·in tork, 25 kip ön yük", () => yakin(h.civata({ tork: 3750 * 0.1129848, cap: 0.75 * IN, k: 0.2 }), (25000 * LBF) / 1000));
test("Fren ve teker elle hesapla aynı", () => { yakin(h.teker({ hiz: 100, yaricap: 0.32 }), 13.82); const f = h.fren({ hiz: 100, kutle: 1800, disk: 8 }); yakin(f.kj, 694.4); yakin(f.derece, 60.8); });

test("OBD canlı veri çözülür", () => {
  assert.deepEqual(veri("41 0C 1A F8\r\r", "0C", 2), [0x1a, 0xf8]);
  assert.deepEqual(veri("SEARCHING...\r41 0D 64\r", "0D", 1), [100]);
  for (const m of ["NO DATA", "41 0C 1A", "", "7F 01 12"]) assert.equal(veri(m, "0C", 2), null);
});
test("Arıza kodları: CAN, eski protokol, çok satır, iki beyin, boş", () => {
  assert.deepEqual(kodlar("43 01 01 33", true), ["P0133"]);
  assert.deepEqual(kodlar("43 01 33 00 00 00 00", false), ["P0133"]);
  assert.deepEqual(kodlar("008\r0:430301280301\r1:C100AAAAAAAAAA\r", true), ["P0128", "P0301", "U0100"]);
  assert.deepEqual(kodlar("43010128\r43010500\r", true), ["P0128", "P0500"]);
  for (const m of ["4300", "NO DATA", "UNABLE TO CONNECT", "?"]) assert.deepEqual(kodlar(m, true), []);
  assert.deepEqual(kodlar("4701 0420", true, "07"), ["P0420"]);
});
test("Yazma, silme ve şasi komutları gönderilemez", async () => {
  const giden = [], hat = { alinca() {}, yaz: (s) => giden.push(s), kapat() {} }, e = new Elm(hat);
  for (const k of ["04", "0902", "0800", "2F", "ATSH7E0", "03\r04", "010C\n04"]) { assert.ok(!IZINLI.test(k), k); await assert.rejects(e.komut(k)); }
  assert.deepEqual(giden, []);
});
test("Cihaz susarsa hata verir, takılmaz", async () => { const e = new Elm({ alinca() {}, yaz() {}, kapat() {} }, 20); await assert.rejects(e.komut("ATZ"), /cevap vermedi/); await assert.rejects(e.komut("ATE0"), /cevap vermedi/); });
test("Parça parça gelen cevap birleşir", async () => { let al; const e = new Elm({ alinca: (f) => (al = f), yaz() { for (const p of ["41 0", "D 6", "4\r\r", ">"]) setTimeout(() => al(p), 1); }, kapat() {} }); assert.deepEqual(veri(await e.komut("010D"), "0D", 1), [100]); });

test("Uçtan uca: sahte araç + titreşim = teker", async () => {
  const e = new Elm(sahteHat()); await e.baslat();
  assert.equal(e.can, true);
  const d = await e.oku(), a = await e.arizalar();
  assert.equal(d.hiz, 100); yakin(d.devir, 2150, 0.02); yakin(d.gerilim, 14.1, 0.02);
  assert.deepEqual(a, { kayitli: ["P0128", "P0301"], bekleyen: [] });
  const t = titresim(sahteTitresim(h.teker({ hiz: d.hiz, yaricap: 0.32 })));
  assert.ok(t.belirgin); yakin(t.hz, 13.82, 0.02);
  assert.equal(esle(t.hz, { ...d, yaricap: 0.32 }, t.ust)[0].ad, "Teker, 1 kat");
});
test("Titreşim: gürültüde sonuç uydurmaz, kısa ölçümü reddeder", () => {
  for (let i = 0; i < 40; i++) assert.equal(titresim(sahteTitresim(0)).belirgin, false);
  assert.ok(titresim(sahteTitresim(10, 2)).hata);
});
test("Titreşim: düzensiz örnekleme ve farklı frekanslar", () => {
  for (const f of [6, 9.3, 17, 24]) { const s = sahteTitresim(f).filter((_, i) => i % 11 !== 3); yakin(titresim(s).hz, f, 0.03); }
});
test("Sensörün göremediği frekans eşleşme sayılmaz", () => assert.equal(esle(36, { devir: 2160 }, 27).find((a) => a.ad === "Motor, 1 kat").uyuyor, false));
test("Canlı yorum", () => { assert.equal(canliYorum({ sicaklik: 90, gerilim: 14, devir: 800 }).length, 0); assert.equal(canliYorum({ sicaklik: 118, gerilim: 12, devir: 800 }).length, 2); assert.equal(canliYorum({ sicaklik: null, gerilim: null, devir: null }).length, 0); });

test("Neden sırası: önce arıza kodu, sonra koşul", () => {
  assert.equal(nedenler(M, "Fren", "Titreme", "Sıcakken")[0].ad, "Diskte ısıl bozulma");
  assert.equal(nedenler(M, "Fren", "Titreme", "Sıcakken", "Disk salgısı")[0].ad, "Disk salgısı");
});
test("Her arıza kodu rehberde var olan bir nedene gider", () => { for (const [k, v] of Object.entries(K)) { assert.match(k, /^[PCBU][0-3][0-9A-F]{3}$/); const l = M[v.sistem]?.[v.belirti]; assert.ok(l, k); if (v.neden) assert.ok(l.some((n) => n.ad === v.neden), k); } });
test("İngilizce çeviri eksiksiz", () => {
  const s = new Set(), ekle = (x) => x && s.add(x);
  for (const [a, b] of Object.entries(M)) { ekle(a); for (const [c, l] of Object.entries(b)) { ekle(c); for (const n of l) { [n.ad, n.neden, n.kontrol, ...n.kosul].forEach(ekle); if (!/^Shigley [\d]+$/.test(n.kaynak)) ekle(n.kaynak); } } }
  for (const v of Object.values(K)) ekle(v.ad);
  const html = readFileSync(new URL("../docs/index.html", import.meta.url), "utf8");
  for (const m of html.matchAll(/data-t[^>]*>([^<]+)</g)) ekle(m[1].trim());
  for (const m of readFileSync(new URL("../docs/uygulama.js", import.meta.url), "utf8").matchAll(/\bt\("([^"]+)"\)/g)) ekle(m[1]);
  for (const f of ["cekirdek.js", "obd.js"]) for (const m of readFileSync(new URL("../docs/" + f, import.meta.url), "utf8").matchAll(/(?:ad|hata): "([^"]+)"|new Error\("([^"]+)"\)/g)) ekle(m[1] || m[2]);
  const ui = readFileSync(new URL("../docs/uygulama.js", import.meta.url), "utf8"), py = readFileSync(new URL("../sunucu.py", import.meta.url), "utf8");
  for (const m of ui.slice(ui.indexOf("const HESAP"), ui.indexOf("function hesapKur")).matchAll(/ad: "([^"]+)"|\["([^"]+)", "/g)) ekle(m[1] || m[2]);
  for (const m of ui.matchAll(/cubuk\("([^"]+)"|, "(Tüm [^"]+)"\)/g)) ekle(m[1] || m[2]);
  for (const m of py.matchAll(/^(?:SEGMENT|KM|KOSUL|BEKLEME|EK_BULGU) = \[(.+)\]/gm)) for (const x of m[1].matchAll(/"([^"]+)"/g)) ekle(x[1]);
  assert.deepEqual([...s].filter((x) => !EN[x]), []);
});
