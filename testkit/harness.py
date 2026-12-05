"""pi in tmux: a private server that gives each check its own agent dir and screen.

Copied from pi-fluid's testkit/harness.py (MIT) and adapted to canvas: the module and session names, and pi-fluid's
streaming-pacing helpers dropped (canvas checks nothing about pacing). Use it for what a user reads on screen; use
capture.py for the pictures a terminal consumes.
"""
import subprocess, time, re, json, sys, os, traceback
if not os.environ.get("TMUX_TMPDIR") or os.environ.get("TMUX"):
    raise SystemExit("run this through its test/run.sh: it sources testkit/isolate.sh for a private tmux server")
S = os.environ.get("TMUX_SESSION", "canvastest")
TMUX_CONF = os.path.join(os.path.dirname(os.path.realpath(__file__)), "tmux.conf")  # realpath: suites import a symlink
results = []

class Timeout(Exception):
    pass

def check(name, ok, detail=""):
    results.append((name, ok))
    print(("  ✓ " if ok else "  ✗ ") + name + ("" if ok else f"\n    {detail}"))

def finish():
    """Print the summary line and exit: 0 only when every check passed."""
    failed = [n for n, ok in results if not ok]
    print(f"\n{len(results) - len(failed)}/{len(results)} passed")
    sys.exit(1 if failed else 0)

def _stopped(kind, error, tb):
    """An uncaught error (a wait_for timeout, a failed assert) becomes a failed check, so the summary still prints."""
    traceback.print_exception(kind, error, tb)
    check(f"stopped early: {str(error).splitlines()[0] if str(error) else kind.__name__}", False,
          "the checks after this one did not run; the screen at the time is above")
    finish()
sys.excepthook = _stopped

def sh(*a): return subprocess.run(a, capture_output=True, text=True).stdout
def cap(esc=False): return sh("tmux", "capture-pane", "-p", *(["-e"] if esc else []), "-t", S)
def send(*keys): subprocess.run(["tmux", "send-keys", "-t", S, *keys])

def editor_text():
    """What pi's editor holds: the lines between the last two full-width rules on screen; None when none show."""
    lines = cap().splitlines()
    rules = [i for i, line in enumerate(lines) if line.strip() and set(line.strip()) == {"─"}]
    return "\n".join(lines[rules[-2] + 1:rules[-1]]) if len(rules) >= 2 else None

def typed(text, timeout=12):
    """Types text into pi's editor and submits it, and returns only once the editor is empty.

    Two things keep the same Enter from submitting. pi takes text during startup and puts it back in the editor with
    "Startup is still in progress", and a completion menu for a path takes Enter to complete the path. Both leave the
    draft in the editor, so press Enter again until the editor is empty. A completion that rewrote the draft is never
    submitted: one Ctrl+C clears it (Ctrl+C twice in half a second would exit pi) and the text is typed again.
    """
    deadline = time.time() + timeout
    rewrites = 0
    while time.time() < deadline:
        send("-l", text); time.sleep(0.2)
        while time.time() < deadline:
            send("Enter")
            t0 = time.time()
            while time.time() - t0 < 1:
                held = editor_text()
                if held is None or not held.strip(): return
                time.sleep(0.05)
            if text[:40] in held:  # a long line wraps in the editor: its start is enough
                continue
            rewrites += 1
            if rewrites > 2:
                raise RuntimeError(f"pi's completion rewrote {text!r} into {held.strip()!r} three times")
            send("C-c"); time.sleep(0.7)
            break
    raise RuntimeError(f"pi did not take {text!r}: the editor still holds {held.strip()!r}")


def tmux_alive():
    """Whether the check's tmux session still exists: a pi that crashed takes its pane with it."""
    return subprocess.run(["tmux", "-f", TMUX_CONF, "has-session", "-t", S],
                          capture_output=True).returncode == 0

def wait_for(pat, timeout=25):
    """Waits for a pattern on the screen, and fails at once when pi's session is gone: a crashed pi would otherwise
    look like a slow one for the whole timeout."""
    t = time.time()
    while time.time() - t < timeout:
        c = cap()
        if re.search(pat, c): return c
        if not tmux_alive():
            raise Timeout(f"pi's session ended while waiting for {pat!r}\n" + c)
        time.sleep(0.05)
    raise Timeout(f"timeout waiting for {pat!r}\n" + cap())

def write_mock_models(agent_dir):
    """Declare the mock provider in agent_dir's models.json, so every pi using agent_dir reaches the mock model,
    subagents included. Models: mock/burst (priced, so cost columns show) and mock/other."""
    model = lambda id, cost: {"id": id, "name": id.title(), "reasoning": True, "input": ["text"], "contextWindow": 128000, "maxTokens": 8192,
                              "cost": {"input": cost, "output": 2 * cost, "cacheRead": 0, "cacheWrite": 0}}
    provider = {"name": "Mock", "baseUrl": f"http://127.0.0.1:{os.environ.get('MOCK_PORT', '18765')}/v1", "apiKey": "mock-key",
                "api": "openai-completions", "compat": {"supportsReasoningEffort": True}, "models": [model("burst", 1000), model("other", 0)]}
    with open(os.path.join(agent_dir, "models.json"), "w") as f:
        json.dump({"providers": {"mock": provider}}, f)

def start_pi(cwd, args, err, timeout=15, env="", width=130, height=45):
    """Start pi in a fresh session S of the private tmux server: `cd cwd && env <env> pi <args> 2>>err`, wait for
    "burst" (the mock model in the footer), failing at once if pi asks to trust cwd (a .pi there with settings or
    resources needs -na or -a in args), then fail unless the started pi's own environment names PI_CODING_AGENT_DIR:
    the only proof it is not reading another agent dir, since suites write there themselves."""
    agent = os.environ["PI_CODING_AGENT_DIR"]
    # the old session goes only once the new one exists: a server whose last session is killed exits, and a new session
    # started meanwhile fails with "server exited unexpectedly"
    sh("tmux", "rename-session", "-t", S, f"{S}-old")
    # a server started here reads testkit's tmux.conf, not the user's, whose keys and status line would change the screen
    subprocess.run(["tmux", "-f", TMUX_CONF, "new-session", "-d", "-s", S, "-x", str(width), "-y", str(height),
                    f"cd '{cwd}' && env {env} pi {args} 2>>{err}"])
    sh("tmux", "kill-session", "-t", f"{S}-old")
    screen = wait_for(r"burst|Trust project folder\?", timeout)
    if "Trust project folder?" in screen:
        raise RuntimeError(f"pi asked to trust {cwd}, whose .pi holds settings or resources: pass -na (or -a) in start_pi's args")
    time.sleep(1)
    shell = sh("tmux", "list-panes", "-t", S, "-F", "#{pane_pid}").strip()
    agent_dirs = []
    for pid in sh("pgrep", "-P", shell).split():
        try:
            argv = open(f"/proc/{pid}/cmdline", "rb").read().split(b"\0")
            environ = open(f"/proc/{pid}/environ", "rb").read().split(b"\0")
        except FileNotFoundError:
            continue
        if any(os.path.basename(a) == b"pi" for a in argv[:2]):
            agent_dirs += [e.split(b"=", 1)[1].decode() for e in environ if e.startswith(b"PI_CODING_AGENT_DIR=")] or ["(unset)"]
    if agent_dirs != [agent]:
        raise RuntimeError(f"the started pi is reading another agent dir: {agent_dirs or 'no pi found'}, not {agent}")
