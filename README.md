# HidupKuMY

Versi **1.0.0**

Simulator kehidupan Malaysia — lahir, sekolah, SPM, kerja, bisnes, keluarga dan tua dalam konteks masyarakat Malaysia.

## Keperluan

- Node.js 18 atau lebih baharu
- npm 9 atau lebih baharu

## Pasang dan jalankan

```bash
npm install
npm run dev
```

Vite akan paparkan URL pembangunan tempatan dalam terminal.

## Semak TypeScript

```bash
npm run typecheck
```

## Build production

```bash
npm run build
npm run preview
```

Hasil production ditulis ke folder `dist/`.

## Save dan records API

Secara lalai, versi standalone simpan rekod dalam `localStorage` browser melalui `src/recordsLocal.ts`. Adapter ini mengekalkan kontrak `records.get`, `records.list`, `records.put`, `records.replace`, `records.create` dan `records.delete` yang sama seperti backend deployment, termasuk koleksi `life_saves`, `variant_memory` dan `audit_reports`, ID rekod, manifest/chunk save, pagination `cursor`/`next_cursor` untuk `records.list`, dan idempotency key untuk `records.create`.

Save standalone tidak berkongsi data dengan deployment asal dan tidak memadam atau memindahkan save deployment. Membersihkan data browser untuk origin berkenaan akan memadam save standalone pada browser itu.

Backend deployment hanya digunakan jika build dibuat dengan pemboleh ubah persekitaran berikut dan endpoint relatif `actions` tersedia pada origin yang sama:

```bash
VITE_RECORDS_API=deployment npm run build
```

Tanpa pemboleh ubah itu, tiada permintaan records dihantar ke backend.

CSS sedia ada memuatkan font daripada Google Fonts. Jika tiada internet, browser guna font fallback sistem dan permainan kekal boleh dimainkan.

## Struktur projek

```text
HidupKuMY-v1.0.0/
  index.html
  package.json
  vite.config.ts
  tsconfig.json
  tailwind.config.js
  postcss.config.js
  PACKAGING-VALIDATION.md
  public/
    manifest.webmanifest
    hidupku_logo_cutout.png
  src/
    main.tsx
    vite-env.d.ts
    recordsLocal.ts
    App.tsx
    clay.tsx
    index.css
    storyPack.ts
    storyPack2.ts
    storyPack3.ts
    assets/
      guards.ts
      migration.ts
      hidupku_logo_cutout.png
    engine/
      business.ts
      economy.ts
      finance.ts
      hse.ts
      lifeStage.ts
      migration.ts
      npc.ts
      npcRegistry.ts
      rng.ts
      scheduler.ts
      storyArcs.ts
      storyEngine.ts
      testSuite.ts
  dist/              # hasil npm run build
```

## Nota versi dan keserasian

Metadata release ialah `1.0.0`. `SCHEMA_VERSION`, `ENGINE_VERSION`, versi story pack, audit key dan save key sedia ada tidak direset, supaya format save lama kekal serasi apabila rekod yang sama tersedia kepada aplikasi.
