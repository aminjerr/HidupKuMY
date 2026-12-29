/* engine/testSuite.ts — regression tests against the REAL production
   pipeline only. The pipeline functions (newGame, ageUp/year tick,
   advanceMonth, choose, migrateSave, choiceLockReason, clone) are
   injected by App.tsx from the production engine; there is no mock
   simulator and no copied tick logic here. */
import { reconcileSummary, restructureBankruptcy, DEBT_FAMILY_CAP } from "./finance";
import { claimTick, tickIdFor } from "./scheduler";
import { claimArcProgress } from "./storyArcs";
import { registerNpc, lookupNpc, lookupSpouse, lookupChildren } from "./npcRegistry";
import { introduceNpc } from "./npc";
import { SeededRng, nextRandomState } from "./rng";
import { ageSevenContinuityOk, educationStageForAge, narrativeChildhoodEligible } from "./lifeStage";
import { ENGINE_VERSION } from "./migration";
import { runHseTests } from "./hse";
import { runStoryTests } from "./storyEngine";
import { validatePlayerName, shortNameOf, parsePersonNameCore } from "./names";
import { ensureAntagonistState, tickAntagonistYear } from "./antagonist";
import { ensureStorylineState, tickStorylineMonth } from "./storylineGenerator";
import { mulberry32 } from "./rng";

export type EnginePipeline = {
  newGame: (...args: any[]) => any;
  autoNewGame?: (...args: any[]) => any;
  ageUp: (g: any) => any;
  advanceMonth: (g: any) => any;
  choose: (g: any, idx: number) => any;
  migrateSave: (raw: any) => any;
  choiceLockReason: (g: any, c: any) => string | null;
  clone: (g: any) => any;
  storylineEngine?: {
    validateGeneratedLife?: (g: any) => { ok: boolean; reasons: string[] };
    [k: string]: any;
  };
};
export type EngineTestResult = { name: string; violations: number; detail: string };

function resolvePending(p: EnginePipeline, gg: any): any {
  let cur = gg, guard = 0;
  while (cur.pending && guard++ < 24) {
    const freeIdx = cur.pending.choices.findIndex((c: any) =>
      !p.choiceLockReason(cur, c) && !(c.eff.cash && c.eff.cash < 0));
    const idx = freeIdx >= 0 ? freeIdx
      : cur.pending.choices.findIndex((c: any) => !p.choiceLockReason(cur, c));
    if (idx < 0) break;
    cur = p.choose(cur, idx);
  }
  return cur;
}
const businessLedgerCount = (g: any): number => (g.transactions || [])
  .filter((t: any) => t.source === "annual-finance"
    && (/Untung perniagaan/.test(t.label) || t.category === "Perniagaan")).length;

export function runEngineTestSuite(p: EnginePipeline): EngineTestResult[] {
  const tests: EngineTestResult[] = [];
  const push = (name: string, violations: number, detail: string) =>
    tests.push({ name, violations, detail });

  { /* finance reconciliation over multiple years (real ageUp) */
    let v = 0;
    let g = p.newGame("", "Lelaki", "Selangor", "M40", 29);
    g.pending = null; g.eventQueue = []; g.scheduled = [];
    g.job = { title: "Guru", salary: 38400, yearsExp: 2, formal: true };
    g.studying = null; g.cash = 3000; g.stats = { ...g.stats, kesihatan: 90 };
    for (let y = 0; y < 4 && !g.dead; y++) {
      g.pending = null; g.eventQueue = []; g.scheduled = [];
      g = p.ageUp(g);
      const f = g.lastFinanceSummary;
      if (!f || !reconcileSummary(f) || g.cash < 0) v++;
      g = resolvePending(p, g);
    }
    push("Engine 3.5.1 kewangan: ringkasan tahunan reconcile 4 tahun (ageUp sebenar)",
      v, "cashEnd = cashStart + income + loanIn + assetSell − expenses − debtPaid − assetBuy");
  }
  { /* business primary counted once + side business counted once */
    let v = 0;
    for (const mode of ["utama", "sampingan"]) {
      let g = p.newGame("", "Perempuan", "Johor", "M40", 30);
      g.pending = null; g.eventQueue = []; g.scheduled = [];
      g.flags = { ...g.flags, ada_bisnes: true };
      delete g.flags.bisnes_cari_kerja;
      g.studying = null; g.cash = 20000; g.stats = { ...g.stats, kesihatan: 90 };
      g.job = mode === "sampingan"
        ? { title: "Guru", salary: 38400, yearsExp: 3, formal: true } : null;
      const before = businessLedgerCount(g);
      g = p.ageUp(g);
      if (businessLedgerCount(g) - before > 1) v++;
      if (!g.businessState?.lastPostedTick) v++;
      if (g.cash < 0) v++;
    }
    push("Engine 3.5.1 bisnes utama & sampingan dikira tepat sekali setahun",
      v, "tickId guard businessState.lastPostedTick + lejar annual-finance");
  }
  { /* scheduler/storyArc: no double progression, incl. save/load */
    let v = 0;
    const g: any = p.newGame("", "Lelaki", "Perak", "M40", 20);
    const tick = tickIdFor(21, g.birthMonth ?? 0);
    if (!claimTick(g, tick)) v++;
    if (claimTick(g, tick)) v++;
    if (claimArcProgress(g, "arc19", tick) === null) v++;
    if (claimArcProgress(g, "arc19", tick) !== null) v++;
    const loaded = p.migrateSave(JSON.parse(JSON.stringify(g)));
    if (claimTick(loaded, tick)) v++;
    if (claimArcProgress(loaded, "arc19", tick) !== null) v++;
    push("Engine 3.5.1 scheduler/storyArc tiada double progression (tick berulang + save/load)",
      v, `tick ${tick}`);
  }
  { /* age 6 -> 7 -> 8 education + narrative continuity (real pipeline) */
    let v = ageSevenContinuityOk() ? 0 : 1;
    let g = p.newGame("", "Perempuan", "Selangor", "M40", 6);
    g.pending = null; g.stats = { ...g.stats, kesihatan: 100 };
    g = p.ageUp(g);
    if (g.age !== 7) v++;
    if (educationStageForAge(g.age) !== "Sekolah Rendah") v++;
    if (!narrativeChildhoodEligible(g.age)) v++;
    if (!g.dead && !g.pending) v++;
    if (g.pending && !/^(kanak-|kawan-pertama|kematian-)/.test(g.pending.id)) v++;
    g = resolvePending(p, g);
    g.stats = { ...g.stats, kesihatan: 100 };
    g = p.ageUp(g);
    if (g.age !== 8 || educationStageForAge(g.age) !== "Sekolah Rendah") v++;
    push("Engine 3.5.1 umur 6→7→8: Darjah 1 + naratif kanak-kanak tiada jurang",
      v, "lifeStage.ts sumber tunggal pendidikan/naratif");
  }
  { /* NPC registry vs behavior creation/lookup */
    let v = 0;
    const g: any = p.newGame("", "Lelaki", "Kedah", "M40", 30);
    g.npcs = []; g.spouseId = null;
    const spouse: any = { id: "spouse-ujian", name: "Pasangan Ujian",
      relationToPlayer: "Pasangan", alive: true, age: 29, kesihatan: 80, bahagia: 70 };
    registerNpc(g, spouse);
    g.spouseId = spouse.id;
    const kid: any = { id: "anak-ujian", name: "Anak Ujian",
      relationToPlayer: "Anak", alive: true, age: 5, kesihatan: 90, bahagia: 80 };
    introduceNpc(g, kid, "Anak");
    const dup: any = { id: "anak-ujian", name: "Pendua Ujian",
      relationToPlayer: "Kawan lama", alive: true, age: 31, kesihatan: 80, bahagia: 60 };
    registerNpc(g, dup);
    if (lookupSpouse(g)?.id !== "spouse-ujian") v++;
    if (lookupChildren(g).length !== 1) v++;
    if (lookupNpc(g, "anak-ujian")?.name !== "Anak Ujian") v++;
    if (dup.id === "anak-ujian") v++;
    if (new Set(g.npcs.map((n: any) => n.id)).size !== g.npcs.length) v++;
    push("Engine 3.5.1 npcRegistry: daftar/cari pasangan/anak, id unik; npc.ts daftar melalui registry",
      v, `${g.npcs.length} NPC berdaftar`);
  }
  { /* deterministic RNG reproducibility */
    let v = 0;
    const a = new SeededRng(424242), b = new SeededRng(424242);
    for (let i = 0; i < 50; i++) if (a.next() !== b.next()) v++;
    const h1: any = { seed: 777, rngState: 777 };
    const h2: any = { seed: 777, rngState: 777 };
    for (let i = 0; i < 20; i++)
      if (nextRandomState(h1) !== nextRandomState(h2)) v++;
    if (h1.rngState !== h2.rngState) v++;
    /* real pipeline: same lifeId + rngState at age 7 -> same monthly popup */
    const mk = () => {
      const g = p.newGame("", "Perempuan", "Selangor", "M40", 7,
        "Rawak", undefined, "Petaling", { rngSeed: 9911, seed: 9911, rngState: 9911 });
      g.lifeId = "ujian-deterministik"; g.pending = null;
      g.month = g.birthMonth;
      g.stats = { ...g.stats, kesihatan: 100 };
      return p.advanceMonth(g);
    };
    const r1 = mk(), r2 = mk();
    if ((r1.pending?.id || "") !== (r2.pending?.id || "")) v++;
    if (r1.rngState !== r2.rngState) v++;
    push("Engine 3.5.1 RNG deterministik: seed sama → urutan & popup bulanan sama",
      v, "rngState tersimpan dalam save");
  }
  { /* old-save migration fixture */
    let v = 0;
    const old: any = p.clone(p.newGame("", "Perempuan", "Sabah", "B40", 34));
    const npcCount = (old.npcs || []).length;
    const timelineCount = (old.timeline || []).length;
    old.version = "3.0.1";
    delete old.scheduler; delete old.arcProgress; delete old.businessState;
    delete old.rngState; delete old.lifeStage;
    old.cash = -500; old.debtFamily = 99999; old.ptptn = -10;
    old.flags = { ...old.flags, ada_bisnes: true };
    old.medan_tidak_dikenali = { kekal: true };
    const g = p.migrateSave(JSON.parse(JSON.stringify(old)));
    if (g.engineVersion !== ENGINE_VERSION) v++;
    if (g.cash < 0 || g.debtFamily !== 99999 || g.ptptn < 0) v++;
    if (!g.scheduler?.lastProcessedTick || !g.arcProgress || !g.businessState) v++;
    if (!Number.isFinite(g.rngState) || !g.lifeStage) v++;
    if (!g.medan_tidak_dikenali?.kekal) v++;
    if ((g.npcs || []).length < Math.min(npcCount, 1)) v++;
    if ((g.timeline || []).length < Math.min(timelineCount, 1)) v++;
    if (!g.flags.ada_bisnes) v++;
    push("Engine 3.5.1 migrasi save lama: field engine diisi, baki dibaiki, data kekal",
      v, `versi ${g.version}`);
  }
  { /* choice cash effect recorded once (real choose) */
    let v = 0;
    const g: any = p.newGame("", "Lelaki", "Melaka", "M40", 30);
    g.cash = 1000; g.transactions = [];
    g.pending = { id: "ujian-pilihan-tunai", category: "Ujian",
      title: "Pilihan Tunai", text: "Ujian lejar pilihan.",
      choices: [{ label: "Terima RM500", outcome: "Duit masuk.", eff: { cash: 500 } },
        { label: "Tolak", outcome: "Tiada apa-apa.", eff: {} }] };
    const after = p.choose(g, 0);
    const entries = (after.transactions || [])
      .filter((t: any) => t.source === "choice" && t.amount === 500);
    if (after.cash !== 1500) v++;
    if (entries.length !== 1) v++;
    push("Engine 3.5.1 kesan tunai pilihan direkod tepat sekali dalam lejar",
      v, `tunai ${after.cash}, entri choice ${entries.length}`);
  }
  { /* debt/bankruptcy path never creates negative cash */
    let v = 0;
    const direct: any = { age: 35, cash: 0, debtFamily: DEBT_FAMILY_CAP,
      ptptn: 0, transactions: [] };
    restructureBankruptcy(direct);
    if (direct.cash < 0 || direct.debtFamily !== Math.round(DEBT_FAMILY_CAP / 2)) v++;
    let g = p.newGame("", "Lelaki", "Kelantan", "B40", 35);
    g.pending = null; g.eventQueue = []; g.scheduled = [];
    g.job = null; g.studying = null; g.cash = 0;
    g.debtFamily = DEBT_FAMILY_CAP; delete g.flags.bankrap;
    g.stats = { ...g.stats, kesihatan: 90 };
    g = p.ageUp(g);
    if (g.cash < 0 || g.debtFamily > DEBT_FAMILY_CAP) v++;
    push("Engine 3.5.1 hutang/bankrap: tunai tidak sesekali negatif",
      v, `tunai ${g.cash}, hutang keluarga ${g.debtFamily}`);
  }
  { /* 3.4.16 Batch E seeded RNG: seed sama + pilihan sama =
       urutan sama; seed berbeza berbeza; migration lama stabil;
       reload tidak reset; snapshot undo pulihkan rngState */
    let v = 0;
    const mk = (seed: number) => {
      /* holder sesi cipta watak berseed tetap: kandungan hidup pun
         deterministik, bukan set rngState selepas hidup dijana */
      const g = p.newGame("", "Perempuan", "Selangor", "M40", 7,
        "Rawak", undefined, "Petaling",
        { rngSeed: seed, seed, rngState: seed });
      g.pending = null;
      g.month = g.birthMonth;
      g.stats = { ...g.stats, kesihatan: 100 };
      return g;
    };
    const seq = (seed: number) => {
      let g = mk(seed); const out: string[] = [];
      for (let i = 0; i < 6 && !g.dead; i++) {
        g = g.pending ? p.choose(g, 0) : p.advanceMonth(g);
        out.push(`${g.pending?.id || "-"}:${g.rngState}`);
      }
      return out.join(",");
    };
    if (seq(9911) !== seq(9911)) v++;
    if (seq(9911) === seq(424242)) v++;
    /* reload: serialize + migrate preserve tepat */
    const before = mk(777001);
    const reloaded = p.migrateSave(JSON.parse(JSON.stringify(before)));
    if (reloaded.rngSeed !== 777001 || reloaded.rngState !== before.rngState) v++;
    /* migration save lama tanpa rngSeed/rngState/seed: stabil */
    const old: any = JSON.parse(JSON.stringify(before));
    delete old.rngSeed; delete old.rngState; delete old.seed;
    const m1 = p.migrateSave(JSON.parse(JSON.stringify(old)));
    const m2 = p.migrateSave(JSON.parse(JSON.stringify(old)));
    if (!Number.isInteger(m1.rngSeed) || m1.rngSeed <= 0) v++;
    if (m1.rngSeed !== m2.rngSeed || m1.rngState !== m2.rngState) v++;
    /* rngState rosak dibaiki deterministik, yang sah kekal */
    const broken: any = JSON.parse(JSON.stringify(before));
    broken.rngState = Number.NaN;
    const fixed = p.migrateSave(broken);
    if (fixed.rngSeed !== 777001 || fixed.rngState !== 777001) v++;
    /* undo snapshot: pilihan sama selepas pulih = outcome sama */
    let g0 = mk(31337);
    g0 = p.advanceMonth(g0);
    if (g0.pending) {
      const snap = p.clone(g0);
      const first = p.choose(g0, 0);
      const restored = p.clone(snap);
      if (restored.rngSeed !== snap.rngSeed
        || restored.rngState !== snap.rngState) v++;
      const second = p.choose(restored, 0);
      if (first.rngState !== second.rngState) v++;
      if ((first.pending?.id || "") !== (second.pending?.id || "")) v++;
    }
    push("3.4.16 Batch E seeded RNG: urutan sama/berbeza, migration stabil, reload & undo pulihkan rngState",
      v, "pipeline sebenar advanceMonth/choose/migrateSave/clone");
  }
  /* HSE v1.0: EventBus/causal/AI fallback/validator/keputusan NPC/
     long-run abstrak — modul sebenar engine/hse.ts */
  for (const t of runHseTests()) push(t.name, t.violations, t.detail);
  /* Advanced Story Engine: continuity, sejarah, umur/hubungan,
     duplicate/similarity, branching, unresolved, NPC-driven dan
     long-term coherence merentas 12 seed — modul sebenar. */
  for (const t of runStoryTests()) push(t.name, t.violations, t.detail);
  { /* Name Engine & save/load family preservation on real pipeline */
    let v = 0;
    const sampleNames = [
      { asal: "Melayu", manual: "Siti Nurhaliza", expectedShort: "Siti" },
      { asal: "Cina", manual: "Tan Wei Ming", expectedShort: "Wei Ming" },
      { asal: "Cina", manual: "David Tan", expectedShort: "David" },
      { asal: "India", manual: "Priya a/p Rajan", expectedShort: "Priya" },
      { asal: "Sabah", manual: "Dayang Nurul", expectedShort: "Dayang" },
      { asal: "Cina", manual: "Abdul Rahman bin Boon Huat", expectedShort: "Abdul Rahman" },
    ];
    for (const s of sampleNames) {
      const check = validatePlayerName(s.manual);
      if (!check.valid || check.normalized !== s.manual) v++;
      const g = p.newGame(s.manual, "Perempuan", "Selangor", "M40", 25,
        s.asal, undefined, "Petaling", { rngSeed: 551122, seed: 551122, rngState: 551122 });
      const snap = JSON.parse(JSON.stringify(g));
      if (snap.name !== s.manual) v++;
      if (shortNameOf(snap.name, s.asal) !== s.expectedShort) v++;
      const loaded = p.migrateSave(JSON.parse(JSON.stringify(snap)));
      if (loaded.name !== snap.name) v++;
      if (loaded.nameShort !== snap.nameShort) v++;
      if (loaded.mother?.name !== snap.mother?.name) v++;
      if (loaded.father?.name !== snap.father?.name) v++;
      if (loaded.friend?.name !== snap.friend?.name) v++;
      if ((loaded.npcs || []).length !== (snap.npcs || []).length) v++;
      for (const origNpc of snap.npcs || []) {
        const after = (loaded.npcs || []).find((n: any) => n.id === origNpc.id);
        if (!after || after.name !== origNpc.name) v++;
      }
      if (loaded.rngSeed !== snap.rngSeed || loaded.rngState !== snap.rngState) v++;
    }
    /* legacy save missing nameShort backfills safely without altering stored names */
    const legacy = JSON.parse(JSON.stringify(
      p.newGame("Tan Wei Ming", "Lelaki", "Pulau Pinang", "M40", 30,
        "Cina", undefined, "George Town", { rngSeed: 884422, seed: 884422, rngState: 884422 })
    ));
    legacy.version = "3.0.1";
    delete legacy.nameShort;
    const origMother = legacy.mother.name, origFather = legacy.father.name;
    const migrated = p.migrateSave(legacy);
    if (migrated.name !== "Tan Wei Ming" || migrated.nameShort !== "Wei Ming") v++;
    if (migrated.mother.name !== origMother || migrated.father.name !== origFather) v++;
    const parsedChinese = parsePersonNameCore("Ng Jia Hui");
    if (parsedChinese.surname !== "Ng" || parsedChinese.given !== "Jia Hui") v++;
    push("Name Engine: pengekalan rekod keluarga, nama manual, nameShort & RNG merentas save/load",
      v, `${sampleNames.length} kes manual + migrasi save lama`);
  }
  { /* Antagonist Engine: legacy migration, idempotent tick, NPC preservation */
    let v = 0;
    const g = p.newGame("Ahmad bin Ali", "Lelaki", "Selangor", "M40", 24,
      "Melayu", undefined, "Shah Alam", { rngSeed: 314159, seed: 314159, rngState: 314159 });
    const legacy = JSON.parse(JSON.stringify(g));
    delete legacy.antagonist;
    const origNpcNames = (legacy.npcs || []).map((n: any) => `${n.id}:${n.name}`);
    const migrated = p.migrateSave(legacy);
    if (!migrated.antagonist || migrated.antagonist.version !== 1) v++;
    const afterNpcNames = (migrated.npcs || []).map((n: any) => `${n.id}:${n.name}`);
    if (JSON.stringify(origNpcNames) !== JSON.stringify(afterNpcNames)) v++;
    /* Tick idempotence: calling twice at same age skips second run */
    const state = ensureAntagonistState(migrated);
    const first = tickAntagonistYear(migrated, mulberry32(12345));
    const eventsAfterFirst = state.events.length;
    const second = tickAntagonistYear(migrated, mulberry32(12345));
    if (first.skipped || !second.skipped) v++;
    if (state.events.length !== eventsAfterFirst) v++;
    push("Antagonist Engine: migrasi save lama, pemeliharaan NPC & tick idempotent",
      v, `events=${eventsAfterFirst}, secondSkipped=${second.skipped}`);
  }
  { /* Storyline Generator v2: autoNewGame, 5-axis validation, recovery, save/load, 3-layer Story Engine */
    let v = 0;
    const gA = p.newGame("", "Perempuan", "Selangor", "M40", 16,
      "Rawak", undefined, "Petaling", { rngSeed: 112233, seed: 112233, rngState: 112233 });
    const gB = p.newGame("", "Perempuan", "Selangor", "M40", 16,
      "Rawak", undefined, "Petaling", { rngSeed: 112233, seed: 112233, rngState: 112233 });
    if (!gA.storyline?.generated || !gA.storyline?.lifeBackground) v++;
    if (gA.storyline?.signature !== gB.storyline?.signature) v++;
    /* Reload MUST preserve exact storyline without regenerating */
    const reloaded = p.migrateSave(JSON.parse(JSON.stringify(gA)));
    if (reloaded.storyline?.signature !== gA.storyline?.signature) v++;
    if (reloaded.storyline?.worldSeed !== gA.storyline?.worldSeed) v++;
    /* Legacy save without storyline gets non-regenerating marker */
    const legacy = JSON.parse(JSON.stringify(gA));
    delete legacy.storyline;
    const migrated = p.migrateSave(legacy);
    if (ensureStorylineState(migrated)?.generated !== false) v++;
    /* Monthly tick idempotence + 3-layer narrative sync */
    const first = tickStorylineMonth(reloaded);
    const second = tickStorylineMonth(reloaded);
    if (first.skipped || !second.skipped) v++;
    if (p.autoNewGame) {
      const autoG = p.autoNewGame(undefined, { rngSeed: 998877, seed: 998877, rngState: 998877 });
      if (!autoG.storyline?.generated || !autoG.storyline?.autoStarted) v++;
      if (!p.storylineEngine?.validateGeneratedLife?.(autoG)?.ok) v++;
    }
    push("Storyline Generator v2: autoNewGame, 5-paksi serasi, save/load & tick bulanan idempotent",
      v, `sig=${gA.storyline?.signature}, secondSkipped=${second.skipped}`);
  }
  return tests;
}
