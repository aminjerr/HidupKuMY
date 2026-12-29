/* ===== HidupKuMY Malaysian Name Logic & Validation =====
   Single source of truth for parsing, composing, shortening,
   and validating Malaysian names without over-assuming ethnicity,
   religion, or gender from a name alone. */

export type NameGroup = "Melayu" | "Cina" | "India" | "Sabah" | "Sarawak";

export type ParsedPersonName = {
  given: string;
  patronymic: string;
  surname: string;
  connector: string;
};

export const CHINESE_SURNAMES = [
  "Tan", "Lim", "Chong", "Wong", "Lee", "Lau", "Ng", "Teoh",
  "Chan", "Chew", "Chia", "Chin", "Foo", "Goh", "Ho", "Koh",
  "Lai", "Lam", "Liew", "Loh", "Low", "Ooi", "Ong", "Pang",
  "Sim", "Soh", "Tang", "Teh", "Yap", "Yeo", "Yong",
];
const CHINESE_SURNAME_SET = new Set(CHINESE_SURNAMES.map((s) => s.toLowerCase()));

export const SABAH_SURNAMES = [
  "Sumin", "Mojikon", "Gimbang", "Ontong", "Bagul", "Lojingon", "Kimin",
];
const SABAH_SURNAME_SET = new Set(SABAH_SURNAMES.map((s) => s.toLowerCase()));

const CONNECTOR_TOKEN_RE = /^(bin|binti|a\/l|a\/p|d\/o|s\/o|anak|ak)$/i;
const CONNECTOR_SPLIT_RE = /^(.+?)\s+(bin|binti|a\/l|a\/p|d\/o|s\/o|Anak|ak)\s+(.+)$/i;

export function normalizeNameInput(raw: string): string {
  return String(raw || "").trim().replace(/\s+/g, " ");
}

export function validatePlayerName(raw: string): {
  valid: boolean;
  normalized: string;
  error?: string;
} {
  const normalized = normalizeNameInput(raw);
  if (!normalized) {
    return { valid: false, normalized, error: "Sila isi nama atau tekan Rawak." };
  }
  if (normalized.length > 100) {
    return {
      valid: false,
      normalized,
      error: "Nama terlalu panjang (maksimum 100 aksara).",
    };
  }
  if (/[\u0000-\u001F\u007F<>[\]{}]/.test(normalized)) {
    return {
      valid: false,
      normalized,
      error: "Nama mengandungi aksara yang tidak dibenarkan.",
    };
  }
  if (!/\p{L}/u.test(normalized)) {
    return {
      valid: false,
      normalized,
      error: "Sila masukkan nama yang mengandungi huruf.",
    };
  }
  const tokens = normalized.split(" ").filter(Boolean);
  if (CONNECTOR_TOKEN_RE.test(tokens[0])) {
    return {
      valid: false,
      normalized,
      error: `Nama tidak boleh bermula dengan "${tokens[0]}".`,
    };
  }
  if (tokens.length > 1 && CONNECTOR_TOKEN_RE.test(tokens[tokens.length - 1])) {
    return {
      valid: false,
      normalized,
      error: `Nama tidak boleh berakhir dengan "${tokens[tokens.length - 1]}".`,
    };
  }
  for (let i = 0; i < tokens.length - 1; i++) {
    if (CONNECTOR_TOKEN_RE.test(tokens[i]) && CONNECTOR_TOKEN_RE.test(tokens[i + 1])) {
      return {
        valid: false,
        normalized,
        error: `Penanda nama berganda dikesan ("${tokens[i]} ${tokens[i + 1]}").`,
      };
    }
  }
  const parsed = parsePersonNameCore(normalized);
  if (
    parsed.connector &&
    parsed.given &&
    parsed.patronymic &&
    parsed.given.toLowerCase() === parsed.patronymic.toLowerCase()
  ) {
    return {
      valid: false,
      normalized,
      error: "Nama diberi dan nama bapa tidak boleh sama sebiji.",
    };
  }
  return { valid: true, normalized };
}

export function parsePersonNameCore(full: string, group?: string): ParsedPersonName {
  const clean = normalizeNameInput(full);
  if (!clean) return { given: "", patronymic: "", surname: "", connector: "" };
  const m = CONNECTOR_SPLIT_RE.exec(clean);
  if (m) {
    return {
      given: m[1].trim(),
      patronymic: m[3].trim(),
      surname: "",
      connector: m[2],
    };
  }
  const tokens = clean.split(" ").filter(Boolean);
  if (tokens.length > 1) {
    const firstIsChineseSurname = CHINESE_SURNAME_SET.has(tokens[0].toLowerCase());
    const lastIsChineseSurname = CHINESE_SURNAME_SET.has(tokens[tokens.length - 1].toLowerCase());
    if (firstIsChineseSurname) {
      return {
        given: tokens.slice(1).join(" "),
        patronymic: "",
        surname: tokens[0],
        connector: "",
      };
    }
    if (group === "Cina" && lastIsChineseSurname) {
      /* Western-order Chinese name, e.g. "David Tan" or "Jean-Luc Wong" */
      return {
        given: tokens.slice(0, -1).join(" "),
        patronymic: "",
        surname: tokens[tokens.length - 1],
        connector: "",
      };
    }
  }
  if (
    tokens.length > 1 &&
    group === "Sabah" &&
    SABAH_SURNAME_SET.has(tokens[tokens.length - 1].toLowerCase())
  ) {
    return {
      given: tokens.slice(0, -1).join(" "),
      patronymic: "",
      surname: tokens[tokens.length - 1],
      connector: "",
    };
  }
  return { given: clean, patronymic: "", surname: "", connector: "" };
}

export function shortNameOf(full: string, group?: string): string {
  const clean = normalizeNameInput(full);
  if (!clean) return "";
  const parsed = parsePersonNameCore(clean, group);
  if (
    !parsed.connector &&
    parsed.surname &&
    (group === "Cina" || CHINESE_SURNAME_SET.has(parsed.surname.toLowerCase()))
  ) {
    return parsed.given || clean;
  }
  const givenTokens = (parsed.given || clean).split(" ").filter(Boolean);
  if (givenTokens.length >= 2 && /^(abdul|abd\.?)$/i.test(givenTokens[0])) {
    return `${givenTokens[0]} ${givenTokens[1]}`;
  }
  return givenTokens[0] || clean;
}

export function defaultConnectorFor(
  group: NameGroup,
  religion: string | undefined,
  gender: string,
): string {
  const lelaki = gender === "Lelaki";
  if (group === "Melayu" || religion === "Islam") {
    return lelaki ? "bin" : "binti";
  }
  if (group === "India") {
    return lelaki ? "a/l" : "a/p";
  }
  if (group === "Sarawak") {
    return "Anak";
  }
  return "";
}

export function composePersonNameCore(
  group: NameGroup,
  gender: string,
  given: string,
  fatherFirst: string,
  surname: string,
  religion?: string,
): string {
  const cleanGiven = normalizeNameInput(given);
  const cleanFather = normalizeNameInput(fatherFirst);
  const cleanSurname = normalizeNameInput(surname);
  const conn = defaultConnectorFor(group, religion, gender);

  if (group === "Melayu" || religion === "Islam") {
    return cleanFather ? `${cleanGiven} ${conn} ${cleanFather}` : cleanGiven;
  }
  if (group === "Cina") {
    return cleanSurname ? `${cleanSurname} ${cleanGiven}` : cleanGiven;
  }
  if (group === "India") {
    return cleanFather ? `${cleanGiven} ${conn} ${cleanFather}` : cleanGiven;
  }
  if (group === "Sabah") {
    const familyPart = cleanSurname || cleanFather;
    return familyPart ? `${cleanGiven} ${familyPart}` : cleanGiven;
  }
  /* Sarawak bukan Muslim */
  return cleanFather ? `${cleanGiven} ${conn} ${cleanFather}` : cleanGiven;
}

export function isAwkwardNameCombo(head: string, tail: string): boolean {
  const h = head.trim().toLowerCase();
  const t = tail.trim().toLowerCase();
  if (!h || !t || h === t) return true;
  /* Elak "Abdul Irfan", "Abdul Hakim" dll. bila kolam habis */
  if (h === "abdul" || h === "abd") return true;
  return false;
}
