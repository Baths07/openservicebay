// Pure calculations, shared by the browser and the Node tests.
export const G = 500; // specific heat of a cast iron disc, J/kgK (approx.)

/** Likely causes for a symptom. Fault code matches come first, then condition matches. */
export function nedenler(mekanik, sistem, belirti, kosul, oncelik = "") {
  return (mekanik[sistem]?.[belirti] ?? []).map((n) => ({ ...n, uyuyor: n.kosul.includes(kosul), koddan: n.ad === oncelik }))
    .sort((a, b) => b.koddan - a.koddan || b.uyuyor - a.uyuyor);
}

export const hesaplar = {
  teker: ({ hiz, yaricap }) => hiz / 3.6 / (2 * Math.PI * yaricap),                      // Hz
  fren({ hiz, kutle, disk }) {                                                           // 70% front, two front discs, no cooling
    const enerji = 0.5 * kutle * (hiz / 3.6) ** 2;
    return { kj: enerji / 1000, derece: (0.7 * enerji) / 2 / (disk * G) };
  },
  balans: ({ hiz, yaricap, gram, jant }) => (gram / 1000) * jant * (hiz / 3.6 / yaricap) ** 2, // N
  rulman: ({ c, p, devir }) => ((c / p) ** 3 * 1e6) / (60 * devir),                       // hours, ball bearing, 90% reliability
  civata: ({ tork, cap, k }) => tork / (k * cap),                                        // Nm, mm -> kN
  yay({ kuvvet, ortcap, tel }) {                                                         // N, mm -> MPa
    const C = ortcap / tel, KB = (4 * C + 2) / (4 * C - 3);
    return (KB * 8 * kuvvet * ortcap) / (Math.PI * tel ** 3);
  },
};

/** ornek: [{t: seconds, x, y, z}] -> strongest vibration frequency. */
export function titresim(ornek, enAz = 4) {
  const n = ornek.length, sure = n ? ornek[n - 1].t - ornek[0].t : 0;
  if (n < 64 || sure < 4) return { hata: "Ölçüm çok kısa" };
  const fs = (n - 1) / sure, ust = 0.45 * fs, guc = [];
  if (ust < enAz + 2) return { hata: "Sensör çok yavaş" };
  const seri = ["x", "y", "z"].map((e) => {
    let j = 0;
    const s = Array.from({ length: n }, (_, i) => {                                      // resample evenly
      const t = ornek[0].t + i / fs;
      while (j < n - 2 && ornek[j + 1].t < t) j++;
      const a = ornek[j], b = ornek[j + 1];
      return a[e] + (b[e] - a[e]) * Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t || 1)));
    });
    const ort = s.reduce((a, b) => a + b, 0) / n;
    return s.map((v, i) => (v - ort) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1))));
  });
  const df = fs / n, k0 = Math.ceil(enAz / df), k1 = Math.floor(ust / df);
  for (let k = k0; k <= k1; k++) {
    let g = 0;
    for (const s of seri) {
      let re = 0, im = 0;
      for (let i = 0; i < n; i++) { const a = (2 * Math.PI * k * i) / n; re += s[i] * Math.cos(a); im -= s[i] * Math.sin(a); }
      g += re * re + im * im;
    }
    guc.push(g);
  }
  const m = guc.indexOf(Math.max(...guc)), orta = [...guc].sort((a, b) => a - b)[guc.length >> 1] || 1e-12;
  let kayma = 0;
  if (m > 0 && m < guc.length - 1) { const [a, b, c] = [guc[m - 1], guc[m], guc[m + 1]].map((v) => Math.log(v + 1e-12)); kayma = (a - c) / (2 * (a - 2 * b + c)) || 0; }
  return { hz: (k0 + m + kayma) * df, belirgin: guc[m] / orta > 25, ust, fs, izgara: guc.map((g, i) => ({ hz: (k0 + i) * df, g })) };
}

/** Compares the measured frequency with rotating parts. More than one may match. */
export function esle(hz, { hiz = 0, devir = 0, yaricap = 0.32, oran = 0 }, ust = Infinity, pay = 0.06) {
  const t = hiz > 0 ? hesaplar.teker({ hiz, yaricap }) : 0;
  return [
    { ad: "Teker, 1 kat", hz: t, sistem: "Teker ve süspansiyon", belirti: "Titreme" },
    { ad: "Teker, 2 kat", hz: 2 * t, sistem: "Teker ve süspansiyon", belirti: "Titreme" },
    { ad: "Şaft", hz: t * oran, sistem: "Aktarma", belirti: "Titreme" },
    { ad: "Motor, yarım kat", hz: devir / 120, sistem: "Motor", belirti: "Tekleme" },
    { ad: "Motor, 1 kat", hz: devir / 60, sistem: "Aktarma", belirti: "Titreme" },
  ].filter((a) => a.hz > 0).map((a) => ({ ...a, fark: Math.abs(hz - a.hz) / a.hz, gorunur: a.hz <= ust }))
    .map((a) => ({ ...a, uyuyor: a.gorunur && a.fark <= pay })).sort((a, b) => a.fark - b.fark);
}

/** Notable live values. Thresholds are generic; a given car may differ. */
export function canliYorum({ sicaklik, gerilim, devir }) {
  const y = [];
  if (sicaklik >= 112) y.push({ ad: "Motor çok sıcak olabilir", sistem: "Motor soğutma", belirti: "Hararet" });
  if (devir > 600 && gerilim > 0 && gerilim < 12.6) y.push({ ad: "Motor çalışırken gerilim düşük", sistem: "Akü ve marş", belirti: "Şarj zayıf" });
  return y;
}
