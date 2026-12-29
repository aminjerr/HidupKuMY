/* src/engine/antagonist/conflicts.ts — Dynamic 5-stage conflict engine
   supporting creation, context-aware Malaysian settings, meaningful
   escalation/de-escalation, regression, reformation, nemesis promotion,
   and natural resolution. */

import type { Rng } from "../rng";
import {
  ANTAGONIST_CAPS,
  ARCHETYPES,
  CONFLICT_TYPE_LABELS,
  PROGRESSION_THRESHOLDS,
  type AntagonistProfileRecord,
  type AntagonistState,
  type ConflictOutcome,
  type ConflictRecord,
  type ConflictStage,
  type ConflictType,
  type MalaysianSetting,
  type SimGameLike,
} from "./types";

const clamp = (v: number, min: number, max: number) =>
  Math.max(min, Math.min(max, Math.round(Number.isFinite(v) ? v : 0)));

export function selectSettingForContext(
  g: SimGameLike,
  profile: AntagonistProfileRecord | null,
  rng: Rng,
): MalaysianSetting {
  const age = g.age || 0;
  if (age < 18) {
    return rng() < 0.6 ? "school-university" : rng() < 0.5 ? "kampung" : "flat-apartment";
  }
  if (profile) {
    const prefs = ARCHETYPES[profile.archetype].preferredSettings;
    if (prefs.length) return prefs[Math.floor(rng() * prefs.length)];
  }
  if (g.job?.title) {
    return rng() < 0.65 ? "office" : "urban-commercial";
  }
  const pool: MalaysianSetting[] = [
    "residential",
    "flat-apartment",
    "urban-commercial",
    "shopping-centre",
    "small-business",
    "kampung",
  ];
  return pool[Math.floor(rng() * pool.length)];
}

export function createConflict(
  state: AntagonistState,
  opts: {
    id: string;
    type: ConflictType;
    setting: MalaysianSetting;
    initiatorId: string;
    targetId: string;
    triggerEvent: string;
    origin: string;
    severity?: number;
    stage?: ConflictStage;
    age: number;
    month: number;
    resolutionCondition?: string;
  },
): ConflictRecord {
  const existing = state.conflicts.find((c) => c.id === opts.id);
  if (existing) return existing;

  const conflict: ConflictRecord = {
    id: opts.id,
    type: opts.type,
    setting: opts.setting,
    participants: [...new Set([opts.initiatorId, opts.targetId].filter(Boolean))],
    initiatorId: opts.initiatorId,
    targetId: opts.targetId,
    triggerEvent: opts.triggerEvent,
    origin: opts.origin,
    severity: clamp(opts.severity ?? 22, 0, 100),
    stage: opts.stage ?? 1,
    startAge: opts.age,
    startMonth: Math.max(0, Math.min(11, opts.month)),
    lastAge: opts.age,
    status: "active",
    outcome: null,
    resolutionCondition: opts.resolutionCondition || "Permohonan maaf, rundingan, atau masa yang meredakan ketegangan.",
    escalationHistory: [],
    consequences: [],
  };
  state.conflicts.push(conflict);
  state.counters.conflictsStarted++;
  pruneConflicts(state);
  return conflict;
}

export function pruneConflicts(state: AntagonistState): void {
  const active = state.conflicts.filter((c) => c.status === "active" || c.status === "permanent");
  const inactive = state.conflicts.filter((c) => c.status === "resolved" || c.status === "dormant");

  if (active.length > ANTAGONIST_CAPS.maxActiveConflicts) {
    active.sort((a, b) => (b.stage * 20 + b.severity) - (a.stage * 20 + a.severity));
    const demoted = active.splice(ANTAGONIST_CAPS.maxActiveConflicts);
    for (const c of demoted) {
      if (c.status === "active") c.status = "dormant";
      inactive.push(c);
    }
  }
  inactive.sort((a, b) => b.lastAge - a.lastAge);
  const keptInactive = inactive.slice(0, ANTAGONIST_CAPS.maxResolvedConflicts);
  state.conflicts = [...active, ...keptInactive];
}

export function recordEscalation(
  conflict: ConflictRecord,
  fromStage: ConflictStage,
  toStage: ConflictStage,
  age: number,
  month: number,
  reason: string,
  eventId: string,
): void {
  conflict.escalationHistory.push({
    age,
    month: Math.max(0, Math.min(11, month)),
    fromStage,
    toStage,
    reason,
    eventId,
  });
  if (conflict.escalationHistory.length > ANTAGONIST_CAPS.maxEscalationHistory) {
    conflict.escalationHistory.splice(0, conflict.escalationHistory.length - ANTAGONIST_CAPS.maxEscalationHistory);
  }
}

export function computeStageForPressure(pressure: number): ConflictStage {
  if (pressure >= PROGRESSION_THRESHOLDS[5]) return 5;
  if (pressure >= PROGRESSION_THRESHOLDS[4]) return 4;
  if (pressure >= PROGRESSION_THRESHOLDS[3]) return 3;
  if (pressure >= PROGRESSION_THRESHOLDS[2]) return 2;
  return 1;
}

/* Evaluates a meaningful triggering event for stage progression/regression.
   Never blindly advances stages on every tick. */
export function evaluateStageTransition(
  state: AntagonistState,
  profile: AntagonistProfileRecord,
  conflict: ConflictRecord | null,
  pressureDelta: number,
  opts: {
    age: number;
    month: number;
    reason: string;
    eventId: string;
    isSignificantTrigger: boolean;
    playerReconciling?: boolean;
  },
): {
  changed: boolean;
  fromStage: ConflictStage;
  toStage: ConflictStage;
  becameNemesis: boolean;
  reformed: boolean;
} {
  const fromStage = profile.stage;
  const def = ARCHETYPES[profile.archetype];
  const p = profile.personality;

  let scaledDelta = pressureDelta;
  if (pressureDelta > 0) {
    const traitBoost = 0.75 + (p.revenge * 0.25 + p.aggression * 0.2 + p.impulsiveness * 0.15) / 100;
    const restraint = p.patience * 0.12 + p.empathy * 0.16;
    scaledDelta = Math.round(pressureDelta * def.escalationRate * traitBoost * (1 - restraint / 220));
  } else if (pressureDelta < 0 && opts.playerReconciling) {
    const open = 0.8 + (p.empathy * 0.35 + p.patience * 0.2 - p.revenge * 0.25) / 100;
    scaledDelta = Math.round(pressureDelta * Math.max(0.4, open));
  }

  profile.pressure = clamp(profile.pressure + scaledDelta, 0, 100);
  let targetStage = fromStage;

  /* Stage changes only when crossing threshold AND backed by a meaningful trigger */
  if (opts.isSignificantTrigger && scaledDelta > 0) {
    const candidate = computeStageForPressure(profile.pressure);
    if (candidate > fromStage) {
      /* Advance at most 1 stage per significant event so progression stays dramatic and earned */
      targetStage = Math.min(5, fromStage + 1) as ConflictStage;
    }
  } else if (scaledDelta < 0) {
    const candidate = computeStageForPressure(profile.pressure);
    if (candidate < fromStage && (!profile.isNemesis || opts.playerReconciling)) {
      targetStage = Math.max(1, fromStage - 1) as ConflictStage;
    }
  }

  let becameNemesis = false;
  let reformed = false;

  if (targetStage !== fromStage) {
    profile.stage = targetStage;
    if (conflict) {
      conflict.stage = targetStage;
      conflict.lastAge = opts.age;
      conflict.severity = clamp(conflict.severity + (targetStage > fromStage ? 14 : -12), 0, 100);
      recordEscalation(conflict, fromStage, targetStage, opts.age, opts.month, opts.reason, opts.eventId);
      if (targetStage === 5) {
        conflict.status = "permanent";
      }
    }
    if (targetStage === 5 && !profile.isNemesis) {
      profile.isNemesis = true;
      profile.nemesisTitle = `${CONFLICT_TYPE_LABELS[conflict?.type || "personal-rivalry"]} Abadi`;
      state.counters.nemesesCreated++;
      becameNemesis = true;
    }
  } else if (conflict) {
    conflict.lastAge = opts.age;
    conflict.severity = clamp(conflict.severity + Math.round(scaledDelta * 0.4), 0, 100);
  }

  /* Check organic reformation when pressure collapses and empathy/patience allow change */
  if (
    opts.playerReconciling &&
    profile.pressure <= 10 &&
    profile.status !== "reformed" &&
    (p.empathy >= 42 || p.patience >= 55) &&
    !profile.isNemesis
  ) {
    profile.status = "reformed";
    state.counters.reformed++;
    reformed = true;
  }

  return {
    changed: targetStage !== fromStage,
    fromStage,
    toStage: targetStage,
    becameNemesis,
    reformed,
  };
}

export function resolveConflict(
  state: AntagonistState,
  conflictId: string,
  outcome: ConflictOutcome,
  age: number,
  consequence?: string,
): boolean {
  const conflict = state.conflicts.find((c) => c.id === conflictId);
  if (!conflict || conflict.status === "resolved") return false;
  if (outcome === "permanent-rivalry") {
    conflict.status = "permanent";
  } else {
    conflict.status = "resolved";
    state.counters.conflictsResolved++;
  }
  conflict.outcome = outcome;
  conflict.lastAge = age;
  if (consequence && !conflict.consequences.includes(consequence)) {
    conflict.consequences.push(consequence);
  }
  return true;
}

export function activeConflictsForNpc(state: AntagonistState, npcId: string): ConflictRecord[] {
  return state.conflicts.filter(
    (c) => (c.status === "active" || c.status === "permanent") && c.participants.includes(npcId),
  );
}

export function activePlayerConflicts(state: AntagonistState): ConflictRecord[] {
  return state.conflicts.filter(
    (c) => (c.status === "active" || c.status === "permanent") && c.participants.includes("player"),
  );
}
