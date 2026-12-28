/* engine/business.ts — owns business state, yearly profit/loss,
   level/status and primary vs side-business vs seeking-job mode.
   It never touches cash/debt directly: profit/loss posts through
   finance.ts exactly once per yearly tick (tickId guard survives
   save/load, so primary business can never be double-counted as
   side business in the same tick). */
import type { AnnualFinancePoster } from "./finance";
import { rngNormal, type Rng } from "./rng";

export type BusinessState = {
  level: number; status: string; lastPostedTick: string;
  lastProfit: number; yearsActive: number;
};
export type BusinessGame = {
  age: number; retired?: boolean; studying?: unknown; job?: unknown;
  flags: Record<string, string | number | boolean>;
  businessState?: BusinessState;
};
export function defaultBusinessState(): BusinessState {
  return { level: 1, status: "kecil", lastPostedTick: "", lastProfit: 0, yearsActive: 0 };
}
export function ensureBusinessState(g: BusinessGame): BusinessState {
  if (!g.businessState || typeof g.businessState !== "object")
    g.businessState = defaultBusinessState();
  const b = g.businessState;
  b.level = Math.max(1, Math.min(5, Math.floor(Number(b.level) || 1)));
  b.status = typeof b.status === "string" && b.status ? b.status : "kecil";
  b.lastPostedTick = typeof b.lastPostedTick === "string" ? b.lastPostedTick : "";
  b.lastProfit = Number.isFinite(Number(b.lastProfit)) ? Math.round(Number(b.lastProfit)) : 0;
  b.yearsActive = Math.max(0, Math.floor(Number(b.yearsActive) || 0));
  return b;
}
export const hasBusiness = (g: BusinessGame): boolean => !!g.flags?.ada_bisnes;
export function isBusinessPrimary(g: BusinessGame): boolean {
  return g.age >= 18 && !g.retired && !g.studying && !g.job && hasBusiness(g);
}
export function isBusinessSeeking(g: BusinessGame): boolean {
  return isBusinessPrimary(g) && g.flags?.bisnes_cari_kerja === true;
}
export function isBusinessFocused(g: BusinessGame): boolean {
  return isBusinessPrimary(g) && !isBusinessSeeking(g);
}
export type BusinessMode = "tiada" | "utama" | "utama-cari-kerja" | "sampingan";
export function businessMode(g: BusinessGame): BusinessMode {
  if (!hasBusiness(g)) return "tiada";
  if (isBusinessSeeking(g)) return "utama-cari-kerja";
  if (isBusinessPrimary(g)) return "utama";
  return "sampingan";
}
export function computeBusinessProfit(rng: Rng, worldIncomeMult: number,
  businessHealth: number, boost: number): number {
  return Math.round(rngNormal(rng, 7000, 11000) * worldIncomeMult
    * (0.85 + (businessHealth || 50) / 330) * boost);
}
function updateLevel(b: BusinessState, profit: number): void {
  if (profit >= 15000) b.level = Math.min(5, b.level + 1);
  else if (profit <= -15000) b.level = Math.max(1, b.level - 1);
  b.status = b.level >= 4 ? "besar" : b.level >= 2 ? "berkembang" : "kecil";
}
/* Post one yearly profit/loss. Returns profit, or null when this tick
   was already posted (primary + side paths, repeated tick, save/load). */
export function postBusinessYearOnce(g: BusinessGame, tickId: string,
  poster: AnnualFinancePoster, rng: Rng, worldIncomeMult: number,
  businessHealth: number): number | null {
  const b = ensureBusinessState(g);
  if (b.lastPostedTick === tickId) return null;
  b.lastPostedTick = tickId;
  const boost = Number(g.flags.bisnes_boost || 0) > 0 ? 1.1 : 1;
  g.flags.bisnes_boost = 0;
  const profit = computeBusinessProfit(rng, worldIncomeMult, businessHealth, boost);
  b.lastProfit = profit;
  b.yearsActive += 1;
  updateLevel(b, profit);
  if (profit >= 0) poster.income(profit, "Untung perniagaan");
  else poster.spend({ "Perniagaan": -profit });
  return profit;
}
