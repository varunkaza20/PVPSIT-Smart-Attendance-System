import { Model } from 'mongoose';
import { escapeRegex } from './input';

/** "Dec 15 2026" */
export const dateLabel = (date: Date): string =>
  date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).replace(',', '');

const tidy = (text: string, max = 40): string => text.replace(/[_\s]+/g, ' ').trim().slice(0, max).trim();
const ROMAN: Record<number, string> = { 1: 'I', 2: 'II', 3: 'III', 4: 'IV' };

/** A class: Subject_Year_Section_Date, e.g. "DBMS_III_S1_Dec 15 2026". An elective group takes the place of the section. */
export const classSessionCode = (subjectShortName: string | undefined, year: number, section: string | undefined, date: Date): string =>
  [tidy(subjectShortName || 'Class'), ROMAN[year] || String(year), tidy(section || '-', 20), dateLabel(date)].join('_');

/** An event: Title_Date, e.g. "AI Workshop_Dec 15 2026". */
export const eventSessionCode = (title: string | undefined, date: Date): string =>
  [tidy(title || 'Event', 50), dateLabel(date)].join('_');

/** Adds _2, _3 ... when the same ID is already taken (two periods of one subject on one day). */
export const freeCode = (base: string, taken: Set<string>): string => {
  if (!taken.has(base)) return base;
  let n = 2;
  while (taken.has(`${base}_${n}`)) n++;
  return `${base}_${n}`;
};

export const uniqueSessionCode = async (model: Model<any>, base: string): Promise<string> => {
  const rows = await model.find({ sessionCode: { $regex: `^${escapeRegex(base)}(_\\d+)?$` } }).select('sessionCode').lean();
  return freeCode(base, new Set(rows.map((r: any) => r.sessionCode as string)));
};
