import { Subject } from '../models/Subject';

/** Work out a course type from what older subjects have: the lab tick and the words in the name. */
export const guessCourseType = (s: { isLaboratory?: boolean; subjectName?: string }): 'CORE' | 'PE' | 'OE' | 'LAB' => {
  if (s.isLaboratory) return 'LAB';
  if (/professional\s+elective/i.test(s.subjectName || '')) return 'PE';
  if (/open\s+elective/i.test(s.subjectName || '')) return 'OE';
  return 'CORE';
};

/**
 * Gives older subjects a course type. Only subjects that have none are touched, so a type chosen by hand is never changed
 * and this does nothing after the first start.
 */
export const backfillCourseTypes = async (): Promise<number> => {
  const old = await Subject.collection.find({ courseType: { $exists: false } }, { projection: { isLaboratory: 1, subjectName: 1 } }).toArray();
  for (const s of old) {
    await Subject.collection.updateOne({ _id: s._id, courseType: { $exists: false } }, { $set: { courseType: guessCourseType(s as any) } });
  }
  return old.length;
};
