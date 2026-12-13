#!/usr/bin/env bash
# Run the roadmap in the background, from boot, as a systemd user service.
#   ./deploy/install-service.sh [port]      (default 8765)
# Safe to run again, for example after moving the project folder.
set -euo pipefail

PORT="${1:-8765}"
APP="$(cd "$(dirname "$0")/.." && pwd)/app"
PYTHON="$(command -v python3)"
UNIT_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"

if ! systemctl --user is-active --quiet roadmap.service && [ -n "$(ss -Hltn "sport = :$PORT")" ]; then
    echo "Port $PORT is already in use. Is 'python3 app/server.py' still running? Stop it first (Ctrl+C)." >&2
    exit 1
fi

mkdir -p "$UNIT_DIR"
cat > "$UNIT_DIR/roadmap.service" <<UNIT
[Unit]
Description=Study Roadmap

[Service]
ExecStart="$PYTHON" -u "$APP/server.py" --port $PORT
Restart=always
RestartSec=5

[Install]
WantedBy=default.target
UNIT

systemctl --user daemon-reload
systemctl --user enable roadmap.service
systemctl --user restart roadmap.service
# "linger" keeps it running when you are logged out, and starts it at boot
loginctl enable-linger "$USER" || sudo loginctl enable-linger "$USER"

sleep 1
if systemctl --user is-active --quiet roadmap.service; then
    echo "Running on http://127.0.0.1:$PORT/  (next step: Tailscale, see README.md)"
else
    echo "The service did not start. See: journalctl --user -u roadmap -n 20" >&2
    exit 1
fi
