# UDYAM — Skills-to-Portfolio and Client Delivery Platform

KL University pilot · SDG 8 (decent work and economic growth).

UDYAM turns real campus and community briefs into student team projects. A named reviewer accepts the work against agreed criteria. Accepted work can then become a portfolio item, published only with the student's consent.

```
Backend/   NestJS 11 API  — MongoDB (Mongoose), email-OTP auth over SMTP, role-based access, audit log
Frontend/  React 19 + Vite — design system, role-based workspace, public showcase
```

## Quick start

Requirements: Node 20+, npm and **MongoDB 7+** running locally (`brew services start mongodb-community` on macOS, or `docker compose up mongo`). The API uses the database named in `MONGODB_URI` (default `mongodb://127.0.0.1:27017/udyam`). Schema migrations (validators and indexes) run automatically on start, or with `npm run migrate`.

```bash
cd Backend && npm install && cp .env.example .env && npm run seed
```

```bash
cd Backend && npm run dev
```

```bash
cd Frontend && npm install && npm run dev
```

Open http://localhost:5173. The Vite dev server proxies `/api` to `http://localhost:4000`, so the session cookie stays same-origin. API docs (Swagger) are at http://localhost:4000/api/docs.

### Demo accounts (synthetic data)

| Role | Email |
|---|---|
| Administrator | `admin@udyam.test` |
| Client partner | `client@udyam.test`, `client2@udyam.test` |
| Reviewer | `reviewer@udyam.test`, `reviewer2@udyam.test` |
| Student | `student@udyam.test` … `student4@udyam.test` |
| Awaiting approval | `pending@udyam.test` |

**Preview logins (fastest way to test).** The sign-in page lists every demo account, grouped by role. Click one to sign in straight away, with no code. This only works when `PREVIEW_LOGIN=true` in `Backend/.env`, and only for accounts on `PREVIEW_LOGIN_DOMAIN` (`udyam.test`). It is always switched off when `NODE_ENV=production`. Set `PREVIEW_LOGIN=false` to hide it.

None of these accounts has a password. Enter the email, and the 6-digit code is sent by email. If SMTP isn't configured, the code is printed in the API console instead (look for `EMAIL (console mode)`). The sign-in screen shows a hint when the API is in console mode.

## Email OTP over SMTP

**Quickest (Gmail):** set `GMAIL_USER` and `GMAIL_PASS` (a 16-character Google App Password) in `Backend/.env` and leave `SMTP_HOST` empty. Codes are then sent from that Gmail account. Demo addresses on reserved domains (`@udyam.test`, `.invalid`, `.local`, `example.com`) are never emailed; their codes are printed to the API console outside production. Use the preview logins for those accounts.

**MongoDB Atlas:** point `MONGODB_URI` at a database named `udyam` on the cluster (`…mongodb.net/udyam?appName=…`). Never point it at another project's database: `npm run seed` resets the whole database it targets, and refuses to run unless the name contains "udyam". Tests always use a local throwaway database.

**Any SMTP provider** can be used instead:

Set these in `Backend/.env` and restart the API:

```ini
SMTP_HOST=smtp.gmail.com
SMTP_PORT=465
SMTP_SECURE=true
SMTP_USER=your.account@gmail.com
SMTP_PASS=your-16-char-app-password   # Google Account → Security → App passwords (2-Step Verification required)
MAIL_FROM="UDYAM <your.account@gmail.com>"
```

Any SMTP provider works, e.g. Outlook/Office 365 (`smtp.office365.com`, port 587, `SMTP_SECURE=false`), SendGrid, Mailgun, or Mailpit/MailHog for local testing. Never commit `.env`.

How OTP works:
- Codes are 6 digits and are stored only as an HMAC-SHA256 hash, compared in constant time.
- Each code expires after `OTP_TTL_MINUTES` (10) and allows `OTP_MAX_ATTEMPTS` (5) tries.
- Resending has a cooldown of `OTP_RESEND_SECONDS` (45 s), and `OTP_RATE_LIMIT` caps requests per IP.
- After a successful check, the API sets a JWT session in an httpOnly, SameSite cookie, `udyam_session`.

## Workflow

1. **Client partner** drafts a brief with scope, milestones, acceptance criteria, skills, team size and confidentiality, then submits it.
2. **Admin** moderates the brief: publish or request changes. Partner and reviewer accounts need admin approval before they can act.
3. **Student** applies with a motivation and consent. The assigned **reviewer** accepts or declines; accepting places the student in a team (`CODE-T1`, `CODE-T2` …) with the brief's milestones and criteria.
4. The team moves milestones forward. A milestone can only be marked complete with an evidence link. The team posts check-ins, questions and blockers, and self-checks the criteria.
5. Submitting for review needs every milestone done, every criterion self-checked and a deliverable link.
6. The **reviewer** verifies each criterion, rates the work and either accepts it or requests changes. Every decision is recorded.
7. Accepted work can become a **portfolio item**. It stays private until the student publishes it with explicit, versioned consent. Confidential briefs can never be published.
8. **Opportunities** (internships and jobs) are verified by a reviewer or admin who isn't the author. Each listing has a review-due date, and stale listings are flagged.
9. **Admin console** shows outcome indicators, approvals, the brief queue, the audit log and pseudonymous CSV exports.

## What we improved over the original plan

- **Passwordless email OTP** instead of passwords: no password storage, hashed one-time codes, rate limits and attempt caps.
- **Server-enforced roles with an approval gate.** Anyone can join as a student, but partner and reviewer roles need admin approval. The API reloads the user on every request, so a suspension takes effect immediately.
- **Brief moderation** before anything goes public, with change requests sent back to the partner.
- **Evidence-gated milestones and criteria-gated review.** Work can't be submitted or accepted unless the agreed bar is met.
- **Reviewer-verified, consent-based portfolio.** Every public case study links to a real acceptance decision. Consent is versioned (`portfolio-consent-v1`) and can be withdrawn at any time.
- **Verified opportunity directory**, with no self-verification, staleness flags and small-group suppression (counts under 5 shown as `<5`).
- **Responsible outcome indicators.** The platform shows activity and quality only: no candidate ranking and no invented experience.
- **Audit log** for every sensitive action, plus in-app and email notifications.
- **CSV export** that is pseudonymous and protected against formula injection.
- **Frontend redesign.** Soft sage workspace: a floating frame, an icon rail with tooltips, a greeting header with search, KPI cards with week-over-week change, hatched activity bars, a project-status donut and tilted milestone/check-in cards, all fed by live data. Also: motion with reduced-motion support, role-based dashboards, a project stepper and timeline, loading/empty/error states everywhere, and accessible modals and forms.

## Configuration

All settings live in `Backend/.env` (see `.env.example`):

| Key | Purpose |
|---|---|
| `PORT` | API port (4000) |
| `CORS_ORIGINS` | Comma-separated allowed origins |
| `APP_URL` | Frontend URL used in emails |
| `JWT_SECRET` | **Must** be a long random value in production (the API refuses to start otherwise) |
| `SESSION_DAYS` | Session lifetime |
| `MONGODB_URI` | MongoDB connection string; the database name is part of the URI. `npm run seed` resets **only** this database |
| `MIGRATE_ON_START` | Apply pending schema migrations when the API starts (default `true`) |
| `COOKIE_SECURE` / `TRUST_PROXY` | Secure cookies (default in production) / real client IP behind a reverse proxy |
| `ADMIN_EMAIL` / `ADMIN_NAME` | Admin account ensured at startup |
| `PREVIEW_LOGIN` / `PREVIEW_LOGIN_DOMAIN` | One-click demo sign-in for local testing (ignored in production) |

## Scripts

| Where | Command | What it does |
|---|---|---|
| Backend | `npm run dev` | API with watch mode |
| Backend | `npm run seed` | Reset the configured MongoDB database and load synthetic demo data |
| Backend | `npm run migrate` | Apply pending schema migrations |
| Backend | `npm test` | Unit tests |
| Backend | `npm run backup` / `npm run restore:check` | mongodump backup / restore test in a scratch database |
| Backend | `npm run test:e2e` | API end-to-end tests plus the blueprint acceptance suite (each run uses a throwaway MongoDB database) |
| Backend | `npm run build && npm run start:prod` | Production build |
| Frontend | `npm run dev` / `npm run build` / `npm run typecheck` | Dev server, production build, type check |

The original frontend is preserved in `Frontend_original_backup.zip`.

## Deploy to Vercel

The repository root is a ready-to-deploy Vercel project: the React app is served statically and the NestJS API runs as a serverless function at `/api`, on the same domain.

```bash
npx vercel link                      # once, from the repository root
bash scripts/vercel-env.sh           # push MONGODB_URI, JWT_SECRET, Gmail and preview-login settings from Backend/.env
npx vercel --prod
```

Preview logins stay available on the deployed demo (`PREVIEW_LOGIN_ALLOW_PRODUCTION=true`). Full steps, Atlas network access and checks are in [docs/deployment-vercel.md](docs/deployment-vercel.md).

## Documentation

| Document | Contents |
|---|---|
| [docs/requirements.md](docs/requirements.md) | Traceability: every blueprint requirement (FR-01–06, roles, API, schema, NFRs, T01–T08) → implementation → test |
| [docs/test-report.md](docs/test-report.md) | Dated test report: automated results, browser walkthrough, defects fixed, backup/restore test |
| [docs/architecture.md](docs/architecture.md) | Components, data model and consistency approach |
| [docs/user-guide.md](docs/user-guide.md) | How each role uses UDYAM |
| [docs/deployment-vercel.md](docs/deployment-vercel.md) | Vercel deployment (single project: SPA + API function) |
| [docs/deployment-runbook.md](docs/deployment-runbook.md) | Local, Docker and production setup, backups, maintenance |
| [docs/data-retention.md](docs/data-retention.md) | Privacy, retention, deletion process and known limitations |

`docker compose up --build` (with `JWT_SECRET` set) runs MongoDB, the API and the web app on http://localhost:8080.

