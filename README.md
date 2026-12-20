# MediConnect

MediConnect is a healthcare appointment demonstration app with patient, doctor and administrator accounts. It uses a browser-native HTML/CSS/JavaScript frontend, a Node.js HTTP API, and SQLite for its database. Passwords are hashed with Node.js `scrypt`; local sessions are stored in SQLite and sent in HttpOnly cookies.

## Technologies

- Node.js 22.x (uses the built-in `node:sqlite` module)
- SQLite for local persistent storage
- HTML, CSS and browser-native JavaScript
- Vercel for the hosted demonstration

No external database service is required.

## Install and run locally

Install Node.js 22.x, then from the repository root run:

```powershell
npm.cmd ci
npm.cmd run build
npm.cmd start
```

Open `http://localhost:3000`. The SQLite database is created automatically at `data/mediconnect.sqlite`; tables and sample records are initialized on first start. The database and sessions persist when the local server restarts. No `.env` file or database setup is required.

Run the API tests with:

```powershell
npm.cmd test
```

### Demonstration accounts

| Role | Email | Password |
| --- | --- | --- |
| Administrator | `admin@mediconnect.test` | `AdminDemo123!` |
| Doctor | `doctor@mediconnect.test` | `DoctorDemo123!` |
| Doctor (specialist) | `specialist@mediconnect.test` | `SpecialistDemo123!` |
| Patient | `patient@mediconnect.test` | `PatientDemo123!` |

These are synthetic demonstration accounts, not real user credentials. Seed initialization is idempotent and does not replace existing accounts with matching emails. Do not use the demo application to store real patient information.

## Deploy to Vercel

1. Import the repository into Vercel and select Node.js 22.x.
2. Leave the install command as `npm install`/`npm ci`; set the build command to `npm run build` if Vercel does not detect it automatically.
3. Add a Vercel environment variable named `SESSION_SECRET` for Production and Preview. Generate a strong value locally with:

   ```powershell
   node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"
   ```

   Use the same secret across all Vercel instances for a deployment. Never commit it. The API reads and validates the runtime `SESSION_SECRET` when hosted authentication is used; missing or short values return a safe diagnostic naming the Vercel environment and byte count, never the secret itself.
4. No database URL or external database credentials are required. Deploy the project; `api/index.js` handles the API and `vercel.json` routes `/api/*` to it.
5. After deployment, check `<your-deployment-url>/api/health`. Its `storage` value should be `temporary-per-instance`.

Vercel's filesystem is not persistent. In hosted mode the application uses a SQLite file in the function's temporary directory for demo data, while login sessions use a signed, stateless cookie so they remain verifiable across function instances. Hosted cookies are HttpOnly, Secure, SameSite=Lax, and expire after eight hours. Logout clears the browser's cookie; without shared persistent storage, a copied token cannot be revoked server-side before expiry. Hosted registration is disabled because a newly-created account would not reliably exist on another function instance. Use the preloaded demo accounts instead. Other hosted changes can disappear on cold starts and are not shared reliably between instances. The hosted version is suitable only as an internship demonstration, not production healthcare use. The application displays a notice in hosted mode; do not enter sensitive personal or medical details.

## Known limitations

- Local data is persistent in `data/mediconnect.sqlite`; back up that file if you need to preserve local records.
- Hosted Vercel data is temporary, instance-local and may reset. A successful hosted build does not make the database persistent.
- Hosted sign-in requires `SESSION_SECRET`; registration is unavailable there. Sessions are short-lived and signed rather than stored server-side.
- The hosted site has not been validated from this repository; verify it using the deployment URL after deploying.
- Do not use this demonstration app for real patient data or production healthcare workflows.

## Vercel npm cache warning

There is no `cache-dir` setting in this repository's npm configuration. If Vercel reports `npm warn Unknown env config "cache-dir"`, remove `npm_config_cache_dir` or `NPM_CONFIG_CACHE_DIR` manually in **Vercel > Project Settings > Environment Variables**, then redeploy. If a custom npm cache path is genuinely required, the supported variable is `npm_config_cache`.
