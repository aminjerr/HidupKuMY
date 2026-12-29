/* engine/migration.ts — versioned engine-field migration for old
   saves. Preserves unknown fields, story progress, NPCs, spouse/
   children, business, assets and timeline (those are owned by the
   existing migrateSave pipeline in App, which calls this). Here we
   fill defaults for rngState, scheduler tick markers, arc progress,
   finance ledger/summary, npc registry fields, business fields and
   lifeStage/education fields, and repair cash/debt/ptptn through
   finance normalization. */
import { normalizeFinance } from "./finance";
import { ensureScheduler, tickIdFor } from "./scheduler";
import { ensureArcProgress } from "./storyArcs";
import { ensureBusinessState } from "./business";
import { registerExistingNpcs } from "./npcRegistry";
import { lifeStageForAge, educationStageForAge } from "./lifeStage";
import { repairEconomyFields } from "./economy";
import { ensureHseState } from "./hse";
import { ensureAntagonistState } from "./antagonist";
import { ensureStorylineState } from "./storylineGenerator";

export const ENGINE_VERSION = "3.5.1";

/* 3.4.16 Batch E: rngSeed/rngState uint32. Save lama tanpa field
   ini derive seed stabil daripada identiti save (bukan Math.random),
   jadi load berulang sebelum autosave hasilkan seed yang sama.
   Nilai sah tidak disentuh; repair idempotent. */
const isUint32 = (v: unknown): v is number =>
  typeof v === "number" && Number.isFinite(v) && Number.isInteger(v)
  && v >= 0 && v <= 4294967295;
function deriveSeedFromIdentity(g: any): number {
  const text = [g.lifeId, g.name, g.state, g.district, g.birthDate,
    g.birthYear, g.gender, g.mother?.name, g.father?.name]
    .map(p => String(p ?? "")).join("|") || "hidupku";
  let h = 2166136261 >>> 0;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  h ^= h >>> 16; h = Math.imul(h, 2246822519) >>> 0;
  h ^= h >>> 13; h = Math.imul(h, 3266489917) >>> 0;
  h ^= h >>> 16;
  return (h >>> 0) || 2654435769;
}
export function repairRngFields(g: any): void {
  if (!g || typeof g !== "object") return;
  if (!isUint32(g.rngSeed) || g.rngSeed === 0)
    g.rngSeed = isUint32(g.seed) && g.seed !== 0 ? g.seed
      : deriveSeedFromIdentity(g);
  g.seed = g.rngSeed;
  if (!isUint32(g.rngState)) g.rngState = g.rngSeed;
}

export function migrateEngineFields(g: any, version = ENGINE_VERSION): any {
  if (!g || typeof g !== "object") return g;
  /* rng: rngSeed+rngState dipulihkan tepat; save lama derive
     deterministik daripada identiti, tiada Math.random */
  repairRngFields(g);
  /* 3.4.17 Batch F: priceIndex/economy save lama derive konservatif,
     nilai sah kekal; tiada lompatan harga semasa load */
  repairEconomyFields(g);
  /* HSE v1.0: save lama tanpa g.hse dapat default; state HSE yang sah
     kekal (events/news/minds dihadkan), tiada data lama dibuang */
  ensureHseState(g);
  /* Antagonist Engine v1: save lama tanpa g.antagonist dapat default;
     profil, memori, hubungan & puak sedia ada kekal terpelihara */
  ensureAntagonistState(g);
  /* Storyline Generator v1: save lama tanpa g.storyline TIDAK dijana semula;
     hanya diberi penanda non-regenerating supaya latar & NPC kekal */
  ensureStorylineState(g);
  /* finance: repair invalid balances, ledger defaults */
  normalizeFinance(g);
  if (g.lastFinanceSummary === undefined) g.lastFinanceSummary = null;
  if (!Array.isArray(g.transactions)) g.transactions = [];
  /* scheduler + arc markers: current position is the last processed
     tick, so replaying it after load cannot progress anything twice */
  const scheduler = ensureScheduler(g);
  if (!scheduler.lastProcessedTick) {
    scheduler.lastProcessedTick = tickIdFor(
      Math.max(0, Math.floor(Number(g.age) || 0)),
      Math.max(0, Math.min(11, Math.floor(Number(g.month ?? g.birthMonth ?? 0)) || 0)));
    scheduler.tickId = scheduler.lastProcessedTick;
  }
  ensureArcProgress(g);
  if (typeof g.arcStage !== "string") g.arcStage = "Belum bermula";
  /* business fields derived from existing flags, never invented */
  ensureBusinessState(g);
  /* npc registry: unique ids, spouse/children preserved as stored */
  if (!Array.isArray(g.npcs)) g.npcs = [];
  registerExistingNpcs(g);
  if (g.spouseId !== null && typeof g.spouseId !== "string") g.spouseId = null;
  g.childrenCount = Math.max(0, Math.floor(Number(g.childrenCount) || 0));
  g.npcCounter = Math.max(0, Math.floor(Number(g.npcCounter) || 0));
  /* lifeStage / education single source of truth (age 7 = Darjah 1) */
  const age = Math.max(0, Math.floor(Number(g.age) || 0));
  g.lifeStage = lifeStageForAge(age);
  g.educationStage = educationStageForAge(age);
  /* queues / seen / stats / flags / timeline / death defaults */
  if (!Array.isArray(g.eventQueue)) g.eventQueue = [];
  if (!Array.isArray(g.scheduled)) g.scheduled = [];
  if (g.pending === undefined) g.pending = null;
  if (!Array.isArray(g.seen)) g.seen = [];
  if (!g.lastSeen || typeof g.lastSeen !== "object") g.lastSeen = {};
  if (!g.flags || typeof g.flags !== "object") g.flags = {};
  if (!Array.isArray(g.timeline)) g.timeline = [];
  if (!g.stats || typeof g.stats !== "object") g.stats = {};
  for (const k of ["kesihatan", "kebahagiaan", "kepintaran", "penampilan", "disiplin", "reputasi"]) {
    const n = Number(g.stats[k]);
    g.stats[k] = Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : 50;
  }
  g.dead = !!g.dead;
  if (typeof g.deathCause !== "string") g.deathCause = "";
  if (typeof g.deathCauseShort !== "string") g.deathCauseShort = "";
  g.version = version;
  g.engineVersion = ENGINE_VERSION;
  return g;
}
