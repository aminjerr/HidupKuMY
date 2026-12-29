/* src/engine/antagonist/storyBridge.ts — Story & UI read-model bridge
   reusing src/engine/names.ts (shortNameOf) and existing g.npcs records.
   Builds non-repetitive contextual Malaysian popup events and structured
   views for the Antagonist directory, Nemesis dashboard, factions, and
   detailed NPC profile screen. */

import { shortNameOf } from "../names";
import { lookupNpc } from "../npcRegistry";
import { isOneSidedHostility, relKeyOf } from "./relationships";
import { overallReputationScore } from "./reputation";
import {
  ARCHETYPES,
  CONFLICT_TYPE_LABELS,
  FACTION_KIND_LABELS,
  MOTIVATION_LABELS,
  SETTING_LABELS,
  STAGE_LABELS,
  STATUS_LABELS,
  type AntagonistEvent,
  type AntagonistPendingPopup,
  type AntagonistProfileRecord,
  type AntagonistState,
  type ConflictRecord,
  type FactionRecord,
  type PlayerAntagonistAction,
  type SimGameLike,
} from "./types";

export function displayNameForNpc(g: SimGameLike, npcId: string): string {
  const npc = lookupNpc(g, npcId) as any;
  if (!npc) return "Kenalan";
  return String(npc.name || "Kenalan");
}

export function shortNameForNpc(g: SimGameLike, npcId: string): string {
  const npc = lookupNpc(g, npcId) as any;
  if (!npc) return "kenalan";
  return shortNameOf(String(npc.name || ""), npc.familyBg) || "kenalan";
}

function popupActionsForStage(stage: number): { id: PlayerAntagonistAction; label: string }[] {
  if (stage >= 4) {
    return [
      { id: "confront", label: "Bersemuka" },
      { id: "report", label: "Lapor" },
      { id: "expose", label: "Dedah Tipu" },
      { id: "walk-away", label: "Undur Diri" },
    ];
  }
  if (stage >= 2) {
    return [
      { id: "confront", label: "Bersemuka" },
      { id: "mediate", label: "Orang Tengah" },
      { id: "defend", label: "Bela Nama" },
      { id: "ignore", label: "Abaikan" },
    ];
  }
  return [
    { id: "negotiate", label: "Berunding" },
    { id: "apologise", label: "Minta Maaf" },
    { id: "ignore", label: "Abaikan" },
  ];
}

export function maybeCreatePopupFromEvent(
  g: SimGameLike,
  state: AntagonistState,
  evt: AntagonistEvent,
): AntagonistPendingPopup | null {
  if (state.pendingPopup) return null;
  if (evt.targetId !== "player" && evt.actorId !== "player") return null;
  if (evt.severity < 40) return null;
  const npcId = evt.actorId === "player" ? evt.targetId : evt.actorId;
  const profile = state.profiles[npcId];
  if (!profile) return null;
  const name = shortNameForNpc(g, npcId);
  const title =
    evt.type === "AntagonistBecameNemesis"
      ? `Nemesis Baharu: ${name}`
      : evt.type === "AntagonistBetrayedPlayer"
        ? `Pengkhianatan oleh ${name}`
        : `Konflik: ${STAGE_LABELS[profile.stage]}`;
  const popup: AntagonistPendingPopup = {
    id: `pop-${evt.id}`,
    eventId: evt.id,
    conflictId: evt.conflictId,
    npcId,
    title,
    text: evt.text,
    actions: popupActionsForStage(profile.stage),
    createdAge: g.age || 0,
  };
  state.pendingPopup = popup;
  return popup;
}

export type AntagonistDirectoryItem = {
  npcId: string;
  name: string;
  shortName: string;
  age: number;
  job: string;
  avatar: string;
  archetypeLabel: string;
  category: AntagonistProfileRecord["category"];
  stage: AntagonistProfileRecord["stage"];
  stageLabel: string;
  pressure: number;
  status: AntagonistProfileRecord["status"];
  statusLabel: string;
  isNemesis: boolean;
  primaryMotivationLabel: string;
  settingLabel: string;
  factionName: string | null;
  relState: string;
  relScore: number;
  oneSided: boolean;
  secretHostility: boolean;
  activeConflictCount: number;
  latestMemory: string;
};

export function getAntagonistDirectory(g: SimGameLike): AntagonistDirectoryItem[] {
  const state = g.antagonist;
  if (!state) return [];
  const items: AntagonistDirectoryItem[] = [];
  for (const profile of Object.values(state.profiles)) {
    const npc = lookupNpc(g, profile.npcId) as any;
    const def = ARCHETYPES[profile.archetype];
    const rel = state.relationships[relKeyOf(profile.npcId, "player")];
    const faction = profile.factionId
      ? state.factions.find((f) => f.id === profile.factionId) || null
      : null;
    const activeCfs = state.conflicts.filter(
      (c) => (c.status === "active" || c.status === "permanent") && c.participants.includes(profile.npcId),
    );
    const latest = profile.memories[profile.memories.length - 1];
    items.push({
      npcId: profile.npcId,
      name: String(npc?.name || "Kenalan"),
      shortName: shortNameForNpc(g, profile.npcId),
      age: typeof npc?.age === "number" ? npc.age : 0,
      job: String(npc?.job || npc?.relationToPlayer || "Kenalan"),
      avatar: String(npc?.avatar || "🙂"),
      archetypeLabel: def.label,
      category: profile.category,
      stage: profile.stage,
      stageLabel: STAGE_LABELS[profile.stage],
      pressure: profile.pressure,
      status: profile.status,
      statusLabel: STATUS_LABELS[profile.status],
      isNemesis: profile.isNemesis,
      primaryMotivationLabel: MOTIVATION_LABELS[profile.motivation.primary],
      settingLabel: SETTING_LABELS[profile.setting],
      factionName: faction?.name ?? null,
      relState: rel?.state ?? "neutral",
      relScore: rel?.score ?? 0,
      oneSided: isOneSidedHostility(state, profile.npcId, "player"),
      secretHostility: Boolean(rel && rel.secret && !rel.awareness),
      activeConflictCount: activeCfs.length,
      latestMemory: latest?.summary || profile.independentGoal,
    });
  }
  items.sort((a, b) => {
    if (a.isNemesis !== b.isNemesis) return a.isNemesis ? -1 : 1;
    if (a.status === "active" && b.status !== "active") return -1;
    if (b.status === "active" && a.status !== "active") return 1;
    return b.stage - a.stage || b.pressure - a.pressure;
  });
  return items;
}

export function getAntagonistProfile(g: SimGameLike, npcId: string): {
  profile: AntagonistProfileRecord;
  npc: any;
  name: string;
  shortName: string;
  archetype: typeof ARCHETYPES[keyof typeof ARCHETYPES];
  relationship: AntagonistState["relationships"][string] | null;
  npcToNpcRelationships: { otherId: string; otherName: string; state: string; score: number; secret: boolean; alliance: boolean }[];
  faction: FactionRecord | null;
  conflicts: ConflictRecord[];
  oneSided: boolean;
} | null {
  const state = g.antagonist;
  if (!state) return null;
  const profile = state.profiles[npcId];
  if (!profile) return null;
  const npc = lookupNpc(g, npcId) as any;
  const relationship = state.relationships[relKeyOf(npcId, "player")] || null;
  const npcToNpcRelationships = Object.values(state.relationships)
    .filter((r) => r.fromId === npcId && r.toId !== "player")
    .map((r) => ({
      otherId: r.toId,
      otherName: shortNameForNpc(g, r.toId),
      state: r.state,
      score: r.score,
      secret: r.secret,
      alliance: r.alliance,
    }));
  const faction = profile.factionId
    ? state.factions.find((f) => f.id === profile.factionId) || null
    : null;
  const conflicts = state.conflicts.filter((c) => c.participants.includes(npcId));
  return {
    profile,
    npc,
    name: String(npc?.name || "Kenalan"),
    shortName: shortNameForNpc(g, npcId),
    archetype: ARCHETYPES[profile.archetype],
    relationship,
    npcToNpcRelationships,
    faction,
    conflicts,
    oneSided: isOneSidedHostility(state, npcId, "player"),
  };
}

export function getNemesisDashboard(g: SimGameLike): {
  nemeses: AntagonistDirectoryItem[];
  escalating: AntagonistDirectoryItem[];
  activeConflicts: (ConflictRecord & { typeLabel: string; settingLabel: string; initiatorName: string; targetName: string })[];
  reputationOverall: number;
} {
  const dir = getAntagonistDirectory(g);
  const state = g.antagonist;
  const activeConflicts = (state?.conflicts || [])
    .filter((c) => c.status === "active" || c.status === "permanent")
    .map((c) => ({
      ...c,
      typeLabel: CONFLICT_TYPE_LABELS[c.type],
      settingLabel: SETTING_LABELS[c.setting],
      initiatorName: c.initiatorId === "player" ? "Anda" : shortNameForNpc(g, c.initiatorId),
      targetName: c.targetId === "player" ? "Anda" : shortNameForNpc(g, c.targetId),
    }));
  return {
    nemeses: dir.filter((d) => d.isNemesis),
    escalating: dir.filter((d) => !d.isNemesis && d.status === "active" && d.stage >= 2),
    activeConflicts,
    reputationOverall: state ? overallReputationScore(state.reputation) : 50,
  };
}

export function getFactionsOverview(g: SimGameLike): (FactionRecord & {
  kindLabel: string;
  settingLabel: string;
  leaderName: string;
  memberNames: string[];
})[] {
  const state = g.antagonist;
  if (!state) return [];
  return state.factions.map((f) => ({
    ...f,
    kindLabel: FACTION_KIND_LABELS[f.kind],
    settingLabel: SETTING_LABELS[f.setting],
    leaderName: f.leaderId ? shortNameForNpc(g, f.leaderId) : "Tiada",
    memberNames: f.memberIds.map((id) => shortNameForNpc(g, id)),
  }));
}

export function antagonistSummary(g: SimGameLike): {
  trackedCount: number;
  activeCount: number;
  nemesisCount: number;
  factionCount: number;
  conflictCount: number;
  reformedCount: number;
  hasPendingPopup: boolean;
} {
  const state = g.antagonist;
  if (!state) {
    return {
      trackedCount: 0,
      activeCount: 0,
      nemesisCount: 0,
      factionCount: 0,
      conflictCount: 0,
      reformedCount: 0,
      hasPendingPopup: false,
    };
  }
  const profiles = Object.values(state.profiles);
  return {
    trackedCount: profiles.length,
    activeCount: profiles.filter((p) => p.status === "active").length,
    nemesisCount: profiles.filter((p) => p.isNemesis).length,
    factionCount: state.factions.filter((f) => f.active).length,
    conflictCount: state.conflicts.filter((c) => c.status === "active" || c.status === "permanent").length,
    reformedCount: state.counters.reformed,
    hasPendingPopup: Boolean(state.pendingPopup),
  };
}
