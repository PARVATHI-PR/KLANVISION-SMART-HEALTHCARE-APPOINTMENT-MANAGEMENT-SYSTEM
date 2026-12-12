# MediConnect

A responsive healthcare appointment app built with Node.js, SQLite and browser-native HTML/CSS/JavaScript. It has public patient registration, role-based sessions, doctor discovery, transactional appointment booking, appointment status history, and separate patient, doctor and administrator workspaces.

## Run locally

Requires Node.js 22 or later (the built-in `node:sqlite` module is used).

```powershell
npm.cmd start
```

Open `http://localhost:3000`. The first start creates `data/mediconnect.sqlite` and seeds four sample doctors plus an administrator. Demo accounts:

| Role | Email | Password |
| --- | --- | --- |
| Administrator | `admin@mediconnect.test` | `Admin123!` |
| Doctor | `amelia@mediconnect.test` | `Demo1234!` |
| Patient | Register through the app | — |

The administrator can add doctor accounts; their initial password is `Doctor123!`. Change demo credentials before exposing a deployment. Deleting the local SQLite database resets the demo data.

## Deployment

The app is deployed on Vercel: [MediConnect live site](https://klanvision-smart-healthcare-appointment-management-bc6p8edio.vercel.app/).

The server reads `PORT` and stores SQLite at `data/mediconnect.sqlite` on a regular Node host. On Vercel, it uses `/tmp/mediconnect` because the application bundle is read-only. Vercel's temporary filesystem can be discarded between invocations, and concurrent instances do not share it, so account and appointment data on the live deployment may not persist reliably. For persistent production data, connect a hosted database such as PostgreSQL and migrate the schema and queries, or use a persistent-volume Node host with `DATA_DIR` pointed at its mounted disk.

The Vercel deployment is available at the link above. A production setup should configure a persistent PostgreSQL provider, migrate the schema and queries, and set the required host secrets. Multi-instance production use also needs CSRF protections, rate limiting, password-reset flows, audit and retention policies, and operational backups.
