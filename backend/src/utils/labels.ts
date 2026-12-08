export const MAX_LABEL_LENGTH = 30;
export const MAX_LABELS_PER_STUDENT = 10;

/** Two spellings are the same label when this key matches. */
export const labelKey = (label: string): string => label.trim().replace(/\s+/g, ' ').toLowerCase();

/** Trims a typed label and collapses repeated spaces. Returns null when it is not usable. */
export const cleanLabel = (value: unknown): string | null => {
  if (typeof value !== 'string') return null;
  const label = value.trim().replace(/\s+/g, ' ');
  if (!label || label.length > MAX_LABEL_LENGTH || label.includes(',')) return null;
  return label;
};
