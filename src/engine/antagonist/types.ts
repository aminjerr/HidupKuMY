/* src/engine/antagonist/types.ts — Core types, constants, caps,
   18 archetype definitions (6 social, 6 criminal, 6 fictional),
   14 personality traits, 12 motivations, 5 conflict stages,
   Malaysian settings, 13 player actions, and reputation domains.
   Strictly culturally neutral: never keys behavior off ethnicity,
   religion, or names. */

export const ANTAGONIST_SCHEMA_VERSION = 1;

export const ANTAGONIST_CAPS = {
  maxTracked: 24,
  maxMemoriesPerNpc: 24,
  maxGlobalEvents: 80,
  maxActiveConflicts: 12,
  maxResolvedConflicts: 30,
  maxFactions: 8,
  maxFactionHistory: 20,
  maxMotivationHistory: 10,
  maxEscalationHistory: 12,
  maxProcessedTicks: 40,
  maxRelationships: 120,
  autonomousBudgetPerTick: 6,
  defaultCooldownYears: 1,
} as const;

export type AntagonistCategory = "social" | "criminal" | "fictional";

export type AntagonistArchetypeId =
  /* Social (6) */
  | "bully"
  | "manipulator"
  | "gossip"
  | "betrayer"
  | "jealous-rival"
  | "toxic-partner"
  /* Criminal (6) */
  | "street-gangster"
  | "gang-leader"
  | "scammer"
  | "organised-crime-member"
  | "corrupt-individual"
  | "crime-syndicate-leader"
  /* Fictional (6) */
  | "mastermind"
  | "crime-boss"
  | "underground-network-leader"
  | "political-power-manipulator"
  | "wealthy-rival"
  | "personal-nemesis";

export type PersonalityTrait =
  | "aggression"
  | "greed"
  | "manipulation"
  | "jealousy"
  | "loyalty"
  | "empathy"
  | "ambition"
  | "revenge"
  | "narcissism"
  | "impulsiveness"
  | "intelligence"
  | "fear"
  | "patience"
  | "charisma";

export const PERSONALITY_TRAITS: readonly PersonalityTrait[] = [
  "aggression",
  "greed",
  "manipulation",
  "jealousy",
  "loyalty",
  "empathy",
  "ambition",
  "revenge",
  "narcissism",
  "impulsiveness",
  "intelligence",
  "fear",
  "patience",
  "charisma",
];

export const PERSONALITY_LABELS: Record<PersonalityTrait, string> = {
  aggression: "Agresif",
  greed: "Tamak",
  manipulation: "Manipulatif",
  jealousy: "Cemburu",
  loyalty: "Setia",
  empathy: "Empati",
  ambition: "Bercita-cita",
  revenge: "Pendendam",
  narcissism: "Narsisistik",
  impulsiveness: "Melulu",
  intelligence: "Cerdik",
  fear: "Takut",
  patience: "Sabar",
  charisma: "Karisma",
};

export type PersonalityProfile = Record<PersonalityTrait, number>;

export type MotivationId =
  | "money"
  | "power"
  | "revenge"
  | "jealousy"
  | "recognition"
  | "social-status"
  | "control"
  | "family-protection"
  | "competition"
  | "personal-insecurity"
  | "greed"
  | "ambition";

export const MOTIVATIONS: readonly MotivationId[] = [
  "money",
  "power",
  "revenge",
  "jealousy",
  "recognition",
  "social-status",
  "control",
  "family-protection",
  "competition",
  "personal-insecurity",
  "greed",
  "ambition",
];

export const MOTIVATION_LABELS: Record<MotivationId, string> = {
  money: "Wang",
  power: "Kuasa",
  revenge: "Balas Dendam",
  jealousy: "Cemburu",
  recognition: "Pengiktirafan",
  "social-status": "Status Sosial",
  control: "Kawalan",
  "family-protection": "Lindungi Keluarga",
  competition: "Persaingan",
  "personal-insecurity": "Rasa Tidak Selamat",
  greed: "Ketamakan",
  ambition: "Cita-cita Tinggi",
};

export type MotivationHistoryEntry = {
  age: number;
  month: number;
  from: MotivationId;
  to: MotivationId;
  reason: string;
};

export type MotivationState = {
  primary: MotivationId;
  secondary: MotivationId[];
  intensity: number; /* 0..100 */
  history: MotivationHistoryEntry[];
};

export type ConflictStage = 1 | 2 | 3 | 4 | 5;

export const STAGE_LABELS: Record<ConflictStage, string> = {
  1: "Curiga",
  2: "Bermusuhan",
  3: "Agresif",
  4: "Berbahaya",
  5: "Nemesis",
};

export const STAGE_ENGLISH: Record<ConflictStage, string> = {
  1: "Suspicious",
  2: "Hostile",
  3: "Aggressive",
  4: "Dangerous",
  5: "Nemesis",
};

/* Configurable progression thresholds (0..100 pressure score) */
export const PROGRESSION_THRESHOLDS: Record<ConflictStage, number> = {
  1: 15,
  2: 35,
  3: 55,
  4: 75,
  5: 90,
};

export type MemoryCategory =
  | "positive"
  | "negative"
  | "betrayal"
  | "insult"
  | "humiliation"
  | "financial-dispute"
  | "romantic-conflict"
  | "family-conflict"
  | "revenge-opportunity"
  | "reconciliation"
  | "major-life-event";

export type AntagonistMemory = {
  id: string;
  category: MemoryCategory;
  eventType: string;
  involvedNpcIds: string[];
  age: number;
  month: number;
  emotionalImpact: number; /* -100..+100 */
  importance: number; /* 0..100 */
  strength: number; /* 0..100, decays unless permanent */
  permanent: boolean;
  relationshipKey: string;
  sourceEventId: string;
  summary: string;
};

export type RelationshipState =
  | "friendly"
  | "neutral"
  | "suspicious"
  | "rival"
  | "hostile"
  | "enemy"
  | "nemesis"
  | "reconciled";

export const RELATIONSHIP_LABELS: Record<RelationshipState, string> = {
  friendly: "Mesra",
  neutral: "Neutral",
  suspicious: "Curiga",
  rival: "Saingan",
  hostile: "Bermusuhan",
  enemy: "Musuh",
  nemesis: "Nemesis",
  reconciled: "Berdamai",
};

export type DirectionalRelationship = {
  key: string; /* `${fromId}->${toId}` */
  fromId: string;
  toId: string;
  state: RelationshipState;
  score: number; /* -100..+100 (hostile < 0 < warm) */
  trust: number; /* 0..100 */
  awareness: boolean; /* does target know about hostility? */
  secret: boolean;
  alliance: boolean;
  betrayed: boolean;
  familyRivalry: boolean;
  lastUpdatedAge: number;
  lastReason: string;
};

export type FactionKind =
  | "street-gang"
  | "criminal-org"
  | "business-rival"
  | "underground-network"
  | "social-clique"
  | "power-org";

export const FACTION_KIND_LABELS: Record<FactionKind, string> = {
  "street-gang": "Geng Jalanan",
  "criminal-org": "Organisasi Jenayah",
  "business-rival": "Kumpulan Saingan Bisnes",
  "underground-network": "Rangkaian Bawah Tanah",
  "social-clique": "Klik Sosial",
  "power-org": "Kumpulan Kuasa",
};

export type FactionHistoryEntry = {
  id: string;
  age: number;
  month: number;
  text: string;
};

export type FactionRecord = {
  id: string;
  name: string;
  kind: FactionKind;
  setting: MalaysianSetting;
  leaderId: string | null;
  memberIds: string[];
  hierarchy: Record<string, "leader" | "lieutenant" | "member" | "associate">;
  reputation: number; /* 0..100 */
  influence: number; /* 0..100 */
  loyalty: number; /* 0..100 */
  rivalFactionIds: string[];
  alliedFactionIds: string[];
  active: boolean;
  createdAge: number;
  history: FactionHistoryEntry[];
};

export type ConflictType =
  | "personal-rivalry"
  | "romantic-jealousy"
  | "family-dispute"
  | "financial-disagreement"
  | "workplace-competition"
  | "neighbour-dispute"
  | "social-humiliation"
  | "betrayal"
  | "business-competition"
  | "gang-rivalry"
  | "reputation-attack"
  | "criminal-dispute";

export const CONFLICT_TYPE_LABELS: Record<ConflictType, string> = {
  "personal-rivalry": "Persaingan Peribadi",
  "romantic-jealousy": "Cemburu Percintaan",
  "family-dispute": "Konflik Keluarga",
  "financial-disagreement": "Pertikaian Kewangan",
  "workplace-competition": "Saingan Tempat Kerja",
  "neighbour-dispute": "Pertikaian Jiran",
  "social-humiliation": "Penghinaan Sosial",
  betrayal: "Pengkhianatan",
  "business-competition": "Persaingan Perniagaan",
  "gang-rivalry": "Persaingan Geng",
  "reputation-attack": "Serangan Reputasi",
  "criminal-dispute": "Konflik Jenayah",
};

export type MalaysianSetting =
  | "kampung"
  | "residential"
  | "flat-apartment"
  | "urban-commercial"
  | "shopping-centre"
  | "office"
  | "school-university"
  | "small-business"
  | "entertainment"
  | "fictional-underground";

export const SETTING_LABELS: Record<MalaysianSetting, string> = {
  kampung: "Kampung",
  residential: "Taman Perumahan",
  "flat-apartment": "Flat / Pangsapuri",
  "urban-commercial": "Kawasan Komersial",
  "shopping-centre": "Pusat Beli-belah",
  office: "Pejabat",
  "school-university": "Sekolah / Universiti",
  "small-business": "Perniagaan Kecil",
  entertainment: "Kawasan Hiburan",
  "fictional-underground": "Jaringan Bawah Tanah",
};

export type ConflictOutcome =
  | "apology"
  | "reconciliation"
  | "permanent-rivalry"
  | "public-exposure"
  | "financial-loss"
  | "relationship-breakdown"
  | "legal-consequences"
  | "npc-departure"
  | "storyline-completed";

export type ConflictEscalationEntry = {
  age: number;
  month: number;
  fromStage: ConflictStage;
  toStage: ConflictStage;
  reason: string;
  eventId: string;
};

export type ConflictRecord = {
  id: string;
  type: ConflictType;
  setting: MalaysianSetting;
  participants: string[]; /* includes "player" or npc ids */
  initiatorId: string;
  targetId: string;
  triggerEvent: string;
  origin: string;
  severity: number; /* 0..100 */
  stage: ConflictStage;
  startAge: number;
  startMonth: number;
  lastAge: number;
  status: "active" | "resolved" | "permanent" | "dormant";
  outcome: ConflictOutcome | null;
  resolutionCondition: string;
  escalationHistory: ConflictEscalationEntry[];
  consequences: string[];
};

export type ReputationDomain =
  | "personal"
  | "community"
  | "workplace"
  | "social"
  | "criminal";

export type ContextualReputation = Record<ReputationDomain, number>;

export const REPUTATION_LABELS: Record<ReputationDomain, string> = {
  personal: "Peribadi",
  community: "Komuniti",
  workplace: "Tempat Kerja",
  social: "Sosial",
  criminal: "Dunia Gelap",
};

export type AntagonistEventType =
  | "AntagonistStartedRumour"
  | "AntagonistBetrayedPlayer"
  | "AntagonistInsultedPlayer"
  | "AntagonistJoinedFaction"
  | "AntagonistLeftFaction"
  | "AntagonistFormedAlliance"
  | "AntagonistStartedRivalry"
  | "AntagonistEscalatedConflict"
  | "AntagonistDeescalatedConflict"
  | "AntagonistApologised"
  | "AntagonistReformed"
  | "AntagonistLeftTown"
  | "AntagonistBecameNemesis"
  | "AntagonistConflictResolved"
  | "AntagonistFactionFormed"
  | "AntagonistFactionDissolved"
  | "AntagonistFactionBetrayal"
  | "AntagonistPlayerAction";

export type AntagonistEvent = {
  id: string;
  type: AntagonistEventType;
  age: number;
  month: number;
  tickId: string;
  actorId: string;
  targetId: string;
  conflictId: string | null;
  factionId: string | null;
  severity: number;
  text: string;
  source: "autonomous" | "reactive" | "player" | "system";
};

export type PlayerAntagonistAction =
  | "confront"
  | "ignore"
  | "negotiate"
  | "apologise"
  | "forgive"
  | "report"
  | "expose"
  | "defend"
  | "end-relationship"
  | "mediate"
  | "resolve"
  | "alliance"
  | "walk-away";

export const PLAYER_ACTIONS: {
  id: PlayerAntagonistAction;
  label: string;
  shortDesc: string;
}[] = [
  { id: "confront", label: "Bersemuka", shortDesc: "Tegur secara langsung" },
  { id: "negotiate", label: "Berunding", shortDesc: "Cari jalan tengah" },
  { id: "apologise", label: "Minta Maaf", shortDesc: "Redakan ketegangan" },
  { id: "forgive", label: "Maafkan", shortDesc: "Buka ruang berdamai" },
  { id: "mediate", label: "Orang Tengah", shortDesc: "Libatkan pihak neutral" },
  { id: "expose", label: "Dedah Tipu", shortDesc: "Bongkar fitnah/fakta" },
  { id: "defend", label: "Bela Nama", shortDesc: "Pertahankan reputasi" },
  { id: "report", label: "Lapor", shortDesc: "Lapor salah laku rasmi" },
  { id: "alliance", label: "Bina Pakatan", shortDesc: "Kerjasama sementara" },
  { id: "resolve", label: "Selesaikan", shortDesc: "Tamatkan pertikaian" },
  { id: "ignore", label: "Abaikan", shortDesc: "Elak layan buat masa ini" },
  { id: "walk-away", label: "Undur Diri", shortDesc: "Tinggalkan konflik" },
  { id: "end-relationship", label: "Putus Hubungan", shortDesc: "Hentikan hubungan terus" },
];

export type ReactiveTriggerKind =
  | "player-insult"
  | "betrayal"
  | "competition"
  | "romantic-rejection"
  | "public-embarrassment"
  | "financial-dispute"
  | "family-dispute"
  | "reputation-change"
  | "previous-conflict"
  | "player-apology"
  | "reconciliation-attempt";

export type AntagonistStatus =
  | "active"
  | "dormant"
  | "reconciled"
  | "reformed"
  | "departed"
  | "jailed";

export const STATUS_LABELS: Record<AntagonistStatus, string> = {
  active: "Aktif",
  dormant: "Senyap",
  reconciled: "Berdamai",
  reformed: "Insaf",
  departed: "Berpindah",
  jailed: "Ditahan",
};

export type AntagonistProfileRecord = {
  npcId: string;
  archetype: AntagonistArchetypeId;
  secondaryArchetypes: AntagonistArchetypeId[];
  category: AntagonistCategory;
  personality: PersonalityProfile;
  motivation: MotivationState;
  stage: ConflictStage;
  pressure: number; /* 0..100 toward next stage */
  status: AntagonistStatus;
  factionId: string | null;
  setting: MalaysianSetting;
  lastActionTick: string;
  cooldownUntilAge: number;
  lastActionKind: string;
  lastDecisionSource: "autonomous" | "reactive" | "player" | null;
  memories: AntagonistMemory[];
  isNemesis: boolean;
  nemesisTitle: string;
  createdAge: number;
  independentGoal: string;
};

export type ArchetypeDefinition = {
  id: AntagonistArchetypeId;
  label: string;
  category: AntagonistCategory;
  minAge: number;
  description: string;
  traitBiases: Partial<Record<PersonalityTrait, number>>;
  primaryMotivations: MotivationId[];
  defaultConflictTypes: ConflictType[];
  preferredSettings: MalaysianSetting[];
  behaviorPatterns: string[];
  triggers: ReactiveTriggerKind[];
  consequences: string[];
  prefersFaction: boolean;
  escalationRate: number; /* 0.7..1.4 */
};

export const ARCHETYPES: Record<AntagonistArchetypeId, ArchetypeDefinition> = {
  /* ===== A. Social Antagonists (6) ===== */
  bully: {
    id: "bully",
    label: "Pembuli",
    category: "social",
    minAge: 7,
    description: "Suka menakut-nakutkan dan menekan orang yang dianggap lemah.",
    traitBiases: { aggression: 32, impulsiveness: 20, empathy: -24, patience: -18, fear: -10 },
    primaryMotivations: ["control", "social-status", "personal-insecurity"],
    defaultConflictTypes: ["personal-rivalry", "social-humiliation"],
    preferredSettings: ["school-university", "flat-apartment", "kampung", "entertainment"],
    behaviorPatterns: ["ejekan", "ugutan kecil", "tekanan kumpulan"],
    triggers: ["player-insult", "public-embarrassment", "competition"],
    consequences: ["maruah tercalar", "hubungan tegang", "reputasi sosial jatuh"],
    prefersFaction: false,
    escalationRate: 1.05,
  },
  manipulator: {
    id: "manipulator",
    label: "Manipulator",
    category: "social",
    minAge: 13,
    description: "Pandai memutar kata dan bermain emosi secara senyap.",
    traitBiases: { manipulation: 36, intelligence: 22, patience: 20, empathy: -22, charisma: 18 },
    primaryMotivations: ["control", "power", "social-status"],
    defaultConflictTypes: ["betrayal", "reputation-attack", "personal-rivalry"],
    preferredSettings: ["office", "school-university", "residential", "shopping-centre"],
    behaviorPatterns: ["adu domba", "main perasaan", "helah halus"],
    triggers: ["betrayal", "competition", "reputation-change"],
    consequences: ["kepercayaan musnah", "kawan terpecah", "reputasi jatuh"],
    prefersFaction: false,
    escalationRate: 0.95,
  },
  gossip: {
    id: "gossip",
    label: "Penyebar Gosip",
    category: "social",
    minAge: 12,
    description: "Gemar menyebar khabar angin dan cerita tidak sahih.",
    traitBiases: { manipulation: 20, jealousy: 24, charisma: 16, empathy: -14, loyalty: -18 },
    primaryMotivations: ["recognition", "jealousy", "social-status"],
    defaultConflictTypes: ["reputation-attack", "neighbour-dispute", "social-humiliation"],
    preferredSettings: ["kampung", "flat-apartment", "residential", "office", "shopping-centre"],
    behaviorPatterns: ["khabar angin", "cerita ditokok tambah", "bisik belakang"],
    triggers: ["reputation-change", "public-embarrassment", "competition"],
    consequences: ["reputasi komuniti jatuh", "salah faham", "konflik jiran"],
    prefersFaction: false,
    escalationRate: 0.9,
  },
  betrayer: {
    id: "betrayer",
    label: "Pengkhianat",
    category: "social",
    minAge: 15,
    description: "Mudah berpaling tadah apabila peluang lebih besar muncul.",
    traitBiases: { loyalty: -36, greed: 22, ambition: 24, manipulation: 20, empathy: -18 },
    primaryMotivations: ["money", "ambition", "competition"],
    defaultConflictTypes: ["betrayal", "financial-disagreement", "workplace-competition"],
    preferredSettings: ["office", "small-business", "school-university", "residential"],
    behaviorPatterns: ["pecah amanah", "bocor rahsia", "tukar pihak"],
    triggers: ["financial-dispute", "competition", "betrayal"],
    consequences: ["kerugian kewangan", "hubungan putus", "parut kepercayaan"],
    prefersFaction: false,
    escalationRate: 1.1,
  },
  "jealous-rival": {
    id: "jealous-rival",
    label: "Saingan Cemburu",
    category: "social",
    minAge: 10,
    description: "Sentiasa membanding diri dan sukar melihat orang lain berjaya.",
    traitBiases: { jealousy: 38, ambition: 24, narcissism: 18, patience: -12, revenge: 16 },
    primaryMotivations: ["jealousy", "competition", "recognition"],
    defaultConflictTypes: ["workplace-competition", "personal-rivalry", "romantic-jealousy"],
    preferredSettings: ["school-university", "office", "small-business", "residential"],
    behaviorPatterns: ["sindiran halus", "sabotaj kecil", "lumba reputasi"],
    triggers: ["competition", "reputation-change", "romantic-rejection"],
    consequences: ["persaingan berpanjangan", "ketegangan sosial", "reputasi diuji"],
    prefersFaction: false,
    escalationRate: 1.0,
  },
  "toxic-partner": {
    id: "toxic-partner",
    label: "Pasangan Toksik",
    category: "social",
    minAge: 18,
    description: "Mengongkong emosi dan mengawal pergaulan pasangan.",
    traitBiases: { jealousy: 30, manipulation: 28, narcissism: 24, empathy: -20, impulsiveness: 14 },
    primaryMotivations: ["control", "jealousy", "personal-insecurity"],
    defaultConflictTypes: ["romantic-jealousy", "family-dispute", "betrayal"],
    preferredSettings: ["residential", "flat-apartment", "entertainment", "shopping-centre"],
    behaviorPatterns: ["mengongkong", "cemburu melampau", "putus-sambung emosi"],
    triggers: ["romantic-rejection", "betrayal", "family-dispute"],
    consequences: ["hubungan renggang", "tekanan emosi", "konflik keluarga"],
    prefersFaction: false,
    escalationRate: 1.05,
  },

  /* ===== B. Criminal Antagonists (6) — Age 18+ gated ===== */
  "street-gangster": {
    id: "street-gangster",
    label: "Samseng Jalanan",
    category: "criminal",
    minAge: 18,
    description: "Ahli geng kecil yang kerap mengugut dan membuat kacau setempat.",
    traitBiases: { aggression: 34, impulsiveness: 26, empathy: -26, fear: -16, intelligence: -8 },
    primaryMotivations: ["money", "power", "social-status"],
    defaultConflictTypes: ["gang-rivalry", "criminal-dispute", "personal-rivalry"],
    preferredSettings: ["flat-apartment", "entertainment", "urban-commercial"],
    behaviorPatterns: ["ugutan", "kutip wang paksa", "kumpulan setempat"],
    triggers: ["player-insult", "financial-dispute", "previous-conflict"],
    consequences: ["risiko keselamatan", "reputasi gelap", "isu undang-undang"],
    prefersFaction: true,
    escalationRate: 1.2,
  },
  "gang-leader": {
    id: "gang-leader",
    label: "Ketua Geng",
    category: "criminal",
    minAge: 21,
    description: "Mengetuai kumpulan jalanan dengan kawalan ketat ke atas kawasan.",
    traitBiases: { aggression: 28, charisma: 22, ambition: 28, manipulation: 20, empathy: -28 },
    primaryMotivations: ["power", "control", "money"],
    defaultConflictTypes: ["gang-rivalry", "criminal-dispute", "business-competition"],
    preferredSettings: ["urban-commercial", "entertainment", "flat-apartment"],
    behaviorPatterns: ["arahan kumpulan", "kawalan kawasan", "rekrut ahli"],
    triggers: ["competition", "betrayal", "previous-conflict"],
    consequences: ["ancaman berkumpulan", "gangguan bisnes", "tindakan polis"],
    prefersFaction: true,
    escalationRate: 1.25,
  },
  scammer: {
    id: "scammer",
    label: "Penipu / Scammer",
    category: "criminal",
    minAge: 18,
    description: "Menipu melalui pelaburan palsu, janji manis dan helah kewangan.",
    traitBiases: { greed: 36, manipulation: 34, intelligence: 22, charisma: 20, empathy: -28 },
    primaryMotivations: ["money", "greed", "social-status"],
    defaultConflictTypes: ["financial-disagreement", "betrayal", "criminal-dispute"],
    preferredSettings: ["urban-commercial", "shopping-centre", "small-business", "office"],
    behaviorPatterns: ["skim cepat kaya", "palsu dokumen", "tipu janji"],
    triggers: ["financial-dispute", "betrayal", "reputation-change"],
    consequences: ["kerugian besar", "hilang kepercayaan", "laporan polis"],
    prefersFaction: false,
    escalationRate: 1.05,
  },
  "organised-crime-member": {
    id: "organised-crime-member",
    label: "Ahli Sindiket",
    category: "criminal",
    minAge: 21,
    description: "Bekerja secara berdisiplin untuk rangkaian jenayah terancang fiksyen.",
    traitBiases: { loyalty: 20, patience: 22, aggression: 20, empathy: -24, fear: -12 },
    primaryMotivations: ["money", "family-protection", "power"],
    defaultConflictTypes: ["criminal-dispute", "gang-rivalry", "financial-disagreement"],
    preferredSettings: ["fictional-underground", "urban-commercial", "entertainment"],
    behaviorPatterns: ["operasi terancang", "ugutan terukur", "jaga rahsia"],
    triggers: ["betrayal", "financial-dispute", "previous-conflict"],
    consequences: ["konflik serius", "tekanan berpanjangan", "risiko undang-undang"],
    prefersFaction: true,
    escalationRate: 1.15,
  },
  "corrupt-individual": {
    id: "corrupt-individual",
    label: "Individu Korup",
    category: "criminal",
    minAge: 24,
    description: "Menyalahgunakan kedudukan untuk keuntungan peribadi dan suapan.",
    traitBiases: { greed: 34, ambition: 26, manipulation: 24, empathy: -20, intelligence: 16 },
    primaryMotivations: ["greed", "money", "power"],
    defaultConflictTypes: ["financial-disagreement", "workplace-competition", "business-competition"],
    preferredSettings: ["office", "urban-commercial", "small-business"],
    behaviorPatterns: ["salah guna kuasa", "halang kelulusan", "pakatan sulit"],
    triggers: ["reputation-change", "financial-dispute", "competition"],
    consequences: ["kerjaya terganggu", "bisnes tersekat", "pendedahan awam"],
    prefersFaction: true,
    escalationRate: 1.0,
  },
  "crime-syndicate-leader": {
    id: "crime-syndicate-leader",
    label: "Ketua Sindiket",
    category: "criminal",
    minAge: 28,
    description: "Figur berkuasa di puncak sindiket fiksyen dengan pengaruh luas.",
    traitBiases: { intelligence: 30, patience: 28, manipulation: 30, ambition: 34, empathy: -32 },
    primaryMotivations: ["power", "control", "greed"],
    defaultConflictTypes: ["criminal-dispute", "gang-rivalry", "business-competition"],
    preferredSettings: ["fictional-underground", "urban-commercial", "entertainment"],
    behaviorPatterns: ["strategi senyap", "rangkaian pengaruh", "ugutan tersusun"],
    triggers: ["betrayal", "competition", "reputation-change"],
    consequences: ["ancaman besar", "persaingan jangka panjang", "keselamatan terancam"],
    prefersFaction: true,
    escalationRate: 1.2,
  },

  /* ===== C. Fictional Antagonists (6) — Age 18+ gated ===== */
  mastermind: {
    id: "mastermind",
    label: "Dalang Strategi",
    category: "fictional",
    minAge: 22,
    description: "Perancang teliti yang menggerakkan konflik dari belakang tabir.",
    traitBiases: { intelligence: 40, patience: 34, manipulation: 32, impulsiveness: -24, empathy: -22 },
    primaryMotivations: ["power", "control", "revenge"],
    defaultConflictTypes: ["reputation-attack", "betrayal", "business-competition"],
    preferredSettings: ["fictional-underground", "office", "urban-commercial"],
    behaviorPatterns: ["perangkap jangka panjang", "gunakan orang lain", "serang titik lemah"],
    triggers: ["competition", "betrayal", "reputation-change"],
    consequences: ["konflik berangkai", "nama baik terancam", "kisah nemesis"],
    prefersFaction: true,
    escalationRate: 0.95,
  },
  "crime-boss": {
    id: "crime-boss",
    label: "Bos Dunia Gelap",
    category: "fictional",
    minAge: 28,
    description: "Watak fiksyen karismatik yang menguasai rangkaian bawah tanah kota.",
    traitBiases: { charisma: 30, ambition: 32, aggression: 22, patience: 24, empathy: -30 },
    primaryMotivations: ["power", "money", "recognition"],
    defaultConflictTypes: ["criminal-dispute", "gang-rivalry", "business-competition"],
    preferredSettings: ["fictional-underground", "entertainment", "urban-commercial"],
    behaviorPatterns: ["diplomasi keras", "kawalan rangkaian", "balasan setimpal"],
    triggers: ["betrayal", "previous-conflict", "financial-dispute"],
    consequences: ["tekanan berterusan", "pilihan moral berat", "kesan reputasi gelap"],
    prefersFaction: true,
    escalationRate: 1.15,
  },
  "underground-network-leader": {
    id: "underground-network-leader",
    label: "Ketua Rangkaian Rahsia",
    category: "fictional",
    minAge: 25,
    description: "Mengawal aliran maklumat dan perdagangan sulit secara fiksyen.",
    traitBiases: { intelligence: 32, patience: 30, manipulation: 26, loyalty: 10, fear: -10 },
    primaryMotivations: ["control", "money", "power"],
    defaultConflictTypes: ["betrayal", "criminal-dispute", "reputation-attack"],
    preferredSettings: ["fictional-underground", "urban-commercial"],
    behaviorPatterns: ["dagang rahsia", "peras ugut maklumat", "selindung identiti"],
    triggers: ["betrayal", "reputation-change", "competition"],
    consequences: ["rahsia terbongkar", "pakatan retak", "tekanan undang-undang"],
    prefersFaction: true,
    escalationRate: 1.0,
  },
  "political-power-manipulator": {
    id: "political-power-manipulator",
    label: "Pengatur Kuasa",
    category: "fictional",
    minAge: 26,
    description: "Ahli strategi pengaruh fiksyen yang mengawal persepsi dan undian.",
    traitBiases: { charisma: 32, manipulation: 34, ambition: 32, intelligence: 26, empathy: -18 },
    primaryMotivations: ["power", "social-status", "control"],
    defaultConflictTypes: ["reputation-attack", "workplace-competition", "business-competition"],
    preferredSettings: ["office", "urban-commercial", "fictional-underground"],
    behaviorPatterns: ["kempen persepsi", "lobi senyap", "putuskan pakatan"],
    triggers: ["reputation-change", "competition", "public-embarrassment"],
    consequences: ["reputasi awam jatuh", "hubungan renggang", "halangan kerjaya"],
    prefersFaction: true,
    escalationRate: 0.95,
  },
  "wealthy-rival": {
    id: "wealthy-rival",
    label: "Saingan Hartawan",
    category: "fictional",
    minAge: 24,
    description: "Usahawan kaya yang sanggup menyingkirkan pesaing demi prestij.",
    traitBiases: { greed: 26, narcissism: 30, ambition: 32, charisma: 18, patience: 16 },
    primaryMotivations: ["social-status", "competition", "recognition"],
    defaultConflictTypes: ["business-competition", "social-humiliation", "financial-disagreement"],
    preferredSettings: ["urban-commercial", "shopping-centre", "small-business", "office"],
    behaviorPatterns: ["perang harga", "rampas pelanggan", "pamer status"],
    triggers: ["competition", "public-embarrassment", "reputation-change"],
    consequences: ["bisnes merosot", "saingan sengit", "kerugian tunai"],
    prefersFaction: false,
    escalationRate: 1.0,
  },
  "personal-nemesis": {
    id: "personal-nemesis",
    label: "Nemesis Peribadi",
    category: "fictional",
    minAge: 18,
    description: "Seteru jangka panjang yang menyimpan dendam peribadi mendalam.",
    traitBiases: { revenge: 42, patience: 26, intelligence: 22, aggression: 20, empathy: -28 },
    primaryMotivations: ["revenge", "control", "competition"],
    defaultConflictTypes: ["personal-rivalry", "betrayal", "reputation-attack"],
    preferredSettings: ["urban-commercial", "office", "residential", "fictional-underground"],
    behaviorPatterns: ["jejaki langkah", "serang di saat genting", "dendam kekal"],
    triggers: ["previous-conflict", "betrayal", "public-embarrassment", "player-insult"],
    consequences: ["kisah utama berpanjangan", "kesan besar", "pilihan damai atau lawan"],
    prefersFaction: false,
    escalationRate: 1.25,
  },
};

export const ARCHETYPE_IDS = Object.keys(ARCHETYPES) as AntagonistArchetypeId[];

export type AntagonistPendingPopup = {
  id: string;
  eventId: string;
  conflictId: string | null;
  npcId: string;
  title: string;
  text: string;
  actions: { id: PlayerAntagonistAction; label: string }[];
  createdAge: number;
};

export type AntagonistState = {
  version: number;
  lastProcessedYear: number;
  processedTicks: string[];
  profiles: Record<string, AntagonistProfileRecord>;
  relationships: Record<string, DirectionalRelationship>;
  factions: FactionRecord[];
  conflicts: ConflictRecord[];
  events: AntagonistEvent[];
  reputation: ContextualReputation;
  pendingPopup: AntagonistPendingPopup | null;
  counters: {
    events: number;
    conflictsStarted: number;
    conflictsResolved: number;
    nemesesCreated: number;
    reformed: number;
    factionsFormed: number;
  };
  config: {
    autonomousBudget: number;
    memoryDecayPerYear: number;
    cooldownYears: number;
    minAntagonistAge: number;
  };
};

export type SimGameLike = {
  age: number;
  month?: number;
  birthMonth?: number;
  year?: number;
  seed?: number;
  rngState?: number;
  state?: string;
  district?: string;
  dead?: boolean;
  name?: string;
  nameShort?: string;
  job?: { title?: string } | null;
  cash?: number;
  stats?: {
    kesihatan?: number;
    kebahagiaan?: number;
    kepintaran?: number;
    penampilan?: number;
    disiplin?: number;
    reputasi?: number;
    [key: string]: number | undefined;
  };
  npcs?: any[];
  worldState?: any;
  timeline?: any[];
  flags?: Record<string, any>;
  antagonist?: AntagonistState;
  [key: string]: any;
};
