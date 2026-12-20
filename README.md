# MediConnect

MediConnect is a healthcare appointment-management demonstration with patient, doctor, and administrator workspaces. Its existing HTML/CSS/JavaScript interface now defaults to a self-contained frontend demo so the public website can be explored without a database or API session.

## Technologies

- HTML, CSS, browser-native JavaScript
- `localStorage` for browser-local demo sessions and interactions
- Node.js 22.x, built-in `node:sqlite`, and the existing API for local backend development
- Vercel static assets and serverless API routes

No external database service is required.

## Frontend demo

The interface loads `public/demo.js` before `public/app.js`. In demo mode, the UI calls that local data adapter instead of `/api/*`; it does not depend on SQLite, `SESSION_SECRET`, or the Vercel function. Synthetic sample records are labeled in the interface. Login sessions, bookings, status changes, and added demo doctor profiles are stored in the current browser and survive refresh when browser storage is available.

Use the **Reset demo data** control in the banner to restore the initial sample records. Demo registration is intentionally not enabled; the page explains this and links to the demo sign-in options. Demo login and role checks are frontend-only and are **not secure authentication**. All sample people and records are fictional. Do not enter real personal or medical information.

| Demo role | Email | Password |
| --- | --- | --- |
| Patient | `patient@mediconnect.test` | `PatientDemo123!` |
| Doctor | `doctor@mediconnect.test` | `DoctorDemo123!` |
| Specialist doctor | `specialist@mediconnect.test` | `SpecialistDemo123!` |
| Administrator | `admin@mediconnect.test` | `AdminDemo123!` |

The sign-in page also has one-click demo sign-in buttons.

## Features

- Public home page, doctor profiles, login, and registration information pages
- Patient doctor search/details, appointment booking/cancellation, and history
- Doctor dashboard, assigned appointments, completion/status updates, and rescheduling
- Administrator overview, fictional patient list, doctor profiles, appointments, and reports
- Route-aware dashboards at `/patient/dashboard`, `/doctor/dashboard`, and `/admin/dashboard`
- Browser-local changes and resettable sample data

## Run locally

Install Node.js 22.13 or newer, but below Node.js 25. Open PowerShell in the repository root, then install and build:

```powershell
npm.cmd ci
npm.cmd run build
```

Start the application:

```powershell
npm.cmd start
```

Keep that terminal open while using the app, then visit `http://localhost:3000`. Press `Ctrl+C` in the server terminal to stop it. The website opens in frontend demo mode and does not call the local API. The SQLite backend remains available separately for local API development; it initializes automatically at `data/mediconnect.sqlite` and persists across local server restarts. No `.env` file or external database setup is needed for the frontend demo.

If port 3000 is already in use, the existing MediConnect server may already be running; try opening `http://localhost:3000` before starting another copy. To run a second instance on a different port, set `PORT` in the same PowerShell window before starting:

```powershell
$env:PORT = '3001'
npm.cmd start
```

Then visit `http://localhost:3001`. To clear the override later, run `Remove-Item Env:PORT`.

Run all tests with:

```powershell
npm.cmd test
```

## Deploy to Vercel

1. Import this repository and set its **Root Directory** to the repository root (the directory containing `package.json`, `vercel.json`, and `public/`).
2. Use a supported Node.js version (22.13 through 24.x), install with `npm install` or `npm ci`, and build with `npm run build`.
3. Deploy. The existing Vercel configuration serves `public/index.html` for the home, auth, public information, and role dashboard paths. `/api/*` remains a separate backend route.
4. No `SESSION_SECRET`, SQLite file, database URL, or other environment variable is required to open and use the frontend demo. The demo UI makes no API requests.
5. After deployment, open `/`, `/login`, `/register`, and a role dashboard path directly, then refresh. Use the demo credentials above.

The backend API remains in the project for development and is distinct from this frontend demonstration. Hosted backend data is not persistent because Vercel does not provide durable function filesystem storage. Do not use the hosted API for real healthcare records.

## Limitations

- Demo data and sign-in are local to one browser profile. They do not sync across visitors or devices and can be changed by the browser user.
- Demo registration does not create an account. Use the listed sample accounts.
- Browser storage restrictions may prevent changes from surviving a tab close; the demo banner reports when storage is unavailable.
- Frontend demo authentication is for presentation only. The existing backend has separate authentication and authorization; this demo UI does not call it.
- The hosted website must be redeployed from this source before the changes are available at its public URL.

## Vercel npm cache warning

There is no `cache-dir` setting in this repository's npm configuration. If Vercel reports `npm warn Unknown env config "cache-dir"`, remove `npm_config_cache_dir` or `NPM_CONFIG_CACHE_DIR` manually in **Vercel > Project Settings > Environment Variables**, then redeploy. If a custom npm cache path is genuinely required, the supported variable is `npm_config_cache`.
