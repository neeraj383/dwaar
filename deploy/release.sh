#!/usr/bin/env bash
# Runs on the server for each deploy (scripts/deploy.mjs uploads the code, then calls this as root):
# unpack → install → build → switch → health check. If the new release doesn't answer, it switches back to the
# previous one and shows the app's last log lines. Keeps the 3 newest releases.
set -euo pipefail
ROOT=/srv/dwaar
TARBALL="$1"
TS="$(date -u +%Y%m%d-%H%M%S)"
REL="$ROOT/releases/$TS"

echo "==> Unpacking release $TS"
mkdir -p "$REL"
tar -xzf "$TARBALL" -C "$REL"
rm -f "$TARBALL"
cd "$REL"

echo "==> Installing packages"
npm ci --no-audit --no-fund --loglevel=error

echo "==> Building (production)"
set -a; . /etc/dwaar.env; set +a
npm run build
npm prune --omit=dev --no-audit --no-fund --loglevel=error
chown -R dwaar:dwaar "$REL"

PREV="$(readlink -f "$ROOT/current" 2>/dev/null || true)"
ln -sfn "$REL" "$ROOT/current"
systemctl restart dwaar

echo "==> Checking the new release answers"
OK=""
for _ in $(seq 1 45); do
  if curl -fsS -o /dev/null http://127.0.0.1:3000/robots.txt; then OK=1; break; fi
  sleep 2
done
if [ -z "$OK" ]; then
  echo "!! The new release didn't start. Last log lines:"
  journalctl -u dwaar -n 40 --no-pager || true
  if [ -n "$PREV" ] && [ -d "$PREV" ]; then
    echo "!! Switching back to $(basename "$PREV")"
    ln -sfn "$PREV" "$ROOT/current"
    systemctl restart dwaar
  fi
  exit 1
fi

ls -1dt "$ROOT"/releases/* | tail -n +4 | xargs -r rm -rf
echo "RELEASED $TS"
