#!/usr/bin/env bash
# Back up the UDYAM MongoDB database to backups/<timestamp>/ (gzip archive per collection).
# Usage: npm run backup            (reads MONGODB_URI from .env)
set -euo pipefail
cd "$(dirname "$0")/.."
# Read only MONGODB_URI from .env (other values may contain spaces).
ENV_URI="$( [ -f .env ] && grep -E '^MONGODB_URI=' .env | tail -1 | cut -d= -f2- | tr -d '"' || true)"
URI="${MONGODB_URI:-${ENV_URI:-mongodb://127.0.0.1:27017/udyam}}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OUT="backups/$STAMP"
mkdir -p "$OUT"
mongodump --uri="$URI" --gzip --out="$OUT" --quiet
echo "Backup written to $OUT"
