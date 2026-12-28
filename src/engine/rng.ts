/* engine/rng.ts — sole owner of deterministic randomness.
   State lives in the save (rngState) so same seed + same choices
   reproduce the same sequence, including after save/load. */
export type RngHolder = { seed?: number; rngState?: number };
export type Rng = () => number;

export function normalizeSeed(seed: unknown, fallback = 20261225): number {
  const n = Math.floor(Number(seed));
  return Number.isFinite(n) && n !== 0 ? n >>> 0 : fallback >>> 0;
}
/* One LCG step; mutates only holder.rngState. */
export function nextRandomState(holder: RngHolder): number {
  let s = normalizeSeed(holder.rngState ?? holder.seed ?? 1, 1);
  s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
  holder.rngState = s;
  return s / 4294967296;
}
export function resetRng(holder: RngHolder, seed: number): void {
  holder.seed = normalizeSeed(seed);
  holder.rngState = holder.seed;
}
/* Standalone deterministic stream (mulberry32) for NPC/world sub-streams
   seeded from the game rngState; injectable in tests. */
export function mulberry32(seed: number): Rng {
  let a = normalizeSeed(seed, 1);
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export class SeededRng {
  private holder: RngHolder;
  constructor(seed: number) { this.holder = { seed: normalizeSeed(seed), rngState: normalizeSeed(seed) }; }
  next(): number { return nextRandomState(this.holder); }
  int(a: number, b: number): number { return Math.floor(a + this.next() * (b - a + 1)); }
  pick<T>(arr: readonly T[]): T { return arr[Math.floor(this.next() * arr.length)]; }
  chance(p: number): boolean { return this.next() < p; }
  get state(): number { return this.holder.rngState || 0; }
  reset(seed: number): void { resetRng(this.holder, seed); }
}
export function rngInt(rng: Rng, a: number, b: number): number {
  return Math.floor(a + rng() * (b - a + 1));
}
export function rngPick<T>(rng: Rng, arr: readonly T[]): T {
  return arr[Math.floor(rng() * arr.length)];
}
export function rngNormal(rng: Rng, mean: number, sd: number): number {
  let u = 0, v = 0;
  while (!u) u = rng();
  while (!v) v = rng();
  return mean + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}
