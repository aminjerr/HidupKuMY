/* src/engine/antagonist/memory.ts — Persistent NPC memories with
   configurable decay, permanent landmark preservation, relevance
   scoring, and bounded mobile-friendly pruning. */

import {
  ANTAGONIST_CAPS,
  type AntagonistMemory,
  type MemoryCategory,
} from "./types";

const PERMANENT_IMPORTANCE_THRESHOLD = 85;
const PERMANENT_CATEGORIES = new Set<MemoryCategory>([
  "betrayal",
  "reconciliation",
  "major-life-event",
]);

export type MemoryInput = {
  id: string;
  category: MemoryCategory;
  eventType: string;
  involvedNpcIds: string[];
  age: number;
  month: number;
  emotionalImpact: number;
  importance: number;
  relationshipKey: string;
  sourceEventId: string;
  summary: string;
  permanent?: boolean;
};

const clampRange = (v: number, min: number, max: number) =>
  Math.max(min, Math.min(max, Math.round(Number.isFinite(v) ? v : 0)));

export function createMemory(input: MemoryInput): AntagonistMemory {
  const importance = clampRange(input.importance, 0, 100);
  const permanent =
    input.permanent === true ||
    importance >= PERMANENT_IMPORTANCE_THRESHOLD ||
    (PERMANENT_CATEGORIES.has(input.category) && importance >= 70);
  return {
    id: input.id,
    category: input.category,
    eventType: input.eventType,
    involvedNpcIds: [...new Set(input.involvedNpcIds.filter(Boolean))],
    age: Math.max(0, Math.floor(input.age)),
    month: Math.max(0, Math.min(11, Math.floor(input.month))),
    emotionalImpact: clampRange(input.emotionalImpact, -100, 100),
    importance,
    strength: permanent ? 100 : clampRange(Math.max(40, importance), 0, 100),
    permanent,
    relationshipKey: input.relationshipKey,
    sourceEventId: input.sourceEventId,
    summary: String(input.summary || "").trim(),
  };
}

export function addMemory(
  memories: AntagonistMemory[],
  input: MemoryInput,
  maxMemories: number = ANTAGONIST_CAPS.maxMemoriesPerNpc,
): AntagonistMemory {
  /* Deduplicate by sourceEventId + category */
  const existing = memories.find(
    (m) => m.id === input.id || (m.sourceEventId === input.sourceEventId && m.category === input.category),
  );
  if (existing) return existing;
  const mem = createMemory(input);
  memories.push(mem);
  pruneMemories(memories, maxMemories);
  return mem;
}

/* Keep all permanent landmark memories; prune weakest transient memories first */
export function pruneMemories(
  memories: AntagonistMemory[],
  maxMemories: number = ANTAGONIST_CAPS.maxMemoriesPerNpc,
): void {
  if (memories.length <= maxMemories) return;
  const permanent = memories.filter((m) => m.permanent);
  const transient = memories
    .filter((m) => !m.permanent)
    .sort((a, b) => b.strength * 0.6 + b.importance * 0.4 - (a.strength * 0.6 + a.importance * 0.4));
  const keepTransient = Math.max(0, maxMemories - permanent.length);
  const merged = [...permanent.slice(-maxMemories), ...transient.slice(0, keepTransient)].sort(
    (a, b) => a.age * 12 + a.month - (b.age * 12 + b.month),
  );
  memories.splice(0, memories.length, ...merged);
}

/* Decay non-permanent memories once per year. Higher importance decays slower.
   Permanent story memories never lose strength or get erased. */
export function decayMemories(
  memories: AntagonistMemory[],
  baseDecayPerYear = 8,
): { decayed: number; forgotten: number } {
  let decayed = 0;
  let forgotten = 0;
  const kept: AntagonistMemory[] = [];
  for (const m of memories) {
    if (m.permanent) {
      m.strength = Math.max(m.strength, 75);
      kept.push(m);
      continue;
    }
    const factor = 1 - Math.min(0.85, (m.importance / 100) * 0.75);
    const step = Math.max(1, Math.round(baseDecayPerYear * factor));
    m.strength = Math.max(0, m.strength - step);
    decayed++;
    if (m.strength <= 6 && m.importance < 55) {
      forgotten++;
      continue;
    }
    kept.push(m);
  }
  memories.splice(0, memories.length, ...kept);
  return { decayed, forgotten };
}

export function retrieveMemories(
  memories: AntagonistMemory[],
  opts: {
    targetId?: string;
    category?: MemoryCategory;
    minStrength?: number;
    limit?: number;
  } = {},
): AntagonistMemory[] {
  const minStrength = opts.minStrength ?? 1;
  const filtered = memories.filter((m) => {
    if (m.strength < minStrength && !m.permanent) return false;
    if (opts.targetId && !m.involvedNpcIds.includes(opts.targetId)) return false;
    if (opts.category && m.category !== opts.category) return false;
    return true;
  });
  filtered.sort((a, b) => {
    const scoreA = a.strength * 0.5 + a.importance * 0.35 + Math.abs(a.emotionalImpact) * 0.15;
    const scoreB = b.strength * 0.5 + b.importance * 0.35 + Math.abs(b.emotionalImpact) * 0.15;
    return scoreB - scoreA;
  });
  return opts.limit ? filtered.slice(0, opts.limit) : filtered;
}

/* Aggregate weighted emotional balance toward a target (-100..+100) */
export function memorySentimentToward(
  memories: AntagonistMemory[],
  targetId: string,
): number {
  const relevant = retrieveMemories(memories, { targetId });
  if (!relevant.length) return 0;
  let num = 0;
  let den = 0;
  for (const m of relevant) {
    const w = (m.permanent ? 1.5 : 1) * (m.strength / 100) * (0.4 + m.importance / 100);
    num += m.emotionalImpact * w;
    den += w;
  }
  return den > 0 ? Math.max(-100, Math.min(100, Math.round(num / den))) : 0;
}

export function hasGrudgeMemory(memories: AntagonistMemory[], targetId: string): boolean {
  return memories.some(
    (m) =>
      m.involvedNpcIds.includes(targetId) &&
      (m.category === "betrayal" || m.category === "humiliation" || m.category === "revenge-opportunity") &&
      (m.permanent || m.strength >= 40),
  );
}
