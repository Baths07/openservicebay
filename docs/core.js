// Pure calculations, shared by the browser and the Node tests.
export const G = 500; // specific heat of a cast iron disc, J/kgK (approx.)

/** Likely causes for a symptom. Fault code matches come first, then condition matches. */
export function causesFor(guide, system, symptom, condition, priority = "") {
  return (guide[system]?.[symptom] ?? []).map((n) => ({ ...n, matches: n.conditions.includes(condition), fromCode: n.name === priority }))
    .sort((a, b) => b.fromCode - a.fromCode || b.matches - a.matches);
}

export const calc = {
  wheel: ({ speed, radius }) => speed / 3.6 / (2 * Math.PI * radius),                      // Hz
  brake({ speed, mass, disc }) {                                                           // 70% front, two front discs, no cooling
    const energy = 0.5 * mass * (speed / 3.6) ** 2;
    return { kj: energy / 1000, degrees: (0.7 * energy) / 2 / (disc * G) };
  },
  imbalance: ({ speed, radius, grams, rim }) => (grams / 1000) * rim * (speed / 3.6 / radius) ** 2, // N
  bearing: ({ c, p, rpm }) => ((c / p) ** 3 * 1e6) / (60 * rpm),                       // hours, ball bearing, 90% reliability
  bolt: ({ torque, diameter, k }) => torque / (k * diameter),                                        // Nm, mm -> kN
  spring({ force, meanDiameter, wire }) {                                                         // N, mm -> MPa
    const C = meanDiameter / wire, KB = (4 * C + 2) / (4 * C - 3);
    return (KB * 8 * force * meanDiameter) / (Math.PI * wire ** 3);
  },
};

/** samples: [{t: seconds, x, y, z}] -> strongest vibration frequency. */
export function analyseVibration(samples, minHz = 4) {
  const n = samples.length, duration = n ? samples[n - 1].t - samples[0].t : 0;
  if (n < 64 || duration < 4) return { error: "Measurement too short" };
  const fs = (n - 1) / duration, maxHz = 0.45 * fs, power = [];
  if (maxHz < minHz + 2) return { error: "Sensor too slow" };
  const axes = ["x", "y", "z"].map((e) => {
    let j = 0;
    const s = Array.from({ length: n }, (_, i) => {                                      // resample evenly
      const t = samples[0].t + i / fs;
      while (j < n - 2 && samples[j + 1].t < t) j++;
      const a = samples[j], b = samples[j + 1];
      return a[e] + (b[e] - a[e]) * Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t || 1)));
    });
    const mean = s.reduce((a, b) => a + b, 0) / n;
    return s.map((v, i) => (v - mean) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1))));
  });
  const df = fs / n, k0 = Math.ceil(minHz / df), k1 = Math.floor(maxHz / df);
  for (let k = k0; k <= k1; k++) {
    let g = 0;
    for (const s of axes) {
      let re = 0, im = 0;
      for (let i = 0; i < n; i++) { const a = (2 * Math.PI * k * i) / n; re += s[i] * Math.cos(a); im -= s[i] * Math.sin(a); }
      g += re * re + im * im;
    }
    power.push(g);
  }
  const m = power.indexOf(Math.max(...power)), median = [...power].sort((a, b) => a - b)[power.length >> 1] || 1e-12;
  let shift = 0;
  if (m > 0 && m < power.length - 1) { const [a, b, c] = [power[m - 1], power[m], power[m + 1]].map((v) => Math.log(v + 1e-12)); shift = (a - c) / (2 * (a - 2 * b + c)) || 0; }
  return { hz: (k0 + m + shift) * df, clear: power[m] / median > 25, maxHz, fs, bins: power.map((g, i) => ({ hz: (k0 + i) * df, g })) };
}

/** Compares the measured frequency with rotating parts. More than one may match. */
export function matchParts(hz, { speed = 0, rpm = 0, radius = 0.32, ratio = 0 }, maxHz = Infinity, tolerance = 0.06) {
  const t = speed > 0 ? calc.wheel({ speed, radius }) : 0;
  return [
    { name: "Wheel, 1st order", hz: t, system: "Wheels and suspension", symptom: "Vibration" },
    { name: "Wheel, 2nd order", hz: 2 * t, system: "Wheels and suspension", symptom: "Vibration" },
    { name: "Driveshaft", hz: t * ratio, system: "Drivetrain", symptom: "Vibration" },
    { name: "Engine, half order", hz: rpm / 120, system: "Engine", symptom: "Misfire" },
    { name: "Engine, 1st order", hz: rpm / 60, system: "Drivetrain", symptom: "Vibration" },
  ].filter((a) => a.hz > 0).map((a) => ({ ...a, diff: Math.abs(hz - a.hz) / a.hz, visible: a.hz <= maxHz }))
    .map((a) => ({ ...a, matches: a.visible && a.diff <= tolerance })).sort((a, b) => a.diff - b.diff);
}

/** Notable live values. Thresholds are generic; a given car may differ. */
export function liveWarnings({ temperature, voltage, rpm }) {
  const y = [];
  if (temperature >= 112) y.push({ name: "Engine may be too hot", system: "Engine cooling", symptom: "Overheating" });
  if (rpm > 600 && voltage > 0 && voltage < 12.6) y.push({ name: "Low voltage with engine running", system: "Battery and starter", symptom: "Weak charging" });
  return y;
}
