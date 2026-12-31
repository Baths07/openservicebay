import { liveWarnings, matchParts, calc, causesFor, analyseVibration } from "./core.js";
import { Elm, bleLine, simulatedLine, simulatedVibration, serialLine } from "./obd.js";

const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)], F = $("#f").elements;
const E = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const api = async (path, v) => { const r = await fetch(path, v && { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(v) }).catch(() => { throw new Error("OpenServiceBay does not answer. Start it again."); }), j = await r.json(); if (!r.ok) throw Object.assign(new Error(j.error), { status: r.status }); return j; };
const [GUIDE, CODES, TR] = await Promise.all(["guide.json", "codes.json", "tr.json"].map((f) => api(f)));
let lang = navigator.language.startsWith("tr") ? "tr" : "en", L = null, pages = null, lastId, elm = null, latest = {}, history = [], simulated = false, spectrum = null;
const t = (s) => (lang === "tr" && TR[s]) || s, fmt = (v, b = 1) => v.toLocaleString(lang, { maximumFractionDigits: b });
const fillSelect = (e, l, b) => { const o = e.value; e.innerHTML = (b ? `<option value="">${E(t(b))}</option>` : "") + l.map((x) => `<option value="${E(x)}">${E(t(x))}</option>`).join(""); if (o && l.includes(o)) e.value = o; };
const CONDITIONS = ["Always", "While braking", "When cold", "When hot", "At low speed", "At high speed", "In corners", "Over bumps"];

// ---- guide
function showCauses() {
  const k = CODES[$("#code").value.trim().toUpperCase()], valid = k && k.system === F.system.value && k.symptom === F.symptom.value;
  $("#codeName").textContent = $("#code").value.trim().length === 5 && !k ? t("Code not in the list. Check the manufacturer's documentation.") : valid ? t(k.name) : "";
  $("#causes").innerHTML = causesFor(GUIDE, F.system.value, F.symptom.value, F.condition.value, valid ? k.cause : "").map((n, i) => `<div class="n"><b>${i + 1}. ${E(t(n.name))}</b>${n.fromCode ? `<em>${E(t("matches code"))}</em>` : n.matches ? `<em>${E(t("matches condition"))}</em>` : ""}<p>${E(t(n.why))}</p><p><strong>${E(t("Check:"))}</strong> ${E(t(n.check))}</p>${n.formula ? `<span>${E(n.formula)}</span>` : ""}<span>${E(t(n.source))}</span></div>`).join("");
}
function updateSymptoms() { fillSelect(F.symptom, Object.keys(GUIDE[F.system.value])); updateCauses(); }
function updateCauses() { if (L) fillSelect(F.cause, L.guide[F.system.value][F.symptom.value]); showCauses(); }
function openGuide(system, symptom, code = "") { $("#code").value = code; F.system.value = system; updateSymptoms(); F.symptom.value = symptom; updateCauses(); showTab("guide"); }
F.system.onchange = updateSymptoms; F.symptom.onchange = updateCauses; F.condition.onchange = showCauses;
$("#code").oninput = () => { const k = CODES[$("#code").value.trim().toUpperCase()]; if (k) { F.system.value = k.system; updateSymptoms(); F.symptom.value = k.symptom; updateCauses(); } else showCauses(); };
$("#f").onsubmit = async (e) => { e.preventDefault(); if (!L) return; try { lastId = (await api("api/add", Object.fromEntries(new FormData(e.target)))).id; $("#saveStatus").textContent = t("Saved."); $("#undo").hidden = false; } catch (h) { $("#saveStatus").textContent = t("Could not save:") + " " + t(h.message); } };
$("#undo").onclick = async () => { try { await api("api/undo", { id: lastId }); $("#saveStatus").textContent = t("Record deleted."); $("#undo").hidden = true; } catch (h) { $("#saveStatus").textContent = t(h.message); } };

// ---- live OBD
const status = (m) => ($("#obdStatus").textContent = m);
function renderGauges() { for (const [k, b] of [["speed", 0], ["rpm", 0], ["temperature", 0], ["voltage", 1]]) $("#g-" + k).textContent = latest[k] == null ? "–" : fmt(latest[k], b); $("#warnings").innerHTML = liveWarnings(latest).map((y) => row(t(y.name), "", y)).join(""); }
const row = (title, text, y, code = "") => `<div class="n"><b>${E(title)}</b><p>${E(text)}</p>${y ? `<button class="secondary" data-open="${E(y.system)}|${E(y.symptom)}|${E(code)}">${E(t("Open in guide"))}</button>` : ""}</div>`;
function setConnected(b) { for (const i of ["ble", "serial", "baud", "simulated"]) $("#" + i).hidden = b; $("#disconnect").hidden = !b; $("#readFaults").disabled = !b; }
async function hangUp(m = "") { const e = elm; elm = null; latest = {}; history = []; setConnected(false); renderGauges(); status(m); try { await e?.close(); } catch { /* already closed */ } }
async function connect(openLine, simulation) {
  let e;
  try {
    status(t("Connecting...")); e = new Elm(await openLine()); await e.start(); elm = e; simulated = simulation; setConnected(true); $("#codes").innerHTML = "";
    status(simulation ? t("Simulated data. Not a real car.") : t("Connected."));
    while (elm === e) { const d = await e.read(); if (elm !== e) break; latest = d; if (d.speed != null) { history.push({ t: performance.now(), speed: d.speed, rpm: d.rpm ?? 0 }); history = history.slice(-200); } renderGauges(); await new Promise((r) => setTimeout(r, 250)); }
  } catch (h) { if (elm && elm !== e) return; if (!elm && e) await e.close().catch(() => {}); await hangUp(h.name === "NotFoundError" ? t("No device selected.") : t(h.message)); }
}
$("#ble").onclick = () => navigator.bluetooth ? connect(bleLine) : status(t("This browser has no Bluetooth support. Use Chrome on Android or a computer."));
$("#serial").onclick = () => navigator.serial ? connect(() => serialLine(+$("#baud").value)) : status(t("This browser has no USB support. Use Chrome or Edge on a computer."));
$("#simulated").onclick = () => connect(async () => simulatedLine(), true);
$("#disconnect").onclick = () => hangUp(t("Disconnected."));
$("#readFaults").onclick = async () => {
  try { const a = await elm.readCodes(), l = [...a.stored.map((k) => [k, t("stored")]), ...a.pending.filter((k) => !a.stored.includes(k)).map((k) => [k, t("pending")])];
    $("#codes").innerHTML = l.map(([k, d]) => row(`${k} · ${d}`, CODES[k] ? t(CODES[k].name) : t("Code not in the list. Check the manufacturer's documentation."), CODES[k], k)).join("") || `<p>${E(t("No stored fault codes."))}</p>`;
  } catch (h) { status(t(h.message)); }
};

// ---- vibration
function recordMotion(duration) {
  return new Promise((resolve, reject) => {
    const o = [], f = (e) => { const a = e.accelerationIncludingGravity; if (a?.x != null) o.push({ t: e.timeStamp / 1000, x: a.x, y: a.y, z: a.z }); };
    addEventListener("devicemotion", f);
    setTimeout(() => { if (!o.length) { removeEventListener("devicemotion", f); reject(new Error(t("No motion sensor. Open this on a phone."))); } }, 1500);
    setTimeout(() => { removeEventListener("devicemotion", f); resolve(o); }, duration * 1000);
  });
}
$("#measure").onclick = async () => {
  const b = $("#measure"), began = performance.now(); b.disabled = true; $("#vibration").innerHTML = ""; $("#canvas").hidden = true; spectrum = null;
  try {
    const radius = +$("#tyreRadius").value, ratio = +$("#ratio").value; let o;
    if (!(radius >= 0.15 && radius <= 0.6)) throw new Error(t("Tyre radius must be between 0.15 and 0.6."));
    $("#measureStatus").textContent = t("Measuring...");
    if (elm && simulated) { await new Promise((r) => setTimeout(r, 1500)); o = simulatedVibration(calc.wheel({ speed: latest.speed ?? 100, radius })); }
    else { if (typeof DeviceMotionEvent !== "undefined" && DeviceMotionEvent.requestPermission && (await DeviceMotionEvent.requestPermission()) !== "granted") throw new Error(t("Sensor permission denied.")); o = await recordMotion(10); }
    const g = history.filter((x) => x.t >= began), mean = (k) => g.reduce((a, x) => a + x[k], 0) / g.length;
    const speed = g.length ? mean("speed") : +$("#manualSpeed").value, rpm = g.length ? mean("rpm") : 0;
    if (g.length && Math.max(...g.map((x) => x.speed)) - Math.min(...g.map((x) => x.speed)) > 3) throw new Error(t("Speed changed. Measure again at constant speed."));
    const r = analyseVibration(o); if (r.error) throw new Error(t(r.error));
    spectrum = r; draw();
    const e = matchParts(r.hz, { speed, rpm, radius, ratio }, r.maxHz), matched = e.filter((x) => x.matches);
    $("#vibration").innerHTML = !r.clear ? `<p>${E(t("No clear vibration found."))}</p>` : `<div class="result">${fmt(r.hz)} Hz</div>` + (matched.map((x) => row(t(x.name), `${t("Expected")}: ${fmt(x.hz)} Hz`, x)).join("") || `<p>${E(speed || rpm ? t("No match with known rotating parts.") : t("Enter a speed or connect an OBD adapter to compare."))}</p>`) + (matched.length > 1 ? `<p class="note">${E(t("More than one match. Measure again at a different speed."))}</p>` : "");
    $("#measureStatus").textContent = elm && simulated ? t("Simulated data. Not a real car.") : "";
  } catch (h) { $("#measureStatus").textContent = h.message; } finally { b.disabled = false; }
};
function draw() {
  const ink = getComputedStyle($("#canvas")).color, c = $("#canvas"), x = c.getContext("2d"), l = spectrum.bins, m = Math.max(...l.map((p) => Math.sqrt(p.g))), a = l[0].hz, s = l.at(-1).hz - a, X = (h) => 10 + ((h - a) / s) * 780;
  c.hidden = false; x.clearRect(0, 0, 800, 240); x.fillStyle = ink; for (const p of l) { const h = (Math.sqrt(p.g) / m) * 190; x.fillRect(X(p.hz) - 1.5, 205 - h, 3, h); }
  x.font = "22px Fraunces, Georgia"; x.textAlign = "center"; for (let h = 5; h < l.at(-1).hz; h += 5) x.fillText(h + " Hz", X(h), 232);
}

// ---- calculations
const CALCULATIONS = [
  { name: "Wheel frequency", g: [["Speed (km/h)", "speed", 100], ["Tyre radius (m)", "radius", 0.32]], f: (v) => fmt(calc.wheel(v)) + " Hz", k: "f = v / (2πr)" },
  { name: "Brake heat", g: [["Speed (km/h)", "speed", 100], ["Vehicle mass (kg)", "mass", 1800], ["One front disc (kg)", "disc", 8]], f: (v) => { const r = calc.brake(v); return `${fmt(r.kj, 0)} kJ · +${fmt(r.degrees, 0)} °C`; }, k: "ΔT = 0.7·½mv² / (2·m·c)" },
  { name: "Imbalance force", g: [["Speed (km/h)", "speed", 100], ["Tyre radius (m)", "radius", 0.32], ["Imbalance mass (g)", "grams", 30], ["Rim radius (m)", "rim", 0.2]], f: (v) => fmt(calc.imbalance(v), 0) + " N", k: "F = m·r·ω²" },
  { name: "Bearing life", g: [["Dynamic load C (kN)", "c", 14.3], ["Applied load P (kN)", "p", 1.78], ["Speed (rpm)", "rpm", 1725]], f: (v) => fmt(calc.bearing(v), 0) + " " + t("h"), k: "L10 = (C/P)³ · Shigley 11" },
  { name: "Bolt preload", g: [["Torque (Nm)", "torque", 120], ["Diameter (mm)", "diameter", 14], ["Torque coefficient K", "k", 0.2]], f: (v) => fmt(calc.bolt(v)) + " kN", k: "F = T / (K·d) · Shigley 8" },
  { name: "Spring stress", g: [["Force (N)", "force", 3000], ["Mean diameter (mm)", "meanDiameter", 120], ["Wire diameter (mm)", "wire", 12]], f: (v) => fmt(calc.spring(v), 0) + " MPa", k: "τ = KB·8FD / (πd³) · Shigley 10" }];
function renderCalculations() {
  $("#calcCards").innerHTML = CALCULATIONS.map((h, i) => `<section class="card" data-h="${i}"><h2>${E(t(h.name))}</h2><div class="fields">${h.g.map(([a, k, v]) => `<label>${E(t(a))}<input type="number" step="any" min="0" name="${k}" value="${v}"></label>`).join("")}</div><div class="result"></div><p class="note">${E(h.k)}</p></section>`).join("");
  $$("[data-h]").forEach((s) => { const y = () => { const v = Object.fromEntries([...s.querySelectorAll("input")].map((i) => [i.name, +i.value])); s.querySelector(".result").textContent = Object.values(v).every((x) => x > 0 && Number.isFinite(x)) ? CALCULATIONS[s.dataset.h].f(v) : "–"; }; s.oninput = y; y(); });
}

// ---- summary (local server only)
const bars = (b, s) => { const m = s.rows[0]?.n || 1; return `<section class="card"><h2>${E(t(b))}</h2>${s.rows.map((x) => `<div class="c"><span>${E(t(x.name))}</span><span><i style="width:${(x.n / m) * 100}%"></i></span><b>${x.n}</b></div>`).join("")}${s.hidden ? `<p class="note">${E(t("Small groups are hidden."))}</p>` : ""}</section>`; };
async function renderSummary() {
  let r;
  try { r = await api("api/summary", { system: $("#sumSystem").value, symptom: $("#sumSymptom").value, segment: $("#sumVehicle").value }); } catch (h) { $("#summaryBody").innerHTML = `<p class="empty">${E(t(h.message))}</p>`; return; }
  $("#samples").hidden = !r.samples;
  const stat = (v, a) => `<div class="card"><div class="big">${v}</div>${E(a)}</div>`, hours = (v) => v == null ? "–" : `${fmt(v)} ${t("h")}`;
  $("#summaryBody").innerHTML = r.n === null ? `<p class="empty">${E(t("Fewer than 5 records match, so nothing is shown."))}</p>` : `<div class="stats">${stat(r.n, t("records (approx.)"))}${stat(hours(r.stay_hours), t("typical stay"))}${stat(hours(r.labour_hours), t("typical labour"))}${stat(hours(r.stay_hours_waiting), t("typical stay when waiting"))}</div><div class="columns">${bars("Causes found", r.cause)}<div class="side">${bars("Reason for waiting", r.wait_reason)}${bars("Vehicle type", r.segment)}</div></div>`;
}
$("#sumSystem").onchange = () => { fillSelect($("#sumSymptom"), $("#sumSystem").value ? Object.keys(GUIDE[$("#sumSystem").value]) : [], "All symptoms"); renderSummary(); }; $("#sumSymptom").onchange = $("#sumVehicle").onchange = renderSummary;

$("#removeSamples").onclick = async () => { try { await api("api/remove_samples", {}); } catch { /* renderSummary shows the reason */ } await renderSummary(); };

// ---- general
function showTab(name) { $$("main").forEach((m) => (m.hidden = m.id !== name)); $$("[data-s]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.s === name)); if (name === "summary") renderSummary(); if (name === "customers") pages.render(); if (name === "security") pages?.renderSecurity(); scrollTo(0, 0); }
$("#newRecord").onclick = () => { showTab("guide"); $("#recordForm").scrollIntoView({ block: "center" }); };
$$("[data-s]").forEach((b) => (b.onclick = () => showTab(b.dataset.s)));
document.addEventListener("click", (e) => { const a = e.target.closest("[data-open]"); if (a) openGuide(...a.dataset.open.split("|")); });
$$("[data-t]").forEach((e) => (e.dataset.t = e.textContent.trim())); $$("[aria-label]").forEach((e) => (e.dataset.l = e.getAttribute("aria-label")));
function applyLanguage() {
  document.documentElement.lang = lang; $("#lang").textContent = lang === "tr" ? "EN" : "TR"; themeLabel();
  $$("[data-t]").forEach((e) => (e.textContent = t(e.dataset.t))); $$("[data-l]").forEach((e) => e.setAttribute("aria-label", t(e.dataset.l)));
  fillSelect(F.system, Object.keys(GUIDE)); fillSelect(F.condition, CONDITIONS); if (L) for (const a of ["segment", "km", "wait_reason"]) fillSelect(F[a], L[a]);
  fillSelect($("#sumSystem"), Object.keys(GUIDE), "All systems"); fillSelect($("#sumSymptom"), $("#sumSystem").value ? Object.keys(GUIDE[$("#sumSystem").value]) : [], "All symptoms"); if (L) fillSelect($("#sumVehicle"), L.segment, "All vehicle types");
  updateSymptoms(); renderCalculations(); renderGauges(); for (const i of ["vibration", "codes"]) $("#" + i).innerHTML = ""; if (L && !$("#summary").hidden) renderSummary(); if (!$("#customers").hidden) pages.render(); if (!$("#security").hidden) pages?.renderSecurity();
}
const isDark = () => (document.documentElement.dataset.theme || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")) === "dark";
const themeLabel = () => ($("#theme").textContent = isDark() ? t("Light") : t("Dark"));
$("#theme").onclick = () => { document.documentElement.dataset.theme = isDark() ? "light" : "dark"; themeLabel(); if (spectrum) draw(); };
$("#lang").onclick = () => { lang = lang === "tr" ? "en" : "tr"; applyLanguage(); };
try { L = await api("api/lists"); pages = (await import("./customers.js")).customerPages({ $, E, t, api, lists: L, fillSelect }); $$(".local-only").forEach((e) => { e.hidden = false; e.disabled = false; }); } catch { $$(".web-only").forEach((e) => (e.hidden = false)); /* web version: no records */ }
applyLanguage();
