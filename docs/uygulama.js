import { canliYorum, esle, hesaplar, nedenler, titresim } from "./cekirdek.js";
import { Elm, bleHat, sahteHat, sahteTitresim, seriHat } from "./obd.js";

const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)], F = $("#f").elements;
const E = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const al = async (yol, v) => { const r = await fetch(yol, v && { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(v) }), j = await r.json(); if (!r.ok) throw new Error(j.hata); return j; };
const [M, K, EN] = await Promise.all(["mekanik.json", "kodlar.json", "en.json"].map((f) => al(f)));
let dil = /^tr/i.test(navigator.language) ? "tr" : "en", L = null, sonId, elm = null, son = {}, gecmis = [], sahte = false, spektrum = null;
const t = (s) => (dil === "en" && EN[s]) || s, sayi = (v, b = 1) => v.toLocaleString(dil, { maximumFractionDigits: b });
const sec = (e, l, b) => { const o = e.value; e.innerHTML = (b ? `<option value="">${E(t(b))}</option>` : "") + l.map((x) => `<option value="${E(x)}">${E(t(x))}</option>`).join(""); if (o && l.includes(o)) e.value = o; };
const KOSUL = ["Her zaman", "Frenlerken", "Soğukken", "Sıcakken", "Düşük hızda", "Yüksek hızda", "Virajda", "Tümsekte"];

// ---- rehber
function rehber() {
  const k = K[$("#kod").value.trim().toUpperCase()], uygun = k && k.sistem === F.sistem.value && k.belirti === F.belirti.value;
  $("#kodad").textContent = $("#kod").value.trim().length === 5 && !k ? t("Bu kod listede yok. Üretici belgesine bak.") : uygun ? t(k.ad) : "";
  $("#ned").innerHTML = nedenler(M, F.sistem.value, F.belirti.value, F.kosul.value, uygun ? k.neden : "").map((n, i) => `<div class="n"><b>${i + 1}. ${E(t(n.ad))}</b>${n.koddan ? `<em>${E(t("koda uyuyor"))}</em>` : n.uyuyor ? `<em>${E(t("koşula uyuyor"))}</em>` : ""}<p>${E(t(n.neden))}</p><p><strong>${E(t("Kontrol:"))}</strong> ${E(t(n.kontrol))}</p>${n.formul ? `<span>${E(n.formul)}</span>` : ""}<span>${E(t(n.kaynak))}</span></div>`).join("");
}
function belirtiler() { sec(F.belirti, Object.keys(M[F.sistem.value])); bulgular(); }
function bulgular() { if (L) sec(F.bulgu, L.mekanik[F.sistem.value][F.belirti.value]); rehber(); }
function ac(sistem, belirti, kod = "") { $("#kod").value = kod; F.sistem.value = sistem; belirtiler(); F.belirti.value = belirti; bulgular(); sekme("rehber"); }
F.sistem.onchange = belirtiler; F.belirti.onchange = bulgular; F.kosul.onchange = rehber;
$("#kod").oninput = () => { const k = K[$("#kod").value.trim().toUpperCase()]; if (k) { F.sistem.value = k.sistem; belirtiler(); F.belirti.value = k.belirti; bulgular(); } else rehber(); };
$("#f").onsubmit = async (e) => { e.preventDefault(); if (!L) return; try { sonId = (await al("api/ekle", Object.fromEntries(new FormData(e.target)))).id; $("#du").textContent = t("Kaydedildi."); $("#geri").hidden = false; } catch (h) { $("#du").textContent = t("Kaydedilemedi:") + " " + h.message; } };
$("#geri").onclick = async () => { await al("api/geri", { id: sonId }); $("#du").textContent = t("Kayıt silindi."); $("#geri").hidden = true; };

// ---- canlı OBD
const durum = (m) => ($("#dur").textContent = m);
function gosterge() { for (const [k, b] of [["hiz", 0], ["devir", 0], ["sicaklik", 0], ["gerilim", 1]]) $("#g-" + k).textContent = son[k] == null ? "–" : sayi(son[k], b); $("#yorum").innerHTML = canliYorum(son).map((y) => satir(t(y.ad), "", y)).join(""); }
const satir = (bas, alt, y, kod = "") => `<div class="n"><b>${E(bas)}</b><p>${E(alt)}</p>${y ? `<button class="ikinci" data-ac="${E(y.sistem)}|${E(y.belirti)}|${E(kod)}">${E(t("Rehberde aç"))}</button>` : ""}</div>`;
function bagliMi(b) { for (const i of ["ble", "seri", "baud", "sahte"]) $("#" + i).hidden = b; $("#kes").hidden = !b; $("#ariza").disabled = !b; }
async function kes(m = "") { const e = elm; elm = null; son = {}; gecmis = []; bagliMi(false); gosterge(); durum(m); try { await e?.kapat(); } catch { /* zaten kapalı */ } }
async function baglan(hatAc, deneme) {
  let e;
  try {
    durum(t("Bağlanıyor...")); e = new Elm(await hatAc()); await e.baslat(); elm = e; sahte = deneme; bagliMi(true); $("#kodlar").innerHTML = "";
    durum(deneme ? t("Deneme verisi. Gerçek araç değil.") : t("Bağlı."));
    while (elm === e) { const d = await e.oku(); if (elm !== e) break; son = d; if (d.hiz != null) { gecmis.push({ t: performance.now(), hiz: d.hiz, devir: d.devir ?? 0 }); gecmis = gecmis.slice(-200); } gosterge(); await new Promise((r) => setTimeout(r, 250)); }
  } catch (h) { if (elm && elm !== e) return; if (!elm && e) await e.kapat().catch(() => {}); await kes(h.name === "NotFoundError" ? t("Cihaz seçilmedi.") : t(h.message)); }
}
$("#ble").onclick = () => navigator.bluetooth ? baglan(bleHat) : durum(t("Bu tarayıcı Bluetooth desteklemiyor. Android ya da bilgisayarda Chrome kullan."));
$("#seri").onclick = () => navigator.serial ? baglan(() => seriHat(+$("#baud").value)) : durum(t("Bu tarayıcı USB desteklemiyor. Bilgisayarda Chrome ya da Edge kullan."));
$("#sahte").onclick = () => baglan(async () => sahteHat(), true);
$("#kes").onclick = () => kes(t("Bağlantı kesildi."));
$("#ariza").onclick = async () => {
  try { const a = await elm.arizalar(), l = [...a.kayitli.map((k) => [k, t("kayıtlı")]), ...a.bekleyen.filter((k) => !a.kayitli.includes(k)).map((k) => [k, t("bekleyen")])];
    $("#kodlar").innerHTML = l.map(([k, d]) => satir(`${k} · ${d}`, K[k] ? t(K[k].ad) : t("Bu kod listede yok. Üretici belgesine bak."), K[k], k)).join("") || `<p>${E(t("Kayıtlı arıza kodu yok."))}</p>`;
  } catch (h) { durum(t(h.message)); }
};

// ---- titreşim
function olcum(sure) {
  return new Promise((tamam, red) => {
    const o = [], f = (e) => { const a = e.accelerationIncludingGravity; if (a?.x != null) o.push({ t: e.timeStamp / 1000, x: a.x, y: a.y, z: a.z }); };
    addEventListener("devicemotion", f);
    setTimeout(() => { if (!o.length) { removeEventListener("devicemotion", f); red(new Error(t("Hareket sensörü yok. Telefonda aç."))); } }, 1500);
    setTimeout(() => { removeEventListener("devicemotion", f); tamam(o); }, sure * 1000);
  });
}
$("#olc").onclick = async () => {
  const b = $("#olc"), bas = performance.now(); b.disabled = true; $("#tit").innerHTML = ""; $("#tuval").hidden = true; spektrum = null;
  try {
    const yaricap = +$("#yar").value, oran = +$("#oran").value; let o;
    if (!(yaricap >= 0.15 && yaricap <= 0.6)) throw new Error(t("Lastik yarıçapı 0,15 ile 0,6 arasında olmalı."));
    $("#olcdur").textContent = t("Ölçülüyor...");
    if (elm && sahte) { await new Promise((r) => setTimeout(r, 1500)); o = sahteTitresim(hesaplar.teker({ hiz: son.hiz ?? 100, yaricap })); }
    else { if (typeof DeviceMotionEvent !== "undefined" && DeviceMotionEvent.requestPermission && (await DeviceMotionEvent.requestPermission()) !== "granted") throw new Error(t("Sensör izni verilmedi.")); o = await olcum(10); }
    const g = gecmis.filter((x) => x.t >= bas), ort = (k) => g.reduce((a, x) => a + x[k], 0) / g.length;
    const hiz = g.length ? ort("hiz") : +$("#elhiz").value, devir = g.length ? ort("devir") : 0;
    if (g.length && Math.max(...g.map((x) => x.hiz)) - Math.min(...g.map((x) => x.hiz)) > 3) throw new Error(t("Hız değişti. Sabit hızda tekrar ölç."));
    const r = titresim(o); if (r.hata) throw new Error(t(r.hata));
    spektrum = r; ciz();
    const e = esle(r.hz, { hiz, devir, yaricap, oran }, r.ust), uy = e.filter((x) => x.uyuyor);
    $("#tit").innerHTML = !r.belirgin ? `<p>${E(t("Belirgin bir titreşim bulunmadı."))}</p>` : `<div class="son">${sayi(r.hz)} Hz</div>` + (uy.map((x) => satir(t(x.ad), `${t("Beklenen")}: ${sayi(x.hz)} Hz`, x)).join("") || `<p>${E(hiz || devir ? t("Bilinen dönen parçalarla eşleşmedi.") : t("Karşılaştırmak için hız gir ya da OBD cihazına bağlan."))}</p>`) + (uy.length > 1 ? `<p class="not">${E(t("Birden fazla eşleşme var. Farklı bir hızda tekrar ölç."))}</p>` : "");
    $("#olcdur").textContent = elm && sahte ? t("Deneme verisi. Gerçek araç değil.") : "";
  } catch (h) { $("#olcdur").textContent = h.message; } finally { b.disabled = false; }
};
function ciz() {
  const c = $("#tuval"), x = c.getContext("2d"), l = spektrum.izgara, m = Math.max(...l.map((p) => Math.sqrt(p.g))), a = l[0].hz, s = l.at(-1).hz - a, X = (h) => 10 + ((h - a) / s) * 780;
  c.hidden = false; x.clearRect(0, 0, 800, 240); x.fillStyle = "#2f8a7e"; for (const p of l) { const h = (Math.sqrt(p.g) / m) * 190; x.fillRect(X(p.hz) - 1.5, 205 - h, 3, h); }
  x.fillStyle = "#55504a"; x.font = "20px Georgia"; x.textAlign = "center"; for (let h = 5; h < l.at(-1).hz; h += 5) x.fillText(h + " Hz", X(h), 232);
}

// ---- hesaplar
const HESAP = [
  { ad: "Teker frekansı", g: [["Hız (km/sa)", "hiz", 100], ["Lastik yarıçapı (m)", "yaricap", 0.32]], f: (v) => sayi(hesaplar.teker(v)) + " Hz", k: "f = v / (2πr)" },
  { ad: "Fren ısısı", g: [["Hız (km/sa)", "hiz", 100], ["Araç kütlesi (kg)", "kutle", 1800], ["Bir ön disk (kg)", "disk", 8]], f: (v) => { const r = hesaplar.fren(v); return `${sayi(r.kj, 0)} kJ · +${sayi(r.derece, 0)} °C`; }, k: "ΔT = 0,7·½mv² / (2·m·c)" },
  { ad: "Balanssızlık kuvveti", g: [["Hız (km/sa)", "hiz", 100], ["Lastik yarıçapı (m)", "yaricap", 0.32], ["Kaçık kütle (g)", "gram", 30], ["Jant yarıçapı (m)", "jant", 0.2]], f: (v) => sayi(hesaplar.balans(v), 0) + " N", k: "F = m·r·ω²" },
  { ad: "Rulman ömrü", g: [["Dinamik yük C (kN)", "c", 14.3], ["Uygulanan yük P (kN)", "p", 1.78], ["Devir (rpm)", "devir", 1725]], f: (v) => sayi(hesaplar.rulman(v), 0) + " " + t("saat"), k: "L10 = (C/P)³ · Shigley 11" },
  { ad: "Cıvata ön yükü", g: [["Tork (Nm)", "tork", 120], ["Çap (mm)", "cap", 14], ["Sürtünme katsayısı K", "k", 0.2]], f: (v) => sayi(hesaplar.civata(v)) + " kN", k: "F = T / (K·d) · Shigley 8" },
  { ad: "Yay gerilmesi", g: [["Kuvvet (N)", "kuvvet", 3000], ["Ortalama çap (mm)", "ortcap", 120], ["Tel çapı (mm)", "tel", 12]], f: (v) => sayi(hesaplar.yay(v), 0) + " MPa", k: "τ = KB·8FD / (πd³) · Shigley 10" }];
function hesapKur() {
  $("#hs").innerHTML = HESAP.map((h, i) => `<section class="kut cam" data-h="${i}"><h2>${E(t(h.ad))}</h2><div class="f3">${h.g.map(([a, k, v]) => `<label>${E(t(a))}<input type="number" step="any" min="0" name="${k}" value="${v}"></label>`).join("")}</div><div class="son"></div><p class="not">${E(h.k)}</p></section>`).join("");
  $$("[data-h]").forEach((s) => { const y = () => { const v = Object.fromEntries([...s.querySelectorAll("input")].map((i) => [i.name, +i.value])); s.querySelector(".son").textContent = Object.values(v).every((x) => x > 0 && Number.isFinite(x)) ? HESAP[s.dataset.h].f(v) : "–"; }; s.oninput = y; y(); });
}

// ---- özet (yalnızca yerel sunucu)
const cubuk = (b, s) => { const m = s.satir[0]?.n || 1; return `<section class="kut cam"><h2>${E(t(b))}</h2>${s.satir.map((x) => `<div class="c"><span>${E(t(x.ad))}</span><span><i style="width:${(x.n / m) * 100}%"></i></span><b>${x.n}</b></div>`).join("")}${s.gizli ? `<p class="not">${E(t("Küçük gruplar gizlendi."))}</p>` : ""}</section>`; };
async function ozet() {
  const r = await al("api/ozet", { sistem: $("#os").value, belirti: $("#ob").value, segment: $("#og").value }), kut = (v, a) => `<div class="kut cam"><div class="dev">${v}</div>${E(a)}</div>`, sa = (v) => v == null ? "–" : `${sayi(v)} ${t("saat")}`;
  $("#oz").innerHTML = r.n === null ? `<p class="bos">${E(t("Bu seçimde 5'ten az kayıt var, gösterilmiyor."))}</p>` : `<div class="uc">${kut(r.n, t("yaklaşık kayıt"))}${kut(sa(r.kalis), t("tipik kalış"))}${kut(sa(r.calisma), t("tipik çalışma"))}${kut(sa(r.kalis_bekleyen), t("bekleyen araçta tipik kalış"))}</div><div class="adim">${cubuk("Bulunan nedenler", r.bulgu)}<div class="yan">${cubuk("Neden bekledi?", r.bekleme)}${cubuk("Araç tipi", r.segment)}</div></div>`;
}
$("#os").onchange = () => { sec($("#ob"), $("#os").value ? Object.keys(M[$("#os").value]) : [], "Tüm belirtiler"); ozet(); }; $("#ob").onchange = $("#og").onchange = ozet;

// ---- genel
function sekme(ad) { $$("main").forEach((m) => (m.hidden = m.id !== ad)); $$("[data-s]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.s === ad)); if (ad === "ozet") ozet(); scrollTo(0, 0); }
$$("[data-s]").forEach((b) => (b.onclick = () => sekme(b.dataset.s)));
document.addEventListener("click", (e) => { const a = e.target.closest("[data-ac]"); if (a) ac(...a.dataset.ac.split("|")); });
$$("[data-t]").forEach((e) => (e.dataset.t = e.textContent.trim()));
function cevir() {
  document.documentElement.lang = dil; $("#dil").textContent = dil === "tr" ? "EN" : "TR";
  $$("[data-t]").forEach((e) => (e.textContent = t(e.dataset.t)));
  sec(F.sistem, Object.keys(M)); sec(F.kosul, KOSUL); if (L) for (const a of ["segment", "km", "bekleme"]) sec(F[a], L[a]);
  sec($("#os"), Object.keys(M), "Tüm sistemler"); sec($("#ob"), $("#os").value ? Object.keys(M[$("#os").value]) : [], "Tüm belirtiler"); if (L) sec($("#og"), L.segment, "Tüm araç tipleri");
  belirtiler(); hesapKur(); gosterge(); for (const i of ["tit", "kodlar"]) $("#" + i).innerHTML = ""; if (L && !$("#ozet").hidden) ozet();
}
$("#dil").onclick = () => { dil = dil === "tr" ? "en" : "tr"; cevir(); };
try { L = await al("api/liste"); $$(".yerel").forEach((e) => { e.hidden = false; e.disabled = false; }); } catch { /* web sürümü: kayıt yok */ }
cevir();
