export const SCHEMA_VERSION = 2;
interface Worker { job: unknown; flags: Record<string, string | number | boolean> }
/* Simpan pengalaman kerja supaya tidak hilang bila berhenti kerja. */
export function keepExperience(g: Worker): void {
  const years = Number((g.job as { yearsExp?: number } | null)?.yearsExp ?? 0);
  if (years > Number(g.flags.pengalaman_kerja ?? 0)) g.flags.pengalaman_kerja = years;
}
interface Parent { alive: boolean; age: number; ageAtBirth: number; name?: string }
export interface Repairable extends Worker {
  schemaVersion?: number; age: number; spouseId: string | null; job: unknown; studying: unknown;
  lastPopupId?: unknown; mother: Parent; father: Parent;
  npcs?: { id: string }[]; scheduled: { id: string; age: number }[];
  /* 3.4.16 Batch E: seeded RNG dalam state/save */
  rngSeed?: unknown; rngState?: unknown; seed?: unknown;
  /* 3.4.17 Batch F: priceIndex + economy state */
  priceIndex?: unknown; economy?: unknown; birthYear?: unknown;
  lifeId?: unknown; name?: unknown; state?: unknown; district?: unknown;
  birthDate?: unknown; gender?: unknown;
  /* 3.4.21 hotfix butang bulan: bulan/pending/lock stale dalam save */
  month?: unknown; birthMonth?: unknown; pending?: unknown; dead?: boolean;
  interactionLock?: unknown; overlayOpen?: unknown; modalOpen?: unknown;
}
const isUint32 = (v: unknown): v is number =>
  typeof v === "number" && Number.isFinite(v) && Number.isInteger(v)
  && v >= 0 && v <= 4294967295;
/* Seed stabil daripada identiti save sedia ada — tiada Math.random,
   jadi load save lama yang sama berulang kali hasilkan seed sama. */
function deriveSeedFromIdentity(g: Repairable): number {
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
/* Sahkan rngSeed/rngState sebagai uint32 finite. Hilang, rosak,
   NaN, Infinity, negatif atau bukan nombor dibaiki deterministik
   daripada seed atau identiti save. Idempotent: RNG save yang sah
   tidak sesekali direset. */
export function repairRngFields(g: Repairable): void {
  if (!isUint32(g.rngSeed) || g.rngSeed === 0)
    g.rngSeed = isUint32(g.seed) && g.seed !== 0 ? g.seed
      : deriveSeedFromIdentity(g);
  g.seed = g.rngSeed;
  if (!isUint32(g.rngState)) g.rngState = g.rngSeed;
}
/* Pembaikan konservatif dan idempotent: hanya keadaan yang mustahil diubah. */
/* 3.4.17 Batch F: priceIndex finite dalam julat munasabah; nilai
   sah tidak direset, hilang/rosak derive konservatif daripada
   tahun kalendar (birthYear + age) atau mula 1. Idempotent. */
export function repairPriceIndex(g: Repairable): void {
  const raw = Number(g.priceIndex);
  if (Number.isFinite(raw) && raw >= 0.5 && raw <= 25)
    g.priceIndex = Math.max(0.75, Math.min(20, raw));
  else {
    const birthYear = Number(g.birthYear);
    g.priceIndex = Number.isFinite(birthYear) && birthYear > 1800
      ? Math.min(1.3, 1 + Math.max(0, Math.min(40, birthYear + g.age - 2025)) * 0.0075)
      : 1;
  }
  const e = (g.economy && typeof g.economy === "object")
    ? g.economy as Record<string, unknown> : {};
  const lastRate = Number.isFinite(Number(e.lastRate))
    ? Math.max(-0.03, Math.min(0.12, Number(e.lastRate))) : 0.024;
  g.economy = {
    lastRate,
    shockYears: Number.isFinite(Number(e.shockYears))
      ? Math.max(0, Math.min(3, Math.floor(Number(e.shockYears)))) : 0,
    state: e.state === "lembap" || e.state === "harga-naik" || e.state === "stabil"
      ? e.state
      : lastRate >= 0.045 ? "harga-naik" : lastRate < 0.008 ? "lembap" : "stabil",
  };
}
export function repairState(g: Repairable): void {
  if (!g.flags || typeof g.flags !== "object") g.flags = {};
  repairRngFields(g);
  repairPriceIndex(g);
  /* 3.4.21: bulan mesti dalam julat paparan 1–12 (dalaman 0–11).
     Bulan melebihi 12 roll tahun ke hadapan, bulan negatif roll
     ke belakang; umur/bulan yang sah tidak disentuh langsung. */
  const wrapMonth = (v: unknown): number | null => {
    if (v === null || v === undefined || v === "") return null;
    const n = Number(v);
    return Number.isFinite(n) ? Math.floor(n) : null;
  };
  const rawBirthMonth = wrapMonth(g.birthMonth);
  if (rawBirthMonth !== null)
    g.birthMonth = ((rawBirthMonth % 12) + 12) % 12;
  const rawMonth = wrapMonth(g.month);
  if (rawMonth !== null) {
    const years = Math.floor(rawMonth / 12);
    if (years !== 0) g.age = Math.max(0, g.age + years);
    g.month = ((rawMonth % 12) + 12) % 12;
  } else if (rawBirthMonth !== null) g.month = g.birthMonth;
  /* 3.4.21: pending stale (id tidak sah, tiada pilihan, pilihan
     rosak, atau watak sudah meninggal) dibersihkan supaya butang
     bulan tidak jadi butang mati. Pending yang sah kekal tepat. */
  const p = g.pending as { id?: unknown; choices?: unknown } | null;
  const pendingOk = !!p && typeof p === "object"
    && typeof p.id === "string" && p.id.trim().length > 0
    && Array.isArray(p.choices) && p.choices.length > 0
    && p.choices.every((c: unknown) => !!c && typeof c === "object"
      && typeof (c as { label?: unknown }).label === "string"
      && ((c as { label: string }).label).trim().length > 0);
  if ((g.pending !== null && g.pending !== undefined && !pendingOk) || g.dead)
    g.pending = null;
  /* 3.4.21: lock/overlay/modal state tersimpan tidak boleh sekat
     sesi baharu — lock interaksi hanya hidup dalam memori sesi. */
  delete g.interactionLock;
  delete g.overlayOpen;
  delete g.modalOpen;
  for (const k of Object.keys(g.flags || {}))
    if (/(^|_)(lock|overlay|modal|busy)(_|$)/i.test(k)) delete g.flags[k];
  if (g.spouseId && (g.age < 18 || !g.npcs?.some(n => n.id === g.spouseId))) g.spouseId = null;
  if (g.age < 15) g.job = null;
  if (g.age < 6) g.studying = null;
  for (const p of [g.mother, g.father]) {
    if (p.ageAtBirth < 16) { p.ageAtBirth = 16; if (p.alive) p.age = Math.max(p.age, g.age + 16); }
  }
  g.scheduled = g.scheduled.filter((s, i, a) => a.findIndex(x => x.id === s.id) === i);
  if (typeof g.lastPopupId !== "string") delete g.lastPopupId;
  if (g.flags.kucing_halau && g.flags.kucing_halau_tahun === undefined) g.flags.kucing_halau_tahun = g.age;
  keepExperience(g);
  g.schemaVersion = SCHEMA_VERSION;
}
