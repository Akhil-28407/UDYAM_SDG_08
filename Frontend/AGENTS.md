# UDYAM frontend notes

- React 19 + Vite + TypeScript + React Router. Entry: `src/main.tsx`; pages in `pages/`, shared UI in `components/`, API client/types/hooks in `lib/`, design system in `app/styles.css`.
- All data comes from the NestJS API in `../Backend` via `lib/api.ts` (`/api`, proxied by Vite to `http://localhost:4000`). Auth is email OTP with an httpOnly session cookie — never store tokens or app data in localStorage.
- Authorization is enforced by the API; route guards in `src/main.tsx` only hide screens a role can't use.
- Every data view needs loading, empty and error states (`Skeleton*`, `EmptyState`, `ErrorState`).
- Use the CSS tokens in `app/styles.css` (neutral `--ink-*`, sage `--brand-*`, wheat `--accent-*`, chart `--chart-*`) rather than hard-coded colours.
- Run `npm run typecheck` or `npm run build` to verify changes.
