import { Timetable } from '../models/Timetable';
import { User } from '../models/User';
import { Subject } from '../models/Subject';
import { Laboratory } from '../models/Laboratory';
import { ElectiveGroup } from '../models/ElectiveGroup';
import { badRequest, readNumber, readText } from '../utils/input';

const TIME = /^([01]?\d|2[0-3]):[0-5]\d$/;
const minutes = (t: string) => Number(t.split(':')[0]) * 60 + Number(t.split(':')[1]);
const FIELDS = ['academicYear', 'year', 'semester', 'section', 'facultyId', 'subjectId', 'laboratoryId', 'dayOfWeek', 'startTime', 'endTime', 'duration'];

/**
 * Checks a new or edited class. `existing` supplies the fields an edit leaves out.
 * Overlapping classes are allowed (parallel lab batches); an identical class twice is not.
 */
export const readTimetableSlot = async (input: any, existing?: any) => {
  const raw: any = {};
  for (const key of FIELDS) raw[key] = input?.[key] !== undefined ? input[key] : existing?.[key];

  const slot = {
    academicYear: readText(raw.academicYear, 'Academic year'),
    year: readNumber(raw.year, 'Year', 2, 4),
    semester: readNumber(raw.semester, 'Semester', 1, 2),
    section: readText(raw.section, 'Section').toUpperCase(),
    facultyId: String(raw.facultyId || ''),
    subjectId: String(raw.subjectId || ''),
    laboratoryId: raw.laboratoryId ? String(raw.laboratoryId) : undefined,
    dayOfWeek: readNumber(raw.dayOfWeek, 'Day', 1, 6),
    startTime: readText(raw.startTime, 'Start time'),
    endTime: readText(raw.endTime, 'End time'),
    duration: readNumber(raw.duration, 'Duration', 1, 720)
  };

  if (!TIME.test(slot.startTime) || !TIME.test(slot.endTime)) throw badRequest('Times must be in 24-hour HH:MM form.');
  if (minutes(slot.endTime) <= minutes(slot.startTime)) throw badRequest('The class must end after it starts.');
  if (!(await User.exists({ _id: slot.facultyId || null, isActive: true }))) throw badRequest('Choose an active faculty member.');
  if (!(await Subject.exists({ _id: slot.subjectId || null, isActive: true }))) throw badRequest('Choose an active subject.');
  if (slot.laboratoryId && !(await Laboratory.exists({ _id: slot.laboratoryId }))) throw badRequest('That laboratory does not exist.');

  // An elective group's classes always carry the group's subject and teacher
  const group = await ElectiveGroup.findOne({ name: slot.section, academicYear: slot.academicYear, year: slot.year, semester: slot.semester }).lean();
  if (group && (String(group.subjectId) !== slot.subjectId || String(group.facultyId) !== slot.facultyId)) {
    throw badRequest(`The elective group ${group.name} has its own subject and teacher. Use those.`);
  }

  const { duration, laboratoryId, ...identity } = slot;
  const twin = await Timetable.findOne({ ...identity, isActive: true }).select('_id').lean();
  if (twin && String(twin._id) !== String(existing?._id || '')) throw badRequest('That class is already on the timetable.', 409);

  return slot;
};
