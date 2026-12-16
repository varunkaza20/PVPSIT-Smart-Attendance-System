/**
 * Adds the PVP23 CSE subjects (II, III and IV year) to the database.
 *
 *   node src/scripts/seedSubjects.js           -> adds / updates the subjects
 *   node src/scripts/seedSubjects.js --dry     -> only shows what it would do
 *
 * Every subject gets a Course Type, the same four used in Subject Management:
 *   CORE  - theory subjects            PE - Professional Electives (name has "Professional Elective")
 *   OE    - Open Electives             LAB - labs and practical / skill courses
 * Safe to run again: a subject is found by its code, so nothing is duplicated.
 * Running it again fixes the name, credits, year, semester and course type of those subjects,
 * but it never touches the timetable, attendance, students, elective student lists or any other data.
 * After running it, open Subject Management > Electives and use "Students" to link students to each PE / OE.
 */
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../../.env') });
const mongoose = require('mongoose');

const DRY = process.argv.includes('--dry');
const DEPARTMENT = 'CSE';

// [code, title, short name, credits, L, T, P, year, semester]
// Electives (PE / OE) are listed here like any subject; their course type comes from the name.
// Link students to them in Subject Management > Electives.
const COURSES = [
  // ---- II year, semester 1 ----
  ['23BS1305', 'Discrete Mathematics & Graph Theory', 'DMGT', 3, 3, 0, 0, 2, 1],
  ['23HS1301', 'Universal Human Values - Understanding Harmony', 'UHV', 3, 2, 1, 0, 2, 1],
  ['23ES1304', 'Digital Logic & Computer Organization', 'DLCO', 3, 3, 0, 0, 2, 1],
  ['23CS3301', 'Advanced Data Structures & Algorithm Analysis', 'ADSAA', 3, 3, 0, 0, 2, 1],
  ['23CS3302', 'Object Oriented Programming Through Java', 'OOPJ', 3, 3, 0, 0, 2, 1],
  ['23CS3351', 'Advanced Data Structures and Algorithm Analysis Lab', 'ADSAA Lab', 1.5, 0, 0, 3, 2, 1],
  ['23CS3352', 'Object Oriented Programming Through Java Lab', 'OOPJ Lab', 1.5, 0, 0, 3, 2, 1],
  ['23SO8355', 'Python Programming', 'Python', 2, 0, 1, 2, 2, 1],
  ['23AC1301', 'Environmental Science', 'EVS', 0, 2, 0, 0, 2, 1],
  // ---- II year, semester 2 ----
  ['23HS1401', 'Managerial Economics and Financial Analysis', 'MEFA', 2, 2, 0, 0, 2, 2],
  ['23BS1402', 'Probability & Statistics', 'P&S', 3, 3, 0, 0, 2, 2],
  ['23CS3401', 'Operating Systems', 'OS', 3, 3, 0, 0, 2, 2],
  ['23CS3402', 'Database Management Systems', 'DBMS', 3, 3, 0, 0, 2, 2],
  ['23CS3403', 'Software Engineering', 'SE', 3, 3, 0, 0, 2, 2],
  ['23CS3451', 'Operating Systems Lab', 'OS Lab', 1.5, 0, 0, 3, 2, 2],
  ['23CS3452', 'Database Management Systems Lab', 'DBMS Lab', 1.5, 0, 0, 3, 2, 2],
  ['23SA8453', 'Full Stack Development - I', 'FSD-I', 2, 0, 1, 2, 2, 2],
  ['23ES1451', 'Design Thinking & Innovation', 'DTI', 2, 1, 0, 2, 2, 2],
  // ---- III year, semester 1 ----
  ['23CS3501', 'Data Warehousing and Data Mining', 'DWDM', 3, 3, 0, 0, 3, 1],
  ['23CS3502', 'Computer Networks', 'CN', 3, 3, 0, 0, 3, 1],
  ['23CS3503', 'Formal Languages and Automata Theory', 'FLAT', 3, 3, 0, 0, 3, 1],
  ['23CS4511', 'AI Concepts and Techniques (MOOCs) - Professional Elective-I', 'PE-I AI', 3, 3, 0, 0, 3, 1],
  ['23HS1501', 'Entrepreneurship Development & Venture Creation - Open Elective-I', 'OE-I EDVC', 3, 3, 0, 0, 3, 1],
  ['23EE2501', 'Renewable Energy Sources - Open Elective-I', 'OE-I RES', 3, 3, 0, 0, 3, 1],
  ['23EE2502', 'Concepts of Energy Auditing and Management - Open Elective-I', 'OE-I CEAM', 3, 3, 0, 0, 3, 1],
  ['23CS3551', 'Data Mining Lab', 'DM Lab', 1.5, 0, 0, 3, 3, 1],
  ['23CS3552', 'Computer Networks Lab', 'CN Lab', 1.5, 0, 0, 3, 3, 1],
  ['23SO8554', 'Full Stack Development - II', 'FSD-II', 2, 0, 1, 2, 3, 1],
  ['23ES1553', 'User Interface Design using Flutter', 'Flutter', 1, 0, 0, 2, 3, 1],
  // ---- III year, semester 2 ----
  ['23CS3601', 'Compiler Design', 'CD', 3, 3, 0, 0, 3, 2],
  ['23CS3602', 'Cloud Computing', 'CC', 3, 3, 0, 0, 3, 2],
  ['23CS3603', 'Cryptography & Network Security', 'CNS', 3, 3, 0, 0, 3, 2],
  ['23CS4601A', 'Software Testing Methodologies - Professional Elective-II', 'PE-II STM', 3, 3, 0, 0, 3, 2],
  ['23CS4601B', 'Cyber Security - Professional Elective-II', 'PE-II CS', 3, 3, 0, 0, 3, 2],
  ['23CS4601C', 'DevOps - Professional Elective-II', 'PE-II DevOps', 3, 3, 0, 0, 3, 2],
  ['23CS4602A', 'Software Project Management - Professional Elective-III', 'PE-III SPM', 3, 3, 0, 0, 3, 2],
  ['23CS4602C', 'Natural Language Processing - Professional Elective-III', 'PE-III NLP', 3, 3, 0, 0, 3, 2],
  ['23CS4602D', 'Big Data Analytics - Professional Elective-III', 'PE-III BDA', 3, 3, 0, 0, 3, 2],
  ['23ME2601', 'Introduction to Industrial Robotics - Open Elective-I', 'OE-I Robotics', 3, 3, 0, 0, 3, 2],
  ['23CE2601', 'Disaster Management - Open Elective-I', 'OE-I DM', 3, 3, 0, 0, 3, 2],
  ['23EC2601', 'E-Waste Management - Open Elective-I', 'OE-I EWM', 3, 3, 0, 0, 3, 2],
  ['23CS3651', 'Cloud Computing Lab', 'CC Lab', 1.5, 0, 0, 3, 3, 2],
  ['23CS3652', 'Cryptography & Network Security Lab', 'CNS Lab', 1.5, 0, 0, 3, 3, 2],
  ['23SS8651', 'Soft Skills', 'Soft Skills', 2, 1, 0, 2, 3, 2],
  ['23AC1601', 'Technical Paper Writing & IPR', 'TPW & IPR', 0, 2, 0, 0, 3, 2],
  // ---- IV year, semester 1 ----
  ['23CS3701', 'Deep Learning', 'DL', 3, 2, 1, 0, 4, 1],
  ['23HS1705', 'Human Resources & Project Management', 'HRPM', 2, 2, 0, 0, 4, 1],
  ['23CS4701B', 'Block Chain Technology - Professional Elective-IV', 'PE-IV BCT', 3, 3, 0, 0, 4, 1],
  ['23CS4702B', 'Generative AI - Professional Elective-V', 'PE-V GenAI', 3, 3, 0, 0, 4, 1],
  ['23ME2701C', 'Product Design and Development - Open Elective-III', 'OE-III PDD', 3, 3, 0, 0, 4, 1],
  ['23ME2702C', 'Total Quality Management - Open Elective-IV', 'OE-IV TQM', 3, 3, 0, 0, 4, 1],
  ['23ME2702D', 'Operations Management - Open Elective-IV', 'OE-IV OM', 3, 3, 0, 0, 4, 1],
  ['23SA8755', 'Sales Force Technologies', 'Salesforce', 2, 0, 1, 2, 4, 1],
  ['23AC1701', 'Constitution of India', 'COI', 0, 2, 0, 0, 4, 1],
];

// Non-credit subjects with 3-hour slots. Which years and semesters they are for is set here:
// each (year, semester) pair gets its own subject, e.g. DSA-3-1 is for III year semester 1.
const NON_CREDIT = [
  { key: 'DSA', title: 'DSA Practice', short: 'DSA Practice', isLaboratory: true },
  { key: 'APLR', title: 'AP & LR', short: 'AP & LR', isLaboratory: false },
];
const NON_CREDIT_TERMS = [[2, 1], [2, 2], [3, 1], [3, 2], [4, 1]];

// Core, PE (Professional Elective), OE (Open Elective) or Lab (lab and practical skill courses)
const typeOf = (title, isLab) => (isLab ? 'LAB' : /professional elective/i.test(title) ? 'PE' : /open elective/i.test(title) ? 'OE' : 'CORE');

const rows = COURSES.map(([code, title, short, credits, L, T, P, year, semester]) => {
  const isLaboratory = L === 0 && P > 0;
  return {
    subjectCode: code, subjectName: title, shortName: short, credits, year, semester,
    department: DEPARTMENT,
    isLaboratory,
    courseType: typeOf(title, isLaboratory),
  };
});
for (const s of NON_CREDIT) {
  for (const [year, semester] of NON_CREDIT_TERMS) {
    rows.push({
      subjectCode: `${s.key}-${year}-${semester}`, subjectName: s.title, shortName: s.short,
      credits: 0, year, semester, department: DEPARTMENT, isLaboratory: s.isLaboratory,
      courseType: s.isLaboratory ? 'LAB' : 'CORE',
    });
  }
}

(async () => {
  const codes = rows.map((r) => r.subjectCode);
  if (new Set(codes).size !== codes.length) throw new Error('A subject code is listed twice in this script.');

  const uri = process.env.MONGO_URI;
  if (!uri) throw new Error('MONGO_URI is not set. Run this from the backend folder, where the .env file is.');
  await mongoose.connect(uri);
  const subjects = mongoose.connection.collection('subjects');

  let added = 0, updated = 0, same = 0;
  for (const r of rows) {
    const old = await subjects.findOne({ subjectCode: r.subjectCode });
    if (!old) {
      added++;
      if (!DRY) await subjects.insertOne({ ...r, isActive: true, createdAt: new Date(), updatedAt: new Date(), __v: 0 });
      continue;
    }
    const changed = Object.keys(r).some((k) => old[k] !== r[k]);
    if (!changed) { same++; continue; }
    updated++;
    if (!DRY) await subjects.updateOne({ _id: old._id }, { $set: { ...r, updatedAt: new Date() } });
  }

  const byType = { CORE: 0, PE: 0, OE: 0, LAB: 0 };
  for (const r of rows) byType[r.courseType]++;
  console.log(`Course types: Core ${byType.CORE}, PE ${byType.PE}, OE ${byType.OE}, Lab ${byType.LAB}.`);
  console.log(`${DRY ? 'DRY RUN - nothing was saved. ' : ''}Subjects: ${added} added, ${updated} updated, ${same} already correct (${rows.length} in total).`);
  await mongoose.disconnect();
})().catch((e) => { console.error('Failed:', e.message); process.exit(1); });
