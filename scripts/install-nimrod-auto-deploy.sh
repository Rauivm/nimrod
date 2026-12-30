#!/usr/bin/env bash
# Install only on the existing Nimrod server, as the account that can run Docker.
set -euo pipefail
umask 077
src="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
[[ "$EUID" != 0 ]] || { echo 'Run as the normal Nimrod server account, not root.' >&2; exit 1; }
[[ -f /opt/nimrod/docker-compose.yml && -f /opt/nimrod/.env ]] || { echo 'Existing Nimrod installation not found.'; exit 1; }
docker info >/dev/null
for c in curl python3 flock sha256sum; do command -v "$c" >/dev/null; done
install -d -m 700 "$HOME/.local/bin" "$HOME/.config/systemd/user"
install -m 700 "$src/nimrod-auto-deploy.sh" "$HOME/.local/bin/nimrod-auto-deploy"
cat > "$HOME/.config/systemd/user/nimrod-auto-deploy.service" <<'UNIT'
[Unit]
Description=Nimrod verified release deployment

[Service]
Type=oneshot
ExecStart=%h/.local/bin/nimrod-auto-deploy
TimeoutStartSec=infinity
UNIT
cat > "$HOME/.config/systemd/user/nimrod-auto-deploy.timer" <<'UNIT'
[Unit]
Description=Deploy verified Nimrod release at 04:00 Brasilia

[Timer]
OnCalendar=*-*-* 04:00:00 America/Sao_Paulo
AccuracySec=1s
Persistent=false
RandomizedDelaySec=0

[Install]
WantedBy=timers.target
UNIT
systemctl --user daemon-reload
"$HOME/.local/bin/nimrod-auto-deploy" --check
if [[ "${1:-}" == --enable ]]; then
  if [[ "$(loginctl show-user "$(id -un)" -p Linger --value)" != yes ]]; then
    echo 'Enable linger once with: sudo loginctl enable-linger "$(id -un)"'
    echo 'Then run: systemctl --user enable --now nimrod-auto-deploy.timer'
    exit 1
  fi
  systemctl --user enable --now nimrod-auto-deploy.timer
else
  echo 'Installed but not enabled. Enable linger once, then systemctl --user enable --now nimrod-auto-deploy.timer.'
fi
