export type CourseType = 'CORE' | 'PE' | 'OE' | 'LAB';
export const COURSE_TYPES: { value: CourseType; label: string; title: string; tag: string }[] = [
  { value: 'CORE', label: 'Core', title: 'Core', tag: 'bg-blue-50 text-pvpsit-blue border-blue-200' },
  { value: 'PE', label: 'PE', title: 'Professional Elective', tag: 'bg-purple-50 text-purple-700 border-purple-200' },
  { value: 'OE', label: 'OE', title: 'Open Elective', tag: 'bg-teal-50 text-teal-700 border-teal-200' },
  { value: 'LAB', label: 'Lab', title: 'Lab', tag: 'bg-amber-50 text-amber-700 border-amber-200' }
];
export const courseTypeOf = (s: { courseType?: string; isLaboratory?: boolean }): CourseType =>
  (s.courseType as CourseType) || (s.isLaboratory ? 'LAB' : 'CORE');
