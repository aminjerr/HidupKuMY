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

  console.log(`\nTOTAL CHECKS: ${totalChecks} | FAILURES: ${failures.length}`);
  if (failures.length > 0) {
    for (const f of failures) console.error("  FAIL:", f);
    process.exitCode = 1;
  }
} finally {
  rmSync(tmpDir, { recursive: true, force: true });
}
