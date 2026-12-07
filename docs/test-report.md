# Test report: 7 December 2026

**Build:**
- API: NestJS 11 + Mongoose 8 on MongoDB 8.2.1, standalone, local.
- Web: React 19 + Vite.
- Data: synthetic seed only (`npm run seed`).

## Automated tests

| Suite | Command | Result |
|---|---|---|
| Unit: domain rules (privacy, suppression, CSV, progress, Mongo helpers) | `cd Backend && npm test` | **12 / 12 passed** |
| API e2e: original flow (OTP, onboarding, brief → portfolio, exports, preview logins) | `npm run test:e2e` | **20 / 20 passed** |
| API e2e: blueprint acceptance (FR-01…06, sections F and M, T01–T08, NFRs) | `npm run test:e2e` | **49 / 49 passed** |
| Type check and production build | `npx tsc --noEmit`, `npm run build` (API and web) | passed |

Each e2e suite runs against its own throwaway database (`udyam_e2e_*`) and drops it afterwards.

**Notable automated checks**
- **Concurrency (T05):**
  - Three simultaneous accept decisions on one application give exactly one 200 and two 409s, and the student is placed in exactly one team.
  - Two simultaneous acceptance reviews give one 201 and one 409.
- **Rollback:** accepting a student into a full team returns 409, and the application stays pending rather than half-accepted.
- **Database rules:** MongoDB itself rejects a public portfolio item without consent, a non-http evidence link, and a brief missing required fields (error 121).
- **Reconciliation (T07):** the admin stats equal live document counts, every CSV export has one row per document with no emails, and `=` formulas are prefixed with `'`.
- **Privacy:**
  - Sign-in codes are stored only as 64-character hashes.
  - The audit log contains no codes or free text.
  - Anonymisation removes personal data, disables sign-in, unpublishes public items and keeps the reviewed records.
- **Rate limiting:** too many OTP requests return 429.

## Manual browser walkthrough

Five roles were driven through the web UI at 1440×900, against MongoDB.

| # | Role | Step | Result |
|---|---|---|---|
| 1 | Client partner | Posted the brief "Canteen pre-order and token display" with skills, a criterion, a milestone and a reviewer, then submitted for approval | ✅ "Awaiting approval"; hidden from students |
| 2 | Admin | Brief approvals → Moderate → Approve & publish | ✅ Published |
| 3 | Student | Tried to apply without consent | ✅ Field error; the "doesn't guarantee selection" note was shown |
| 4 | Student | Applied with consent | ✅ "Pending review" |
| 5 | Reviewer | Review queue → Accept & assign | ✅ Team `KLU-CAN-07-T1` created |
| 6 | Student | Tried to complete the milestone without evidence | ✅ Blocked with a field error and nothing written (no audit entry) |
| 7 | Student | Added the evidence link, completed the milestone, ticked the criterion, saved the deliverable and handover notes, submitted | ✅ Submit stayed disabled until all three readiness checks passed |
| 8 | Reviewer | Rated 5★, wrote feedback, accepted the deliverable | ✅ Accepted; review history and activity recorded |
| 9 | Student | Created a private case study, then published it with consent | ✅ Public with consent `portfolio-consent-v1` |
| 10 | Public | Opened `/p/<slug>` signed out | ✅ Verified-outcome page with reviewer verification; no email or deliverable URL |

The audit trail in MongoDB matched every step:

```
brief.created → brief.submitted → brief.published → application.submitted → application.accepted
→ milestone.updated → work.criterion_set → work.updated → work.submitted → review.accepted
→ portfolio.created → portfolio.published
```

**T06: mobile and keyboard**
- **Mobile:** 22 screens across all roles were rendered at 375×812, and the horizontal overflow was measured on each.
- **Keyboard:** the apply dialog was opened with Enter. Focus stayed inside the dialog after 12 Tabs, the focus ring was visible, and Escape closed it and returned focus to the trigger button.

## Defects found and fixed during this run

| Defect | Fix |
|---|---|
| A fresh database could race between Mongoose auto-creating collections and migrations creating them with validators | `autoCreate: false`; the migration tolerates "namespace exists" and applies `collMod` |
| Dialogs' dimmed backdrop didn't cover the whole screen (an animated ancestor with a transform trapped `position: fixed`) | Modals render through a portal to `<body>` |
| The project stepper overflowed at desktop width, causing sideways scrolling | `flex: 0 0 auto` on the last step |
| Three screens overflowed at 375px: the reviewer project page, the admin outcomes chart, and the admin people/brief approval rows | Grid and card children may shrink; bars size to the viewport; approval rows wrap |
| Docker demo over plain HTTP couldn't keep a `Secure` session cookie | `COOKIE_SECURE` override (secure by default in production) and `TRUST_PROXY` |

## Backup and restore test

```
npm run backup          → backups/20261207T175251Z
npm run restore:check   → 13/13 collections restored with matching counts, validators present, scratch DB dropped
```

## Not tested

- Firefox and Safari: only Chromium was used.
- Real SMTP delivery: console mode was used; nodemailer settings are documented.
- The Docker images and `docker-compose.yml`: Docker isn't installed on the test machine.
- The p95 load-time target.
- A formal WCAG 2.2 audit with assistive technology.
- User testing with real pilot participants.
