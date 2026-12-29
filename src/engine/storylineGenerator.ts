/* src/engine/storylineGenerator.ts — Dynamic New Game Storyline & Automatic Life
   Generation Engine for HidupKuMY (Schema v2).

   Generates a genuinely distinct, compatible, self-consistent life per New Game:
   - Unique worldSeed + isolated namespaced RNG streams (character, family, npc, world, storyline, antagonist)
   - Full 5-axis compatible background: Family (14), Childhood (9), Education (7), Financial (7), Social (7)
   - Dynamic WorldContext initializing g.worldState economy/area/community
   - Autonomous NPC goal, personality, career/financial & memory seeding
   - Potential story arcs across all 5 categories (family, social, career, personal, mystery-conflict)
   - Concealed secrets (never leaked in opening intro or summary prior to reveal)
   - Non-repetitive, age-aware automatic introduction composer
   - Atomic validation + fallback recovery (validateGeneratedLife / recoverInvalidLife)
   - Monthly World Tick (tickStorylineMonth) driving arc triggers, NPC autonomy & Antagonist bridge
   - 100% read-only integration with frozen src/engine/antagonist public exports only. */

import {
  ensureAntagonistState,
  ensureNpcProfile,
  handleReactiveTrigger,
  updateRelationship,
} from "./antagonist";
import { shortNameOf } from "./names";
import { activeNpcs, lookupNpc } from "./npcRegistry";
import { mulberry32, normalizeSeed, rngInt, rngPick, type Rng } from "./rng";
import { tickIdFor } from "./scheduler";

export const STORYLINE_SCHEMA_VERSION = 2;

export const STORYLINE_CAPS = {
  maxArcs: 8,
  maxSecrets: 4,
  maxNpcGoals: 8,
  maxHistory: 60,
  maxOpportunities: 6,
  maxConflicts: 6,
  maxProcessedTicks: 36,
} as const;

/* ===== Namespaced Sub-Streams Derived From World Seed ===== */
export type LifeRngStreams = {
  worldSeed: number;
  character: Rng;
  family: Rng;
  npc: Rng;
  world: Rng;
  storyline: Rng;
  antagonist: Rng;
};

export function createLifeRngStreams(rawSeed: number): LifeRngStreams {
  const worldSeed = normalizeSeed(rawSeed, 20261228);
  return {
    worldSeed,
    character: mulberry32((worldSeed ^ 0x43484152) >>> 0),
    family: mulberry32((worldSeed ^ 0x46414d4c) >>> 0),
    npc: mulberry32((worldSeed ^ 0x4e504353) >>> 0),
    world: mulberry32((worldSeed ^ 0x574f524c) >>> 0),
    storyline: mulberry32((worldSeed ^ 0x53544f52) >>> 0),
    antagonist: mulberry32((worldSeed ^ 0x414e5453) >>> 0),
  };
}

/* ===== 5-Axis Dynamic Life Background Variations ===== */
export type FamilyStorylineId =
  | "ordinary"
  | "wealthy"
  | "poor"
  | "middle-income"
  | "broken"
  | "single-parent"
  | "orphan"
  | "adopted"
  | "large-family"
  | "small-family"
  | "influential"
  | "financial-problems"
  | "complicated-relationships"
  | "hidden-history";

export type ChildhoodCircumstanceId =
  | "stable"
  | "financially-difficult"
  | "frequent-family-conflict"
  | "strong-family-support"
  | "social-isolation"
  | "academic-pressure"
  | "difficult-upbringing"
  | "supportive-community"
  | "unexpected-opportunities";

export type EducationBackgroundId =
  | "strong-academic"
  | "average-academic"
  | "academic-difficulties"
  | "interrupted-education"
  | "limited-opportunities"
  | "talented-student"
  | "alternative-pathway";

export type FinancialBackgroundId =
  | "comfortable"
  | "average"
  | "struggling"
  | "family-debt"
  | "family-assets"
  | "financial-responsibilities"
  | "limited-resources";

export type SocialBackgroundId =
  | "large-circle"
  | "small-circle"
  | "strong-community"
  | "social-isolation"
  | "competitive-environment"
  | "complicated-friendships"
  | "influential-connections";

/* Legacy / Thematic Categories kept for backwards compatibility & arc diversity */
export type SocialStorylineId =
  | "ordinary-circle"
  | "competitive-friends"
  | "toxic-relationships"
  | "unexpected-friendship"
  | "reputation-conflict"
  | "community-influence";

export type CareerEduStorylineId =
  | "academic-success"
  | "academic-failure"
  | "financial-obstacles"
  | "career-opportunity"
  | "workplace-competition"
  | "unexpected-pivot";

export type ConflictMysteryStorylineId =
  | "family-dispute"
  | "betrayal"
  | "rivalry"
  | "hidden-relationship"
  | "financial-conflict"
  | "reputation-problem"
  | "unexpected-event";

export type LifeBackgroundProfile = {
  family: FamilyStorylineId;
  childhood: ChildhoodCircumstanceId;
  education: EducationBackgroundId;
  financial: FinancialBackgroundId;
  social: SocialBackgroundId;
};

export const FAMILY_THEMES: Record<FamilyStorylineId, {
  label: string;
  intro: string;
  adultIntro: string;
  socialEnv: string;
  cashDeltaFactor: number;
  repDelta: number;
  happyDelta: number;
}> = {
  ordinary: {
    label: "Keluarga Biasa",
    intro: "Kau membesar dalam keluarga sederhana yang penuh rutin harian dan gurauan meja makan.",
    adultIntro: "Latar keluarga yang sederhana mengajar kau menghargai usaha sendiri tanpa banyak kerenah.",
    socialEnv: "Kejiranan sederhana yang mesra dan saling mengenali.",
    cashDeltaFactor: 1.0,
    repDelta: 0,
    happyDelta: 2,
  },
  wealthy: {
    label: "Keluarga Berada",
    intro: "Rumah kau jarang risau soal bil bulanan, namun jangkaan keluarga sentiasa tinggi.",
    adultIntro: "Kemudahan kewangan keluarga memberi ruang selesa, sambil menuntut kau menjaga prestasi diri.",
    socialEnv: "Lingkaran sosial yang selesa dengan persaingan status yang halus.",
    cashDeltaFactor: 1.65,
    repDelta: 6,
    happyDelta: 3,
  },
  poor: {
    label: "Keluarga Serba Kekurangan",
    intro: "Setiap ringgit di rumah dikira dengan teliti, namun kecekalan keluarga menjadi bekalan awal kau.",
    adultIntro: "Kekangan hidup sejak kecil membentuk sikap berdikari dan kecekalan dalam setiap langkah.",
    socialEnv: "Kejiranan padat yang mengajar erti berjimat dan saling membantu.",
    cashDeltaFactor: 0.6,
    repDelta: -2,
    happyDelta: -2,
  },
  "middle-income": {
    label: "Keluarga Pertengahan",
    intro: "Hidup keluarga kau seimbang — cukup makan pakai, dengan dorongan untuk memperbaiki taraf hidup.",
    adultIntro: "Keseimbangan ekonomi keluarga memberi asas yang stabil untuk merancang masa depan.",
    socialEnv: "Persekitaran yang menghargai pendidikan, kerja keras, dan kestabilan.",
    cashDeltaFactor: 1.05,
    repDelta: 1,
    happyDelta: 2,
  },
  broken: {
    label: "Keluarga Retak",
    intro: "Suasana di rumah kerap tegang dan sunyi; kau belajar membaca emosi orang dewasa sejak awal.",
    adultIntro: "Pengalaman membesar dalam suasana rumah yang tidak menentu membuatkan kau cepat matang.",
    socialEnv: "Hubungan kekeluargaan yang rumit dan mudah terkesan oleh kata-kata luar.",
    cashDeltaFactor: 0.85,
    repDelta: -3,
    happyDelta: -6,
  },
  "single-parent": {
    label: "Ibu atau Bapa Tunggal",
    intro: "Seorang penjaga memikul segalanya seorang diri — penat, tetapi penuh pengorbanan.",
    adultIntro: "Melihat pengorbanan seorang penjaga tunggal mengajar kau erti tanggungjawab lebih awal.",
    socialEnv: "Keluarga kecil yang rapat dengan sokongan jiran dan saudara terdekat.",
    cashDeltaFactor: 0.8,
    repDelta: 0,
    happyDelta: -1,
  },
  orphan: {
    label: "Latar Anak Yatim",
    intro: "Kau bermula tanpa tempat bergantung penuh di rumah, membesar lebih cepat berbanding rakan sebaya.",
    adultIntro: "Membesar tanpa ibu bapa di sisi menjadikan kecekalan diri sandaran utama hidup kau.",
    socialEnv: "Rangkaian jagaan dan kenalan komuniti yang menjadi tempat berteduh.",
    cashDeltaFactor: 0.7,
    repDelta: -1,
    happyDelta: -5,
  },
  adopted: {
    label: "Keluarga Angkat",
    intro: "Kau dibesarkan dalam keluarga angkat yang menerima kau dengan kasih dan peraturan rumah tersendiri.",
    adultIntro: "Kasih sayang keluarga angkat membentuk jati diri kau walaupun asal-usul tetap menjadi tanda tanya senyap.",
    socialEnv: "Lingkaran keluarga yang protektif dengan ikatan yang dibina atas kepercayaan.",
    cashDeltaFactor: 1.0,
    repDelta: 0,
    happyDelta: 2,
  },
  "large-family": {
    label: "Keluarga Besar",
    intro: "Rumah sentiasa riuh dengan suara adik-beradik; berkongsi ruang dan perhatian sudah jadi perkara biasa.",
    adultIntro: "Membesar dalam rumah yang meriah dengan ramai adik-beradik melatih kau cepat bertolak ansur.",
    socialEnv: "Keluarga besar yang bising tetapi sentiasa meriah waktu perayaan dan hujung minggu.",
    cashDeltaFactor: 0.9,
    repDelta: 1,
    happyDelta: 3,
  },
  "small-family": {
    label: "Keluarga Kecil",
    intro: "Rumah kau tenang dengan bilangan ahli yang sedikit; banyak masa dihabiskan dengan pemikiran sendiri.",
    adultIntro: "Suasana keluarga kecil yang tenang memberi ruang tumpuan penuh, namun setiap keputusan terasa lebih dekat.",
    socialEnv: "Keluarga rapat yang memberi perhatian terfokus pada setiap perkembangan kau.",
    cashDeltaFactor: 1.1,
    repDelta: 1,
    happyDelta: 2,
  },
  influential: {
    label: "Keluarga Berpengaruh",
    intro: "Nama keluarga kau dikenali ramai di daerah ini — membuka pintu, namun turut mengundang perhatian.",
    adultIntro: "Membawa nama keluarga yang dikenali ramai memberi kelebihan jaringan sekaligus tekanan reputasi.",
    socialEnv: "Lingkaran berpengaruh yang penuh peluang dan perbandingan senyap.",
    cashDeltaFactor: 1.4,
    repDelta: 10,
    happyDelta: 2,
  },
  "financial-problems": {
    label: "Keluarga Bermasalah Kewangan",
    intro: "Perbincangan tentang bil dan tanggungan sering kedengaran di rumah, membuatkan kau cepat peka soal wang.",
    adultIntro: "Latar keluarga yang bergelut dengan tanggungan memberi dorongan kuat untuk mencari kestabilan sendiri.",
    socialEnv: "Suasana rumah yang berjimat cermat dengan keutamaan kepada keperluan asas.",
    cashDeltaFactor: 0.65,
    repDelta: -2,
    happyDelta: -3,
  },
  "complicated-relationships": {
    label: "Hubungan Keluarga Rumit",
    intro: "Di balik wajah tenang keluarga, ada jurang komunikasi dan perbezaan pendirian yang lama terpendam.",
    adultIntro: "Hubungan keluarga yang berhati-hati mengajar kau memilih kata sebelum bersuara.",
    socialEnv: "Ikatan keluarga yang wujud tetapi penuh sempadan tidak terucap.",
    cashDeltaFactor: 0.95,
    repDelta: -1,
    happyDelta: -3,
  },
  "hidden-history": {
    label: "Keluarga Berahsia",
    intro: "Di permukaan keluarga kau kelihatan biasa, tetapi ada cerita lama yang jarang dibincangkan di depan kau.",
    adultIntro: "Sebahagian masa lalu keluarga terasa seperti halaman buku yang sengaja dilipat rapi.",
    socialEnv: "Suasana rumah yang tenang tetapi kadang terasa ada topik yang dielakkan.",
    cashDeltaFactor: 1.0,
    repDelta: 0,
    happyDelta: -1,
  },
};

export const CHILDHOOD_THEMES: Record<ChildhoodCircumstanceId, { label: string; note: string }> = {
  stable: { label: "Membesar Stabil", note: "Hari-hari awal berlangsung teratur dan tenang." },
  "financially-difficult": { label: "Serba Berjimat", note: "Keperluan asas diutamakan dan kehendak ditangguhkan." },
  "frequent-family-conflict": { label: "Kerap Bergolak di Rumah", note: "Suasana rumah mudah tegang oleh perselisihan." },
  "strong-family-support": { label: "Sokongan Keluarga Kuat", note: "Setiap langkah mendapat dorongan moral daripada orang rumah." },
  "social-isolation": { label: "Kurang Bergaul Awal", note: "Kau lebih banyak memerhati dari jauh sebelum mula mesra." },
  "academic-pressure": { label: "Tekanan Prestasi Awal", note: "Pencapaian pelajaran menjadi ukuran utama sejak kecil." },
  "difficult-upbringing": { label: "Didikan Mencabar", note: "Cabaran awal membentuk ketahanan emosi lebih cepat daripada biasa." },
  "supportive-community": { label: "Komuniti Menyokong", note: "Jiran dan komuniti sekeliling ringan tangan membantu." },
  "unexpected-opportunities": { label: "Peluang Tidak Dijangka", note: "Laluan awal mempertemukan kau dengan peluang yang jarang datang." },
};

export const EDUCATION_THEMES: Record<EducationBackgroundId, { label: string; note: string }> = {
  "strong-academic": { label: "Asas Akademik Kukuh", note: "Minat belajar dan daya tumpuan memberi kelebihan awal." },
  "average-academic": { label: "Pencapaian Sederhana", note: "Pencapaian seimbang tanpa terlalu menonjol atau ketinggalan." },
  "academic-difficulties": { label: "Cabaran Akademik", note: "Pelajaran formal terasa lebih berat dan perlukan usaha berganda." },
  "interrupted-education": { label: "Laluan Belajar Tergendala", note: "Keadaan sekeliling memaksa pembelajaran disesuaikan dengan realiti." },
  "limited-opportunities": { label: "Peluang Terhad", note: "Akses kepada kemudahan tambahan belajar agak terhad." },
  "talented-student": { label: "Berbakat Tersendiri", note: "Bakat semula jadi mudah menyerlah apabila diberi ruang." },
  "alternative-pathway": { label: "Laluan Kemahiran & Praktikal", note: "Lebih selesa belajar melalui pengalaman langsung berbanding teori." },
};

export const FINANCIAL_THEMES: Record<FinancialBackgroundId, { label: string; note: string }> = {
  comfortable: { label: "Kewangan Selesa", note: "Keperluan asas dan ruang perancangan awal berada dalam keadaan baik." },
  average: { label: "Kewangan Sederhana", note: "Cukup untuk keperluan semasa selagi berbelanja mengikut ukur." },
  struggling: { label: "Kewangan Sempit", note: "Perlu berhati-hati merancang setiap perbelanjaan bulanan." },
  "family-debt": { label: "Beban Tanggungan Keluarga", note: "Terdapat tanggungan keluarga yang mempengaruhi perancangan kewangan." },
  "family-assets": { label: "Aset Keluarga Sedia Ada", note: "Keluarga mempunyai sedikit simpanan atau aset sebagai sandaran." },
  "financial-responsibilities": { label: "Tanggungjawab Awal", note: "Rasa tanggungjawab untuk berdikari dalam kewangan wujud lebih awal." },
  "limited-resources": { label: "Sumber Terhad", note: "Setiap peluang perlu dikejar dengan modal permulaan yang minimum." },
};

export const SOCIAL_BG_THEMES: Record<SocialBackgroundId, { label: string; note: string }> = {
  "large-circle": { label: "Kenalan Ramai", note: "Mudah berkenalan dan cepat menyesuaikan diri dalam kelompok besar." },
  "small-circle": { label: "Lingkaran Kecil & Rapat", note: "Lebih selesa mempercayai beberapa sahabat rapat sahaja." },
  "strong-community": { label: "Ikatan Komuniti Kuat", note: "Komuniti setempat mengenali antara satu sama lain dengan erat." },
  "social-isolation": { label: "Agak Menyendiri", note: "Lebih banyak meluangkan masa bersendirian sebelum membuka diri." },
  "competitive-environment": { label: "Persekitaran Kompetitif", note: "Rakan sebaya gemar membandingkan pencapaian dan kemajuan." },
  "complicated-friendships": { label: "Persahabatan Kompleks", note: "Pergaulan disertai pasang surut kepercayaan." },
  "influential-connections": { label: "Jaringan Berpengaruh", note: "Berada dekat dengan kenalan yang mempunyai kedudukan sosial kukuh." },
};

export const SOCIAL_THEMES: Record<SocialStorylineId, {
  label: string;
  envNote: string;
  opportunity: string;
  conflictSeed: string;
}> = {
  "ordinary-circle": {
    label: "Pergaulan Biasa",
    envNote: "Kawan-kawan sekitar kau datang daripada latar yang pelbagai dan santai.",
    opportunity: "Rangkaian kawan lama yang boleh diharap waktu susah.",
    conflictSeed: "Salah faham kecil sesekali menguji kesetiaan kawan.",
  },
  "competitive-friends": {
    label: "Persahabatan Kompetitif",
    envNote: "Rakan sebaya kau suka berlumba pencapaian, baik di kelas mahupun dalam hidup.",
    opportunity: "Dorongan kuat untuk berusaha lebih jauh.",
    conflictSeed: "Cemburu senyap apabila seorang mula mendahului yang lain.",
  },
  "toxic-relationships": {
    label: "Hubungan Toksik",
    envNote: "Ada suara dalam bulatan kau yang suka mengkritik dan menekan keyakinan orang lain.",
    opportunity: "Belajar menetapkan sempadan diri lebih awal.",
    conflictSeed: "Manipulasi emosi dan tekanan sosial dari orang terdekat.",
  },
  "unexpected-friendship": {
    label: "Persahabatan Tidak Dijangka",
    envNote: "Laluan hidup kau bakal mempertemukan kau dengan seseorang yang jauh berbeza latar.",
    opportunity: "Perspektif dan pintu rezeki baharu daripada kenalan luar jangka.",
    conflictSeed: "Tidak semua orang sekeliling menerima pergaulan itu.",
  },
  "reputation-conflict": {
    label: "Konflik Reputasi Sosial",
    envNote: "Khabar angin mudah tersebar di kawasan kau dan cepat membentuk tanggapan orang.",
    opportunity: "Membina kredibiliti yang kukuh melalui tindakan konsisten.",
    conflictSeed: "Cerita separuh benar yang mencalar nama baik.",
  },
  "community-influence": {
    label: "Pengaruh Komuniti",
    envNote: "Suara jiran dan aktiviti setempat memainkan peranan besar dalam hidup seharian.",
    opportunity: "Menjadi tokoh yang dipercayai dalam komuniti sendiri.",
    conflictSeed: "Tanggungjawab sosial yang bertembung dengan kepentingan peribadi.",
  },
};

export const CAREER_THEMES: Record<CareerEduStorylineId, {
  label: string;
  opportunity: string;
  obstacle: string;
}> = {
  "academic-success": {
    label: "Kecemerlangan Akademik",
    opportunity: "Peluang biasiswa dan laluan pengajian tinggi yang terbuka.",
    obstacle: "Tekanan untuk sentiasa mengekalkan prestasi terbaik.",
  },
  "academic-failure": {
    label: "Ujian Akademik",
    opportunity: "Laluan kemahiran praktikal dan pengalaman awal di luar kelas.",
    obstacle: "Keyakinan diri diuji selepas keputusan tidak seperti diharap.",
  },
  "financial-obstacles": {
    label: "Halangan Kewangan",
    opportunity: "Kecekalan mencari pendapatan sampingan dan mengurus wang sejak awal.",
    obstacle: "Pilihan belajar atau kerjaya tersekat akibat kekangan tunai.",
  },
  "career-opportunity": {
    label: "Peluang Kerjaya Terbuka",
    opportunity: "Tawaran kerja dan kenalan industri yang jarang muncul.",
    obstacle: "Perlu berani mengambil risiko pada saat yang tepat.",
  },
  "workplace-competition": {
    label: "Saingan Tempat Kerja",
    opportunity: "Lonjakan pangkat bagi yang mampu membuktikan kebolehan.",
    obstacle: "Rakan sekerja atau pesaing yang cuba memintas dari belakang.",
  },
  "unexpected-pivot": {
    label: "Perubahan Arah Mendadak",
    opportunity: "Menemui bakat sebenar dalam bidang yang tidak dirancang.",
    obstacle: "Meninggalkan zon selesa tanpa jaminan hasil segera.",
  },
};

export const CONFLICT_THEMES: Record<ConflictMysteryStorylineId, {
  label: string;
  potentialConflict: string;
  secretTemplate: string;
}> = {
  "family-dispute": {
    label: "Pertikaian Keluarga",
    potentialConflict: "Pendapat berbeza mengenai hala tuju dan tanggungjawab keluarga.",
    secretTemplate: "Ada perselisihan lama dalam keluarga yang belum pernah diselesaikan.",
  },
  betrayal: {
    label: "Pengkhianatan",
    potentialConflict: "Kepercayaan yang diberi berisiko disalahgunakan ketika saat genting.",
    secretTemplate: "Seseorang yang rapat sebenarnya menyimpan niat yang bercanggah.",
  },
  rivalry: {
    label: "Perseteruan Sengit",
    potentialConflict: "Persaingan peribadi yang boleh berlanjutan menjadi dendam panjang.",
    secretTemplate: "Pesaing kau lama memerhatikan setiap langkah sebelum bertindak.",
  },
  "hidden-relationship": {
    label: "Hubungan Tersembunyi",
    potentialConflict: "Rahsia perhubungan boleh mencetuskan kekecohan apabila terbongkar.",
    secretTemplate: "Terdapat hubungan lama di sekeliling kau yang sengaja dirahsiakan.",
  },
  "financial-conflict": {
    label: "Konflik Kewangan",
    potentialConflict: "Urusan hutang, perkongsian, atau wang boleh memecahkan kepercayaan.",
    secretTemplate: "Ada beban kewangan lama yang disembunyikan daripada pengetahuan umum.",
  },
  "reputation-problem": {
    label: "Masalah Reputasi",
    potentialConflict: "Khabar angin boleh menyukarkan urusan sosial dan kerjaya.",
    secretTemplate: "Nama seseorang dalam lingkaran kau dikaitkan dengan cerita lama yang sensitif.",
  },
  "unexpected-event": {
    label: "Peristiwa Luar Jangka",
    potentialConflict: "Situasi mendadak memaksa kau mengubah rancangan hidup.",
    secretTemplate: "Satu dokumen atau berita lama bakal mengubah cara kau melihat masa lalu.",
  },
};

/* ===== Core Data Structures ===== */
export type StorylineArcStatus = "dormant" | "active" | "resolved" | "expired" | "never";
export type StorylineArcCategory = "family" | "social" | "career" | "personal" | "mystery-conflict";

export type ArcTriggerCondition = {
  minAge: number;
  maxAge: number;
  minCash?: number;
  maxCash?: number;
  minDebt?: number;
  minReputasi?: number;
  maxReputasi?: number;
  requiresJob?: boolean;
  requiresStudy?: boolean;
  requiresNpcAlive?: boolean;
  monthlyChance: number; /* 0..1 */
};

export type ArcDecisionChoice = {
  id: string;
  label: string;
  outcome: string;
  cashDelta?: number;
  statDeltas?: Record<string, number>;
  revealSecretId?: string;
  nextStatus: "progress" | "resolve" | "expire";
  antagonistTrigger?: "player-insult" | "betrayal" | "competition" | "player-apology" | "reconciliation-attempt";
};

export type ArcDecisionPoint = {
  stage: number;
  title: string;
  text: string;
  choices: ArcDecisionChoice[];
};

export type GeneratedStoryArc = {
  id: string;
  theme: string;
  category: StorylineArcCategory;
  title: string;
  involvedIds: string[];
  isNpcAutonomous?: boolean;
  trigger: ArcTriggerCondition;
  startingContext: string;
  developments: string[];
  decisionOpportunities: ArcDecisionPoint[];
  consequences: string[];
  narrativeHistory: string[];
  resolutionCondition: string;
  status: StorylineArcStatus;
  stage: number;
  stages: number;
  startedAge: number | null;
  startedMonth: number | null;
  lastProgressedTick: string;
  dueAtTotalMonth: number;
  willNeverFire: boolean;
  linkedSecretId: string | null;
};

export type StorylineSecret = {
  id: string;
  category: StorylineArcCategory;
  summary: string;
  clueText: string;
  revealMinAge: number;
  revealed: boolean;
  revealedAge: number | null;
  involvedIds: string[];
};

export type NpcGoalSeed = {
  npcId: string;
  goal: string;
  motivation: string;
  financialTrait: "berjimat" | "sederhana" | "bercita-cita" | "tertekan";
  tension: number; /* 0..100 */
  relationHint: string;
  lastEvolvedAge: number;
};

export type WorldContext = {
  economicMood: "stabil" | "mencabar" | "berkembang";
  socialClimate: "harmoni" | "kompetitif" | "tegang" | "berubah";
  communityTension: number; /* 0..100 */
  opportunityIndex: number; /* 0..100 */
  neighborhoodType: "kampung" | "pinggir-bandar" | "bandar" | "apartmen";
};

export type StorylineHistoryEntry = {
  id: string;
  age: number;
  month: number;
  tickId: string;
  arcId: string | null;
  kind:
    | "arc-triggered"
    | "arc-progressed"
    | "arc-resolved"
    | "arc-expired"
    | "secret-revealed"
    | "npc-goal"
    | "npc-autonomous"
    | "world-shift"
    | "decision";
  text: string;
};

export type StorylinePendingPopup = {
  id: string; /* prefix "arcgen:" */
  arcId: string;
  stage: number;
  category: string;
  title: string;
  text: string;
  choices: {
    label: string;
    outcome: string;
    eff: {
      cash?: number;
      stats?: Record<string, number>;
      flags: Record<string, string>;
    };
  }[];
};

export type StorylineState = {
  version: number;
  worldSeed: number;
  generated: boolean;
  autoStarted?: boolean;
  generatedAtAge: number;
  generatedAtMonth: number;
  signature: string;
  lifeBackground: LifeBackgroundProfile;
  familyTheme: FamilyStorylineId;
  socialTheme: SocialStorylineId;
  careerTheme: CareerEduStorylineId;
  conflictTheme: ConflictMysteryStorylineId;
  startingLocationNote: string;
  backgroundSummary: string;
  openingHook: string;
  financialBaseline: {
    tier: string;
    cashNote: string;
    hasEarlyObstacle: boolean;
  };
  socialEnvironment: string;
  worldContext: WorldContext;
  initialOpportunities: string[];
  potentialConflicts: string[];
  secrets: StorylineSecret[];
  npcGoals: NpcGoalSeed[];
  antagonistLinkIds: string[];
  arcs: GeneratedStoryArc[];
  storylineHistory: StorylineHistoryEntry[];
  processedMonthlyTicks: string[];
  lastMonthlyTick: string;
  pendingPopup: StorylinePendingPopup | null;
  counters: {
    arcsTriggered: number;
    arcsResolved: number;
    arcsExpired: number;
    secretsRevealed: number;
    monthlyTicks: number;
    narrativesProduced: number;
    npcAutonomousEvents: number;
  };
};

const clamp100 = (v: number): number =>
  Math.max(0, Math.min(100, Math.round(Number.isFinite(v) ? v : 50)));

const totalMonthsOf = (g: any): number =>
  Math.max(0, Math.floor(Number(g?.age) || 0)) * 12 +
  Math.max(0, Math.min(11, Math.floor(Number(g?.month ?? g?.birthMonth ?? 0)) || 0));

function npcLabel(g: any, npcId: string): string {
  if (npcId === "player") return g.nameShort || shortNameOf(String(g.name || "")) || "kau";
  if (npcId === "mother") return shortNameOf(String(g.mother?.name || "")) || "mak";
  if (npcId === "father") return shortNameOf(String(g.father?.name || "")) || "ayah";
  if (npcId === "friend") return g.friendShort || shortNameOf(String(g.friend?.name || "")) || "kawan";
  const npc = lookupNpc(g, npcId) as any;
  if (!npc) return "kenalan";
  return shortNameOf(String(npc.name || ""), npc.familyBg) || "kenalan";
}

function weightedPick<T extends string>(rng: Rng, items: { id: T; weight: number }[]): T {
  const valid = items.filter((i) => i.weight > 0);
  if (!valid.length) return items[0].id;
  const total = valid.reduce((s, i) => s + i.weight, 0);
  let r = rng() * total;
  for (const i of valid) {
    r -= i.weight;
    if (r <= 0) return i.id;
  }
  return valid[valid.length - 1].id;
}

/* ===== Compatibility-Weighted 5-Axis Background Pickers ===== */
function pickFamilyTheme(tier: string, siblingCount: number, rng: Rng): FamilyStorylineId {
  return weightedPick<FamilyStorylineId>(rng, [
    { id: "ordinary", weight: tier === "M40" ? 16 : 10 },
    { id: "middle-income", weight: tier === "M40" ? 18 : tier === "B40" ? 4 : 4 },
    { id: "wealthy", weight: tier === "T20" ? 26 : tier === "M40" ? 4 : 0 },
    { id: "poor", weight: tier === "B40" ? 22 : tier === "M40" ? 3 : 0 },
    { id: "financial-problems", weight: tier === "B40" ? 16 : tier === "M40" ? 6 : 0 },
    { id: "broken", weight: tier === "T20" ? 6 : 10 },
    { id: "single-parent", weight: tier === "B40" ? 13 : 9 },
    { id: "orphan", weight: tier === "T20" ? 2 : 7 },
    { id: "adopted", weight: 7 },
    { id: "large-family", weight: siblingCount >= 2 ? 14 : 0 },
    { id: "small-family", weight: siblingCount <= 1 ? 13 : 0 },
    { id: "influential", weight: tier === "T20" ? 22 : tier === "M40" ? 5 : 0 },
    { id: "complicated-relationships", weight: 10 },
    { id: "hidden-history", weight: 12 },
  ]);
}

function pickChildhoodTheme(
  tier: string,
  familyTheme: FamilyStorylineId,
  rng: Rng,
): ChildhoodCircumstanceId {
  const financiallyTight =
    tier === "B40" || familyTheme === "poor" || familyTheme === "financial-problems" || familyTheme === "orphan";
  const troubledHome =
    familyTheme === "broken" || familyTheme === "complicated-relationships";
  return weightedPick<ChildhoodCircumstanceId>(rng, [
    { id: "stable", weight: troubledHome ? 4 : 18 },
    { id: "financially-difficult", weight: tier === "T20" ? 0 : financiallyTight ? 24 : 7 },
    { id: "frequent-family-conflict", weight: troubledHome ? 24 : familyTheme === "orphan" ? 0 : 6 },
    { id: "strong-family-support", weight: familyTheme === "broken" || familyTheme === "orphan" ? 0 : 18 },
    { id: "social-isolation", weight: familyTheme === "orphan" ? 18 : 9 },
    { id: "academic-pressure", weight: familyTheme === "wealthy" || familyTheme === "influential" ? 20 : 10 },
    { id: "difficult-upbringing", weight: troubledHome || familyTheme === "orphan" ? 18 : tier === "T20" ? 3 : 8 },
    { id: "supportive-community", weight: familyTheme === "single-parent" || familyTheme === "orphan" ? 18 : 12 },
    { id: "unexpected-opportunities", weight: 11 },
  ]);
}

function pickEducationTheme(
  tier: string,
  familyTheme: FamilyStorylineId,
  childhood: ChildhoodCircumstanceId,
  rng: Rng,
): EducationBackgroundId {
  return weightedPick<EducationBackgroundId>(rng, [
    { id: "strong-academic", weight: childhood === "academic-pressure" || familyTheme === "wealthy" ? 24 : 15 },
    { id: "average-academic", weight: 22 },
    { id: "academic-difficulties", weight: childhood === "frequent-family-conflict" ? 18 : 11 },
    { id: "interrupted-education", weight: tier === "T20" ? 0 : familyTheme === "orphan" || childhood === "difficult-upbringing" ? 14 : 6 },
    { id: "limited-opportunities", weight: tier === "T20" ? 0 : familyTheme === "poor" || familyTheme === "financial-problems" ? 20 : 8 },
    { id: "talented-student", weight: 13 },
    { id: "alternative-pathway", weight: 14 },
  ]);
}

function pickFinancialTheme(
  tier: string,
  familyTheme: FamilyStorylineId,
  rng: Rng,
): FinancialBackgroundId {
  return weightedPick<FinancialBackgroundId>(rng, [
    { id: "comfortable", weight: tier === "T20" || familyTheme === "wealthy" || familyTheme === "influential" ? 28 : tier === "B40" ? 0 : 8 },
    { id: "average", weight: tier === "M40" ? 26 : 12 },
    { id: "struggling", weight: tier === "T20" ? 0 : familyTheme === "poor" || familyTheme === "financial-problems" ? 26 : 8 },
    { id: "family-debt", weight: tier === "T20" ? 0 : familyTheme === "financial-problems" || familyTheme === "broken" ? 24 : 8 },
    { id: "family-assets", weight: tier === "B40" ? 0 : familyTheme === "wealthy" || familyTheme === "influential" ? 24 : 8 },
    { id: "financial-responsibilities", weight: familyTheme === "single-parent" || familyTheme === "large-family" || familyTheme === "orphan" ? 22 : 10 },
    { id: "limited-resources", weight: tier === "T20" ? 0 : familyTheme === "poor" || familyTheme === "orphan" ? 22 : 9 },
  ]);
}

function pickSocialBgTheme(
  familyTheme: FamilyStorylineId,
  childhood: ChildhoodCircumstanceId,
  rng: Rng,
): SocialBackgroundId {
  return weightedPick<SocialBackgroundId>(rng, [
    { id: "large-circle", weight: familyTheme === "large-family" ? 22 : 15 },
    { id: "small-circle", weight: 18 },
    { id: "strong-community", weight: childhood === "supportive-community" ? 24 : 15 },
    { id: "social-isolation", weight: childhood === "social-isolation" ? 24 : 9 },
    { id: "competitive-environment", weight: childhood === "academic-pressure" || familyTheme === "wealthy" ? 20 : 12 },
    { id: "complicated-friendships", weight: childhood === "frequent-family-conflict" ? 16 : 11 },
    { id: "influential-connections", weight: familyTheme === "influential" || familyTheme === "wealthy" ? 24 : 6 },
  ]);
}

function pickSocialTheme(familyTheme: FamilyStorylineId, socialBg: SocialBackgroundId, rng: Rng): SocialStorylineId {
  return weightedPick<SocialStorylineId>(rng, [
    { id: "ordinary-circle", weight: 20 },
    { id: "competitive-friends", weight: socialBg === "competitive-environment" || familyTheme === "wealthy" || familyTheme === "influential" ? 24 : 14 },
    { id: "toxic-relationships", weight: socialBg === "complicated-friendships" || familyTheme === "broken" ? 22 : 11 },
    { id: "unexpected-friendship", weight: familyTheme === "orphan" || familyTheme === "poor" || socialBg === "social-isolation" ? 22 : 13 },
    { id: "reputation-conflict", weight: familyTheme === "influential" || familyTheme === "hidden-history" ? 22 : 12 },
    { id: "community-influence", weight: socialBg === "strong-community" || familyTheme === "ordinary" || familyTheme === "influential" ? 20 : 11 },
  ]);
}

function pickCareerTheme(
  tier: string,
  familyTheme: FamilyStorylineId,
  eduBg: EducationBackgroundId,
  rng: Rng,
): CareerEduStorylineId {
  return weightedPick<CareerEduStorylineId>(rng, [
    { id: "academic-success", weight: eduBg === "strong-academic" || eduBg === "talented-student" || familyTheme === "wealthy" ? 24 : 14 },
    { id: "academic-failure", weight: eduBg === "academic-difficulties" || familyTheme === "broken" ? 20 : 10 },
    { id: "financial-obstacles", weight: tier === "T20" ? 0 : tier === "B40" || familyTheme === "poor" || familyTheme === "orphan" || familyTheme === "financial-problems" ? 28 : 10 },
    { id: "career-opportunity", weight: familyTheme === "influential" || eduBg === "talented-student" ? 22 : 14 },
    { id: "workplace-competition", weight: familyTheme === "wealthy" ? 20 : 14 },
    { id: "unexpected-pivot", weight: eduBg === "alternative-pathway" || eduBg === "interrupted-education" ? 22 : 14 },
  ]);
}

function pickConflictTheme(
  familyTheme: FamilyStorylineId,
  socialTheme: SocialStorylineId,
  careerTheme: CareerEduStorylineId,
  rng: Rng,
): ConflictMysteryStorylineId {
  return weightedPick<ConflictMysteryStorylineId>(rng, [
    { id: "family-dispute", weight: familyTheme === "orphan" ? 0 : familyTheme === "broken" || familyTheme === "complicated-relationships" || familyTheme === "hidden-history" ? 26 : 12 },
    { id: "betrayal", weight: socialTheme === "toxic-relationships" ? 24 : 12 },
    { id: "rivalry", weight: socialTheme === "competitive-friends" || careerTheme === "workplace-competition" ? 25 : 13 },
    { id: "hidden-relationship", weight: familyTheme === "hidden-history" || socialTheme === "reputation-conflict" ? 20 : 10 },
    { id: "financial-conflict", weight: careerTheme === "financial-obstacles" || familyTheme === "financial-problems" || familyTheme === "wealthy" ? 22 : 11 },
    { id: "reputation-problem", weight: socialTheme === "reputation-conflict" || familyTheme === "influential" ? 24 : 10 },
    { id: "unexpected-event", weight: 14 },
  ]);
}

function buildWorldContext(stateName: string, tier: string, familyTheme: FamilyStorylineId, rng: Rng): WorldContext {
  const urbanStates = ["Selangor", "WP Kuala Lumpur", "Pulau Pinang", "Johor", "WP Putrajaya"];
  const isUrban = urbanStates.includes(stateName);
  const neighborhoodType: WorldContext["neighborhoodType"] =
    familyTheme === "wealthy" || familyTheme === "influential"
      ? (isUrban ? "bandar" : "pinggir-bandar")
      : familyTheme === "poor" || familyTheme === "financial-problems"
        ? (isUrban ? "apartmen" : "kampung")
        : rngPick(rng, isUrban ? ["bandar", "pinggir-bandar", "apartmen"] as const : ["kampung", "pinggir-bandar"] as const);

  return {
    economicMood: rngPick(rng, ["stabil", "mencabar", "berkembang"] as const),
    socialClimate:
      familyTheme === "broken" || familyTheme === "hidden-history" || familyTheme === "complicated-relationships"
        ? rngPick(rng, ["tegang", "berubah"] as const)
        : rngPick(rng, ["harmoni", "kompetitif", "berubah"] as const),
    communityTension: clamp100(22 + rngInt(rng, 0, 48) + (familyTheme === "influential" ? 10 : 0)),
    opportunityIndex: clamp100(35 + rngInt(rng, 0, 45) + (tier === "T20" ? 12 : tier === "B40" ? -6 : 0)),
    neighborhoodType,
  };
}

const NPC_GOAL_POOL: {
  goal: string;
  motivation: string;
  financialTrait: NpcGoalSeed["financialTrait"];
}[] = [
  { goal: "mengejar kenaikan pangkat", motivation: "ambition", financialTrait: "bercita-cita" },
  { goal: "mengukuhkan simpanan keluarga", motivation: "family-protection", financialTrait: "berjimat" },
  { goal: "membuktikan kemampuan diri di kalangan rakan", motivation: "recognition", financialTrait: "sederhana" },
  { goal: "mencari kestabilan hidup jangka panjang", motivation: "control", financialTrait: "sederhana" },
  { goal: "memulakan perniagaan kecil sendiri", motivation: "money", financialTrait: "bercita-cita" },
  { goal: "menjaga nama baik dalam komuniti", motivation: "social-status", financialTrait: "sederhana" },
  { goal: "mengatasi rasa cemburu terhadap orang lain", motivation: "jealousy", financialTrait: "tertekan" },
  { goal: "menyelesaikan urusan kewangan lama", motivation: "greed", financialTrait: "tertekan" },
];

const NEIGHBORHOOD_LABELS: Record<WorldContext["neighborhoodType"], string> = {
  kampung: "kawasan kampung",
  "pinggir-bandar": "taman pinggir bandar",
  bandar: "pusat bandar",
  apartmen: "kawasan pangsapuri padat",
};

function pushHistory(state: StorylineState, entry: Omit<StorylineHistoryEntry, "id">): void {
  const id = `slh-${entry.tickId}-${entry.kind}-${state.storylineHistory.length + 1}`;
  state.storylineHistory.push({ id, ...entry });
  if (state.storylineHistory.length > STORYLINE_CAPS.maxHistory) {
    state.storylineHistory.splice(0, state.storylineHistory.length - STORYLINE_CAPS.maxHistory);
  }
}

/* ===== Seed Authoritative WorldState & Autonomous NPCs Without Duplicating Stores ===== */
function enrichInitialWorldState(g: any, ctx: WorldContext, rng: Rng): void {
  const w = g?.worldState;
  if (!w || typeof w !== "object") return;
  if (w.economy && typeof w.economy === "object") {
    const ecoDelta = ctx.economicMood === "berkembang" ? 6 : ctx.economicMood === "mencabar" ? -6 : 0;
    w.economy.jobOpportunities = clamp100((Number(w.economy.jobOpportunities) || 52) + ecoDelta + rngInt(rng, -4, 4));
    w.economy.businessHealth = clamp100((Number(w.economy.businessHealth) || 51) + ecoDelta + rngInt(rng, -3, 3));
    w.economy.costIndex = clamp100((Number(w.economy.costIndex) || 53) + (ctx.economicMood === "mencabar" ? 5 : rngInt(rng, -3, 3)));
    w.economy.community = clamp100(
      (Number(w.economy.community) || 55) +
      (ctx.socialClimate === "harmoni" ? 6 : ctx.socialClimate === "tegang" ? -6 : 0),
    );
    w.economy.crime = clamp100(
      (Number(w.economy.crime) || 34) + (ctx.neighborhoodType === "apartmen" ? 4 : ctx.neighborhoodType === "kampung" ? -4 : 0),
    );
  }
  if (w.area && typeof w.area === "object") {
    w.area.safety = clamp100((Number(w.area.safety) || 64) + (ctx.socialClimate === "harmoni" ? 4 : ctx.socialClimate === "tegang" ? -4 : 0));
  }
}

function seedAutonomousNpcTraits(
  g: any,
  npcRng: Rng,
  socialTheme: SocialStorylineId,
  npcGoals: NpcGoalSeed[],
): void {
  const goalMap = new Map(npcGoals.map((ng) => [ng.npcId, ng]));
  const age = Math.max(0, Math.floor(Number(g?.age) || 0));
  for (const n of activeNpcs(g) as any[]) {
    if (!n || typeof n !== "object") continue;
    const ng = goalMap.get(n.id);
    if (!Array.isArray(n.memory)) n.memory = [];
    if (ng && n.memory.length === 0 && age >= 7) {
      n.memory.push({
        age: Math.max(0, Math.floor(Number(n.age) || age)),
        type: "Latar",
        text: `Menumpukan perhatian untuk ${ng.goal}.`,
        weight: 1,
      });
    }
    if (ng?.financialTrait === "berjimat" && typeof n.disiplin === "number") {
      n.disiplin = clamp100(n.disiplin + 5);
    } else if (ng?.financialTrait === "bercita-cita" && typeof n.ambisi === "number") {
      n.ambisi = clamp100(n.ambisi + 6);
    }
    if (socialTheme === "competitive-friends" && n.relationToPlayer !== "Ibu" && n.relationToPlayer !== "Ayah") {
      if (typeof n.ambisi === "number") n.ambisi = clamp100(n.ambisi + rngInt(npcRng, 2, 7));
    }
  }
}

/* ===== Automatic Non-Repetitive Opening Introduction Composer ===== */
function composeAutomaticIntroduction(
  g: any,
  bg: LifeBackgroundProfile,
  worldContext: WorldContext,
  startingLocationNote: string,
  socialTheme: SocialStorylineId,
  rng: Rng,
): string {
  const age = Math.max(0, Math.floor(Number(g?.age) || 0));
  const fam = FAMILY_THEMES[bg.family];
  const child = CHILDHOOD_THEMES[bg.childhood];
  const edu = EDUCATION_THEMES[bg.education];
  const fin = FINANCIAL_THEMES[bg.financial];
  const socBg = SOCIAL_BG_THEMES[bg.social];
  const soc = SOCIAL_THEMES[socialTheme];

  const famIntro = age >= 13 ? fam.adultIntro : fam.intro;
  const placeSentence = `Di ${startingLocationNote}, suasana komuniti terasa ${worldContext.socialClimate} dengan rentak ekonomi yang ${worldContext.economicMood}.`;

  if (age <= 2) {
    const babyTemplates = [
      `${fam.intro} Hari-hari terawal kau bermula di ${startingLocationNote}, dikelilingi ${socBg.label.toLowerCase()} dan suasana yang ${worldContext.socialClimate}.`,
      `Dari ${startingLocationNote}, bab pertama hidup kau terbuka perlahan. ${fam.intro} ${child.note}`,
      `${placeSentence} ${fam.intro} ${fin.note}`,
      `Setiap tangisan dan langkah awal kau di ${startingLocationNote} diiringi latar ${fam.label.toLowerCase()}. ${child.note}`,
    ];
    return rngPick(rng, babyTemplates);
  }

  const structures = [
    `${famIntro} ${placeSentence} Sejak kecil, ${child.note.charAt(0).toLowerCase()}${child.note.slice(1)}`,
    `Membesar di ${startingLocationNote} membentuk rentak awal kau — ${fin.note.toLowerCase()} ${soc.envNote}`,
    `${placeSentence} Dari sudut pergaulan, ${socBg.note.charAt(0).toLowerCase()}${socBg.note.slice(1)} Dalam pelajaran pula, ${edu.note.charAt(0).toLowerCase()}${edu.note.slice(1)}`,
    `Hidup kau membawa gabungan ${fam.label.toLowerCase()} dan ${child.label.toLowerCase()}. ${famIntro} ${soc.envNote}`,
    `Di sebalik rutin harian di ${startingLocationNote}, ${fin.note.charAt(0).toLowerCase()}${fin.note.slice(1)} ${edu.note}`,
    `${famIntro} ${socBg.note} Suasana ekonomi kawasan yang ${worldContext.economicMood} bakal menguji setiap pilihan kau nanti.`,
  ];
  return rngPick(rng, structures);
}

/* ===== Build Initial Story Arcs Across All 5 Categories + Autonomous NPC Arc ===== */
function buildInitialArcs(
  g: any,
  rng: Rng,
  bg: LifeBackgroundProfile,
  socialTheme: SocialStorylineId,
  careerTheme: CareerEduStorylineId,
  conflictTheme: ConflictMysteryStorylineId,
  secrets: StorylineSecret[],
  primaryNpcId: string | null,
  secondaryNpcId: string | null,
): GeneratedStoryArc[] {
  const startAge = Math.max(0, Math.floor(Number(g.age) || 0));
  const fam = FAMILY_THEMES[bg.family];
  const soc = SOCIAL_THEMES[socialTheme];
  const car = CAREER_THEMES[careerTheme];
  const con = CONFLICT_THEMES[conflictTheme];
  const edu = EDUCATION_THEMES[bg.education];
  const fin = FINANCIAL_THEMES[bg.financial];
  const otherLabel = primaryNpcId ? npcLabel(g, primaryNpcId) : "seseorang yang kau kenal";
  const secondLabel = secondaryNpcId ? npcLabel(g, secondaryNpcId) : "kenalan lain";
  const secretForFamily = secrets.find((s) => s.category === "family") || null;
  const secretForConflict = secrets.find((s) => s.category === "mystery-conflict") || null;

  const familyInvolved =
    bg.family === "orphan"
      ? ["player"]
      : bg.family === "single-parent"
        ? (g.mother?.alive ? ["player", "mother"] : g.father?.alive ? ["player", "father"] : ["player"])
        : ["player", "mother", "father"];

  const arcs: GeneratedStoryArc[] = [
    /* 1. Family Arc */
    {
      id: `arc-fam-${bg.family}`,
      theme: bg.family,
      category: "family",
      title: `Jejak ${fam.label}`,
      involvedIds: familyInvolved,
      trigger: {
        minAge: Math.max(7, startAge),
        maxAge: 45,
        monthlyChance: bg.family === "ordinary" ? 0.1 : 0.16,
      },
      startingContext: fam.intro,
      developments: [
        "Perbualan kecil di rumah mula membuka cerita tentang latar keluarga.",
        "Keputusan keluarga menguji keseimbangan antara harapan sendiri dan orang tersayang.",
      ],
      decisionOpportunities: [
        {
          stage: 0,
          title: `Babak Keluarga: ${fam.label}`,
          text:
            bg.family === "orphan"
              ? "Kau terjumpa catatan ringkas tentang tempat kau mula berteduh dulu. Ada rasa ingin tahu dan ada juga rasa mahu terus melangkah ke depan."
              : "Malam ini suasana rumah agak berbeza. Perbincangan tentang masa depan keluarga mula menyentuh keputusan yang bakal kau ambil.",
          choices: [
            {
              id: "faham",
              label: "Dengar dan fahami keadaan keluarga",
              outcome: "Kau pilih mendengar dahulu. Hubungan terasa lebih jelas walaupun cabaran belum selesai.",
              statDeltas: { kebahagiaan: 2, disiplin: 2 },
              revealSecretId: secretForFamily?.id,
              nextStatus: "progress",
            },
            {
              id: "berdiri",
              label: "Tetapkan haluan sendiri dengan tegas",
              outcome: "Kau berterus terang tentang matlamat kau. Ada yang terkejut, tetapi kau lebih yakin dengan arah sendiri.",
              statDeltas: { disiplin: 3, reputasi: 1 },
              nextStatus: "progress",
            },
          ],
        },
        {
          stage: 1,
          title: "Titik Persefahaman",
          text: "Selepas beberapa bulan, kesan pendirian kau terhadap keluarga mula jelas kelihatan.",
          choices: [
            {
              id: "rapat",
              label: "Kekalkan sokongan dan komunikasi",
              outcome: "Ikatan menjadi lebih matang dan menjadi sandaran jangka panjang.",
              statDeltas: { kebahagiaan: 3, reputasi: 2 },
              nextStatus: "resolve",
            },
            {
              id: "jarak",
              label: "Jaga jarak sihat demi fokus sendiri",
              outcome: "Kau bergerak lebih bebas sambil menghormati ruang masing-masing.",
              statDeltas: { disiplin: 2 },
              nextStatus: "resolve",
            },
          ],
        },
      ],
      consequences: [],
      narrativeHistory: [],
      resolutionCondition: "Keputusan matang dicapai atau fasa hidup berubah.",
      status: "dormant",
      stage: 0,
      stages: 2,
      startedAge: null,
      startedMonth: null,
      lastProgressedTick: "",
      dueAtTotalMonth: 0,
      willNeverFire: bg.family === "ordinary" && rng() < 0.22,
      linkedSecretId: secretForFamily?.id ?? null,
    },

    /* 2. Social Arc */
    {
      id: `arc-soc-${socialTheme}`,
      theme: socialTheme,
      category: "social",
      title: soc.label,
      involvedIds: primaryNpcId ? ["player", primaryNpcId] : ["player"],
      trigger: {
        minAge: Math.max(8, startAge),
        maxAge: 60,
        requiresNpcAlive: Boolean(primaryNpcId),
        monthlyChance: 0.14,
      },
      startingContext: soc.envNote,
      developments: [soc.opportunity, soc.conflictSeed],
      decisionOpportunities: [
        {
          stage: 0,
          title: `Ujian Pergaulan: ${soc.label}`,
          text: `Hubungan kau dengan ${otherLabel} mula sampai ke persimpangan — antara menjaga kepercayaan atau melindungi diri sendiri.`,
          choices: [
            {
              id: "bina",
              label: "Bina kepercayaan secara terbuka",
              outcome: `Kau bercakap jujur dengan ${otherLabel}. Keadaan menjadi lebih telus.`,
              statDeltas: { reputasi: 2, kebahagiaan: 2 },
              antagonistTrigger: "reconciliation-attempt",
              nextStatus: "progress",
            },
            {
              id: "berhati",
              label: "Tetapkan sempadan dan perhati dulu",
              outcome: "Kau langkah perlahan tanpa mendedahkan semua rancangan kau.",
              statDeltas: { disiplin: 2, kepintaran: 1 },
              nextStatus: "progress",
            },
          ],
        },
        {
          stage: 1,
          title: "Keputusan Lingkaran Sosial",
          text: "Orang sekeliling mula menilai cara kau mengurus persahabatan dan reputasi.",
          choices: [
            {
              id: "kekal",
              label: "Utamakan kualiti hubungan",
              outcome: "Hanya beberapa kenalan kekal, tetapi mereka benar-benar boleh diharap.",
              statDeltas: { kebahagiaan: 3, reputasi: 2 },
              nextStatus: "resolve",
            },
            {
              id: "undur",
              label: "Tukar haluan dan cari lingkaran baharu",
              outcome: "Kau memilih suasana yang lebih sihat untuk langkah seterusnya.",
              statDeltas: { disiplin: 2, kebahagiaan: 1 },
              nextStatus: "resolve",
            },
          ],
        },
      ],
      consequences: [],
      narrativeHistory: [],
      resolutionCondition: "Sempadan sosial atau pakatan baharu dimuktamadkan.",
      status: "dormant",
      stage: 0,
      stages: 2,
      startedAge: null,
      startedMonth: null,
      lastProgressedTick: "",
      dueAtTotalMonth: 0,
      willNeverFire: rng() < 0.14,
      linkedSecretId: null,
    },

    /* 3. Career / Education Arc */
    {
      id: `arc-car-${careerTheme}`,
      theme: careerTheme,
      category: "career",
      title: car.label,
      involvedIds: ["player"],
      trigger: {
        minAge: Math.max(15, startAge),
        maxAge: 55,
        requiresJob: careerTheme === "workplace-competition" || careerTheme === "career-opportunity",
        requiresStudy: careerTheme === "academic-success" || careerTheme === "academic-failure",
        maxCash: careerTheme === "financial-obstacles" ? 2500 : undefined,
        monthlyChance: 0.15,
      },
      startingContext: car.opportunity,
      developments: [car.obstacle, car.opportunity],
      decisionOpportunities: [
        {
          stage: 0,
          title: `Persimpangan: ${car.label}`,
          text: `${car.obstacle} Pada masa yang sama, ada peluang baharu menanti keputusan kau.`,
          choices: [
            {
              id: "usaha",
              label: "Sahut cabaran dengan usaha penuh",
              outcome: "Kau peruntukkan tenaga dan masa demi membina asas yang lebih kukuh.",
              statDeltas: { kepintaran: 2, disiplin: 3, reputasi: 1 },
              nextStatus: "progress",
            },
            {
              id: "selamat",
              label: "Ambil langkah paling selamat",
              outcome: "Kau mengelak risiko besar dan mengekalkan kestabilan sedia ada.",
              statDeltas: { kebahagiaan: 1, disiplin: 1 },
              nextStatus: "progress",
            },
          ],
        },
        {
          stage: 1,
          title: "Hasil Pilihan Awal",
          text: "Beberapa bulan berlalu dan usaha kau dalam fasa ini mula menampakkan hasil nyata.",
          choices: [
            {
              id: "teruskan",
              label: "Ganda momentum yang sudah terbina",
              outcome: "Kau menamatkan fasa ini dengan keyakinan baharu terhadap potensi diri.",
              cashDelta: careerTheme === "financial-obstacles" ? 300 : 200,
              statDeltas: { reputasi: 3, kebahagiaan: 2 },
              nextStatus: "resolve",
            },
            {
              id: "rehat",
              label: "Stabilkan hidup dan tarik nafas sekejap",
              outcome: "Kau menutup babak ini dengan tenang dan teratur.",
              statDeltas: { kesihatan: 2, kebahagiaan: 2 },
              nextStatus: "resolve",
            },
          ],
        },
      ],
      consequences: [],
      narrativeHistory: [],
      resolutionCondition: "Fasa kerjaya atau pelajaran selesai dengan haluan jelas.",
      status: "dormant",
      stage: 0,
      stages: 2,
      startedAge: null,
      startedMonth: null,
      lastProgressedTick: "",
      dueAtTotalMonth: 0,
      willNeverFire: rng() < 0.12,
      linkedSecretId: null,
    },

    /* 4. Personal Arc (identity, skills, discipline, financial growth) */
    {
      id: `arc-per-${bg.education}-${bg.financial}`,
      theme: bg.education,
      category: "personal",
      title: `Jati Diri: ${edu.label}`,
      involvedIds: ["player"],
      trigger: {
        minAge: Math.max(11, startAge),
        maxAge: 62,
        monthlyChance: 0.13,
      },
      startingContext: `${edu.note} ${fin.note}`,
      developments: [
        "Tabiat harian kau mula menentukan sejauh mana matlamat jangka panjang boleh dicapai.",
        "Keadaan kewangan dan kesabaran diri diuji serentak.",
      ],
      decisionOpportunities: [
        {
          stage: 0,
          title: "Haluan Peribadi",
          text: `${edu.note} Sekarang masa untuk tentukan bagaimana kau mahu mengasah kelebihan diri.`,
          choices: [
            {
              id: "asah",
              label: "Bina tabiat disiplin setiap minggu",
              outcome: "Perubahan kecil yang konsisten mula membentuk rentak hidup yang lebih tersusun.",
              statDeltas: { disiplin: 3, kepintaran: 2 },
              nextStatus: "progress",
            },
            {
              id: "seimbang",
              label: "Utamakan ketenangan emosi dan kesihatan",
              outcome: "Kau memilih langkah sederhana supaya tidak cepat letih.",
              statDeltas: { kesihatan: 2, kebahagiaan: 3 },
              nextStatus: "progress",
            },
          ],
        },
        {
          stage: 1,
          title: "Kematangan Diri",
          text: "Setelah beberapa bulan berpegang pada pilihan awal, perubahan dalam diri kau mula disedari orang dekat.",
          choices: [
            {
              id: "kumpul",
              label: "Teruskan dengan matlamat baharu",
              outcome: "Kau menutup babak peribadi ini dengan keyakinan dan hala tuju yang lebih jelas.",
              statDeltas: { kebahagiaan: 2, reputasi: 2 },
              nextStatus: "resolve",
            },
            {
              id: "syukur",
              label: "Kekalkan keseimbangan yang sudah dicapai",
              outcome: "Kau belajar menghargai kemajuan diri tanpa terburu-buru.",
              statDeltas: { kesihatan: 2, kebahagiaan: 2 },
              nextStatus: "resolve",
            },
          ],
        },
      ],
      consequences: [],
      narrativeHistory: [],
      resolutionCondition: "Fasa pertumbuhan peribadi mencapai kematangan baharu.",
      status: "dormant",
      stage: 0,
      stages: 2,
      startedAge: null,
      startedMonth: null,
      lastProgressedTick: "",
      dueAtTotalMonth: 0,
      willNeverFire: rng() < 0.16,
      linkedSecretId: null,
    },

    /* 5. Mystery & Conflict Arc */
    {
      id: `arc-con-${conflictTheme}`,
      theme: conflictTheme,
      category: "mystery-conflict",
      title: con.label,
      involvedIds: primaryNpcId ? ["player", primaryNpcId] : ["player"],
      trigger: {
        minAge: Math.max(12, startAge),
        maxAge: 65,
        monthlyChance: 0.12,
      },
      startingContext: con.potentialConflict,
      developments: [
        "Petunjuk kecil mula muncul dan menimbulkan persoalan.",
        con.potentialConflict,
      ],
      decisionOpportunities: [
        {
          stage: 0,
          title: `Isyarat Awal: ${con.label}`,
          text: `Satu perkara kecil melibatkan ${otherLabel} menimbulkan tanda tanya. Kau boleh menyiasat sekarang atau membiarkannya berlalu.`,
          choices: [
            {
              id: "siasat",
              label: "Semak fakta dengan tenang",
              outcome: "Kau mengumpul gambaran sebenar tanpa terburu-buru menuduh sesiapa.",
              statDeltas: { kepintaran: 2, disiplin: 2 },
              revealSecretId: secretForConflict?.id,
              nextStatus: "progress",
            },
            {
              id: "tegur",
              label: "Tegur secara langsung",
              outcome: `Pertemuan dengan ${otherLabel} menjadi hangat seketika, tetapi perkara yang terpendam mula jelas.`,
              statDeltas: { reputasi: 1 },
              antagonistTrigger: "competition",
              nextStatus: "progress",
            },
            {
              id: "biar",
              label: "Biarkan buat masa ini",
              outcome: "Ketegangan kelihatan reda seketika, walaupun persoalannya belum tentu tamat.",
              statDeltas: { kebahagiaan: 1 },
              nextStatus: "expire",
            },
          ],
        },
        {
          stage: 1,
          title: `Penyelesaian ${con.label}`,
          text: "Segala fakta kini berada di hadapan kau. Pilihan terakhir menentukan bagaimana kisah ini ditutup.",
          choices: [
            {
              id: "damai",
              label: "Tamatkan secara berhemah",
              outcome: "Kau memilih penyelesaian yang memelihara nama baik dan ketenangan jangka panjang.",
              statDeltas: { reputasi: 3, kebahagiaan: 3 },
              antagonistTrigger: "player-apology",
              nextStatus: "resolve",
            },
            {
              id: "tegas",
              label: "Pertahankan prinsip walaupun berisiko",
              outcome: "Kau berdiri teguh atas prinsip sendiri; hubungan berubah, tetapi kau tidak menyesal.",
              statDeltas: { disiplin: 3, reputasi: 2 },
              antagonistTrigger: "player-insult",
              nextStatus: "resolve",
            },
          ],
        },
      ],
      consequences: [],
      narrativeHistory: [],
      resolutionCondition: "Isu diselesaikan, diredakan, atau dibiarkan berlalu.",
      status: "dormant",
      stage: 0,
      stages: 2,
      startedAge: null,
      startedMonth: null,
      lastProgressedTick: "",
      dueAtTotalMonth: 0,
      willNeverFire: rng() < 0.18,
      linkedSecretId: secretForConflict?.id ?? null,
    },
  ];

  /* 6. NPC-Autonomous Arc (runs quietly in background when secondary NPC is alive) */
  if (secondaryNpcId) {
    arcs.push({
      id: `arc-npc-${secondaryNpcId}`,
      theme: "autonomous-npc",
      category: "social",
      title: `Langkah ${secondLabel}`,
      involvedIds: [secondaryNpcId],
      isNpcAutonomous: true,
      trigger: {
        minAge: Math.max(10, startAge),
        maxAge: 75,
        requiresNpcAlive: true,
        monthlyChance: 0.12,
      },
      startingContext: `${secondLabel} sedang merancang perubahan dalam hidupnya sendiri.`,
      developments: [
        `${secondLabel} membuat beberapa persediaan senyap untuk masa depannya.`,
        `${secondLabel} berkongsi khabar tentang pencapaiannya dengan orang sekeliling.`,
      ],
      decisionOpportunities: [],
      consequences: [],
      narrativeHistory: [],
      resolutionCondition: "NPC mencapai fasa baharu dalam hidupnya.",
      status: "dormant",
      stage: 0,
      stages: 2,
      startedAge: null,
      startedMonth: null,
      lastProgressedTick: "",
      dueAtTotalMonth: 0,
      willNeverFire: rng() < 0.2,
      linkedSecretId: null,
    });
  }

  return arcs.slice(0, STORYLINE_CAPS.maxArcs);
}

/* ===== Validation & Recovery For Generated Life ===== */
export function validateGeneratedLife(g: any): { ok: boolean; reasons: string[] } {
  const reasons: string[] = [];
  if (!g || typeof g !== "object") return { ok: false, reasons: ["game-object-missing"] };
  const sl = g.storyline as StorylineState | undefined;
  if (!sl || !sl.generated) return { ok: false, reasons: ["storyline-missing"] };
  if (!Number.isInteger(sl.worldSeed) || sl.worldSeed <= 0) reasons.push("invalid-world-seed");
  const tier = String(g.family || "M40");
  const fam = sl.familyTheme;
  if (tier === "B40" && (fam === "wealthy" || fam === "influential" || sl.lifeBackground?.financial === "comfortable" || sl.lifeBackground?.financial === "family-assets")) {
    reasons.push("b40-wealthy-contradiction");
  }
  if (tier === "T20" && (fam === "poor" || fam === "financial-problems" || sl.careerTheme === "financial-obstacles" || sl.lifeBackground?.financial === "struggling" || sl.lifeBackground?.financial === "family-debt" || sl.lifeBackground?.financial === "limited-resources")) {
    reasons.push("t20-poor-contradiction");
  }
  if (fam === "orphan") {
    if (sl.conflictTheme === "family-dispute") reasons.push("orphan-family-dispute");
    if (g.mother?.alive || g.father?.alive) reasons.push("orphan-living-parents");
  }
  if (!sl.openingHook || sl.openingHook.trim().length < 20) reasons.push("missing-opening-hook");
  for (const sec of sl.secrets || []) {
    if (!sec.revealed && sl.openingHook.includes(sec.summary)) {
      reasons.push("unrevealed-secret-leaked-in-intro");
    }
  }
  const npcIds = new Set(["player", "mother", "father", "friend", ...((g.npcs || []).map((n: any) => n?.id).filter(Boolean))]);
  for (const ng of sl.npcGoals || []) {
    if (!npcIds.has(ng.npcId)) reasons.push(`invalid-npc-goal-id:${ng.npcId}`);
  }
  for (const arc of sl.arcs || []) {
    for (const pid of arc.involvedIds || []) {
      if (!npcIds.has(pid)) reasons.push(`invalid-arc-participant:${pid}`);
    }
  }
  return { ok: reasons.length === 0, reasons };
}

export function recoverInvalidLife(g: any, rawSeed: number): StorylineState {
  const safeSeed = normalizeSeed(rawSeed, 20261228);
  const repaired = generateNewGameStoryline(g, safeSeed);
  const check = validateGeneratedLife(g);
  if (!check.ok) {
    /* Deterministic safe recovery pass with fallback seed */
    return generateNewGameStoryline(g, ((safeSeed ^ 0x9e3779b9) >>> 0) || 777123);
  }
  return repaired;
}

/* ===== Public API: Generate ONCE during New Game ===== */
export function generateNewGameStoryline(g: any, rawSeed: number): StorylineState {
  const streams = createLifeRngStreams(rawSeed);
  const { worldSeed, family: familyRng, npc: npcRng, world: worldRng, storyline: storyRng, antagonist: antRng } = streams;
  const startAge = Math.max(0, Math.floor(Number(g.age) || 0));
  const startMonth = Math.max(0, Math.min(11, Math.floor(Number(g.month ?? g.birthMonth ?? 0)) || 0));
  const tier = ["B40", "M40", "T20"].includes(g.family) ? g.family : "M40";

  const siblingCount = Array.isArray(g.npcs)
    ? g.npcs.filter((n: any) => n && n.relationToPlayer === "Adik-beradik").length
    : 0;

  const familyTheme = pickFamilyTheme(tier, siblingCount, familyRng);
  const childhood = pickChildhoodTheme(tier, familyTheme, familyRng);
  const education = pickEducationTheme(tier, familyTheme, childhood, storyRng);
  const financial = pickFinancialTheme(tier, familyTheme, familyRng);
  const social = pickSocialBgTheme(familyTheme, childhood, storyRng);
  const lifeBackground: LifeBackgroundProfile = {
    family: familyTheme,
    childhood,
    education,
    financial,
    social,
  };

  const socialTheme = pickSocialTheme(familyTheme, social, storyRng);
  const careerTheme = pickCareerTheme(tier, familyTheme, education, storyRng);
  const conflictTheme = pickConflictTheme(familyTheme, socialTheme, careerTheme, storyRng);

  const fam = FAMILY_THEMES[familyTheme];
  const soc = SOCIAL_THEMES[socialTheme];
  const car = CAREER_THEMES[careerTheme];
  const con = CONFLICT_THEMES[conflictTheme];

  const worldContext = buildWorldContext(String(g.state || "Selangor"), tier, familyTheme, worldRng);
  enrichInitialWorldState(g, worldContext, worldRng);

  /* Apply gentle, realistic initial condition adjustments from background */
  if (startAge >= 16 && typeof g.cash === "number") {
    let cashFactor = fam.cashDeltaFactor;
    if (financial === "family-assets" || financial === "comfortable") cashFactor *= 1.15;
    if (financial === "struggling" || financial === "limited-resources") cashFactor *= 0.85;
    g.cash = Math.max(0, Math.round(g.cash * cashFactor));
    if (financial === "family-debt" && tier !== "T20" && typeof g.debtFamily === "number" && g.debtFamily === 0) {
      g.debtFamily = rngInt(familyRng, 300, 900);
    }
  }
  if (g.stats && typeof g.stats === "object") {
    if (typeof g.stats.reputasi === "number") g.stats.reputasi = clamp100(g.stats.reputasi + fam.repDelta);
    if (typeof g.stats.kebahagiaan === "number") g.stats.kebahagiaan = clamp100(g.stats.kebahagiaan + fam.happyDelta);
    if (education === "strong-academic" && typeof g.stats.kepintaran === "number") {
      g.stats.kepintaran = clamp100(g.stats.kepintaran + 4);
    } else if (education === "talented-student" && typeof g.stats.disiplin === "number") {
      g.stats.disiplin = clamp100(g.stats.disiplin + 3);
    }
  }

  /* Family structure consistency */
  if ((familyTheme === "broken" || familyTheme === "complicated-relationships") && g.mother && g.father) {
    g.mother.closeness = clamp100((g.mother.closeness ?? 70) - 8);
    g.father.closeness = clamp100((g.father.closeness ?? 70) - 10);
  }
  if (familyTheme === "single-parent") {
    if (familyRng() < 0.72 && g.father) {
      g.father.alive = false;
      g.father.deathAge = Math.max(0, startAge);
    } else if (g.mother) {
      g.mother.alive = false;
      g.mother.deathAge = Math.max(0, startAge);
    }
    if (g.flags) g.flags.keluarga_tunggal = true;
  }
  if (familyTheme === "adopted") {
    if (g.flags) g.flags.anak_angkat = true;
    if (g.mother) g.mother.closeness = clamp100((g.mother.closeness ?? 70) + 4);
    if (g.father) g.father.closeness = clamp100((g.father.closeness ?? 70) + 4);
  }
  if (familyTheme === "orphan") {
    /* Preserve mother/father records for Name Engine/save invariants, while
       clearly reflecting orphan background in closeness & flags */
    if (g.mother) { g.mother.alive = false; g.mother.deathAge = Math.max(0, startAge); }
    if (g.father) { g.father.alive = false; g.father.deathAge = Math.max(0, startAge); }
    if (g.flags) g.flags.latar_yatim = true;
  }

  /* Select living NPCs for goals, autonomous evolution & subtle antagonist bridge */
  const eligibleNpcs = activeNpcs(g).filter((n: any) => n && n.id && n.id !== "player") as any[];
  const shuffledNpcs = [...eligibleNpcs].sort(() => npcRng() - 0.5);
  const npcGoals: NpcGoalSeed[] = shuffledNpcs.slice(0, Math.min(5, STORYLINE_CAPS.maxNpcGoals)).map((n) => {
    const picked = rngPick(npcRng, NPC_GOAL_POOL);
    return {
      npcId: n.id,
      goal: picked.goal,
      motivation: picked.motivation,
      financialTrait: picked.financialTrait,
      tension: rngInt(npcRng, 10, 65),
      relationHint: socialTheme === "competitive-friends" ? "saingan-sihat" : socialTheme === "toxic-relationships" ? "tegang" : "biasa",
      lastEvolvedAge: startAge,
    };
  });

  seedAutonomousNpcTraits(g, npcRng, socialTheme, npcGoals);

  const primaryNpcId = npcGoals[0]?.npcId ?? null;
  const secondaryNpcId = npcGoals[1]?.npcId ?? null;

  /* Link selected NPC(s) via frozen Malaysia Antagonist Engine PUBLIC API only */
  const antagonistLinkIds: string[] = [];
  if (
    primaryNpcId &&
    startAge >= 7 &&
    (socialTheme === "toxic-relationships" ||
      socialTheme === "competitive-friends" ||
      conflictTheme === "rivalry" ||
      conflictTheme === "betrayal" ||
      social === "complicated-friendships")
  ) {
    const antState = ensureAntagonistState(g);
    const prof = ensureNpcProfile(g, antState, primaryNpcId, antRng, {
      forcedArchetype:
        socialTheme === "toxic-relationships"
          ? "manipulator"
          : conflictTheme === "betrayal"
            ? "betrayer"
            : "jealous-rival",
      allowFictional: startAge >= 18,
    });
    if (prof) {
      updateRelationship(g, antState, primaryNpcId, "player", {
        score: socialTheme === "toxic-relationships" ? -16 : -8,
        awareness: conflictTheme !== "betrayal",
        secret: conflictTheme === "betrayal",
        reason: `Latar awal: ${soc.label}`,
      });
      antagonistLinkIds.push(primaryNpcId);
    }
  }

  /* Generate hidden secrets (NEVER revealed in opening intro!) */
  const familyInvolved =
    familyTheme === "orphan"
      ? ["player"]
      : familyTheme === "single-parent"
        ? (g.mother?.alive ? ["player", "mother"] : g.father?.alive ? ["player", "father"] : ["player"])
        : ["player", "mother", "father"];
  const secrets: StorylineSecret[] = [
    {
      id: `sec-con-${worldSeed.toString(36)}`,
      category: "mystery-conflict",
      summary: con.secretTemplate,
      clueText: "Ada sedikit ketidakselarasan dalam cerita yang kau dengar kebelakangan ini.",
      revealMinAge: Math.max(startAge + 2, 14),
      revealed: false,
      revealedAge: null,
      involvedIds: primaryNpcId ? ["player", primaryNpcId] : ["player"],
    },
  ];
  if (
    familyTheme === "hidden-history" ||
    familyTheme === "adopted" ||
    familyTheme === "broken" ||
    familyTheme === "influential" ||
    storyRng() < 0.45
  ) {
    secrets.push({
      id: `sec-fam-${worldSeed.toString(36)}`,
      category: "family",
      summary:
        familyTheme === "adopted"
          ? "Masih ada maklumat lama tentang keluarga asal yang belum pernah dikongsikan kepada kau."
          : familyTheme === "influential"
            ? "Kedudukan keluarga kau dahulu pernah bergantung pada satu perjanjian yang tidak diceritakan."
            : familyTheme === "broken"
              ? "Punca sebenar keretakan keluarga berkait dengan satu keputusan besar bertahun lalu."
              : "Ada nama kenalan lama keluarga yang sengaja tidak lagi disebut di rumah.",
      clueText: "Topik masa lalu keluarga kerap dialihkan setiap kali hampir disentuh.",
      revealMinAge: Math.max(startAge + 3, 15),
      revealed: false,
      revealedAge: null,
      involvedIds: familyInvolved.filter((x) => x !== "player").length ? familyInvolved : ["player"],
    });
  }

  const arcs = buildInitialArcs(
    g,
    storyRng,
    lifeBackground,
    socialTheme,
    careerTheme,
    conflictTheme,
    secrets,
    primaryNpcId,
    secondaryNpcId,
  );

  const startingLocationNote = `${NEIGHBORHOOD_LABELS[worldContext.neighborhoodType]} di ${g.district || g.state}, ${g.state}`;
  const openingHook = composeAutomaticIntroduction(
    g,
    lifeBackground,
    worldContext,
    startingLocationNote,
    socialTheme,
    storyRng,
  );
  const signature = `${familyTheme}|${childhood}|${education}|${financial}|${social}|${socialTheme}|${careerTheme}|${conflictTheme}|${worldContext.neighborhoodType}|${worldContext.economicMood}|${worldContext.socialClimate}`;

  const state: StorylineState = {
    version: STORYLINE_SCHEMA_VERSION,
    worldSeed,
    generated: true,
    autoStarted: true,
    generatedAtAge: startAge,
    generatedAtMonth: startMonth,
    signature,
    lifeBackground,
    familyTheme,
    socialTheme,
    careerTheme,
    conflictTheme,
    startingLocationNote,
    backgroundSummary: `${fam.label} · ${CHILDHOOD_THEMES[childhood].label} · ${FINANCIAL_THEMES[financial].label}`,
    openingHook,
    financialBaseline: {
      tier,
      cashNote: FINANCIAL_THEMES[financial].label,
      hasEarlyObstacle:
        careerTheme === "financial-obstacles" ||
        familyTheme === "poor" ||
        familyTheme === "financial-problems" ||
        familyTheme === "orphan" ||
        financial === "struggling" ||
        financial === "family-debt",
    },
    socialEnvironment: `${SOCIAL_BG_THEMES[social].label} — ${soc.envNote}`,
    worldContext,
    initialOpportunities: [soc.opportunity, car.opportunity].slice(0, STORYLINE_CAPS.maxOpportunities),
    potentialConflicts: [soc.conflictSeed, con.potentialConflict].slice(0, STORYLINE_CAPS.maxConflicts),
    secrets,
    npcGoals,
    antagonistLinkIds,
    arcs,
    storylineHistory: [],
    processedMonthlyTicks: [],
    lastMonthlyTick: "",
    pendingPopup: null,
    counters: {
      arcsTriggered: 0,
      arcsResolved: 0,
      arcsExpired: 0,
      secretsRevealed: 0,
      monthlyTicks: 0,
      narrativesProduced: 0,
      npcAutonomousEvents: 0,
    },
  };

  g.storyline = state;
  return state;
}

/* ===== Idempotent Migration / Non-Regenerating Guard ===== */
export function ensureStorylineState(g: any): StorylineState | null {
  if (!g || typeof g !== "object") return null;
  if (!g.storyline || typeof g.storyline !== "object") {
    /* Legacy save without generated storyline: NEVER regenerate its
       family, relationships, or starting narrative on load. */
    g.storyline = {
      version: STORYLINE_SCHEMA_VERSION,
      worldSeed: normalizeSeed(g.rngSeed ?? g.seed ?? 1),
      generated: false,
      generatedAtAge: Math.max(0, Math.floor(Number(g.age) || 0)),
      generatedAtMonth: Math.max(0, Math.min(11, Math.floor(Number(g.month ?? g.birthMonth ?? 0)) || 0)),
      signature: "legacy-save",
      lifeBackground: {
        family: "ordinary",
        childhood: "stable",
        education: "average-academic",
        financial: "average",
        social: "small-circle",
      },
      familyTheme: "ordinary",
      socialTheme: "ordinary-circle",
      careerTheme: "unexpected-pivot",
      conflictTheme: "unexpected-event",
      startingLocationNote: `${g.district || g.state || "Malaysia"}`,
      backgroundSummary: "Simpanan klasik (kisah sedia ada dikekalkan)",
      openingHook: "",
      financialBaseline: { tier: g.family || "M40", cashNote: "Dikekalkan daripada simpanan lama", hasEarlyObstacle: false },
      socialEnvironment: "",
      worldContext: {
        economicMood: "stabil",
        socialClimate: "harmoni",
        communityTension: 30,
        opportunityIndex: 50,
        neighborhoodType: "pinggir-bandar",
      },
      initialOpportunities: [],
      potentialConflicts: [],
      secrets: [],
      npcGoals: [],
      antagonistLinkIds: [],
      arcs: [],
      storylineHistory: [],
      processedMonthlyTicks: [],
      lastMonthlyTick: "",
      pendingPopup: null,
      counters: {
        arcsTriggered: 0,
        arcsResolved: 0,
        arcsExpired: 0,
        secretsRevealed: 0,
        monthlyTicks: 0,
        narrativesProduced: 0,
        npcAutonomousEvents: 0,
      },
    } satisfies StorylineState;
    return g.storyline;
  }

  const s = g.storyline as StorylineState;
  s.version = STORYLINE_SCHEMA_VERSION;
  s.worldSeed = normalizeSeed(s.worldSeed ?? g.rngSeed ?? g.seed ?? 1);
  if (!s.lifeBackground || typeof s.lifeBackground !== "object") {
    s.lifeBackground = {
      family: s.familyTheme || "ordinary",
      childhood: "stable",
      education: "average-academic",
      financial: s.financialBaseline?.hasEarlyObstacle ? "struggling" : "average",
      social: "small-circle",
    };
  }
  if (!Array.isArray(s.arcs)) s.arcs = [];
  for (const arc of s.arcs) {
    if (!Array.isArray(arc.narrativeHistory)) arc.narrativeHistory = [];
  }
  if (!Array.isArray(s.secrets)) s.secrets = [];
  if (!Array.isArray(s.npcGoals)) s.npcGoals = [];
  for (const ng of s.npcGoals) {
    if (!ng.financialTrait) ng.financialTrait = "sederhana";
    if (typeof ng.lastEvolvedAge !== "number") ng.lastEvolvedAge = s.generatedAtAge ?? 0;
  }
  if (!Array.isArray(s.storylineHistory)) s.storylineHistory = [];
  if (!Array.isArray(s.processedMonthlyTicks)) s.processedMonthlyTicks = [];
  if (!Array.isArray(s.antagonistLinkIds)) s.antagonistLinkIds = [];
  if (!Array.isArray(s.initialOpportunities)) s.initialOpportunities = [];
  if (!Array.isArray(s.potentialConflicts)) s.potentialConflicts = [];
  if (s.pendingPopup === undefined) s.pendingPopup = null;
  if (s.processedMonthlyTicks.length > STORYLINE_CAPS.maxProcessedTicks) {
    s.processedMonthlyTicks = s.processedMonthlyTicks.slice(-STORYLINE_CAPS.maxProcessedTicks);
  }
  if (s.storylineHistory.length > STORYLINE_CAPS.maxHistory) {
    s.storylineHistory = s.storylineHistory.slice(-STORYLINE_CAPS.maxHistory);
  }
  s.counters = {
    arcsTriggered: 0,
    arcsResolved: 0,
    arcsExpired: 0,
    secretsRevealed: 0,
    monthlyTicks: 0,
    narrativesProduced: 0,
    npcAutonomousEvents: 0,
    ...(s.counters || {}),
  };
  return s;
}

/* ===== Trigger Evaluation against Authoritative Game State ===== */
function arcConditionsMet(g: any, arc: GeneratedStoryArc): boolean {
  const age = Math.max(0, Math.floor(Number(g.age) || 0));
  const t = arc.trigger;
  if (age < t.minAge || age > t.maxAge) return false;
  if (typeof t.minCash === "number" && (Number(g.cash) || 0) < t.minCash) return false;
  if (typeof t.maxCash === "number" && (Number(g.cash) || 0) > t.maxCash) return false;
  if (typeof t.minDebt === "number") {
    const debt = (Number(g.debtFamily) || 0) + (Number(g.debtCard) || 0) + (Number(g.ptptn) || 0);
    if (debt < t.minDebt) return false;
  }
  if (typeof t.minReputasi === "number" && (Number(g.stats?.reputasi) || 50) < t.minReputasi) return false;
  if (typeof t.maxReputasi === "number" && (Number(g.stats?.reputasi) || 50) > t.maxReputasi) return false;
  if (t.requiresJob && !g.job) return false;
  if (t.requiresStudy && !g.studying) return false;
  if (t.requiresNpcAlive) {
    const hasNpc = arc.involvedIds.some((id) => id !== "player" && Boolean(lookupNpc(g, id)?.alive));
    if (!hasNpc) return false;
  }
  return true;
}

/* ===== Autonomous Monthly NPC Evolution (bounded & grounded) ===== */
function runAutonomousNpcMonth(
  g: any,
  state: StorylineState,
  rng: Rng,
  age: number,
  month: number,
  tickId: string,
): number {
  let npcEvents = 0;
  const maxUpdates = 2;
  for (const goal of state.npcGoals) {
    if (npcEvents >= maxUpdates) break;
    const npc = lookupNpc(g, goal.npcId) as any;
    if (!npc || !npc.alive || npc.left) continue;

    /* Mild organic goal tension drift */
    if (rng() < 0.14) {
      goal.tension = clamp100(goal.tension + (rng() < 0.55 ? 3 : -2));
    }

    /* Independent NPC monthly action (25% chance per tracked NPC, budget-capped) */
    if (rng() >= 0.25) continue;
    const short = npcLabel(g, goal.npcId);
    const npcAge = Math.max(0, Math.floor(Number(npc.age) || age));

    if (!Array.isArray(npc.memory)) npc.memory = [];

    if (npcAge >= 18 && !npc.job && !npc.business && !npc.retired && rng() < 0.35) {
      npc.job = rngPick(rng, ["Pembantu tadbir", "Juruteknik", "Penolong jualan", "Eksekutif muda"]);
      npc.salary = rngInt(rng, 1800, 3200);
      npc.prestasi = clamp100((Number(npc.prestasi) || 55) + 4);
      npc.bahagia = clamp100((Number(npc.bahagia) || 60) + 4);
      const memText = `${short} memulakan kerja baharu sebagai ${npc.job}.`;
      npc.memory.push({ age: npcAge, type: "Kerjaya", text: memText, weight: 2 });
      if (npc.memory.length > 40) npc.memory.splice(0, npc.memory.length - 40);
      pushHistory(state, { age, month, tickId, arcId: null, kind: "npc-autonomous", text: memText });
      goal.lastEvolvedAge = age;
      npcEvents++;
    } else if (npc.job && rng() < 0.4) {
      npc.prestasi = clamp100((Number(npc.prestasi) || 60) + rngInt(rng, -1, 3));
      npc.cash = Math.max(0, (Number(npc.cash) || 0) + Math.round((Number(npc.salary) || 1800) * 0.08));
      goal.lastEvolvedAge = age;
      npcEvents++;
    } else if (rng() < 0.35 && state.npcGoals.length >= 2) {
      /* Autonomous NPC goal shift or relationship micro-adjustment */
      const otherGoal = state.npcGoals.find((o) => o.npcId !== goal.npcId);
      const otherNpc = otherGoal ? (lookupNpc(g, otherGoal.npcId) as any) : null;
      if (otherNpc && otherNpc.alive) {
        const otherShort = npcLabel(g, otherGoal!.npcId);
        const warm = goal.tension < 50 && rng() < 0.65;
        npc.bahagia = clamp100((Number(npc.bahagia) || 60) + (warm ? 2 : -1));
        const memText = warm
          ? `${short} dan ${otherShort} berkerjasama mengurus hal komuniti bersama.`
          : `${short} menyimpan perbezaan pendapat dengan ${otherShort} soal ${goal.goal}.`;
        npc.memory.push({ age: npcAge, type: warm ? "Sosial" : "Ketegangan", text: memText, weight: 1 });
        if (npc.memory.length > 40) npc.memory.splice(0, npc.memory.length - 40);
        pushHistory(state, { age, month, tickId, arcId: null, kind: "npc-autonomous", text: memText });
        if (!warm && state.antagonistLinkIds.includes(npc.id) && age >= 7) {
          const antState = ensureAntagonistState(g);
          updateRelationship(g, antState, npc.id, otherNpc.id, {
            score: -4,
            awareness: true,
            reason: "Perselisihan matlamat bulanan",
          });
        }
        npcEvents++;
      }
    }
  }
  state.counters.npcAutonomousEvents += npcEvents;
  return npcEvents;
}

/* ===== Monthly World Tick Integration (idempotent per age:month) ===== */
export function tickStorylineMonth(g: any): {
  triggered: number;
  progressed: number;
  secretsRevealed: number;
  npcAutonomous: number;
  skipped: boolean;
} {
  try {
    if (!g || g.dead) return { triggered: 0, progressed: 0, secretsRevealed: 0, npcAutonomous: 0, skipped: true };
    const age = Math.max(0, Math.floor(Number(g.age) || 0));
    const month = Math.max(0, Math.min(11, Math.floor(Number(g.month ?? g.birthMonth ?? 0)) || 0));
    const tickId = tickIdFor(age, month);
    const rawSl = g.storyline;
    if (rawSl && typeof rawSl === "object") {
      if (!rawSl.generated || rawSl.lastMonthlyTick === tickId) {
        return { triggered: 0, progressed: 0, secretsRevealed: 0, npcAutonomous: 0, skipped: true };
      }
    }
    const state = ensureStorylineState(g);
    if (!state || !state.generated) {
      return { triggered: 0, progressed: 0, secretsRevealed: 0, npcAutonomous: 0, skipped: true };
    }
    if (state.lastMonthlyTick === tickId || state.processedMonthlyTicks.includes(tickId)) {
      return { triggered: 0, progressed: 0, secretsRevealed: 0, npcAutonomous: 0, skipped: true };
    }

    const totalM = totalMonthsOf(g);
    const rng = mulberry32((state.worldSeed ^ (totalM * 2654435761) ^ 0x4d4f4e54) >>> 0);
    let triggered = 0;
    let progressed = 0;
    let secretsRevealed = 0;

    /* 1. Evaluate dormant arcs against real simulation state */
    for (const arc of state.arcs) {
      if (arc.status === "dormant") {
        if (age > arc.trigger.maxAge) {
          arc.status = "expired";
          state.counters.arcsExpired++;
          const msg = `Peluang kisah "${arc.title}" berlalu seiring masa.`;
          arc.narrativeHistory.push(msg);
          pushHistory(state, { age, month, tickId, arcId: arc.id, kind: "arc-expired", text: msg });
          continue;
        }
        if (arc.willNeverFire) continue;
        if (!arcConditionsMet(g, arc)) continue;
        if (rng() < arc.trigger.monthlyChance) {
          arc.status = "active";
          arc.stage = 0;
          arc.startedAge = age;
          arc.startedMonth = month;
          arc.lastProgressedTick = tickId;
          arc.dueAtTotalMonth = totalM + rngInt(rng, 1, 3);
          state.counters.arcsTriggered++;
          triggered++;
          const msg = `Kisah baharu bermula: ${arc.title}.`;
          arc.narrativeHistory.push(arc.startingContext);
          pushHistory(state, { age, month, tickId, arcId: arc.id, kind: "arc-triggered", text: msg });
          if (Array.isArray(g.timeline) && g.timeline.length < 600) {
            g.timeline.push({ age, title: arc.title, text: arc.startingContext, kind: "arc" });
            state.counters.narrativesProduced++;
          }
          break; /* at most 1 new arc trigger per month to keep pacing calm */
        }
      }
    }

    /* 2. Progress autonomous NPC-only active arcs without blocking player popups */
    for (const arc of state.arcs) {
      if (!arc.isNpcAutonomous || arc.status !== "active" || arc.dueAtTotalMonth > totalM) continue;
      if (arc.involvedIds.some((id) => !lookupNpc(g, id)?.alive)) {
        arc.status = "expired";
        continue;
      }
      const dev = arc.developments[Math.min(arc.stage, arc.developments.length - 1)] || arc.startingContext;
      arc.narrativeHistory.push(dev);
      arc.lastProgressedTick = tickId;
      pushHistory(state, { age, month, tickId, arcId: arc.id, kind: "arc-progressed", text: dev });
      if (arc.stage >= arc.stages - 1) {
        arc.status = "resolved";
        state.counters.arcsResolved++;
        pushHistory(state, {
          age, month, tickId, arcId: arc.id, kind: "arc-resolved",
          text: `Perkembangan "${arc.title}" mencapai penutupnya.`,
        });
      } else {
        arc.stage += 1;
        arc.dueAtTotalMonth = totalM + rngInt(rng, 2, 4);
      }
      progressed++;
    }

    /* 3. Check player active arcs for due monthly decision popup */
    if (!state.pendingPopup && age >= 7) {
      const dueArc = state.arcs.find(
        (a) =>
          !a.isNpcAutonomous &&
          a.status === "active" &&
          a.dueAtTotalMonth <= totalM &&
          a.decisionOpportunities[a.stage],
      );
      if (dueArc) {
        const dp = dueArc.decisionOpportunities[dueArc.stage];
        const catLabel =
          dueArc.category === "family"
            ? "Keluarga"
            : dueArc.category === "social"
              ? "Hubungan"
              : dueArc.category === "career"
                ? "Kerjaya"
                : dueArc.category === "personal"
                  ? "Peribadi"
                  : "Kisah";
        state.pendingPopup = {
          id: `arcgen:${dueArc.id}:${dueArc.stage}`,
          arcId: dueArc.id,
          stage: dueArc.stage,
          category: catLabel,
          title: dp.title,
          text: dp.text,
          choices: dp.choices.map((c) => ({
            label: c.label,
            outcome: c.outcome,
            eff: {
              ...(c.cashDelta ? { cash: c.cashDelta } : {}),
              ...(c.statDeltas ? { stats: { ...c.statDeltas } } : {}),
              flags: {
                arcgen_id: dueArc.id,
                arcgen_choice: c.id,
              },
            },
          })),
        };
        progressed++;
      }
    }

    /* 4. Autonomous NPC career/study/social/memory evolution */
    const npcAutonomous = runAutonomousNpcMonth(g, state, rng, age, month, tickId);

    /* 5. Subtle world mood sync from actual WorldState conditions */
    if (g.worldState?.economy && rng() < 0.08) {
      const jobs = Number(g.worldState.economy.jobOpportunities) || 50;
      const comm = Number(g.worldState.economy.community) || 55;
      state.worldContext.economicMood = jobs >= 58 ? "berkembang" : jobs <= 42 ? "mencabar" : "stabil";
      state.worldContext.socialClimate = comm >= 64 ? "harmoni" : comm <= 40 ? "tegang" : state.worldContext.socialClimate;
    }

    /* 6. Slow organic secret reveal only once revealMinAge passed */
    for (const sec of state.secrets) {
      if (sec.revealed || age < sec.revealMinAge) continue;
      if (rng() < 0.025) {
        sec.revealed = true;
        sec.revealedAge = age;
        state.counters.secretsRevealed++;
        secretsRevealed++;
        pushHistory(state, {
          age, month, tickId, arcId: null, kind: "secret-revealed",
          text: `Rahsia terbongkar: ${sec.summary}`,
        });
        if (Array.isArray(g.timeline) && g.timeline.length < 600) {
          g.timeline.push({ age, title: "Rahsia Terbongkar", text: sec.summary, kind: "arc" });
          state.counters.narrativesProduced++;
        }
        break;
      }
    }

    state.lastMonthlyTick = tickId;
    state.processedMonthlyTicks.push(tickId);
    if (state.processedMonthlyTicks.length > STORYLINE_CAPS.maxProcessedTicks) {
      state.processedMonthlyTicks.splice(0, state.processedMonthlyTicks.length - STORYLINE_CAPS.maxProcessedTicks);
    }
    state.counters.monthlyTicks++;
    return { triggered, progressed, secretsRevealed, npcAutonomous, skipped: false };
  } catch {
    return { triggered: 0, progressed: 0, secretsRevealed: 0, npcAutonomous: 0, skipped: true };
  }
}

/* ===== Popup Bridge for Existing monthlyPopup() ===== */
export function dueStorylinePopup(g: any): StorylinePendingPopup | null {
  if (!g || g.dead || g.pending) return null;
  const state = g.storyline as StorylineState | undefined;
  if (!state || !state.pendingPopup) return null;
  const pop = state.pendingPopup;
  state.pendingPopup = null;
  return pop;
}

/* ===== Decision Handler called by chooseCore() ===== */
export function recordStorylineChoice(g: any, pendingId: string, choice: any): boolean {
  if (!pendingId || !pendingId.startsWith("arcgen:")) return false;
  const state = ensureStorylineState(g);
  if (!state) return false;

  const arcId = String(choice?.eff?.flags?.arcgen_id || "");
  const choiceId = String(choice?.eff?.flags?.arcgen_choice || "");
  if (g.flags) {
    delete g.flags.arcgen_id;
    delete g.flags.arcgen_choice;
  }

  const arc = state.arcs.find((a) => a.id === arcId);
  if (!arc) return false;
  const dp = arc.decisionOpportunities[arc.stage];
  const def = dp?.choices.find((c) => c.id === choiceId) || dp?.choices[0];
  if (!def) return false;

  const age = Math.max(0, Math.floor(Number(g.age) || 0));
  const month = Math.max(0, Math.min(11, Math.floor(Number(g.month ?? g.birthMonth ?? 0)) || 0));
  const tickId = tickIdFor(age, month);

  arc.consequences.push(def.outcome);
  if (!Array.isArray(arc.narrativeHistory)) arc.narrativeHistory = [];
  arc.narrativeHistory.push(def.outcome);
  arc.lastProgressedTick = tickId;

  /* Reveal linked secret if earned by player decision */
  if (def.revealSecretId) {
    const sec = state.secrets.find((s) => s.id === def.revealSecretId && !s.revealed);
    if (sec) {
      sec.revealed = true;
      sec.revealedAge = age;
      state.counters.secretsRevealed++;
      pushHistory(state, {
        age, month, tickId, arcId: arc.id, kind: "secret-revealed",
        text: `Rahsia terbongkar: ${sec.summary}`,
      });
    }
  }

  /* Optional notification to frozen Antagonist Engine via public API only */
  if (def.antagonistTrigger && state.antagonistLinkIds.length > 0 && age >= 7) {
    const targetId = state.antagonistLinkIds[0];
    const antState = ensureAntagonistState(g);
    const antRng = mulberry32((state.worldSeed ^ totalMonthsOf(g) ^ 0x52454143) >>> 0);
    handleReactiveTrigger(g, antState, targetId, def.antagonistTrigger, antRng, def.outcome);
  }

  pushHistory(state, {
    age, month, tickId, arcId: arc.id, kind: "decision",
    text: `${arc.title}: memilih "${def.label}".`,
  });

  if (def.nextStatus === "resolve" || arc.stage >= arc.decisionOpportunities.length - 1) {
    arc.status = "resolved";
    state.counters.arcsResolved++;
    pushHistory(state, {
      age, month, tickId, arcId: arc.id, kind: "arc-resolved",
      text: `Kisah "${arc.title}" selesai.`,
    });
  } else if (def.nextStatus === "expire") {
    arc.status = "expired";
    state.counters.arcsExpired++;
  } else {
    arc.stage += 1;
    arc.dueAtTotalMonth = totalMonthsOf(g) + 3;
  }
  return true;
}

/* ===== Player-Safe Read Model (NEVER leaks unrevealed secrets!) ===== */
export function getStorylineSummary(g: any): {
  generated: boolean;
  worldSeed: number;
  backgroundSummary: string;
  startingLocationNote: string;
  familyLabel: string;
  childhoodLabel: string;
  educationLabel: string;
  financialLabel: string;
  socialBgLabel: string;
  socialLabel: string;
  careerLabel: string;
  conflictLabel: string;
  worldClimate: string;
  activeArcs: { id: string; title: string; category: string; status: StorylineArcStatus; stage: number; stages: number }[];
  revealedSecrets: { id: string; summary: string; revealedAge: number | null }[];
  hiddenSecretCount: number;
  dormantArcCount: number;
} | null {
  const s = g?.storyline as StorylineState | undefined;
  if (!s) return null;
  const bg = s.lifeBackground || {
    family: s.familyTheme || "ordinary",
    childhood: "stable",
    education: "average-academic",
    financial: "average",
    social: "small-circle",
  };
  return {
    generated: s.generated,
    worldSeed: s.worldSeed,
    backgroundSummary: s.backgroundSummary,
    startingLocationNote: s.startingLocationNote,
    familyLabel: FAMILY_THEMES[s.familyTheme]?.label || "Keluarga Biasa",
    childhoodLabel: CHILDHOOD_THEMES[bg.childhood]?.label || "Membesar Stabil",
    educationLabel: EDUCATION_THEMES[bg.education]?.label || "Pencapaian Sederhana",
    financialLabel: FINANCIAL_THEMES[bg.financial]?.label || "Kewangan Sederhana",
    socialBgLabel: SOCIAL_BG_THEMES[bg.social]?.label || "Lingkaran Kecil & Rapat",
    socialLabel: SOCIAL_THEMES[s.socialTheme]?.label || "Pergaulan Biasa",
    careerLabel: CAREER_THEMES[s.careerTheme]?.label || "Laluan Hidup",
    conflictLabel: CONFLICT_THEMES[s.conflictTheme]?.label || "Ujian",
    worldClimate: `${s.worldContext.economicMood} · ${s.worldContext.socialClimate}`,
    activeArcs: s.arcs
      .filter((a) => a.status === "active")
      .map((a) => ({ id: a.id, title: a.title, category: a.category, status: a.status, stage: a.stage, stages: a.stages })),
    revealedSecrets: s.secrets
      .filter((sec) => sec.revealed)
      .map((sec) => ({ id: sec.id, summary: sec.summary, revealedAge: sec.revealedAge })),
    hiddenSecretCount: s.secrets.filter((sec) => !sec.revealed).length,
    dormantArcCount: s.arcs.filter((a) => a.status === "dormant" && !a.willNeverFire).length,
  };
}

/* ===== Diversity Metric Helper for Testing ===== */
export function measureStorylineDiversity(states: StorylineState[]): {
  total: number;
  uniqueSignatures: number;
  uniqueFamilyThemes: number;
  uniqueChildhoodThemes: number;
  uniqueEducationThemes: number;
  uniqueFinancialThemes: number;
  uniqueSocialBgThemes: number;
  uniqueSocialThemes: number;
  uniqueCareerThemes: number;
  uniqueConflictThemes: number;
  uniqueWorldSeeds: number;
  uniqueIntros: number;
  signatureRatio: number;
} {
  const sigs = new Set(states.map((s) => s.signature));
  const fams = new Set(states.map((s) => s.familyTheme));
  const childs = new Set(states.map((s) => s.lifeBackground?.childhood || "stable"));
  const edus = new Set(states.map((s) => s.lifeBackground?.education || "average-academic"));
  const fins = new Set(states.map((s) => s.lifeBackground?.financial || "average"));
  const socBgs = new Set(states.map((s) => s.lifeBackground?.social || "small-circle"));
  const socs = new Set(states.map((s) => s.socialTheme));
  const cars = new Set(states.map((s) => s.careerTheme));
  const cons = new Set(states.map((s) => s.conflictTheme));
  const seeds = new Set(states.map((s) => s.worldSeed));
  const intros = new Set(states.map((s) => s.openingHook));
  return {
    total: states.length,
    uniqueSignatures: sigs.size,
    uniqueFamilyThemes: fams.size,
    uniqueChildhoodThemes: childs.size,
    uniqueEducationThemes: edus.size,
    uniqueFinancialThemes: fins.size,
    uniqueSocialBgThemes: socBgs.size,
    uniqueSocialThemes: socs.size,
    uniqueCareerThemes: cars.size,
    uniqueConflictThemes: cons.size,
    uniqueWorldSeeds: seeds.size,
    uniqueIntros: intros.size,
    signatureRatio: states.length ? sigs.size / states.length : 0,
  };
}
