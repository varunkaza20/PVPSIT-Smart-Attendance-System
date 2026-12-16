import { badRequest, readNumber, readText } from '../utils/input';

/** Reads only the listed fields; with `partial`, fields that were not sent are left unchanged. */
const pick = <T extends Record<string, (v: any) => unknown>>(input: any, rules: T, partial: boolean) => {
  const out: any = {};
  for (const [key, read] of Object.entries(rules)) {
    if (partial && input?.[key] === undefined) continue;
    out[key] = read(input?.[key]);
  }
  return out as Partial<Record<keyof T, any>>;
};

const text = (name: string) => (v: unknown) => readText(v, name);

export const readFacultyDetails = (input: any, partial: boolean) => {
  const details = pick(
    input,
    {
      employeeId: text('Employee ID'),
      firstName: text('First name'),
      lastName: text('Last name'),
      email: (v) => readText(v, 'Email').toLowerCase(),
      department: text('Department'),
      designation: text('Designation')
    },
    partial
  ) as any;
  if (input?.phone !== undefined) details.phone = String(input.phone).trim();
  if (input?.role !== undefined && input.role !== '') {
    if (input.role !== 'ADMIN' && input.role !== 'FACULTY') throw badRequest('Role must be Admin or Faculty.');
    details.role = input.role;
  }
  return details as { employeeId?: string; email?: string; phone?: string; role?: 'ADMIN' | 'FACULTY' } & Record<string, any>;
};

export const readSubject = (input: any, partial: boolean) => {
  const details = pick(
    input,
    {
      subjectCode: text('Subject code'),
      subjectName: text('Subject name'),
      shortName: text('Short name'),
      department: text('Department'),
      year: (v) => readNumber(v, 'Year', 1, 4),
      semester: (v) => readNumber(v, 'Semester', 1, 2),
      credits: (v) => {
        const n = v === '' || v === null ? NaN : Number(v); // half credits are allowed
        if (!Number.isFinite(n) || n < 0 || n > 50) throw badRequest('Credits must be a number from 0 to 50.');
        return n;
      }
    },
    partial
  );
  const extra: { isLaboratory?: boolean; courseType?: 'CORE' | 'PE' | 'OE' | 'LAB' } = {};
  if (input?.courseType !== undefined) {
    if (!['CORE', 'PE', 'OE', 'LAB'].includes(input.courseType)) throw badRequest('Course type must be Core, PE, OE or Lab.');
    extra.courseType = input.courseType;
    extra.isLaboratory = input.courseType === 'LAB';
  } else if (input?.isLaboratory !== undefined) {
    // An older form that only sends the lab tick
    extra.isLaboratory = Boolean(input.isLaboratory);
    extra.courseType = extra.isLaboratory ? 'LAB' : 'CORE';
  }
  return { ...details, ...extra };
};

export const readLaboratory = (input: any, partial: boolean) =>
  pick(
    input,
    {
      laboratoryCode: text('Laboratory code'),
      laboratoryName: text('Laboratory name'),
      building: text('Building'),
      floor: text('Floor'),
      capacity: (v) => readNumber(v, 'Capacity', 1, 10000)
    },
    partial
  );
