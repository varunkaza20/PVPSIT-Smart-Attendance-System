# Testing the app with your ID cards

Test mode uses a **separate database** (your database name + `-test`). Your real data is not changed.

## Start

Stop the app if it is running (Ctrl+C), and keep the MongoDB service running.

```
cd frontend
npm run build
cd ..\backend
npm run build
npm run test-mode
```

Test mode uses four built-in cards (see the table). To scan other cards instead, run `npm run test-mode -- --fresh --ask`. Open http://localhost:5000.
Passwords are the `SEED_ADMIN_PASSWORD` and `SEED_FACULTY_PASSWORD` values in `backend\.env`.

The order you scan in decides what each card does. The window prints the result.

| Card scanned | Set up as |
|---|---|
| 1st (23501A0569) | Normal student, label "Placement" |
| 2nd (23501A0596) | Defaulter (2 of 6 classes), label "Hostel" |
| 3rd (23501A0595) | Student of the other section (S2) |
| 4th (23501A0575) | On the block list |
| 5th onwards | Normal students |

With fewer than 4 cards, skip the rows you have no card for. You can block any card yourself under Students > Block List.
You can also type a sample roll number such as `TEST00A501` to act as one more student.

## A. Scanning (sign in as FAC001)

Take Attendance > A class. Your class for the moment is already chosen (use "Choose a different class" for others) > Start. (There are no classes on Sundays.)

| # | Do this | You should see |
|---|---|---|
| 1 | Scan card 1 | Present |
| 2 | Scan card 1 again at once | "Double-scan prevented" |
| 3 | Wait 5 seconds, scan card 1 | Away |
| 4 | Wait a minute, scan card 1 | Present again, with away time |
| 5 | Scan card 2 | Defaulter pop-up and beep; not marked |
| 6 | Scan card 4 | Block list pop-up and beep; not marked |
| 7 | Scan card 3 | "Student not found in this session roster" |
| 8 | Scan any other barcode (a book) | The same "not found" message |
| 9 | Click in the search box, then scan a card | The scan still counts, and the search box stays empty |
| 10 | Open the same page in a second tab, then scan | Both tabs update |
| 11 | Click the "Placement" and "Hostel" chips | Only those students, with their labels shown |
| 12 | Refresh the page | The session and marks are still there |
| 13 | Leave one card Away, then End Session & Submit | A review list: the away, defaulter and blocked students |
| 14 | Press Cancel, then scan | Scanning works again |
| 15 | End again, choose Present or Absent, Submit & Lock | Session closes |

## B. Custom attendance

| # | Do this | You should see |
|---|---|---|
| 16 | Take Attendance > An event > Type them in: add card 3 (roll and name) and start | Session starts |
| 17 | Scan card 3, then a card that is not in the list | Present; then refused |
| 18 | End the session | It appears in Past Sessions > Events |

## C. After class

| # | Do this | You should see |
|---|---|---|
| 19 | Past Sessions | Today's session and 6 older ones |
| 20 | Click a session row, then download PDF and Excel | Files download |
| 21 | In the open session, change one student and give a reason | New status is saved |
| 22 | Search by card 1's roll number | Only sessions that include it |
| 23 | Reports > Defaulters | Card 2 and a few sample students |
| 24 | In the open session, press Excel or PDF, then choose "Only students with these labels" | Only students with that label |
| 25 | Dashboard | Counts match what you just did |

## D. Admin (sign in as ADMIN001 in a private window)

| # | Do this | You should see |
|---|---|---|
| 26 | Students > Labels: add a new label to card 1 | The faculty screen shows it |
| 27 | Blocked students: remove card 4, then scan it in a new session | It is accepted |
| 28 | Edit card 1's name | The new name appears in new sessions and reports |
| 29 | Settings: change the attendance threshold to 20, scan card 2 in a new session | Accepted (set it back to 75) |
| 30 | Add a faculty member, a subject and a timetable class | The new faculty sees the class |
| 31 | Settings > Move to next semester | III Year moves to IV Year, IV Year graduates |
| 32 | Undo last change | Back to 2026-27, Semester 2 |

## Phone QR (needs a phone and https, or the phone browser on this same computer)

| # | Do this | You should see |
|---|---|---|
| 33 | Open the site, check the first page | Two options: For Faculty, For Students |
| 34 | For Students: type card 1's roll number, Register | "Waiting for approval" |
| 35 | Faculty: Student Phones > Approve | The phone shows a QR by itself |
| 36 | Start a session, scan the phone's QR | The student is Present, log says "phone" |
| 37 | Scan the phone again after 5 seconds | The student is Away, then Present on the next scan |
| 38 | Switch the session to Phone only, scan a card | "Mark present by hand?" and a manual entry if you confirm |
| 39 | Switch to ID card only, scan a phone | The phone code is refused |
| 40 | Send a screenshot of the QR to a friend and scan it later | Refused as already used or expired |
| 41 | Student Phones > Reset | The phone returns to Register |
| 42 | Settings: lock the scan type | Faculty see the choice greyed out |

## Finish

Press Ctrl+C. `npm start` brings back your real data (sign in again).
`npm run test-mode` returns to the test data; add `-- --fresh` to start the test over.

## Elective groups (Professional and Open Electives)

| # | Do this | Expect |
|---|---|---|
| 43 | Admin: Electives > New group. Name `PE1-AI`, year, subject, teacher, paste roll numbers | The group appears with the number of students |
| 44 | Enter a roll number that is not a student of that year | The message names it and nothing is saved |
| 45 | Admin: Timetable > choose `PE1-AI` in the section list > click a period | Subject and teacher are fixed to the group |
| 46 | Faculty: Take Attendance | The class shows as "Elective PE1-AI" |
| 47 | Start it | Only the group's students are listed, whatever their section |
| 48 | After the class, open Reports > Defaulters | Each student's percentage counts the elective together with the section classes |
