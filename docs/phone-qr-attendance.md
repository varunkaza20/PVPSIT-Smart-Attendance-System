# Phone QR Attendance

> **Status: built.** Section 16 at the end says how it works in the app and which choices were made. Sections 1 to 15 are the original design.


**Status:** Planned, not built yet.

## 1. The problem

Today the system only knows that a roll number was entered. A friend can scan your ID card, or type your roll number, and you are marked present.

## 2. The idea in short

Each student's own phone replaces the ID card. The phone shows a QR code that only that phone can create. The student holds it to the class scanner while the faculty watches.

Three things protect it:

| Protection | What it proves |
|---|---|
| A private key stored on the student's phone | Which student's phone made the code |
| A stamp from the server, changed every 10 minutes | The code was made recently |
| The faculty watching the scan | The right person is holding the phone |

## 3. Words used here

- **Private key:** a secret created on the phone. It never leaves the phone.
- **Public key:** its partner, saved on the server. It can check codes but cannot create them.
- **Signature:** a proof made with the private key. Changing even one letter of the signed text makes it fail.
- **Stamp:** a random value the server creates every 10 minutes and sends to connected phones.

## 4. Registration (once per student)

Done in class, with the faculty present.

1. The student joins college Wi-Fi and opens the student page.
2. The student taps **Add to Home Screen**, then opens the page from that icon. This must come before registering, because iPhones store data separately for Safari and the home screen icon.
3. The student enters their roll number and taps **Register**.
4. The phone creates the private and public keys. Only the public key is sent to the server.
5. The faculty sees the request, checks the student's face against the ID card, and approves it.

Rules:

- One approved phone per student.
- A new request never replaces an approved phone. The faculty or admin must reset it first.
- A new phone or cleared browser data means registering again.

## 5. Taking attendance

1. The faculty starts the session as usual.
2. The student opens the student page on college Wi-Fi.
3. The phone connects, and the server sends it the current stamp.
4. The phone signs the roll number and stamp, and shows the result as a QR code.
5. The student holds the phone to the class scanner.
6. The server checks the code.
7. The student's name appears on the faculty screen, and the faculty confirms it is that person.

**Leaving and returning** work as they do now: the student scans again. Away time is tracked the same way.

The phone redraws the QR every 5 seconds. This needs no request to the server, and gives a new code for each scan.

## 6. About the stamp

- The server creates a new stamp every **10 minutes** and sends it to all connected phones.
- A phone gets the current stamp as soon as it connects.
- The previous stamp is accepted for 30 more seconds, for a scan made just as it changes.
- All students get the same stamp. Their QR codes differ because their keys differ.
- The interval should be a setting, so it can be shortened later without code changes.

## 7. What the server checks

| Check | If it fails |
|---|---|
| The roll number has an approved phone | "Phone not registered" |
| The signature matches that phone's public key | "Invalid code" |
| The stamp is current | "Code expired, reopen the page" |
| This exact code has not been used before | "Code already used" |
| The session is active and the student is on its class list | Same message as today |
| The student is not on the block list and not a defaulter | Same behaviour as today |

## 8. What the faculty must watch

This part matters, because a screenshot of a QR stays valid for up to about 10 minutes. A student on campus could send one to a friend.

For each scan:

- **The face matches the name** shown on the screen.
- **The phone shows the live page,** not a photo or screenshot. The page shows a clock with moving seconds, using server time. A frozen or wrong clock means it is not live.
- **It is not a video call** or a screen recording.
- **One student, one scan.** Nobody scans with two phones.

## 9. When a student cannot use a phone

For a dead battery, no phone or no Wi-Fi:

1. The faculty scans the ID card or types the roll number.
2. The screen asks the faculty to confirm the student is present.
3. The entry is recorded as **manual**.

While students are still registering, cards work as today. A setting, **Require phone QR**, is switched on once registration is complete.

## 10. What this does not stop

| Possible cheating | What catches it |
|---|---|
| Screenshot sent to a friend within 10 minutes | Faculty checking the face and live clock |
| Phone left with a friend | Faculty checking the face |
| Live video call | Faculty watching |

An occasional headcount against the present count is a useful backup. If the faculty cannot watch every scan, shorten the stamp interval to about 10 seconds.

## 11. What is needed

- **College Wi-Fi only:** the server runs inside the college network and is not opened to the internet.
- **HTTPS:** phones cannot create the keys on a plain `http://` page. Ask IT for a subdomain and a certificate.
- **A fixed server address** that student and faculty Wi-Fi can reach.
- **A scanner that reads QR codes from a phone screen** (a 2D scanner), set to press Enter after each scan.
- **A smartphone** for each student, with the manual route for those without one.

## 12. Technical design

### QR content

```
PVQ1.<rollNumber>.<stamp>.<signature>
```

The signature covers `PVQ1.<rollNumber>.<stamp>`. Algorithm: ECDSA, P-256, SHA-256. The signature is written in base64url.

### Server verification

```ts
const ok = crypto.verify(
  'sha256',
  Buffer.from(`PVQ1.${roll}.${stamp}`),
  { key: crypto.createPublicKey({ key: publicJwk, format: 'jwk' }), dsaEncoding: 'ieee-p1363' },
  Buffer.from(signature, 'base64url')
);
```

To block reuse, remember the roll number, stamp and first half of the signature until the stamp expires. Keeping this in memory is enough for one server, because a restart also creates a new stamp.

### New database record: `StudentDevice`

| Field | Meaning |
|---|---|
| `rollNumber` | The student |
| `publicKey` | Used to check signatures |
| `status` | `PENDING`, `APPROVED` or `REVOKED` |
| `approvedBy`, `approvedAt` | Who approved it, and when |

### New endpoints

| Endpoint | Used by |
|---|---|
| `POST /api/student/register` | Student phone |
| `GET /api/student/status` | Student phone, while waiting for approval |
| `GET /api/faculty/devices` | Faculty, to see requests |
| `POST /api/faculty/devices/:id/approve` | Faculty |
| `DELETE /api/faculty/devices/:id` | Faculty or admin, to reset a phone |

The stamp is sent over Socket.IO, so it does not count against the API request limit.

### New frontend

- A `/student` route with three screens: register, waiting for approval, QR code.
- A faculty screen to approve and reset phones.
- Libraries: `qrcode` and `idb-keyval`.
- A web app manifest, for the home screen icon.

### Changes to existing code

1. **`ScannerInput.tsx`** would break QR codes as it is now. It turns input into capitals and submits as soon as 10 characters arrive. Text starting with `PVQ1.` must keep its letter case and wait for Enter.
2. **Scan endpoint:** if the input starts with `PVQ1.`, verify it, take out the roll number, then run the existing scan logic.
3. **`socket.ts`:** any device can currently join a session's live updates by sending its ID. With students on the same server, require faculty login for this.
4. **Rate limit:** registration requests from many phones may share one network address. Check the limit of 1000 requests per 15 minutes before a whole class registers.

## 13. Build order

1. Get HTTPS and a server address from IT, and test the scanner with a QR on a phone.
2. Student page: register and show the QR.
3. Faculty approval and reset.
4. Server verification and the scanner input changes.
5. Manual entry confirmation and the **Require phone QR** setting.
6. Pilot with one section for a week, then roll out.

## 14. Test checklist

- [ ] A registered student is marked present.
- [ ] Leaving and returning are recorded correctly.
- [ ] An expired code is refused.
- [ ] A used code is refused.
- [ ] An edited roll number is refused.
- [ ] An unapproved or reset phone is refused.
- [ ] A second phone cannot replace an approved one without a reset.
- [ ] Block list and defaulter rules still apply.
- [ ] The student page cannot be reached from mobile data.
- [ ] Manual entries are marked as manual.

## 15. Still to decide

- Do custom sessions (workshops, training) use phone QR, or stay with cards? This plan covers regular classes first.
- Who can reset a phone: any faculty member, or only the admin?


## 16. How it works in the app (as built)

### Who does what
- **Landing page** (`/`): "For Faculty" goes to the login, "For Students" goes to `/student`.
- **Student** opens `/student` on their phone, types their roll number, taps Register. The phone makes its key and waits.
- **Faculty** open **Student Phones** in the menu, check the student in front of them, and press **Approve**. The student's phone switches to the QR by itself.
- **Reset**: any faculty member or admin can press Reset on an approved phone. The student can then register a new phone. Reject does the same for a request that is still waiting.

### Scan types for a session
Each session accepts one of three things. Faculty choose when starting (regular and custom sessions) and can change it live on the scan screen.

| Type | Accepts | A refused scan |
|---|---|---|
| ID card | ID cards and typed roll numbers | A phone code is refused |
| Card or phone (starting choice) | Both | None |
| Phone only | Phone codes | A card asks the faculty "Mark present by hand?" |

Marking by hand is one click, and is saved as a **manual** entry (the raw scan log shows how each scan was made: card, phone or manual).
The admin sets the starting choice in **Settings** and can tick "Faculty cannot change it", which fixes the choice for everyone.

### How "Away" works with phones
Nothing changes. The first scan of a student is IN, the next is OUT (Away), the next is IN again, with the 5 second wait between scans. A phone makes a new code every 5 seconds, so scanning twice to leave and return just works. Away minutes are added up on return. When the session ends, students still Away go to the review list. Defaulters and the block list are checked for phones exactly as for cards.

### Code lifetime
Admin Settings > "Phone code lifetime (minutes)", 1 to 60, default 10. The previous stamp is still accepted for 30 more seconds.

### Phones need a secure page
A phone only makes its key on an `https` page (or `localhost`). If the page is opened over plain `http` from another computer, the student page says so. To serve https, put a certificate and key in `backend/.env`:

```
HTTPS_KEY_FILE=C:\certs\server.key
HTTPS_CERT_FILE=C:\certs\server.crt
```

Restart the server and open `https://<server address>:5000`. A certificate from the college IT team is best. A self-signed one works, but each phone must accept the warning once.

### Choices taken where the design left a question open
- Starting scan type: **Card or phone**, admin can change it and lock it.
- Faculty can change the type during a session unless it is locked.
- Marking by hand needs one confirmation click, no typed reason.
- Faculty and admin can both reset or reject phones.
- Custom sessions support the three types too.
- The server remembers used codes in memory only; a restart forgets them, which is safe because codes expire.
