#!/usr/bin/env bash
# End-to-end checks for canvas against the installed pi: real pi, canvas loaded, the scripted mock model, and a pty
# that keeps the bytes a terminal consumes. Isolated: each file gets a throwaway agent dir and temp root, so your
# settings, sessions and other extensions are untouched.
# Usage: test/run.sh [t_svg_picture.py ...]   (no argument runs every check file)
# PI_FLUID=<pi-fluid checkout> adds the check that needs the real pi-fluid loaded; see test/README.md.
set -euo pipefail
cd "$(dirname "$0")"
CANVAS_ROOT="$(mktemp -d)"
source ../testkit/isolate.sh "$CANVAS_ROOT"
export MOCK_PORT="${MOCK_PORT:-18765}"
export MOCK_LOG="$CANVAS_ROOT/mock.log"
cleanup() {
	kill_tmux_servers
	[ -n "${SERVER:-}" ] && kill "$SERVER" 2>/dev/null || true
	rm -rf "$CANVAS_ROOT"
}
trap cleanup EXIT
node ../testkit/mock-server.mjs & SERVER=$!
sleep 0.5
FLUID_CHECK=()
if [ -n "${PI_FLUID:-}" ]; then
	FLUID_CHECK=(t_reveal_order.py)
else
	echo "e2e: PI_FLUID unset, skipping t_reveal_order.py (the check with the real pi-fluid)"
fi
if [ $# -gt 0 ]; then run_files "$@"; else run_files t_svg_picture.py t_figures.py t_card.py t_codemode_live.py t_picture_off.py t_settings.py "${FLUID_CHECK[@]}"; fi
if grep -q . "$CANVAS_ROOT"/*/pi.err 2>/dev/null; then
	echo "pi stderr:"
	cat "$CANVAS_ROOT"/*/pi.err
	exit 1
fi
echo "e2e: all passed"
