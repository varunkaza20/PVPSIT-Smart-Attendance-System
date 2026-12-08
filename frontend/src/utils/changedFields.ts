/**
 * What the person actually changed in an edit window. Saving only that keeps a change someone else
 * made to another field, while the window was open, from being undone.
 */
export const changedFields = <T extends object>(before: T | null, after: T): Partial<T> =>
  Object.fromEntries(
    Object.entries(after).filter(([key, value]) => JSON.stringify(value) !== JSON.stringify((before as any)?.[key]))
  ) as Partial<T>;
