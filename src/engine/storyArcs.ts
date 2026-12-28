/* engine/storyArcs.ts — owns ONLY arc definitions/state transitions.
   It never advances time and never progresses itself: scheduler.ts
   calls it once per tick, and per-arc lastProgressedTick guards make
   a repeated tick (or save/load replay) a no-op for that arc. */
export type ArcProgress = Record<string, { stage: number; lastProgressedTick: string }>;
export type ArcGame = {
  age: number; arcStage?: string;
  scheduled?: { age: number; id: string }[];
  arcProgress?: ArcProgress;
};
export function ensureArcProgress(g: ArcGame): ArcProgress {
  if (!g.arcProgress || typeof g.arcProgress !== "object") g.arcProgress = {};
  for (const k of Object.keys(g.arcProgress)) {
    const v: any = (g.arcProgress as any)[k];
    if (!v || typeof v !== "object") { delete (g.arcProgress as any)[k]; continue; }
    v.stage = Math.max(0, Math.floor(Number(v.stage) || 0));
    v.lastProgressedTick = typeof v.lastProgressedTick === "string" ? v.lastProgressedTick : "";
  }
  return g.arcProgress;
}
/* Claim one progression step for an arc in this tick.
   Returns the new stage, or null if already progressed this tick. */
export function claimArcProgress(g: ArcGame, arcId: string, tickId: string): number | null {
  const progress = ensureArcProgress(g);
  const cur = progress[arcId] || { stage: 0, lastProgressedTick: "" };
  if (cur.lastProgressedTick === tickId) return null;
  cur.stage += 1;
  cur.lastProgressedTick = tickId;
  progress[arcId] = cur;
  return cur.stage;
}
export function arcStageOf(g: ArcGame, arcId: string): number {
  return ensureArcProgress(g)[arcId]?.stage || 0;
}
/* Due arc/scheduled event ids for this age. Pure: does not mutate,
   does not advance time. Scheduler decides when to drain them. */
export function dueArcEvents(g: ArcGame): string[] {
  return (g.scheduled || []).filter(s => s.age <= g.age).map(s => s.id);
}
export function isArcEventId(id: string): boolean {
  return id.startsWith("arc") || id === "kawan-pertama" || id === "kematian-kawan";
}
