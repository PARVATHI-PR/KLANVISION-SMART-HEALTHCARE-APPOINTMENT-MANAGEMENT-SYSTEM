# MediConnect

A responsive healthcare appointment app built with Node.js and browser-native HTML, CSS and JavaScript. The backend stores application data and cookie sessions in Supabase PostgreSQL. Node.js 22 or later is required.

## Supabase setup

1. Create or select a Supabase project and open **Project Settings → Database → Connection string**.
2. Use the **Transaction pooler** URI (port `6543`) for Vercel. Keep the database password private.
3. In Vercel, open **Project → Settings → Environment Variables** and set `DATABASE_URL` to that URI for Production (and Preview if needed). Set `PG_POOL_MAX=1` if you want to pin the serverless pool size; one is the default.
4. Redeploy after adding or changing environment variables.

The app initializes its schema at startup. Database credentials are server-only and must never use a `NEXT_PUBLIC_` or other client-exposed variable name. Do not commit `.env` files.

## Migrate existing SQLite data

The migration imports the local SQLite file at `data/mediconnect.sqlite` (or the file named by `SQLITE_PATH`). It preserves user, patient, doctor, appointment, history and session records, including IDs and password hashes. The source file is read-only and remains unchanged. The import refuses to run if any destination table already contains rows.

Copy `.env.example` to `.env`, put a Supabase **Session pooler** URI (port `5432`) or a direct PostgreSQL URI in `DATABASE_URL`, then run:

```powershell
npm.cmd run migrate:sqlite
```

The local `.env` file is ignored by git. Never paste credentials into source files or commit history.

The migration prints row counts for each imported table. Review those counts before switching the Vercel deployment. Existing valid session tokens are imported too, so active users can keep their session until its existing expiry. If the old serverless SQLite instance is no longer accessible, export its data before it is discarded; separate Vercel `/tmp` instances cannot be recovered through this workspace.

## Run locally

Set `DATABASE_URL` to the Supabase transaction pooler URI in the local ignored `.env` file and start the app:

```powershell
npm.cmd start
```

Open `http://localhost:3000`. The server does not create demo users in PostgreSQL; migrate your existing database or create an initial administrator directly through a controlled database bootstrap process before launch.

Run the focused API behavior tests with `npm.cmd test`.

## Deployment and persistence

Vercel reads the server-only `DATABASE_URL` and uses the shared PostgreSQL database for every serverless instance. Sessions are stored in the `sessions` table, so authentication survives cold starts and instance changes. Local SQLite is used only as the migration source; application API requests do not read it.

The `api/index.js` function entry point forwards API requests to the existing server handler, and `vercel.json` rewrites `/api/*` requests through that shared function. Vercel serves the static files in `public/`; application data continues to use Supabase PostgreSQL rather than an instance-local filesystem.

There is no `cache-dir` setting in this repository's npm or Vercel configuration. If a deployment still reports `npm warn Unknown env config "cache-dir"`, remove the unsupported `npm_config_cache_dir` / `NPM_CONFIG_CACHE_DIR` variable from the Vercel project's environment settings. npm's supported cache setting is `cache` (or `npm_config_cache`), not `cache-dir`.
