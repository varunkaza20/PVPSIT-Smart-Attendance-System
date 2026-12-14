# How to deploy on a college server

"Deploying" means installing the app on one computer that stays on (the **server**), so that staff can open it from their own computers over the college network.

```
Staff computer (browser)  --->  college network  --->  Server (the app + the database)
```

Nothing has to be installed on staff computers. They only need a browser, and a card scanner where attendance is taken.

Where steps differ, follow **Windows** or **Ubuntu (Linux)**, whichever the server runs.

---

## Part 1: Before you start

### Ask the college IT team

| Question | Why |
|---|---|
| Which computer will be the server, and is it Windows or Ubuntu? | Decides which steps you follow |
| Can I have administrator access to it? | Needed to install software |
| Can it have a **fixed IP address** (for example `192.168.1.50`)? | So the app's address never changes |
| Can port **5000** be opened to staff computers? | So browsers can reach the app |
| Does the server have internet access? | Needed during installation |
| Can staff Wi-Fi and lab computers reach the server? | Some networks block this |
| Can the app be given `https`? | Without it, passwords cross the network unprotected |

A modest machine is enough to start: 4 CPU cores, 8 GB RAM and 50 GB free disk is a comfortable choice.

### Upload your latest code to GitHub

The server downloads the code from GitHub, so GitHub must have your newest changes. On your own computer:

```
cd /d D:\PVPSIT-Smart-Attendance-System
git status
git add .
git commit -m "Prepare for deployment"
git push
```

Passwords (`.env`), backups and student Excel files are deliberately left out of GitHub.

---

## Part 2: Install the software on the server

### Windows

Install, accepting the default choices:

1. **Node.js 24 LTS**: https://nodejs.org
2. **MongoDB Community Server**: https://www.mongodb.com/try/download/community (keep "Install MongoDB as a Service" ticked)
3. **MongoDB Database Tools** (for backups): https://www.mongodb.com/try/download/database-tools
4. **Git**: https://git-scm.com/download/win

### Ubuntu 24.04

```bash
sudo apt-get update
sudo apt-get install -y git curl gnupg

# Node.js 24
curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
sudo apt-get install -y nodejs

# MongoDB 8.0
curl -fsSL https://pgp.mongodb.com/server-8.0.asc | sudo gpg -o /usr/share/keyrings/mongodb-server-8.0.gpg --dearmor
echo "deb [ arch=amd64,arm64 signed-by=/usr/share/keyrings/mongodb-server-8.0.gpg ] https://repo.mongodb.org/apt/ubuntu noble/mongodb-org/8.0 multiverse" | sudo tee /etc/apt/sources.list.d/mongodb-org-8.0.list
sudo apt-get update
sudo apt-get install -y mongodb-org
sudo systemctl enable --now mongod
```

For another Ubuntu version, use MongoDB's own page: https://www.mongodb.com/docs/v8.0/tutorial/install-mongodb-on-ubuntu/

### Set the clock to India time (important)

The app uses the server's clock to decide which classes are "today".

- Windows (Command Prompt as Administrator): `tzutil /s "India Standard Time"`
- Ubuntu: `sudo timedatectl set-timezone Asia/Kolkata`

---

## Part 3: Download and build the app

### Windows

```
mkdir C:\attendance
cd /d C:\attendance
git clone https://github.com/varunkaza20/PVPSIT-Smart-Attendance-System.git
cd PVPSIT-Smart-Attendance-System\frontend
npm ci --legacy-peer-deps
npm run build
cd ..\backend
npm ci
npm run build
```

### Ubuntu

```bash
sudo mkdir -p /opt/attendance && sudo chown $USER /opt/attendance
cd /opt/attendance
git clone https://github.com/varunkaza20/PVPSIT-Smart-Attendance-System.git
cd PVPSIT-Smart-Attendance-System/frontend
npm ci --legacy-peer-deps
npm run build
cd ../backend
npm ci
npm run build
```

---

## Part 4: The settings file

Find the server's IP address (`ipconfig` on Windows, `hostname -I` on Ubuntu). The examples use `192.168.1.50`; use yours.

In the `backend` folder, copy the example file and make a secret:

- Windows: `copy .env.example .env`, then `notepad .env`
- Ubuntu: `cp .env.example .env`, then `nano .env`

```
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Fill in `.env` like this:

```
PORT=5000
NODE_ENV=production
MONGO_URI=mongodb://127.0.0.1:27017/pvpsit-attendance
JWT_SECRET=<paste the long random text here>
JWT_EXPIRY=12h
CORS_ORIGINS=http://192.168.1.50:5000
SEED_ADMIN_PASSWORD=<a strong password>
SEED_FACULTY_PASSWORD=<another strong password>
```

Keep this file private. Create a **new** secret on the server; do not reuse the one from your laptop.

---

## Part 5: Put in the data

Choose **one** option.

### Option A: Move the data you already have

Use this to keep your current students, subjects, timetable, laboratories and attendance.

On your own computer (needs MongoDB Database Tools; use the database name from your `MONGO_URI`):

```
mongodump --db pvpsit-attendance --gzip --archive=attendance.gz
```

Copy `attendance.gz` to the server with a pen drive, then run on the server:

```
mongorestore --drop --gzip --archive=attendance.gz
```

Then delete the copies of `attendance.gz`. It contains student details and passwords in scrambled form.

> On Windows, if `mongodump` is "not recognized", run it from `C:\Program Files\MongoDB\Tools\100\bin`.

After this, sign in with your existing accounts. Change any test passwords.

### Option B: Start empty

> Only on a **new, empty** database. This command deletes all accounts except the two it creates.

In the `backend` folder:

```
node src/scripts/resetUsers.js --apply
```

It creates `ADMIN001` and a sample faculty account `FAC001`. Then remove the two `SEED_...PASSWORD` lines from `.env`.

Sign in after Part 7 and set up in this order:

1. **Settings > Academic Term**: choose the current year and semester, press **Check**, then confirm.
2. **Subject Management**: add subjects.
3. **Faculty Management**: add real faculty, correct the admin's name, and remove the sample `FAC001`.
4. **Students > Upload spreadsheet**: upload each year's Excel file. Columns: `Section`, `Roll_Number`, `Name`.
5. **Timetable Management**: add the weekly classes.

There is no screen yet for adding laboratory rooms. Lab classes can be added without a room. If you need room names, use Option A.

Do **not** use `npm run seed` on the server. It erases data and loads samples.

---

## Part 6: Try it once

In the `backend` folder:

```
npm start
```

On the server's own browser open `http://localhost:5000`. If the sign-in page appears, press `Ctrl + C` and continue.

---

## Part 7: Keep it running all the time

This makes the app start by itself after a restart or power cut, and restart if it stops.

> Run only **one copy** of the app. Do not use "cluster mode" or start a second copy; card scans and live screens depend on there being one.

### Windows (using NSSM)

1. Download NSSM from https://nssm.cc/download and copy `win64\nssm.exe` to `C:\attendance`.
2. In Command Prompt **as Administrator**:

```
mkdir C:\attendance\logs
cd /d C:\attendance
nssm install PVPSITAttendance "C:\Program Files\nodejs\node.exe" dist\server.js
nssm set PVPSITAttendance AppDirectory C:\attendance\PVPSIT-Smart-Attendance-System\backend
nssm set PVPSITAttendance AppStdout C:\attendance\logs\app.log
nssm set PVPSITAttendance AppStderr C:\attendance\logs\app.log
nssm set PVPSITAttendance DependOnService MongoDB
nssm start PVPSITAttendance
```

Also turn off sleep: **Settings > System > Power > Sleep: Never**.

### Ubuntu

Create a limited user for the app and let it read the settings file:

```bash
sudo useradd -r -s /usr/sbin/nologin attendance
cd /opt/attendance/PVPSIT-Smart-Attendance-System/backend
sudo chgrp attendance .env && chmod 640 .env
sudo nano /etc/systemd/system/attendance.service
```

Paste:

```ini
[Unit]
Description=PVPSIT Smart Attendance
After=network.target mongod.service
Requires=mongod.service

[Service]
User=attendance
WorkingDirectory=/opt/attendance/PVPSIT-Smart-Attendance-System/backend
ExecStart=/usr/bin/node dist/server.js
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
```

Then:

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now attendance
systemctl status attendance
```

---

## Part 8: Let other computers in

Open port 5000 only. **Never open port 27017** (the database).

- Windows (PowerShell as Administrator):
  ```
  New-NetFirewallRule -DisplayName "PVPSIT Attendance" -Direction Inbound -Protocol TCP -LocalPort 5000 -Action Allow
  ```
- Ubuntu, if the firewall is on (`sudo ufw status`): `sudo ufw allow 5000/tcp`

From a **different** computer on the college network, open:

```
http://192.168.1.50:5000
```

---

## Part 9: Daily backups

Without backups, one disk failure loses all attendance.

### Windows

Create `C:\attendance\backup.ps1`:

```powershell
$folder = "C:\attendance\backups"
New-Item -ItemType Directory -Force $folder | Out-Null
& "C:\Program Files\MongoDB\Tools\100\bin\mongodump.exe" --db pvpsit-attendance --gzip "--archive=$folder\attendance-$(Get-Date -Format yyyy-MM-dd).gz"
```

Open **Task Scheduler > Create Task**:

- General: "Run whether user is logged on or not"
- Triggers: Daily, 6:00 PM
- Actions: Program `powershell.exe`, arguments `-ExecutionPolicy Bypass -File C:\attendance\backup.ps1`

Right-click the task, choose **Run**, and check that a file appears.

### Ubuntu

```bash
sudo mkdir -p /var/backups/attendance && sudo chmod 700 /var/backups/attendance
sudo crontab -e
```

Add this line:

```
0 18 * * * mongodump --db pvpsit-attendance --gzip --archive=/var/backups/attendance/attendance-$(date +\%F).gz
```

### Also

- Copy backups to a **second** place (another computer or an external drive) every week.
- Take a backup before moving to the next semester.

### Restoring a backup

> This replaces current data with the backup. Stop the app first.

```
mongorestore --drop --gzip --archive=attendance-2026-12-08.gz
```

---

## Part 10: Updating the app later

Do this outside class hours. Take a backup first.

1. Stop the app: `nssm stop PVPSITAttendance` (Windows) or `sudo systemctl stop attendance` (Ubuntu).
2. In the project folder: `git pull`
3. In `frontend`: `npm ci --legacy-peer-deps`, then `npm run build`
4. In `backend`: `npm ci`, then `npm run build`
5. Start the app: `nssm start PVPSITAttendance` or `sudo systemctl start attendance`
6. Ask staff to reload any open page.

---

## If something goes wrong

Look at the log first:

- Windows: `C:\attendance\logs\app.log`
- Ubuntu: `journalctl -u attendance -n 50`

| Problem | Likely reason and fix |
|---|---|
| Works on the server, not from other computers | Firewall (Part 8), or the network blocks it. Ask IT. |
| App will not start, log mentions `JWT_SECRET` | The secret is empty or shorter than 32 characters. |
| `MongoDB connection error` | Database not running: `net start MongoDB` or `sudo systemctl start mongod`. |
| `EADDRINUSE` | A second copy is running. Stop one. |
| "Today's classes" are wrong | Server clock or time zone is wrong (Part 2). |
| Old screens after an update | You skipped a build, or the browser needs a reload. |
| Address stopped working after a restart | The server's IP changed. Ask IT for a fixed one. |

## Checklist before going live

- [ ] Strong admin password; test accounts removed
- [ ] New `JWT_SECRET`, and `NODE_ENV=production`
- [ ] Port 27017 is **not** open to the network
- [ ] Opens from a staff computer
- [ ] A real card scanner marks attendance
- [ ] Starts again by itself after a server restart
- [ ] A backup file has been created, and you have tried restoring it on a spare computer
- [ ] Asked IT about `https`


## Optional: https for student phones

Student phones can only use the phone QR on an https page. Ask the college IT team for a certificate and key file for the server name, then add to `backend/.env`:

```
HTTPS_KEY_FILE=path to the key file
HTTPS_CERT_FILE=path to the certificate file
```

Restart the app and use `https://` addresses. Leave both empty to keep plain http (ID cards still work). Faculty and ID cards do not need this.
