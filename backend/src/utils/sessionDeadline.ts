/** How long after a class is due to finish an unclosed session is ended automatically. */
export const AUTO_END_GRACE_MINUTES = 60;
const DEFAULT_CLASS_MINUTES = 60;

/**
 * A class is due to finish at the later of:
 *  - its timetable end time on the day the session started, and
 *  - session start + class duration (so a late start still gets a full class).
 * The session is auto-ended AUTO_END_GRACE_MINUTES after that.
 */
export const getAutoEndTime = (startTime: Date, slot?: { endTime?: string; duration?: number } | null): Date => {
  let due = startTime.getTime() + (slot?.duration || DEFAULT_CLASS_MINUTES) * 60_000;

  const match = /^(\d{1,2}):(\d{2})$/.exec(slot?.endTime || '');
  if (match) {
    const slotEnd = new Date(startTime);
    slotEnd.setHours(Number(match[1]), Number(match[2]), 0, 0);
    due = Math.max(due, slotEnd.getTime());
  }

  return new Date(due + AUTO_END_GRACE_MINUTES * 60_000);
};
