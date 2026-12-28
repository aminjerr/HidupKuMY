/* engine/npcRegistry.ts — sole owner of NPC identity: creation
   registration, IDs, storage, lookup and family/relationship indexes
   (spouse / children / parents / siblings). It contains NO behavior
   simulation; npc.ts decides what NPCs do and registers every NPC it
   creates through here. */
export type RegistryNpc = {
  id: string; name: string; relationToPlayer: string; alive: boolean;
  left?: boolean; spouseId?: string | null; parents?: string[]; siblings?: string[];
  [key: string]: unknown;
};
export type RegistryGame = {
  npcs?: RegistryNpc[]; spouseId?: string | null; npcCounter?: number; seed?: number;
};
export function nextNpcId(g: RegistryGame): string {
  g.npcCounter = (g.npcCounter || 0) + 1;
  return `npc-${g.seed || 0}-${g.npcCounter}-reg`;
}
/* Register an NPC: guarantees a unique stable id in this game's store.
   Re-registering the same object/id is a no-op (no duplicates). */
export function registerNpc<T extends RegistryNpc>(g: RegistryGame, npc: T): T {
  g.npcs = g.npcs || [];
  if (!npc.id || typeof npc.id !== "string") npc.id = nextNpcId(g);
  const existing = g.npcs.find(n => n.id === npc.id);
  if (existing) {
    if (existing !== (npc as unknown as RegistryNpc)) npc.id = nextNpcId(g);
    else return npc;
  }
  g.npcs.push(npc as unknown as RegistryNpc);
  return npc;
}
/* Register a batch already stored on g (migration / population fill):
   de-duplicates ids in place without dropping anyone. */
export function registerExistingNpcs(g: RegistryGame): RegistryNpc[] {
  g.npcs = g.npcs || [];
  const seen = new Set<string>();
  for (const n of g.npcs) {
    if (!n.id || seen.has(n.id)) n.id = nextNpcId(g);
    seen.add(n.id);
  }
  return g.npcs;
}
export function lookupNpc(g: RegistryGame, id: string | null | undefined): RegistryNpc | null {
  if (!id) return null;
  return (g.npcs || []).find(n => n.id === id) || null;
}
export function lookupSpouse(g: RegistryGame): RegistryNpc | null {
  return lookupNpc(g, g.spouseId);
}
export function lookupChildren(g: RegistryGame): RegistryNpc[] {
  return (g.npcs || []).filter(n => n.relationToPlayer === "Anak");
}
export function lookupSiblings(g: RegistryGame): RegistryNpc[] {
  return (g.npcs || []).filter(n => n.relationToPlayer === "Adik-beradik");
}
export function lookupParentsOf(g: RegistryGame, npc: RegistryNpc): RegistryNpc[] {
  return (npc.parents || []).map(id => lookupNpc(g, id)).filter(Boolean) as RegistryNpc[];
}
export function npcsByRelation(g: RegistryGame, relation: string): RegistryNpc[] {
  return (g.npcs || []).filter(n => n.relationToPlayer === relation);
}
export function activeNpcs(g: RegistryGame): RegistryNpc[] {
  return (g.npcs || []).filter(n => n.alive && !n.left);
}
/* Register a newborn/partner/friend created by behavior code. */
export function registerNewcomer<T extends RegistryNpc>(g: RegistryGame, npc: T,
  relation: string): T {
  npc.relationToPlayer = relation;
  return registerNpc(g, npc);
}
