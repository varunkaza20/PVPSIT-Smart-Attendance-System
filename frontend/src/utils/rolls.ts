/** Roll numbers from pasted text: capitals, no repeats. */
export const readRolls = (text: string): string[] =>
  Array.from(new Set(text.split(/[\s,;]+/).map((r) => r.trim().toUpperCase()).filter(Boolean)));
