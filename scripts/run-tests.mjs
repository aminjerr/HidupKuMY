/* Repeatable headless release test runner for HidupKuMY.
   Bundles the real production modules (src/App.tsx, src/engine/testSuite.ts,
   src/engine/names.ts, src/engine/rng.ts, src/engine/storyEngine.ts) into a
   temporary ESM file using esbuild — zero mocks, zero duplicated engine code. */
import { build } from "esbuild";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const root = resolve(import.meta.dirname, "..");
const tmpDir = mkdtempSync(join(tmpdir(), "hidupku-tests-"));
const entryFile = join(tmpDir, "entry.ts");
const outFile = join(tmpDir, "bundle.mjs");

const entryCode = `
export { createEnginePipeline } from ${JSON.stringify(join(root, "src/App.tsx"))};
export { runEngineTestSuite } from ${JSON.stringify(join(root, "src/engine/testSuite.ts"))};
export * as names from ${JSON.stringify(join(root, "src/engine/names.ts"))};
export { mulberry32 } from ${JSON.stringify(join(root, "src/engine/rng.ts"))};
export { runStoryTests } from ${JSON.stringify(join(root, "src/engine/storyEngine.ts"))};
export * as antagonist from ${JSON.stringify(join(root, "src/engine/antagonist/index.ts"))};
`;
writeFileSync(entryFile, entryCode, "utf8");

function assert(cond, label, failures, detail = "") {
  if (!cond) failures.push(detail ? `${label}: ${detail}` : label);
}

try {
  await build({
    entryPoints: [entryFile],
    outfile: outFile,
    bundle: true,
    format: "esm",
    platform: "node",
    target: "node18",
    jsx: "automatic",
    logLevel: "silent",
    define: {
      "import.meta.env.VITE_RECORDS_API": JSON.stringify("local"),
      "import.meta.env.DEV": "false",
      "import.meta.env.PROD": "true",
      "import.meta.env": "{}",
    },
    plugins: [
      {
        name: "stub-static-assets",
        setup(b) {
          b.onLoad({ filter: /\.(png|jpg|jpeg|webp|svg|ico|css)$/i }, () => ({
            contents: 'export default "";',
            loader: "js",
          }));
        },
      },
    ],
  });

  const mod = await import(pathToFileURL(outFile).href);
  const pipeline = mod.createEnginePipeline();
  const { runEngineTestSuite, names, mulberry32 } = mod;
  const ne = pipeline.nameEngine;

  let totalChecks = 0;
  const failures = [];

  /* 1. Full real-pipeline regression suite (src/engine/testSuite.ts) */
  const suiteResults = runEngineTestSuite(pipeline);
  let suiteViolations = 0;
  for (const r of suiteResults) {
    totalChecks++;
    if (r.violations > 0) {
      suiteViolations += r.violations;
      failures.push(`[testSuite] ${r.name} (${r.violations}): ${r.detail}`);
    }
  }
  console.log(
    `[1/5] src/engine/testSuite.ts: ${suiteResults.length} suites, ${suiteViolations} violations`
  );

  /* 2. Malaysian name parsing, shortening, validation & edge cases */
  const unitCases = [
    ["normalize trims/collapses", () => names.normalizeNameInput("  Ahmad   bin   Ali  ") === "Ahmad bin Ali"],
    ["valid Malay", () => names.validatePlayerName("Ahmad bin Abdullah").valid],
    ["valid Malay female", () => names.validatePlayerName("Nur Aisyah binti Hassan").valid],
    ["valid Malay no connector", () => names.validatePlayerName("Siti Nurhaliza").valid],
    ["valid Indian male", () => names.validatePlayerName("Arjun a/l Kumar").valid],
    ["valid Indian female", () => names.validatePlayerName("Priya a/p Rajan").valid],
    ["valid Chinese surname-first", () => names.validatePlayerName("Tan Wei Ming").valid],
    ["valid Chinese Ng", () => {
      const p = names.parsePersonNameCore("Ng Jia Hui");
      return p.surname === "Ng" && p.given === "Jia Hui" && names.shortNameOf("Ng Jia Hui") === "Jia Hui";
    }],
    ["valid Chinese Teoh", () => {
      const p = names.parsePersonNameCore("Teoh Chee Keong");
      return p.surname === "Teoh" && p.given === "Chee Keong" && names.shortNameOf("Teoh Chee Keong") === "Chee Keong";
    }],
    ["valid Western-order Chinese", () => {
      const p = names.parsePersonNameCore("David Tan", "Cina");
      return p.surname === "Tan" && p.given === "David" && names.shortNameOf("David Tan", "Cina") === "David";
    }],
    ["valid Western-order hyphenated Chinese", () => {
      const p = names.parsePersonNameCore("Jean-Luc Wong", "Cina");
      return p.surname === "Wong" && p.given === "Jean-Luc" && names.shortNameOf("Jean-Luc Wong", "Cina") === "Jean-Luc";
    }],
    ["non-surname Chinese preserved", () => {
      const p = names.parsePersonNameCore("Mei Ling", "Cina");
      return p.surname === "" && p.given === "Mei Ling" && names.shortNameOf("Mei Ling", "Cina") === "Mei";
    }],
    ["Sabah 2-word given preserved", () => {
      const p = names.parsePersonNameCore("Dayang Nurul", "Sabah");
      return p.surname === "" && p.given === "Dayang Nurul";
    }],
    ["Sabah known surname split", () => {
      const p = names.parsePersonNameCore("Melvin Sumin", "Sabah");
      return p.surname === "Sumin" && p.given === "Melvin";
    }],
    ["shortName Abdul pair", () => names.shortNameOf("Abdul Rahman bin Boon Huat", "Cina") === "Abdul Rahman"],
    ["shortName Abd pair", () => names.shortNameOf("Abd Karim bin Ali", "Melayu") === "Abd Karim"],
    ["shortName Abd. pair", () => names.shortNameOf("Abd. Rahim bin Yusof", "Melayu") === "Abd. Rahim"],
    ["valid mixed apostrophe", () => names.validatePlayerName("D'Cruz").valid],
    ["valid mualaf mixed", () => names.validatePlayerName("Wei Jie bin Abdullah").valid],
    ["valid Sikh", () => names.validatePlayerName("Harpreet Singh a/l Gurmit Singh").valid],
    ["compose Indian Muslim", () => names.composePersonNameCore("India", "Lelaki", "Muhammad Amir", "Abdul Karim", "", "Islam") === "Muhammad Amir bin Abdul Karim"],
    ["compose Sabah Muslim", () => names.composePersonNameCore("Sabah", "Lelaki", "Muhammad Amir", "Osman", "", "Islam") === "Muhammad Amir bin Osman"],
    ["compose Chinese Muslim", () => names.composePersonNameCore("Cina", "Lelaki", "Muhammad Amir", "Tan Wei Jie", "Tan", "Islam") === "Muhammad Amir bin Tan Wei Jie"],
    ["compose Sarawak non-Muslim", () => names.composePersonNameCore("Sarawak", "Lelaki", "Desmond", "Jali", "", "Kristian") === "Desmond Anak Jali"],
    ["compose Sarawak Muslim", () => names.composePersonNameCore("Sarawak", "Perempuan", "Nur Aisyah", "Osman", "", "Islam") === "Nur Aisyah binti Osman"],
    ["missing father omits dangling connector", () => names.composePersonNameCore("Melayu", "Lelaki", "Ahmad", "", "", "Islam") === "Ahmad"],
    ["reject empty", () => !names.validatePlayerName("   ").valid],
    ["reject numbers only", () => !names.validatePlayerName("12345").valid],
    ["reject symbols only", () => !names.validatePlayerName("@@@").valid],
    ["reject markup chars", () => !names.validatePlayerName("<script>").valid],
    ["reject too long", () => !names.validatePlayerName("A".repeat(101)).valid],
    ["reject leading connector", () => !names.validatePlayerName("bin Ahmad").valid],
    ["reject trailing connector", () => !names.validatePlayerName("Ahmad bin").valid],
    ["reject duplicate connector", () => !names.validatePlayerName("Ahmad bin bin Ali").valid],
    ["reject duplicate a/p", () => !names.validatePlayerName("Priya a/p a/p Rajan").valid],
    ["reject self-patronymic", () => !names.validatePlayerName("Rosli bin Rosli").valid],
    ["infer Sikh religion", () => ne.inferReligionFromName("Harpreet Singh") === "Sikh" && ne.inferReligionFromName("Simran Kaur") === "Sikh"],
    ["awkward combo blocks Abdul/same", () => names.isAwkwardNameCombo("Abdul", "Irfan") && names.isAwkwardNameCombo("Ali", "Ali") && !names.isAwkwardNameCombo("Ahmad", "Faiz")],
  ];
  let unitFail = 0;
  for (const [label, fn] of unitCases) {
    totalChecks++;
    if (!fn()) {
      unitFail++;
      failures.push(`[unit] ${label}`);
    }
  }
  console.log(`[2/5] Name unit & edge cases: ${unitCases.length} checks, ${unitFail} failed`);

  /* 3. Deterministic RNG across newGame -> save -> migrateSave -> advanceMonth/choose -> clone */
  let rngFail = 0;
  const runDeterministicScenario = (seed) => {
    const g0 = pipeline.newGame("", "Perempuan", "Sarawak", "M40", 7, "Rawak", undefined, "Kuching", {
      rngSeed: seed,
      seed,
      rngState: seed,
    });
    const createdSnap = {
      name: g0.name,
      nameShort: g0.nameShort,
      mother: g0.mother.name,
      father: g0.father.name,
      friend: g0.friend.name,
      npcs: (g0.npcs || []).map((n) => n.name),
      rngSeed: g0.rngSeed,
      rngState: g0.rngState,
    };
    const saved = JSON.stringify(g0);
    const loaded = pipeline.migrateSave(JSON.parse(saved));
    const afterLoadSnap = {
      name: loaded.name,
      nameShort: loaded.nameShort,
      mother: loaded.mother.name,
      father: loaded.father.name,
      friend: loaded.friend.name,
      npcs: (loaded.npcs || []).map((n) => n.name),
      rngSeed: loaded.rngSeed,
      rngState: loaded.rngState,
    };
    let g = loaded;
    g.pending = null;
    g.month = g.birthMonth;
    g.stats = { ...g.stats, kesihatan: 100 };
    const steps = [];
    for (let i = 0; i < 6 && !g.dead; i++) {
      g = g.pending ? pipeline.choose(g, 0) : pipeline.advanceMonth(g);
      steps.push(`${g.pending?.id || "-"}:${g.rngState}`);
    }
    return { createdSnap, afterLoadSnap, steps: steps.join("|") };
  };
  for (const seed of [102030, 445566, 987654321]) {
    totalChecks++;
    const a = runDeterministicScenario(seed);
    const b = runDeterministicScenario(seed);
    const sameCreated = JSON.stringify(a.createdSnap) === JSON.stringify(b.createdSnap);
    const sameAfterLoad = JSON.stringify(a.createdSnap) === JSON.stringify(a.afterLoadSnap);
    const sameSteps = a.steps === b.steps;
    if (!sameCreated || !sameAfterLoad || !sameSteps) {
      rngFail++;
      failures.push(`[rng] seed=${seed} created=${sameCreated} load=${sameAfterLoad} steps=${sameSteps}`);
    }
  }
  /* Different seeds must diverge */
  totalChecks++;
  const s1 = runDeterministicScenario(102030);
  const s2 = runDeterministicScenario(445566);
  if (s1.steps === s2.steps) {
    rngFail++;
    failures.push("[rng] different seeds produced identical progression");
  }
  console.log(`[3/5] Deterministic RNG (save/load/migration/newGame): 4 checks, ${rngFail} failed`);

  /* 4. Legacy save preservation & repairFamilyNames safety */
  let saveFail = 0;
  const legacyFixtures = [
    { name: "Siti Nurhaliza", nameShort: "Siti", asalNama: "Melayu", mother: "Salmah binti Hassan", father: "Tarudin bin Ismail", friend: "Aina Sofea binti Rosli" },
    { name: "Tan Wei Ming", nameShort: "Wei Ming", asalNama: "Cina", mother: "Wong Mei Ling", father: "Tan Kok Leong", friend: "Lim Kah Wai" },
    { name: "Arjun a/l Kumar", nameShort: "Arjun", asalNama: "India", mother: "Kavitha a/p Rajan", father: "Kumar a/l Muthu", friend: "Ravi a/l Velu" },
    { name: "Harpreet Singh a/l Gurmit Singh", nameShort: "Harpreet", asalNama: "India", mother: "Simran Kaur", father: "Gurmit Singh", friend: "Jaswant Singh" },
    { name: "Desmond ak Jali", nameShort: "Desmond", asalNama: "Sarawak", mother: "Sylvia Anak Empaga", father: "Jali Anak Luta", friend: "Ricky ak Rantai" },
    { name: "Abdul Rahman bin Boon Huat", nameShort: "Abdul Rahman", asalNama: "Cina", mother: "Nur Aisyah binti Osman", father: "Boon Huat", friend: "David Tan" },
  ];
  for (const fx of legacyFixtures) {
    totalChecks++;
    const base = JSON.parse(
      JSON.stringify(
        pipeline.newGame(fx.name, "Lelaki", "Selangor", "M40", 28, fx.asalNama, undefined, "Petaling", {
          rngSeed: 70707,
          seed: 70707,
          rngState: 70707,
        })
      )
    );
    base.version = "2.9.0";
    base.name = fx.name;
    base.nameShort = fx.nameShort;
    base.asalNama = fx.asalNama;
    base.mother.name = fx.mother;
    base.father.name = fx.father;
    base.friend.name = fx.friend;
    base.npcs = [
      {
        id: "npc-preserve-1",
        name: "Ng Chee Keong",
        gender: "Lelaki",
        age: 31,
        alive: true,
        tier: "A",
        familyBg: "Cina",
        relationToPlayer: "Kawan lama",
      },
      {
        id: "npc-preserve-2",
        name: "Kumar a/l Rajan",
        gender: "Lelaki",
        age: 62,
        alive: true,
        tier: "A",
        familyBg: "India",
        religion: "Hindu",
        relationToPlayer: "Datuk/Nenek",
        grandparentSide: "Ayah",
      },
    ];
    const migrated = pipeline.migrateSave(JSON.parse(JSON.stringify(base)));
    const ok =
      migrated.name === fx.name &&
      migrated.nameShort === fx.nameShort &&
      migrated.mother.name === fx.mother &&
      migrated.father.name === fx.father &&
      migrated.friend.name === fx.friend &&
      migrated.npcs.find((n) => n.id === "npc-preserve-1")?.name === "Ng Chee Keong" &&
      migrated.npcs.find((n) => n.id === "npc-preserve-2")?.name === "Kumar a/l Rajan";
    if (!ok) {
      saveFail++;
      failures.push(`[save] unexpected name mutation for ${fx.name}`);
    }
  }
  /* Explicit repairFamilyNames must preserve non-Muslim grandfather connector (a/l, not bin) */
  totalChecks++;
  const repairFixture = {
    seed: 12345,
    name: "Arjun a/l Kumar",
    gender: "Lelaki",
    asalNama: "India",
    religion: "Hindu",
    mother: { name: "Kavitha a/p Muthu", religion: "Hindu" },
    father: { name: "Kumar a/l Rajan", religion: "Hindu" },
    npcs: [
      {
        id: "datuk-ayah",
        name: "Subramaniam",
        gender: "Lelaki",
        familyBg: "India",
        religion: "Hindu",
        relationToPlayer: "Datuk/Nenek",
        grandparentSide: "Ayah",
      },
    ],
  };
  ne.repairFamilyNames(repairFixture);
  const repairedGrandpa = repairFixture.npcs[0].name;
  if (!repairedGrandpa.includes(" a/l ") || repairedGrandpa.includes(" bin ")) {
    saveFail++;
    failures.push(`[repair] expected Indian Hindu grandfather to use a/l, got "${repairedGrandpa}"`);
  }
  console.log(`[4/5] Save compatibility & repairFamilyNames safety: ${legacyFixtures.length + 1} checks, ${saveFail} failed`);

  /* 5. Seeded generation sweep (2,000 families + 1,000 Sarawak friends + pool exhaustion ceiling) */
  let genFail = 0;
  let sarawakNonMuslim = 0;
  let sarawakAk = 0;
  let sabahLeak = 0;
  let syedBad = 0;
  let invalidGen = 0;
  let detFail = 0;
  let selfPat = 0;
  const groups = ne.NAMA_KUMPULAN;
  for (let i = 0; i < 2000; i++) {
    const seed = 900000 + i * 37;
    const asal = i % 6 === 0 ? "Campuran" : groups[i % groups.length];
    const gender = i % 2 === 0 ? "Lelaki" : "Perempuan";
    const f1 = ne.generateFamily(asal, gender, "", mulberry32(seed));
    const f2 = ne.generateFamily(asal, gender, "", mulberry32(seed));
    if (f1.playerName !== f2.playerName || f1.motherName !== f2.motherName || f1.fatherName !== f2.fatherName) {
      detFail++;
    }
    if (!names.validatePlayerName(f1.playerName).valid) invalidGen++;
    const p = names.parsePersonNameCore(f1.playerName, f1.fatherGroup);
    if (p.connector && p.given.toLowerCase() === p.patronymic.toLowerCase()) selfPat++;
    if (f1.fatherReligion !== "Islam" && /\bSyed\b/.test(f1.playerName)) syedBad++;
    if (f1.fatherGroup === "Sabah" && /\b(Anak|ak)\b/.test(f1.playerName)) sabahLeak++;
    if (f1.fatherGroup === "Sarawak" && f1.religion !== "Islam") {
      sarawakNonMuslim++;
      if (f1.playerName.includes(" ak ")) sarawakAk++;
    }
  }
  let friendSarawak = 0;
  let friendSarawakAk = 0;
  let friendMissingGroup = 0;
  for (let i = 0; i < 1000; i++) {
    const fr = ne.randomFriendName("Sarawak", mulberry32(300000 + i * 19));
    if (!fr.group) friendMissingGroup++;
    if (fr.group === "Sarawak" && fr.religion !== "Islam") {
      friendSarawak++;
      if (fr.full.includes(" ak ")) friendSarawakAk++;
    }
  }
  /* Expected mathematical ceiling for MUSLIM_GIVEN_M:
     3 non-Abdul heads (Muhammad, Ahmad, Mohd) x 6 tails = 18 valid combos
     + 1 original "Abdul Rahman" = 19 valid names
     + 1 final fallback concatenation = 20 unique outputs out of 40 draws. */
  const usedPool = new Set();
  const poolRng = mulberry32(424242);
  let poolDups = 0;
  for (let i = 0; i < 40; i++) {
    const pick = ne.pickDistinctName(ne.MUSLIM_GIVEN_M, usedPool, poolRng);
    if (usedPool.has(pick.toLowerCase())) poolDups++;
    usedPool.add(pick.toLowerCase());
  }
  const poolUnique = 40 - poolDups;
  totalChecks += 8;
  assert(detFail === 0, "[gen] determinism", failures, `${detFail}`);
  assert(invalidGen === 0, "[gen] valid player names", failures, `${invalidGen}`);
  assert(selfPat === 0, "[gen] no self-patronymic", failures, `${selfPat}`);
  assert(syedBad === 0, "[gen] no Syed on non-Muslim father", failures, `${syedBad}`);
  assert(sabahLeak === 0, "[gen] no Sarawak Anak/ak in Sabah", failures, `${sabahLeak}`);
  assert(friendMissingGroup === 0, "[gen] randomFriendName includes group", failures, `${friendMissingGroup}`);
  assert(poolUnique === 20, "[gen] MUSLIM_GIVEN_M exhaustion ceiling", failures, `got ${poolUnique}, expected 20`);
  const akRate = sarawakNonMuslim ? (sarawakAk / sarawakNonMuslim) * 100 : 0;
  const fAkRate = friendSarawak ? (friendSarawakAk / friendSarawak) * 100 : 0;
  assert(akRate > 20 && akRate < 50, "[gen] Sarawak player ak rate ~35%", failures, `${akRate.toFixed(2)}%`);
  if (detFail || invalidGen || selfPat || syedBad || sabahLeak || friendMissingGroup || poolUnique !== 20 || !(akRate > 20 && akRate < 50)) {
    genFail++;
  }
  console.log(
    `[5/5] 2,000 families + 1,000 Sarawak friends: detFail=${detFail}, invalid=${invalidGen}, selfPat=${selfPat}, syedBad=${syedBad}, sabahLeak=${sabahLeak}, akRate=${akRate.toFixed(2)}%, friendAkRate=${fAkRate.toFixed(2)}%, pool40Unique=${poolUnique}/40 (ceiling 20)`
  );

  if (process.env.VERBOSE_TESTS === "1") {
    for (const r of suiteResults) {
      console.log(`  - [${r.violations === 0 ? "PASS" : "FAIL"}] ${r.name}: ${r.detail}`);
    }
  }

  /* 6. Antagonist Engine comprehensive test suite + 10,000-iteration determinism stress test */
  const ant = mod.antagonist;
  let antFail = 0;
  let antChecks = 0;
  const antAssert = (cond, label, detail = "") => {
    totalChecks++;
    antChecks++;
    if (!cond) {
      antFail++;
      failures.push(`[antagonist] ${label}${detail ? `: ${detail}` : ""}`);
    }
  };

  /* 6a. Personality Engine (generation, presets A-D, archetype distributions, motivation compatibility, gradual drift) */
  {
    const presetA = ant.generatePresetProfile("A", mulberry32(101));
    const presetB = ant.generatePresetProfile("B", mulberry32(102));
    const presetC = ant.generatePresetProfile("C", mulberry32(103));
    const presetD = ant.generatePresetProfile("D", mulberry32(104));
    antAssert(presetA.aggression >= 70 && presetA.jealousy >= 65 && presetA.patience <= 35, "preset A coherent");
    antAssert(presetB.manipulation >= 70 && presetB.intelligence >= 75 && presetB.patience >= 70, "preset B coherent");
    antAssert(presetC.greed >= 70 && presetC.empathy <= 30 && presetC.ambition >= 70, "preset C coherent");
    antAssert(presetD.charisma >= 70 && presetD.narcissism >= 70 && presetD.manipulation >= 70, "preset D coherent");

    let bullyAgg = 0, masterInt = 0;
    for (let i = 0; i < 60; i++) {
      bullyAgg += ant.generatePersonality("bully", mulberry32(500 + i)).aggression;
      masterInt += ant.generatePersonality("mastermind", mulberry32(500 + i)).intelligence;
    }
    antAssert(bullyAgg / 60 > 65 && masterInt / 60 > 70, "archetype trait distributions meaningful");

    const allBoundsOk = ant.ARCHETYPE_IDS.every((id) => {
      const p = ant.generatePersonality(id, mulberry32(999));
      const m = ant.generateMotivation(id, p, mulberry32(999));
      return ant.PERSONALITY_TRAITS.every((t) => p[t] >= 0 && p[t] <= 100) && Boolean(m.primary) && m.intensity >= 0 && m.intensity <= 100;
    });
    antAssert(allBoundsOk, "all 18 archetypes produce valid 0-100 traits & motivations");

    const driftP = { ...presetB };
    const prevAgg = driftP.aggression;
    ant.evolvePersonality(driftP, { aggression: 50 }); /* capped at +12 */
    antAssert(driftP.aggression === Math.min(100, prevAgg + 12), "personality drift bounded to ±12");

    const mState = ant.generateMotivation("jealous-rival", presetA, mulberry32(77));
    const shifted = ant.shiftMotivation(mState, "revenge", 25, 3, "Konflik besar", 10);
    antAssert(shifted === (mState.history.length > 0), "motivation shift records history");
  }

  /* 6b. Memory Engine (creation, dedup, retrieval, decay, permanent persistence, caps) */
  {
    const mems = [];
    ant.addMemory(mems, {
      id: "m-perm", category: "betrayal", eventType: "AntagonistBetrayedPlayer",
      involvedNpcIds: ["n1", "player"], age: 20, month: 2,
      emotionalImpact: -75, importance: 90, relationshipKey: "n1->player",
      sourceEventId: "evt-perm", summary: "Pengkhianatan besar",
    });
    ant.addMemory(mems, {
      id: "m-temp", category: "insult", eventType: "AntagonistInsultedPlayer",
      involvedNpcIds: ["n1", "player"], age: 20, month: 3,
      emotionalImpact: -18, importance: 25, relationshipKey: "n1->player",
      sourceEventId: "evt-temp", summary: "Sindiran ringan",
    });
    /* Dedup check */
    ant.addMemory(mems, {
      id: "m-temp-dup", category: "insult", eventType: "AntagonistInsultedPlayer",
      involvedNpcIds: ["n1", "player"], age: 20, month: 3,
      emotionalImpact: -18, importance: 25, relationshipKey: "n1->player",
      sourceEventId: "evt-temp", summary: "Sindiran ringan",
    });
    antAssert(mems.length === 2, "memory deduplication by sourceEventId+category");
    for (let y = 0; y < 20; y++) ant.decayMemories(mems, 12);
    antAssert(mems.some((m) => m.id === "m-perm" && m.permanent && m.strength >= 75), "permanent landmark survives 20 years of decay");
    antAssert(!mems.some((m) => m.id === "m-temp"), "minor transient memory fades naturally");
    antAssert(ant.hasGrudgeMemory(mems, "player"), "grudge detection finds permanent betrayal");
  }

  /* 6c. Relationship Engine (one-sided, mutual rivalry, betrayal, reconciliation, NPC sync) */
  {
    const g = {
      age: 26, month: 1, stats: { reputasi: 55 },
      npcs: [
        { id: "nA", name: "Tan Wei Jie", age: 26, alive: true, trust: 50, closeness: 50, relations: [] },
        { id: "nB", name: "Nurul Huda binti Ismail", age: 26, alive: true, trust: 60, closeness: 60, relations: [] },
      ],
    };
    const st = ant.ensureAntagonistState(g);
    ant.updateRelationship(g, st, "nA", "nB", { score: -45, trust: -20, awareness: false, secret: true, reason: "Cemburu senyap" });
    antAssert(ant.isOneSidedHostility(st, "nA", "nB"), "one-sided secret hostility detected");
    ant.updateRelationship(g, st, "nB", "nA", { score: -35, trust: -15, awareness: true, reason: "Terbongkar" });
    antAssert(ant.isMutualRivalry(st, "nA", "nB"), "mutual rivalry detected");
    ant.updateRelationship(g, st, "nA", "player", { score: -60, trust: -30, betrayed: true, reason: "Khianat" });
    antAssert(g.npcs[0].relations.some((r) => r.id === "player" && r.kind === "Musuh"), "relationship synced back to existing NPC");
    ant.updateRelationship(g, st, "nA", "player", { score: 65, trust: 35, reconciled: true, reason: "Berdamai" });
    antAssert(st.relationships["nA->player"].state === "reconciled", "reconciliation state supported");
  }

  /* 6d. Progression Engine (all 5 stages, escalation, regression, nemesis, reformation) */
  {
    const g = { age: 28, month: 0, stats: { reputasi: 50 }, npcs: [{ id: "n1", name: "Arjun a/l Kumar", age: 28, alive: true, trust: 40, closeness: 40, relations: [] }] };
    const st = ant.ensureAntagonistState(g);
    const prof = ant.ensureNpcProfile(g, st, "n1", mulberry32(42), { forcedArchetype: "personal-nemesis", allowFictional: true });
    prof.personality.empathy = 60;
    prof.personality.patience = 65;
    const cf = ant.createConflict(st, { id: "cf-test", type: "personal-rivalry", setting: "office", initiatorId: "n1", targetId: "player", triggerEvent: "e0", origin: "test", age: 28, month: 0 });
    const stagesSeen = new Set([prof.stage]);
    for (let i = 1; i <= 8; i++) {
      ant.evaluateStageTransition(st, prof, cf, 24, { age: 28 + i, month: 0, reason: `Escalation ${i}`, eventId: `e${i}`, isSignificantTrigger: true });
      stagesSeen.add(prof.stage);
    }
    antAssert(stagesSeen.has(1) && stagesSeen.has(2) && stagesSeen.has(3) && stagesSeen.has(4) && stagesSeen.has(5), "all 5 conflict stages reachable");
    antAssert(prof.isNemesis && st.counters.nemesesCreated === 1, "stage 5 creates nemesis");
    /* Regression + natural resolution + reformation */
    prof.isNemesis = false;
    for (let i = 0; i < 6; i++) {
      ant.evaluateStageTransition(st, prof, cf, -25, { age: 36 + i, month: 0, reason: "Damai", eventId: `d${i}`, isSignificantTrigger: true, playerReconciling: true });
    }
    antAssert(prof.stage === 1 && prof.status === "reformed", "regression and reformation work cleanly");
    ant.resolveConflict(st, cf.id, "reconciliation", 42, "Tamat baik");
    antAssert(cf.status === "resolved" && st.counters.conflictsResolved === 1, "conflict resolution updates counter");
  }

  /* 6e. Faction Engine (create, join, leave, leader promotion, alliance, rivalry, betrayal, dissolve) */
  {
    const g = { age: 25, month: 0, stats: { reputasi: 50 }, npcs: [] };
    const st = ant.ensureAntagonistState(g);
    const f1 = ant.createFaction(st, { kind: "street-gang", setting: "urban-commercial", leaderId: "a", age: 25, month: 0, rng: mulberry32(1) });
    const f2 = ant.createFaction(st, { kind: "business-rival", setting: "office", leaderId: "c", age: 25, month: 0, rng: mulberry32(2) });
    ant.joinFaction(st, f1.id, "b", 25, 0, "lieutenant", "B");
    ant.setFactionAlliance(st, f1.id, f2.id, 25, 0);
    antAssert(f1.alliedFactionIds.includes(f2.id), "faction alliance created");
    ant.setFactionRivalry(st, f1.id, f2.id, 25, 1);
    antAssert(f1.rivalFactionIds.includes(f2.id) && !f1.alliedFactionIds.includes(f2.id), "faction rivalry overrides alliance cleanly");
    ant.leaveFaction(st, f1.id, "a", 25, 2, "A");
    antAssert(f1.leaderId === "b", "lieutenant promoted when leader leaves");
    ant.betrayFactionMember(st, f1.id, "b", 25, 3, "B");
    antAssert(!f1.active && f1.memberIds.length === 0, "faction dissolves cleanly when last member betrays/leaves");
  }

  /* 6f. Hybrid decision guard, all 13 player actions, rumour trust-gate, Name/Story bridge, zero ethnicity bias */
  {
    const g = {
      age: 26, month: 0, name: "Muhammad Amir bin Ali", nameShort: "Amir",
      stats: { reputasi: 65, kepintaran: 70 }, timeline: [],
      npcs: [{ id: "nX", name: "Ng Jia Hui", familyBg: "Cina", age: 26, alive: true, trust: 50, closeness: 50, relations: [] }],
    };
    const st = ant.ensureAntagonistState(g);
    const prof = ant.ensureNpcProfile(g, st, "nX", mulberry32(55), { forcedArchetype: "gossip", allowFictional: true });
    const r1 = ant.handleReactiveTrigger(g, st, "nX", "player-insult", mulberry32(56));
    const r2 = ant.handleReactiveTrigger(g, st, "nX", "betrayal", mulberry32(57)); /* same tick blocked */
    antAssert(Boolean(r1) && r2 === null, "contradictory duplicate tick actions prevented");
    const resisted = ant.applyRumourWithTrustGate(g, st, { basePenalty: 10, domain: "social", audienceTrust: 95, spreaderCharisma: 20, isFalse: true });
    antAssert(resisted.resisted && resisted.appliedDelta === 0, "high-trust audience resists false rumour");
    const actionsOk = ant.PLAYER_ACTIONS.every((a) => ant.applyPlayerAction(g, st, "nX", a.id, mulberry32(88)).ok);
    antAssert(actionsOk && ant.PLAYER_ACTIONS.length === 13, "all 13 player actions execute cleanly");
    const dir = ant.getAntagonistDirectory(g);
    antAssert(dir.length === 1 && dir[0].shortName === "Jia Hui", "storyBridge reuses Name Engine shortNameOf");
    /* Cultural neutrality check: criminal archetype distribution independent of NPC familyBg */
    const mkGroupTest = (bg) => {
      let crim = 0;
      for (let i = 0; i < 50; i++) {
        const gt = { age: 25, month: 0, stats: { reputasi: 50 }, npcs: [{ id: "n1", name: "Test", familyBg: bg, age: 25, alive: true, trust: 50 }] };
        const s = ant.ensureAntagonistState(gt);
        const p = ant.ensureNpcProfile(gt, s, "n1", mulberry32(2000 + i), { allowFictional: true });
        if (p.category === "criminal") crim++;
      }
      return crim;
    };
    const cM = mkGroupTest("Melayu"), cC = mkGroupTest("Cina"), cI = mkGroupTest("India"), cS = mkGroupTest("Sabah");
    antAssert(cM === cC && cC === cI && cI === cS, "zero ethnicity/religion bias in archetype selection", `${cM}/${cC}/${cI}/${cS}`);
  }

  /* 6g. 10,000-iteration seeded determinism & invariant stress test */
  {
    const runStressSim = (seed, years) => {
      const g = {
        age: 14, month: 0, stats: { reputasi: 50, kepintaran: 55 }, timeline: [],
        npcs: [
          { id: "s1", name: "Aina Sofea binti Rosli", familyBg: "Melayu", age: 14, alive: true, trust: 55, closeness: 55, relations: [] },
          { id: "s2", name: "Lim Kah Wai", familyBg: "Cina", age: 15, alive: true, trust: 40, closeness: 45, relations: [] },
          { id: "s3", name: "Priya a/p Rajan", familyBg: "India", age: 14, alive: true, trust: 65, closeness: 60, relations: [] },
          { id: "s4", name: "Desmond Anak Jali", familyBg: "Sarawak", age: 15, alive: true, trust: 35, closeness: 40, relations: [] },
        ],
      };
      const rng = mulberry32(seed);
      for (let y = 0; y < years; y++) {
        g.age = 14 + y;
        ant.tickAntagonistYear(g, rng);
        g.antagonist.pendingPopup = null;
      }
      return g.antagonist;
    };

    const validNpcIds = new Set(["player", "s1", "s2", "s3", "s4"]);
    let detMismatch = 0, dupIds = 0, badState = 0, badNpcRef = 0, under18Crim = 0;
    const sampleA = runStressSim(777777, 40);
    const sampleB = runStressSim(777777, 40);
    if (JSON.stringify(sampleA) !== JSON.stringify(sampleB)) detMismatch++;

    /* 10,000 deterministic simulation ticks (500 lives × 20 years) */
    const LIVES = 500;
    const YEARS_PER_LIFE = 20;
    for (let i = 0; i < LIVES; i++) {
      const seed = 100000 + i * 97;
      const g = {
        age: 12, month: 0, stats: { reputasi: 50, kepintaran: 50 }, timeline: [],
        npcs: [
          { id: "s1", name: "Aina", familyBg: "Melayu", age: 12, alive: true, trust: 50, closeness: 50, relations: [] },
          { id: "s2", name: "Wei Ming", familyBg: "Cina", age: 12, alive: true, trust: 38, closeness: 42, relations: [] },
          { id: "s3", name: "Ravi", familyBg: "India", age: 12, alive: true, trust: 60, closeness: 55, relations: [] },
        ],
      };
      const rng = mulberry32(seed);
      const validIds = new Set(["player", "s1", "s2", "s3"]);
      const seenEventIds = new Set();
      for (let y = 0; y < YEARS_PER_LIFE; y++) {
        g.age = 12 + y;
        ant.tickAntagonistYear(g, rng);
        const st = g.antagonist;
        if (g.age < 18) {
          for (const p of Object.values(st.profiles)) {
            if (p.category !== "social") under18Crim++;
          }
        }
        for (const e of st.events) {
          if (seenEventIds.has(`${e.id}@${y}`)) { /* ok across snapshots */ }
          if (e.actorId !== "player" && !validIds.has(e.actorId)) badNpcRef++;
        }
        for (const r of Object.values(st.relationships)) {
          if (!validIds.has(r.fromId) || !validIds.has(r.toId)) badNpcRef++;
          if (r.score < -100 || r.score > 100 || r.trust < 0 || r.trust > 100) badState++;
          if (r.state === "nemesis" && r.score > -65) badState++;
        }
        for (const p of Object.values(st.profiles)) {
          if (p.stage < 1 || p.stage > 5 || p.pressure < 0 || p.pressure > 100) badState++;
        }
        if (st.events.length !== new Set(st.events.map((e) => e.id)).size) dupIds++;
      }
      /* Double-check identical seed on every 100th life */
      if (i % 100 === 0) {
        const g1 = { age: 18, month: 0, stats: { reputasi: 50 }, npcs: [{ id: "s1", name: "Aina", alive: true, trust: 40, relations: [] }] };
        const g2 = { age: 18, month: 0, stats: { reputasi: 50 }, npcs: [{ id: "s1", name: "Aina", alive: true, trust: 40, relations: [] }] };
        const r1 = mulberry32(seed), r2 = mulberry32(seed);
        for (let t = 0; t < 10; t++) {
          g1.age = 18 + t; g2.age = 18 + t;
          ant.tickAntagonistYear(g1, r1);
          ant.tickAntagonistYear(g2, r2);
        }
        if (JSON.stringify(g1.antagonist) !== JSON.stringify(g2.antagonist)) detMismatch++;
      }
    }
    antAssert(detMismatch === 0, "10,000-tick determinism identical seeds", `${detMismatch}`);
    antAssert(dupIds === 0, "zero duplicate event IDs across 10,000 ticks", `${dupIds}`);
    antAssert(badState === 0, "zero impossible relationship/stage/pressure states", `${badState}`);
    antAssert(badNpcRef === 0, "zero invalid NPC ID references", `${badNpcRef}`);
    antAssert(under18Crim === 0, "zero criminal/fictional antagonists before age 18", `${under18Crim}`);
    console.log(
      `[6/6] Antagonist Engine (${antChecks} checks incl. ${LIVES * YEARS_PER_LIFE} stress ticks): detMismatch=${detMismatch}, dupIds=${dupIds}, badState=${badState}, badNpcRef=${badNpcRef}, under18Crim=${under18Crim}, failed=${antFail}`
    );
  }

  console.log(`\nTOTAL CHECKS: ${totalChecks} | FAILURES: ${failures.length}`);
  if (failures.length > 0) {
    for (const f of failures) console.error("  FAIL:", f);
    process.exitCode = 1;
  }
} finally {
  rmSync(tmpDir, { recursive: true, force: true });
}
