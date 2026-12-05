#!/usr/bin/env bash
# End-to-end checks for canvas against the installed pi: real pi, canvas loaded, the scripted mock model, and a pty
# that keeps the bytes a terminal consumes. Isolated: each file gets a throwaway agent dir and temp root, so your
# settings, sessions and other extensions are untouched.
# Usage: test/run.sh [t_svg_picture.py ...]   (no argument runs every check file)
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
if [ $# -gt 0 ]; then run_files "$@"; else run_files t_svg_picture.py t_picture_off.py t_settings.py; fi
if grep -q . "$CANVAS_ROOT"/*/pi.err 2>/dev/null; then
	echo "pi stderr:"
	cat "$CANVAS_ROOT"/*/pi.err
	exit 1
fi
echo "e2e: all passed"
