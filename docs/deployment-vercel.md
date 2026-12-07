# Deploying to Vercel

UDYAM deploys as **one Vercel project** from the repository root:

| Path | Served by |
|---|---|
| `/`, `/login`, `/dashboard`, … | React SPA, built from `Frontend/` into `Frontend/dist` (static, cached) |
| `/api/*` | One Node serverless function (`api/index.js`) running the compiled NestJS API from `Backend/dist` |

Everything is on the same domain, so the httpOnly session cookie works without CORS or third-party cookies. The configuration lives in `vercel.json`: install and build commands, the function (30 s max duration, extra files included), SPA rewrites and security headers.

## 1. Before the first deploy

1. **MongoDB Atlas › Network Access:** Vercel functions use changing IP addresses, so allow `0.0.0.0/0`. The database user's password still protects the cluster. Use a strong password; rotating it is recommended.
2. **Database:** `MONGODB_URI` must point at the `udyam` database (`…mongodb.net/udyam?appName=…`), never at another project's database. The schema is migrated automatically on cold start. Seed the demo data once from your machine with `npm run seed`. The seed refuses to run when `NODE_ENV=production`.
3. **Gmail:** `GMAIL_USER` plus a Google App Password in `GMAIL_PASS`.

## 2. Create and link the project

```bash
npx vercel link
```

Choose "link to a new project" and keep the repository root as the project root. Alternatively, import the Git repository in the Vercel dashboard with **Root Directory = repository root** and **Framework = Other**; `vercel.json` provides the commands.

## 3. Environment variables

```bash
bash scripts/vercel-env.sh production
```

This pushes the variables below from `Backend/.env`:

| Variable | Value |
|---|---|
| `MONGODB_URI` | Atlas URI ending in `/udyam` |
| `JWT_SECRET` | Generated (32+ random characters) if the local one is a placeholder. **Required:** the API returns 503 without it |
| `GMAIL_USER`, `GMAIL_PASS`, `MAIL_FROM` | Gmail SMTP for sign-in codes and notifications |
| `ADMIN_EMAIL`, `ADMIN_NAME` | First administrator, ensured at start-up |
| `PREVIEW_LOGIN=true`, `PREVIEW_LOGIN_ALLOW_PRODUCTION=true`, `PREVIEW_LOGIN_DOMAIN=udyam.test` | Keeps the one-click demo logins on the deployed site, limited to the synthetic `@udyam.test` accounts |
| `MIGRATE_ON_START=true` | Applies pending schema migrations on cold start |

**Optional variables**
- `APP_URL`: defaults to the Vercel production URL; used in email links.
- `SESSION_DAYS`, `OTP_*` limits.
- `API_DOCS=false` to hide `/api/docs`.

`NODE_ENV=production` is set by Vercel, which also enables secure cookies and the production configuration checks.

## 4. Deploy

```bash
npx vercel --prod
```

**Smoke test after deploying:**
- `https://<your-app>.vercel.app/api/health` returns `{"status":"ok","database":"mongodb","mail":"smtp"}`.
- Open the site, sign in with a preview login, and check the dashboard.
- Sign in with a real email to receive a code from Gmail.

## Preview logins on the live site

- **Enabled by:** both `PREVIEW_LOGIN=true` **and** `PREVIEW_LOGIN_ALLOW_PRODUCTION=true`. Production deliberately needs the second switch.
- **Accounts:** only the `PREVIEW_LOGIN_DOMAIN` (`@udyam.test`) demo accounts. Real accounts always need the email code.
- **Logging:** the function logs a warning on every cold start while preview logins are on.
- **Demo addresses:** they can't receive email. If someone types one on the live site, they're told to use the preview logins.
- **Before real users join:** remove `PREVIEW_LOGIN_ALLOW_PRODUCTION` in Vercel and redeploy.

## Verified locally (7 Dec 2026)

- The function bundle was traced with `@vercel/nft`, the tracer Vercel uses: 28 MB, no warnings.
- The bundle was run in isolation with `NODE_ENV=production`, no `.env` file and the Atlas URI:
  - The cold start took about 1.7 s.
  - Health, briefs, preview logins (on, limited to demo accounts), the `Secure` httpOnly cookie, the authenticated dashboard, HSTS and nosniff headers, and `/api/docs` with its assets all worked.
  - A weak `JWT_SECRET` gave a clean 503 plus a log line.
- Both apps install with `npm ci` from their lockfiles, and the root build succeeds.
- **Not yet done:** an actual deploy on Vercel's infrastructure, which needs your Vercel account.

## Serverless notes

- **Rate limits** (OTP and public endpoints) are counted per function instance, so they are softer than on a single server. For strict limits at scale, add a shared store such as Redis or Upstash.
- **Database connection:** the Nest app and its MongoDB connection are cached while an instance is warm. Cold starts re-check migrations (one quick query).
- **Backups:** there is no local disk. Use Atlas backups or `npm run backup` from a trusted machine.
