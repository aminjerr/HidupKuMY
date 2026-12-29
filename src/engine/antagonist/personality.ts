/* src/engine/antagonist/personality.ts — 14-trait personality generation,
   archetype-influenced distributions, motivation generation & evolution,
   and gradual explainable personality drift. */

import type { Rng } from "../rng";
import {
  ANTAGONIST_CAPS,
  ARCHETYPES,
  MOTIVATIONS,
  PERSONALITY_TRAITS,
  type AntagonistArchetypeId,
  type MotivationId,
  type MotivationState,
  type PersonalityProfile,
  type PersonalityTrait,
} from "./types";

export const clampTrait = (v: number): number =>
  Math.max(0, Math.min(100, Math.round(Number.isFinite(v) ? v : 50)));

/* Archetype-weighted attribute distribution (0..100).
   Produces coherent profiles (e.g., high aggression + low patience
   for bully, high manipulation + high intelligence + high patience
   for mastermind) rather than uniform noise. */
export function generatePersonality(
  archetypeId: AntagonistArchetypeId,
  rng: Rng,
  baselineOffset = 0,
): PersonalityProfile {
  const def = ARCHETYPES[archetypeId];
  const profile = {} as PersonalityProfile;
  for (const trait of PERSONALITY_TRAITS) {
    const bias = def.traitBiases[trait] ?? 0;
    const spread = Math.floor((rng() + rng() - 1) * 22); /* triangular noise -22..+22 */
    const neutral = trait === "empathy" || trait === "loyalty" ? 52 : 48;
    profile[trait] = clampTrait(neutral + bias + baselineOffset + spread);
  }
  return profile;
}

/* Named archetype-consistent profile builders useful for tests & stories */
export type ArchetypeProfilePreset = "A" | "B" | "C" | "D";
export function generatePresetProfile(preset: ArchetypeProfilePreset, rng: Rng): PersonalityProfile {
  const jitter = () => Math.floor((rng() - 0.5) * 10);
  if (preset === "A") {
    /* High aggression, high jealousy, low patience */
    const p = generatePersonality("bully", rng);
    p.aggression = clampTrait(84 + jitter());
    p.jealousy = clampTrait(78 + jitter());
    p.patience = clampTrait(20 + jitter());
    return p;
  }
  if (preset === "B") {
    /* High manipulation, high intelligence, high patience */
    const p = generatePersonality("mastermind", rng);
    p.manipulation = clampTrait(85 + jitter());
    p.intelligence = clampTrait(88 + jitter());
    p.patience = clampTrait(82 + jitter());
    return p;
  }
  if (preset === "C") {
    /* High greed, low empathy, high ambition */
    const p = generatePersonality("scammer", rng);
    p.greed = clampTrait(86 + jitter());
    p.empathy = clampTrait(18 + jitter());
    p.ambition = clampTrait(84 + jitter());
    return p;
  }
  /* D: High charisma, high narcissism, high manipulation */
  const p = generatePersonality("political-power-manipulator", rng);
  p.charisma = clampTrait(86 + jitter());
  p.narcissism = clampTrait(82 + jitter());
  p.manipulation = clampTrait(84 + jitter());
  return p;
}

/* Gradual, explainable personality drift after significant life events.
   Caps any single event delta at ±12 so personalities evolve realistically. */
export function evolvePersonality(
  profile: PersonalityProfile,
  deltas: Partial<Record<PersonalityTrait, number>>,
): { profile: PersonalityProfile; changed: boolean } {
  let changed = false;
  for (const trait of PERSONALITY_TRAITS) {
    const raw = deltas[trait];
    if (typeof raw !== "number" || !Number.isFinite(raw) || raw === 0) continue;
    const bounded = Math.max(-12, Math.min(12, Math.round(raw)));
    const next = clampTrait(profile[trait] + bounded);
    if (next !== profile[trait]) {
      profile[trait] = next;
      changed = true;
    }
  }
  return { profile, changed };
}

/* Infer compatible motivations weighted by archetype AND personality traits */
export function generateMotivation(
  archetypeId: AntagonistArchetypeId,
  personality: PersonalityProfile,
  rng: Rng,
): MotivationState {
  const def = ARCHETYPES[archetypeId];
  const scored: { id: MotivationId; score: number }[] = MOTIVATIONS.map((id) => {
    let score = def.primaryMotivations.includes(id) ? 35 : 8;
    if (id === "money" || id === "greed") score += personality.greed * 0.45;
    if (id === "power" || id === "control") score += (personality.ambition + personality.narcissism) * 0.25;
    if (id === "revenge") score += personality.revenge * 0.5;
    if (id === "jealousy") score += personality.jealousy * 0.5;
    if (id === "recognition" || id === "social-status") score += (personality.charisma + personality.narcissism) * 0.24;
    if (id === "family-protection") score += (personality.loyalty + personality.empathy) * 0.3;
    if (id === "competition" || id === "ambition") score += personality.ambition * 0.4;
    if (id === "personal-insecurity") score += personality.fear * 0.35 + (100 - personality.charisma) * 0.15;
    score += rng() * 14;
    return { id, score };
  });
  scored.sort((a, b) => b.score - a.score);
  const primary = scored[0].id;
  const secondary = scored.slice(1, 3).map((s) => s.id);
  const intensity = clampTrait(42 + Math.round(scored[0].score * 0.55));
  return { primary, secondary, intensity, history: [] };
}

/* Shift motivation priority when circumstances change, keeping bounded history */
export function shiftMotivation(
  state: MotivationState,
  nextPrimary: MotivationId,
  age: number,
  month: number,
  reason: string,
  intensityDelta = 8,
): boolean {
  state.intensity = clampTrait(state.intensity + intensityDelta);
  if (state.primary === nextPrimary) return false;
  const prev = state.primary;
  state.history.push({ age, month, from: prev, to: nextPrimary, reason });
  if (state.history.length > ANTAGONIST_CAPS.maxMotivationHistory) {
    state.history.splice(0, state.history.length - ANTAGONIST_CAPS.maxMotivationHistory);
  }
  state.secondary = [prev, ...state.secondary.filter((m) => m !== nextPrimary && m !== prev)].slice(0, 2);
  state.primary = nextPrimary;
  return true;
}

/* Personality-based propensity to behave antagonistically at all.
   Ensures most NPCs remain ordinary citizens, not forced villains. */
export function antagonisticDriveOf(p: PersonalityProfile): number {
  const dark =
    p.aggression * 0.2 +
    p.greed * 0.16 +
    p.manipulation * 0.2 +
    p.jealousy * 0.14 +
    p.revenge * 0.16 +
    p.narcissism * 0.14;
  const restraint = p.empathy * 0.28 + p.loyalty * 0.16 + p.fear * 0.08 + p.patience * 0.06;
  return clampTrait(dark - restraint + 38);
}

/* Best-fit archetype selection based on age, context, and personality ONLY.
   NEVER considers ethnicity, religion, or name tokens. */
export function selectArchetypeForNpc(
  age: number,
  context: {
    hasJob?: boolean;
    hasBusiness?: boolean;
    isPartner?: boolean;
    isFamily?: boolean;
    allowFictional?: boolean;
    worldCrime?: number;
  },
  rng: Rng,
): AntagonistArchetypeId {
  const pool: { id: AntagonistArchetypeId; weight: number }[] = [];
  for (const def of Object.values(ARCHETYPES)) {
    if (age < def.minAge) continue;
    if (!context.allowFictional && def.category === "fictional") continue;
    let weight = def.category === "social" ? 18 : def.category === "criminal" ? 5 : 3;
    if (age < 18 && def.category !== "social") continue;
    if (def.id === "toxic-partner" && !context.isPartner) weight = 0.5;
    if (def.id === "toxic-partner" && context.isPartner) weight = 22;
    if (def.id === "bully" && age <= 24) weight += 12;
    if (def.id === "gossip" && age >= 16) weight += 8;
    if (def.id === "jealous-rival" && (context.hasJob || age <= 24)) weight += 10;
    if (def.id === "wealthy-rival" && context.hasBusiness) weight += 10;
    if (def.category === "criminal" && (context.worldCrime ?? 30) > 55) weight += 4;
    if (def.id === "corrupt-individual" && !context.hasJob) weight = 1;
    if (def.id === "personal-nemesis") weight = 1.5; /* normally earned via escalation */
    pool.push({ id: def.id, weight });
  }
  const total = pool.reduce((sum, item) => sum + item.weight, 0);
  let roll = rng() * total;
  for (const item of pool) {
    roll -= item.weight;
    if (roll <= 0) return item.id;
  }
  return "jealous-rival";
}

/* Human-readable summary of the 2 strongest traits + 1 notable trait */
export function summarizePersonality(p: PersonalityProfile): {
  dominant: PersonalityTrait[];
  lowest: PersonalityTrait;
} {
  const sorted = [...PERSONALITY_TRAITS].sort((a, b) => p[b] - p[a]);
  return { dominant: sorted.slice(0, 3), lowest: sorted[sorted.length - 1] };
}
