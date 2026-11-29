#!/usr/bin/env bash
# One-time setup of a fresh Ubuntu 24.04 server for Moovin (run as root; `npm run deploy -- --host <ip> --setup` does it).
# Installs Node 24 and Caddy (automatic HTTPS), creates the `dwaar` user and folders, writes /etc/dwaar.env with
# fresh secrets (only the first time), installs the systemd services and the nightly backup, and opens only
# SSH, HTTP and HTTPS in the firewall. Safe to run again: it never overwrites the env file or the data.
set -euo pipefail

APP_USER=dwaar
ROOT=/srv/dwaar
HERE="$(cd "$(dirname "$0")" && pwd)"

echo "==> Finding this server's public address"
IP="$(ip -4 route get 1.1.1.1 | awk '{for (i = 1; i <= NF; i++) if ($i == "src") print $(i + 1)}')"
HOST="${MOOVIN_HOST:-$(echo "$IP" | tr . -).sslip.io}"
echo "    $IP → https://$HOST"

echo "==> System updates and basics"
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get upgrade -y
apt-get install -y curl ca-certificates gnupg ufw sqlite3 debian-keyring debian-archive-keyring apt-transport-https unattended-upgrades

echo "==> Node.js 24 (needs 22.5+ for node:sqlite)"
if ! node -v 2>/dev/null | grep -q '^v2[4-9]'; then
  curl -fsSL https://deb.nodesource.com/setup_24.x | bash -
  apt-get install -y nodejs
fi
node -v

echo "==> Caddy (HTTPS certificates are fetched and renewed automatically)"
if ! command -v caddy >/dev/null; then
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' -o /etc/apt/sources.list.d/caddy-stable.list
  apt-get update -y
  apt-get install -y caddy
fi

echo "==> Swap (the build needs more than 2 GB of memory)"
if ! swapon --show | grep -q swapfile; then
  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

echo "==> App user and folders"
id "$APP_USER" >/dev/null 2>&1 || useradd --system --home-dir "$ROOT" --shell /usr/sbin/nologin "$APP_USER"
mkdir -p "$ROOT/releases" "$ROOT/data/uploads" "$ROOT/data/tours" "$ROOT/data/work3d" "$ROOT/backups"
chown -R "$APP_USER:$APP_USER" "$ROOT"
chmod 750 "$ROOT/data" "$ROOT/backups"

echo "==> Settings (/etc/dwaar.env, made once with fresh secrets)"
if [ ! -f /etc/dwaar.env ]; then
  cat > /etc/dwaar.env <<EOF
NODE_ENV=production
PORT=3000
APP_NAME=Moovin
PUBLIC_URL=https://$HOST
DB_FILE=$ROOT/data/app.db
UPLOAD_DIR=$ROOT/data/uploads
TOUR_DIR=$ROOT/data/tours
WORK3D_DIR=$ROOT/data/work3d
BACKUP_DIR=$ROOT/backups
AUTH_SECRET=$(openssl rand -hex 32)
# Login codes are shown on screen until real SMS is connected, so the site stays invite-only with this key.
OTP_MODE=dev
PREVIEW_KEY=$(openssl rand -base64 18 | tr -d '/+=' | cut -c1-24)
ADMIN_PHONES=${MOOVIN_ADMIN_PHONE:?Set MOOVIN_ADMIN_PHONE to your 10-digit mobile number}
# No GPU on this server: 3D rooms wait for the office PC's GPU worker (npm run gpu-worker), which proves
# itself with this token. Video tours work without it.
THREED_MODE=remote
WORKER_TOKEN=$(openssl rand -hex 24)
NEXT_TELEMETRY_DISABLED=1
EOF
  chmod 640 /etc/dwaar.env
  chown root:"$APP_USER" /etc/dwaar.env
else
  echo "    kept the existing /etc/dwaar.env"
fi

echo "==> Services"
install -m 644 "$HERE/dwaar.service" /etc/systemd/system/dwaar.service
install -m 644 "$HERE/dwaar-backup.service" /etc/systemd/system/dwaar-backup.service
install -m 644 "$HERE/dwaar-backup.timer" /etc/systemd/system/dwaar-backup.timer
sed "s/{HOST}/$HOST/g" "$HERE/Caddyfile" > /etc/caddy/Caddyfile
systemctl daemon-reload
systemctl enable dwaar dwaar-backup.timer
systemctl start dwaar-backup.timer
systemctl reload caddy || systemctl restart caddy

echo "==> Firewall: only SSH, HTTP and HTTPS"
ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
ufw --force enable

echo "==> Automatic security updates"
dpkg-reconfigure -f noninteractive unattended-upgrades

echo "DONE host=$HOST"
