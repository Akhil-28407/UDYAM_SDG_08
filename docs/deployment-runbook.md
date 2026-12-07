# Deployment and operations runbook

## Local development

Requires Node 20+ and MongoDB 7+. On macOS: `brew services start mongodb-community`.

```bash
cd Backend && npm install && cp .env.example .env && npm run seed && npm run dev
```

```bash
cd Frontend && npm install && npm run dev
```

**Fresh-setup check** (blueprint acceptance: "a new developer can initialise the database, run tests and start the app"):

```bash
cd Backend && npm run migrate && npm test && npm run test:e2e
```

## Docker (demo)

```bash
JWT_SECRET=$(openssl rand -hex 32) docker compose up --build
```

- Opens on http://localhost:8080.
- Starts MongoDB, the API (migrations run on start) and nginx serving the web app with `/api` proxied.
- Preview logins are off. Set `SMTP_*` variables to send real sign-in codes.
- These files are written but untested, because Docker wasn't available on the machine used for the test run.

## Production checklist

| Item | Requirement |
|---|---|
| Host | Institution-approved host with HTTPS; private network access to MongoDB (auth enabled) |
| Secrets | Strong `JWT_SECRET` (the API refuses to start in production otherwise), SMTP credentials, and a `MONGODB_URI` with credentials, all in environment variables and never committed |
| Flags | `NODE_ENV=production` (secure cookies, preview logins impossible), `TRUST_PROXY=true` behind a proxy, `PREVIEW_LOGIN` unset |
| Migrations | `npm run migrate` in the release pipeline; `MIGRATE_ON_START` may then be `false` |
| Admin | `ADMIN_EMAIL` becomes the first administrator at start-up |
| Smoke test | Health check (`/api/health`), sign-in, the brief → review → portfolio flow, a 403 for the wrong role, CSV export, mobile layout |

## Backup and restore

| Task | Command |
|---|---|
| Back up | `npm run backup` (mongodump with gzip into `Backend/backups/<UTC timestamp>/`) |
| Test a restore (non-production) | `npm run restore:check`: restores the latest backup into `<db>_restore_check`, compares counts per collection, checks validators, then drops the scratch database |
| Restore for real | `mongorestore --uri=<URI> --gzip --drop --dir=backups/<stamp>` (stop the API first) |

- **Suggested cadence:** a daily backup kept for 30 days, plus a monthly restore test. Adjust this to the approved data criticality and hosting policy.
- **Backup storage:** keep backups off the database host and encrypted at rest.

## Maintenance

**Weekly**
- Review stale opportunities (admin › Opportunities › manage).
- Moderate pending briefs and approve staff accounts.

**Monthly**
- `npm audit` and dependency updates.
- Restore test.
- Audit-log review for unusual privileged actions.

**30/60/90 days after launch:** review usage, defects, content freshness and the outcome indicators, then decide whether to sustain, modify, scale, refer or close.

**Rollback:** redeploy the previous image. Migrations only add things (collections, validators, indexes), so an older API keeps working against a migrated database.
