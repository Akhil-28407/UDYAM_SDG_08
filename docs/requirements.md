# Requirements traceability — UDYAM (Project 08 blueprint)

This file maps every requirement in *Project 08 UDYAM — Software-First Blueprint v1.0* to where it is implemented and how it is tested.

**Test suites**
- **Unit:** `Backend/src/common/domain.spec.ts`, 12 tests.
- **API end-to-end:** `Backend/test/app.e2e-spec.ts` (20 tests) and the blueprint acceptance suite `Backend/test/blueprint.e2e-spec.ts` (49 tests).
- **Manual browser walkthrough:** see [test-report.md](test-report.md).

**Status key**
- ✅ Implemented and tested.
- ◐ Partly implemented, or implemented with a documented deviation.
- ⏸ Organisational or pilot activity outside the software.

## G. Functional requirements

| ID | Requirement | Implementation | Tests | Status |
|---|---|---|---|---|
| FR-01 | Verified client brief catalogue: validate required fields, status transitions, permissions and freshness; output an approved brief | `briefs/*`. The lifecycle is draft → submitted → (admin) published / changes_requested → closed. Status changes are atomic conditional updates, duplicate titles return 409, and the dates are validated. Published briefs carry `applicationsOpen`/`stale` flags, confidential clients appear only as a pseudonymous `clientCode`, and every change is audited | `FR-01 / T08` block (7 tests), `Section M` (pagination, 201 contract) | ✅ |
| FR-02 | Work plan and milestones; no-results state with a safe next step; never imply eligibility | `work-items/*`, `work-items/teams.ts`. A team workspace copies the brief's milestones and criteria. `POST /work-items/:id/milestones` rejects duplicates. Team capacity is enforced atomically. The UI shows empty states and the "Applying doesn't guarantee selection" note | `FR-02` block (5 tests, including concurrent decisions) | ✅ |
| FR-03 | Artifact evidence links: prevent duplicate or invalid transitions; keep a change trail | Milestone evidence must be an http(s) URL (API DTO and MongoDB validator). A milestone can't be completed, or stay completed, without evidence. The team is read-only after submission. Each change writes a system check-in and an audit entry | `FR-03` block (4 tests) | ✅ |
| FR-04 | Reviewer feedback/acceptance: label estimates vs verified values | Only the assigned reviewer (or admin) can decide. Feedback is required. Accepting needs every criterion verified. The reviewer's per-criterion assessment (verified) is stored separately from the team's self-check. The 1–5 rating is a verified reviewer value. Double decisions return 409 | `FR-04` block (4 tests) | ✅ |
| FR-05 | Portfolio publication consent: consent/version/sanitized link; private/public state; restrict private data; rate-limit public intake | Items are private by default. Publishing needs `consent: true` and the current `portfolio-consent-v1`. Confidential briefs can never be published. The public view hides the deliverable URL, consent data and emails. Consent can be withdrawn. Public endpoints are rate-limited. A MongoDB validator rejects public items without consent | `FR-05` block (5 tests) | ✅ |
| FR-06 | Verified opportunity directory: suppress small groups; disclose limits | Partner listings stay as drafts until someone other than the author verifies them. `reviewDue` drives staleness. "Applied" tracking needs consent. Engagement counts under 5 show as `<5`. Stats say "not employment outcomes" | `FR-06` block (5 tests) | ✅ |

## F. Roles and access control

| Blueprint role | UDYAM role | Enforcement | Tests |
|---|---|---|---|
| Public user | Not signed in | Read-only published briefs, opportunities and portfolio. All other routes return 401 (global `AuthGuard`) | `Section F › public users read only published data` |
| Participant/contributor | `student` | Own applications, team work and portfolio. Cannot approve content or publish confidential work | `Section F`, `FR-03 › other users cannot see…` |
| Authorized operator/editor | `partner` (client), `reviewer` | Scoped to own or assigned briefs. Staff roles need admin approval | `app.e2e › staff roles stay pending…` |
| Reviewer/service owner | `reviewer`, `admin` | Aggregate stats, decisions, exports (admin) | `Sections D/I` |
| System administrator | `admin` | Role approval, suspension, anonymisation. Cannot change their own role or status | `Section F › nobody can self-grant privileges` |

The server reloads the user on every request, so a suspension takes effect immediately (`Section F › suspension…`). Private records return 404 rather than 403, so their existence isn't revealed.

## M. API contract

| Blueprint endpoint | UDYAM endpoint | Notes | Tests |
|---|---|---|---|
| `GET /api/briefs` | same | Paginated (`items,total,page,limit,pages`); `limit` ≤ 50 (400 otherwise). Restricted fields omitted | `Section M` |
| `POST /api/briefs` | same | 201 `{id, status, …}`; 409 on duplicates | `Section M`, `FR-01` |
| `POST /api/work-items` | same | 201 `{id, status, data}`. **Deviation:** restricted to the assigned reviewer or admin rather than "participant", so students can't form teams without reviewer selection (least privilege). Students join teams by applying | `Section M › POST /api/work-items…` |
| `POST /api/work-items/{id}/milestones` | same | 201; assigned team or reviewer only | `FR-02` |
| `POST /api/work-items/{id}/reviews` | same | 201; assigned reviewer | `FR-04` |
| `POST /api/portfolio/{id}/publish` | same | 201 `{id, publicStatus, …}`; owner only | `FR-05` |
| Standard errors 400/401/403/404/409/429/500 | `AllExceptionsFilter` | Envelope `{statusCode, error, message, fields?, requestId}`. Duplicate keys map to 409, DB validation to 400, anything else to a generic 500 with the request ID logged server-side | `Section M` (all codes, including 429) |

OpenAPI/Swagger docs are served at `/api/docs`.

## L. Database design (MongoDB)

The blueprint proposes PostgreSQL; this project uses **MongoDB** at the owner's request. Every proposed entity and field is present:

| Blueprint entity | Collection | Notes |
|---|---|---|
| ClientBrief (`client_code`, `acceptance_json`, `due_date`, `confidentiality_level`, `status`) | `client_briefs` | `clientCode`, `acceptanceCriteria[]`, `dueDate`, `confidentiality`, `status`, plus `version` |
| WorkItem (`brief_id`, `team_code`, `status`, `created_at`, `scope_version`) | `work_items` | `briefId`, unique `teamCode`, `status`, `scopeVersion`, `memberIds[]`, embedded `criteria[]` |
| Milestone (`work_item_id`, `title`, `due_date`, `completion_state`, `evidence_url`) | embedded in `work_items.milestones[]` | UUID `_id`, `state`, `evidenceUrl`. Owned by the work item, updated atomically |
| Review (`work_item_id`, `reviewer_role`, `decision`, `feedback`, `reviewed_at`) | `reviews` | plus `criteriaAssessment[]` and `rating` |
| PortfolioItem (`public_status`, `consent_version`, `sanitized_url`, `published_at`) | `portfolio_items` | DB rule: `public` ⇒ `consentVersion` is set |
| Opportunity (`official_url`, `type`, `verified_at`, `review_due`, `status`) | `opportunities` | plus `verifiedById`, `verificationNote` |

- **IDs:** UUID strings, as in the blueprint's `uuid id PK`.
- **Migrations:** `src/database/migrations.ts`, run with `npm run migrate`, and also on API start. They create JSON-schema validators (required fields, enums, date and URL formats), unique indexes and a TTL index for expired sign-in codes. Applied migrations are recorded in the `migrations` collection.

## H. Non-functional requirements

| Area | Evidence | Status |
|---|---|---|
| Performance | Lists are paginated (≤ 50) with indexed queries. The p95 ≤ 2.5 s target has **not** been measured in a pilot environment | ◐ |
| Reliability | No silent failures: conditional updates return 409 and failed placements are rolled back. Loading, empty, error and success states exist on every screen. Double submits are safe (unique indexes plus atomic updates) | ✅ |
| Security | Server-side role checks; validated input (class-validator plus MongoDB validators); helmet headers; httpOnly SameSite cookie; HMAC-hashed OTP with TTL, attempt limit and rate limit; regex input escaped; safe errors; production refuses a weak `JWT_SECRET`; secure cookies in production | ✅ |
| Privacy | Minimum fields; pseudonymous client and team codes; no emails in public responses or exports; consented tracking; small-group suppression; admin **anonymisation** (`POST /api/users/:id/anonymize`); retention notes in [data-retention.md](data-retention.md) | ✅ |
| Accessibility | Labels, visible focus, focus-trapped modals with Escape, keyboard-operable tag and OTP inputs, reduced-motion support. No automated WCAG audit yet | ◐ |
| Maintainability | Typed models, migrations, unit and e2e tests, modular NestJS, README and handover docs | ✅ |
| Compatibility | Desktop 1440px and mobile 375px verified (no horizontal overflow on 22 screens). Only Chromium was tested | ◐ |
| Backup/recovery | `npm run backup` (mongodump) and `npm run restore:check` (restore into a scratch DB, count comparison, validators verified). Tested 7 Dec 2026 | ✅ |
| Logging/audit | `audit_logs` records who/what/when for privileged changes, with no secrets or free text (tested) | ✅ |
| Localization | English only. The blueprint makes Telugu conditional on value and review; the `locale` field exists, but no reviewed translations are shipped | ◐ |

## Q. Test strategy (T01–T08)

| ID | Scenario | Where |
|---|---|---|
| T01 | Valid primary task | `FR-01 › application … clear confirmation`, full flow in `app.e2e`, browser walkthrough |
| T02 | Invalid/missing input → field errors | `Section M › 400…`, `FR-01 › validates dates…`, `FR-03 › only http(s)…` |
| T03 | Unauthorized access | `Section F`, `FR-03 › other users cannot see…`, `app.e2e › T03` |
| T04 | Stale/unverified content | `FR-01 › stale content…`, `FR-06 › stale…`, unverified listings hidden |
| T05 | Conflict/duplicate | `FR-02 › concurrent decisions…`, `FR-04 › double-submitted acceptance…`, duplicate brief/milestone/portfolio/application tests |
| T06 | Mobile/keyboard use | Manual browser test (test-report.md): 375px on 22 screens, keyboard-only dialog |
| T07 | Export/report reconciliation | `Sections D/I` (stats vs DB counts; CSV rows = documents; no emails; formula injection neutralised) |
| T08 | Verified client brief catalogue | `FR-01 / T08` block |

## Not covered by software (⏸)

These blueprint items depend on people and approvals, not code:

- problem validation with five or more intended users and a baseline (B, O)
- institutional approvals and sign-off (Readiness)
- pilot deployment on an approved host
- the 30/60/90-day reviews
- the SDG indicator report with real pilot data (I)

The platform provides the outcome indicators and exports those activities need.
