import { Timetable, ITimetable } from '../models/Timetable';

export class TimetableRepository {
  async findById(id: string): Promise<ITimetable | null> {
    return Timetable.findById(id).populate('subjectId').populate('laboratoryId');
  }

  /** Classes whose subject or faculty has been removed are hidden (they return if it is restored). */
  private current(slots: ITimetable[]): ITimetable[] {
    return slots.filter((s: any) => s.subjectId && s.subjectId.isActive !== false && s.facultyId && s.facultyId.isActive !== false);
  }

  async findByFacultyAndDay(
    facultyId: string,
    dayOfWeek: number,
    term?: { academicYear: string; semester: number } | null
  ): Promise<ITimetable[]> {
    const slots = await Timetable.find({ facultyId, dayOfWeek, isActive: true, ...(term || {}) })
      .populate('facultyId', 'employeeId firstName lastName fullName department isActive')
      .populate('subjectId')
      .populate('laboratoryId');
    return this.current(slots);
  }

  async findAll(query: any = {}): Promise<ITimetable[]> {
    const slots = await Timetable.find(query)
      .populate('facultyId', 'employeeId firstName lastName fullName department isActive')
      .populate('subjectId')
      .populate('laboratoryId');
    return this.current(slots);
  }

  async create(timetableData: Partial<ITimetable>): Promise<ITimetable> {
    const entry = new Timetable(timetableData);
    return entry.save();
  }

  async update(id: string, timetableData: Partial<ITimetable>): Promise<ITimetable | null> {
    return Timetable.findByIdAndUpdate(id, timetableData, { new: true });
  }

  async delete(id: string): Promise<ITimetable | null> {
    return Timetable.findByIdAndDelete(id);
  }
}
