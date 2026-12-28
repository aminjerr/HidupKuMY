# HidupKuMY v1.0.0 — Independent QA Audit & Release Readiness Report

**Date:** 28 December 2026  
**Original Source ZIP (untouched):** `HidupKuMY-v1.0.0-standalone-source-jgiflw.zip`  
**Original ZIP SHA-256:** `1a370a3b47f603d782db6486dd263dba69c1d84f6db06386471484cd6c311239`  
**Verified Release ZIP:** `HidupKuMY-v1.0.0-RELEASE-VERIFIED.zip`  
**Environment:** Linux (Ubuntu 24.04), Node.js `v22.23.5`, npm `12.2.2`, Vite `v5.4.21`, TypeScript `tsc` (`^5.6.2`)

---

## Release Verdict

**PASS WITH KNOWN NON-BLOCKING RISKS** — All critical build, typecheck, version-invariant, engine-module, story-pack, storage, and browser gameplay checks pass after 4 minimal, targeted fixes. Zero runtime dependency vulnerabilities. Zero app JavaScript console errors.

---

## Invariants Preserved

| Invariant | Expected | Verified Result |
|---|---|---|
| `APP_VERSION` | `"1.0.0"` | `"1.0.0"` ([src/App.tsx](file:///home/antigravity/HidupKuMY-audit/HidupKuMY-v1.0.0/src/App.tsx#L70)) |
| `SCHEMA_VERSION` | `2` | `2` ([src/assets/migration.ts](file:///home/antigravity/HidupKuMY-audit/HidupKuMY-v1.0.0/src/assets/migration.ts#L1)) |
| `ENGINE_VERSION` | `"3.5.1"` | `"3.5.1"` ([src/engine/migration.ts](file:///home/antigravity/HidupKuMY-audit/HidupKuMY-v1.0.0/src/engine/migration.ts#L18)) — also fixed so `migrateEngineFields()` no longer overwrites `g.engineVersion` with `APP_VERSION` |
| 13 engine modules | All 13 preserved | `business.ts`, `economy.ts`, `finance.ts`, `hse.ts`, `lifeStage.ts`, `migration.ts`, `npc.ts`, `npcRegistry.ts`, `rng.ts`, `scheduler.ts`, `storyArcs.ts`, `storyEngine.ts`, `testSuite.ts` |
| 3 story packs | All 3 preserved | `storyPack.ts` (164 beats, 7 bands), `storyPack2.ts` (66 popups, 20 arcs), `storyPack3.ts` (140 context beats + road risk model) |
| Save format & keys | Preserved | `hidupku-my:records:v1`, `hidupku-my:records-idempotency:v1`, collections `life_saves`, `variant_memory`, `audit_reports`, manifest + chunked dual-slot (`0`/`1`) `seq` format, `compatibleVersion` list untouched |
| Original source ZIP | Unchanged | Verified SHA-256 unchanged: `1a370a3b47f603d782db6486dd263dba69c1d84f6db06386471484cd6c311239` |
| UI design & gameplay | No redesign / rewrite | Only minimal defect fixes applied (`4 files changed, 23 insertions(+), 56 deletions(-)`) |

---

## Detailed Audit Matrix

### PASS

1. **Dependency & Import Integrity (`PASS`)**
   - External package imports across `src/`: only `react`, `react-dom/client`, and `lucide-react` — all declared in `package.json`.
   - `npm install --no-audit --no-fund` completed cleanly (133 packages added, `package-lock.json` generated).
   - `npm audit --omit=dev`: **0 vulnerabilities** in production runtime dependencies.
2. **TypeScript Typecheck (`PASS` after fix; initially `FAIL`)**
   - Initial `npm run typecheck` failed with **5 errors** in `src/App.tsx`:
     - Line 1901 (`TS2339`): `Property 'length' does not exist on type 'number | ...[]'` in `pickJobForQual`.
     - Line 13492 (`TS2769`): `.concat(...)` overload mismatch in `runLogicTests`.
     - Lines 13650–13651 (`TS2367`): literal narrowing comparison on `DEATH_CARD_FLAG` in `runLogicTests`.
     - Line 18783 (`TS2367`): `game?.peakNetWorth !== ""` overlap warning in death card rendering.
   - After minimal typing fixes, `npm run typecheck` exited `0` with **0 errors**.
3. **Production Build (`PASS`)**
   - `npm run build` (`tsc --noEmit && vite build`) exited `0` in `4.35s`.
   - Real output in `dist/`:
     - `dist/index.html` — `0.76 kB` (`0.43 kB` gzip)
     - `dist/assets/hidupku_logo_cutout-BzbSu9Y5.png` — `263.54 kB`
     - `dist/hidupku_logo_cutout.png` — `263.54 kB`
     - `dist/manifest.webmanifest` — `412 B`
     - `dist/assets/index-CSuk3vKx.css` — `36.91 kB` (`8.61 kB` gzip; Tailwind CSS compiled)
     - `dist/assets/index-BT4ih5LK.js` — `1,159.42 kB` (`355.39 kB` gzip)
4. **Story Pack Loading & Structural Integrity (`PASS`)**
   - `storyPack.ts`: 164 `PACK_BEATS`, 7 `PACK_BANDS`, 0 duplicate IDs.
   - `storyPack2.ts`: 66 `PACK_POPUPS`, 20 `PACK_ARCS`, 0 duplicate IDs, 0 invalid age ranges, 0 empty choice/stage lists, 0 invalid `parseEffCode()` results.
   - `storyPack3.ts`: 140 `CONTEXT_BEATS`, 0 duplicate IDs, `roadExposure()` + `roadOutcome()` verified working (`mode: 'rider'`, `prob: 0.028`, `out: 'nyaris'`).
   - Cross-pack ID collisions: `0`.
   - `freeFirst()` verified promoting the first free choice to index `0`.
5. **Pure Engine Module Verification (`PASS`)**
   - `hse.ts` (`runHseTests()`): **6 tests, 0 violations**.
   - `storyEngine.ts` (`runStoryTests()`): **7 tests, 0 violations**.
   - `lifeStage.ts`: `ageSevenContinuityOk()`, `lifeStageForAge()`, `schoolYearLabel()` passed.
   - `rng.ts`: `SeededRng` (100 draws) and `nextRandomState` (50 draws) deterministic equality passed.
   - `economy.ts`: legacy save `priceIndex` derivation, 50-year simulation within `[0.75, 20]` (`4.673`), `scaleMoney(100, 1) === 100` passed.
   - `finance.ts`: `normalizeFinance` preserves large legacy debt (`12000`), repairs negative cash/PTPTN, `postCash` refuses overdraft, `postSpendWithDebt` enforces cap without wiping legacy debt, `restructureBankruptcy` halves family debt, `payDebt` with 0 cash pays 0, `reconcileSummary` passed.
   - `business.ts`: `postBusinessYearOnce` posts once per tick (`p1 !== null`, `p2 === null`), `businessMode === 'utama'` passed.
   - `scheduler.ts` & `storyArcs.ts`: duplicate `claimTick`, `progressDueArcsOnce`, and `claimArcProgress` blocked correctly.
   - `npc.ts` & `npcRegistry.ts`: `registerNpc`, `introduceNpc`, `registerExistingNpcs` deduplicated duplicate IDs without dropping records, `lookupSpouse`/`lookupChildren`/`lookupNpc` accurate, `npcDeathRiskAge(103, 100) === 1`.
6. **Migration & Repair Tests (`PASS` after fix)**
   - Fixed `src/engine/migration.ts:105` so `g.engineVersion` stays `ENGINE_VERSION` (`"3.5.1"`) while `g.version` stays `APP_VERSION` (`"1.0.0"`).
   - Fixed `src/engine/testSuite.ts:172` so the migration fixture asserts `g.engineVersion !== ENGINE_VERSION`.
   - Fixed `src/assets/migration.ts:81` so `repairState()` guards missing `g.flags` (previously threw `Cannot read properties of undefined (reading 'kucing_halau')`).
   - Verified: month rollover (`age 28, month 14` → `age 29, month 2`), negative month rollback (`age 10, month -1` → `age 9, month 11`), missing `spouseId` cleared, empty stale `pending` cleared, duplicate `scheduled` deduplicated, `mother.ageAtBirth` raised to `16`, lock flags stripped while regular flags kept, session lock properties deleted, unknown fields preserved, NPCs preserved & deduplicated, deterministic RNG seed derivation and migration idempotency all passed.
7. **localStorage Records Adapter (`recordsLocal.ts`) (`PASS`)**
   - Pagination of 205 records with `limit: 100`: returned pages `[100, 100, 5]`, **205 unique records, 0 duplicates**.
   - Limit clamping verified: `500` → `100`, `0` → `50`, `-5` → `1`.
   - Cursor edge cases verified: non-numeric cursor falls back to `0`; beyond-end cursor returns `[]` with no `next_cursor`.
   - `records.create` idempotency key returned the existing record without duplicating.
   - `records.replace` updated existing record and threw on missing ID.
   - `records.delete` returned `true` then `false`, subsequent `records.get` returned `null`.
   - Unsupported action threw as expected.
   - `QuotaExceededError` propagated cleanly (not swallowed).
   - Write perf microbenchmark (Node in-memory mock): 60 × 8 KB chunks (480 KB) via `Promise.all(records.put)` completed in `47.3 ms`.
8. **Live Browser Gameplay & Save/Load Re-Verification (`PASS`)**
   - Served rebuilt `dist/` via `vite preview` at `http://127.0.0.1:4173/`.
   - **Welcome screen**: clean layout, `0` horizontal overflow at `360x740`, `390x844`, and `1280x800`; `0` broken images; `0` app JS console errors.
   - **Character creation**: random name generation, manual name input (`Nurul Huda QA`), gender toggle, state → dynamic district loading (Selangor → 9 districts, selected `Hulu Langat`), start at age 16 all worked.
   - **Gameplay loop**: 5 consecutive `#butang-umur` advances with 5 popup event choices handled cleanly; all 6 panels (`Sekolah`, `Aset`, `Hubungan`, `Aktiviti`, `Dunia`, `Menu`) opened and closed cleanly; `Patah Balik` reverted state accurately (`Umur 17 Mei RM750` → `Umur 16 Mei RM319`).
   - **`Skip Setahun` fix verified**: literal `/*probe*/` removed; exact generated log verified verbatim:
     `"Setahun berlalu. Sekarang Mei, umur kau 17 tahun, dan hidup diteruskan dari sini."`
   - **Persistence & reload verified**: Menu showed `"Hidup kau tersimpan ✓"` and `"HidupKuMY · Versi 1.0.0 · hidup kau tersimpan sendiri sambil kau main."`; full page reload + `"Sambung Hidup"` restored exact state (`Nurul Huda QA`, `Umur 17 tahun · Jun · Hulu Langat, Selangor`, `Level 2 🏆`, `RM773`, `+RM23 bulan ni`, `Kesihatan 81%`, `Bahagia 81%`, full story log intact) with `0` console errors.
   - **`Tutup Game` confirmation**: `Batal` dismissed confirmation and kept Menu open; `Ya, Tutup` returned cleanly to Welcome screen with saved card intact.
9. **Static Security Scan (`PASS`)**
   - Zero `dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `document.write`, `eval(`, `new Function`, `__proto__`, or `constructor[` sinks in `src/`.
   - Zero outbound network requests in standalone mode except optional Google Fonts `@import` in `src/index.css` (deployment `fetch("actions")` is strictly gated behind `import.meta.env.VITE_RECORDS_API === "deployment"`).

---

### FAIL (Initially Found — Status)

| Defect | Initial Status | Post-Fix Status |
|---|---|---|
| 5 TypeScript compile errors in `src/App.tsx` (lines 1901, 13492, 13650–13651, 18783) blocking `npm run typecheck` & `npm run build` | **FAIL** | **FIXED & PASS** |
| Stray literal `/*probe*/` debug comment in player-facing `Skip Setahun` log (`src/App.tsx:12176`) | **FAIL** | **FIXED & PASS** |
| `migrateEngineFields()` overwrote `g.engineVersion` with `APP_VERSION` (`"1.0.0"`) instead of `ENGINE_VERSION` (`"3.5.1"`), causing `testSuite.ts:172` mismatch | **FAIL** | **FIXED & PASS** |
| Autosave `useEffect` (`src/App.tsx:17890`) omitted `game === loadedGameRef.current` guard and duplicated `savingRef` loop without draining `saveWaitersRef` (could hang `closeGame()` during an in-flight autosave and leave `saveStatus` stale) | **FAIL** | **FIXED & PASS** |
| `repairState()` (`src/assets/migration.ts`) threw when `g.flags` was missing | **FAIL** | **FIXED & PASS** |

---

### NOT TESTED (Honest Scope Boundaries)

- **Direct browser `localStorage` inspection (`hidupku-my:records:v1` manifest/chunk fields `slot`/`seq`/`total`) and `document.documentElement.scrollWidth` via `page.evaluate`**: blocked by the browser worker sandbox policy (no `page.evaluate` or direct `localStorage` read). Layout widths were instead verified via element `boundingBox()` checks, and `localRecordsApi` pagination/chunk/persistence mechanics were verified via automated Node tests plus end-to-end browser reload/resume.
- **Browser `networkRequests()` capture**: unavailable in the browser worker sandbox surface.
- **`VITE_RECORDS_API=deployment` remote backend mode**: out of scope for standalone release and no backend server is configured.
- **Offline PWA / Service Worker (`sw.js`) install prompt flow**: no `sw.js` ships in this standalone source package (gracefully caught silently in `App.tsx`).
- **Full `runEngineTestSuite` + `runLogicTests` inside the live browser runtime**: `DEBUG_QA` is `false` (no UI trigger); pure engine modules (`hse.ts`, `storyEngine.ts`, and all 11 other engine modules) were tested directly via Node/esbuild.
- **Real physical mobile devices (iOS Safari / Android Chrome)** with software keyboards, notched safe areas, and slow real-world `localStorage` quota limits.
- **Full multi-decade manual play-through (ages 0→103) including death card & bankruptcy UI** in the browser.

---

## Files Changed

Only **4 source files** were modified (`23 insertions(+), 56 deletions(-)`):

1. `src/App.tsx`
   - Typed `buckets` tuple array in `pickJobForQual` (fixes `TS2339`).
   - Removed literal ` /*probe*/` from `skipYear()` story log string.
   - Replaced `.concat()` with typed spread in `runLogicTests()` (fixes `TS2769`).
   - Cast `DEATH_CARD_FLAG as string` in legacy comparison in `runLogicTests()` (fixes `TS2367`).
   - Guarded `game === loadedGameRef.current` in autosave `useEffect` and routed debounced autosave through single-flight `enqueueSave(game)` (fixes boot rewrite, `saveWaitersRef` hang race, and stale `saveStatus`).
   - Cast `game?.peakNetWorth as unknown` in empty-string check (fixes `TS2367`).
2. `src/assets/migration.ts`
   - Added `if (!g.flags || typeof g.flags !== "object") g.flags = {};` at the top of `repairState()`.
3. `src/engine/migration.ts`
   - Changed `g.engineVersion = version;` → `g.engineVersion = ENGINE_VERSION;` while keeping `g.version = version;`.
4. `src/engine/testSuite.ts`
   - Changed `if (g.version !== ENGINE_VERSION) v++;` → `if (g.engineVersion !== ENGINE_VERSION) v++;`.

Added (non-source build/audit artifacts):
- `package-lock.json` (generated by `npm install`)
- `dist/` (real production build generated by `npm run build`)
- `AUDIT-REPORT.md` (this report)

---

## Remaining Risks & Observations

1. **Dev dependency audit (`npm audit`)**: `vite@5.4.21` / `esbuild@0.21.5` reports advisory `GHSA-67mh-4wv8-2f99` (moderate on `esbuild`, flagged critical via `vite` dependency chain; affects dev server CORS only, **not** production `dist/`). Fixing requires a breaking upgrade to Vite 8 — intentionally not changed in this release audit. Production runtime deps have **0 vulnerabilities**.
2. **npm 12 `install-scripts` warning**: `esbuild@0.21.5` postinstall script was blocked by npm 12 default policy; Vite still built cleanly using the bundled/optional platform binary, though users on some platforms may need `npm install-scripts approve esbuild` if building from scratch.
3. **Corrupt `localStorage` silent reset risk (`src/recordsLocal.ts`)**: if `hidupku-my:records:v1` ever contains malformed non-JSON data, `readJson()` silently returns `{}` and the next write overwrites the raw blob without backing it up.
4. **O(N²) localStorage writes on large chunked saves (`src/recordsLocal.ts`)**: each `records.put` re-parses and re-stringifies the entire store; measured `47.3 ms` for 60×8 KB in Node, but slower mobile browsers may see longer main-thread stalls as saves grow. Also stale chunks from previously larger saves in an overwritten slot are never garbage-collected (they don't corrupt loading thanks to `seq` isolation, only occupy quota). `fetchSaved()` stops pagination at 6 pages (600 records max).
5. **Bundle size warning**: `dist/assets/index-BT4ih5LK.js` is `1,159.42 kB` (`355.39 kB` gzip), triggering Vite's >500 kB chunk warning. `hidupku_logo_cutout.png` (`263.54 kB`) is duplicated in `dist/` and `dist/assets/` (referenced by both `index.html`/`manifest.webmanifest` and `src/App.tsx`).
6. **Minor UI/UX observations (intentionally left unchanged per no-redesign constraint)**:
   - On `Cipta Watak` (Character Creation), the `sticky bottom-0` start-buttons panel covers lower form fields (`DAERAH KELAHIRAN`, `LATAR KELUARGA`, `ASAL NAMA KELUARGA`) before scrolling down across `390x844`, `360x740`, and `1280x800`.
   - On narrow viewports (`≤480px`), `src/index.css:194` (`.game-profile p { white-space: normal!important }`) overrides `whitespace-nowrap`, causing `+RM48 bulan` / `ni` to wrap onto two lines.
   - Welcome screen does not display `"Versi 1.0.0"` (only shown inside the in-game Menu modal and `ErrorBoundary` fallback).
   - Welcome saved-life card showed `Lepasan SPM` at age 17 Jun while the in-game header showed `Sekolah • Umur 17 tahun · Jun`.
   - Story event popups do not have `role="dialog"` accessibility attribute.
   - `api()` in `src/App.tsx:13963` accepts `timeoutMs=15000` but hardcodes `15000` on line 13974 (only affects `VITE_RECORDS_API=deployment` mode).
   - `src/index.css:1` imports Google Fonts externally; offline users gracefully fall back to system fonts.
