/* src/engine/storyPresentation.ts — Read-only Narrative Presentation Layer
   Enriches every raw PendingEvent and Game timeline entry with:
   - Distinct scene theme classification (family, romance, career, financial,
     social, crisis, milestone)
   - Real character participant resolution (for ClayAvatar portraits & names)
   - Dialogue extraction & speaker attribution grounded in actual event data
   - Emotional context, date/month & location metadata
   - Active storyline continuity (chapter progress, previous decisions, unresolved context)
   - Choice impact cues derived strictly from choice.eff
   - Structured Story Journal read model (NEVER leaks unrevealed secrets)
   NEVER mutates Game state or advances RNG. */

import type { StoryRecord, StoryState } from "./storyEngine";
import type { GeneratedStoryArc, StorylineState } from "./storylineGenerator";
import { shortNameOf } from "./names";

export type StorySceneTheme =
  | "family"
  | "romance"
  | "career"
  | "financial"
  | "social"
  | "crisis"
  | "milestone";

export type SceneParticipant = {
  id: string;
  name: string;
  shortName: string;
  roleLabel: string;
  age: number;
  gender: string;
  seed: string;
  closeness?: number;
  health?: number;
  alive: boolean;
  isAntagonist?: boolean;
};

export type DialogueLine = {
  speakerId: string;
  speakerName: string;
  roleLabel: string;
  text: string;
  participant: SceneParticipant | null;
};

export type StoryContinuityInfo = {
  isContinuation: boolean;
  source: "story" | "arcgen" | "pack-arc" | "friend-arc" | "antagonist" | null;
  arcTitle: string;
  chapterLabel: string;
  stage: number;
  totalStages: number;
  previousContext: string;
  previousDecisions: string[];
  unresolvedIssue: string;
  newDevelopment: string;
  linkedNames: string[];
};

export type ChoiceTone = "support" | "bold" | "cautious" | "sacrifice" | "avoid" | "neutral";

export type ChoiceMetaInfo = {
  cashDelta: number | null;
  tone: ChoiceTone;
  toneLabel: string;
  hints: string[];
};

export type EmotionalContext = {
  mood: string;
  intensity: "rendah" | "sederhana" | "tinggi";
};

export type SceneThemeMeta = {
  id: StorySceneTheme;
  label: string;
  accent: string;
  accentSoft: string;
  accentText: string;
  border: string;
  headerBg: string;
  surfaceBg: string;
  buttonBg: string;
  buttonBorderBottom: string;
  buttonText: string;
  quoteBg: string;
};

export const SCENE_THEMES: Record<StorySceneTheme, SceneThemeMeta> = {
  family: {
    id: "family",
    label: "Keluarga",
    accent: "#C9843B",
    accentSoft: "#FBF0DC",
    accentText: "#6E4312",
    border: "#E6D2AF",
    headerBg: "linear-gradient(180deg,#FDF3DF 0%,#FAF6F0 100%)",
    surfaceBg: "#FFFDF8",
    buttonBg: "linear-gradient(180deg,#DF9C52,#C9843B)",
    buttonBorderBottom: "#9A6125",
    buttonText: "#FFFFFF",
    quoteBg: "#FBF5E8",
  },
  romance: {
    id: "romance",
    label: "Cinta & Pasangan",
    accent: "#D96F78",
    accentSoft: "#FDEAE9",
    accentText: "#7D2C34",
    border: "#EBC5C3",
    headerBg: "linear-gradient(180deg,#FCE8E8 0%,#FCF5F3 100%)",
    surfaceBg: "#FFFCFC",
    buttonBg: "linear-gradient(180deg,#EA8B92,#D96F78)",
    buttonBorderBottom: "#A84E57",
    buttonText: "#FFFFFF",
    quoteBg: "#FBF0F0",
  },
  career: {
    id: "career",
    label: "Kerjaya & Pendidikan",
    accent: "#4E7D64",
    accentSoft: "#E4F0E9",
    accentText: "#2F5441",
    border: "#C3DACB",
    headerBg: "linear-gradient(180deg,#E5F1EA 0%,#F7FAF8 100%)",
    surfaceBg: "#FCFEFC",
    buttonBg: "linear-gradient(180deg,#6DA185,#558B6E)",
    buttonBorderBottom: "#3D6A52",
    buttonText: "#FFFFFF",
    quoteBg: "#EEF6F1",
  },
  financial: {
    id: "financial",
    label: "Kewangan",
    accent: "#8A6D1C",
    accentSoft: "#FBF2CE",
    accentText: "#5B460B",
    border: "#E3D298",
    headerBg: "linear-gradient(180deg,#F9F1D4 0%,#FCF9F0 100%)",
    surfaceBg: "#FFFEF9",
    buttonBg: "linear-gradient(180deg,#6F9680,#547C66)",
    buttonBorderBottom: "#3A5B49",
    buttonText: "#FFFFFF",
    quoteBg: "#F6F2E4",
  },
  social: {
    id: "social",
    label: "Sosial & Komuniti",
    accent: "#4A72B8",
    accentSoft: "#E5EEFC",
    accentText: "#254173",
    border: "#C2D4F0",
    headerBg: "linear-gradient(180deg,#E6EEFA 0%,#F6F9FD 100%)",
    surfaceBg: "#FCFDFE",
    buttonBg: "linear-gradient(180deg,#6A94D6,#4A72B8)",
    buttonBorderBottom: "#34548C",
    buttonText: "#FFFFFF",
    quoteBg: "#EEF3FA",
  },
  crisis: {
    id: "crisis",
    label: "Saat Genting",
    accent: "#B8473D",
    accentSoft: "#FCE6E3",
    accentText: "#72231C",
    border: "#E4B8B3",
    headerBg: "linear-gradient(180deg,#4B3635 0%,#634442 100%)",
    surfaceBg: "#FFFBF9",
    buttonBg: "linear-gradient(180deg,#CC5D52,#B04137)",
    buttonBorderBottom: "#7F2B24",
    buttonText: "#FFFFFF",
    quoteBg: "#F9ECEA",
  },
  milestone: {
    id: "milestone",
    label: "Detik Penting",
    accent: "#5E9276",
    accentSoft: "#E7F2EC",
    accentText: "#315742",
    border: "#D5DEC8",
    headerBg: "linear-gradient(180deg,#FAF0D1 0%,#F8F4EA 100%)",
    surfaceBg: "#FFFDF7",
    buttonBg: "linear-gradient(180deg,#7DB094,#5E9276)",
    buttonBorderBottom: "#426D56",
    buttonText: "#FFFFFF",
    quoteBg: "#F7F4EA",
  },
};

const MONTHS_MS = [
  "Januari", "Februari", "Mac", "April", "Mei", "Jun",
  "Julai", "Ogos", "September", "Oktober", "November", "Disember",
];

const STAT_LABELS: Record<string, string> = {
  kesihatan: "Kesihatan",
  kebahagiaan: "Bahagia",
  kepintaran: "Kepintaran",
  penampilan: "Penampilan",
  disiplin: "Disiplin",
  reputasi: "Reputasi",
};

function cleanStr(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

function formatRmSimple(n: number): string {
  const abs = Math.round(Math.abs(n));
  return `${n < 0 ? "−" : "+"}RM${abs.toLocaleString("en-MY")}`;
}

export function formatStoryDate(game: any): string {
  const rawMonth = Number(game?.month ?? game?.birthMonth ?? 0);
  const mIdx = Number.isFinite(rawMonth) ? ((Math.floor(rawMonth) % 12) + 12) % 12 : 0;
  const monthName = MONTHS_MS[mIdx] || "Januari";
  const birthYear = Number(game?.birthYear);
  const age = Math.max(0, Math.floor(Number(game?.age) || 0));
  if (Number.isFinite(birthYear) && birthYear > 1800) {
    return `${monthName} ${Math.floor(birthYear) + age} · Umur ${age}`;
  }
  return `${monthName} · Umur ${age}`;
}

export function formatStoryLocation(game: any): string {
  const areaName = cleanStr(game?.worldState?.area?.name);
  const areaState = cleanStr(game?.worldState?.area?.state);
  const district = cleanStr(game?.district);
  const state = cleanStr(game?.state);
  const pickDistrict = areaName && !/^kawasan\b/i.test(areaName) ? areaName : district;
  const pickState = areaState || state;
  if (pickDistrict && pickState && pickDistrict.toLowerCase() !== pickState.toLowerCase() && !/^kawasan\b/i.test(pickDistrict)) {
    return `${pickDistrict}, ${pickState}`;
  }
  return pickState || pickDistrict || "Malaysia";
}

export function classifyStoryScene(game: any, ev: any): StorySceneTheme {
  const id = cleanStr(ev?.id).toLowerCase();
  const cat = cleanStr(ev?.category).toLowerCase();
  const title = cleanStr(ev?.title).toLowerCase();
  const text = cleanStr(ev?.text).toLowerCase();
  const blob = `${id} ${cat} ${title} ${text}`;

  /* Crisis takes priority for acute emergencies, conflicts, betrayals, death, bankruptcy */
  if (
    /kematian|meninggal|uzur|hospital|kemalangan|pembedahan|muflis|bankrap|pengkhianatan|khianat|nemesis|banjir|kebakaran|terbakar|ditipu|scam|kehilangan|krisis|dibuang kerja|buang kerja|hilang kerja|terancam/.test(blob)
    || id.startsWith("pop-")
    || id.startsWith("ant-")
  ) {
    return "crisis";
  }

  /* Milestones: SPM slip, graduation, birth, retirement, major life awards */
  if (
    ev?.slip
    || /^spm/.test(id)
    || /keputusan spm|graduasi|bersara|pencen|hari lahir|hari jadi|kelahiran anak|anak lahir|anugerah/.test(blob)
  ) {
    return "milestone";
  }

  /* Romance */
  if (
    /cinta|pasangan|kekasih|crush|lamaran|tunang|kahwin|nikah|bercinta|temu janji|dating|cerai|curang|cemburu pasangan/.test(blob)
    || (ev?.choices || []).some((c: any) => !!c?.eff?.spouse)
  ) {
    return "romance";
  }

  /* Financial & Business */
  if (
    /hutang|ptptn|gaji|kewangan|wang|duit|pinjaman|tabung|simpanan|pelaburan|deposit|sewa|bil\b|harga barang|bisnes|perniagaan|kedai|jualan|untung|rugi|modal|kwsp|bank/.test(`${cat} ${title}`)
    || id.includes("hutang") || id.includes("kewangan") || id.includes("bisnes") || id.includes("harga-naik") || id.includes("skim-pelaburan") || id.includes("deposit-rumah")
  ) {
    return "financial";
  }

  /* Family */
  if (
    cat.includes("keluarga")
    || id.includes("ibu-bapa") || id.includes("anak-") || id.includes("keluarga") || id.includes("arc-fam-")
    || /\b(mak|ayah|ibu|bapa|adik|kakak|abang|datuk|nenek|keluarga|anak kau)\b/.test(`${cat} ${title}`)
    || (ev?.choices || []).some((c: any) => !!c?.eff?.child)
  ) {
    return "family";
  }

  /* Career & Education */
  if (
    cat.includes("kerjaya") || cat.includes("kerja") || cat.includes("pendidikan") || cat.includes("sekolah") || cat.includes("pengajian")
    || id.includes("kerjaya") || id.includes("kerja") || id.includes("belajar") || id.includes("tawaran") || id.includes("arc-car-") || id.includes("arc-edu-")
    || /temu duga|temuduga|tawaran kerja|naik pangkat|bos\b|pejabat|kuliah|semester|universiti|diploma|ijazah|stpm|biasiswa|latihan|peperiksaan|cikgu|kelas/.test(`${cat} ${title}`)
  ) {
    return "career";
  }

  /* Social & Community */
  if (
    cat.includes("sosial") || cat.includes("komuniti") || cat.includes("kawasan") || cat.includes("kawan") || cat.includes("orang sekeliling") || cat.includes("negara")
    || id.includes("kawan") || id.includes("jiran") || id.includes("kawasan") || id.includes("arc-soc-") || id.includes("npc-") || id.includes("pilihan-raya")
    || /\b(kawan|sahabat|jiran|komuniti|kampung|rakan|persahabatan|gotong-royong|kenalan)\b/.test(`${cat} ${title}`)
  ) {
    return "social";
  }

  /* Check if storyRecord tells us category */
  const storyId = findStoryIdFromEvent(ev);
  if (storyId && game?.hse?.story?.active) {
    const rec = (game.hse.story.active as StoryRecord[]).find((r) => r.id === storyId);
    if (rec) {
      if (rec.category === "family") return "family";
      if (rec.category === "community" || rec.category === "npc" || rec.category === "national") return "social";
    }
  }

  return "milestone";
}

function findStoryIdFromEvent(ev: any): string {
  const id = cleanStr(ev?.id);
  if (id.startsWith("story:")) {
    const parts = id.split(":");
    if (parts.length >= 2 && parts[1]) return parts[1];
  }
  for (const c of ev?.choices || []) {
    const sid = cleanStr(c?.eff?.flags?.story_id);
    if (sid) return sid;
  }
  return "";
}

function findArcgenIdFromEvent(ev: any): string {
  const id = cleanStr(ev?.id);
  if (id.startsWith("arcgen:")) {
    const parts = id.split(":");
    if (parts.length >= 2 && parts[1]) return parts[1];
  }
  for (const c of ev?.choices || []) {
    const aid = cleanStr(c?.eff?.flags?.arcgen_id);
    if (aid) return aid;
  }
  return "";
}

function findPackArcIdFromEvent(ev: any): string {
  const id = cleanStr(ev?.id);
  if (id.startsWith("pack-arc:")) {
    const parts = id.split(":");
    if (parts.length >= 2 && parts[1]) return parts[1];
  }
  for (const c of ev?.choices || []) {
    const pid = cleanStr(c?.eff?.flags?.pack_arc_id);
    if (pid) return pid;
  }
  return "";
}

function makeParticipantFromPerson(
  id: string,
  p: any,
  roleLabel: string,
  fallbackGender: string,
): SceneParticipant | null {
  if (!p || !cleanStr(p.name)) return null;
  const full = cleanStr(p.name);
  return {
    id,
    name: full,
    shortName: shortNameOf(full) || full,
    roleLabel,
    age: Math.max(0, Math.floor(Number(p.age) || 0)),
    gender: cleanStr(p.gender) || fallbackGender,
    seed: full,
    closeness: Number.isFinite(Number(p.closeness)) ? Math.round(Number(p.closeness)) : undefined,
    health: Number.isFinite(Number(p.health)) ? Math.round(Number(p.health)) : undefined,
    alive: p.alive !== false,
  };
}

function makeParticipantFromNpc(npc: any, isAntagonist = false): SceneParticipant | null {
  if (!npc || !cleanStr(npc.name)) return null;
  const full = cleanStr(npc.name);
  const roleLabel = isAntagonist
    ? "Lawan / Pesaing"
    : cleanStr(npc.relationToPlayer) || cleanStr(npc.job) || "Kenalan";
  return {
    id: cleanStr(npc.id) || full,
    name: full,
    shortName: shortNameOf(full, npc.familyBg) || full,
    roleLabel,
    age: Math.max(0, Math.floor(Number(npc.age) || 0)),
    gender: cleanStr(npc.gender) || "Lelaki",
    seed: full,
    closeness: Number.isFinite(Number(npc.closeness)) ? Math.round(Number(npc.closeness)) : undefined,
    health: Number.isFinite(Number(npc.health)) ? Math.round(Number(npc.health)) : undefined,
    alive: npc.alive !== false,
    isAntagonist,
  };
}

export function resolveEventParticipants(game: any, ev: any): SceneParticipant[] {
  const results: SceneParticipant[] = [];
  const seen = new Set<string>();
  const add = (p: SceneParticipant | null) => {
    if (!p || seen.has(p.id) || seen.has(p.name.toLowerCase())) return;
    seen.add(p.id);
    seen.add(p.name.toLowerCase());
    results.push(p);
  };

  const npcs: any[] = Array.isArray(game?.npcs) ? game.npcs : [];
  const antProfiles = game?.antagonist?.profiles || {};
  const byId = (id: string) => npcs.find((n) => n?.id === id);

  const lookupByRef = (ref: string) => {
    if (ref === "player") return;
    if (ref === "mother") { add(makeParticipantFromPerson("mother", game?.mother, "Mak", "Perempuan")); return; }
    if (ref === "father") { add(makeParticipantFromPerson("father", game?.father, "Ayah", "Lelaki")); return; }
    if (ref === "friend") {
      add(makeParticipantFromPerson("friend", game?.friend, "Kawan rapat", cleanStr(game?.friendGender) || "Lelaki"));
      return;
    }
    const npc = byId(ref);
    if (npc) {
      const ant = antProfiles[npc.id];
      add(makeParticipantFromNpc(npc, !!ant && (ant.isNemesis || ant.stage >= 3)));
    }
  };

  /* 1. Active Advanced Story Engine participants */
  const storyId = findStoryIdFromEvent(ev);
  if (storyId && game?.hse?.story?.active) {
    const rec = (game.hse.story.active as StoryRecord[]).find((r) => r.id === storyId);
    if (rec?.participants) rec.participants.forEach(lookupByRef);
  }

  /* 2. Dynamic Storyline Generator arc participants */
  const arcgenId = findArcgenIdFromEvent(ev);
  if (arcgenId && game?.storyline?.arcs) {
    const arc = (game.storyline.arcs as GeneratedStoryArc[]).find((a) => a.id === arcgenId);
    if (arc?.involvedIds) arc.involvedIds.forEach(lookupByRef);
  }

  /* 3. Text & title detection for core family, spouse, friend, or named NPCs */
  const blob = `${cleanStr(ev?.title)} ${cleanStr(ev?.text)}`;
  const lower = blob.toLowerCase();

  const spouseNpc = game?.spouseId ? byId(game.spouseId) : null;
  if (
    spouseNpc && (
      lower.includes(shortNameOf(spouseNpc.name, spouseNpc.familyBg).toLowerCase())
      || lower.includes(spouseNpc.name.toLowerCase())
      || /\b(pasangan|isteri|suami|tunang|kekasih|lamaran|kahwin|nikah)\b/.test(lower)
    )
  ) {
    add(makeParticipantFromNpc(spouseNpc));
  }

  const motherShort = shortNameOf(cleanStr(game?.mother?.name)).toLowerCase();
  if (game?.mother && (/\bmak\b|\bibu\b/.test(lower) || (motherShort.length >= 3 && lower.includes(motherShort)))) {
    add(makeParticipantFromPerson("mother", game.mother, "Mak", "Perempuan"));
  }
  const fatherShort = shortNameOf(cleanStr(game?.father?.name)).toLowerCase();
  if (game?.father && (/\bayah\b|\bbapa\b|\babah\b/.test(lower) || (fatherShort.length >= 3 && lower.includes(fatherShort)))) {
    add(makeParticipantFromPerson("father", game.father, "Ayah", "Lelaki"));
  }

  const friendShort = cleanStr(game?.friendShort || shortNameOf(cleanStr(game?.friend?.name))).toLowerCase();
  const isFriendArc = cleanStr(ev?.id).startsWith("arc") || cleanStr(ev?.id).includes("kawan");
  if (
    game?.friend && (
      isFriendArc
      || (game?.friendMet && friendShort.length >= 3 && lower.includes(friendShort))
    )
  ) {
    add(makeParticipantFromPerson("friend", game.friend, "Kawan rapat", cleanStr(game?.friendGender) || "Lelaki"));
  }

  /* Match any active named NPC mentioned explicitly in the event text/title */
  if (results.length < 3) {
    for (const npc of npcs) {
      if (!npc || !npc.name || npc.left) continue;
      const sn = shortNameOf(npc.name, npc.familyBg);
      if (sn && sn.length >= 3 && lower.includes(sn.toLowerCase())) {
        const ant = antProfiles[npc.id];
        add(makeParticipantFromNpc(npc, !!ant && (ant.isNemesis || ant.stage >= 3)));
      }
      if (results.length >= 3) break;
    }
  }

  return results.slice(0, 3);
}

export function resolveEmotionalContext(
  game: any,
  ev: any,
  theme: StorySceneTheme,
): EmotionalContext {
  const blob = `${cleanStr(ev?.title)} ${cleanStr(ev?.text)}`.toLowerCase();
  const happy = Number(game?.stats?.kebahagiaan ?? 60);
  const health = Number(game?.stats?.kesihatan ?? 70);

  if (theme === "crisis") {
    if (/kematian|meninggal|kehilangan|terpisah/.test(blob)) return { mood: "Pilu", intensity: "tinggi" };
    if (/khianat|nemesis|marah|bergaduh|tipu|scam|bertengkar/.test(blob)) return { mood: "Tegang", intensity: "tinggi" };
    if (/sakit|hospital|uzur|kemalangan|pembedahan/.test(blob)) return { mood: "Cemas", intensity: "tinggi" };
    return { mood: "Genting", intensity: "tinggi" };
  }
  if (/menang|juara|cemerlang|naik pangkat|lulus|tahniah|gembira|seronok|raikan|bahagia/.test(blob)) {
    return { mood: "Gembira", intensity: "sederhana" };
  }
  if (/rindu|terharu|kenangan|cerita lama|pengorbanan|maaf|damai|rapat semula/.test(blob)) {
    return { mood: "Terharu", intensity: "sederhana" };
  }
  if (/tekan|risau|berat|sempit|penat|goyang|susah|tersepit|sunyi|jarak/.test(blob)) {
    return { mood: "Tertekan", intensity: "sederhana" };
  }
  if (theme === "romance") return { mood: "Hangat", intensity: "sederhana" };
  if (theme === "career") {
    return /peluang|tawaran|latihan|cabaran/.test(blob)
      ? { mood: "Harapan", intensity: "sederhana" }
      : { mood: "Fokus", intensity: "rendah" };
  }
  if (theme === "financial") {
    return happy < 45 || Number(game?.debtFamily || 0) > 2000
      ? { mood: "Waspada", intensity: "sederhana" }
      : { mood: "Cermat", intensity: "rendah" };
  }
  if (theme === "family") {
    return health < 45 ? { mood: "Prihatin", intensity: "sederhana" } : { mood: "Mesra", intensity: "rendah" };
  }
  if (theme === "milestone") return { mood: "Bersejarah", intensity: "sederhana" };
  return { mood: happy >= 60 ? "Tenang" : "Renung", intensity: "rendah" };
}

/* Split prose into intro narrative + quoted character dialogue (if present).
   When no explicit quote exists but a real NPC is directly involved in a
   family/romance/social/career/crisis event, synthesize a concise, faithful
   in-character line strictly reflecting the event's situation and role
   (never inventing secrets or contradicting the text). */
export function extractSceneNarrative(
  rawText: string,
  participants: SceneParticipant[],
  theme: StorySceneTheme,
  title: string,
): { intro: string; dialogue: DialogueLine | null; closing: string } {
  const clean = cleanStr(rawText);
  if (!clean) return { intro: "", dialogue: null, closing: "" };

  const primary = participants[0] || null;
  /* 1. Detect explicit quoted dialogue ("..." or “...”) of meaningful length */
  const quoteMatch = clean.match(/[“"]([^”"]{10,220})[”"]/);
  if (quoteMatch && typeof quoteMatch.index === "number") {
    const quoteText = quoteMatch[1].trim();
    const before = clean.slice(0, quoteMatch.index).trim().replace(/[:,—–-]\s*$/, "");
    const after = clean.slice(quoteMatch.index + quoteMatch[0].length).trim().replace(/^[,—–-]\s*/, "");
    return {
      intro: before,
      dialogue: {
        speakerId: primary?.id || "speaker",
        speakerName: primary?.shortName || (theme === "career" ? "Rakan sekerja" : theme === "family" ? "Orang rumah" : "Suara sekeliling"),
        roleLabel: primary?.roleLabel || "",
        text: quoteText,
        participant: primary,
      },
      closing: after,
    };
  }

  /* 2. Grounded speaker reaction strictly for character-driven moments without explicit quotes */
  const lower = `${title} ${clean}`.toLowerCase();
  if (primary && primary.alive && (theme === "family" || theme === "romance" || theme === "social" || (theme === "crisis" && primary.isAntagonist))) {
    let line = "";
    if (theme === "romance") {
      if (/jarak|sunyi|kurang|sibuk|gaduh|tegang/.test(lower)) {
        line = `“Kita dah lama tak betul-betul duduk sembang. Aku cuma nak tahu kita masih searah ke tak.”`;
      } else {
        line = `“Boleh kita luangkan masa sekejap? Ada benda aku nak cakap dengan kau.”`;
      }
    } else if (theme === "family") {
      if (/uzur|sakit|hospital|lemah/.test(lower)) {
        line = `“Jangan risau sangat pasal aku… kau jaga diri dan kerja kau juga.”`;
      } else if (/renggang|lama tak|hubungi/.test(lower)) {
        line = `“Lama betul tak dengar khabar. Bila free nanti, singgahlah rumah.”`;
      } else if (/sekolah|belajar|peperiksaan|keputusan/.test(lower)) {
        line = `“Buat yang terbaik ikut kemampuan kau. Kalau ada susah, cerita je.”`;
      } else if (primary.roleLabel === "Mak" || primary.roleLabel === "Ayah") {
        line = `“Duduklah kejap. Ada perkara penting kita patut fikir bersama.”`;
      }
    } else if (theme === "crisis" && primary.isAntagonist) {
      line = `“Kau rasa keadaan ni akan selesai macam tu je? Kita tengok nanti.”`;
    } else if (theme === "social" && /pinjam|duit|hutang/.test(lower)) {
      line = `“Aku segan nak minta tolong… tapi kali ni memang aku tersepit betul.”`;
    } else if (theme === "social" && /rondaan|gotong|jiran|banjir|air naik/.test(lower)) {
      line = `“Kalau semua turun tangan sikit, cepat sikit kawasan ni selesai.”`;
    }
    if (line) {
      return {
        intro: clean,
        dialogue: {
          speakerId: primary.id,
          speakerName: primary.shortName,
          roleLabel: primary.roleLabel,
          text: line.replace(/^[“"]|[”"]$/g, ""),
          participant: primary,
        },
        closing: "",
      };
    }
  }

  /* 3. Split very long single-block paragraphs at a natural mid-sentence boundary for readability */
  if (clean.length > 180) {
    const sentences = clean.match(/[^.!?]+[.!?]+(?:\s+|$)/g) || [clean];
    if (sentences.length >= 3) {
      const cut = Math.ceil(sentences.length / 2);
      return {
        intro: sentences.slice(0, cut).join("").trim(),
        dialogue: null,
        closing: sentences.slice(cut).join("").trim(),
      };
    }
  }

  return { intro: clean, dialogue: null, closing: "" };
}

export function resolveStoryContinuity(game: any, ev: any): StoryContinuityInfo {
  const empty: StoryContinuityInfo = {
    isContinuation: false,
    source: null,
    arcTitle: "",
    chapterLabel: "",
    stage: 0,
    totalStages: 1,
    previousContext: "",
    previousDecisions: [],
    unresolvedIssue: "",
    newDevelopment: "",
    linkedNames: [],
  };
  if (!ev) return empty;

  /* 1. Advanced Story Engine (`story:<id>:<stage>`) */
  const storyId = findStoryIdFromEvent(ev);
  if (storyId && game?.hse?.story?.active) {
    const rec = (game.hse.story.active as StoryRecord[]).find((r) => r.id === storyId);
    if (rec) {
      const lastCon = rec.consequences?.[rec.consequences.length - 1];
      const prevDecisions = (rec.decisions || []).map(
        (d) => `Umur ${d.age}: ${d.label}`,
      );
      const total = Math.max(1, rec.stages || 2);
      const stageNum = Math.min(total, (rec.stage || 0) + 1);
      return {
        isContinuation: true,
        source: "story",
        arcTitle: rec.origin ? rec.origin.charAt(0).toUpperCase() + rec.origin.slice(1) : "Kisah Berterusan",
        chapterLabel: `Bab ${stageNum} daripada ${total}`,
        stage: stageNum,
        totalStages: total,
        previousContext: lastCon?.detail || (rec.cause ? `Punca asal: ${rec.cause.replace(/-/g, " ")}.` : ""),
        previousDecisions: prevDecisions.slice(-2),
        unresolvedIssue: rec.stage < total - 1 ? "Urusan ini masih belum selesai sepenuhnya." : "Ini detik penentuan untuk kisah ini.",
        newDevelopment: stageNum > 1
          ? "Pilihan kau sebelum ini membawa perkembangan baharu."
          : "Situasi ini mula berkembang menjadi kisah berbilang babak.",
        linkedNames: (rec.participantNames || []).filter(Boolean),
      };
    }
  }

  /* 2. Dynamic Storyline Generator (`arcgen:<id>:<stage>`) */
  const arcgenId = findArcgenIdFromEvent(ev);
  if (arcgenId && game?.storyline?.arcs) {
    const arc = (game.storyline.arcs as GeneratedStoryArc[]).find((a) => a.id === arcgenId);
    if (arc) {
      const total = Math.max(1, arc.decisionOpportunities?.length || arc.stages || 2);
      const stageNum = Math.min(total, (arc.stage || 0) + 1);
      const prevHistory = (arc.narrativeHistory || []).slice(-2);
      const linked = (arc.involvedIds || [])
        .filter((id) => id !== "player")
        .map((id) => {
          if (id === "mother") return shortNameOf(cleanStr(game?.mother?.name)) || "Mak";
          if (id === "father") return shortNameOf(cleanStr(game?.father?.name)) || "Ayah";
          if (id === "friend") return cleanStr(game?.friendShort) || "Kawan rapat";
          const npc = (game?.npcs || []).find((n: any) => n?.id === id);
          return npc ? shortNameOf(npc.name, npc.familyBg) || npc.name : "";
        })
        .filter(Boolean);
      return {
        isContinuation: true,
        source: "arcgen",
        arcTitle: arc.title,
        chapterLabel: `Bab ${stageNum} daripada ${total}`,
        stage: stageNum,
        totalStages: total,
        previousContext: prevHistory[prevHistory.length - 1] || arc.startingContext || "",
        previousDecisions: (arc.consequences || []).slice(-2),
        unresolvedIssue: arc.resolutionCondition || "Perkara ini masih menunggu keputusan kau.",
        newDevelopment: arc.developments?.[Math.min(arc.stage || 0, Math.max(0, (arc.developments?.length || 1) - 1))] || "",
        linkedNames: linked,
      };
    }
  }

  /* 3. Story Pack Arc (`pack-arc:<id>:<stage>`) */
  const packArcId = findPackArcIdFromEvent(ev);
  if (packArcId) {
    const rawStage = Number(String(ev.id).split(":")[2] ?? 0);
    const stageNum = Number.isFinite(rawStage) ? rawStage + 1 : 1;
    const prevRaw = cleanStr(ev?.choices?.[0]?.eff?.flags?.pack_arc_prev);
    const cleanCat = cleanStr(ev?.category).replace(/^Arc\s+/i, "") || "Kisah Bersiri";
    return {
      isContinuation: true,
      source: "pack-arc",
      arcTitle: cleanCat,
      chapterLabel: stageNum > 1 ? `Sambungan · Bab ${stageNum}` : "Permulaan Kisah",
      stage: stageNum,
      totalStages: Math.max(stageNum, 3),
      previousContext: stageNum > 1
        ? "Kisah ini bersambung daripada keputusan yang kau buat sebelum ini."
        : "",
      previousDecisions: prevRaw ? [prevRaw] : [],
      unresolvedIssue: stageNum > 1 ? "Kesan pilihan lepas masih berjalan." : "",
      newDevelopment: "",
      linkedNames: [],
    };
  }

  /* 4. Classic Friend & Debt Arc (`arc-*`) */
  const evId = cleanStr(ev?.id);
  if (evId.startsWith("arc") && game?.arcStage && cleanStr(game.arcStage) !== "Belum bermula") {
    const friendName = cleanStr(game?.friendShort || game?.friend?.name || "kawan rapat");
    return {
      isContinuation: true,
      source: "friend-arc",
      arcTitle: `Kisah ${friendName}`,
      chapterLabel: "Sambungan",
      stage: 2,
      totalStages: 3,
      previousContext: cleanStr(game.arcStage),
      previousDecisions: [],
      unresolvedIssue: `Hubungan kau dengan ${friendName} masih sedang diuji.`,
      newDevelopment: "",
      linkedNames: [friendName],
    };
  }

  /* 5. Antagonist / conflict event */
  if (evId.startsWith("pop-") || evId.startsWith("ant-")) {
    return {
      isContinuation: true,
      source: "antagonist",
      arcTitle: "Konflik Berterusan",
      chapterLabel: "Peningkatan",
      stage: 2,
      totalStages: 3,
      previousContext: "Ketegangan terdahulu kini mula memberi kesan secara langsung.",
      previousDecisions: [],
      unresolvedIssue: "Pendirian kau hari ini akan menentukan sama ada konflik reda atau memuncak.",
      newDevelopment: "",
      linkedNames: [],
    };
  }

  return empty;
}

export function describeChoiceMeta(
  _game: any,
  choice: any,
  _theme: StorySceneTheme,
): ChoiceMetaInfo {
  const eff = choice?.eff || {};
  const hints: string[] = [];
  let cashDelta: number | null = null;
  if (Number.isFinite(Number(eff.cash)) && Number(eff.cash) !== 0) {
    cashDelta = Math.round(Number(eff.cash));
    hints.push(formatRmSimple(cashDelta));
  }
  if (eff.debtFamily && Number(eff.debtFamily) > 0) {
    hints.push(`Hutang +RM${Math.round(Number(eff.debtFamily)).toLocaleString("en-MY")}`);
  } else if (eff.debtFamily && Number(eff.debtFamily) < 0) {
    hints.push(`Bayar hutang RM${Math.round(Math.abs(Number(eff.debtFamily))).toLocaleString("en-MY")}`);
  }
  if (eff.job) hints.push(`Kerja: ${eff.job.title}`);
  if (eff.studying) hints.push(`Belajar: ${eff.studying.label}`);
  if (eff.spouse === "kahwin") hints.push("Berkahwin");
  if (eff.spouse === "tunang") hints.push("Bertunang");
  if (eff.child) hints.push("Keluarga bertambah");
  if (eff.stats && typeof eff.stats === "object") {
    const statKeys = Object.keys(eff.stats).filter((k) => STAT_LABELS[k] && Number(eff.stats[k]) !== 0);
    if (statKeys.length) {
      const top = statKeys
        .sort((a, b) => Math.abs(Number(eff.stats[b])) - Math.abs(Number(eff.stats[a])))
        .slice(0, 2);
      for (const k of top) {
        const val = Math.round(Number(eff.stats[k]));
        hints.push(`${STAT_LABELS[k]} ${val > 0 ? "↑" : "↓"}`);
      }
    }
  }
  if (Number(eff.friend) > 0 || Number(eff.mother) > 0 || Number(eff.father) > 0 || Number(eff.parent) > 0) {
    hints.push("Hubungan ↑");
  } else if (Number(eff.friend) < 0 || Number(eff.mother) < 0 || Number(eff.father) < 0 || Number(eff.parent) < 0) {
    hints.push("Hubungan ↓");
  }

  const label = cleanStr(choice?.label).toLowerCase();
  let tone: ChoiceTone = "neutral";
  let toneLabel = "";
  if (/bantu|tolong|teman|dengar|sokong|maaf|berdamai|bincang|rapat|raikan|jaga/.test(label)) {
    tone = "support";
    toneLabel = "Prihatin";
  } else if (/berani|ambil peluang|teruskan|promosi|lawan|tegas|berterus terang/.test(label)) {
    tone = "bold";
    toneLabel = "Berani";
  } else if (/jimat|susun|jadual|periksa|tabung|berhati-hati|sediakan|kecilkan kos|ubah rutin/.test(label)) {
    tone = "cautious";
    toneLabel = "Berhemah";
  } else if (cashDelta !== null && cashDelta <= -200) {
    tone = "sacrifice";
    toneLabel = "Berkorban";
  } else if (/abaikan|tangguh|diam|biar|larikan|mengelak|putus|tolak|selesa/.test(label)) {
    tone = "avoid";
    toneLabel = "Tangguh";
  }

  return { cashDelta, tone, toneLabel, hints: hints.slice(0, 3) };
}

export type OutcomeDelta = { label: string; value: string; positive: boolean | null };

export function computeChoiceOutcomeSummary(
  prevGame: any,
  nextGame: any,
  ev: any,
  choiceIdx: number,
  theme: StorySceneTheme,
): {
  title: string;
  choiceLabel: string;
  outcomeText: string;
  theme: StorySceneTheme;
  deltas: OutcomeDelta[];
  continuityNote: string;
  secretRevealed: string;
} {
  const choice = ev?.choices?.[choiceIdx];
  const deltas: OutcomeDelta[] = [];
  const cashDiff = Math.round((Number(nextGame?.cash) || 0) - (Number(prevGame?.cash) || 0));
  if (cashDiff !== 0) {
    deltas.push({ label: "Tunai", value: formatRmSimple(cashDiff), positive: cashDiff > 0 });
  }
  const debtDiff = Math.round(
    ((Number(nextGame?.debtFamily) || 0) + (Number(nextGame?.debtCard) || 0))
    - ((Number(prevGame?.debtFamily) || 0) + (Number(prevGame?.debtCard) || 0)),
  );
  if (debtDiff !== 0) {
    deltas.push({
      label: "Hutang",
      value: formatRmSimple(debtDiff),
      positive: debtDiff < 0,
    });
  }
  for (const key of Object.keys(STAT_LABELS)) {
    const d = Math.round((Number(nextGame?.stats?.[key]) || 0) - (Number(prevGame?.stats?.[key]) || 0));
    if (d !== 0) {
      deltas.push({ label: STAT_LABELS[key], value: `${d > 0 ? "+" : "−"}${Math.abs(d)}`, positive: d > 0 });
    }
  }
  /* Relationship deltas */
  const momD = Math.round((Number(nextGame?.mother?.closeness) || 0) - (Number(prevGame?.mother?.closeness) || 0));
  if (momD !== 0) deltas.push({ label: "Mak", value: `${momD > 0 ? "+" : "−"}${Math.abs(momD)}`, positive: momD > 0 });
  const dadD = Math.round((Number(nextGame?.father?.closeness) || 0) - (Number(prevGame?.father?.closeness) || 0));
  if (dadD !== 0) deltas.push({ label: "Ayah", value: `${dadD > 0 ? "+" : "−"}${Math.abs(dadD)}`, positive: dadD > 0 });
  const frD = Math.round((Number(nextGame?.friend?.closeness) || 0) - (Number(prevGame?.friend?.closeness) || 0));
  if (frD !== 0) {
    deltas.push({
      label: cleanStr(nextGame?.friendShort) || "Kawan",
      value: `${frD > 0 ? "+" : "−"}${Math.abs(frD)}`,
      positive: frD > 0,
    });
  }
  if (nextGame?.spouseId) {
    const spPrev = (prevGame?.npcs || []).find((n: any) => n?.id === prevGame?.spouseId);
    const spNext = (nextGame?.npcs || []).find((n: any) => n?.id === nextGame?.spouseId);
    if (!spPrev && spNext) {
      deltas.push({ label: "Status", value: spNext.marital || "Berpasangan", positive: true });
    } else if (spPrev && spNext) {
      const spD = Math.round((Number(spNext.closeness) || 0) - (Number(spPrev.closeness) || 0));
      if (spD !== 0) deltas.push({ label: shortNameOf(spNext.name) || "Pasangan", value: `${spD > 0 ? "+" : "−"}${Math.abs(spD)}`, positive: spD > 0 });
    }
  }
  if ((Number(nextGame?.childrenCount) || 0) > (Number(prevGame?.childrenCount) || 0)) {
    deltas.push({ label: "Keluarga", value: "Anak baharu", positive: true });
  }
  if (!prevGame?.job && nextGame?.job) {
    deltas.push({ label: "Kerjaya", value: nextGame.job.title, positive: true });
  } else if (prevGame?.job && !nextGame?.job) {
    deltas.push({ label: "Kerjaya", value: "Tidak bekerja", positive: false });
  }

  /* Detect newly revealed secret (ONLY secrets already marked revealed === true!) */
  let secretRevealed = "";
  const prevRevealed = new Set(
    ((prevGame?.storyline?.secrets || []) as any[]).filter((s) => s?.revealed).map((s) => s.id),
  );
  const newlyRevealed = ((nextGame?.storyline?.secrets || []) as any[]).find(
    (s) => s?.revealed && !prevRevealed.has(s.id),
  );
  if (newlyRevealed?.summary) {
    secretRevealed = String(newlyRevealed.summary);
  }

  /* Continuity progress note */
  let continuityNote = "";
  const storyId = findStoryIdFromEvent(ev);
  if (storyId && nextGame?.hse?.story) {
    const st = nextGame.hse.story as StoryState;
    const stillActive = st.active.find((r) => r.id === storyId);
    const doneRec = st.history.find((r) => r.id === storyId);
    if (stillActive) {
      continuityNote = `Kisah berterusan ke Bab ${Math.min(stillActive.stages, stillActive.stage + 1)}/${stillActive.stages}.`;
    } else if (doneRec) {
      continuityNote = doneRec.status === "completed" ? "Kisah ini telah selesai." : "Kisah ini telah ditutup.";
    }
  }
  const arcgenId = findArcgenIdFromEvent(ev);
  if (!continuityNote && arcgenId && nextGame?.storyline?.arcs) {
    const arc = (nextGame.storyline.arcs as GeneratedStoryArc[]).find((a) => a.id === arcgenId);
    if (arc) {
      continuityNote = arc.status === "resolved"
        ? `Alur cerita “${arc.title}” kini selesai.`
        : arc.status === "active"
          ? `Alur cerita “${arc.title}” bersambung nanti.`
          : "";
    }
  }

  return {
    title: cleanStr(ev?.title) || "Peristiwa",
    choiceLabel: cleanStr(choice?.label),
    outcomeText: cleanStr(choice?.outcome),
    theme,
    deltas: deltas.slice(0, 6),
    continuityNote,
    secretRevealed,
  };
}

export type JournalEntry = {
  id: string;
  age: number;
  title: string;
  choiceLabel: string;
  text: string;
  kind: "tahun" | "peristiwa" | "pilihan" | "arc" | "sistem";
  theme: StorySceneTheme;
  isMajor: boolean;
  isDialogue: boolean;
};

export type JournalArcItem = {
  id: string;
  title: string;
  categoryLabel: string;
  theme: StorySceneTheme;
  status: "active" | "completed" | "cancelled";
  stageLabel: string;
  summary: string;
  decisions: string[];
  consequences: string[];
  participants: string[];
};

export function classifyTimelineTheme(title: string, text: string, kind: string): StorySceneTheme {
  const blob = `${title} ${text}`.toLowerCase();
  if (/kematian|meninggal|uzur|hospital|kemalangan|muflis|khianat|nemesis|banjir|kebakaran|scam|pengakhiran/.test(blob)) return "crisis";
  if (kind === "arc" || /spm|graduasi|bersara|pencen|kelahiran anak|lahir/.test(blob)) return "milestone";
  if (/cinta|pasangan|kekasih|tunang|kahwin|nikah|bercinta|cerai/.test(blob)) return "romance";
  if (/hutang|ptptn|gaji|kewangan|duit|pinjaman|tabung|simpanan|pelaburan|bisnes|kedai|modal|kwsp/.test(blob)) return "financial";
  if (/\b(mak|ayah|ibu|bapa|adik|kakak|abang|keluarga|anak)\b/.test(blob)) return "family";
  if (/kerja|kerjaya|temu duga|pangkat|pejabat|belajar|diploma|ijazah|stpm|sekolah|universiti/.test(blob)) return "career";
  if (/kawan|sahabat|jiran|komuniti|gotong|rakan|kenalan|mengundi|pilihan raya/.test(blob)) return "social";
  return "milestone";
}

export function countActiveStoryArcs(game: any): number {
  if (!game || typeof game !== "object") return 0;
  let count = 0;
  if (game.friendMet && game.arcStage && cleanStr(game.arcStage) !== "Belum bermula") {
    if (!/selesai|tamat|berpisah|putus|damai/i.test(String(game.arcStage))) count += 1;
  }
  const hseActive = game.hse?.story?.active;
  if (Array.isArray(hseActive)) {
    for (let i = 0; i < hseActive.length; i++) {
      if (hseActive[i]?.status === "active") count += 1;
    }
  }
  const slArcs = game.storyline?.arcs;
  if (Array.isArray(slArcs)) {
    for (let i = 0; i < slArcs.length; i++) {
      if (slArcs[i]?.status === "active") count += 1;
    }
  }
  return count;
}

export function buildJournalData(game: any): {
  entries: JournalEntry[];
  activeArcs: JournalArcItem[];
  completedArcs: JournalArcItem[];
  revealedSecrets: { id: string; summary: string; revealedAge: number | null }[];
  stats: { totalEntries: number; majorMoments: number; activeCount: number; completedCount: number };
} {
  const rawTimeline: any[] = Array.isArray(game?.timeline) ? game.timeline : [];
  const currentAge = Math.max(0, Math.floor(Number(game?.age) || 0));
  const entries: JournalEntry[] = [];

  rawTimeline.forEach((e, idx) => {
    if (!e || Number(e.age) > currentAge) return;
    if (e.title === "Tahun yang senyap") return;
    const rawTitle = cleanStr(e.title);
    const rawText = cleanStr(e.text).replace(/^Umur \d+\.\s*/i, "");
    if (!rawText) return;

    /* Split "Event Title — kau pilih: Choice Label" into clean fields */
    let displayTitle = rawTitle;
    let choiceLabel = "";
    const choiceMatch = rawTitle.match(/^(.*?)\s*[—–-]\s*kau pilih:\s*(.+)$/i);
    if (choiceMatch) {
      displayTitle = choiceMatch[1].trim();
      choiceLabel = choiceMatch[2].trim();
    }

    const kind = (["tahun", "peristiwa", "pilihan", "arc", "sistem"].includes(e.kind)
      ? e.kind : "peristiwa") as JournalEntry["kind"];
    const theme = classifyTimelineTheme(displayTitle, rawText, kind);
    const isDialogue = /[“"][^”"]{6,}[”"]/.test(rawText);
    const isMajor =
      Boolean(choiceLabel)
      || kind === "arc"
      || kind === "pilihan"
      || /spm|graduasi|kahwin|nikah|tunang|anak|meninggal|pengakhiran|tawaran kerja|bersara|muflis|rumah sendiri|bisnes/i.test(`${displayTitle} ${rawText}`);

    entries.push({
      id: `j-${idx}-${e.age}`,
      age: Math.max(0, Math.floor(Number(e.age) || 0)),
      title: displayTitle,
      choiceLabel,
      text: rawText,
      kind,
      theme,
      isMajor,
      isDialogue,
    });
  });

  const activeArcs: JournalArcItem[] = [];
  const completedArcs: JournalArcItem[] = [];

  /* 1. Classic Friend & Debt arc */
  if (game?.friendMet && game?.arcStage && cleanStr(game.arcStage) !== "Belum bermula") {
    const fName = cleanStr(game?.friendShort || game?.friend?.name || "Kawan rapat");
    const isDone = /selesai|tamat|berpisah|putus|damai/i.test(String(game.arcStage));
    const item: JournalArcItem = {
      id: "classic-friend-arc",
      title: `Kisah ${fName}`,
      categoryLabel: "Persahabatan",
      theme: "social",
      status: isDone ? "completed" : "active",
      stageLabel: isDone ? "Selesai" : "Sedang berjalan",
      summary: String(game.arcStage),
      decisions: [],
      consequences: [],
      participants: [fName],
    };
    if (isDone) completedArcs.push(item);
    else activeArcs.push(item);
  }

  /* 2. Advanced Story Engine records */
  const hseStory = game?.hse?.story as StoryState | undefined;
  const catMap: Record<string, { label: string; theme: StorySceneTheme }> = {
    personal: { label: "Hidup Kau", theme: "milestone" },
    npc: { label: "Orang Sekeliling", theme: "social" },
    family: { label: "Keluarga", theme: "family" },
    community: { label: "Komuniti", theme: "social" },
    national: { label: "Negara", theme: "financial" },
  };
  const pushStoryRec = (r: StoryRecord) => {
    const meta = catMap[r.category] || { label: "Kisah", theme: "milestone" as StorySceneTheme };
    const item: JournalArcItem = {
      id: `hse-${r.id}`,
      title: r.origin ? r.origin.charAt(0).toUpperCase() + r.origin.slice(1) : r.templateId.replace(/-/g, " "),
      categoryLabel: meta.label,
      theme: meta.theme,
      status: r.status,
      stageLabel: r.status === "active"
        ? `Bab ${Math.min(r.stages, r.stage + 1)}/${r.stages}`
        : r.status === "completed" ? "Selesai" : "Ditutup",
      summary: r.consequences?.[r.consequences.length - 1]?.detail || r.endReason || `Bermula umur ${r.startAge}.`,
      decisions: (r.decisions || []).map((d) => `Umur ${d.age}: ${d.label}`),
      consequences: (r.consequences || []).map((c) => c.detail),
      participants: (r.participantNames || []).filter(Boolean),
    };
    if (r.status === "active") activeArcs.push(item);
    else completedArcs.push(item);
  };
  if (hseStory) {
    (hseStory.active || []).forEach(pushStoryRec);
    (hseStory.history || []).slice().reverse().slice(0, 12).forEach(pushStoryRec);
  }

  /* 3. Dynamic Storyline Generator arcs (ONLY active or resolved/expired — never dormant/never-fire spoilers!) */
  const sl = game?.storyline as StorylineState | undefined;
  if (sl?.arcs) {
    for (const arc of sl.arcs) {
      if (arc.status !== "active" && arc.status !== "resolved" && arc.status !== "expired") continue;
      const catTheme: StorySceneTheme =
        arc.category === "family" ? "family"
          : arc.category === "career" ? "career"
            : arc.category === "social" ? "social"
              : arc.category === "mystery-conflict" ? "crisis"
                : "milestone";
      const catLabel =
        arc.category === "family" ? "Keluarga"
          : arc.category === "career" ? "Kerjaya"
            : arc.category === "social" ? "Sosial"
              : arc.category === "mystery-conflict" ? "Konflik"
                : "Peribadi";
      const item: JournalArcItem = {
        id: `sl-${arc.id}`,
        title: arc.title,
        categoryLabel: catLabel,
        theme: catTheme,
        status: arc.status === "active" ? "active" : arc.status === "resolved" ? "completed" : "cancelled",
        stageLabel: arc.status === "active"
          ? `Bab ${Math.min(arc.stages, arc.stage + 1)}/${arc.stages}`
          : arc.status === "resolved" ? "Selesai" : "Tamat tempoh",
        summary: arc.narrativeHistory?.[arc.narrativeHistory.length - 1] || arc.startingContext,
        decisions: (arc.consequences || []).slice(-4),
        consequences: (arc.consequences || []).slice(-4),
        participants: [],
      };
      if (item.status === "active") activeArcs.push(item);
      else completedArcs.push(item);
    }
  }

  /* STRICT: Only revealed secrets may EVER appear in the player UI! */
  const revealedSecrets = ((sl?.secrets || []) as any[])
    .filter((s) => s?.revealed === true && cleanStr(s?.summary))
    .map((s) => ({
      id: String(s.id),
      summary: String(s.summary),
      revealedAge: Number.isFinite(Number(s.revealedAge)) ? Number(s.revealedAge) : null,
    }));

  return {
    entries,
    activeArcs,
    completedArcs,
    revealedSecrets,
    stats: {
      totalEntries: entries.length,
      majorMoments: entries.filter((e) => e.isMajor).length,
      activeCount: activeArcs.length,
      completedCount: completedArcs.length,
    },
  };
}
