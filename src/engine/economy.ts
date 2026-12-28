/* engine/economy.ts — 3.4.17 Batch F: pemilik priceIndex dan inflasi.
   Nilai asas dalam data ialah ringgit pada priceIndex 1. Baki sedia
   ada (hutang, simpanan, gaji semasa) kekal nominal dan tidak
   diskala semula di sini. priceIndex hanya bergerak dalam tick
   tahun sebenar (ageUpCore, termasuk Skip Setahun melalui pipeline
   yang sama) menggunakan RNG berseed Batch E yang diberi pemanggil;
   render/panel/autosave/load tidak mengubahnya. */
export type EconomyState = {
  lastRate: number;          /* kadar inflasi tahun terakhir (0.025 = 2.5%) */
  shockYears: number;        /* baki tahun shock harga */
  state: "stabil" | "lembap" | "harga-naik";
};
export type EconomyGame = {
  priceIndex?: unknown; economy?: unknown;
  birthYear?: unknown; age?: unknown;
  worldState?: { economy?: { inflation?: number; costIndex?: number } } | null;
};
export const PRICE_INDEX_FLOOR = 0.75;
export const PRICE_INDEX_CEIL = 20;
export function defaultEconomyState(): EconomyState {
  return { lastRate: 0.024, shockYears: 0, state: "stabil" };
}
const clampNum = (v: number, lo: number, hi: number) =>
  Math.max(lo, Math.min(hi, v));
/* Save lama tanpa priceIndex: derive konservatif daripada tahun
   kalendar game (birthYear + age) berbanding 2025, dihadkan supaya
   tiada lompatan harga mengejut; tiada tahun kalendar → mula 1.
   Nilai sah tidak direset; repair idempotent. */
export function repairEconomyFields(g: EconomyGame): void {
  if (!g || typeof g !== "object") return;
  const raw = Number(g.priceIndex);
  if (Number.isFinite(raw) && raw >= 0.5 && raw <= 25) {
    g.priceIndex = clampNum(raw, PRICE_INDEX_FLOOR, PRICE_INDEX_CEIL);
  } else {
    const birthYear = Number(g.birthYear);
    const age = Number(g.age);
    if (Number.isFinite(birthYear) && birthYear > 1800 && Number.isFinite(age)) {
      const calendarYear = birthYear + Math.max(0, age);
      const yearsAfter = clampNum(calendarYear - 2025, 0, 40);
      g.priceIndex = Math.min(1.3, 1 + yearsAfter * 0.0075);
    } else g.priceIndex = 1;
  }
  const e = (g.economy && typeof g.economy === "object")
    ? g.economy as Partial<EconomyState> : {};
  const lastRate = Number.isFinite(Number(e.lastRate))
    ? clampNum(Number(e.lastRate), -0.03, 0.12) : 0.024;
  const shockYears = Number.isFinite(Number(e.shockYears))
    ? Math.max(0, Math.min(3, Math.floor(Number(e.shockYears)))) : 0;
  const state = e.state === "lembap" || e.state === "harga-naik" || e.state === "stabil"
    ? e.state
    : lastRate >= 0.045 ? "harga-naik" : lastRate < 0.008 ? "lembap" : "stabil";
  g.economy = { lastRate, shockYears, state };
}
export function priceIndexOf(g: EconomyGame): number {
  const raw = Number(g?.priceIndex);
  return Number.isFinite(raw) && raw >= 0.5 && raw <= 25
    ? clampNum(raw, PRICE_INDEX_FLOOR, PRICE_INDEX_CEIL) : 1;
}
/* Skala nilai asas (priceIndex 1) ke nominal semasa, dibundarkan
   kepada ringgit munasabah. Pada priceIndex 1 nilai asal kekal
   tepat seperti 3.4.16. */
export function scaleMoney(base: number, priceIndex: number): number {
  const b = Number(base);
  if (!Number.isFinite(b) || b === 0) return 0;
  const idx = Number.isFinite(priceIndex) ? priceIndex : 1;
  if (idx === 1) return Math.round(b);
  const scaled = b * idx;
  const abs = Math.abs(scaled);
  const step = abs < 100 ? 1 : abs < 1000 ? 5 : abs < 10000 ? 10 : 50;
  const rounded = Math.round(scaled / step) * step;
  return rounded === 0 ? Math.sign(b) : rounded;
}
/* Satu tahun inflasi melalui RNG berseed pemanggil. Kadar biasa
   1.2–3.8%, shock harga jarang (~3.5%, kadang bersambung setahun),
   deflasi sangat jarang (~1.5%) dan lantai priceIndex menghalang
   keruntuhan; siling menghalang letupan sepanjang hayat. */
export function tickEconomyYear(g: EconomyGame, rng: () => number): number {
  repairEconomyFields(g);
  const eco = g.economy as EconomyState;
  const roll = rng();
  let rate: number;
  if (eco.shockYears > 0) {
    rate = 0.045 + rng() * 0.03;
    eco.shockYears -= 1;
  } else if (roll < 0.035) {
    rate = 0.055 + rng() * 0.045;
    eco.shockYears = rng() < 0.4 ? 1 : 0;
  } else if (roll < 0.05) {
    rate = -(0.004 + rng() * 0.012);
  } else {
    rate = 0.012 + rng() * 0.026;
  }
  const before = priceIndexOf(g);
  const after = clampNum(before * (1 + rate), PRICE_INDEX_FLOOR, PRICE_INDEX_CEIL);
  g.priceIndex = after;
  eco.lastRate = before > 0 ? after / before - 1 : rate;
  eco.state = eco.lastRate >= 0.045 ? "harga-naik"
    : eco.lastRate < 0.008 ? "lembap" : "stabil";
  if (g.worldState?.economy) {
    g.worldState.economy.inflation = Math.round(eco.lastRate * 1000) / 10;
    const base = Number(g.worldState.economy.costIndex);
    if (Number.isFinite(base))
      g.worldState.economy.costIndex = clampNum(
        base + (eco.state === "harga-naik" ? 6 : eco.state === "lembap" ? -2 : 0),
        0, 100);
  }
  return eco.lastRate;
}
/* Pelarasan gaji sedia ada: sebahagian inflasi sahaja (65%),
   berasingan daripada merit/kenaikan pangkat pemanggil. */
export function salaryInflationAdjustment(rate: number): number {
  const r = Number.isFinite(rate) ? rate : 0.024;
  return clampNum(r * 0.65, -0.005, 0.055);
}
/* Pulangan pelaburan nominal: purata sedikit atas inflasi, risiko
   ikut RNG berseed, tiada pulangan terjamin melampau. */
export function investmentReturnRate(rng: () => number, inflationRate: number): number {
  const infl = Number.isFinite(inflationRate) ? inflationRate : 0.024;
  return clampNum(infl + 0.015 + (rng() - 0.5) * 0.16, -0.12, 0.18);
}
