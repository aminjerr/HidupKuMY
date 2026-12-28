/* engine/hse.ts — HSE v1.0 (Hybrid Simulation Engine), lapisan
   penyelarasan di atas enjin sedia ada (finance/business/economy/
   scheduler/storyArcs/npc/npcRegistry/lifeStage/migration + worldState
   dalam App). Ia TIDAK menggantikan enjin tersebut dan tidak mencipta
   ekonomi/cuaca/politik kedua: ia membaca worldState + NPC sebenar,
   menerbitkan WorldEvent berstruktur melalui EventBus, menjalankan
   rantaian sebab-akibat terhad (CausalEngine), mengemas kini
   keperluan/personaliti/keputusan NPC mengikut LOD, menjana berita
   daripada peristiwa sebenar, dan menyemak integriti state.
   Dunia berfungsi penuh tanpa AI: AI Orchestrator di sini hanya
   deterministic fallback (tiada API key / provider dalam app),
   output berstruktur disahkan, di-cache dan di-throttle, dan tidak
   sesekali menulis authoritative state. Semua field baharu pilihan
   (g.hse) — save lama tanpa field ini disanitasi dengan default. */

import { ensureStoryState, tickStoryYear, type StoryState } from "./storyEngine";

export type HseEngineStatus = "IMPLEMENTED" | "PARTIALLY IMPLEMENTED"
  | "EXISTING AND VERIFIED" | "BLOCKED" | "NOT IMPLEMENTED";
export const HSE_ENGINES: { id: string; name: string; status: HseEngineStatus; evidence: string }[] = [
  { id: "life", name: "Life", status: "EXISTING AND VERIFIED", evidence: "lifeStage.ts + ageUp/advanceMonth pipeline" },
  { id: "npc", name: "NPC", status: "IMPLEMENTED", evidence: "hse NPC mind: needs/personality/weighted decision per LOD" },
  { id: "world", name: "World", status: "EXISTING AND VERIFIED", evidence: "worldState area/entities dalam App" },
  { id: "economy", name: "Economy", status: "EXISTING AND VERIFIED", evidence: "economy.ts priceIndex + finance.ts ledger" },
  { id: "career-education", name: "Career & Education", status: "EXISTING AND VERIFIED", evidence: "JOB_TIER/bidang/SPM gates dalam App" },
  { id: "social", name: "Social", status: "IMPLEMENTED", evidence: "reciprocal relationship repair + NPC social decision" },
  { id: "politics", name: "Politics", status: "EXISTING AND VERIFIED", evidence: "parti fiksyen/pilihan raya/policy chain sedia ada" },
  { id: "weather-environment", name: "Weather & Environment", status: "EXISTING AND VERIFIED", evidence: "tickWorldSeason: monsoon/banjir/jerebu/haba" },
  { id: "animal-ecosystem", name: "Animal & Ecosystem", status: "EXISTING AND VERIFIED", evidence: "tickEcosystemYear + entity haiwan" },
  { id: "crime-justice", name: "Crime & Justice", status: "PARTIALLY IMPLEMENTED", evidence: "crime index -> safety/community + respons komuniti; tiada mahkamah terperinci" },
  { id: "transport", name: "Transport", status: "PARTIALLY IMPLEMENTED", evidence: "traffic index -> pollution/berita; tiada laluan perjalanan individu" },
  { id: "business-service", name: "Business & Service", status: "EXISTING AND VERIFIED", evidence: "business.ts + organisasi worldState buka/tutup" },
  { id: "media-information", name: "Media & Information", status: "IMPLEMENTED", evidence: "berita dijana daripada WorldEvent sebenar, disimpan + world history" },
  { id: "healthcare", name: "Healthcare", status: "PARTIALLY IMPLEMENTED", evidence: "publicHealth/disease -> klinik & kesihatan NPC; tiada diagnosis individu" },
  { id: "dynamic-event-story", name: "Dynamic Event & Story", status: "IMPLEMENTED", evidence: "Story Orchestrator engine/storyEngine.ts (5 kategori, context validation, branching popup, NPC-driven, signature anti-ulang) atas EventBus/causal + story pack anti-ulang sedia ada; AI narrative kekal deterministic fallback, provider live tiada" },
];

export type WorldEventRecord = {
  id: string; type: string; tick: string; source: string;
  actorId: string | null; targetId: string | null; locationId: string;
  severity: number; depth: number; parentId: string | null;
  payload: Record<string, number | string>;
};
export type NpcMemoryRecord = {
  id: string; npcIds: string[]; eventId: string | null; tick: string;
  category: string; emotion: number; importance: number; text: string;
};
export type NpcMind = {
  personality: { introversion: number; extroversion: number; patience: number;
    confidence: number; ambition: number; empathy: number; aggression: number;
    riskTolerance: number };
  needs: { hunger: number; energy: number; financialSecurity: number;
    socialConnection: number; safety: number; goalProgress: number };
  memories: NpcMemoryRecord[]; lastDecision: string; lod: 1 | 2 | 3;
};
export type HseState = {
  version: number;
  clock: { paused: boolean; speed: number; granularity: string;
    lastTickId: string; processedTicks: string[] };
  events: WorldEventRecord[]; news: { tick: string; text: string }[];
  minds: Record<string, NpcMind>;
  aggregate: { population: number; avgStress: number; avgWellbeing: number };
  cooldowns: Record<string, number>;
  ai: { provider: string; calls: number; cacheHits: number; throttled: number;
    cache: Record<string, string>; lastCallTick: string; callsThisTick: number };
  logger: string[]; validationIssues: string[];
  counters: { events: number; consequences: number; decisions: number; repairs: number };
  /* Advanced Story Engine: pilihan, save lama dapat default */
  story: StoryState;
};

const clamp100 = (v: unknown, fallback = 50): number => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : fallback;
};
const finite = (v: unknown, fallback = 0): number => {
  const n = Number(v); return Number.isFinite(n) ? n : fallback;
};

export function defaultHseState(): HseState {
  return {
    version: 1,
    clock: { paused: false, speed: 1, granularity: "yearly", lastTickId: "", processedTicks: [] },
    events: [], news: [], minds: {},
    aggregate: { population: 300, avgStress: 45, avgWellbeing: 55 },
    cooldowns: {},
    ai: { provider: "deterministic-fallback", calls: 0, cacheHits: 0, throttled: 0,
      cache: {}, lastCallTick: "", callsThisTick: 0 },
    logger: [], validationIssues: [],
    counters: { events: 0, consequences: 0, decisions: 0, repairs: 0 },
    story: { version: 1, seq: 0, active: [], history: [],
      templateCooldownUntil: {}, participantCooldownUntil: {},
      counters: { started: 0, completed: 0, cancelled: 0, decisions: 0 } },
  };
}

/* Sanitasi save lama/rosak: field hilang -> default, array dihadkan,
   nombor tidak finite dibaiki. Idempotent untuk state yang sah. */
export function ensureHseState(g: any): HseState {
  if (!g || typeof g !== "object") return defaultHseState();
  const base = defaultHseState();
  const raw = (g.hse && typeof g.hse === "object") ? g.hse : {};
  const h: HseState = {
    ...base, ...raw,
    clock: { ...base.clock, ...(raw.clock || {}) },
    aggregate: { ...base.aggregate, ...(raw.aggregate || {}) },
    ai: { ...base.ai, ...(raw.ai || {}),
      cache: (raw.ai?.cache && typeof raw.ai.cache === "object") ? raw.ai.cache : {} },
    counters: { ...base.counters, ...(raw.counters || {}) },
    events: Array.isArray(raw.events) ? raw.events.filter((e: any) =>
      e && typeof e.id === "string" && typeof e.type === "string").slice(-60) : [],
    news: Array.isArray(raw.news) ? raw.news.filter((n: any) =>
      n && typeof n.text === "string").slice(-24) : [],
    minds: (raw.minds && typeof raw.minds === "object") ? raw.minds : {},
    cooldowns: (raw.cooldowns && typeof raw.cooldowns === "object") ? raw.cooldowns : {},
    logger: Array.isArray(raw.logger) ? raw.logger.filter((x: any) =>
      typeof x === "string").slice(-40) : [],
    validationIssues: [],
  };
  h.version = 1;
  h.clock.speed = [0.5, 1, 2, 4].includes(Number(h.clock.speed)) ? Number(h.clock.speed) : 1;
  h.clock.paused = !!h.clock.paused;
  h.clock.processedTicks = Array.isArray(h.clock.processedTicks)
    ? h.clock.processedTicks.filter((x: any) => typeof x === "string").slice(-36) : [];
  h.aggregate.population = Math.max(0, Math.min(100000, Math.round(finite(h.aggregate.population, 300))));
  h.aggregate.avgStress = clamp100(h.aggregate.avgStress, 45);
  h.aggregate.avgWellbeing = clamp100(h.aggregate.avgWellbeing, 55);
  /* minds: had 120 rekod, buang yang rosak, clamp semua paksi */
  const mindIds = Object.keys(h.minds).slice(-120);
  const minds: Record<string, NpcMind> = {};
  for (const id of mindIds) {
    const m: any = h.minds[id];
    if (!m || typeof m !== "object") continue;
    const p = m.personality || {}, n = m.needs || {};
    minds[id] = {
      personality: {
        introversion: clamp100(p.introversion), extroversion: clamp100(p.extroversion),
        patience: clamp100(p.patience), confidence: clamp100(p.confidence),
        ambition: clamp100(p.ambition), empathy: clamp100(p.empathy),
        aggression: clamp100(p.aggression, 30), riskTolerance: clamp100(p.riskTolerance, 45),
      },
      needs: {
        hunger: clamp100(n.hunger, 40), energy: clamp100(n.energy, 60),
        financialSecurity: clamp100(n.financialSecurity), socialConnection: clamp100(n.socialConnection),
        safety: clamp100(n.safety, 60), goalProgress: clamp100(n.goalProgress, 40),
      },
      memories: Array.isArray(m.memories) ? m.memories.filter((x: any) =>
        x && typeof x.text === "string").slice(-12) : [],
      lastDecision: typeof m.lastDecision === "string" ? m.lastDecision : "",
      lod: m.lod === 1 || m.lod === 2 || m.lod === 3 ? m.lod : 2,
    };
  }
  h.minds = minds;
  const cacheKeys = Object.keys(h.ai.cache).slice(-40);
  h.ai.cache = Object.fromEntries(cacheKeys.map(k => [k, String(h.ai.cache[k]).slice(0, 200)]));
  h.ai.provider = "deterministic-fallback"; /* tiada provider live dalam app */
  g.hse = h;
  /* Story Orchestrator state: save lama tanpa g.hse.story dapat
     default; active/history/cooldown dihadkan dalam storyEngine */
  h.story = ensureStoryState(g);
  return h;
}

/* ---------- SimulationController / WorldClock ---------- */
export function setSimulationSpeed(g: any, speed: number): number {
  const h = ensureHseState(g);
  h.clock.speed = [0.5, 1, 2, 4].includes(speed) ? speed : 1;
  return h.clock.speed;
}
export function setSimulationPaused(g: any, paused: boolean): boolean {
  const h = ensureHseState(g);
  h.clock.paused = !!paused;
  return h.clock.paused;
}
function claimHseTick(h: HseState, tickId: string): boolean {
  if (h.clock.paused) return false;
  if (h.clock.lastTickId === tickId || h.clock.processedTicks.includes(tickId)) return false;
  h.clock.lastTickId = tickId;
  h.clock.processedTicks.push(tickId);
  if (h.clock.processedTicks.length > 36)
    h.clock.processedTicks.splice(0, h.clock.processedTicks.length - 36);
  return true;
}

/* ---------- EventBus: subscribe, priority, dedup, chain cap ---------- */
type Handler = (e: WorldEventRecord) => WorldEventRecord[];
export class EventBus {
  private handlers: { type: string; priority: number; fn: Handler }[] = [];
  private seen = new Set<string>();
  subscribe(type: string, priority: number, fn: Handler): void {
    this.handlers.push({ type, priority, fn });
    this.handlers.sort((a, b) => b.priority - a.priority);
  }
  publish(event: WorldEventRecord, maxDepth = 3): WorldEventRecord[] {
    const out: WorldEventRecord[] = [];
    const queue = [event];
    while (queue.length) {
      const e = queue.shift() as WorldEventRecord;
      if (this.seen.has(e.id)) continue;               /* dedup */
      if (e.depth > maxDepth) continue;                /* anti infinite chain */
      this.seen.add(e.id);
      out.push(e);
      for (const h of this.handlers)
        if (h.type === e.type || h.type === "*")
          for (const child of h.fn(e) || []) queue.push(child);
    }
    return out;
  }
}

/* ---------- AI Orchestrator: fallback sahaja, disahkan ---------- */
export function validateAiNarrative(raw: unknown): { text: string; tone: string } | null {
  if (!raw || typeof raw !== "object") return null;
  const text = (raw as any).text, tone = (raw as any).tone;
  if (typeof text !== "string" || !text.trim() || text.length > 200) return null;
  if (/[{}\[\]<>]|undefined|null|NaN/.test(text)) return null;
  return { text: text.trim(), tone: typeof tone === "string" ? tone : "neutral" };
}
/* Konteks masuk, ayat keluar. Tidak menulis state selain cache/counter
   AI sendiri. Throttle: maks 3 panggilan "provider" setiap tick. */
export function aiNarrate(h: HseState, tick: string, key: string,
  templates: string[], rng: () => number): string {
  if (h.ai.lastCallTick !== tick) { h.ai.lastCallTick = tick; h.ai.callsThisTick = 0; }
  const cached = h.ai.cache[key];
  if (cached) { h.ai.cacheHits++; return cached; }
  if (h.ai.callsThisTick >= 3) {
    h.ai.throttled++;
    return templates[Math.floor(rng() * templates.length)] || "";
  }
  h.ai.callsThisTick++; h.ai.calls++;
  const candidate = { text: templates[Math.floor(rng() * templates.length)] || "", tone: "neutral" };
  const valid = validateAiNarrative(candidate);
  const text = valid ? valid.text : (templates[0] || "");
  if (text) {
    h.ai.cache[key] = text;
    const keys = Object.keys(h.ai.cache);
    if (keys.length > 40) delete h.ai.cache[keys[0]];
  }
  return text;
}

/* ---------- NPC mind: personaliti terbitan, keperluan, keputusan ---------- */
function deriveMind(npc: any): NpcMind {
  const traits: string[] = Array.isArray(npc.personality) ? npc.personality : [];
  const has = (t: string) => traits.includes(t);
  const extro = clamp100((npc.sosial ?? 55) + (has("Peramah") ? 12 : 0)
    - (has("Pemalu") || has("Pendiam") ? 14 : 0));
  return {
    personality: {
      introversion: clamp100(100 - extro), extroversion: extro,
      patience: clamp100(55 + (has("Berhati-hati") ? 14 : 0) - (has("Panas baran") ? 22 : 0)),
      confidence: clamp100(((npc.sosial ?? 55) + (npc.rupa ?? 55)) / 2),
      ambition: clamp100(npc.ambisi ?? 52),
      empathy: clamp100(npc.pemurah ?? 52),
      aggression: clamp100(30 + (has("Panas baran") ? 34 : 0) - (has("Berhati-hati") ? 10 : 0)),
      riskTolerance: clamp100(npc.berani ?? 52),
    },
    needs: { hunger: 40, energy: 60, financialSecurity: 50,
      socialConnection: 50, safety: 60, goalProgress: 40 },
    memories: [], lastDecision: "", lod: npc.tier === "A" ? 1 : 2,
  };
}
export type NpcDecision = "rehat" | "kerja" | "sosial" | "simpan" | "minta-bantuan" | "kejar-matlamat";
export function decideNpcAction(mind: NpcMind, npc: any, rng: () => number): NpcDecision {
  const p = mind.personality, n = mind.needs;
  const scores: [NpcDecision, number][] = [
    ["rehat", (100 - n.energy) * 1.1 + (100 - (npc.kesihatan ?? 70)) * 0.7],
    ["kerja", npc.job || npc.business ? p.ambition * 0.7 + (100 - n.financialSecurity) * 0.5 : 8],
    ["sosial", (100 - n.socialConnection) * 0.9 + p.extroversion * 0.45],
    ["simpan", npc.age >= 18 && (npc.job || npc.business)
      ? (100 - n.financialSecurity) * 0.8 + p.patience * 0.3 : 4],
    ["minta-bantuan", (100 - n.financialSecurity) * 0.6 + (100 - n.safety) * 0.5
      - p.confidence * 0.25],
    ["kejar-matlamat", p.ambition * 0.75 + p.riskTolerance * 0.3 + (100 - n.goalProgress) * 0.35],
  ];
  let best: NpcDecision = "rehat", bestScore = -Infinity;
  for (const [action, score] of scores) {
    const jittered = score + rng() * 14;               /* deterministic rng pemanggil */
    if (jittered > bestScore) { bestScore = jittered; best = action; }
  }
  return best;
}
function updateNeeds(mind: NpcMind, npc: any, world: any): void {
  const debt = finite(npc.debt) + finite(npc.ptptn);
  const income = npc.job || npc.business ? 65 : npc.retired ? 50 : npc.age < 18 ? 62 : 32;
  mind.needs.financialSecurity = clamp100(income + Math.min(25, finite(npc.cash) / 400)
    - Math.min(35, debt / 300));
  mind.needs.energy = clamp100((npc.kesihatan ?? 70) * 0.8 + (npc.age > 60 ? -8 : 8));
  mind.needs.hunger = clamp100(npc.age < 18 ? 35
    : 70 - mind.needs.financialSecurity * 0.45);
  mind.needs.socialConnection = clamp100((npc.closeness ?? 30) * 0.7
    + Math.min(30, (npc.friendCount || 0) * 4));
  mind.needs.safety = clamp100((world?.area?.safety ?? 62) * 0.7
    + (100 - (world?.economy?.crime ?? 34)) * 0.3);
  mind.needs.goalProgress = clamp100(mind.needs.goalProgress
    + (npc.job || npc.business || npc.education ? 2 : -1));
  mind.lod = npc.tier === "A" ? 1 : 2;
}

/* ---------- StateValidator ---------- */
export function validateHseWorld(g: any): string[] {
  const issues: string[] = [];
  const w = g?.worldState;
  if (!w) return ["worldState tiada"];
  for (const [group, fields] of [["area", ["traffic", "pollution", "safety", "habitat"]],
      ["economy", ["costIndex", "jobOpportunities", "businessHealth", "crime", "publicHealth"]]] as const)
    for (const f of fields) {
      const v = Number(w[group]?.[f]);
      if (!Number.isFinite(v) || v < 0 || v > 100) issues.push(`${group}.${f} luar julat`);
    }
  const ids = new Set<string>();
  for (const n of g.npcs || []) {
    if (!n?.id || ids.has(n.id)) issues.push("id NPC berulang/hilang");
    ids.add(n?.id);
    if (n?.alive && n?.spouseId && n.spouseId === n.id) issues.push("pasangan diri sendiri");
    if (Number(n?.cash) < 0) issues.push("tunai NPC negatif");
  }
  if (g.spouseId && !(g.npcs || []).some((n: any) => n.id === g.spouseId))
    issues.push("spouseId pemain tidak wujud");
  return issues.slice(0, 12);
}
function repairWorldRanges(w: any): number {
  let repairs = 0;
  for (const group of ["area", "economy", "ecosystem", "politics"])
    if (w?.[group]) for (const k of Object.keys(w[group]))
      if (typeof w[group][k] === "number" && !Number.isFinite(w[group][k])) {
        w[group][k] = 50; repairs++;
      }
  for (const group of ["area", "economy"])
    if (w?.[group]) for (const k of Object.keys(w[group]))
      if (typeof w[group][k] === "number" && k !== "population" && k !== "inflation"
          && k !== "unemployment") {
        const c = clamp100(w[group][k]);
        if (c !== w[group][k]) { w[group][k] = c; repairs++; }
      }
  return repairs;
}

/* ---------- CausalEngine: peraturan sebab-akibat terhad ---------- */
function causalChildren(w: any, e: WorldEventRecord): WorldEventRecord[] {
  const child = (type: string, severity: number): WorldEventRecord => ({
    id: `${e.id}>${type}`, type, tick: e.tick, source: "causal",
    actorId: null, targetId: e.targetId, locationId: e.locationId,
    severity, depth: e.depth + 1, parentId: e.id, payload: {},
  });
  const out: WorldEventRecord[] = [];
  const eco = w.economy, area = w.area;
  switch (e.type) {
    case "ekonomi-lembap":
      eco.businessHealth = clamp100(eco.businessHealth - 2);
      eco.demand = clamp100(eco.demand - 2);
      out.push(child("perniagaan-tertekan", e.severity - 10));
      break;
    case "perniagaan-tertekan":
      eco.jobOpportunities = clamp100(eco.jobOpportunities - 1);
      out.push(child("berita-tempatan", 40));
      break;
    case "banjir":
      area.traffic = clamp100(area.traffic + 3);
      area.safety = clamp100(area.safety - 2);
      eco.demand = clamp100(eco.demand - 1);
      out.push(child("laluan-terganggu", e.severity - 15));
      break;
    case "laluan-terganggu":
      area.pollution = clamp100(area.pollution + 1);
      out.push(child("berita-tempatan", 40));
      break;
    case "jenayah-naik":
      area.safety = clamp100(area.safety - 2);
      eco.community = clamp100(eco.community - 1);
      out.push(child("respons-komuniti", e.severity - 20));
      break;
    case "respons-komuniti":
      eco.crime = clamp100(eco.crime - 2);
      area.safety = clamp100(area.safety + 1);
      break;
    case "kesihatan-awam-rendah":
      eco.publicHealth = clamp100(eco.publicHealth + 1); /* klinik bertindak balas */
      out.push(child("klinik-sibuk", e.severity - 15));
      break;
    case "klinik-sibuk":
      for (const ent of w.entities || [])
        if (ent.alive && ent.kind === "organization" && /klinik/i.test(ent.species || ent.name || ""))
          ent.resources = clamp100((ent.resources || 50) - 2);
      break;
    case "trafik-sesak":
      area.pollution = clamp100(area.pollution + 1);
      break;
    case "habitat-tertekan":
      w.ecosystem.balance = clamp100(w.ecosystem.balance - 1);
      out.push(child("pemulihan-habitat", e.severity - 20));
      break;
    case "pemulihan-habitat":
      area.habitat = clamp100(area.habitat + 1);
      eco.community = clamp100(eco.community + 1);
      break;
  }
  return out;
}

const NEWS_TEMPLATES: Record<string, string[]> = {
  "ekonomi-lembap": [
    "Peluang kerja di kawasan kau makin ketat tahun ni, dan kedai-kedai kecil mula berhati-hati berbelanja.",
    "Orang kawasan kau bercakap pasal kerja yang makin susah dapat dan harga barang yang terasa naik."],
  "banjir": [
    "Air naik di beberapa jalan kawasan kau; orang ramai tolong alihkan barang dan kedai tutup awal."],
  "jenayah-naik": [
    "Kes kecurian kecil di kawasan kau buat jiran-jiran mula kunci pagar awal dan tengok-tengokkan rumah sebelah."],
  "kesihatan-awam-rendah": [
    "Klinik kawasan kau sibuk tahun ni; orang lebih kerap datang periksa kesihatan."],
  "trafik-sesak": [
    "Jalan utama kawasan kau makin sesak waktu puncak, dan perjalanan pendek pun ambil masa lama."],
  "habitat-tertekan": [
    "Pokok dan sungai pinggir kawasan kau makin tertekan; kumpulan penduduk mula bincang cara pulihkannya."],
};

/* ---------- Tick tahunan HSE (dipanggil dari tickWorldYear) ---------- */
export function tickHseYear(g: any, rng: () => number): { events: number; decisions: number } {
  const h = ensureHseState(g);
  const w = g?.worldState;
  if (!w || g.dead) return { events: 0, decisions: 0 };
  const tickId = `hse-y${Math.floor(finite(g.age))}-w${Math.floor(finite(w.year, 1))}`;
  if (!claimHseTick(h, tickId)) return { events: 0, decisions: 0 };
  try {
    h.counters.repairs += repairWorldRanges(w);
    h.validationIssues = validateHseWorld(g);

    /* 1) Peristiwa daripada keadaan dunia sebenar + cooldown */
    const year = Math.floor(finite(w.year, 1));
    const seeds: { type: string; severity: number; source: string }[] = [];
    const eco = w.economy || {}, area = w.area || {};
    if (w.floodThisYear) seeds.push({ type: "banjir", severity: 65, source: "weather" });
    if ((eco.jobOpportunities ?? 52) < 42 || (eco.unemployment ?? 6) > 9)
      seeds.push({ type: "ekonomi-lembap", severity: 60, source: "economy" });
    if ((eco.crime ?? 34) > 52) seeds.push({ type: "jenayah-naik", severity: 55, source: "crime" });
    if ((eco.publicHealth ?? 70) < 52)
      seeds.push({ type: "kesihatan-awam-rendah", severity: 55, source: "healthcare" });
    if ((area.traffic ?? 50) > 72) seeds.push({ type: "trafik-sesak", severity: 45, source: "transport" });
    if ((area.habitat ?? 50) < 34) seeds.push({ type: "habitat-tertekan", severity: 50, source: "environment" });

    const bus = new EventBus();
    bus.subscribe("*", 10, e => causalChildren(w, e));
    let published = 0;
    for (const s of seeds) {
      if ((h.cooldowns[s.type] || 0) > year) continue;
      h.cooldowns[s.type] = year + 2;
      const event: WorldEventRecord = {
        id: `${tickId}:${s.type}`, type: s.type, tick: tickId, source: s.source,
        actorId: null, targetId: null, locationId: String(area.state || g.state || ""),
        severity: s.severity, depth: 0, parentId: null,
        payload: { jobOpportunities: Math.round(finite(eco.jobOpportunities, 52)),
          crime: Math.round(finite(eco.crime, 34)), traffic: Math.round(finite(area.traffic, 50)) },
      };
      const chain = bus.publish(event);
      for (const e of chain) {
        if (!h.events.some(x => x.id === e.id)) h.events.push(e);
        if (e.depth > 0) h.counters.consequences++;
      }
      published += chain.length;
      h.counters.events += chain.length;
      const templates = NEWS_TEMPLATES[s.type];
      if (templates?.length && finite(g.age) >= 7) {
        const text = aiNarrate(h, tickId, `${s.type}:${Math.floor(s.severity / 20)}`, templates, rng);
        if (text && h.news[h.news.length - 1]?.text !== text) {
          h.news.push({ tick: tickId, text });
          if (Array.isArray(w.history) && w.history[w.history.length - 1] !== text) {
            w.history.push(text);
            if (w.history.length > 40) w.history.splice(0, w.history.length - 40);
          }
        }
      }
    }
    if (h.events.length > 60) h.events.splice(0, h.events.length - 60);
    if (h.news.length > 24) h.news.splice(0, h.news.length - 24);

    /* 2) NPC mind mengikut LOD + hubungan timbal balik + memori berstruktur */
    const npcs: any[] = (g.npcs || []).filter((n: any) => n && n.alive && !n.left);
    const byId = new Map(npcs.map(n => [n.id, n]));
    let decisions = 0;
    for (const npc of npcs) {
      if (!h.minds[npc.id]) h.minds[npc.id] = deriveMind(npc);
      const mind = h.minds[npc.id];
      updateNeeds(mind, npc, w);
      const decision = decideNpcAction(mind, npc, rng);
      mind.lastDecision = decision;
      decisions++; h.counters.decisions++;
      /* kesan kecil, terhad, ikut keputusan — bukan rawak kosong */
      if (decision === "rehat") npc.kesihatan = clamp100((npc.kesihatan ?? 70) + 1);
      else if (decision === "sosial") {
        npc.bahagia = clamp100((npc.bahagia ?? 60) + 1);
        npc.closeness = clamp100((npc.closeness ?? 30) + (mind.lod === 1 ? 1 : 0));
      } else if (decision === "simpan" && npc.age >= 18)
        npc.cash = Math.max(0, finite(npc.cash) + Math.min(180, Math.round(finite(npc.salary) * 0.02)));
      else if (decision === "kerja") npc.prestasi = clamp100((npc.prestasi ?? 60) + 1);
      else if (decision === "kejar-matlamat")
        mind.needs.goalProgress = clamp100(mind.needs.goalProgress + 3);
      /* memori berstruktur hanya LOD 1, dan hanya bila penting */
      if (mind.lod === 1 && (decision === "minta-bantuan" || mind.needs.financialSecurity < 28)) {
        const mem: NpcMemoryRecord = {
          id: `${tickId}:${npc.id}:kewangan`, npcIds: [npc.id], eventId: null,
          tick: tickId, category: "Kewangan", emotion: -2, importance: 3,
          text: "Tahun yang sempit dari segi duit, terpaksa berjimat dan fikir panjang.",
        };
        if (!mind.memories.some(m => m.id === mem.id)) {
          mind.memories.push(mem);
          if (mind.memories.length > 12) mind.memories.splice(0, mind.memories.length - 12);
          if (Array.isArray(npc.memory)) {
            npc.memory.push({ age: npc.age, type: "Kewangan", text: mem.text, weight: 2 });
            if (npc.memory.length > 40) npc.memory.splice(0, npc.memory.length - 40);
          }
        }
      }
      /* hubungan timbal balik: rekod sebelah sana wujud */
      if (mind.lod === 1 && Array.isArray(npc.relations))
        for (const rel of npc.relations.slice(0, 8)) {
          const other = byId.get(rel.id);
          if (!other || !Array.isArray(other.relations)) continue;
          if (!other.relations.some((r: any) => r.id === npc.id)) {
            other.relations.push({ id: npc.id, kind: rel.kind || "Kawan",
              trust: clamp100(rel.trust), closeness: clamp100(rel.closeness),
              status: rel.status || "Kenalan", conflicts: 0, history: [] });
            h.counters.repairs++;
          }
        }
    }
    /* minds NPC yang sudah tiada dibuang supaya save tidak membesar */
    for (const id of Object.keys(h.minds)) if (!byId.has(id)) delete h.minds[id];

    /* 3) LOD 3 agregat penduduk latar */
    h.aggregate.population = Math.max(0, Math.round(finite(g.tierCCount, 300)));
    const stressTarget = clamp100(100 - finite(eco.jobOpportunities, 52) * 0.7
      + finite(eco.crime, 34) * 0.25);
    h.aggregate.avgStress = clamp100(h.aggregate.avgStress
      + (stressTarget - h.aggregate.avgStress) * 0.25);
    h.aggregate.avgWellbeing = clamp100(h.aggregate.avgWellbeing
      + ((100 - h.aggregate.avgStress) - h.aggregate.avgWellbeing) * 0.2);

    /* 4) Story Orchestrator: audit story aktif (peserta mati/left
       dibatalkan), majukan story NPC tanpa pemain, temui story
       baharu daripada keadaan sebenar. Ayat berita melalui
       aiNarrate fallback yang disahkan/cache/throttle; outcome
       dikira peraturan storyEngine, bukan ayat. */
    const storyTick = tickStoryYear(g, rng,
      (key, templates) => aiNarrate(h, tickId, `story:${key}`, templates, rng));
    h.logger.push(`${tickId}: ${published} peristiwa, ${decisions} keputusan NPC, story +${storyTick.started}/maju ${storyTick.progressed}/tutup ${storyTick.closed}`);
    if (h.logger.length > 40) h.logger.splice(0, h.logger.length - 40);
    return { events: published, decisions };
  } catch (err) {
    /* ralat HSE tidak sesekali rosakkan world state / hentikan permainan */
    h.logger.push(`${tickId}: ralat diabaikan (${err instanceof Error ? err.message : "tidak diketahui"})`);
    if (h.logger.length > 40) h.logger.splice(0, h.logger.length - 40);
    return { events: 0, decisions: 0 };
  }
}

/* ---------- Ujian HSE (pipeline modul sebenar, nombor sebenar) ---------- */
export function runHseTests(): { name: string; violations: number; detail: string }[] {
  const tests: { name: string; violations: number; detail: string }[] = [];
  const push = (name: string, violations: number, detail: string) =>
    tests.push({ name, violations, detail });
  const rngOf = (seed: number) => { let s = seed >>> 0 || 1;
    return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; };
  const syntheticGame = () => ({
    age: 30, state: "Selangor", dead: false, spouseId: null, tierCCount: 300,
    npcs: [
      { id: "a", name: "A", alive: true, tier: "A", age: 31, job: "Guru", salary: 3200,
        cash: 500, debt: 4000, ptptn: 0, kesihatan: 72, bahagia: 60, closeness: 70,
        trust: 70, friendCount: 4, sosial: 65, rupa: 55, ambisi: 70, pemurah: 60,
        berani: 55, personality: ["Peramah"], education: "Ijazah", memory: [],
        relations: [{ id: "b", kind: "Kawan", trust: 70, closeness: 65, status: "Rapat", conflicts: 0, history: [] }] },
      { id: "b", name: "B", alive: true, tier: "B", age: 29, job: null, salary: 0,
        cash: 100, debt: 0, ptptn: 0, kesihatan: 80, bahagia: 58, closeness: 40,
        trust: 55, friendCount: 2, sosial: 45, rupa: 50, ambisi: 50, pemurah: 50,
        berani: 45, personality: ["Pemalu"], education: "SPM", memory: [], relations: [] },
    ],
    worldState: {
      year: 5, floodThisYear: false, history: [] as string[], entities: [],
      area: { state: "Selangor", traffic: 80, pollution: 50, safety: 60, habitat: 30 },
      economy: { jobOpportunities: 35, unemployment: 11, businessHealth: 45, demand: 48,
        crime: 60, publicHealth: 45, community: 55, costIndex: 60 },
      ecosystem: { balance: 50 },
    },
  });

  { /* EventBus dedup + chain cap + causal consequence sebenar */
    let v = 0;
    const g: any = syntheticGame();
    const bus = new EventBus();
    bus.subscribe("*", 10, e => causalChildren(g.worldState, e));
    const ev: WorldEventRecord = { id: "t1", type: "ekonomi-lembap", tick: "t",
      source: "test", actorId: null, targetId: null, locationId: "Selangor",
      severity: 60, depth: 0, parentId: null, payload: {} };
    const before = g.worldState.economy.businessHealth;
    const chain = bus.publish(ev);
    if (chain.length < 3) v++;
    if (g.worldState.economy.businessHealth >= before) v++;
    if (bus.publish(ev).length !== 0) v++;            /* dedup */
    if (chain.some(e => e.depth > 3)) v++;
    push("HSE EventBus: dedup, chain cap, causal ekonomi-lembap ubah worldState", v,
      `${chain.length} peristiwa dalam rantaian`);
  }
  { /* tick penuh: peristiwa, berita, keputusan NPC, idempotent, save lama */
    let v = 0;
    const g: any = syntheticGame();               /* tiada field hse = save lama */
    const r1 = tickHseYear(g, rngOf(42));
    if (!g.hse || r1.events < 1 || r1.decisions !== 2) v++;
    if (!g.hse.news.length || !g.worldState.history.length) v++;
    if (!g.hse.minds.a || !g.hse.minds.b) v++;
    if (!g.npcs[1].relations.some((r: any) => r.id === "a")) v++; /* timbal balik */
    const eventsAfter = g.hse.events.length;
    const r2 = tickHseYear(g, rngOf(42));          /* tick sama: tiada double */
    if (r2.events !== 0 || g.hse.events.length !== eventsAfter) v++;
    const loaded: any = JSON.parse(JSON.stringify(g));
    ensureHseState(loaded);
    if (loaded.hse.events.length !== eventsAfter) v++;
    if (tickHseYear(loaded, rngOf(42)).events !== 0) v++; /* replay lepas load */
    push("HSE tick tahunan: peristiwa+berita+keputusan NPC, idempotent, save lama tanpa hse", v,
      `${r1.events} peristiwa, ${r1.decisions} keputusan, berita ${g.hse.news.length}`);
  }
  { /* AI fallback: validation, cache, throttle, tiada provider live */
    let v = 0;
    const h = defaultHseState();
    if (validateAiNarrative({ text: "ok", tone: "neutral" })?.text !== "ok") v++;
    if (validateAiNarrative({ text: "{rosak}" }) !== null) v++;
    if (validateAiNarrative("bukan objek") !== null) v++;
    const t1 = aiNarrate(h, "tick1", "k1", ["Ayat satu.", "Ayat dua."], rngOf(7));
    const t2 = aiNarrate(h, "tick1", "k1", ["Ayat lain."], rngOf(9));
    if (!t1 || t1 !== t2 || h.ai.cacheHits !== 1) v++;
    for (let i = 0; i < 5; i++) aiNarrate(h, "tick1", `k${i + 2}`, ["Ayat."], rngOf(i + 1));
    if (h.ai.throttled < 1) v++;
    if (h.ai.provider !== "deterministic-fallback") v++;
    push("HSE AI Orchestrator: fallback disahkan, cache + throttle, provider jujur", v,
      `calls ${h.ai.calls}, cacheHits ${h.ai.cacheHits}, throttled ${h.ai.throttled}`);
  }
  { /* validator + repair julat */
    let v = 0;
    const g: any = syntheticGame();
    g.worldState.economy.crime = 999;
    g.npcs[0].cash = -5;
    if (!validateHseWorld(g).length) v++;
    tickHseYear(g, rngOf(3));
    if (g.worldState.economy.crime > 100) v++;
    push("HSE StateValidator: kesan julat rosak dan baiki semasa tick", v,
      `issues ${(g.hse.validationIssues || []).length}`);
  }
  { /* keputusan NPC deterministik ikut seed */
    let v = 0;
    const run = () => { const g: any = syntheticGame();
      tickHseYear(g, rngOf(123));
      return `${g.hse.minds.a.lastDecision}/${g.hse.minds.b.lastDecision}`; };
    if (run() !== run()) v++;
    push("HSE keputusan NPC: seed sama -> keputusan sama", v, run());
  }
  { /* long-run abstrak 100 tahun + stress 1,000 mind satu tick (diukur) */
    let v = 0;
    const g: any = syntheticGame();
    const t0 = Date.now();
    for (let y = 0; y < 100; y++) {
      g.age = 20 + y; g.worldState.year = y + 1;
      g.worldState.economy.jobOpportunities = 52 + Math.round(Math.sin(y / 7) * 18);
      g.worldState.economy.crime = 40 + Math.round(Math.cos(y / 9) * 16);
      tickHseYear(g, rngOf(1000 + y));
      if (!Number.isFinite(g.hse.aggregate.avgStress)) v++;
    }
    const longMs = Date.now() - t0;
    if (g.hse.events.length > 60 || g.hse.news.length > 24) v++;
    const minds: NpcMind[] = [];
    const rng = rngOf(55);
    for (let i = 0; i < 1000; i++)
      minds.push(deriveMind({ tier: "B", sosial: 30 + (i % 60), ambisi: i % 100,
        pemurah: i % 90, berani: i % 80, rupa: 50, personality: [] }));
    const t1 = Date.now();
    let decided = 0;
    for (const m of minds) { decideNpcAction(m, { age: 30, job: "Guru", kesihatan: 70 }, rng); decided++; }
    const stressMs = Date.now() - t1;
    if (decided !== 1000) v++;
    push("HSE long-run abstrak 100 tahun + stress 1,000 keputusan NPC (bukan 10,000)", v,
      `100 tahun ${longMs}ms, 1,000 keputusan ${stressMs}ms, events cap ${g.hse.events.length}`);
  }
  return tests;
}
