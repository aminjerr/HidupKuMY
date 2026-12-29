/* engine/storyEngine.ts — Advanced Story Engine (Story Orchestrator)
   di atas HSE v1.0. Ia TIDAK menggantikan story pack, pack arc,
   popup bulanan, scheduler/storyArcs atau variant_memory sedia ada:
   ia menemui storyline berbilang peringkat daripada keadaan dunia,
   NPC dan keputusan pemain sebenar, menyemak konteks sebelum mula
   dan sebelum setiap peringkat, merekod keputusan/consequence, dan
   memajukan/menamatkan/membatalkan story secara deterministik.
   State pilihan dalam g.hse.story (save lama tanpa field ini dapat
   default; semua senarai dihadkan supaya save tidak membesar).
   Ayat hanya dipilih daripada template yang disahkan melalui
   aiNarrate fallback pemanggil — tiada provider AI live, tiada API
   key, dan ayat tidak sesekali menulis authoritative state; semua
   outcome dikira peraturan di sini + applyEffects sedia ada. */

import { shortNameOf } from "./names";

export type StoryCategory = "personal" | "npc" | "family" | "community" | "national";
export const STORY_CATEGORIES: StoryCategory[] =
  ["personal", "npc", "family", "community", "national"];
const CATEGORY_LABEL: Record<StoryCategory, string> = {
  personal: "Hidup Kau", npc: "Orang Sekeliling", family: "Keluarga",
  community: "Kawasan", national: "Negara",
};
export type StoryDecision = { age: number; month: number; stage: number;
  choiceId: string; kind: string; label: string };
export type StoryConsequence = { age: number; kind: string; detail: string;
  cash: number; rel: number };
export type StoryRecord = {
  id: string; templateId: string; category: StoryCategory; cause: string;
  role: string; origin: string; participants: string[]; participantNames: string[];
  status: "active" | "completed" | "cancelled"; stage: number; stages: number;
  branch: string; startAge: number; startMonth: number; endAge: number | null;
  dueAt: number; /* age*12+month peringkat pemain seterusnya */
  severity: number; signature: string; playerInvolved: boolean;
  decisions: StoryDecision[]; consequences: StoryConsequence[];
  relatedEvents: string[]; endReason: string;
};
export type StoryNarrativeLayer = "micro" | "life" | "world";
export type StoryEmotionTone = "tenang" | "hangat" | "tertekan" | "tegang" | "bangga" | "harapan" | "sedih";
export type StorySourceEngine = "story" | "storyline" | "antagonist" | "world" | "hse";
export type StoryArchiveEntry = {
  id: string;
  age: number;
  month: number;
  layer: StoryNarrativeLayer;
  category: string;
  sourceEngine: StorySourceEngine;
  tone: StoryEmotionTone;
  voice: string;
  summary: string;
  actorIds: string[];
};

export type StoryState = {
  version: number; seq: number; active: StoryRecord[]; history: StoryRecord[];
  templateCooldownUntil: Record<string, number>;
  participantCooldownUntil: Record<string, number>;
  counters: { started: number; completed: number; cancelled: number; decisions: number };
  layers?: {
    micro: StoryArchiveEntry[];
    life: StoryArchiveEntry[];
    world: StoryArchiveEntry[];
  };
  archive?: StoryArchiveEntry[];
  syncedEventIds?: string[];
  lastLayerSyncTick?: string;
};
export const STORY_CAPS = { active: 6, history: 40, decisions: 8,
  consequences: 12, participants: 4, cooldownEntries: 60, maxYears: 4,
  layerItems: 24, archiveItems: 60, syncedIds: 80 };

const clamp100 = (v: unknown, fb = 50) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : fb;
};
const finite = (v: unknown, fb = 0) => {
  const n = Number(v); return Number.isFinite(n) ? n : fb;
};
const nowOf = (g: any) => Math.max(0, Math.floor(finite(g?.age))) * 12
  + Math.max(0, Math.min(11, Math.floor(finite(g?.month ?? g?.birthMonth))));
const yearOf = (g: any) => Math.max(0, Math.floor(finite(g?.age)));

export function defaultStoryState(): StoryState {
  return { version: 2, seq: 0, active: [], history: [],
    templateCooldownUntil: {}, participantCooldownUntil: {},
    counters: { started: 0, completed: 0, cancelled: 0, decisions: 0 },
    layers: { micro: [], life: [], world: [] },
    archive: [],
    syncedEventIds: [],
    lastLayerSyncTick: "" };
}
function sanitizeRecord(raw: any): StoryRecord | null {
  if (!raw || typeof raw !== "object" || typeof raw.id !== "string"
    || typeof raw.templateId !== "string") return null;
  const cat = STORY_CATEGORIES.includes(raw.category) ? raw.category : "personal";
  return {
    id: raw.id.slice(0, 80), templateId: raw.templateId.slice(0, 60), category: cat,
    cause: String(raw.cause || "").slice(0, 60), role: String(raw.role || "").slice(0, 40),
    origin: String(raw.origin || "").slice(0, 60),
    participants: (Array.isArray(raw.participants) ? raw.participants : [])
      .filter((x: any) => typeof x === "string").slice(0, STORY_CAPS.participants),
    participantNames: (Array.isArray(raw.participantNames) ? raw.participantNames : [])
      .filter((x: any) => typeof x === "string").slice(0, STORY_CAPS.participants),
    status: raw.status === "completed" || raw.status === "cancelled" ? raw.status : "active",
    stage: Math.max(0, Math.min(5, Math.floor(finite(raw.stage)))),
    stages: Math.max(1, Math.min(6, Math.floor(finite(raw.stages, 2)))),
    branch: String(raw.branch || "").slice(0, 40),
    startAge: Math.max(0, Math.floor(finite(raw.startAge))),
    startMonth: Math.max(0, Math.min(11, Math.floor(finite(raw.startMonth)))),
    endAge: raw.endAge === null || raw.endAge === undefined ? null
      : Math.max(0, Math.floor(finite(raw.endAge))),
    dueAt: Math.max(0, Math.floor(finite(raw.dueAt))),
    severity: clamp100(raw.severity),
    signature: String(raw.signature || "").slice(0, 160),
    playerInvolved: !!raw.playerInvolved,
    decisions: (Array.isArray(raw.decisions) ? raw.decisions : [])
      .filter((d: any) => d && typeof d.choiceId === "string")
      .slice(-STORY_CAPS.decisions),
    consequences: (Array.isArray(raw.consequences) ? raw.consequences : [])
      .filter((c: any) => c && typeof c.kind === "string")
      .slice(-STORY_CAPS.consequences),
    relatedEvents: (Array.isArray(raw.relatedEvents) ? raw.relatedEvents : [])
      .filter((x: any) => typeof x === "string").slice(-6),
    endReason: String(raw.endReason || "").slice(0, 120),
  };
}
function pruneCooldowns(map: Record<string, number>, year: number) {
  for (const k of Object.keys(map))
    if (!Number.isFinite(map[k]) || map[k] < year - 2) delete map[k];
  const keys = Object.keys(map);
  if (keys.length > STORY_CAPS.cooldownEntries)
    for (const k of keys.slice(0, keys.length - STORY_CAPS.cooldownEntries)) delete map[k];
}
/* Sanitasi g.hse.story; save lama/rosak -> default, yang sah kekal. */
export function ensureStoryState(g: any): StoryState {
  if (!g || typeof g !== "object") return defaultStoryState();
  if (!g.hse || typeof g.hse !== "object") g.hse = {};
  const raw = (g.hse.story && typeof g.hse.story === "object") ? g.hse.story : {};
  const rawLayers = (raw.layers && typeof raw.layers === "object") ? raw.layers : {};
  const cleanLayer = (arr: any): StoryArchiveEntry[] =>
    (Array.isArray(arr) ? arr : [])
      .filter((e: any) => e && typeof e.id === "string" && typeof e.summary === "string")
      .slice(-STORY_CAPS.layerItems);
  const s: StoryState = {
    version: 2,
    seq: Math.max(0, Math.floor(finite(raw.seq))),
    active: (Array.isArray(raw.active) ? raw.active : [])
      .map(sanitizeRecord).filter(Boolean)
      .filter((r: StoryRecord) => r.status === "active")
      .slice(-STORY_CAPS.active) as StoryRecord[],
    history: (Array.isArray(raw.history) ? raw.history : [])
      .map(sanitizeRecord).filter(Boolean)
      .slice(-STORY_CAPS.history) as StoryRecord[],
    templateCooldownUntil: (raw.templateCooldownUntil
      && typeof raw.templateCooldownUntil === "object") ? raw.templateCooldownUntil : {},
    participantCooldownUntil: (raw.participantCooldownUntil
      && typeof raw.participantCooldownUntil === "object") ? raw.participantCooldownUntil : {},
    counters: { started: 0, completed: 0, cancelled: 0, decisions: 0,
      ...(raw.counters || {}) },
    layers: {
      micro: cleanLayer(rawLayers.micro),
      life: cleanLayer(rawLayers.life),
      world: cleanLayer(rawLayers.world),
    },
    archive: (Array.isArray(raw.archive) ? raw.archive : [])
      .filter((e: any) => e && typeof e.id === "string" && typeof e.summary === "string")
      .slice(-STORY_CAPS.archiveItems),
    syncedEventIds: (Array.isArray(raw.syncedEventIds) ? raw.syncedEventIds : [])
      .filter((id: any) => typeof id === "string")
      .slice(-STORY_CAPS.syncedIds),
    lastLayerSyncTick: typeof raw.lastLayerSyncTick === "string" ? raw.lastLayerSyncTick : "",
  };
  for (const k of ["started", "completed", "cancelled", "decisions"] as const)
    s.counters[k] = Math.max(0, Math.floor(finite(s.counters[k])));
  pruneCooldowns(s.templateCooldownUntil, yearOf(g));
  pruneCooldowns(s.participantCooldownUntil, yearOf(g));
  g.hse.story = s;
  return s;
}

/* ---------- Template storyline ---------- */
type StoryChoiceDef = {
  id: string; label: string; outcome: string; kind: string;
  cash?: number; stats?: Record<string, number>; rel?: number; trust?: number;
  opportunity?: string; next: "next" | "complete" | "cancel";
  npc?: { bahagia?: number; kesihatan?: number; prestasi?: number; cash?: number;
    debt?: number; salaryPct?: number; business?: "buka" | "tutup"; moveHome?: boolean };
};
type StoryStageDef = { title: string; texts: string[]; choices: StoryChoiceDef[] };
type Candidate = { participants: string[]; severity: number; cause: string; origin: string };
type StoryTemplate = {
  id: string; category: StoryCategory; role: string; minAge: number; maxAge: number;
  player: boolean; priority: number; sameState?: boolean; excludes?: string[];
  find: (g: any) => Candidate | null; stages: StoryStageDef[];
};
const npcById = (g: any, id: string) => (g.npcs || []).find((n: any) => n.id === id);
const aliveNpcs = (g: any) => (g.npcs || []).filter((n: any) => n && n.alive && !n.left);
const firstNpc = (g: any, pred: (n: any) => boolean) =>
  aliveNpcs(g).filter(pred).sort((a: any, b: any) =>
    (b.closeness || 0) - (a.closeness || 0))[0];
const debtOf = (g: any) => finite(g.debtFamily) + finite(g.debtCard);
const worldEco = (g: any) => g.worldState?.economy || {};
const worldArea = (g: any) => g.worldState?.area || {};

const TEMPLATES: StoryTemplate[] = [
  { id: "hutang-menekan", category: "personal", role: "pemain", minAge: 18, maxAge: 75,
    player: true, priority: 70, excludes: ["harga-naik-keluarga"],
    find: g => debtOf(g) >= 2500 || (finite(g.ptptn) >= 20000 && g.job)
      ? { participants: ["player"], severity: Math.min(90, 45 + debtOf(g) / 200),
          cause: debtOf(g) >= 2500 ? "hutang-terkumpul" : "bayaran-pinjaman-belajar",
          origin: "kewangan pemain" } : null,
    stages: [
      { title: "Hutang mula terasa",
        texts: ["Bil dan bayaran bulan ni buat kau sedar hutang yang terkumpul bukan lagi angka kecil. Setiap kali gaji masuk, sebahagian terus hilang sebelum sempat bernafas.",
          "Kau duduk kira semula hutang kau malam ni. Jumlahnya boleh diurus, tapi kalau dibiarkan, ia akan mula tentukan pilihan hidup kau."],
        choices: [
          { id: "susun", label: "Susun pelan bayaran ikut kemampuan", kind: "berdisiplin",
            outcome: "Kau senaraikan semua bayaran dan tetapkan jumlah tetap setiap bulan. Perlahan, tapi jelas.", stats: { disiplin: 3, kebahagiaan: 1 }, next: "next" },
          { id: "bayar-lebih", label: "Bayar lebih bulan ni, ikat perut sikit", kind: "berkorban", cash: -400,
            outcome: "Kau kurangkan belanja dan bayar lebih. Dompet nipis, tapi kepala rasa ringan sikit.", stats: { disiplin: 2, kebahagiaan: -1 }, next: "next" },
          { id: "tangguh", label: "Tangguh dulu, hidup macam biasa", kind: "mengelak",
            outcome: "Kau tolak tepi hal ni. Bulan ni tenang, tapi jumlah yang sama menunggu bulan depan.", stats: { kebahagiaan: 1, disiplin: -2 }, next: "next" } ] },
      { title: "Pelan yang diuji",
        texts: ["Beberapa bulan berlalu. Ada bulan yang lancar, ada bulan yang tersangkut bila belanja tak dijangka datang. Persoalannya sekarang sama ada kau kekalkan rentak atau lepaskan."],
        choices: [
          { id: "kekal", label: "Kekalkan bayaran walau perlahan", kind: "berdisiplin",
            outcome: "Kau kekal dengan pelan asal. Baki hutang mula nampak bergerak turun dengan nyata.", stats: { disiplin: 3, reputasi: 1 }, opportunity: "disiplin-kewangan", next: "next" },
          { id: "minta-tempoh", label: "Bincang minta tempoh yang lebih ringan", kind: "berunding",
            outcome: "Kau berterus terang dan minta jadual yang lebih mampu. Malu sekejap, tapi tekanan berkurang.", stats: { kebahagiaan: 2, reputasi: -1 }, next: "next" },
          { id: "lepaskan", label: "Lepaskan pelan, bayar bila ada duit", kind: "mengelak",
            outcome: "Pelan itu terbiar. Bayaran jadi ikut nasib, dan hutang kekal jadi beban senyap.", stats: { disiplin: -3, kebahagiaan: -2 }, next: "complete" } ] },
      { title: "Nafas yang lebih lega",
        texts: ["Hutang kau belum hilang sepenuhnya, tapi ia tidak lagi mengawal setiap keputusan. Kau mula nampak ruang untuk simpan sikit demi sikit."],
        choices: [
          { id: "tabung", label: "Mula tabung kecil untuk kecemasan", kind: "berdisiplin", cash: -200,
            outcome: "Kau asingkan sedikit setiap bulan. Kecil, tapi ini kali pertama kau rasa ada penampan.", stats: { disiplin: 2, kebahagiaan: 3 }, opportunity: "tabung-kecemasan", next: "complete" },
          { id: "raikan", label: "Raikan sikit, kau dah berusaha lama", kind: "meraikan", cash: -150,
            outcome: "Kau belanja diri dan orang terdekat makan sedap. Sekali-sekala, usaha pun perlu dihargai.", stats: { kebahagiaan: 3 }, next: "complete" } ] } ] },
  { id: "kerjaya-tepu", category: "personal", role: "pemain", minAge: 21, maxAge: 58,
    player: true, priority: 55,
    find: g => g.job && finite(g.job.yearsExp) >= 4 && !g.retired
      ? { participants: ["player"], severity: 50 + Math.min(30, finite(g.job.yearsExp) * 2),
          cause: finite(g.flags?.peluang_latihan) > 0 ? "selepas-latihan" : "rutin-bertahun",
          origin: "pekerjaan pemain" } : null,
    stages: [
      { title: "Kerja yang sama, hari yang sama",
        texts: ["Kau dah lama buat kerja yang sama sampai boleh buat sambil pejam mata. Selamat, tapi ada rasa tepu yang makin kerap datang waktu pagi."],
        choices: [
          { id: "latihan", label: "Ambil latihan untuk naikkan kemahiran", kind: "melabur-diri", cash: -300,
            outcome: "Kau daftar latihan dan mula belajar benda baharu selepas waktu kerja. Penat, tapi otak rasa hidup semula.", stats: { kepintaran: 3, disiplin: 2 }, opportunity: "latihan", next: "next" },
          { id: "minta-tugas", label: "Minta tugas yang lebih mencabar", kind: "berani",
            outcome: "Kau beranikan diri minta tanggungjawab baharu. Orang atasan nampak kesungguhan kau.", stats: { reputasi: 2, disiplin: 1 }, next: "next" },
          { id: "selesa", label: "Kekal selesa, tak payah ubah apa-apa", kind: "mengelak",
            outcome: "Kau pilih tenang. Rutin kekal, dan rasa tepu itu pun kekal sama.", stats: { kebahagiaan: 1, kepintaran: -1 }, next: "next" } ] },
      { title: "Peluang yang terbuka",
        texts: ["Usaha kau mula disebut orang. Ada peluang untuk langkah seterusnya, tapi ia perlukan kau keluar dari zon selesa yang dah lama kau duduk."],
        choices: [
          { id: "ambil", label: "Ambil peluang itu", kind: "berani",
            outcome: "Kau sahut cabaran baharu. Minggu pertama kelam-kabut, tapi kau rasa diri kau bergerak lagi.", stats: { reputasi: 3, kebahagiaan: 2, disiplin: 1 }, opportunity: "kerjaya-naik", next: "complete" },
          { id: "tunggu", label: "Tunggu masa yang lebih sesuai", kind: "berhati-hati",
            outcome: "Kau tangguhkan. Peluang itu pergi ke orang lain, tapi hidup kau kekal stabil.", stats: { kebahagiaan: -1, disiplin: 1 }, next: "complete" } ] } ] },
  { id: "kesihatan-merosot", category: "personal", role: "pemain", minAge: 18, maxAge: 90,
    player: true, priority: 65,
    find: g => finite(g.stats?.kesihatan, 70) < 45
      ? { participants: ["player"], severity: 95 - finite(g.stats.kesihatan),
          cause: g.age >= 60 ? "usia-dan-badan" : "gaya-hidup", origin: "kesihatan pemain" } : null,
    stages: [
      { title: "Badan mula bagi isyarat",
        texts: ["Badan kau kerap bagi isyarat kebelakangan ni — cepat penat, tidur tak lena, dan benda kecil pun terasa berat."],
        choices: [
          { id: "periksa", label: "Pergi periksa dan dengar nasihat doktor", kind: "bertindak", cash: -120,
            outcome: "Kau buat pemeriksaan dan dapat gambaran jelas apa yang perlu diubah. Risau berkurang bila tahu puncanya.", stats: { kesihatan: 3, kepintaran: 1 }, next: "next" },
          { id: "ubah-rutin", label: "Ubah rutin makan dan gerak badan", kind: "berdisiplin",
            outcome: "Kau mula jalan pagi dan jaga makan. Perubahan kecil, tapi badan mula balas baik.", stats: { kesihatan: 2, disiplin: 2 }, next: "next" },
          { id: "abaikan", label: "Abaikan, nanti baik sendiri", kind: "mengelak",
            outcome: "Kau teruskan macam biasa. Isyarat badan itu tidak hilang, cuma kau buat tak dengar.", stats: { kesihatan: -2 }, next: "next" } ] },
      { title: "Rentak baharu",
        texts: ["Beberapa bulan dengan rentak baharu, kau mula perasan bezanya. Soalnya sama ada rentak ni kekal bila hidup jadi sibuk semula."],
        choices: [
          { id: "kekalkan", label: "Kekalkan rentak, jadikan tabiat", kind: "berdisiplin",
            outcome: "Tabiat baharu melekat. Badan lebih ringan dan kepala pun lebih jernih.", stats: { kesihatan: 3, kebahagiaan: 2 }, next: "complete" },
          { id: "longgar", label: "Longgarkan sikit, hidup perlu dinikmati", kind: "seimbang",
            outcome: "Kau longgarkan tanpa lepaskan terus. Seimbang itu pun satu bentuk jaga diri.", stats: { kesihatan: 1, kebahagiaan: 2 }, next: "complete" } ] } ] },
  { id: "belajar-tertekan", category: "personal", role: "pemain", minAge: 17, maxAge: 35,
    player: true, priority: 50,
    find: g => g.studying
      ? { participants: ["player"], severity: 55,
          cause: finite(g.ptptn) > 0 || finite(g.ptptnAccum) > 0 ? "kos-belajar" : "tekanan-peperiksaan",
          origin: "pengajian pemain" } : null,
    stages: [
      { title: "Semester yang menekan",
        texts: ["Tugasan bertimbun dan peperiksaan makin dekat. Kawan-kawan nampak tenang, tapi kau tahu masing-masing simpan risau sendiri."],
        choices: [
          { id: "jadual", label: "Buat jadual ulang kaji dan ikut betul-betul", kind: "berdisiplin",
            outcome: "Kau susun masa dan ikut jadual. Tekanan masih ada, tapi sekarang ia ada bentuk.", stats: { kepintaran: 3, disiplin: 2, kebahagiaan: -1 }, next: "next" },
          { id: "kumpulan", label: "Belajar berkumpulan dengan kawan", kind: "sosial",
            outcome: "Belajar sama-sama buat benda susah jadi boleh faham, dan gelak tawa pun ada.", stats: { kepintaran: 2, kebahagiaan: 2 }, next: "next" },
          { id: "larikan", label: "Larikan diri, main sampai lupa", kind: "mengelak",
            outcome: "Kau lupakan sekejap. Bila kembali, timbunan itu masih menunggu, lebih tinggi.", stats: { kebahagiaan: 1, disiplin: -2 }, next: "next" } ] },
      { title: "Hujung semester",
        texts: ["Peperiksaan dah lepas. Apa pun keputusannya, semester ni ajar kau sesuatu pasal cara kau hadapi tekanan."],
        choices: [
          { id: "refleksi", label: "Catat apa yang berkesan untuk semester depan", kind: "berdisiplin",
            outcome: "Kau simpan cara yang menjadi. Semester depan kau mula dengan lebih yakin.", stats: { kepintaran: 2, disiplin: 2 }, opportunity: "cara-belajar", next: "complete" },
          { id: "rehat", label: "Rehat puas-puas dulu", kind: "meraikan",
            outcome: "Kau rehat tanpa rasa bersalah. Badan dan otak memang perlukan itu.", stats: { kebahagiaan: 3, kesihatan: 1 }, next: "complete" } ] } ] },
  { id: "bisnes-goyang", category: "personal", role: "pemain", minAge: 18, maxAge: 70,
    player: true, priority: 60,
    find: g => g.flags?.ada_bisnes && finite(g.businessState?.lastProfit) < 0
      ? { participants: ["player"], severity: 65,
          cause: finite(worldEco(g).businessHealth, 50) < 45 ? "pasaran-lembap" : "kos-meningkat",
          origin: "perniagaan pemain" } : null,
    stages: [
      { title: "Bisnes mula goyang",
        texts: ["Jualan perlahan dan kos pula naik. Bisnes kau belum jatuh, tapi setiap bulan terasa macam berjalan atas tali."],
        choices: [
          { id: "kecilkan-kos", label: "Kecilkan kos, fokus yang paling laku", kind: "bertindak",
            outcome: "Kau potong yang tidak perlu dan fokus pada pelanggan tetap. Nafas bisnes jadi lebih panjang.", stats: { disiplin: 2, kepintaran: 1 }, next: "next" },
          { id: "promosi", label: "Buat promosi untuk tarik pelanggan baharu", kind: "berani", cash: -350,
            outcome: "Kau labur sikit untuk promosi. Ada muka baharu yang mula datang dan kembali.", stats: { reputasi: 2, kebahagiaan: 1 }, next: "next" },
          { id: "tunggu", label: "Tunggu pasaran pulih sendiri", kind: "mengelak",
            outcome: "Kau menunggu. Bulan berlalu dan keadaan tidak banyak berubah.", stats: { kebahagiaan: -2 }, next: "next" } ] },
      { title: "Keputusan besar",
        texts: ["Keadaan bisnes sekarang lebih jelas. Kau perlu tentukan sama ada teruskan dengan cara baharu atau kecilkan langkah."],
        choices: [
          { id: "teruskan", label: "Teruskan dengan cara baharu", kind: "berani",
            outcome: "Kau teruskan dengan lebih berhati-hati. Bisnes kecil, tapi teguh.", stats: { reputasi: 2, disiplin: 2 }, opportunity: "bisnes-teguh", next: "complete" },
          { id: "kecilkan", label: "Kecilkan bisnes jadi sampingan", kind: "berhati-hati",
            outcome: "Kau kecilkan skala supaya hidup tidak terikat sepenuhnya pada bisnes.", stats: { kebahagiaan: 2, reputasi: -1 }, next: "complete" } ] } ] },
  { id: "pencen-bermakna", category: "personal", role: "pemain", minAge: 58, maxAge: 95,
    player: true, priority: 45,
    find: g => g.retired
      ? { participants: ["player"], severity: 45, cause: "masa-lapang-baharu",
          origin: "persaraan pemain" } : null,
    stages: [
      { title: "Hari yang panjang",
        texts: ["Sejak bersara, hari terasa panjang. Ada masa yang dulu kau idamkan, tapi kadang-kadang masa itu terasa kosong."],
        choices: [
          { id: "komuniti", label: "Sertai aktiviti komuniti setempat", kind: "sosial",
            outcome: "Kau mula kenal muka-muka baharu dan hari ada tempat untuk dituju.", stats: { kebahagiaan: 3, reputasi: 1 }, next: "next" },
          { id: "hobi", label: "Hidupkan semula hobi lama", kind: "melabur-diri", cash: -100,
            outcome: "Hobi lama yang tertangguh bertahun-tahun akhirnya dapat masa juga.", stats: { kebahagiaan: 3, kesihatan: 1 }, next: "next" },
          { id: "duduk", label: "Duduk rumah sahaja, rehat puas-puas", kind: "mengelak",
            outcome: "Kau rehat. Tenang, tapi hari-hari mula terasa sama.", stats: { kesihatan: -1, kebahagiaan: -1 }, next: "next" } ] },
      { title: "Rentak usia emas",
        texts: ["Rentak baharu mula terbentuk. Orang sekeliling pun mula perasan kau lebih ceria kebelakangan ni."],
        choices: [
          { id: "kongsi", label: "Kongsi pengalaman dengan orang muda", kind: "sosial",
            outcome: "Cerita dan nasihat kau dihargai. Pengalaman bertahun-tahun rupanya ada nilainya.", stats: { reputasi: 3, kebahagiaan: 2 }, next: "complete" },
          { id: "nikmati", label: "Nikmati rentak sendiri tanpa tergesa", kind: "seimbang",
            outcome: "Kau nikmati hari dengan cara kau. Itu pun satu pencapaian.", stats: { kebahagiaan: 2 }, next: "complete" } ] } ] },
  { id: "ibu-bapa-uzur", category: "family", role: "ibu-bapa", minAge: 12, maxAge: 80,
    player: true, priority: 75,
    find: g => {
      const p = [g.mother, g.father].find((x: any) => x?.alive && finite(x.health, 70) < 45);
      return p ? { participants: ["player", p === g.mother ? "mother" : "father"],
        severity: 100 - finite(p.health), cause: "kesihatan-ibu-bapa",
        origin: "keluarga pemain" } : null;
    },
    stages: [
      { title: "{nama} makin uzur",
        texts: ["{nama} nampak makin lemah kebelakangan ni. Langkah perlahan, selera pun kurang. Keluarga mula bercakap pasal giliran menjaga."],
        choices: [
          { id: "giliran", label: "Susun giliran jaga dengan keluarga", kind: "menyokong",
            outcome: "Kau susun giliran supaya tiada siapa tanggung seorang diri. {nama} pun rasa lebih tenang.", stats: { kebahagiaan: 1, reputasi: 2 }, rel: 4, next: "next" },
          { id: "tanggung", label: "Tanggung sendiri setakat mampu", kind: "berkorban", cash: -250,
            outcome: "Kau ambil tanggungjawab besar. Penat, tapi {nama} rasa dijaga.", stats: { kesihatan: -1, kebahagiaan: 1 }, rel: 5, next: "next" },
          { id: "jauh", label: "Kau jauh, hanya mampu telefon", kind: "mengelak",
            outcome: "Kau telefon selalu, tapi rasa bersalah itu tetap ada setiap kali letak telefon.", stats: { kebahagiaan: -2 }, rel: -2, next: "next" } ] },
      { title: "Masa yang berharga",
        texts: ["Keadaan {nama} stabil buat masa ni. Masa bersama terasa lebih berharga daripada dulu, dan cerita lama mula keluar satu-satu."],
        choices: [
          { id: "dengar", label: "Luangkan masa dengar cerita lama {nama}", kind: "menyokong",
            outcome: "Kau dengar cerita yang tak pernah kau dengar. Ada bahagian hidup {nama} yang baru kau kenal.", stats: { kebahagiaan: 3, kepintaran: 1 }, rel: 4, next: "complete" },
          { id: "urus", label: "Fokus urus ubat dan temujanji", kind: "bertindak", cash: -150,
            outcome: "Semua temujanji tersusun. Keluarga lega ada orang yang pegang urusan ni.", stats: { disiplin: 2, reputasi: 1 }, rel: 3, next: "complete" } ] } ] },
  { id: "pasangan-jarak", category: "family", role: "pasangan", minAge: 18, maxAge: 85,
    player: true, priority: 68,
    find: g => {
      const sp = g.spouseId ? npcById(g, g.spouseId) : null;
      return sp?.alive && !sp.left && finite(sp.closeness, 60) < 55
        ? { participants: ["player", sp.id], severity: 80 - finite(sp.closeness),
            cause: g.job ? "sibuk-kerja" : "rutin-harian", origin: "hubungan pemain" } : null;
    },
    stages: [
      { title: "Rasa jauh dengan {nama}",
        texts: ["Kau dan {nama} masih serumah, tapi berbual pun makin kurang. Masing-masing sibuk, dan jarak kecil itu mula terasa."],
        choices: [
          { id: "bincang", label: "Bincang terus terang tanpa tuduh sesiapa", kind: "berunding",
            outcome: "Perbualan yang lama tertangguh akhirnya berlaku. Tak semua selesai, tapi pintu terbuka semula.", stats: { kebahagiaan: 2 }, rel: 5, trust: 3, next: "next" },
          { id: "masa", label: "Curi masa berdua hujung minggu ni", kind: "menyokong", cash: -150,
            outcome: "Kau berdua keluar tanpa telefon. Gelak lama itu rupanya masih ada.", stats: { kebahagiaan: 3 }, rel: 4, next: "next" },
          { id: "biar", label: "Biarkan, nanti ok sendiri", kind: "mengelak",
            outcome: "Kau biarkan. Senyap di rumah makin panjang.", stats: { kebahagiaan: -2 }, rel: -3, trust: -2, next: "next" } ] },
      { title: "Belajar semula",
        texts: ["Kau dan {nama} mula belajar semula cara masing-masing. Ada hari baik, ada hari lama yang berulang, tapi usaha itu nampak."],
        choices: [
          { id: "tabiat", label: "Jadikan masa berdua tabiat mingguan", kind: "menyokong",
            outcome: "Tabiat kecil itu mengikat semula. Rumah terasa lebih hangat.", stats: { kebahagiaan: 3 }, rel: 4, trust: 2, next: "complete" },
          { id: "ruang", label: "Bagi ruang masing-masing, tanpa jauh hati", kind: "seimbang",
            outcome: "Kau berdua belajar bahawa ruang bukan bermakna jauh.", stats: { kebahagiaan: 2 }, rel: 2, next: "complete" } ] } ] },
  { id: "anak-sekolah", category: "family", role: "anak", minAge: 24, maxAge: 70,
    player: true, priority: 52,
    find: g => {
      const kid = firstNpc(g, n => n.relationToPlayer === "Anak" && n.age >= 7 && n.age <= 17);
      return kid ? { participants: ["player", kid.id], severity: 50,
        cause: kid.age >= 13 ? "remaja-sekolah" : "sekolah-rendah",
        origin: "keluarga pemain" } : null;
    },
    stages: [
      { title: "{nama} dan sekolahnya",
        texts: ["{nama} mula tunjuk minat dan perangai baharu di sekolah. Ada benda yang dia cerita, ada benda yang dia simpan."],
        choices: [
          { id: "teman", label: "Teman dan tanya khabar sekolah selalu", kind: "menyokong",
            outcome: "{nama} mula cerita lebih banyak. Kau kenal dunia kecil dia dengan lebih dekat.", stats: { kebahagiaan: 2 }, rel: 4, next: "next" },
          { id: "tekan", label: "Tekan supaya keputusan sentiasa cemerlang", kind: "menekan",
            outcome: "Keputusan dijaga, tapi {nama} makin kurang bercerita.", stats: { reputasi: 1, kebahagiaan: -1 }, rel: -3, next: "next" },
          { id: "bebas", label: "Biar dia urus sendiri", kind: "mengelak",
            outcome: "{nama} belajar berdikari, tapi ada masa dia perlukan kau dan kau tak perasan.", stats: {}, rel: -1, next: "next" } ] },
      { title: "Membesar depan mata",
        texts: ["{nama} makin besar dan mula ada pendapat sendiri. Hubungan kau berdua sedang berubah bentuk."],
        choices: [
          { id: "dengar", label: "Dengar pendapat dia sebelum nasihat", kind: "menyokong",
            outcome: "{nama} rasa dihormati. Nasihat kau pun lebih didengar lepas tu.", stats: { kebahagiaan: 2 }, rel: 4, trust: 2, next: "complete" },
          { id: "peraturan", label: "Ketatkan peraturan rumah", kind: "menekan",
            outcome: "Rumah lebih teratur, tapi ada jarak kecil yang terbentuk.", stats: { disiplin: 1 }, rel: -2, next: "complete" } ] } ] },
  { id: "keluarga-renggang", category: "family", role: "adik-beradik", minAge: 13, maxAge: 85,
    player: true, priority: 48,
    find: g => {
      const sib = firstNpc(g, n => n.relationToPlayer === "Adik-beradik"
        && finite(n.closeness, 60) < 45);
      return sib ? { participants: ["player", sib.id], severity: 75 - finite(sib.closeness),
        cause: "lama-tidak-berhubung", origin: "keluarga pemain" } : null;
    },
    stages: [
      { title: "Lama tak berhubung dengan {nama}",
        texts: ["Kau sedar dah lama kau tak betul-betul berbual dengan {nama}. Mesej pun sekadar yang perlu sahaja."],
        choices: [
          { id: "hubungi", label: "Hubungi dulu, ajak jumpa makan", kind: "menyokong", cash: -80,
            outcome: "Mula-mula kekok, lepas tu cerita lama keluar sendiri. Jarak itu rupanya boleh dirapatkan.", stats: { kebahagiaan: 2 }, rel: 5, next: "next" },
          { id: "tunggu", label: "Tunggu dia hubungi dulu", kind: "mengelak",
            outcome: "Kau menunggu. Telefon tetap senyap.", stats: { kebahagiaan: -1 }, rel: -2, next: "next" } ] },
      { title: "Ikatan yang dirapatkan",
        texts: ["Hubungan kau dengan {nama} mula cair semula. Keluarga pun perasan perubahan itu masa berkumpul."],
        choices: [
          { id: "kekalkan", label: "Kekalkan berhubung, jangan hilang lagi", kind: "menyokong",
            outcome: "Kau berdua janji takkan biar lama senyap lagi. Janji kecil yang bermakna.", stats: { kebahagiaan: 2 }, rel: 3, trust: 2, next: "complete" },
          { id: "biasa", label: "Biar mengalir macam biasa", kind: "seimbang",
            outcome: "Hubungan kekal mesra tanpa dipaksa.", stats: { kebahagiaan: 1 }, rel: 1, next: "complete" } ] } ] },
  { id: "kawasan-tidak-selamat", category: "community", role: "jiran", minAge: 13, maxAge: 90,
    player: true, priority: 58,
    find: g => finite(worldEco(g).crime, 34) > 52
      ? { participants: ["player"], severity: finite(worldEco(g).crime),
          cause: "kecurian-kecil", origin: "kawasan pemain" } : null,
    stages: [
      { title: "Kawasan makin tak tenteram",
        texts: ["Kes kecurian kecil di kawasan kau buat jiran-jiran mula risau. Pagar dikunci awal dan orang mula tengok-tengokkan rumah sebelah."],
        choices: [
          { id: "rondaan", label: "Sertai rondaan komuniti", kind: "menyokong",
            outcome: "Kau ikut rondaan malam. Kawasan rasa lebih terjaga dan jiran makin kenal.", stats: { reputasi: 3, kesihatan: 1 }, next: "next" },
          { id: "kunci", label: "Kukuhkan keselamatan rumah sendiri", kind: "berhati-hati", cash: -200,
            outcome: "Kau tambah kunci dan lampu. Rumah rasa lebih selamat.", stats: { kebahagiaan: 1 }, next: "next" },
          { id: "diam", label: "Diam sahaja, bukan urusan kau", kind: "mengelak",
            outcome: "Kau buat tak tahu. Risau itu tetap ada setiap kali balik lewat.", stats: { kebahagiaan: -1 }, next: "next" } ] },
      { title: "Jiran yang bersatu",
        texts: ["Usaha penduduk mula nampak hasil. Kawasan terasa lebih hidup dan orang lebih berani tegur menegur."],
        choices: [
          { id: "terus", label: "Teruskan terlibat dalam komuniti", kind: "menyokong",
            outcome: "Nama kau mula dikenali sebagai jiran yang boleh diharap.", stats: { reputasi: 2, kebahagiaan: 2 }, opportunity: "komuniti", next: "complete" },
          { id: "undur", label: "Undur perlahan, bagi orang lain pula", kind: "seimbang",
            outcome: "Kau undur dengan baik. Usaha itu diteruskan orang lain.", stats: { kebahagiaan: 1 }, next: "complete" } ] } ] },
  { id: "habitat-kawasan", category: "community", role: "penduduk", minAge: 10, maxAge: 90,
    player: true, priority: 42,
    find: g => finite(worldArea(g).habitat, 50) < 38
      ? { participants: ["player"], severity: 80 - finite(worldArea(g).habitat),
          cause: "sungai-dan-pokok-tertekan", origin: "kawasan pemain" } : null,
    stages: [
      { title: "Sungai dan pokok kawasan kau",
        texts: ["Pokok pinggir kawasan makin kurang dan sungai pun tak sejernih dulu. Budak-budak sekarang tak kenal tempat kau bermain dulu."],
        choices: [
          { id: "gotong", label: "Sertai gotong-royong bersihkan kawasan", kind: "menyokong",
            outcome: "Sehari bergotong-royong, tebing sungai nampak lain. Penat yang berbaloi.", stats: { kesihatan: 1, reputasi: 2, kebahagiaan: 2 }, next: "next" },
          { id: "tanam", label: "Tanam pokok di halaman sendiri", kind: "bertindak", cash: -60,
            outcome: "Pokok kecil itu kau jaga setiap pagi. Perlahan-lahan ia membesar.", stats: { kebahagiaan: 2 }, next: "next" },
          { id: "biar", label: "Biar pihak berkuasa uruskan", kind: "mengelak",
            outcome: "Kau menunggu. Keadaan kekal macam tu juga.", stats: {}, next: "next" } ] },
      { title: "Hijau yang kembali",
        texts: ["Kawasan hijau mula pulih sikit demi sikit. Burung pun mula kedengaran semula waktu pagi."],
        choices: [
          { id: "jaga", label: "Terus jaga kawasan hijau tu", kind: "menyokong",
            outcome: "Usaha kecil yang berterusan rupanya mengubah kawasan.", stats: { reputasi: 2, kebahagiaan: 2 }, next: "complete" },
          { id: "nikmati", label: "Nikmati hasil usaha penduduk", kind: "meraikan",
            outcome: "Kau duduk bawah pokok yang dulu kau tanam. Rasa puas itu lain macam.", stats: { kebahagiaan: 2 }, next: "complete" } ] } ] },
  { id: "banjir-kawasan", category: "community", role: "penduduk", minAge: 8, maxAge: 95,
    player: true, priority: 72,
    find: g => g.worldState?.floodThisYear
      ? { participants: ["player"], severity: 70, cause: "air-naik",
          origin: "cuaca kawasan pemain" } : null,
    stages: [
      { title: "Air naik di kawasan kau",
        texts: ["Air naik lebih cepat daripada biasa tahun ni. Barang di tingkat bawah kena alih dan jiran-jiran mula saling bantu."],
        choices: [
          { id: "tolong", label: "Tolong jiran alihkan barang", kind: "menyokong",
            outcome: "Kau basah kuyup tolong angkat barang jiran. Letih, tapi hubungan kejiranan jadi rapat.", stats: { reputasi: 3, kesihatan: -1, kebahagiaan: 1 }, next: "next" },
          { id: "jaga-rumah", label: "Fokus selamatkan barang rumah sendiri", kind: "berhati-hati",
            outcome: "Barang penting selamat. Kau tengok air dari tangga sambil kira kerugian.", stats: { disiplin: 1 }, next: "next" } ] },
      { title: "Selepas air surut",
        texts: ["Air surut dan kerja membersih bermula. Lumpur di mana-mana, tapi semangat penduduk pun nampak."],
        choices: [
          { id: "bersih", label: "Sertai bersih-bersih kawasan", kind: "menyokong",
            outcome: "Kawasan kembali bersih lebih cepat sebab semua turun tangan.", stats: { reputasi: 2, kebahagiaan: 2 }, next: "complete" },
          { id: "sedia", label: "Sediakan beg kecemasan untuk musim depan", kind: "berhati-hati", cash: -120,
            outcome: "Kau sediakan keperluan asas dalam satu beg. Rasa lebih bersedia.", stats: { disiplin: 2 }, opportunity: "sedia-bencana", next: "complete" } ] } ] },
  { id: "kerja-susah-negara", category: "national", role: "pencari-kerja", minAge: 18, maxAge: 60,
    player: true, priority: 62,
    find: g => finite(worldEco(g).jobOpportunities, 52) < 42 && !g.retired
      ? { participants: ["player"], severity: 90 - finite(worldEco(g).jobOpportunities),
          cause: "peluang-kerja-ketat", origin: "ekonomi negara" } : null,
    stages: [
      { title: "Kerja makin susah dapat",
        texts: ["Berita dan orang sekeliling cakap benda yang sama: peluang kerja makin ketat. Yang ada kerja pun mula berhati-hati."],
        choices: [
          { id: "kemahiran", label: "Tambah kemahiran supaya lebih laku", kind: "melabur-diri", cash: -250,
            outcome: "Kau belajar kemahiran yang orang cari. Peluang kau nampak lebih luas.", stats: { kepintaran: 3, disiplin: 1 }, opportunity: "kemahiran", next: "next" },
          { id: "jimat", label: "Jimat dan kukuhkan simpanan", kind: "berhati-hati",
            outcome: "Kau ketatkan belanja. Simpanan jadi penampan kalau apa-apa berlaku.", stats: { disiplin: 2, kebahagiaan: -1 }, next: "next" },
          { id: "risau", label: "Risau sahaja tanpa buat apa-apa", kind: "mengelak",
            outcome: "Risau tanpa tindakan buat tidur pun tak lena.", stats: { kebahagiaan: -2 }, next: "next" } ] },
      { title: "Mengharungi musim ketat",
        texts: ["Musim ketat belum berakhir, tapi kau dah ada cara sendiri untuk laluinya. Orang sekeliling mula tanya macam mana kau kekal tenang."],
        choices: [
          { id: "kongsi", label: "Kongsi peluang dan ilmu dengan kawan", kind: "menyokong",
            outcome: "Kau tolong kawan yang sedang cari kerja. Jasa itu diingati lama.", stats: { reputasi: 3, kebahagiaan: 2 }, next: "complete" },
          { id: "fokus", label: "Fokus kukuhkan kedudukan sendiri", kind: "berhati-hati",
            outcome: "Kau jaga kedudukan sendiri dulu. Itu pun tanggungjawab.", stats: { disiplin: 2 }, next: "complete" } ] } ] },
  { id: "harga-naik-keluarga", category: "national", role: "isi-rumah", minAge: 18, maxAge: 85,
    player: true, priority: 56, excludes: ["hutang-menekan"],
    find: g => finite(worldEco(g).costIndex, 50) > 68
      || g.economy?.state === "harga-naik"
      ? { participants: ["player"], severity: Math.min(85, finite(worldEco(g).costIndex, 60)),
          cause: "harga-barang-naik", origin: "ekonomi negara" } : null,
    stages: [
      { title: "Harga barang makin terasa",
        texts: ["Troli yang sama, jumlah di kaunter makin besar. Kau mula perasan setiap sen yang keluar."],
        choices: [
          { id: "senarai", label: "Belanja ikut senarai, masak di rumah", kind: "berdisiplin",
            outcome: "Masak di rumah jimat banyak, dan makanan pun lebih terjaga.", stats: { disiplin: 2, kesihatan: 1 }, next: "next" },
          { id: "pendapatan", label: "Cari pendapatan sampingan kecil", kind: "bertindak",
            outcome: "Pendapatan sampingan kecil-kecilan bantu tampung kenaikan harga.", stats: { disiplin: 1, kebahagiaan: 1 }, opportunity: "sampingan", next: "next" },
          { id: "kekal", label: "Kekal cara lama, harap harga turun", kind: "mengelak",
            outcome: "Harga tak turun. Simpanan pula yang makin nipis.", stats: { kebahagiaan: -1 }, next: "next" } ] },
      { title: "Cara baharu berbelanja",
        texts: ["Cara baharu kau mula jadi kebiasaan. Belanja terkawal tanpa rasa hidup terlalu sempit."],
        choices: [
          { id: "kekalkan", label: "Kekalkan cara berjimat yang menjadi", kind: "berdisiplin",
            outcome: "Tabiat berjimat melekat. Kau rasa lebih kawal hidup sendiri.", stats: { disiplin: 2, kebahagiaan: 2 }, next: "complete" },
          { id: "longgar", label: "Longgarkan bila keadaan reda", kind: "seimbang",
            outcome: "Kau longgarkan sikit-sikit. Hidup perlu dinikmati juga.", stats: { kebahagiaan: 2 }, next: "complete" } ] } ] },
  { id: "klinik-sibuk-negara", category: "national", role: "penduduk", minAge: 13, maxAge: 95,
    player: true, priority: 44,
    find: g => finite(worldEco(g).publicHealth, 70) < 52
      ? { participants: ["player"], severity: 85 - finite(worldEco(g).publicHealth),
          cause: "klinik-sibuk", origin: "kesihatan awam" } : null,
    stages: [
      { title: "Klinik kawasan kau sibuk",
        texts: ["Klinik berhampiran penuh kebelakangan ni. Orang lebih kerap datang periksa, dan masa menunggu pun panjang."],
        choices: [
          { id: "periksa-awal", label: "Buat pemeriksaan kesihatan berkala", kind: "bertindak", cash: -80,
            outcome: "Kau periksa awal dan tahu keadaan badan sendiri. Lega bila semua terkawal.", stats: { kesihatan: 2, kepintaran: 1 }, next: "next" },
          { id: "jaga", label: "Jaga makan, tidur dan gerak badan", kind: "berdisiplin",
            outcome: "Tabiat sihat jadi benteng pertama kau.", stats: { kesihatan: 2, disiplin: 1 }, next: "next" },
          { id: "tangguh", label: "Tangguh, klinik sesak sangat", kind: "mengelak",
            outcome: "Kau tangguhkan. Badan yang bagi isyarat kecil terus menunggu.", stats: { kesihatan: -1 }, next: "next" } ] },
      { title: "Sihat itu usaha harian",
        texts: ["Keadaan klinik mula reda. Kau sedar kesihatan bukan benda yang difikir bila sakit sahaja."],
        choices: [
          { id: "tabiat", label: "Jadikan pemeriksaan berkala tabiat", kind: "berdisiplin",
            outcome: "Tabiat itu kekal. Kau rasa lebih yakin dengan badan sendiri.", stats: { kesihatan: 2, kebahagiaan: 1 }, next: "complete" },
          { id: "ajak", label: "Ajak keluarga periksa sama-sama", kind: "menyokong",
            outcome: "Keluarga ikut periksa. Semua lebih tenang.", stats: { kebahagiaan: 2, reputasi: 1 }, next: "complete" } ] } ] },
  /* ----- NPC-driven: berjalan tanpa pemain, kesan terhad & sah ----- */
  { id: "npc-kewangan-sempit", category: "npc", role: "kenalan", minAge: 8, maxAge: 95,
    player: false, priority: 60,
    find: g => {
      const n = firstNpc(g, x => x.age >= 18 && x.age < 65
        && finite(x.debt) + finite(x.ptptn) > 4000 && finite(x.cash) < 800);
      return n ? { participants: [n.id], severity: 65, cause: "hutang-dan-tunai-nipis",
        origin: "keadaan NPC" } : null;
    },
    stages: [
      { title: "{nama} sempit duit", texts: ["{nama} sedang berjimat ketat kebelakangan ni dan jarang keluar lepak."],
        choices: [
          { id: "jimat", label: "Berjimat dan susun bayaran", kind: "berdisiplin", next: "next",
            outcome: "{nama} susun semula belanja dan bayaran hutang.", npc: { debt: -600, bahagia: 1 } },
          { id: "kerja-lebih", label: "Ambil kerja lebih masa", kind: "bertindak", next: "next",
            outcome: "{nama} ambil kerja tambahan untuk tampung keadaan.", npc: { cash: 700, kesihatan: -2 } } ] },
      { title: "{nama} mula stabil", texts: ["Keadaan {nama} nampak lebih terkawal sekarang."],
        choices: [
          { id: "stabil", label: "Kekalkan rentak berjimat", kind: "berdisiplin", next: "complete",
            outcome: "{nama} kekal berjimat dan hutangnya makin berkurang.", npc: { debt: -800, bahagia: 3 } },
          { id: "longgar", label: "Longgarkan belanja semula", kind: "mengelak", next: "complete",
            outcome: "{nama} longgarkan belanja dan tekanan duit datang semula perlahan-lahan.", npc: { debt: 400, bahagia: 1 } } ] } ] },
  { id: "npc-cari-kerja", category: "npc", role: "kenalan", minAge: 8, maxAge: 95,
    player: false, priority: 55,
    find: g => {
      const n = firstNpc(g, x => x.age >= 18 && x.age < 58 && !x.job && !x.business
        && !x.retired && !(x.studyPath && x.studyUntilAge && x.age < x.studyUntilAge));
      return n ? { participants: [n.id], severity: 55, cause: "tiada-kerja-tetap",
        origin: "keadaan NPC" } : null;
    },
    stages: [
      { title: "{nama} cari kerja", texts: ["{nama} sedang bersungguh cari kerja dan kerap tanya khabar peluang."],
        choices: [
          { id: "mohon", label: "Mohon banyak tempat", kind: "bertindak", next: "next",
            outcome: "{nama} hantar banyak permohonan dan mula dipanggil temu duga.", npc: { prestasi: 3 } },
          { id: "kemahiran", label: "Tambah kemahiran dulu", kind: "melabur-diri", next: "next",
            outcome: "{nama} ambil masa tambah kemahiran sebelum mohon lagi.", npc: { prestasi: 2, bahagia: 1 } } ] },
      { title: "Usaha {nama}", texts: ["Usaha {nama} mula membuahkan hasil dari segi keyakinan dan pengalaman."],
        choices: [
          { id: "yakin", label: "Keyakinan naik", kind: "bertindak", next: "complete",
            outcome: "{nama} nampak lebih yakin dan bersedia untuk peluang seterusnya.", npc: { bahagia: 4, prestasi: 2 } },
          { id: "penat", label: "Penat menunggu", kind: "mengelak", next: "complete",
            outcome: "{nama} penat menunggu jawapan, tapi masih belum putus asa.", npc: { bahagia: -3 } } ] } ] },
  { id: "npc-bisnes", category: "npc", role: "peniaga", minAge: 8, maxAge: 95,
    player: false, priority: 50,
    find: g => {
      const n = firstNpc(g, x => x.business && x.age >= 18);
      return n ? { participants: [n.id], severity: 52,
        cause: finite(worldEco(g).businessHealth, 50) < 45 ? "pasaran-lembap" : "bisnes-berkembang",
        origin: "perniagaan NPC" } : null;
    },
    stages: [
      { title: "Bisnes {nama}", texts: ["Bisnes {nama} sedang melalui fasa yang menentukan tahun ni."],
        choices: [
          { id: "kembang", label: "Kembangkan perlahan-lahan", kind: "berani", next: "next",
            outcome: "{nama} kembangkan bisnes sikit demi sikit.", npc: { cash: 900, bahagia: 2 } },
          { id: "bertahan", label: "Bertahan dan kecilkan kos", kind: "berhati-hati", next: "next",
            outcome: "{nama} kecilkan kos supaya bisnes terus hidup.", npc: { cash: 200, bahagia: -1 } } ] },
      { title: "Keputusan {nama}", texts: ["{nama} buat keputusan besar pasal bisnesnya."],
        choices: [
          { id: "terus", label: "Teruskan bisnes", kind: "berani", next: "complete",
            outcome: "Bisnes {nama} diteruskan dan mula stabil.", npc: { cash: 1200, bahagia: 3 } },
          { id: "tutup", label: "Tutup bisnes, cari jalan lain", kind: "berhati-hati", next: "complete",
            outcome: "{nama} tutup bisnesnya dan mula fikir langkah seterusnya.", npc: { business: "tutup", bahagia: -2 } } ] } ] },
  { id: "npc-persahabatan", category: "npc", role: "kenalan", minAge: 8, maxAge: 95,
    player: false, priority: 46,
    find: g => {
      const n = firstNpc(g, x => finite(x.closeness, 60) < 38 && finite(x.trust, 60) < 45
        && g.spouseId !== x.id);
      return n ? { participants: [n.id], severity: 60 - finite(n.closeness),
        cause: "hubungan-renggang", origin: "hubungan NPC" } : null;
    },
    stages: [
      { title: "Hubungan dengan {nama} renggang",
        texts: ["Hubungan kau dengan {nama} terasa renggang kebelakangan ni, walaupun tiada gaduh besar."],
        choices: [
          { id: "rapat", label: "Mula berhubung semula", kind: "menyokong", next: "next",
            outcome: "{nama} mula berhubung semula dan suasana jadi kurang kekok.", npc: { bahagia: 2 } },
          { id: "jauh", label: "Makin menjauh", kind: "mengelak", next: "next",
            outcome: "Kau dan {nama} makin jarang berhubung.", npc: { bahagia: -1 } } ] },
      { title: "Arah hubungan {nama}", texts: ["Arah hubungan kau dengan {nama} makin jelas sekarang."],
        choices: [
          { id: "baik", label: "Hubungan membaik", kind: "menyokong", next: "complete",
            outcome: "Hubungan kau dengan {nama} membaik dan lebih selesa.", npc: { bahagia: 3 } },
          { id: "reda", label: "Hubungan reda begitu sahaja", kind: "mengelak", next: "complete",
            outcome: "Hubungan kau dengan {nama} reda tanpa drama.", npc: { bahagia: 0 } } ] } ] },
  { id: "npc-pindah", category: "npc", role: "kenalan", minAge: 8, maxAge: 95,
    player: false, priority: 44, sameState: false,
    find: g => {
      const n = firstNpc(g, x => x.state && x.state !== g.state
        && finite(x.closeness, 0) >= 50 && x.age >= 18);
      return n ? { participants: [n.id], severity: 48, cause: "tinggal-berlainan-negeri",
        origin: "kehidupan NPC" } : null;
    },
    stages: [
      { title: "{nama} jauh di {negeri}", texts: ["{nama} sekarang tinggal jauh dan hubungan hanya melalui telefon."],
        choices: [
          { id: "rancang", label: "Rancang untuk berjumpa", kind: "menyokong", next: "next",
            outcome: "{nama} mula rancang masa untuk berjumpa orang-orang lama.", npc: { bahagia: 2 } },
          { id: "sibuk", label: "Sibuk dengan hidup baharu", kind: "bertindak", next: "next",
            outcome: "{nama} sibuk membina hidup di tempat baharu.", npc: { prestasi: 2 } } ] },
      { title: "Keputusan {nama}", texts: ["{nama} timbang sama ada kekal jauh atau kembali dekat."],
        choices: [
          { id: "kembali", label: "Kembali tinggal dekat", kind: "menyokong", next: "complete",
            outcome: "{nama} kembali tinggal di kawasan kau.", npc: { moveHome: true, bahagia: 3 } },
          { id: "kekal", label: "Kekal di tempat baharu", kind: "bertindak", next: "complete",
            outcome: "{nama} kekal di tempat baharu dan selesa di sana.", npc: { bahagia: 2 } } ] } ] },
  { id: "npc-matlamat", category: "npc", role: "kenalan", minAge: 8, maxAge: 95,
    player: false, priority: 43,
    find: g => {
      const n = firstNpc(g, x => finite(x.ambisi, 50) >= 70 && finite(x.prestasi, 50) >= 62
        && x.age >= 18 && x.age < 65);
      return n ? { participants: [n.id], severity: 50, cause: "matlamat-peribadi",
        origin: "cita-cita NPC" } : null;
    },
    stages: [
      { title: "{nama} kejar matlamat", texts: ["{nama} sedang bersungguh kejar matlamat peribadinya tahun ni."],
        choices: [
          { id: "fokus", label: "Fokus dan berdisiplin", kind: "berdisiplin", next: "next",
            outcome: "{nama} fokus dan kemajuannya nampak.", npc: { prestasi: 3 } },
          { id: "seimbang", label: "Kejar sambil jaga hidup lain", kind: "seimbang", next: "next",
            outcome: "{nama} kejar matlamat tanpa abaikan orang sekeliling.", npc: { bahagia: 2, prestasi: 1 } } ] },
      { title: "Hasil usaha {nama}", texts: ["Usaha {nama} sampai ke titik penentu."],
        choices: [
          { id: "capai", label: "Matlamat tercapai", kind: "bertindak", next: "complete",
            outcome: "{nama} capai matlamat yang lama dikejarnya.", npc: { bahagia: 5, prestasi: 2, cash: 600 } },
          { id: "hampir", label: "Hampir, cuba lagi", kind: "berdisiplin", next: "complete",
            outcome: "{nama} hampir capai matlamatnya dan tekad cuba lagi.", npc: { bahagia: 1, prestasi: 1 } } ] } ] },
  { id: "npc-keluarga", category: "npc", role: "kenalan", minAge: 8, maxAge: 95,
    player: false, priority: 41,
    find: g => {
      const n = firstNpc(g, x => x.marital === "Berkahwin" && finite(x.children) > 0
        && g.spouseId !== x.id);
      return n ? { participants: [n.id], severity: 45, cause: "keluarga-membesar",
        origin: "keluarga NPC" } : null;
    },
    stages: [
      { title: "Keluarga {nama}", texts: ["Keluarga {nama} sibuk dengan anak-anak yang membesar."],
        choices: [
          { id: "susun", label: "Susun masa keluarga", kind: "menyokong", next: "next",
            outcome: "{nama} susun masa supaya keluarga dapat berkumpul selalu.", npc: { bahagia: 3 } },
          { id: "kerja", label: "Fokus kerja untuk keluarga", kind: "bertindak", next: "next",
            outcome: "{nama} fokus kerja demi keluarga, masa bersama jadi kurang.", npc: { cash: 800, bahagia: -1 } } ] },
      { title: "Rumah {nama}", texts: ["Suasana rumah {nama} makin jelas rentaknya."],
        choices: [
          { id: "hangat", label: "Rumah makin hangat", kind: "menyokong", next: "complete",
            outcome: "Rumah {nama} terasa hangat dan anak-anak rapat dengannya.", npc: { bahagia: 4 } },
          { id: "letih", label: "Letih tapi bertahan", kind: "berkorban", next: "complete",
            outcome: "{nama} letih mengurus semuanya, tapi keluarga tetap terjaga.", npc: { bahagia: 0, kesihatan: -2 } } ] } ] },
];
const templateById = (id: string) => TEMPLATES.find(t => t.id === id);

/* ---------- Context validation & anti-repetition ---------- */
export function participantValid(g: any, id: string): boolean {
  if (id === "player") return !g.dead;
  if (id === "mother") return !!g.mother?.alive;
  if (id === "father") return !!g.father?.alive;
  if (id === "friend") return !!g.friend?.alive && !!g.friendMet;
  const n = npcById(g, id);
  return !!n && !!n.alive && !n.left;
}
function participantName(g: any, id: string): string {
  if (id === "player") return String(g.nameShort || g.name || "Kau");
  if (id === "mother") return "Mak";
  if (id === "father") return "Ayah";
  if (id === "friend") return String(g.friendShort || "kawan rapat kau");
  const n = npcById(g, id);
  return n ? shortNameOf(String(n.name || ""), n.familyBg) || "dia" : "dia";
}
/* Semakan konteks penuh sebelum story bermula: umur/life stage,
   peserta hidup & tidak left, hubungan, pekerjaan/kewangan/lokasi
   (melalui syarat template yang dinilai semula), story aktif
   bertembung, cooldown template & peserta, dan persamaan sejarah. */
export function validateStoryCandidate(g: any, t: StoryTemplate,
  cand: Candidate): { ok: boolean; reason: string } {
  const s = ensureStoryState(g);
  const age = yearOf(g);
  if (g.dead) return { ok: false, reason: "pemain meninggal" };
  if (age < t.minAge || age > t.maxAge) return { ok: false, reason: "umur luar julat" };
  if (!cand.participants.length
    || cand.participants.some(id => !participantValid(g, id)))
    return { ok: false, reason: "peserta tidak sah" };
  for (const id of cand.participants) {
    if (id === "player") continue;
    const n = npcById(g, id);
    if (n) {
      if (t.role === "pasangan" && g.spouseId !== id)
        return { ok: false, reason: "bukan pasangan pemain" };
      if (t.role === "anak" && n.relationToPlayer !== "Anak")
        return { ok: false, reason: "bukan anak pemain" };
      if (t.role === "adik-beradik" && n.relationToPlayer !== "Adik-beradik")
        return { ok: false, reason: "bukan adik-beradik pemain" };
      if (t.sameState && n.state && n.state !== g.state)
        return { ok: false, reason: "peserta berlainan negeri" };
      if ((s.participantCooldownUntil[`${id}:${t.category}`] || 0) > age)
        return { ok: false, reason: "cooldown peserta" };
    }
  }
  if ((s.templateCooldownUntil[t.id] || 0) > age)
    return { ok: false, reason: "cooldown template" };
  if (s.active.length >= STORY_CAPS.active)
    return { ok: false, reason: "story aktif penuh" };
  if (s.active.filter(r => r.category === t.category).length >= 2)
    return { ok: false, reason: "kategori aktif penuh" };
  for (const r of s.active) {
    if (r.templateId === t.id) return { ok: false, reason: "template sama aktif" };
    if ((t.excludes || []).includes(r.templateId))
      return { ok: false, reason: "exclusion rule" };
    const shared = r.participants.some(id => id !== "player"
      && cand.participants.includes(id));
    if (shared && r.category === t.category)
      return { ok: false, reason: "peserta sama kategori aktif" };
  }
  const sig = storySignature(t, cand.cause, "", "");
  for (const r of [...s.active, ...s.history.slice(-16)])
    if (signatureSimilarity(sig, r.signature) > 0.75
      && age - (r.endAge ?? r.startAge) < 6)
      return { ok: false, reason: "terlalu serupa dengan sejarah" };
  return { ok: true, reason: "" };
}
export function storySignature(t: { category: string; role: string },
  cause: string, decisionKind: string, consequenceKind: string): string {
  return [t.category, cause, t.role, decisionKind, consequenceKind].join("|");
}
export function signatureSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  const pa = a.split("|"), pb = b.split("|");
  const weights = [0.25, 0.3, 0.2, 0.15, 0.1];
  let score = 0;
  for (let i = 0; i < 5; i++)
    if (pa[i] && pb[i] && pa[i] === pb[i]) score += weights[i];
  return score;
}

/* ---------- Orchestrator: discovery, progression, completion ---------- */
type NarrateFn = (key: string, templates: string[]) => string;
function fillText(g: any, story: StoryRecord, text: string): string {
  const other = story.participants.find(id => id !== "player");
  const npc = other ? npcById(g, other) : null;
  return text
    .replace(/\{nama\}/g, other ? participantName(g, other) : "dia")
    .replace(/\{negeri\}/g, String(npc?.state || g.state || "negeri kau"));
}
function pushTimeline(g: any, title: string, text: string) {
  if (!Array.isArray(g.timeline) || yearOf(g) < 7) return;
  g.timeline.push({ age: yearOf(g), title, text, kind: "peristiwa" });
  if (g.timeline.length > 240) g.timeline.splice(0, g.timeline.length - 240);
}
function pushNews(g: any, text: string, narrate?: NarrateFn, key = "") {
  if (!text || yearOf(g) < 7) return;
  const finalText = narrate ? narrate(key || text.slice(0, 40), [text]) : text;
  if (!finalText) return;
  const h = g.hse;
  if (h && Array.isArray(h.news) && h.news[h.news.length - 1]?.text !== finalText) {
    h.news.push({ tick: `story-y${yearOf(g)}`, text: finalText });
    if (h.news.length > 24) h.news.splice(0, h.news.length - 24);
  }
  const w = g.worldState;
  if (w && Array.isArray(w.history) && w.history[w.history.length - 1] !== finalText) {
    w.history.push(finalText);
    if (w.history.length > 40) w.history.splice(0, w.history.length - 40);
  }
}
function finishStory(g: any, story: StoryRecord,
  status: "completed" | "cancelled", reason: string) {
  const s = ensureStoryState(g);
  story.status = status;
  story.endAge = yearOf(g);
  story.endReason = reason.slice(0, 120);
  s.active = s.active.filter(r => r.id !== story.id);
  s.history.push(story);
  if (s.history.length > STORY_CAPS.history)
    s.history.splice(0, s.history.length - STORY_CAPS.history);
  s.templateCooldownUntil[story.templateId] = yearOf(g) + 6;
  for (const id of story.participants)
    if (id !== "player")
      s.participantCooldownUntil[`${id}:${story.category}`] = yearOf(g) + 3;
  if (status === "completed") s.counters.completed++; else s.counters.cancelled++;
  pruneCooldowns(s.templateCooldownUntil, yearOf(g));
  pruneCooldowns(s.participantCooldownUntil, yearOf(g));
}
function recordConsequence(g: any, story: StoryRecord, kind: string,
  detail: string, cash: number, rel: number) {
  story.consequences.push({ age: yearOf(g), kind, detail: detail.slice(0, 140),
    cash: Math.round(cash), rel: Math.round(rel) });
  if (story.consequences.length > STORY_CAPS.consequences)
    story.consequences.splice(0, story.consequences.length - STORY_CAPS.consequences);
  story.signature = storySignature(
    { category: story.category, role: story.role }, story.cause,
    story.decisions[story.decisions.length - 1]?.kind || "", kind);
}
function applyNpcEffect(g: any, story: StoryRecord, choice: StoryChoiceDef) {
  const otherId = story.participants.find(id => id !== "player");
  const n = otherId ? npcById(g, otherId) : null;
  if (!n || !n.alive || n.left) return;
  const rel = Math.max(-6, Math.min(6, finite(choice.rel)));
  const trust = Math.max(-6, Math.min(6, finite(choice.trust)));
  if (rel) n.closeness = clamp100(finite(n.closeness, 50) + rel);
  if (trust) n.trust = clamp100(finite(n.trust, 50) + trust);
  const e = choice.npc || {};
  if (e.bahagia) n.bahagia = clamp100(finite(n.bahagia, 60) + Math.max(-6, Math.min(6, e.bahagia)));
  if (e.kesihatan) n.kesihatan = clamp100(finite(n.kesihatan, 70) + Math.max(-6, Math.min(6, e.kesihatan)));
  if (e.prestasi) n.prestasi = clamp100(finite(n.prestasi, 60) + Math.max(-6, Math.min(6, e.prestasi)));
  if (e.cash) n.cash = Math.max(0, finite(n.cash) + Math.max(-2000, Math.min(2000, e.cash)));
  if (e.debt) {
    const total = finite(n.debt) + finite(n.ptptn);
    const delta = Math.max(-1500, Math.min(1500, e.debt));
    if (delta < 0) { const pay = Math.min(finite(n.debt), -delta);
      n.debt = finite(n.debt) - pay;
      n.ptptn = Math.max(0, finite(n.ptptn) - (-delta - pay)); }
    else if (total < 12000) n.debt = finite(n.debt) + delta;
  }
  if (e.salaryPct && n.job)
    n.salary = Math.max(0, Math.round(finite(n.salary)
      * (1 + Math.max(-0.1, Math.min(0.1, e.salaryPct)))));
  /* bisnes NPC: tutup hanya bisnes sedia ada; buka hanya dewasa
     tanpa kerja makan gaji dan tunai cukup (ikut logik tickNpc) */
  if (e.business === "tutup" && n.business) {
    n.business = false; n.workMode = null; n.workLabel = null;
  } else if (e.business === "buka" && !n.business && !n.job
    && n.age >= 18 && finite(n.cash) >= 10000) {
    n.business = true; n.cash = Math.max(0, finite(n.cash) - 10000);
    n.workMode = "bisnes"; n.workLabel = "Perniagaan sendiri";
  }
  if (e.moveHome && n.age >= 18) n.state = g.state;
  if (Array.isArray(n.memory)) {
    n.memory.push({ age: n.age, type: "Cerita",
      text: fillText(g, story, choice.outcome), weight: 2 });
    if (n.memory.length > 40) n.memory.splice(0, n.memory.length - 40);
  }
}
function startStory(g: any, t: StoryTemplate, cand: Candidate): StoryRecord {
  const s = ensureStoryState(g);
  s.seq++;
  const story: StoryRecord = {
    id: `story-${s.seq}-${t.id}`, templateId: t.id, category: t.category,
    cause: cand.cause, role: t.role, origin: cand.origin,
    participants: cand.participants.slice(0, STORY_CAPS.participants),
    participantNames: cand.participants.map(id => participantName(g, id)),
    status: "active", stage: 0, stages: t.stages.length, branch: "",
    startAge: yearOf(g), startMonth: nowOf(g) % 12, endAge: null,
    dueAt: nowOf(g), severity: clamp100(cand.severity),
    signature: storySignature(t, cand.cause, "", ""),
    playerInvolved: t.player, decisions: [], consequences: [],
    relatedEvents: [cand.origin], endReason: "",
  };
  s.active.push(story);
  s.counters.started++;
  return story;
}
/* Discovery + prioritization: skor = keutamaan template + severity
   + kepelbagaian kategori − kekerapan kategori terkini. Maksimum
   satu story pemain dan satu story NPC baharu setiap tick tahunan. */
export function discoverStories(g: any, rng: () => number): StoryRecord[] {
  const s = ensureStoryState(g);
  if (g.dead) return [];
  const recentCats = s.history.slice(-6).map(r => r.category);
  const scored: { t: StoryTemplate; cand: Candidate; score: number }[] = [];
  for (const t of TEMPLATES) {
    let cand: Candidate | null = null;
    try { cand = t.find(g); } catch { cand = null; }
    if (!cand) continue;
    if (!validateStoryCandidate(g, t, cand).ok) continue;
    const score = t.priority + cand.severity * 0.4
      - recentCats.filter(c => c === t.category).length * 9
      - s.active.filter(r => r.category === t.category).length * 14
      + rng() * 8;
    scored.push({ t, cand, score });
  }
  scored.sort((a, b) => b.score - a.score);
  const started: StoryRecord[] = [];
  let playerStarted = false, npcStarted = false;
  for (const { t, cand } of scored) {
    if (t.player && playerStarted) continue;
    if (!t.player && npcStarted) continue;
    if (!validateStoryCandidate(g, t, cand).ok) continue;
    started.push(startStory(g, t, cand));
    if (t.player) playerStarted = true; else npcStarted = true;
    if (playerStarted && npcStarted) break;
  }
  return started;
}
/* Story aktif yang peserta mati/left, terlalu lama, atau konteks
   sudah tidak sah ditamatkan/dibatalkan secara sah — tidak sesekali
   berjalan dengan NPC mati. */
export function auditActiveStories(g: any): { cancelled: number; completed: number } {
  const s = ensureStoryState(g);
  let cancelled = 0, completed = 0;
  for (const story of [...s.active]) {
    const invalid = story.participants.some(id => !participantValid(g, id));
    if (invalid) {
      finishStory(g, story, "cancelled", "peserta tidak lagi ada");
      cancelled++;
      continue;
    }
    if (yearOf(g) - story.startAge > STORY_CAPS.maxYears) {
      finishStory(g, story, "completed", "tempoh story tamat");
      completed++;
    }
  }
  return { cancelled, completed };
}
export function findUnresolvedStories(g: any): StoryRecord[] {
  const s = ensureStoryState(g);
  return s.active.filter(r => yearOf(g) - r.startAge > STORY_CAPS.maxYears
    || r.participants.some(id => !participantValid(g, id)));
}
/* NPC-driven progression: keputusan deterministik ikut personaliti,
   keperluan mind (jika ada) dan keadaan NPC — bukan rawak kosong. */
function npcChoiceFor(g: any, story: StoryRecord,
  stage: StoryStageDef, rng: () => number): StoryChoiceDef {
  const otherId = story.participants.find(id => id !== "player");
  const n = otherId ? npcById(g, otherId) : null;
  const mind = otherId ? g.hse?.minds?.[otherId] : null;
  const score = (c: StoryChoiceDef) => {
    let v = rng() * 10;
    if (!n) return v;
    const traits: string[] = Array.isArray(n.personality) ? n.personality : [];
    if (c.kind === "berdisiplin") v += finite(n.disiplin, 50) * 0.25;
    if (c.kind === "berani") v += finite(n.berani, 50) * 0.25
      + finite(mind?.personality?.riskTolerance, 50) * 0.1;
    if (c.kind === "menyokong") v += finite(n.pemurah, 50) * 0.2
      + finite(mind?.personality?.empathy, 50) * 0.1;
    if (c.kind === "mengelak") v += (traits.includes("Pemalu") ? 10 : 0)
      + (100 - finite(mind?.needs?.energy, 60)) * 0.12;
    if (c.kind === "bertindak") v += finite(n.ambisi, 50) * 0.2;
    if (finite(mind?.needs?.financialSecurity, 50) < 35
      && (c.npc?.cash || 0) > 0) v += 8;
    return v;
  };
  return [...stage.choices].sort((a, b) => score(b) - score(a))[0];
}
export function progressNpcStories(g: any, rng: () => number,
  narrate?: NarrateFn): number {
  const s = ensureStoryState(g);
  let progressed = 0;
  for (const story of [...s.active]) {
    if (story.playerInvolved) continue;
    const t = templateById(story.templateId);
    if (!t) { finishStory(g, story, "cancelled", "template tiada"); continue; }
    if (story.participants.some(id => !participantValid(g, id))) {
      finishStory(g, story, "cancelled", "peserta tidak lagi ada");
      continue;
    }
    const stage = t.stages[Math.min(story.stage, t.stages.length - 1)];
    const choice = npcChoiceFor(g, story, stage, rng);
    story.decisions.push({ age: yearOf(g), month: nowOf(g) % 12,
      stage: story.stage, choiceId: choice.id, kind: choice.kind,
      label: choice.label });
    if (story.decisions.length > STORY_CAPS.decisions)
      story.decisions.splice(0, story.decisions.length - STORY_CAPS.decisions);
    story.branch = choice.kind;
    applyNpcEffect(g, story, choice);
    /* hubungan pemain-NPC bergerak ikut pilihan NPC (terhad) */
    const otherId = story.participants.find(id => id !== "player");
    const n = otherId ? npcById(g, otherId) : null;
    if (n && choice.kind === "menyokong") n.closeness = clamp100(finite(n.closeness, 50) + 2);
    if (n && choice.kind === "mengelak") n.closeness = clamp100(finite(n.closeness, 50) - 2);
    recordConsequence(g, story, choice.kind, fillText(g, story, choice.outcome),
      finite(choice.npc?.cash), finite(choice.rel));
    progressed++;
    const isLast = story.stage >= t.stages.length - 1;
    if (choice.next === "complete" || isLast) {
      const text = fillText(g, story, choice.outcome);
      finishStory(g, story, "completed", "peringkat akhir selesai");
      if (finite(n?.closeness) >= 45) {
        pushNews(g, text, narrate, `${story.templateId}:tamat`);
        pushTimeline(g, fillText(g, story, stage.title), text);
      }
    } else if (choice.next === "cancel") {
      finishStory(g, story, "cancelled", "keputusan NPC menamatkan story");
    } else {
      story.stage++;
      if (finite(n?.closeness) >= 55)
        pushNews(g, fillText(g, story, choice.outcome), narrate,
          `${story.templateId}:${story.stage}`);
    }
  }
  return progressed;
}
/* Tick tahunan orchestrator (dipanggil dari tickHseYear). */
export function tickStoryYear(g: any, rng: () => number,
  narrate?: NarrateFn): { started: number; progressed: number; closed: number } {
  const s = ensureStoryState(g);
  if (g.dead) return { started: 0, progressed: 0, closed: 0 };
  const audit = auditActiveStories(g);
  const progressed = progressNpcStories(g, rng, narrate);
  const started = discoverStories(g, rng);
  void s;
  return { started: started.length, progressed,
    closed: audit.cancelled + audit.completed };
}

/* ---------- Branching pemain melalui popup sedia ada ---------- */
export type StoryPopup = { id: string; category: string; title: string;
  text: string; choices: { label: string; outcome: string;
    eff: { cash?: number; stats?: Record<string, number>;
      flags: Record<string, string> } }[] };
/* Peringkat story pemain yang due sekarang. Konteks disemak semula:
   peserta tidak sah -> batal; syarat asal sudah pulih sepenuhnya
   pada peringkat awal -> tamat dengan hormat tanpa popup pelik. */
export function dueStoryPopup(g: any, narrate?: NarrateFn): StoryPopup | null {
  const s = ensureStoryState(g);
  if (g.dead || g.pending) return null;
  const due = s.active
    .filter(r => r.playerInvolved && r.dueAt <= nowOf(g))
    .sort((a, b) => b.severity - a.severity)[0];
  if (!due) return null;
  const t = templateById(due.templateId);
  if (!t) { finishStory(g, due, "cancelled", "template tiada"); return null; }
  if (due.participants.some(id => !participantValid(g, id))) {
    finishStory(g, due, "cancelled", "peserta tidak lagi ada");
    return null;
  }
  if (yearOf(g) < t.minAge || yearOf(g) > t.maxAge + 2) {
    finishStory(g, due, "completed", "fasa hidup berubah");
    return null;
  }
  const stage = t.stages[Math.min(due.stage, t.stages.length - 1)];
  let text = stage.texts[0];
  if (narrate && stage.texts.length > 1)
    text = narrate(`${due.templateId}:${due.stage}:${due.cause}`,
      stage.texts.map(x => fillText(g, due, x)));
  else text = fillText(g, due, text);
  if (due.branch && due.stage > 0) {
    const echo: Record<string, string> = {
      mengelak: " Pilihan lepas kau masih terasa kesannya sekarang.",
      berdisiplin: " Rentak yang kau bina sebelum ni mula menunjukkan hasil.",
      menyokong: " Usaha kau sebelum ni tidak sia-sia.",
      berani: " Langkah berani kau sebelum ni membuka jalan ke sini.",
    };
    if (echo[due.branch]) text += echo[due.branch];
  }
  const priceIdx = Math.max(0.75, Math.min(4, finite(g.priceIndex, 1) || 1));
  return {
    id: `story:${due.id}:${due.stage}`,
    category: CATEGORY_LABEL[due.category],
    title: fillText(g, due, stage.title),
    text,
    choices: stage.choices.map(c => ({
      label: fillText(g, due, c.label),
      outcome: fillText(g, due, c.outcome),
      eff: {
        ...(c.cash ? { cash: Math.round(c.cash * priceIdx / 10) * 10 } : {}),
        ...(c.stats ? { stats: { ...c.stats } } : {}),
        flags: { story_id: due.id, story_choice: c.id },
      },
    })),
  };
}
/* Rekod keputusan pemain selepas applyEffects sedia ada mengenakan
   cash/stats: di sini hubungan NPC, peluang masa depan, jadual
   peringkat seterusnya atau penamatan/batal ikut keputusan. */
export function recordStoryChoice(g: any, pendingId: string,
  choice: any): boolean {
  if (!pendingId?.startsWith("story:")) return false;
  const s = ensureStoryState(g);
  const storyId = String(choice?.eff?.flags?.story_id || "");
  const choiceId = String(choice?.eff?.flags?.story_choice || "");
  if (g.flags) { delete g.flags.story_id; delete g.flags.story_choice; }
  const story = s.active.find(r => r.id === storyId);
  if (!story) return false;
  const t = templateById(story.templateId);
  if (!t) { finishStory(g, story, "cancelled", "template tiada"); return true; }
  const stage = t.stages[Math.min(story.stage, t.stages.length - 1)];
  const def = stage.choices.find(c => c.id === choiceId) || stage.choices[0];
  story.decisions.push({ age: yearOf(g), month: nowOf(g) % 12,
    stage: story.stage, choiceId: def.id, kind: def.kind, label: def.label });
  if (story.decisions.length > STORY_CAPS.decisions)
    story.decisions.splice(0, story.decisions.length - STORY_CAPS.decisions);
  story.branch = def.kind;
  s.counters.decisions++;
  applyNpcEffect(g, story, def);
  /* ibu bapa/kawan rapat: hubungan melalui field Person sedia ada */
  const rel = Math.max(-6, Math.min(6, finite(def.rel)));
  if (rel) {
    if (story.participants.includes("mother") && g.mother?.alive)
      g.mother.closeness = clamp100(finite(g.mother.closeness, 50) + rel);
    if (story.participants.includes("father") && g.father?.alive)
      g.father.closeness = clamp100(finite(g.father.closeness, 50) + rel);
    if (story.participants.includes("friend") && g.friend?.alive)
      g.friend.closeness = clamp100(finite(g.friend.closeness, 50) + rel);
  }
  if (def.opportunity && g.flags)
    g.flags[`peluang_${def.opportunity.replace(/-/g, "_")}`] = yearOf(g);
  recordConsequence(g, story, def.kind, fillText(g, story, def.outcome),
    finite(choice?.eff?.cash), rel);
  const isLast = story.stage >= t.stages.length - 1;
  if (def.next === "cancel") {
    finishStory(g, story, "cancelled", "keputusan pemain menamatkan story");
  } else if (def.next === "complete" || isLast) {
    finishStory(g, story, "completed", "peringkat akhir selesai");
  } else {
    story.stage++;
    /* peringkat seterusnya 2-4 bulan lagi, ikut severity */
    story.dueAt = nowOf(g) + (story.severity >= 65 ? 2 : 3);
  }
  return true;
}
export function storySummary(g: any): { active: number; history: number;
  byCategory: Record<string, number> } {
  const s = ensureStoryState(g);
  const byCategory: Record<string, number> = {};
  for (const r of [...s.active, ...s.history])
    byCategory[r.category] = (byCategory[r.category] || 0) + 1;
  return { active: s.active.length, history: s.history.length, byCategory };
}
/* Read-only storyline context accessor — Story Engine reads generated
   background, themes, active arcs and revealed secrets without mutating
   authoritative character, NPC, financial or relationship state. */
export function storylineContextFor(g: any): {
  generated: boolean;
  familyTheme: string;
  socialTheme: string;
  careerTheme: string;
  conflictTheme: string;
  economicMood: string;
  socialClimate: string;
  activeArcCount: number;
  revealedSecretCount: number;
} | null {
  const sl = g?.storyline;
  if (!sl || typeof sl !== "object") return null;
  return {
    generated: Boolean(sl.generated),
    familyTheme: String(sl.familyTheme || "ordinary"),
    socialTheme: String(sl.socialTheme || "ordinary-circle"),
    careerTheme: String(sl.careerTheme || "unexpected-pivot"),
    conflictTheme: String(sl.conflictTheme || "unexpected-event"),
    economicMood: String(sl.worldContext?.economicMood || "stabil"),
    socialClimate: String(sl.worldContext?.socialClimate || "harmoni"),
    activeArcCount: Array.isArray(sl.arcs) ? sl.arcs.filter((a: any) => a?.status === "active").length : 0,
    revealedSecretCount: Array.isArray(sl.secrets) ? sl.secrets.filter((x: any) => x?.revealed).length : 0,
  };
}

/* ---------- 3 Connected Narrative Layers (micro / life / world) ----------
   Strictly read-only with respect to authoritative character, NPC, cash,
   and relationship state: Story Engine only interprets, validates, voices,
   and archives narratives grounded in real simulation facts. */
export function selectCharacterVoiceAndTone(g: any): {
  voice: string;
  tone: StoryEmotionTone;
} {
  const age = yearOf(g);
  const happy = finite(g?.stats?.kebahagiaan, 60);
  const health = finite(g?.stats?.kesihatan, 70);
  const rep = finite(g?.stats?.reputasi, 55);
  const climate = String(g?.storyline?.worldContext?.socialClimate || "harmoni");
  const eco = String(g?.storyline?.worldContext?.economicMood || "stabil");

  let voice = "reflektif";
  if (age < 13) voice = "ingin-tahu";
  else if (age <= 22) voice = "mencari-arah";
  else if (age >= 60) voice = "matang";
  else if (climate === "kompetitif" || eco === "berkembang") voice = "bersemangat";
  else if (climate === "tegang") voice = "berhati-hati";

  let tone: StoryEmotionTone = "tenang";
  if (health < 40) tone = "sedih";
  else if (climate === "tegang") tone = "tegang";
  else if (happy < 40 || eco === "mencabar") tone = "tertekan";
  else if (rep >= 72 && happy >= 68) tone = "bangga";
  else if (happy >= 68) tone = "hangat";
  else if (eco === "berkembang") tone = "harapan";

  return { voice, tone };
}

export function validateNarrativeContinuity(
  g: any,
  candidate: {
    summary: string;
    actorIds?: string[];
    layer: StoryNarrativeLayer;
  },
): { ok: boolean; reason: string } {
  if (!g || typeof g !== "object") return { ok: false, reason: "no-game-state" };
  const text = String(candidate.summary || "").trim();
  if (!text) return { ok: false, reason: "empty-summary" };
  if (Array.isArray(g.storyline?.secrets)) {
    for (const sec of g.storyline.secrets) {
      if (!sec?.revealed && sec?.summary && text.includes(sec.summary)) {
        return { ok: false, reason: "unrevealed-secret-leak" };
      }
    }
  }
  const actorIds = Array.isArray(candidate.actorIds) ? candidate.actorIds : [];
  for (const id of actorIds) {
    if (id === "player") {
      if (g.dead) return { ok: false, reason: "player-dead" };
      continue;
    }
    if (id === "mother") {
      if (!g.mother) return { ok: false, reason: "missing-mother" };
      continue;
    }
    if (id === "father") {
      if (!g.father) return { ok: false, reason: "missing-father" };
      continue;
    }
    if (id === "friend") {
      if (!g.friend) return { ok: false, reason: "missing-friend" };
      continue;
    }
    const npc = npcById(g, id);
    if (!npc) return { ok: false, reason: `unknown-npc:${id}` };
  }
  return { ok: true, reason: "" };
}

export function interpretSimulationEvent(
  g: any,
  input: {
    id: string;
    layer: StoryNarrativeLayer;
    category: string;
    sourceEngine: StorySourceEngine;
    rawSummary: string;
    actorIds?: string[];
  },
): {
  ok: boolean;
  entry: StoryArchiveEntry | null;
  reason: string;
} {
  const actorIds = (input.actorIds || ["player"]).filter(Boolean).slice(0, STORY_CAPS.participants);
  const check = validateNarrativeContinuity(g, {
    summary: input.rawSummary,
    actorIds,
    layer: input.layer,
  });
  if (!check.ok) return { ok: false, entry: null, reason: check.reason };
  const { voice, tone } = selectCharacterVoiceAndTone(g);
  return {
    ok: true,
    entry: {
      id: String(input.id).slice(0, 80),
      age: yearOf(g),
      month: nowOf(g) % 12,
      layer: input.layer,
      category: String(input.category || "umum").slice(0, 40),
      sourceEngine: input.sourceEngine,
      tone,
      voice,
      summary: String(input.rawSummary).trim().slice(0, 240),
      actorIds,
    },
    reason: "",
  };
}

export function archiveNarrativeEntry(
  g: any,
  input: {
    id: string;
    layer: StoryNarrativeLayer;
    category: string;
    sourceEngine: StorySourceEngine;
    rawSummary: string;
    actorIds?: string[];
  },
): StoryArchiveEntry | null {
  const s = ensureStoryState(g);
  if (!s.syncedEventIds) s.syncedEventIds = [];
  if (s.syncedEventIds.includes(input.id)) return null;
  const interpreted = interpretSimulationEvent(g, input);
  if (!interpreted.ok || !interpreted.entry) return null;
  const entry = interpreted.entry;

  if (!s.layers) s.layers = { micro: [], life: [], world: [] };
  const bucket = s.layers[entry.layer];
  bucket.push(entry);
  if (bucket.length > STORY_CAPS.layerItems) {
    bucket.splice(0, bucket.length - STORY_CAPS.layerItems);
  }
  if (!s.archive) s.archive = [];
  s.archive.push(entry);
  if (s.archive.length > STORY_CAPS.archiveItems) {
    s.archive.splice(0, s.archive.length - STORY_CAPS.archiveItems);
  }
  s.syncedEventIds.push(input.id);
  if (s.syncedEventIds.length > STORY_CAPS.syncedIds) {
    s.syncedEventIds.splice(0, s.syncedEventIds.length - STORY_CAPS.syncedIds);
  }
  return entry;
}

/* Read-only monthly sync: translates real storyline history, frozen Antagonist
   Engine events, and world state mood into micro / life / world narrative layers.
   Never mutates cash, stats, NPCs, or relationships. */
export function syncStoryLayersForMonth(g: any): { added: number; skipped: boolean } {
  if (!g || g.dead) return { added: 0, skipped: true };
  const age = yearOf(g);
  const month = nowOf(g) % 12;
  const tickKey = `${age}:${month}`;
  if (g.hse?.story?.lastLayerSyncTick === tickKey) return { added: 0, skipped: true };
  const s = ensureStoryState(g);
  if (s.lastLayerSyncTick === tickKey) return { added: 0, skipped: true };

  let added = 0;

  /* 1. Initial life baseline snapshot when life layer is still empty */
  if ((!s.layers?.life || s.layers.life.length === 0) && g.storyline?.generated && g.storyline?.openingHook) {
    const res = archiveNarrativeEntry(g, {
      id: `life-start:${g.lifeId || age}:${month}`,
      layer: "life",
      category: "permulaan",
      sourceEngine: "storyline",
      rawSummary: String(g.storyline.openingHook),
      actorIds: ["player"],
    });
    if (res) added++;
  }

  /* 2. Storyline history entries -> micro or life layer */
  const slHist = Array.isArray(g.storyline?.storylineHistory) ? g.storyline.storylineHistory : [];
  for (const h of slHist.slice(-6)) {
    if (!h || !h.id || !h.text) continue;
    const isLifeMilestone =
      h.kind === "arc-triggered" || h.kind === "arc-resolved" || h.kind === "secret-revealed" || h.kind === "decision";
    const res = archiveNarrativeEntry(g, {
      id: `sl:${h.id}`,
      layer: isLifeMilestone ? "life" : "micro",
      category: String(h.kind || "storyline"),
      sourceEngine: "storyline",
      rawSummary: String(h.text),
      actorIds: ["player"],
    });
    if (res) added++;
  }

  /* 3. Frozen Antagonist Engine events (read-only) -> micro or life layer */
  const antEvents = Array.isArray(g.antagonist?.events) ? g.antagonist.events : [];
  for (const ev of antEvents.slice(-5)) {
    if (!ev || !ev.id || !ev.summary) continue;
    const actors = [ev.actorId, ev.targetId].filter((x: any) => typeof x === "string" && x.length > 0);
    const res = archiveNarrativeEntry(g, {
      id: `ant:${ev.id}`,
      layer: Number(ev.severity) >= 55 ? "life" : "micro",
      category: String(ev.type || "antagonist"),
      sourceEngine: "antagonist",
      rawSummary: String(ev.summary),
      actorIds: actors.length ? actors : ["player"],
    });
    if (res) added++;
  }

  /* 4. World state / climate snapshot -> world layer (initial + quarterly cadence) */
  if (g.worldState?.economy && ((!s.layers?.world || s.layers.world.length === 0) || month % 3 === 0)) {
    const ecoMood = String(g.storyline?.worldContext?.economicMood || g.economy?.state || "stabil");
    const crime = finite(g.worldState.economy.crime, 34);
    const jobs = finite(g.worldState.economy.jobOpportunities, 52);
    const areaNote = g.worldState.floodThisYear
      ? `Hujan lebat menjejaskan kawasan ${g.state || "setempat"} dan menuntut penduduk berwaspada.`
      : `Suasana ${g.state || "kawasan"} berada pada rentak ekonomi ${ecoMood} (peluang kerja ${jobs >= 55 ? "terbuka" : jobs <= 42 ? "ketat" : "sederhana"}, keselamatan ${crime >= 55 ? "terkawal rapi" : "tenang"}).`;
    const res = archiveNarrativeEntry(g, {
      id: `world:${age}:${month}`,
      layer: "world",
      category: "dunia",
      sourceEngine: "world",
      rawSummary: areaNote,
      actorIds: ["player"],
    });
    if (res) added++;
  }

  s.lastLayerSyncTick = tickKey;
  return { added, skipped: false };
}

export function getNarrativeLayers(g: any): {
  micro: StoryArchiveEntry[];
  life: StoryArchiveEntry[];
  world: StoryArchiveEntry[];
  archiveCount: number;
  voice: string;
  tone: StoryEmotionTone;
} {
  const s = ensureStoryState(g);
  const { voice, tone } = selectCharacterVoiceAndTone(g);
  return {
    micro: [...(s.layers?.micro || [])],
    life: [...(s.layers?.life || [])],
    world: [...(s.layers?.world || [])],
    archiveCount: s.archive?.length || 0,
    voice,
    tone,
  };
}

/* ---------- Ujian story (pipeline modul sebenar, pelbagai seed) ---------- */
export function runStoryTests(): { name: string; violations: number; detail: string }[] {
  const tests: { name: string; violations: number; detail: string }[] = [];
  const push = (name: string, violations: number, detail: string) =>
    tests.push({ name, violations, detail });
  const rngOf = (seed: number) => { let s = seed >>> 0 || 1;
    return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; };
  const npc = (over: any = {}) => ({ id: "n1", name: "Aina", alive: true, left: false,
    age: 32, state: "Selangor", relationToPlayer: "Kawan lama", closeness: 65,
    trust: 65, bahagia: 60, kesihatan: 75, prestasi: 60, disiplin: 60, berani: 55,
    pemurah: 60, ambisi: 75, cash: 300, debt: 6000, ptptn: 0, job: null,
    business: false, retired: false, marital: "Bujang", children: 0,
    personality: ["Rajin"], memory: [], ...over });
  const game = (over: any = {}) => ({
    age: 34, month: 3, birthMonth: 3, dead: false, state: "Selangor",
    name: "Ujian", nameShort: "Ujian", cash: 4000, debtFamily: 4500, debtCard: 0,
    ptptn: 0, priceIndex: 1, job: { title: "Guru", salary: 3200, yearsExp: 6 },
    retired: false, studying: null, spouseId: null, friendMet: true,
    friendShort: "Kawan", flags: {}, timeline: [],
    stats: { kesihatan: 72, kebahagiaan: 60, kepintaran: 60, penampilan: 55,
      disiplin: 60, reputasi: 55 },
    mother: { alive: true, health: 38, closeness: 65 },
    father: { alive: true, health: 70, closeness: 60 },
    friend: { alive: true, closeness: 60 },
    npcs: [npc()], economy: { state: "stabil" },
    worldState: { year: 10, floodThisYear: false, history: [],
      area: { state: "Selangor", habitat: 30, traffic: 55, safety: 60 },
      economy: { jobOpportunities: 36, crime: 58, publicHealth: 46,
        costIndex: 72, businessHealth: 42, community: 50 } },
    hse: { news: [], minds: {} },
    ...over,
  });

  { /* lima kategori boleh ditemui daripada keadaan sebenar */
    const seen = new Set<string>();
    const variants = [
      game(), game({ debtFamily: 0, job: null, npcs: [npc({ debt: 0, cash: 5000 })] }),
      game({ age: 20, studying: { path: "Diploma" }, debtFamily: 0, job: null }),
      game({ age: 66, retired: true, job: null, debtFamily: 0 }),
    ];
    for (const g of variants)
      for (let y = 0; y < 6; y++) {
        g.age += 1;
        for (const st of discoverStories(g, rngOf(100 + y))) seen.add(st.category);
        for (const st of [...ensureStoryState(g).active])
          finishStory(g, st, "completed", "ujian");
        ensureStoryState(g).templateCooldownUntil = {};
        ensureStoryState(g).participantCooldownUntil = {};
      }
    push("Story lima kategori ditemui daripada keadaan dunia/NPC/pemain",
      STORY_CATEGORIES.filter(c => !seen.has(c)).length,
      `kategori ditemui: ${[...seen].join(", ") || "tiada"}`);
  }
  { /* branching: keputusan berbeza -> consequence/state berbeza direkod */
    let v = 0;
    const run = (choiceIdx: number) => {
      const g: any = game({ npcs: [], mother: { alive: true, health: 80, closeness: 60 } });
      discoverStories(g, rngOf(7));
      const pop = dueStoryPopup(g);
      if (!pop) return null;
      const choice = pop.choices[choiceIdx];
      g.pending = null;
      recordStoryChoice(g, pop.id, choice);
      const s = ensureStoryState(g);
      const rec = [...s.active, ...s.history][0];
      return { cash: finite(choice.eff.cash), kind: rec?.decisions[0]?.kind,
        cons: rec?.consequences.length, stage: rec?.stage, status: rec?.status,
        due: rec?.dueAt };
    };
    const a = run(0), b = run(2);
    if (!a || !b) v++;
    else {
      if (a.kind === b.kind) v++;
      if (!a.cons || !b.cons) v++;
      if (a.cash === b.cash && a.kind === b.kind) v++;
    }
    push("Story branching: keputusan berbeza hasilkan consequence/state berbeza yang direkod",
      v, `A ${a?.kind}/${a?.cash} B ${b?.kind}/${b?.cash}`);
  }
  { /* continuity peringkat + historical consistency/cooldown */
    let v = 0;
    const g: any = game({ npcs: [] });
    discoverStories(g, rngOf(11));
    let pop = dueStoryPopup(g);
    let stages = 0;
    while (pop && stages < 6) {
      stages++;
      const choice = pop.choices[0];
      g.pending = null;
      recordStoryChoice(g, pop.id, choice);
      const s = ensureStoryState(g);
      const rec = [...s.active, ...s.history][0];
      if (rec) { g.age = Math.floor(rec.dueAt / 12); g.month = rec.dueAt % 12; }
      pop = dueStoryPopup(g);
    }
    const s = ensureStoryState(g);
    if (stages < 2) v++;
    if (!s.history.length || s.history[0].decisions.length !== stages) v++;
    /* template sama tidak bermula semula dalam cooldown */
    const before = s.counters.started;
    discoverStories(g, rngOf(12));
    const restarted = ensureStoryState(g).active
      .some(r => r.templateId === s.history[0]?.templateId);
    if (restarted) v++;
    void before;
    push("Story continuity peringkat + sejarah/cooldown dihormati", v,
      `${stages} peringkat, sejarah ${s.history.length}`);
  }
  { /* age/timeline + relationship validity: peserta mati -> batal */
    let v = 0;
    const young: any = game({ age: 9, debtFamily: 9000, job: null });
    discoverStories(young, rngOf(3));
    if (ensureStoryState(young).active.some(r => r.templateId === "hutang-menekan")) v++;
    const g: any = game({ debtFamily: 0, job: null, age: 40,
      mother: { alive: true, health: 80, closeness: 60 } });
    discoverStories(g, rngOf(5));
    const npcStory = ensureStoryState(g).active.find(r => !r.playerInvolved);
    if (!npcStory) v++;
    else {
      g.npcs[0].alive = false;
      auditActiveStories(g);
      const rec = ensureStoryState(g).history.find(r => r.id === npcStory.id);
      if (rec?.status !== "cancelled") v++;
      if (ensureStoryState(g).active.some(r =>
        r.participants.some(id => !participantValid(g, id)))) v++;
    }
    push("Story age validity + peserta mati menyebabkan batal, bukan berjalan", v,
      "umur 9 tiada story hutang dewasa; NPC mati -> cancelled");
  }
  { /* duplicate/similarity detection berasaskan signature */
    let v = 0;
    const sigA = storySignature({ category: "personal", role: "pemain" },
      "hutang-terkumpul", "berdisiplin", "berdisiplin");
    const sigB = storySignature({ category: "personal", role: "pemain" },
      "hutang-terkumpul", "mengelak", "mengelak");
    const sigC = storySignature({ category: "community", role: "jiran" },
      "kecurian-kecil", "menyokong", "menyokong");
    if (signatureSimilarity(sigA, sigA) !== 1) v++;
    if (signatureSimilarity(sigA, sigB) <= 0.7) v++; /* punca sama tetap serupa */
    if (signatureSimilarity(sigA, sigC) > 0.3) v++;
    const g: any = game({ npcs: [] });
    discoverStories(g, rngOf(21));
    const active1 = ensureStoryState(g).active.length;
    discoverStories(g, rngOf(22));
    const dup = ensureStoryState(g).active
      .filter(r => r.templateId === "hutang-menekan").length;
    if (dup > 1) v++;
    void active1;
    push("Story duplicate/similarity: signature kategori+punca+peranan+keputusan", v,
      `serupa ${signatureSimilarity(sigA, sigB).toFixed(2)}, berbeza ${signatureSimilarity(sigA, sigC).toFixed(2)}`);
  }
  { /* unresolved detection + NPC-driven tanpa pemain + save lama */
    let v = 0;
    const g: any = game({ debtFamily: 0, job: null, age: 40 });
    delete g.hse; /* save lama tanpa hse/story */
    const started = discoverStories(g, rngOf(31));
    if (!g.hse?.story) v++;
    const npcStory = started.find(r => !r.playerInvolved)
      || ensureStoryState(g).active.find(r => !r.playerInvolved);
    if (!npcStory) v++;
    else {
      const stageBefore = npcStory.stage;
      g.age += 1;
      progressNpcStories(g, rngOf(32));
      const rec = [...ensureStoryState(g).active, ...ensureStoryState(g).history]
        .find(r => r.id === npcStory.id);
      if (!rec || (rec.stage === stageBefore && rec.status === "active"
        && !rec.decisions.length)) v++;
      if (!rec?.decisions.length || !rec?.consequences.length) v++;
    }
    /* unresolved: story aktif terlalu lama dikesan dan ditutup audit */
    const old: any = game({ age: 50 });
    discoverStories(old, rngOf(33));
    const rec0 = ensureStoryState(old).active[0];
    if (rec0) {
      rec0.startAge = 40;
      if (!findUnresolvedStories(old).length) v++;
      auditActiveStories(old);
      if (findUnresolvedStories(old).length) v++;
    } else v++;
    /* serialize/load kekalkan sejarah */
    const loaded: any = JSON.parse(JSON.stringify(g));
    ensureStoryState(loaded);
    if (ensureStoryState(loaded).history.length
      !== ensureStoryState(g).history.length) v++;
    push("Story NPC-driven tanpa pemain + unresolved dikesan + save lama/load", v,
      `started ${started.length}, sejarah ${ensureStoryState(g).history.length}`);
  }
  { /* long-term coherence: 12 seed bebas x 40 tahun, had + peserta sah */
    let v = 0, totalStarted = 0, totalDone = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const rng = rngOf(seed * 7919);
      const g: any = game({ age: 20, npcs: [
        npc({ id: "n1" }),
        npc({ id: "n2", name: "Ravi", relationToPlayer: "Rakan sekerja",
          job: "Guru", debt: 0, cash: 4000, business: true }),
        npc({ id: "n3", name: "Mei", relationToPlayer: "Jiran", state: "Johor",
          debt: 0, cash: 3000, marital: "Berkahwin", children: 2 }),
      ] });
      for (let y = 0; y < 40; y++) {
        g.age = 20 + y; g.month = y % 12;
        g.debtFamily = y % 7 === 0 ? 4000 : Math.max(0, g.debtFamily - 300);
        g.worldState.economy.crime = 35 + ((y * 7 + seed) % 35);
        g.worldState.economy.jobOpportunities = 60 - ((y * 5 + seed) % 30);
        g.worldState.floodThisYear = y % 11 === 0;
        tickStoryYear(g, rng);
        /* pemain jawab popup story bila due (pilihan pertama) */
        let guard = 0;
        let pop = dueStoryPopup(g);
        while (pop && guard++ < 4) {
          g.pending = null;
          recordStoryChoice(g, pop.id, pop.choices[0]);
          pop = dueStoryPopup(g);
        }
        const s = ensureStoryState(g);
        if (s.active.length > STORY_CAPS.active) v++;
        if (s.history.length > STORY_CAPS.history) v++;
        if (s.active.some(r => r.participants
          .some(id => !participantValid(g, id)))) v++;
        if (s.active.some(r => r.decisions.length > STORY_CAPS.decisions
          || r.consequences.length > STORY_CAPS.consequences)) v++;
      }
      const s = ensureStoryState(g);
      totalStarted += s.counters.started;
      totalDone += s.counters.completed + s.counters.cancelled;
      if (s.counters.started < 3) v++;
    }
    push("Story long-term coherence: 12 seed x 40 tahun, had sejarah/peserta sah",
      v, `${totalStarted} story bermula, ${totalDone} tamat/batal merentas 12 seed`);
  }
  return tests;
}
