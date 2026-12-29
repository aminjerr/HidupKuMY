/* src/engine/antagonist/decision.ts — Unified hybrid behaviour decision
   engine combining autonomous NPC simulation and reactive player-triggered
   responses under a single conflict-free arbitrator (per-NPC tick lock,
   cooldowns, bounded event budget, deduplicated event IDs).
   Strictly culturally neutral: never uses ethnicity, religion, or name pools. */

import { activeNpcs, lookupNpc } from "../npcRegistry";
import { shortNameOf } from "../names";
import type { Rng } from "../rng";
import { tickIdFor } from "../scheduler";
import {
  activeConflictsForNpc,
  createConflict,
  evaluateStageTransition,
  resolveConflict,
  selectSettingForContext,
} from "./conflicts";
import {
  betrayFactionMember,
  createFaction,
  factionKindForArchetype,
  joinFaction,
  leaveFaction,
  setFactionAlliance,
  setFactionRivalry,
} from "./factions";
import {
  addMemory,
  hasGrudgeMemory,
  memorySentimentToward,
} from "./memory";
import {
  antagonisticDriveOf,
  evolvePersonality,
  generateMotivation,
  generatePersonality,
  selectArchetypeForNpc,
  shiftMotivation,
} from "./personality";
import {
  detectFamilyRivalry,
  getOrCreateRelationship,
  relKeyOf,
  updateRelationship,
} from "./relationships";
import {
  applyContextualReputation,
  applyRumourWithTrustGate,
} from "./reputation";
import {
  ANTAGONIST_CAPS,
  ARCHETYPES,
  SETTING_LABELS,
  type AntagonistArchetypeId,
  type AntagonistEvent,
  type AntagonistEventType,
  type AntagonistProfileRecord,
  type AntagonistState,
  type ConflictRecord,
  type ConflictType,
  type PlayerAntagonistAction,
  type ReactiveTriggerKind,
  type SimGameLike,
} from "./types";

const INDEPENDENT_GOALS = [
  "mencari peluang kerja lebih baik",
  "memperluas pengaruh dalam komuniti",
  "mengukuhkan kedudukan kewangan keluarga",
  "membuktikan kebolehan diri di tempat kerja",
  "mengawal persaingan perniagaan setempat",
  "menjaga nama baik sendiri dalam kejiranan",
  "membina jaringan kenalan baharu",
  "mengumpul simpanan untuk projek peribadi",
];

function npcShortLabel(g: SimGameLike, npcId: string): string {
  if (npcId === "player") return g.nameShort || shortNameOf(String(g.name || ""), undefined) || "anda";
  const npc = lookupNpc(g, npcId) as any;
  if (!npc) return "kenalan";
  return shortNameOf(String(npc.name || ""), npc.familyBg) || "kenalan";
}

function deterministicEventId(
  state: AntagonistState,
  type: AntagonistEventType,
  actorId: string,
  targetId: string,
  tickId: string,
): string {
  const seq = state.counters.events + 1;
  return `ae-${tickId}-${type}-${actorId}-${targetId}-${seq}`;
}

export function recordAntagonistEvent(
  state: AntagonistState,
  input: {
    id?: string;
    type: AntagonistEventType;
    age: number;
    month: number;
    tickId: string;
    actorId: string;
    targetId: string;
    conflictId?: string | null;
    factionId?: string | null;
    severity: number;
    text: string;
    source: "autonomous" | "reactive" | "player" | "system";
  },
): AntagonistEvent {
  const id = input.id || deterministicEventId(state, input.type, input.actorId, input.targetId, input.tickId);
  const existing = state.events.find((e) => e.id === id);
  if (existing) return existing;

  state.counters.events++;
  const evt: AntagonistEvent = {
    id,
    type: input.type,
    age: input.age,
    month: Math.max(0, Math.min(11, input.month)),
    tickId: input.tickId,
    actorId: input.actorId,
    targetId: input.targetId,
    conflictId: input.conflictId ?? null,
    factionId: input.factionId ?? null,
    severity: Math.max(0, Math.min(100, Math.round(input.severity))),
    text: input.text,
    source: input.source,
  };
  state.events.push(evt);
  if (state.events.length > ANTAGONIST_CAPS.maxGlobalEvents) {
    state.events.splice(0, state.events.length - ANTAGONIST_CAPS.maxGlobalEvents);
  }
  return evt;
}

export function isNpcEligible(g: SimGameLike, npc: any): boolean {
  if (!npc || !npc.id || npc.alive === false) return false;
  if (npc.id === "player") return false;
  const age = typeof npc.age === "number" ? npc.age : g.age || 0;
  return age >= (g.antagonist?.config?.minAntagonistAge ?? 7);
}

/* Creates an antagonist profile for an existing NPC without touching its
   identity fields (name, familyBg, religion, role). */
export function ensureNpcProfile(
  g: SimGameLike,
  state: AntagonistState,
  npcId: string,
  rng: Rng,
  opts: {
    forcedArchetype?: AntagonistArchetypeId;
    allowFictional?: boolean;
  } = {},
): AntagonistProfileRecord | null {
  const existing = state.profiles[npcId];
  if (existing) return existing;
  if (Object.keys(state.profiles).length >= ANTAGONIST_CAPS.maxTracked) return null;

  const npc = lookupNpc(g, npcId) as any;
  if (!npc) return null;

  const playerAge = g.age || 0;
  const npcAge = typeof npc.age === "number" ? npc.age : playerAge;
  const minEffectiveAge = Math.max(playerAge, npcAge >= 7 ? Math.min(playerAge, npcAge) : playerAge);

  const allowFictional = opts.allowFictional ?? playerAge >= 18;
  const relLabel = String(npc.relationToPlayer || "");
  let archetype = opts.forcedArchetype || selectArchetypeForNpc(
    minEffectiveAge,
    {
      hasJob: Boolean(npc.job || g.job?.title),
      hasBusiness: Boolean(g.flags?.hasBusiness || g.business),
      isPartner: relLabel === "Pasangan" || npc.id === g.spouseId,
      isFamily: detectFamilyRivalry(g, npcId),
      allowFictional,
      worldCrime: Number(g.worldState?.crime ?? 30),
    },
    rng,
  );
  /* Enforce strict age gating for criminal/fictional archetypes */
  if (playerAge < 18 && ARCHETYPES[archetype].category !== "social") {
    archetype = "jealous-rival";
  }

  const def = ARCHETYPES[archetype];
  const personality = generatePersonality(archetype, rng);
  const motivation = generateMotivation(archetype, personality, rng);
  const setting = selectSettingForContext(g, null, rng);

  const profile: AntagonistProfileRecord = {
    npcId,
    archetype,
    secondaryArchetypes: [],
    category: def.category,
    personality,
    motivation,
    stage: 1,
    pressure: 15,
    status: "active",
    factionId: null,
    setting,
    lastActionTick: "",
    cooldownUntilAge: 0,
    lastActionKind: "",
    lastDecisionSource: null,
    memories: [],
    isNemesis: false,
    nemesisTitle: "",
    createdAge: playerAge,
    independentGoal: INDEPENDENT_GOALS[Math.floor(rng() * INDEPENDENT_GOALS.length)],
  };

  state.profiles[npcId] = profile;
  getOrCreateRelationship(state, npcId, "player", playerAge, {
    score: -8,
    trust: typeof npc.trust === "number" ? npc.trust : 48,
    familyRivalry: detectFamilyRivalry(g, npcId),
  });
  return profile;
}

/* Unified decision guard: guarantees an NPC never receives contradictory
   autonomous and reactive actions during the same tick. */
export function canNpcActThisTick(
  profile: AntagonistProfileRecord,
  tickId: string,
  source: "autonomous" | "reactive",
  age: number,
): boolean {
  if (profile.status === "departed" || profile.status === "jailed") return false;
  if (profile.lastActionTick === tickId) {
    /* Reactive events may supersede nothing — one authoritative action per tick */
    return false;
  }
  if (source === "autonomous" && profile.cooldownUntilAge > age) return false;
  return true;
}

function choosePrimaryAction(
  profile: AntagonistProfileRecord,
  sentimentToPlayer: number,
  rng: Rng,
): "rumour" | "insult" | "pressure" | "betray" | "npc-rivalry" | "npc-alliance" | "faction" | "reform" | "depart" | "quiet" {
  const p = profile.personality;
  if (profile.status === "reconciled" || profile.status === "reformed") {
    return rng() < 0.08 && profile.pressure > 20 ? "rumour" : "quiet";
  }
  if (profile.stage <= 1 && p.empathy >= 50 && sentimentToPlayer >= -10 && rng() < 0.2) {
    return "reform";
  }
  if (profile.stage <= 2 && rng() < 0.04) {
    return "depart";
  }
  /* Independent NPC life — prioritize NPC-to-NPC interactions regularly */
  if (rng() < 0.34) {
    return p.loyalty >= 45 && rng() < 0.45 ? "npc-alliance" : "npc-rivalry";
  }
  if (ARCHETYPES[profile.archetype].prefersFaction && !profile.factionId && rng() < 0.35) {
    return "faction";
  }
  if (profile.stage >= 3 && p.manipulation >= 60 && rng() < 0.3) return "betray";
  if (p.manipulation >= 55 && p.aggression < 60) return "rumour";
  if (p.aggression >= 65 && profile.stage >= 2) return "pressure";
  if (sentimentToPlayer < -25 || p.jealousy >= 60) return "insult";
  return "quiet";
}

function findOrCreatePlayerConflict(
  g: SimGameLike,
  state: AntagonistState,
  profile: AntagonistProfileRecord,
  eventId: string,
  trigger: string,
  rng: Rng,
): ConflictRecord {
  const existing = activeConflictsForNpc(state, profile.npcId).find((c) => c.participants.includes("player"));
  if (existing) return existing;
  const def = ARCHETYPES[profile.archetype];
  const type: ConflictType = def.defaultConflictTypes[Math.floor(rng() * def.defaultConflictTypes.length)] || "personal-rivalry";
  return createConflict(state, {
    id: `cf-${profile.npcId}-player-${g.age}`,
    type,
    setting: profile.setting || selectSettingForContext(g, profile, rng),
    initiatorId: profile.npcId,
    targetId: "player",
    triggerEvent: eventId,
    origin: trigger,
    severity: 18 + profile.stage * 8,
    stage: profile.stage,
    age: g.age || 0,
    month: g.month ?? g.birthMonth ?? 0,
  });
}

/* Executes budgeted autonomous simulation for one game year.
   NPCs live independent lives (rivalries, alliances, factions) and do NOT
   relentlessly target the player. */
export function runAutonomousTick(
  g: SimGameLike,
  state: AntagonistState,
  rng: Rng,
  tickId: string,
): AntagonistEvent[] {
  const produced: AntagonistEvent[] = [];
  const age = g.age || 0;
  const month = g.month ?? g.birthMonth ?? 0;
  if (age < state.config.minAntagonistAge) return produced;

  const npcs = activeNpcs(g).filter((n: any) => isNpcEligible(g, n)) as any[];
  if (npcs.length === 0) return produced;

  /* 1. Gradually discover a small subset of realistic antagonists (not every NPC!) */
  const maxDesired = Math.min(8, Math.max(2, Math.floor(npcs.length * 0.25)));
  const activeProfiles = Object.values(state.profiles).filter((p) => p.status === "active");
  if (activeProfiles.length < maxDesired && rng() < (age < 18 ? 0.35 : 0.48)) {
    const candidates = npcs.filter((n) => !state.profiles[n.id]);
    if (candidates.length) {
      const picked = candidates[Math.floor(rng() * candidates.length)];
      /* Check natural propensity via personality roll: most ordinary NPCs stay neutral */
      const previewArch = selectArchetypeForNpc(age, { allowFictional: age >= 18 }, rng);
      const previewPers = generatePersonality(previewArch, rng);
      const drive = antagonisticDriveOf(previewPers);
      const lowTrust = typeof picked.trust === "number" && picked.trust < 42;
      if (drive >= 52 || lowTrust) {
        const created = ensureNpcProfile(g, state, picked.id, rng, {
          forcedArchetype: previewArch,
          allowFictional: age >= 18,
        });
        if (created) {
          created.personality = previewPers;
          created.motivation = generateMotivation(created.archetype, previewPers, rng);
        }
      }
    }
  }

  /* 2. Execute budgeted autonomous actions across existing profiles */
  const profiles = Object.values(state.profiles)
    .filter((p) => canNpcActThisTick(p, tickId, "autonomous", age));
  /* Deterministic priority order: higher stage + lower cooldown first */
  profiles.sort((a, b) => (b.stage * 10 + b.pressure * 0.1) - (a.stage * 10 + a.pressure * 0.1));

  let budget = state.config.autonomousBudget;
  for (const profile of profiles) {
    if (budget <= 0) break;
    const npc = lookupNpc(g, profile.npcId) as any;
    if (!npc || npc.alive === false) {
      profile.status = "departed";
      continue;
    }

    const sentiment = memorySentimentToward(profile.memories, "player");
    const action = choosePrimaryAction(profile, sentiment, rng);
    if (action === "quiet") continue;

    budget--;
    profile.lastActionTick = tickId;
    profile.cooldownUntilAge = age + state.config.cooldownYears;
    profile.lastActionKind = action;
    profile.lastDecisionSource = "autonomous";
    const actorName = npcShortLabel(g, profile.npcId);

    if (action === "npc-rivalry" || action === "npc-alliance") {
      const others = npcs.filter((n) => n.id !== profile.npcId);
      if (!others.length) continue;
      const other = others[Math.floor(rng() * others.length)];
      const otherName = npcShortLabel(g, other.id);
      if (action === "npc-alliance") {
        updateRelationship(g, state, profile.npcId, other.id, {
          score: 18,
          trust: 12,
          alliance: true,
          reason: "Pakatan peribadi",
        });
        const evt = recordAntagonistEvent(state, {
          type: "AntagonistFormedAlliance",
          age,
          month,
          tickId,
          actorId: profile.npcId,
          targetId: other.id,
          severity: 20,
          text: `${actorName} menjalinkan pakatan dengan ${otherName} untuk ${profile.independentGoal}.`,
          source: "autonomous",
        });
        addMemory(profile.memories, {
          id: `mem-${evt.id}`,
          category: "positive",
          eventType: evt.type,
          involvedNpcIds: [profile.npcId, other.id],
          age,
          month,
          emotionalImpact: 24,
          importance: 45,
          relationshipKey: relKeyOf(profile.npcId, other.id),
          sourceEventId: evt.id,
          summary: evt.text,
        });
        produced.push(evt);
      } else {
        /* Can produce one-sided hostility where target is unaware */
        const secret = profile.personality.manipulation >= 55 && rng() < 0.55;
        updateRelationship(g, state, profile.npcId, other.id, {
          score: -22,
          trust: -14,
          awareness: !secret,
          secret,
          reason: "Persaingan dalaman",
        });
        const evt = recordAntagonistEvent(state, {
          type: "AntagonistStartedRivalry",
          age,
          month,
          tickId,
          actorId: profile.npcId,
          targetId: other.id,
          severity: 32,
          text: secret
            ? `${actorName} mula menyimpan dendam senyap terhadap ${otherName}.`
            : `${actorName} bertelagah dengan ${otherName} di ${SETTING_LABELS[profile.setting]}.`,
          source: "autonomous",
        });
        addMemory(profile.memories, {
          id: `mem-${evt.id}`,
          category: "negative",
          eventType: evt.type,
          involvedNpcIds: [profile.npcId, other.id],
          age,
          month,
          emotionalImpact: -28,
          importance: 48,
          relationshipKey: relKeyOf(profile.npcId, other.id),
          sourceEventId: evt.id,
          summary: evt.text,
        });
        produced.push(evt);
      }
      continue;
    }

    if (action === "faction") {
      const existingFaction = state.factions.find(
        (f) => f.active && f.kind === factionKindForArchetype(profile.category),
      );
      if (existingFaction && existingFaction.memberIds.length < 6) {
        joinFaction(state, existingFaction.id, profile.npcId, age, month, "member", actorName);
        const evt = recordAntagonistEvent(state, {
          type: "AntagonistJoinedFaction",
          age,
          month,
          tickId,
          actorId: profile.npcId,
          targetId: existingFaction.id,
          factionId: existingFaction.id,
          severity: 40,
          text: `${actorName} menyertai ${existingFaction.name}.`,
          source: "autonomous",
        });
        produced.push(evt);
      } else if (age >= 18 || profile.category === "social") {
        const f = createFaction(state, {
          kind: factionKindForArchetype(profile.category),
          setting: profile.setting,
          leaderId: profile.npcId,
          age,
          month,
          rng,
        });
        if (f) {
          const otherFac = state.factions.find((x) => x.active && x.id !== f.id);
          if (otherFac && rng() < 0.5) {
            setFactionRivalry(state, f.id, otherFac.id, age, month);
          } else if (otherFac && rng() < 0.25) {
            setFactionAlliance(state, f.id, otherFac.id, age, month);
          }
          const evt = recordAntagonistEvent(state, {
            type: "AntagonistFactionFormed",
            age,
            month,
            tickId,
            actorId: profile.npcId,
            targetId: f.id,
            factionId: f.id,
            severity: 46,
            text: `${actorName} menubuhkan ${f.name} di ${SETTING_LABELS[profile.setting]}.`,
            source: "autonomous",
          });
          produced.push(evt);
        }
      }
      continue;
    }

    if (action === "reform") {
      profile.status = "reformed";
      profile.pressure = Math.max(0, profile.pressure - 30);
      state.counters.reformed++;
      evolvePersonality(profile.personality, { empathy: 6, patience: 5, aggression: -6 });
      const evt = recordAntagonistEvent(state, {
        type: "AntagonistReformed",
        age,
        month,
        tickId,
        actorId: profile.npcId,
        targetId: "player",
        severity: 12,
        text: `${actorName} memilih untuk berubah sikap dan menjauhi konflik.`,
        source: "autonomous",
      });
      produced.push(evt);
      continue;
    }

    if (action === "depart") {
      profile.status = "departed";
      if (profile.factionId) leaveFaction(state, profile.factionId, profile.npcId, age, month, actorName, "berpindah");
      for (const cf of activeConflictsForNpc(state, profile.npcId)) {
        resolveConflict(state, cf.id, "npc-departure", age, `${actorName} berpindah ke tempat lain.`);
      }
      const evt = recordAntagonistEvent(state, {
        type: "AntagonistLeftTown",
        age,
        month,
        tickId,
        actorId: profile.npcId,
        targetId: "player",
        severity: 16,
        text: `${actorName} berpindah keluar dari kawasan dan konflik mereda.`,
        source: "autonomous",
      });
      produced.push(evt);
      continue;
    }

    /* Player-facing autonomous conflict actions */
    if (action === "rumour" || action === "insult" || action === "pressure" || action === "betray") {
      const typeMap: Record<"rumour" | "insult" | "pressure" | "betray", AntagonistEventType> = {
        rumour: "AntagonistStartedRumour",
        insult: "AntagonistInsultedPlayer",
        pressure: "AntagonistEscalatedConflict",
        betray: "AntagonistBetrayedPlayer",
      };
      const evtId = deterministicEventId(state, typeMap[action], profile.npcId, "player", tickId);
      const cf = findOrCreatePlayerConflict(g, state, profile, evtId, action, rng);

      let text = `${actorName} melontarkan sindiran terhadap anda di ${SETTING_LABELS[cf.setting]}.`;
      let pressureGain = 10;
      let repResisted = false;

      if (action === "rumour") {
        const res = applyRumourWithTrustGate(g, state, {
          basePenalty: 6 + profile.stage * 2,
          domain: cf.setting === "office" ? "workplace" : cf.setting === "kampung" ? "community" : "social",
          audienceTrust: state.reputation.personal,
          spreaderCharisma: profile.personality.charisma,
          isFalse: true,
        });
        repResisted = res.resisted;
        text = res.resisted
          ? `${actorName} cuba menyebar gosip, tetapi kenalan rapat tidak mempercayainya.`
          : `${actorName} menyebarkan khabar angin mengenai anda di ${SETTING_LABELS[cf.setting]}.`;
        pressureGain = res.resisted ? 6 : 12;
      } else if (action === "pressure") {
        applyContextualReputation(g, state, { social: -4, personal: -3 });
        text = `${actorName} memberi tekanan serius dan mengugut reputasi anda.`;
        pressureGain = 16;
      } else if (action === "betray") {
        if (profile.factionId && rng() < 0.35) {
          betrayFactionMember(state, profile.factionId, profile.npcId, age, month, actorName);
        }
        applyContextualReputation(g, state, { personal: -7, workplace: -5 });
        updateRelationship(g, state, profile.npcId, "player", {
          score: -24,
          trust: -28,
          betrayed: true,
          reason: "Pengkhianatan",
        });
        text = `${actorName} mengkhianati kepercayaan yang pernah anda berikan.`;
        pressureGain = 22;
      } else {
        updateRelationship(g, state, profile.npcId, "player", {
          score: -10,
          trust: -8,
          reason: "Kata-kata kesat",
        });
      }

      const trans = evaluateStageTransition(state, profile, cf, pressureGain, {
        age,
        month,
        reason: text,
        eventId: evtId,
        isSignificantTrigger: !repResisted && pressureGain >= 12,
      });

      const evt = recordAntagonistEvent(state, {
        id: evtId,
        type: trans.becameNemesis ? "AntagonistBecameNemesis" : typeMap[action],
        age,
        month,
        tickId,
        actorId: profile.npcId,
        targetId: "player",
        conflictId: cf.id,
        severity: Math.min(100, 20 + profile.stage * 15),
        text: trans.becameNemesis ? `${actorName} kini menjadi Nemesis peribadi anda.` : text,
        source: "autonomous",
      });

      addMemory(profile.memories, {
        id: `mem-${evt.id}`,
        category: action === "betray" ? "betrayal" : action === "rumour" ? "humiliation" : "negative",
        eventType: evt.type,
        involvedNpcIds: [profile.npcId, "player"],
        age,
        month,
        emotionalImpact: action === "betray" ? -68 : -26,
        importance: action === "betray" ? 88 : 52 + profile.stage * 5,
        relationshipKey: relKeyOf(profile.npcId, "player"),
        sourceEventId: evt.id,
        summary: evt.text,
      });

      produced.push(evt);
    }
  }

  return produced;
}

/* Reactive behaviour: responds to concrete player/world triggers.
   Response depends on personality, memory, motivation, and relationship history. */
export function handleReactiveTrigger(
  g: SimGameLike,
  state: AntagonistState,
  npcId: string,
  trigger: ReactiveTriggerKind,
  rng: Rng,
  note = "",
): AntagonistEvent | null {
  const age = g.age || 0;
  const month = g.month ?? g.birthMonth ?? 0;
  const tickId = tickIdFor(age, month);
  const profile = ensureNpcProfile(g, state, npcId, rng, { allowFictional: age >= 18 });
  if (!profile) return null;
  if (!canNpcActThisTick(profile, tickId, "reactive", age)) return null;

  profile.lastActionTick = tickId;
  profile.lastActionKind = `react:${trigger}`;
  profile.lastDecisionSource = "reactive";

  const p = profile.personality;
  const actorName = npcShortLabel(g, npcId);
  const grudge = hasGrudgeMemory(profile.memories, "player");
  const reconcilable = trigger === "player-apology" || trigger === "reconciliation-attempt";

  let deltaScore = 0;
  let pressureDelta = 0;
  let eventType: AntagonistEventType = "AntagonistEscalatedConflict";
  let text = note || `${actorName} bertindak balas terhadap situasi terbaru.`;
  let memCategory: any = "negative";

  if (reconcilable) {
    const accepts =
      p.empathy + p.patience - (grudge ? 24 : 0) - p.revenge * 0.45 > 25 || rng() < 0.35;
    if (accepts) {
      deltaScore = 22;
      pressureDelta = -22;
      eventType = "AntagonistApologised";
      memCategory = "reconciliation";
      text = `${actorName} menerima usaha damai anda dan mengendurkan ketegangan.`;
      evolvePersonality(p, { revenge: -4, empathy: 3 });
    } else {
      deltaScore = -4;
      pressureDelta = 4;
      eventType = "AntagonistInsultedPlayer";
      memCategory = "negative";
      text = `${actorName} masih belum bersedia melupakan peristiwa lama.`;
    }
  } else {
    const severityBase =
      trigger === "betrayal" || trigger === "public-embarrassment" ? 24 :
      trigger === "financial-dispute" || trigger === "family-dispute" ? 18 : 14;
    deltaScore = -severityBase;
    pressureDelta = Math.round(severityBase * (0.85 + p.revenge / 180 + p.aggression / 240));
    memCategory =
      trigger === "betrayal" ? "betrayal" :
      trigger === "public-embarrassment" ? "humiliation" :
      trigger === "financial-dispute" ? "financial-dispute" :
      trigger === "family-dispute" ? "family-conflict" :
      trigger === "romantic-rejection" ? "romantic-conflict" : "insult";
    if (trigger === "betrayal" || trigger === "public-embarrassment") {
      shiftMotivation(profile.motivation, "revenge", age, month, "Tersinggung akibat peristiwa besar", 12);
    }
    if (trigger === "financial-dispute") {
      shiftMotivation(profile.motivation, "money", age, month, "Pertikaian kewangan", 8);
    }
    text = note || `${actorName} mengambil berat peristiwa (${trigger}) dan ketegangan meningkat.`;
    evolvePersonality(p, { revenge: 3, aggression: 2, empathy: -2 });
  }

  const evtId = deterministicEventId(state, eventType, npcId, "player", tickId);
  const cf = findOrCreatePlayerConflict(g, state, profile, evtId, trigger, rng);

  updateRelationship(g, state, npcId, "player", {
    score: deltaScore,
    trust: reconcilable && deltaScore > 0 ? 14 : -10,
    reconciled: reconcilable && deltaScore > 0,
    betrayed: trigger === "betrayal",
    reason: text,
  });

  const trans = evaluateStageTransition(state, profile, cf, pressureDelta, {
    age,
    month,
    reason: text,
    eventId: evtId,
    isSignificantTrigger: true,
    playerReconciling: reconcilable && deltaScore > 0,
  });

  if (trans.reformed) {
    eventType = "AntagonistReformed";
    text = `${actorName} akhirnya memilih untuk insaf dan menamatkan permusuhan.`;
    resolveConflict(state, cf.id, "reconciliation", age, text);
  } else if (trans.becameNemesis) {
    eventType = "AntagonistBecameNemesis";
    text = `${actorName} bersumpah memusuhi anda dan menjadi Nemesis.`;
  }

  const evt = recordAntagonistEvent(state, {
    id: evtId,
    type: eventType,
    age,
    month,
    tickId,
    actorId: npcId,
    targetId: "player",
    conflictId: cf.id,
    severity: Math.min(100, Math.abs(pressureDelta) * 2 + profile.stage * 10),
    text,
    source: "reactive",
  });

  addMemory(profile.memories, {
    id: `mem-${evt.id}`,
    category: memCategory,
    eventType,
    involvedNpcIds: [npcId, "player"],
    age,
    month,
    emotionalImpact: reconcilable && deltaScore > 0 ? 45 : -Math.min(90, Math.abs(deltaScore) * 2),
    importance: trigger === "betrayal" || trigger === "public-embarrassment" ? 86 : 62,
    relationshipKey: relKeyOf(npcId, "player"),
    sourceEventId: evt.id,
    summary: text,
  });

  return evt;
}

/* Executes one of the 13 player-initiated antagonist actions.
   Always produces an explainable Malay result message and consistent state. */
export function applyPlayerAction(
  g: SimGameLike,
  state: AntagonistState,
  npcId: string,
  action: PlayerAntagonistAction,
  rng: Rng,
): { ok: boolean; event: AntagonistEvent | null; message: string; outcome?: string } {
  const profile = state.profiles[npcId];
  if (!profile) {
    return { ok: false, event: null, message: "Profil antagonis tidak ditemui." };
  }
  const age = g.age || 0;
  const month = g.month ?? g.birthMonth ?? 0;
  const tickId = `${tickIdFor(age, month)}-pa-${state.counters.events + 1}`;
  const actorName = npcShortLabel(g, npcId);
  const p = profile.personality;
  const playerIntel = Number(g.stats?.kepintaran ?? 50);
  const grudge = hasGrudgeMemory(profile.memories, "player");
  const activeCf = activeConflictsForNpc(state, npcId).find((c) => c.participants.includes("player")) || null;

  let scoreDelta = 0;
  let trustDelta = 0;
  let pressureDelta = 0;
  let repDelta: Record<string, number> = {};
  let msg = "";
  let reconciled = false;
  let outcome: string | undefined;
  let memCategory: any = "negative";
  let memImpact = -10;
  let memImportance = 55;
  let eventType: AntagonistEventType = "AntagonistPlayerAction";

  switch (action) {
    case "confront": {
      const wins = playerIntel + rng() * 30 > p.aggression * 0.6 + p.manipulation * 0.4;
      scoreDelta = wins ? -6 : -16;
      pressureDelta = wins ? -6 : 16;
      repDelta = { personal: wins ? 4 : -3 };
      msg = wins
        ? `Anda bersemuka dengan ${actorName} dengan tegas dan dia terpaksa berundur sedikit.`
        : `Pertemuan dengan ${actorName} bertukar tegang dan membangkitkan kemarahannya.`;
      memImpact = wins ? -18 : -36;
      evolvePersonality(p, { fear: wins ? 4 : -3, aggression: wins ? -2 : 4 });
      break;
    }
    case "ignore": {
      scoreDelta = 0;
      pressureDelta = -4;
      msg = `Anda memilih untuk mengabaikan provokasi ${actorName} buat masa ini.`;
      memImpact = -4;
      memImportance = 28;
      break;
    }
    case "negotiate": {
      const ok = playerIntel + p.patience * 0.5 > p.revenge * 0.6 + 38;
      scoreDelta = ok ? 16 : -6;
      trustDelta = ok ? 12 : -4;
      pressureDelta = ok ? -18 : 6;
      msg = ok
        ? `Rundingan dengan ${actorName} membuahkan kata sepakat awal.`
        : `${actorName} menolak syarat rundingan yang anda kemukakan.`;
      memCategory = ok ? "positive" : "negative";
      memImpact = ok ? 28 : -16;
      break;
    }
    case "apologise": {
      const ok = p.empathy + p.patience - (grudge ? 22 : 0) > 45;
      scoreDelta = ok ? 20 : 2;
      trustDelta = ok ? 14 : 2;
      pressureDelta = ok ? -22 : -4;
      reconciled = ok;
      eventType = "AntagonistApologised";
      memCategory = ok ? "reconciliation" : "negative";
      memImpact = ok ? 40 : -5;
      memImportance = ok ? 74 : 45;
      msg = ok
        ? `${actorName} menerima permohonan maaf anda dan mula melupakan sengketa.`
        : `${actorName} mendengar maaf anda tetapi masih berhati-hati.`;
      break;
    }
    case "forgive": {
      scoreDelta = 24;
      trustDelta = 16;
      pressureDelta = -26;
      reconciled = p.empathy >= 30 || !grudge;
      memCategory = "reconciliation";
      memImpact = 52;
      memImportance = 78;
      msg = `Anda memaafkan kesilapan ${actorName} dan membuka ruang perdamaian.`;
      evolvePersonality(p, { empathy: 4, revenge: -5 });
      break;
    }
    case "report": {
      const hasEvidence = profile.category !== "social" || profile.stage >= 3 || rng() < 0.55;
      if (hasEvidence) {
        scoreDelta = -26;
        pressureDelta = -28;
        repDelta = { community: 6, workplace: 4 };
        if (profile.category === "criminal" && profile.stage >= 3) {
          profile.status = "jailed";
          if (profile.factionId) leaveFaction(state, profile.factionId, npcId, age, month, actorName, "ditahan");
          outcome = "legal-consequences";
          if (activeCf) resolveConflict(state, activeCf.id, "legal-consequences", age, `${actorName} ditahan pihak berkuasa.`);
          msg = `Laporan anda berjaya. ${actorName} ditahan untuk siasatan lanjut.`;
        } else {
          outcome = "public-exposure";
          msg = `Laporan anda terhadap ${actorName} diterima dan tindakan tatatertib diambil.`;
        }
        memCategory = "major-life-event";
        memImpact = -60;
        memImportance = 86;
      } else {
        scoreDelta = -14;
        pressureDelta = 12;
        repDelta = { social: -4 };
        msg = `Bukti tidak mencukupi. ${actorName} bertambah berdendam selepas laporan itu.`;
        memImpact = -42;
      }
      break;
    }
    case "expose": {
      const ok = playerIntel + state.reputation.personal * 0.4 > p.manipulation * 0.75 + p.charisma * 0.25;
      if (ok) {
        scoreDelta = -20;
        pressureDelta = -16;
        repDelta = { social: 8, community: 6 };
        outcome = "public-exposure";
        msg = `Anda berjaya mendedahkan fakta sebenar mengenai tindakan ${actorName}.`;
        memCategory = "humiliation";
        memImpact = -65;
        memImportance = 82;
      } else {
        scoreDelta = -12;
        pressureDelta = 14;
        repDelta = { social: -5 };
        msg = `Pendedahan anda diputar belit oleh ${actorName} dan mencalar imej anda.`;
        memImpact = -28;
      }
      break;
    }
    case "defend": {
      const ok = state.reputation.personal + playerIntel * 0.5 >= 65 || rng() < 0.6;
      repDelta = ok ? { personal: 6, social: 5 } : { social: -2 };
      pressureDelta = ok ? -10 : 4;
      msg = ok
        ? `Anda mempertahankan nama baik anda dengan tenang dan mendapat sokongan kenalan.`
        : `Penjelasan anda kurang meyakinkan sesetengah pihak.`;
      memCategory = "positive";
      memImpact = ok ? -8 : -14;
      break;
    }
    case "end-relationship": {
      scoreDelta = -18;
      trustDelta = -30;
      profile.status = "dormant";
      outcome = "relationship-breakdown";
      if (activeCf) resolveConflict(state, activeCf.id, "relationship-breakdown", age, "Hubungan diputuskan.");
      msg = `Anda memutuskan hubungan dengan ${actorName} bagi melindungi ketenangan diri.`;
      memCategory = "major-life-event";
      memImpact = -48;
      memImportance = 80;
      break;
    }
    case "mediate": {
      const ok = rng() < 0.62 || p.patience >= 50;
      scoreDelta = ok ? 18 : -2;
      trustDelta = ok ? 10 : 0;
      pressureDelta = ok ? -20 : 2;
      msg = ok
        ? `Dengan bantuan orang tengah, anda dan ${actorName} mencapai titik persefahaman.`
        : `Sesi orang tengah tidak berjaya meredakan ego ${actorName}.`;
      memCategory = ok ? "reconciliation" : "negative";
      memImpact = ok ? 32 : -14;
      break;
    }
    case "resolve": {
      const canResolve = profile.pressure <= 45 || !profile.isNemesis || p.empathy >= 40;
      if (canResolve) {
        profile.status = "reconciled";
        profile.pressure = 0;
        profile.stage = 1;
        scoreDelta = 26;
        trustDelta = 20;
        reconciled = true;
        outcome = "reconciliation";
        eventType = "AntagonistConflictResolved";
        if (activeCf) resolveConflict(state, activeCf.id, "reconciliation", age, "Pertikaian diselesaikan bersama.");
        msg = `Anda dan ${actorName} sepakat menamatkan konflik sepenuhnya.`;
        memCategory = "reconciliation";
        memImpact = 60;
        memImportance = 86;
      } else {
        scoreDelta = -6;
        pressureDelta = 6;
        msg = `${actorName} belum bersedia menamatkan perseteruan yang sudah mendalam.`;
      }
      break;
    }
    case "alliance": {
      const ok = p.ambition >= 40 && (p.greed >= 40 || p.intelligence >= 50 || profile.stage <= 2);
      if (ok) {
        scoreDelta = 20;
        trustDelta = 12;
        pressureDelta = -18;
        updateRelationship(g, state, npcId, "player", { alliance: true, reason: "Pakatan strategik" });
        msg = `Anda dan ${actorName} memeterai pakatan sementara demi kepentingan bersama.`;
        memCategory = "positive";
        memImpact = 35;
        memImportance = 70;
      } else {
        scoreDelta = -6;
        pressureDelta = 6;
        msg = `${actorName} menolak tawaran kerjasama dengan anda.`;
      }
      break;
    }
    case "walk-away": {
      pressureDelta = -12;
      profile.cooldownUntilAge = Math.max(profile.cooldownUntilAge, age + 2);
      if (activeCf && activeCf.stage <= 2) {
        resolveConflict(state, activeCf.id, "storyline-completed", age, "Anda memilih mengundur diri.");
      }
      msg = `Anda mengundur diri daripada konflik bersama ${actorName}.`;
      memImpact = -8;
      memImportance = 38;
      break;
    }
  }

  profile.lastActionTick = tickId;
  profile.lastActionKind = `player:${action}`;
  profile.lastDecisionSource = "player";

  updateRelationship(g, state, npcId, "player", {
    score: scoreDelta,
    trust: trustDelta,
    reconciled,
    reason: msg,
  });
  if (Object.keys(repDelta).length) {
    applyContextualReputation(g, state, repDelta);
  }
  const trans = evaluateStageTransition(state, profile, activeCf, pressureDelta, {
    age,
    month,
    reason: msg,
    eventId: `evt-${tickId}`,
    isSignificantTrigger: Math.abs(pressureDelta) >= 12,
    playerReconciling: reconciled || action === "forgive" || action === "apologise" || action === "mediate",
  });

  if (reconciled && profile.status !== "reformed" && profile.pressure <= 15) {
    profile.status = "reconciled";
  }

  const evt = recordAntagonistEvent(state, {
    id: `evt-${tickId}`,
    type: trans.reformed ? "AntagonistReformed" : eventType,
    age,
    month,
    tickId,
    actorId: "player",
    targetId: npcId,
    conflictId: activeCf?.id ?? null,
    severity: Math.min(100, Math.abs(pressureDelta) * 2 + 12),
    text: msg,
    source: "player",
  });

  addMemory(profile.memories, {
    id: `mem-${evt.id}`,
    category: memCategory,
    eventType: evt.type,
    involvedNpcIds: [npcId, "player"],
    age,
    month,
    emotionalImpact: memImpact,
    importance: memImportance,
    relationshipKey: relKeyOf(npcId, "player"),
    sourceEventId: evt.id,
    summary: msg,
  });

  if (Array.isArray(g.timeline) && g.timeline.length < 600) {
    g.timeline.push({ age, type: "social", text: msg });
  }

  return { ok: true, event: evt, message: msg, outcome };
}
