# How to run the application

This is for running the app on your own computer (Windows). To put it on the college server, see [how-to-deploy.md](how-to-deploy.md).

The app has three parts:

| Part | What it does | Address |
|---|---|---|
| Database (MongoDB) | Stores students, classes and attendance | port 27017 |
| Backend | The server that does the work | http://localhost:5000 |
| Frontend | The screens you see in the browser | http://localhost:3000 |

Start them in this order: **database, backend, frontend**.

## One-time setup

### 1. Install the tools

- **Node.js 24 LTS** (22 also works): https://nodejs.org
- **MongoDB Community Server**: https://www.mongodb.com/try/download/community
  During installation keep **"Install MongoDB as a Service"** ticked.

Check Node.js in a new Command Prompt:

```
node -v
npm -v
```

> Use **Command Prompt**. If PowerShell says "running scripts is disabled", type `npm.cmd` instead of `npm`.

### 2. Install the project's packages

```
cd /d D:\PVPSIT-Smart-Attendance-System\backend
npm install

cd /d D:\PVPSIT-Smart-Attendance-System\frontend
npm install --legacy-peer-deps
```

The frontend needs `--legacy-peer-deps`. Without it the install stops with an `ERESOLVE` error.

### 3. Create the settings file

Skip this if `backend\.env` already exists.

```
cd /d D:\PVPSIT-Smart-Attendance-System\backend
copy .env.example .env
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
notepad .env
```

In `.env`:

- paste the long random text after `JWT_SECRET=`
- set `SEED_ADMIN_PASSWORD=` and `SEED_FACULTY_PASSWORD=` (8 or more characters)

Never share this file or upload it to GitHub.

### 4. Create the first accounts (only for a new, empty database)

> **Skip this if you can already sign in.** It deletes every account except ADMIN001 and FAC001 and resets their passwords.

The database must be running (see below).

```
cd /d D:\PVPSIT-Smart-Attendance-System\backend
node src/scripts/resetUsers.js --apply
```

This creates `ADMIN001` (admin) and `FAC001` (a sample faculty account) with the passwords from `.env`.

> There is also `npm run seed`, which loads sample data. It **erases students, subjects, accounts and timetable first**. Never run it on real data.

## Sign-in details

The app has **no built-in default password**. The first passwords are the ones you put in `backend\.env` before creating the accounts:

| Account | Sign in with | Password |
|---|---|---|
| Admin | `ADMIN001` | the value of `SEED_ADMIN_PASSWORD` |
| Sample faculty | `FAC001` | the value of `SEED_FACULTY_PASSWORD` |

To see them:

```
cd /d D:\PVPSIT-Smart-Attendance-System\backend
findstr SEED_ .env
```

- If a value was empty or shorter than 8 characters, a random password was made and **printed once** in the window.
- Changing `.env` later does **not** change the password of an account that already exists.
- Faculty added by an admin get the password the admin typed. An admin can set a new one in **Faculty Management**.

### Forgot the admin password?

This changes only the password of `ADMIN001`. Replace `NewPassword123` with your own (8 or more characters):

```
cd /d D:\PVPSIT-Smart-Attendance-System\backend
node -e "require('dotenv').config();const m=require('mongoose'),b=require('bcrypt');(async()=>{const p=process.argv[1];if(!p||p.length<8)return console.log('Use 8 or more characters');await m.connect(process.env.MONGO_URI);const r=await m.connection.db.collection('users').updateOne({employeeId:'ADMIN001'},{$set:{password:await b.hash(p,10)}});console.log(r.matchedCount?'Password changed':'ADMIN001 not found');await m.disconnect()})()" "NewPassword123"
```

## Every time you want to run the app

### 1. Start the database

MongoDB normally starts by itself with Windows. To check, open Command Prompt **as Administrator**:

```
sc query MongoDB
```

If it does not say `RUNNING`:

```
net start MongoDB
```

### 2. Start the backend

In a new Command Prompt:

```
cd /d D:\PVPSIT-Smart-Attendance-System\backend
npm run dev
```

Wait for `MongoDB connected successfully`. Leave the window open.

### 3. Start the frontend

In a second Command Prompt:

```
cd /d D:\PVPSIT-Smart-Attendance-System\frontend
npm run dev
```

Open **http://localhost:3000** and sign in.

To stop, press `Ctrl + C` in each window.

## Run it the way the server will (one window)

Here the backend also serves the screens, so only one program runs.

```
cd /d D:\PVPSIT-Smart-Attendance-System\frontend
npm run build

cd /d D:\PVPSIT-Smart-Attendance-System\backend
npm run build
npm start
```

Open **http://localhost:5000**. After changing any code, build again and restart.

## Common problems

| What you see | What to do |
|---|---|
| `MongoDB connection error` or `ECONNREFUSED 127.0.0.1:27017` | The database is not running. Do step 1. |
| `EADDRINUSE ... 5000` | The backend is already running in another window. Close it. |
| `ERESOLVE` while installing the frontend | Use `npm install --legacy-peer-deps`. |
| `JWT_SECRET is missing or weak` | Put the long random text in `backend\.env`. |
| Everyone is signed out after each restart | Same fix as above. |
| No classes under "Take Attendance > A class" | The timetable has no class for you today in the current term. |
