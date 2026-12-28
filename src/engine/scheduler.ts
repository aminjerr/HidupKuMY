/* engine/scheduler.ts — sole owner of time progression markers:
   tick identity, yearly/monthly tick ordering guards, due scheduled
   events, eventQueue draining eligibility and monthly popup
   eligibility. It calls storyArcs once per tick; storyArcs never
   advances time itself. tickId/lastProcessedTick make the same
   month/year tick idempotent, including after save/load. */
import { claimArcProgress, dueArcEvents } from "./storyArcs";
import { narrativeChildhoodEligible } from "./lifeStage";

export type SchedulerState = {
  tickId: string; lastProcessedTick: string; processedTicks: string[];
};
export type SchedulerGame = {
  age: number; month?: number; birthMonth?: number; dead?: boolean;
  pending?: unknown;
  scheduled?: { age: number; id: string }[];
  eventQueue?: string[];
  scheduler?: SchedulerState;
  arcProgress?: Record<string, { stage: number; lastProgressedTick: string }>;
};
export function tickIdFor(age: number, month: number): string {
  return `y${age}-m${month}`;
}
export function ensureScheduler(g: SchedulerGame): SchedulerState {
  if (!g.scheduler || typeof g.scheduler !== "object")
    g.scheduler = { tickId: "", lastProcessedTick: "", processedTicks: [] };
  const s = g.scheduler;
  s.tickId = typeof s.tickId === "string" ? s.tickId : "";
  s.lastProcessedTick = typeof s.lastProcessedTick === "string" ? s.lastProcessedTick : "";
  s.processedTicks = Array.isArray(s.processedTicks)
    ? s.processedTicks.filter(x => typeof x === "string").slice(-36) : [];
  return s;
}
/* Claim a tick exactly once. Returns false when this tick was already
   processed (repeated call or replay after save/load). */
export function claimTick(g: SchedulerGame, tickId: string): boolean {
  const s = ensureScheduler(g);
  if (s.lastProcessedTick === tickId || s.processedTicks.includes(tickId)) return false;
  s.tickId = tickId;
  s.lastProcessedTick = tickId;
  s.processedTicks.push(tickId);
  if (s.processedTicks.length > 36) s.processedTicks.splice(0, s.processedTicks.length - 36);
  return true;
}
export function currentTickId(g: SchedulerGame): string {
  return tickIdFor(g.age, g.month ?? g.birthMonth ?? 0);
}
/* Monthly popup eligibility: childhood narrative covers 0..7 inclusive
   (age 7 = Darjah 1, see lifeStage), adult sources wait until 8+. */
export function monthlyPopupEligible(g: SchedulerGame): boolean {
  return !g.dead && !g.pending;
}
export const childhoodPopupEligible = (age: number): boolean =>
  narrativeChildhoodEligible(age);
/* One scheduler pass over arcs for this tick: returns arc ids that
   progressed now (each at most once per tick). */
export function progressDueArcsOnce(g: SchedulerGame, tickId: string): string[] {
  const progressed: string[] = [];
  for (const id of dueArcEvents(g)) {
    if (claimArcProgress(g, id, tickId) !== null) progressed.push(id);
  }
  return progressed;
}
/* Queue draining eligibility: adult queue/scheduled events are held
   (not drained, not dropped) while age <= 7. */
export function queueDrainEligible(g: SchedulerGame): boolean {
  return g.age > 7;
}
export function dueScheduledIds(g: SchedulerGame): string[] {
  return (g.scheduled || []).filter(s => s.age <= g.age).map(s => s.id);
}
