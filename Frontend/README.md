# UDYAM Frontend

React 19 + TypeScript + Vite + React Router. It talks to the NestJS API in `../Backend`. See the root `README.md` for the full setup and demo accounts.

```bash
npm install
npm run dev        # http://localhost:5173 — /api is proxied to http://localhost:4000 (override with VITE_API_PROXY)
npm run build      # type check + production build
```

## Structure

| Path | Contents |
|---|---|
| `src/main.tsx` | Router, route guards (auth + role) |
| `pages/` | Landing, sign-in, dashboard, briefs, projects, reviews, portfolio, showcase, opportunities, admin, settings |
| `components/ui.tsx` | Design-system components (buttons, badges, cards, modals, tabs, forms, skeletons, empty and error states) |
| `components/shell.tsx` | App shell: role-based navigation, notifications, profile menu |
| `components/providers.tsx` | Auth session and toasts |
| `lib/` | API client, shared types, formatting and hooks |
| `app/styles.css` | Design tokens (neutral `--ink-*`, sage `--brand-*`, wheat `--accent-*`, chart `--chart-*`), layout and animations |

Sign-in uses an email OTP and an httpOnly session cookie. The app never stores tokens in localStorage. All authorization is enforced by the API; the route guards only hide screens.
