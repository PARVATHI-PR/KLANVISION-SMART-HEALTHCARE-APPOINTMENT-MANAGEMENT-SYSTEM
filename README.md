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

The server reads `PORT` and stores SQLite at `data/mediconnect.sqlite`. For a public deployment, use a persistent-volume Node host (for example, a small Render web service with a mounted disk) so the SQLite database survives restarts and releases. Set the start command to `npm start`, attach a persistent disk mounted at `data`, and use the host's HTTPS endpoint. Do not deploy this SQLite setup to ephemeral serverless functions: local files can be discarded and concurrent instances would not share the database.

This workspace does not contain hosting-provider credentials or a configured production database, so a public URL cannot be provisioned from this project alone. For a hosted production service, configure a persistent PostgreSQL provider and migrate the schema/queries, then set host secrets and run a migration before directing users to it. The current SQLite implementation is appropriate for a single-instance demonstrator; production multi-instance use needs PostgreSQL, CSRF protections, rate limiting, password-reset flows, audit/retention policies, and operational backups.
