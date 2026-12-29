/* src/engine/antagonist/relationships.ts — Directional relationship graph
   integrated with existing NPC trust/closeness/relations records without
   duplicating identity data. Supports one-sided hatred, secret hostility,
   mutual rivalry, betrayal, alliances, family rivalries & reconciliation. */

import { lookupNpc } from "../npcRegistry";
import {
  ANTAGONIST_CAPS,
  type AntagonistState,
  type DirectionalRelationship,
  type RelationshipState,
  type SimGameLike,
} from "./types";

const clamp = (v: number, min: number, max: number) =>
  Math.max(min, Math.min(max, Math.round(Number.isFinite(v) ? v : 0)));

export const relKeyOf = (fromId: string, toId: string): string => `${fromId}->${toId}`;

export function deriveRelationshipState(
  score: number,
  opts: { isNemesis?: boolean; reconciled?: boolean } = {},
): RelationshipState {
  if (opts.isNemesis) return "nemesis";
  if (opts.reconciled && score >= -5) return "reconciled";
  if (score <= -80) return "nemesis";
  if (score <= -55) return "enemy";
  if (score <= -30) return "hostile";
  if (score <= -15) return "rival";
  if (score < 0) return "suspicious";
  if (score >= 35) return "friendly";
  return "neutral";
}

export function getOrCreateRelationship(
  state: AntagonistState,
  fromId: string,
  toId: string,
  age: number,
  opts: Partial<Pick<DirectionalRelationship, "score" | "trust" | "awareness" | "secret" | "familyRivalry">> = {},
): DirectionalRelationship {
  const key = relKeyOf(fromId, toId);
  const existing = state.relationships[key];
  if (existing) return existing;
  const score = clamp(opts.score ?? 0, -100, 100);
  const rel: DirectionalRelationship = {
    key,
    fromId,
    toId,
    state: deriveRelationshipState(score),
    score,
    trust: clamp(opts.trust ?? 50 + Math.round(score * 0.4), 0, 100),
    awareness: opts.awareness ?? true,
    secret: opts.secret ?? false,
    alliance: false,
    betrayed: false,
    familyRivalry: opts.familyRivalry ?? false,
    lastUpdatedAge: age,
    lastReason: "",
  };
  state.relationships[key] = rel;
  pruneRelationships(state);
  return rel;
}

export function pruneRelationships(state: AntagonistState): void {
  const entries = Object.values(state.relationships);
  if (entries.length <= ANTAGONIST_CAPS.maxRelationships) return;
  /* Keep player-involved, nemesis, betrayed, and alliance edges first */
  entries.sort((a, b) => {
    const scoreA =
      (a.fromId === "player" || a.toId === "player" ? 40 : 0) +
      (a.state === "nemesis" ? 50 : 0) +
      (a.betrayed || a.alliance ? 20 : 0) +
      Math.abs(a.score) * 0.5;
    const scoreB =
      (b.fromId === "player" || b.toId === "player" ? 40 : 0) +
      (b.state === "nemesis" ? 50 : 0) +
      (b.betrayed || b.alliance ? 20 : 0) +
      Math.abs(b.score) * 0.5;
    return scoreB - scoreA;
  });
  const next: Record<string, DirectionalRelationship> = {};
  for (const r of entries.slice(0, ANTAGONIST_CAPS.maxRelationships)) next[r.key] = r;
  state.relationships = next;
}

export function updateRelationship(
  g: SimGameLike,
  state: AntagonistState,
  fromId: string,
  toId: string,
  delta: {
    score?: number;
    trust?: number;
    awareness?: boolean;
    secret?: boolean;
    alliance?: boolean;
    betrayed?: boolean;
    reconciled?: boolean;
    isNemesis?: boolean;
    familyRivalry?: boolean;
    reason: string;
  },
): DirectionalRelationship {
  const rel = getOrCreateRelationship(state, fromId, toId, g.age || 0);
  if (typeof delta.score === "number") rel.score = clamp(rel.score + delta.score, -100, 100);
  if (typeof delta.trust === "number") rel.trust = clamp(rel.trust + delta.trust, 0, 100);
  if (typeof delta.awareness === "boolean") rel.awareness = delta.awareness;
  if (typeof delta.secret === "boolean") rel.secret = delta.secret;
  if (typeof delta.alliance === "boolean") rel.alliance = delta.alliance;
  if (typeof delta.betrayed === "boolean") rel.betrayed = delta.betrayed;
  if (typeof delta.familyRivalry === "boolean") rel.familyRivalry = delta.familyRivalry;
  rel.state = deriveRelationshipState(rel.score, {
    isNemesis: delta.isNemesis || rel.state === "nemesis" && !delta.reconciled && rel.score <= -65,
    reconciled: delta.reconciled,
  });
  rel.lastUpdatedAge = g.age || 0;
  rel.lastReason = delta.reason;

  syncRelationshipToExistingNpc(g, rel);
  return rel;
}

/* Synchronize player-facing directional deltas back into the existing
   Character store (trust/closeness/relations) without creating duplicate NPCs */
export function syncRelationshipToExistingNpc(
  g: SimGameLike,
  rel: DirectionalRelationship,
): void {
  if (!Array.isArray(g.npcs)) return;
  const fromNpc = rel.fromId === "player" ? null : (lookupNpc(g, rel.fromId) as any);
  const toNpc = rel.toId === "player" ? null : (lookupNpc(g, rel.toId) as any);

  if (fromNpc && rel.toId === "player") {
    if (typeof fromNpc.trust === "number") {
      /* Gentle pull toward directional trust without wiping existing history */
      fromNpc.trust = clamp(Math.round(fromNpc.trust * 0.7 + rel.trust * 0.3), 0, 100);
    }
    if (typeof fromNpc.closeness === "number") {
      const targetClose = clamp(50 + Math.round(rel.score * 0.45), 0, 100);
      if (rel.score < -10) {
        fromNpc.closeness = Math.min(fromNpc.closeness, Math.max(0, Math.round(fromNpc.closeness * 0.75 + targetClose * 0.25)));
      } else if (rel.state === "reconciled") {
        fromNpc.closeness = clamp(fromNpc.closeness + 4, 0, 100);
      }
    }
    upsertNpcRelationTag(fromNpc, "player", relationKindForState(rel.state, rel.alliance));
  } else if (fromNpc && toNpc) {
    upsertNpcRelationTag(fromNpc, rel.toId, relationKindForState(rel.state, rel.alliance));
  }
}

function relationKindForState(state: RelationshipState, alliance: boolean): string {
  if (alliance) return "Sekutu";
  if (state === "nemesis") return "Nemesis";
  if (state === "enemy") return "Musuh";
  if (state === "hostile") return "Bermusuhan";
  if (state === "rival") return "Saingan";
  if (state === "suspicious") return "Curiga";
  if (state === "reconciled") return "Berdamai";
  if (state === "friendly") return "Kawan";
  return "Kenalan";
}

function upsertNpcRelationTag(npc: any, targetId: string, kind: string): void {
  if (!Array.isArray(npc.relations)) npc.relations = [];
  const existing = npc.relations.find((r: any) => r && r.id === targetId);
  if (existing) {
    existing.kind = kind;
  } else if (npc.relations.length < 20) {
    npc.relations.push({ id: targetId, kind });
  }
}

export function isOneSidedHostility(
  state: AntagonistState,
  fromId: string,
  toId: string,
): boolean {
  const forward = state.relationships[relKeyOf(fromId, toId)];
  const reverse = state.relationships[relKeyOf(toId, fromId)];
  if (!forward || forward.score >= -10) return false;
  return !reverse || reverse.score >= 0 || !forward.awareness;
}

export function isMutualRivalry(
  state: AntagonistState,
  aId: string,
  bId: string,
): boolean {
  const ab = state.relationships[relKeyOf(aId, bId)];
  const ba = state.relationships[relKeyOf(bId, aId)];
  return Boolean(ab && ba && ab.score <= -15 && ba.score <= -15);
}

export function detectFamilyRivalry(g: SimGameLike, npcId: string): boolean {
  const npc = lookupNpc(g, npcId) as any;
  if (!npc) return false;
  return ["Adik-beradik", "Sepupu", "Mentua", "Pasangan", "Anak", "Datuk/Nenek"].includes(
    String(npc.relationToPlayer || ""),
  );
}
