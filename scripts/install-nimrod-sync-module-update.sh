#!/usr/bin/env bash
# Run once on the server with the normal Nimrod account; never restarts Foundry.
set -euo pipefail
umask 077
src="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
[[ "$EUID" != 0 ]] || { echo 'Run as the normal server account.' >&2; exit 1; }
systemctl --user is-enabled nimrod-auto-deploy.timer >/dev/null
live="${1:-$HOME/shared/foundry-demo-data/Data/modules/nimrod-sync}"
[[ "$live" == /* && "$live" != *$'\n'* && "$live" != *'"'* && -L "$live" && -f "$live/module.json" ]] || { echo 'Verify the existing Nimrod Sync symlink before installing.'; exit 1; }
install -d -m 700 "$HOME/.local/bin" "$HOME/.config/systemd/user/nimrod-auto-deploy.service.d"
install -m 700 "$src/nimrod-sync-module-update.py" "$HOME/.local/bin/nimrod-sync-module-update"
printf '[Service]\nEnvironment="NIMROD_SYNC_MODULE_DIR=%s"\nExecStartPost=%%h/.local/bin/nimrod-sync-module-update\n' "$live" > "$HOME/.config/systemd/user/nimrod-auto-deploy.service.d/foundry-sync.conf"
systemctl --user daemon-reload
systemctl --user cat nimrod-auto-deploy.service
echo 'Foundry Sync will be checked after the existing 04:00 timer; no module was modified.'
