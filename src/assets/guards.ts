type C = { eff: { cash?: number } };
/* Peraturan wajib: pilihan pertama mesti percuma. Pilihan terkunci sudah ditapis sebelum ini. */
export function freeFirst<T extends C>(choices: T[]): T[] {
  const i = choices.findIndex(c => !((c.eff.cash ?? 0) < 0));
  return i > 0 ? [choices[i], ...choices.slice(0, i), ...choices.slice(i + 1)] : choices;
}
