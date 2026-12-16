/** Where a class was held: the typed venue, or the lab name of an older session. Empty when none was given. */
export const venueOf = (x?: { venue?: string; laboratoryId?: { laboratoryName?: string } | null } | null): string =>
  (x?.venue || '').trim() || x?.laboratoryId?.laboratoryName || '';
