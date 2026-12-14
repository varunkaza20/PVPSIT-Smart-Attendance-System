/**
 * Try every feature with a few real ID cards, without touching your real data.
 *
 *   npm run test-mode              set up (first time) and start the app on the TEST database
 *   npm run test-mode -- --fresh   throw the test data away and set it up again
 *   npm run test-mode -- --fresh --ask   same, but scan other cards instead of the built-in ones
 *
 * The test database is your database name plus "-test". The real one is only read, to copy the
 * names that belong to the cards you scan. Build the frontend and backend first (npm run build).
 */
const path = require('path');
const fs = require('fs');
const net = require('net');
const crypto = require('crypto');
const readline = require('readline');

const BACKEND = path.join(__dirname, '../..');
require('dotenv').config({ path: path.join(BACKEND, '.env') });

const fail = (message) => { console.error(`\n${message}\n`); process.exit(1); };

for (const file of ['dist/server.js', 'dist/models/Student.js', '../frontend/dist/index.html']) {
  if (!fs.existsSync(path.join(BACKEND, file))) {
    fail('The app is not built yet. Run "npm run build" in the frontend folder and then in the backend folder.');
  }
}

const mongoose = require('mongoose');
const bcrypt = require('bcrypt');
const model = (name) => require(path.join(BACKEND, 'dist/models', name))[name];

/** The same server and options as MONGO_URI, with "-test" added to the database name. */
const toTestUri = (uri) => {
  const parts = /^(mongodb(?:\+srv)?:\/\/[^/?]+)(?:\/([^?]*))?(\?.*)?$/.exec(uri);
  if (!parts) fail('MONGO_URI in backend/.env could not be understood.');
  const [, server, name, query] = parts;
  const realName = name || 'pvpsit-attendance';
  if (realName.endsWith('-test')) fail('MONGO_URI already points at a test database. Point it at your real one.');
  let options = query || '';
  // A username in the address is checked against the database named in it, so keep checking there
  if (server.includes('@') && !/authSource=/i.test(options)) options += `${options ? '&' : '?'}authSource=${name || 'admin'}`;
  return { testUri: `${server}/${realName}-test${options}`, testName: `${realName}-test`, realName };
};

const realUri = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/pvpsit-attendance';
const { testUri, testName, realName } = toTestUri(realUri);
const PORT = Number(process.env.PORT) || 5000;

const portIsFree = () => new Promise((resolve) => {
  const probe = net.createServer()
    .once('error', () => resolve(false))
    .once('listening', () => probe.close(() => resolve(true)))
    .listen(PORT);
});

let lines;
let input;
const ask = async (question) => {
  process.stdout.write(question);
  const next = await lines.next();
  return next.done ? '' : next.value.trim();
};

// The cards used for testing. 1 is a normal student, 2 a defaulter, 3 is in the other section, 4 is blocked.
// To scan other cards instead, run: npm run test-mode -- --fresh --ask
const DEFAULT_CARDS = ['23501A0569', '23501A0596', '23501A0595', '23501A0575'];

const readCards = async () => {
  if (!process.argv.includes('--ask')) {
    console.log(`\nUsing the built-in test cards: ${DEFAULT_CARDS.join(', ')}`);
    return DEFAULT_CARDS;
  }
  console.log('\nScan your ID cards one by one, with this window selected.');
  console.log('If a scan does not move to a new line by itself, press Enter after it.');
  console.log('When all cards are in, press Enter on an empty line.\n');
  const cards = [];
  for (;;) {
    const raw = await ask(`Card ${cards.length + 1}: `);
    if (!raw) {
      if (cards.length) return cards;
      fail('No cards were scanned, so nothing was changed.');
    }
    const roll = raw.toUpperCase();
    if (!/^[A-Z0-9-]{3,40}$/.test(roll)) console.log(`   "${raw}" does not look like a roll number. Scan it again.`);
    else if (cards.includes(roll)) console.log('   Already scanned.');
    else {
      cards.push(roll);
      console.log(`   read as ${roll}${roll.length === 10 ? '' : `  (${roll.length} characters - compare with what is printed on the card)`}`);
    }
  }
};

/** Names for those roll numbers from the real database. Reads only. */
const realNames = async (cards) => {
  const connection = await mongoose.createConnection(realUri, { serverSelectionTimeoutMS: 8000, autoIndex: false, autoCreate: false }).asPromise();
  const found = await connection.db.collection('students')
    .find({ rollNumber: { $in: cards } }, { projection: { _id: 0, rollNumber: 1, firstName: 1, lastName: 1 } })
    .toArray();
  await connection.close();
  return new Map(found.map((s) => [s.rollNumber, s]));
};

/** The last `count` working days before today, oldest first. */
const pastClassDays = (count) => {
  const days = [];
  const day = new Date();
  while (days.length < count) {
    day.setDate(day.getDate() - 1);
    if (day.getDay() !== 0) days.unshift(new Date(day));
  }
  return days;
};

const createData = async (cards, password) => {
  const names = await realNames(cards);
  if (!mongoose.connection.db.databaseName.endsWith('-test')) fail('Refusing to clear a database that is not a test database.');
  await mongoose.connection.db.dropDatabase();

  const [User, Student, Subject, Timetable, Settings, AttendanceSession, BlockedStudent] =
    ['User', 'Student', 'Subject', 'Timetable', 'Settings', 'AttendanceSession', 'BlockedStudent'].map(model);
  await Promise.all([User, Student, Subject, Timetable, Settings, AttendanceSession, BlockedStudent].map((m) => m.init()));

  const term = { academicYear: '2026-27', semester: 2 };
  await Settings.create({ currentAcademicYear: term.academicYear, currentSemester: term.semester, enableScannerSound: true });

  const person = { department: 'CSE', phone: '9000000000' };
  await User.create({ ...person, employeeId: 'ADMIN001', firstName: 'TEST', lastName: 'Admin', email: 'admin@test.local', role: 'ADMIN', designation: 'Administrator', password: await bcrypt.hash(password.admin, 10) });
  const faculty = await User.create({ ...person, employeeId: 'FAC001', firstName: 'TEST', lastName: 'Faculty', email: 'faculty@test.local', role: 'FACULTY', designation: 'Assistant Professor', password: await bcrypt.hash(password.faculty, 10) });

  // What each card is set up to show, in the order they were scanned
  const roles = ['NORMAL', 'DEFAULTER', 'OTHER_SECTION', 'BLOCKED'];
  const student = (rollNumber, firstName, lastName, section, labels) => ({
    rollNumber, firstName, lastName, section, labels, year: 4, semester: term.semester,
    department: 'CSE', regulation: 'R23', admissionYear: 2023
  });
  const cardStudents = cards.map((roll, i) => {
    const real = names.get(roll);
    const labels = i === 0 ? ['Placement'] : i === 1 ? ['Hostel'] : [];
    return student(roll, real?.firstName || 'Card', real ? real.lastName || '' : `Holder ${i + 1}`,
      roles[i] === 'OTHER_SECTION' ? 'S2' : 'S1', labels);
  });
  const fillers = (section, prefix, howMany, labelsFor) => Array.from({ length: howMany }, (_, i) =>
    student(`${prefix}${String(i + 1).padStart(2, '0')}`, 'Sample', `Student ${section}-${i + 1}`, section, labelsFor(i)));
  const created = [];
  for (const data of [
    ...cardStudents,
    ...fillers('S1', 'TEST00A5', 8, (i) => (i === 0 ? ['Placement', 'Hostel'] : i < 3 ? ['Placement'] : i < 5 ? ['Hostel'] : [])),
    ...fillers('S2', 'TEST00B5', 5, () => []),
    // A III Year class, so that "Move to next semester" shows a promotion as well as a graduation
    ...fillers('S1', 'TEST00C5', 4, () => []).map((s, i) => ({ ...s, year: 3, lastName: `Student III-${i + 1}`, admissionYear: 2024 }))
  ]) created.push(await Student.create(data));

  const subjects = [];
  for (const [code, name, short] of [['TEST401', 'Cloud Computing (test)', 'CC'], ['TEST402', 'Machine Learning (test)', 'ML']]) {
    subjects.push(await Subject.create({ subjectCode: code, subjectName: name, shortName: short, year: 4, semester: term.semester, department: 'CSE', credits: 3 }));
  }

  // One class of each kind every working day, open all day so it can be started at any time
  const slots = [];
  for (let dayOfWeek = 1; dayOfWeek <= 6; dayOfWeek++) {
    for (const [section, subject] of [['S1', subjects[0]], ['S1', subjects[1]], ['S2', subjects[0]]]) {
      slots.push(await Timetable.create({ ...term, year: 4, section, facultyId: faculty._id, subjectId: subject._id, dayOfWeek, startTime: '00:00', endTime: '23:59', duration: 720 }));
    }
  }

  // Six finished S1 classes: enough (5) for the defaulter rule to apply
  const classList = created.filter((s) => s.year === 4 && s.section === 'S1');
  const days = pastClassDays(6);
  for (let n = 0; n < days.length; n++) {
    const start = new Date(days[n]);
    start.setHours(9, 0, 0, 0);
    const end = new Date(start.getTime() + 50 * 60000);
    const attendance = classList.map((s, i) => {
      const cardIndex = cards.indexOf(s.rollNumber);
      let present;
      if (cardIndex >= 0) present = roles[cardIndex] === 'DEFAULTER' ? n < 2 : true; // 2 of 6 = 33%
      else present = s.rollNumber.endsWith('08') ? n < 3 : (n + i) % 7 !== 0;
      return { studentId: s._id, rollNumber: s.rollNumber, studentName: s.fullName, status: present ? 'PRESENT' : 'ABSENT', scans: present ? [{ action: 'IN', timestamp: start }] : [] };
    });
    const dateOnly = `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}-${String(start.getDate()).padStart(2, '0')}`;
    await AttendanceSession.create({
      ...term, sessionCode: `REG-${new Date().getFullYear()}-${String(n + 1).padStart(6, '0')}`, facultyId: faculty._id,
      subjectId: subjects[n % 2]._id, timetableId: slots[0]._id, year: 4, section: 'S1', sessionDate: new Date(dateOnly),
      startTime: start, endTime: end, totalStudents: attendance.length, sessionStatus: 'COMPLETED', attendance
    });
  }

  const blocked = cards[roles.indexOf('BLOCKED')];
  if (blocked) await BlockedStudent.create({ rollNumber: blocked, reason: 'Test: ID card reported misused' });
};

const describeCards = async () => {
  const Student = model('Student');
  const BlockedStudent = model('BlockedStudent');
  const AttendanceSession = model('AttendanceSession');
  const real = await Student.find({ rollNumber: { $not: /^TEST00/ } }).sort({ createdAt: 1 }).lean();
  const blocked = new Set((await BlockedStudent.find().lean()).map((b) => b.rollNumber));
  console.log('\nYour cards in the test data:');
  for (const s of real) {
    const sessions = await AttendanceSession.find({ 'attendance.rollNumber': s.rollNumber, sessionStatus: 'COMPLETED' }).lean();
    const marks = sessions.map((x) => x.attendance.find((a) => a.rollNumber === s.rollNumber));
    const present = marks.filter((a) => (a.finalDecision || a.status) === 'PRESENT').length;
    const note = blocked.has(s.rollNumber) ? 'on the BLOCK LIST'
      : s.section !== 'S1' ? 'belongs to the OTHER section (S2)'
        : marks.length >= 5 && present / marks.length < 0.75 ? `DEFAULTER (${present} of ${marks.length} classes)`
          : 'normal student';
    console.log(`  ${s.rollNumber.padEnd(14)} ${String(s.fullName).padEnd(28)} ${s.section}  ${note}`);
  }
};

(async () => {
  if (!(await portIsFree())) fail(`Port ${PORT} is in use. Stop the app that is already running (Ctrl+C in its window), then try again.`);

  input = readline.createInterface({ input: process.stdin, terminal: false });
  lines = input[Symbol.asyncIterator]();

  await mongoose.connect(testUri, { serverSelectionTimeoutMS: 8000 })
    .catch((err) => fail(`MongoDB is not reachable. Is the MongoDB service running?\n(${err.message})`));
  console.log(`\nTEST database: ${testName}   (your real database "${realName}" is not changed)`);

  const password = {};
  const generated = [];
  for (const [key, name] of [['admin', 'SEED_ADMIN_PASSWORD'], ['faculty', 'SEED_FACULTY_PASSWORD']]) {
    const value = process.env[name];
    if (value && value.length >= 8) password[key] = value;
    else { password[key] = crypto.randomBytes(9).toString('base64url'); generated.push(key); }
  }

  const exists = (await model('User').countDocuments()) > 0;
  let keep = exists && !process.argv.includes('--fresh');
  if (keep) keep = !/^n/i.test(await ask('Keep the test data from last time? [Y/n] '));
  if (!keep) {
    await createData(await readCards(), password);
    console.log('\nTest data created.');
  } else if (generated.length) {
    // A random password was shown only once, so give the kept accounts new ones
    for (const key of generated) {
      await model('User').updateOne({ employeeId: key === 'admin' ? 'ADMIN001' : 'FAC001' }, { password: await bcrypt.hash(password[key], 10) });
    }
  }
  await describeCards();

  console.log('\nSign in with:');
  for (const [key, id, name] of [['admin', 'ADMIN001', 'SEED_ADMIN_PASSWORD'], ['faculty', 'FAC001', 'SEED_FACULTY_PASSWORD']]) {
    console.log(`  ${id}  password: ${generated.includes(key) ? password[key] : `the ${name} value in backend/.env`}`);
  }
  console.log(`\nStarting the app: open http://localhost:${PORT}   (Ctrl+C to stop)\n`);

  input.close();
  await mongoose.disconnect();

  // Only this process sees these changes; backend/.env stays as it is
  process.env.MONGO_URI = testUri;
  // Sign-ins from the real app are not valid here, and the other way round
  if (process.env.JWT_SECRET) process.env.JWT_SECRET = `${process.env.JWT_SECRET}-test-mode`;
  process.chdir(BACKEND);
  // The models loaded above belong to this mongoose; the server needs to register its own
  for (const name of Object.keys(mongoose.models)) mongoose.deleteModel(name);
  for (const key of Object.keys(require.cache)) {
    if (key.startsWith(path.join(BACKEND, 'dist') + path.sep)) delete require.cache[key];
  }
  require(path.join(BACKEND, 'dist/server.js'));
})().catch((err) => fail(`Test mode could not start: ${err.message}`));
