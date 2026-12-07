# Privacy, data retention and known limitations

**Development data:** use synthetic data only (`npm run seed`) until consent, access and institutional review are approved. Indian law and policy must be reviewed by the institution before any personal data is collected.

## What is stored and why

| Data | Purpose | Visibility | Retention (proposed — confirm with service owner) |
|---|---|---|---|
| Email, name, organisation, headline, skills | Sign-in, team formation, reviewer context | Never public; email visible only to admins | While the account is active; anonymised on request |
| Sign-in codes | Authentication | HMAC hash only; never shown | Deleted automatically 24 h after expiry (TTL index) |
| Briefs (client code, problem, scope, criteria) | Catalogue and delivery | Public once approved; confidential client names never public | Duration of the pilot + 1 year, then archive/export |
| Applications (motivation, sample link) | Reviewer decision | Student, assigned reviewer, client owner, admin — with explicit consent | Duration of the pilot |
| Work items, milestones, evidence links, check-ins | Delivery record | Team, reviewer, client owner, admin | Duration of the pilot + 1 year |
| Reviews (decision, feedback, rating, criteria) | Verified outcome | Team; public only inside a consented portfolio item | Kept with the portfolio item |
| Portfolio items | Public evidence of reviewed work | Public only after versioned consent; withdrawable | Until the student withdraws or deletes |
| Opportunity interest | Optional outcome indicator | Aggregates only, groups < 5 suppressed; "applied" needs consent | Duration of the pilot |
| Audit log | Accountability (who/what/when) | Admins | 2 years; contains no secrets or free text |
| Notifications | In-app updates | The recipient | 90 days (manual clean-up for now) |

## Approved deletion process

1. The person asks the service owner to delete their data.
2. An administrator runs **Anonymise** (`POST /api/users/:id/anonymize`). This:
   - replaces the person's name and email with a pseudonym;
   - clears their organisation, headline and skills;
   - suspends sign-in;
   - unpublishes their public portfolio items;
   - deletes their notifications, sign-in codes and opportunity interests.
3. Reviews and team records are kept, but they are now linked to a pseudonym, so client deliverables and other students' verified work stay intact.
4. The action is recorded in the audit log.

## Known limitations

- **Employment:** a portfolio platform cannot guarantee employment or verify skills without real, reviewed work. Indicators describe platform activity, not employment outcomes.
- **Stack:** this build uses NestJS, React (Vite) and MongoDB at the project owner's request. The blueprint recommends Next.js, PostgreSQL and Prisma.
- **Migrations:** schema migrations are a small custom runner (validators and indexes), not Prisma migrations.
- **Transactions:** MongoDB runs as a standalone server, so there are no multi-document transactions. Consistency relies on atomic conditional updates and compensation; see [architecture.md](architecture.md).
- **Evidence:** evidence is stored as links. File uploads are not implemented (the blueprint says "only if uploads are required").
- **Language:** the interface is English only; Telugu needs reviewed translations.
- **Sign-in:** email OTP is used. Institutional SSO isn't integrated (allowed by the blueprint when SSO isn't approved).
- **Browser testing:** browser end-to-end testing was manual. No Playwright suite is included yet.
- **Not yet done:** pilot load testing, an accessibility audit, and user validation with five or more intended users.
