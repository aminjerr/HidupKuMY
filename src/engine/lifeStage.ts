/* engine/lifeStage.ts — single source of truth for life stage and
   education stage. Age 7 is explicitly BOTH Darjah 1 (primary school
   start) and inside early-childhood narrative eligibility, so it can
   never fall between the narrative and education systems. */
export type LifeStage = "bayi" | "toddler" | "tadika" | "darjah" | "remaja"
  | "dewasa-muda" | "dewasa" | "pertengahan" | "warga-emas";
export type EducationStage = "Belum bersekolah" | "Tadika" | "Sekolah Rendah"
  | "Sekolah Menengah" | "Lepas sekolah";

export function lifeStageForAge(age: number): LifeStage {
  if (age <= 1) return "bayi";
  if (age <= 3) return "toddler";
  if (age <= 5) return "tadika";
  if (age <= 12) return "darjah";        // includes 6 and 7
  if (age <= 17) return "remaja";
  if (age <= 25) return "dewasa-muda";
  if (age <= 40) return "dewasa";
  if (age <= 59) return "pertengahan";
  return "warga-emas";
}
/* Narrative band used by early-childhood popups: 6 and 7 are "darjah". */
export function narrativeBandForAge(age: number): "bayi" | "toddler" | "tadika" | "darjah" {
  if (age <= 1) return "bayi";
  if (age <= 3) return "toddler";
  if (age <= 5) return "tadika";
  return "darjah";
}
export function educationStageForAge(age: number): EducationStage {
  if (age < 3) return "Belum bersekolah";
  if (age < 7) return "Tadika";          // 3..6
  if (age < 13) return "Sekolah Rendah"; // 7..12 — Darjah 1 starts at 7
  if (age <= 17) return "Sekolah Menengah";
  return "Lepas sekolah";
}
export function schoolYearLabel(age: number): string {
  if (age === 7) return "Darjah 1";
  if (age > 7 && age <= 12) return `Darjah ${age - 6}`;
  if (age >= 13 && age <= 17) return `Tingkatan ${age - 12}`;
  return educationStageForAge(age);
}
/* Early-childhood narrative eligibility: ages 0..7 inclusive. */
export const narrativeChildhoodEligible = (age: number): boolean => age >= 0 && age <= 7;
export const inPrimarySchool = (age: number): boolean => age >= 7 && age <= 12;
/* Regression predicate: 6 -> 7 -> 8 has no gap in either system. */
export function ageSevenContinuityOk(): boolean {
  return educationStageForAge(6) === "Tadika"
    && educationStageForAge(7) === "Sekolah Rendah"
    && schoolYearLabel(7) === "Darjah 1"
    && narrativeChildhoodEligible(7)
    && narrativeBandForAge(7) === "darjah"
    && educationStageForAge(8) === "Sekolah Rendah"
    && lifeStageForAge(7) === "darjah";
}
