#!/usr/bin/env bash
# Restore test outside production: restores the latest backup into a scratch database,
# compares document counts with the source, then drops the scratch database.
# Usage: npm run restore:check [backups/<timestamp>]
set -euo pipefail
cd "$(dirname "$0")/.."
# Read only MONGODB_URI from .env (other values may contain spaces).
ENV_URI="$( [ -f .env ] && grep -E '^MONGODB_URI=' .env | tail -1 | cut -d= -f2- | tr -d '"' || true)"
URI="${MONGODB_URI:-${ENV_URI:-mongodb://127.0.0.1:27017/udyam}}"
BASE="${URI%/*}"
SRC_DB="${URI##*/}"; SRC_DB="${SRC_DB%%\?*}"
SCRATCH="${SRC_DB}_restore_check"
DIR="${1:-$(ls -d backups/*/ 2>/dev/null | sort | tail -1)}"
[ -n "$DIR" ] && [ -d "$DIR/$SRC_DB" ] || { echo "No backup found. Run: npm run backup"; exit 1; }
echo "Restoring $DIR into scratch database '$SCRATCH'…"
mongorestore --uri="$BASE" --gzip --drop --nsFrom="$SRC_DB.*" --nsTo="$SCRATCH.*" --dir="$DIR" --quiet
mongosh --quiet "$BASE/$SRC_DB" --eval "
  const scratch = db.getSiblingDB('$SCRATCH');
  let ok = true;
  for (const c of db.getCollectionNames().sort()) {
    const a = db.getCollection(c).countDocuments(), b = scratch.getCollection(c).countDocuments();
    print((a === b ? '✓' : '✗') + ' ' + c.padEnd(24) + ' source=' + a + ' restored=' + b);
    if (a !== b) ok = false;
  }
  const v = scratch.getCollectionInfos({ name: 'portfolio_items' })[0];
  print((v && v.options.validator ? '✓' : '✗') + ' validators restored');
  scratch.dropDatabase();
  if (!ok) quit(1);
"
echo "Restore check passed; scratch database dropped."
