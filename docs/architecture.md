# Architecture

```mermaid
flowchart TD
  U[Public user / student / client / reviewer / admin] --> UI[React 19 + Vite SPA]
  UI -->|/api, same-origin, httpOnly cookie| API[NestJS 11 API]
  API --> AUTH[AuthGuard: JWT session, reloads user each request, @Roles / statuses]
  AUTH --> SVC[Domain services: briefs, applications, work items, portfolio, opportunities, admin]
  SVC --> DB[(MongoDB 8: validators, unique and TTL indexes)]
  SVC --> LOG[audit_logs collection]
  SVC --> MAIL[SMTP via nodemailer, or console fallback]
```

**Data flow:** UI validation → API DTO validation → authorisation and domain rules → atomic MongoDB write (checked again by collection validators) → audit entry and notifications → response with the current status and next action.

## Backend (`Backend/src`)

| Module | Responsibility |
|---|---|
| `auth` | Email OTP (HMAC-hashed, TTL, attempt limit, atomic one-time use), onboarding, profile, dev-only preview logins |
| `briefs` | Catalogue, drafting, submission, moderation, closing; pseudonymous client codes |
| `applications` | Apply with consent, withdraw, reviewer decision and team placement |
| `work-items` | Team workspace, milestones and evidence, criteria, check-ins, submission, reviews, `POST /work-items` |
| `portfolio` | Case studies, versioned publication consent, public showcase |
| `opportunities` | Verified directory, staleness, consented interest tracking, small-group suppression |
| `users` | Reviewer list, approvals, role and status changes, anonymisation |
| `admin` | Dashboards, outcome indicators, audit log, pseudonymous CSV exports |
| `database` | Mongoose models (`models.ts`), `DbService` (plain objects plus relation loaders), migrations, seed |
| `common` | Guard, decorators, error envelope filter, validation pipe, serializers |

## Data model

- Documents use UUID strings as `_id`.
- Relations are id references, resolved in `DbService`.
- Milestones are embedded in work items, because they are owned by the item and change with it.
- Validators and indexes are defined in versioned migrations (`database/migrations.ts`). See the table in [requirements.md](requirements.md#l-database-design-mongodb).

## Consistency without transactions

The pilot MongoDB is a standalone server, so there are no multi-document transactions. Every state change is instead a **conditional atomic update**:

- `updateOne({ _id, status: 'pending' }, …)` changes a record only if it is still in the expected state; otherwise the API returns 409.
- Team capacity is checked inside the update itself: `memberIds.<teamSize-1>` must not exist.
- Unique indexes block double inserts: one application per brief per student, team codes, portfolio slugs, emails.
- Accepting an application is a two-step operation with **compensation**: if placing the student fails, the claimed application is reset to pending.

## Frontend (`Frontend/`)

- **Structure:** routes in `src/main.tsx`, screens in `pages/`, shared components in `components/`, and design tokens in `app/styles.css`.
- **Auth:** the frontend stores no tokens. Sessions use an httpOnly cookie on the same origin, through the Vite proxy in development and nginx in Docker.
