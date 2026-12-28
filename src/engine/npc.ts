/* engine/npc.ts — owns NPC behavior decisions only: aging risk,
   work/marital/health yearly decision probabilities and notes inputs.
   Identity creation/storage/lookup belongs to npcRegistry.ts; this
   module registers newcomers through the registry and never keeps
   its own NPC store. */
import { registerNewcomer, type RegistryGame, type RegistryNpc } from "./npcRegistry";
import type { Rng } from "./rng";

export type BehaviorNpc = RegistryNpc & {
  age: number; kesihatan: number; bahagia: number; job?: string | null;
  marital?: string; retired?: boolean; personality?: string[];
  closeness?: number; trust?: number;
};
export function npcDeathRiskAge(age: number, kesihatan: number): number {
  if (age >= 103) return 1;
  const base = age >= 100 ? 0.6 : age >= 95 ? 0.32 : age >= 90 ? 0.18
    : age >= 80 ? 0.08 : age >= 70 ? 0.03 : age >= 60 ? 0.011
    : age >= 50 ? 0.004 : age >= 18 ? 0.0012 : 0.0006;
  return base * (kesihatan < 35 ? 1.7 : kesihatan > 75 ? 0.7 : 1);
}
export function npcAgingHealthDelta(age: number, rng: Rng): number {
  if (age > 50) return -Math.max(1, Math.round((age - 50) * 0.16))
    + Math.floor(rng() * 3) - 1;
  return Math.floor(rng() * 4) - 1;
}
export function npcJobSeekChance(disiplin: number, pintar: number): number {
  return 0.35 + disiplin / 300 + pintar / 400;
}
export function npcMarriageChance(sosial: number): number {
  return 0.09 + sosial / 600;
}
export type NpcYearDecision = "kerja" | "kahwin" | "anak" | "pindah" | "rehat";
export function decideNpcYear(npc: BehaviorNpc, rng: Rng): NpcYearDecision {
  if (!npc.alive || npc.retired || npc.age >= 60) return "rehat";
  if (npc.age >= 18 && !npc.job && rng() < 0.5) return "kerja";
  if (npc.age >= 21 && npc.age <= 42 && npc.marital === "Bujang"
    && rng() < npcMarriageChance(55)) return "kahwin";
  if (npc.marital === "Berkahwin" && npc.age >= 22 && npc.age <= 40
    && rng() < 0.16) return "anak";
  if (npc.age >= 18 && npc.age < 65 && rng() < 0.02) return "pindah";
  return "rehat";
}
/* Behavior code creates a person object; identity registration is
   delegated to npcRegistry (single store, unique id). */
export function introduceNpc<T extends BehaviorNpc>(g: RegistryGame, npc: T,
  relation: string): T {
  return registerNewcomer(g, npc, relation);
}
