#!/usr/bin/env bash
# HJ-POSTER · 每日生成 + 推送
set -euo pipefail
cd "$(dirname "$0")/.."

node scripts/generate_daily.mjs

if git remote get-url origin >/dev/null 2>&1; then
  git add -A
  git -c user.name=HJ-POSTER -c user.email=poster@local.invalid \
      commit -m "poster: $(date +%F)" || true
  git push origin main
  echo "[ok] pushed"
else
  echo "[skip] no git remote configured — 站点已在本地更新"
fi
