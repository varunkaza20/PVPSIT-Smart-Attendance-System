/** A clock time as "04:40 PM": hours and minutes only, 12-hour. Accepts a date, a timestamp or a date string. */
export const formatTime = (value: Date | number | string): string =>
  new Date(value).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });

/** "HH:mm" (24-hour, as stored) to "04:40 PM". Anything that is not HH:mm comes back unchanged. */
export const time12 = (hhmm: string): string => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm || '');
  if (!m) return hhmm;
  const h = Number(m[1]);
  if (h > 23) return hhmm;
  return `${String(h % 12 || 12).padStart(2, '0')}:${m[2]} ${h < 12 ? 'AM' : 'PM'}`;
};
