#!/usr/bin/env bash
# Push the production environment variables to the linked Vercel project.
# Usage (from the repo root, after `npx vercel link`):  bash scripts/vercel-env.sh [production|preview]
# Values come from Backend/.env; JWT_SECRET is generated if the local one is a placeholder.
set -euo pipefail
cd "$(dirname "$0")/.."
TARGET="${1:-production}"
ENV_FILE="Backend/.env"
[ -f "$ENV_FILE" ] || { echo "Missing $ENV_FILE"; exit 1; }
[ -d .vercel ] || { echo "Link the project first: npx vercel link"; exit 1; }

get() { grep -E "^$1=" "$ENV_FILE" | tail -1 | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//'; }
put() {
  local name="$1" value="$2"
  [ -n "$value" ] || { echo "· skip $name (empty)"; return; }
  npx --yes vercel env rm "$name" "$TARGET" --yes >/dev/null 2>&1 || true
  printf '%s' "$value" | npx --yes vercel env add "$name" "$TARGET" >/dev/null
  echo "✓ $name"
}

JWT="$(get JWT_SECRET)"
if [ "${#JWT}" -lt 32 ] || [[ "$JWT" == change-me* ]]; then JWT="$(openssl rand -hex 32)"; echo "· generated a new JWT_SECRET"; fi

put MONGODB_URI "$(get MONGODB_URI)"
put JWT_SECRET "$JWT"
put GMAIL_USER "$(get GMAIL_USER)"
put GMAIL_PASS "$(get GMAIL_PASS)"
put MAIL_FROM "$(get MAIL_FROM)"
put ADMIN_EMAIL "$(get ADMIN_EMAIL)"
put ADMIN_NAME "$(get ADMIN_NAME)"
put SESSION_DAYS "$(get SESSION_DAYS)"
put MIGRATE_ON_START "true"
# Demo deployment: keep one-click preview logins for the synthetic @udyam.test accounts.
put PREVIEW_LOGIN "true"
put PREVIEW_LOGIN_ALLOW_PRODUCTION "true"
put PREVIEW_LOGIN_DOMAIN "$(get PREVIEW_LOGIN_DOMAIN)"
echo "Done. Redeploy for changes to apply: npx vercel --prod"
