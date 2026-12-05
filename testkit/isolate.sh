# shellcheck shell=bash
# Copied from pi-fluid's testkit/isolate.sh (MIT) and renamed for canvas: same isolation, same run_files.
# Sourced by every suite's run.sh that drives pi in tmux: isolate.sh "<the suite's temp root>".
# Gives the suite a throwaway agent dir (the one ./check hands over, or <root>/agent) and a private tmux server
# under <root>/tmux. A tmux pane takes its environment from the server, not from whoever opens it, so on a shared
# server a pi would lose MOCK_PORT and PI_CODING_AGENT_DIR and read the real agent dir. Stop the servers in the
# suite's cleanup with `kill_tmux_servers`; with TMUX_TMPDIR exported that only reaches the private ones.
export PI_CODING_AGENT_DIR="${PI_CODING_AGENT_DIR:-$1/agent}"
export TMUX_TMPDIR="$1/tmux"
isolate_root="$1"
unset TMUX
mkdir -p "$PI_CODING_AGENT_DIR" "$TMUX_TMPDIR"

# run_files <file.py>...: runs the check files at once, each with its own agent dir, tmux server and temp root
# (TEST_ROOT) under <root>/<file>, sharing the suite's mock; then prints their outputs in order. Fails when any did.
run_files() {
	local files=("$@") pids=() file i failed=0
	for file in "${files[@]}"; do
		mkdir -p "$isolate_root/$file/agent" "$isolate_root/$file/tmux"
		TEST_ROOT="$isolate_root/$file" PI_CODING_AGENT_DIR="$isolate_root/$file/agent" TMUX_TMPDIR="$isolate_root/$file/tmux" \
			TMUX_SESSION="${file%.py}" python3 "$file" >"$isolate_root/$file/output" 2>&1 &
		pids+=($!)
	done
	for i in "${!files[@]}"; do
		wait "${pids[$i]}" || failed=1
		echo "== ${files[$i]}"
		cat "$isolate_root/${files[$i]}/output"
	done
	return "$failed"
}

kill_tmux_servers() {
	local dir
	for dir in "$TMUX_TMPDIR" "$isolate_root"/*/tmux; do
		TMUX_TMPDIR="$dir" tmux kill-server 2>/dev/null || true
	done
}
