/* src/engine/antagonist/factions.ts — Optional faction system supporting
   street gangs, criminal organisations, business rival groups, underground
   networks, social cliques & fictional power organisations.
   Not mandatory for antagonists; never forces conflicts into crime. */

import type { Rng } from "../rng";
import {
  ANTAGONIST_CAPS,
  type AntagonistState,
  type FactionKind,
  type FactionRecord,
  type MalaysianSetting,
} from "./types";

const FACTION_NAME_POOL: Record<FactionKind, string[]> = {
  "street-gang": ["Budak Simpang", "Kumpulan Lorong Barat", "Skuad Kota Malam", "Anak Pekan Lama"],
  "criminal-org": ["Sindiket Pelabuhan", "Jaringan Selatan", "Kumpulan Bayang", "Rangkaian Besi"],
  "business-rival": ["Konsortium Utara", "Grup Niaga Prima", "Kumpulan Dagang Jaya", "Pakatan Pasar"],
  "underground-network": ["Akar Malam", "Suara Bawah Tanah", "Rangkaian Kaca", "Lingkaran Senyap"],
  "social-clique": ["Kelab Elit Kampus", "Geng Meja Tengah", "Lingkaran Kafe", "Kumpulan Popular"],
  "power-org": ["Pakatan Menara", "Dewan Pengaruh", "Kumpulan Arus", "Majlis Strategi"],
};

const clamp = (v: number) => Math.max(0, Math.min(100, Math.round(Number.isFinite(v) ? v : 50)));

function pushFactionHistory(f: FactionRecord, age: number, month: number, text: string, id: string): void {
  f.history.push({ id, age, month, text });
  if (f.history.length > ANTAGONIST_CAPS.maxFactionHistory) {
    f.history.splice(0, f.history.length - ANTAGONIST_CAPS.maxFactionHistory);
  }
}

export function createFaction(
  state: AntagonistState,
  opts: {
    id?: string;
    name?: string;
    kind: FactionKind;
    setting: MalaysianSetting;
    leaderId: string | null;
    age: number;
    month: number;
    rng: Rng;
  },
): FactionRecord | null {
  const activeCount = state.factions.filter((f) => f.active).length;
  if (activeCount >= ANTAGONIST_CAPS.maxFactions) return null;

  const pool = FACTION_NAME_POOL[opts.kind];
  const existingNames = new Set(state.factions.map((f) => f.name));
  const picked =
    opts.name ||
    pool.find((n) => !existingNames.has(n)) ||
    `${pool[Math.floor(opts.rng() * pool.length)]} ${state.factions.length + 1}`;
  const id = opts.id || `fac-${opts.kind}-${opts.age}-${state.factions.length + 1}`;
  if (state.factions.some((f) => f.id === id)) return state.factions.find((f) => f.id === id) || null;

  const faction: FactionRecord = {
    id,
    name: picked,
    kind: opts.kind,
    setting: opts.setting,
    leaderId: opts.leaderId,
    memberIds: opts.leaderId ? [opts.leaderId] : [],
    hierarchy: opts.leaderId ? { [opts.leaderId]: "leader" } : {},
    reputation: clamp(35 + Math.floor(opts.rng() * 30)),
    influence: clamp(25 + Math.floor(opts.rng() * 30)),
    loyalty: clamp(50 + Math.floor(opts.rng() * 25)),
    rivalFactionIds: [],
    alliedFactionIds: [],
    active: true,
    createdAge: opts.age,
    history: [],
  };
  pushFactionHistory(
    faction,
    opts.age,
    opts.month,
    `${picked} ditubuhkan.`,
    `${id}-init`,
  );
  state.factions.push(faction);
  state.counters.factionsFormed++;
  if (opts.leaderId && state.profiles[opts.leaderId]) {
    state.profiles[opts.leaderId].factionId = id;
  }
  return faction;
}

export function joinFaction(
  state: AntagonistState,
  factionId: string,
  npcId: string,
  age: number,
  month: number,
  rank: "lieutenant" | "member" | "associate" = "member",
  actorLabel = "Ahli baharu",
): boolean {
  const f = state.factions.find((x) => x.id === factionId && x.active);
  if (!f || f.memberIds.includes(npcId)) return false;
  /* Leave previous faction cleanly if moving */
  const prev = state.profiles[npcId]?.factionId;
  if (prev && prev !== factionId) leaveFaction(state, prev, npcId, age, month, actorLabel);
  f.memberIds.push(npcId);
  f.hierarchy[npcId] = f.leaderId ? rank : "leader";
  if (!f.leaderId) f.leaderId = npcId;
  f.influence = clamp(f.influence + 3);
  if (state.profiles[npcId]) state.profiles[npcId].factionId = f.id;
  pushFactionHistory(f, age, month, `${actorLabel} menyertai ${f.name}.`, `${f.id}-join-${npcId}-${age}`);
  return true;
}

export function leaveFaction(
  state: AntagonistState,
  factionId: string,
  npcId: string,
  age: number,
  month: number,
  actorLabel = "Ahli",
  reason = "berundur",
): boolean {
  const f = state.factions.find((x) => x.id === factionId);
  if (!f || !f.memberIds.includes(npcId)) return false;
  f.memberIds = f.memberIds.filter((id) => id !== npcId);
  delete f.hierarchy[npcId];
  f.loyalty = clamp(f.loyalty - 4);
  if (state.profiles[npcId]?.factionId === factionId) state.profiles[npcId].factionId = null;

  if (f.leaderId === npcId) {
    promoteNewLeader(f, age, month);
  }
  pushFactionHistory(
    f,
    age,
    month,
    `${actorLabel} ${reason} daripada ${f.name}.`,
    `${f.id}-leave-${npcId}-${age}`,
  );
  if (f.memberIds.length === 0) {
    dissolveFaction(state, factionId, age, month, "tiada ahli tersisa");
  }
  return true;
}

export function promoteNewLeader(
  f: FactionRecord,
  age: number,
  month: number,
  preferredId?: string,
): string | null {
  if (preferredId && f.memberIds.includes(preferredId)) {
    if (f.leaderId && f.leaderId !== preferredId && f.hierarchy[f.leaderId]) {
      f.hierarchy[f.leaderId] = "lieutenant";
    }
    f.leaderId = preferredId;
    f.hierarchy[preferredId] = "leader";
    pushFactionHistory(f, age, month, `Kepimpinan ${f.name} bertukar tangan.`, `${f.id}-lead-${preferredId}-${age}`);
    return preferredId;
  }
  const lieutenant = f.memberIds.find((id) => f.hierarchy[id] === "lieutenant");
  const next = lieutenant || f.memberIds[0] || null;
  f.leaderId = next;
  if (next) {
    f.hierarchy[next] = "leader";
    pushFactionHistory(f, age, month, `Ketua baharu mengambil alih ${f.name}.`, `${f.id}-lead-${next}-${age}`);
  }
  return next;
}

export function betrayFactionMember(
  state: AntagonistState,
  factionId: string,
  betrayerId: string,
  age: number,
  month: number,
  betrayerLabel = "Ahli",
): boolean {
  const f = state.factions.find((x) => x.id === factionId && x.active);
  if (!f || !f.memberIds.includes(betrayerId)) return false;
  f.loyalty = clamp(f.loyalty - 18);
  f.reputation = clamp(f.reputation - 8);
  pushFactionHistory(
    f,
    age,
    month,
    `${betrayerLabel} mengkhianati ${f.name}.`,
    `${f.id}-betray-${betrayerId}-${age}`,
  );
  leaveFaction(state, factionId, betrayerId, age, month, betrayerLabel, "disingkir selepas pengkhianatan");
  return true;
}

export function setFactionAlliance(
  state: AntagonistState,
  aId: string,
  bId: string,
  age: number,
  month: number,
): boolean {
  if (aId === bId) return false;
  const a = state.factions.find((f) => f.id === aId && f.active);
  const b = state.factions.find((f) => f.id === bId && f.active);
  if (!a || !b) return false;
  a.rivalFactionIds = a.rivalFactionIds.filter((id) => id !== bId);
  b.rivalFactionIds = b.rivalFactionIds.filter((id) => id !== aId);
  if (!a.alliedFactionIds.includes(bId)) a.alliedFactionIds.push(bId);
  if (!b.alliedFactionIds.includes(aId)) b.alliedFactionIds.push(aId);
  pushFactionHistory(a, age, month, `Memeterai pakatan dengan ${b.name}.`, `${a.id}-ally-${b.id}-${age}`);
  pushFactionHistory(b, age, month, `Memeterai pakatan dengan ${a.name}.`, `${b.id}-ally-${a.id}-${age}`);
  return true;
}

export function setFactionRivalry(
  state: AntagonistState,
  aId: string,
  bId: string,
  age: number,
  month: number,
): boolean {
  if (aId === bId) return false;
  const a = state.factions.find((f) => f.id === aId && f.active);
  const b = state.factions.find((f) => f.id === bId && f.active);
  if (!a || !b) return false;
  a.alliedFactionIds = a.alliedFactionIds.filter((id) => id !== bId);
  b.alliedFactionIds = b.alliedFactionIds.filter((id) => id !== aId);
  if (!a.rivalFactionIds.includes(bId)) a.rivalFactionIds.push(bId);
  if (!b.rivalFactionIds.includes(aId)) b.rivalFactionIds.push(aId);
  pushFactionHistory(a, age, month, `Perseteruan bermula dengan ${b.name}.`, `${a.id}-rival-${b.id}-${age}`);
  pushFactionHistory(b, age, month, `Perseteruan bermula dengan ${a.name}.`, `${b.id}-rival-${a.id}-${age}`);
  return true;
}

export function dissolveFaction(
  state: AntagonistState,
  factionId: string,
  age: number,
  month: number,
  reason = "dibubarkan",
): boolean {
  const f = state.factions.find((x) => x.id === factionId && x.active);
  if (!f) return false;
  f.active = false;
  for (const mId of f.memberIds) {
    if (state.profiles[mId]?.factionId === factionId) state.profiles[mId].factionId = null;
  }
  f.memberIds = [];
  f.leaderId = null;
  f.hierarchy = {};
  pushFactionHistory(f, age, month, `${f.name} ${reason}.`, `${f.id}-dissolve-${age}`);
  return true;
}

export function factionKindForArchetype(category: string): FactionKind {
  if (category === "social") return "social-clique";
  if (category === "criminal") return "street-gang";
  return "underground-network";
}
