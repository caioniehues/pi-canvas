"""A pi with canvas figures loaded, against the scripted mock model.

`start()` gives a pi on its own pty, for a check about the bytes a terminal consumes; `start_tmux()` gives a pi in the
check's tmux session, for a check about what a user reads. Both read this check's agent dir (PI_CODING_AGENT_DIR), so
`write_settings()` decides what pi's settings say. A check that needs the real pi-fluid passes `fluid_args()` as
`extra`. Run the check files through test/run.sh.
"""
import json, os, shlex
from harness import check, finish, send, start_pi, typed, wait_for  # noqa: F401  (a check file imports only this module)
from capture import Pi

ROOT = os.path.dirname(os.path.dirname(os.path.realpath(__file__)))
TEST_ROOT = os.environ["TEST_ROOT"]
AGENT = os.environ["PI_CODING_AGENT_DIR"]
PI_ERR = os.path.join(TEST_ROOT, "pi.err")
ARGV = [
    "pi", "--offline", "--no-mcp", "--no-session", "--no-extensions",
    "-e", os.path.join(ROOT, "figures.ts"),
    "-e", os.path.join(ROOT, "testkit", "mock-provider.ts"),
    "--model", "mock/burst",
]
PI_FLUID = os.environ.get("PI_FLUID", "")
_scripts = 0

def script(steps):
    """Write one scripted reply per model turn and return the prompt that asks for them."""
    global _scripts
    _scripts += 1
    path = os.path.join(TEST_ROOT, f"steps-{_scripts}.json")
    with open(path, "w") as f:
        json.dump(steps, f)
    return f"script {path}"

def write_settings(settings):
    """Put pi's settings in this check's agent dir; every pi started here reads them."""
    with open(os.path.join(AGENT, "settings.json"), "w") as f:
        json.dump(settings, f)

def write_fluid_settings(settings):
    """Put pi-fluid's settings in this check's agent dir: pi-fluid reads fluid.json from the agent dir."""
    with open(os.path.join(AGENT, "fluid.json"), "w") as f:
        json.dump(settings, f)

def write_canvas(contents):
    """Put canvas.json in this check's agent dir, as the user or /canvas writes it; a string is written as it is."""
    with open(os.path.join(AGENT, "canvas.json"), "w") as f:
        f.write(contents if isinstance(contents, str) else json.dumps(contents))

def cards_args():
    """pi's `-e` for canvas's cards entry, for a check about what a tool call draws."""
    return ["-e", os.path.join(ROOT, "cards.ts")]

def codemode_args():
    """pi's `-e` for its own codemode extension, which `--no-extensions` drops, and the tools that turn it on."""
    return ["-e", os.path.join(ROOT, "test", "codemode-extension.ts"), "--tools", "read,bash,codemode"]

def fluid_args():
    """pi's `-e` for the pi-fluid checkout in PI_FLUID: a Figure's wait is pi-fluid's to show (test/README.md)."""
    if not PI_FLUID:
        raise RuntimeError("PI_FLUID is unset: name the pi-fluid checkout to load (test/README.md)")
    return ["-e", os.path.join(PI_FLUID, "index.ts")]

def start(protocol="kitty", extra=()):
    """A fresh pi on its own pty, canvas loaded, the image capability forced (pi has none under tmux)."""
    pi = Pi(ARGV + list(extra), cwd=TEST_ROOT, err_path=PI_ERR,
            env={"PI_CODING_AGENT_DIR": AGENT, "PI_IMAGE_PROTOCOL": protocol})
    pi.wait_for(lambda data: b"burst" in data or b"Trust project folder?" in data,
                timeout=25, what="pi's footer")
    if "Trust project folder?" in pi.text():
        pi.close()
        raise RuntimeError(f"pi asked to trust {TEST_ROOT}")
    return pi

def start_tmux(protocol="kitty", width=130, height=45, extra=()):
    """A fresh pi in this check's tmux session, canvas loaded, the image capability forced."""
    args = " ".join(shlex.quote(a) for a in (ARGV + list(extra))[1:])
    start_pi(TEST_ROOT, args, PI_ERR, env=f"PI_CODING_AGENT_DIR={AGENT} PI_IMAGE_PROTOCOL={protocol}",
             width=width, height=height)
