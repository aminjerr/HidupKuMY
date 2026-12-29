/* src/engine/antagonist/index.ts — Public API, versioned state
   initialiser/migrator, idempotent yearly tick runner, and re-exports.
   Follows the same pure, error-isolated pattern as src/engine/hse.ts. */

import type { Rng } from "../rng";
import { tickIdFor } from "../scheduler";
import { pruneConflicts } from "./conflicts";
import { runAutonomousTick } from "./decision";
import { decayMemories, pruneMemories } from "./memory";
import { pruneRelationships } from "./relationships";
import { defaultReputation, ensureReputation } from "./reputation";
import { maybeCreatePopupFromEvent } from "./storyBridge";
import {
  ANTAGONIST_CAPS,
  ANTAGONIST_SCHEMA_VERSION,
  type AntagonistEvent,
  type AntagonistState,
  type SimGameLike,
} from "./types";

export function defaultAntagonistState(baseReputation = 50): AntagonistState {
  return {
    version: ANTAGONIST_SCHEMA_VERSION,
    lastProcessedYear: -1,
    processedTicks: [],
    profiles: {},
    relationships: {},
    factions: [],
    conflicts: [],
    events: [],
    reputation: defaultReputation(baseReputation),
    pendingPopup: null,
    counters: {
      events: 0,
      conflictsStarted: 0,
      conflictsResolved: 0,
      nemesesCreated: 0,
      reformed: 0,
      factionsFormed: 0,
    },
    config: {
      autonomousBudget: ANTAGONIST_CAPS.autonomousBudgetPerTick,
      memoryDecayPerYear: 8,
      cooldownYears: ANTAGONIST_CAPS.defaultCooldownYears,
      minAntagonistAge: 7,
    },
  };
}

/* Idempotent schema migration & defensive normalization for old saves.
   Preserves all valid existing profiles, memories, relationships, factions,
   and conflict histories while capping array sizes for mobile stability. */
export function ensureAntagonistState(g: SimGameLike): AntagonistState {
  const baseRep = typeof g.stats?.reputasi === "number" ? g.stats.reputasi : 50;
  if (!g.antagonist || typeof g.antagonist !== "object") {
    g.antagonist = defaultAntagonistState(baseRep);
    return g.antagonist;
  }
  const s = g.antagonist;
  const fresh = defaultAntagonistState(baseRep);
  s.version = ANTAGONIST_SCHEMA_VERSION;
  s.lastProcessedYear = typeof s.lastProcessedYear === "number" && Number.isFinite(s.lastProcessedYear)
    ? Math.floor(s.lastProcessedYear)
    : -1;
  if (!Array.isArray(s.processedTicks)) s.processedTicks = [];
  if (s.processedTicks.length > ANTAGONIST_CAPS.maxProcessedTicks) {
    s.processedTicks = s.processedTicks.slice(-ANTAGONIST_CAPS.maxProcessedTicks);
  }
  if (!s.profiles || typeof s.profiles !== "object" || Array.isArray(s.profiles)) s.profiles = {};
  if (!s.relationships || typeof s.relationships !== "object" || Array.isArray(s.relationships)) s.relationships = {};
  if (!Array.isArray(s.factions)) s.factions = [];
  if (!Array.isArray(s.conflicts)) s.conflicts = [];
  if (!Array.isArray(s.events)) s.events = [];
  if (s.pendingPopup === undefined) s.pendingPopup = null;
  s.counters = { ...fresh.counters, ...(s.counters && typeof s.counters === "object" ? s.counters : {}) };
  s.config = { ...fresh.config, ...(s.config && typeof s.config === "object" ? s.config : {}) };
  ensureReputation(g, s);

  /* Enforce caps without losing permanent memories or active nemeses */
  for (const profile of Object.values(s.profiles)) {
    if (!profile || typeof profile !== "object") continue;
    if (!Array.isArray(profile.memories)) profile.memories = [];
    pruneMemories(profile.memories, ANTAGONIST_CAPS.maxMemoriesPerNpc);
  }
  pruneRelationships(s);
  pruneConflicts(s);
  if (s.events.length > ANTAGONIST_CAPS.maxGlobalEvents) {
    s.events = s.events.slice(-ANTAGONIST_CAPS.maxGlobalEvents);
  }
  if (s.factions.length > ANTAGONIST_CAPS.maxFactions * 2) {
    s.factions = s.factions.slice(-ANTAGONIST_CAPS.maxFactions * 2);
  }
  return s;
}

/* Idempotent yearly simulation tick called beside tickHseYear in App.tsx.
   Never throws into the host game loop. */
export function tickAntagonistYear(
  g: SimGameLike,
  rng: Rng,
): { events: AntagonistEvent[]; skipped: boolean } {
  try {
    if (!g || g.dead) return { events: [], skipped: true };
    const state = ensureAntagonistState(g);
    const age = Math.max(0, Math.floor(Number(g.age) || 0));
    const month = Math.max(0, Math.min(11, Math.floor(Number(g.month ?? g.birthMonth ?? 0)) || 0));
    const tickId = tickIdFor(age, month);

    /* Guard against double-execution of the same year */
    if (state.lastProcessedYear === age || state.processedTicks.includes(tickId)) {
      return { events: [], skipped: true };
    }

    /* 1. Decay transient memories (permanent landmarks preserved) */
    for (const profile of Object.values(state.profiles)) {
      decayMemories(profile.memories, state.config.memoryDecayPerYear);
    }

    /* 2. Run budgeted autonomous NPC behaviour */
    const events = runAutonomousTick(g, state, rng, tickId);

    /* 3. Queue at most one notable conflict popup per year */
    const highest = [...events].sort((a, b) => b.severity - a.severity)[0];
    if (highest) maybeCreatePopupFromEvent(g, state, highest);

    /* 4. Mark tick processed deterministically */
    state.lastProcessedYear = age;
    state.processedTicks.push(tickId);
    if (state.processedTicks.length > ANTAGONIST_CAPS.maxProcessedTicks) {
      state.processedTicks.splice(0, state.processedTicks.length - ANTAGONIST_CAPS.maxProcessedTicks);
    }
    return { events, skipped: false };
  } catch {
    return { events: [], skipped: true };
  }
}

export * from "./types";
export * from "./personality";
export * from "./memory";
export * from "./relationships";
export * from "./factions";
export * from "./conflicts";
export * from "./reputation";
export * from "./decision";
export * from "./storyBridge";
