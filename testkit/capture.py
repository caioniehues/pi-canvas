"""A pi on its own pty: the capture that keeps the bytes a terminal consumes.

A Kitty graphics terminal reads the APC sequences that carry a picture and keeps no record of them, so
`tmux capture-pane` and `rex capture --format=vt` show the cells and never the sequence. A pty the test owns returns
every byte pi wrote, so a check can count the pictures the terminal received. Use tmux (harness.py) for anything about
text: fallbacks, code, warnings, ordering.
"""
import fcntl
import os
import pty
import re
import select
import struct
import subprocess
import termios
import threading
import time

# The escape sequences a terminal acts on instead of showing: CSI, OSC, the Kitty APC and the charset and keypad
# switches. Stripping the APC keeps a picture's base64 payload out of a text assertion.
ANSI = re.compile(
    r"\x1b\[[0-9;]*[A-Za-z]"
    r"|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)"
    r"|\x1b_G[^\x1b]*(?:\x1b\\|\x07)"
    r"|\x1b[()][A-Za-z0-9]"
    r"|\x1b[=>]"
)


class Timeout(Exception):
    pass


def plain(data):
    """The bytes a user reads: every escape sequence removed."""
    return ANSI.sub("", data.decode("utf-8", "replace"))


class Pi:
    """One pi on a pty the check owns. `bytes()` is the whole stream; `text()` is what a user would read."""

    def __init__(self, argv, env=None, cwd=None, cols=120, rows=40, err_path=None):
        master, slave = pty.openpty()
        # pi lays out against the window size, so set it before the first render.
        fcntl.ioctl(slave, termios.TIOCSWINSZ, struct.pack("HHHH", rows, cols, 0, 0))
        error = open(err_path, "ab") if err_path else slave
        self.proc = subprocess.Popen(
            argv,
            cwd=cwd,
            stdin=slave,
            stdout=slave,
            stderr=error,
            env={
                **os.environ,
                "TERM": "xterm-256color",
                "COLUMNS": str(cols),
                "LINES": str(rows),
                **(env or {}),
            },
            close_fds=True,
            start_new_session=True,
        )
        os.close(slave)
        if err_path:
            error.close()
        self.master = master
        self._stream = bytearray()
        self._lock = threading.Lock()
        # A full pty buffer stalls pi, so read in the background from the first byte.
        threading.Thread(target=self._drain, daemon=True).start()

    def _drain(self):
        while True:
            ready, _, _ = select.select([self.master], [], [], 0.2)
            if not ready:
                if self.proc.poll() is not None:
                    return
                continue
            try:
                chunk = os.read(self.master, 65536)
            except OSError:
                return
            if not chunk:
                return
            with self._lock:
                self._stream += chunk

    def bytes(self):
        with self._lock:
            return bytes(self._stream)

    def text(self):
        return plain(self.bytes())

    def wait_for(self, predicate, timeout=25, what="the reply"):
        """Poll the stream until predicate(bytes) holds; fail with the last screen when it does not."""
        end = time.time() + timeout
        while time.time() < end:
            data = self.bytes()
            if predicate(data):
                return data
            if self.proc.poll() is not None:
                break
            time.sleep(0.05)
        raise Timeout(f"timeout waiting for {what}; the screen held:\n{self.text()[-2000:]}")

    def type(self, value):
        """Type into pi's editor and press Enter, as a user does."""
        os.write(self.master, value.encode() + b"\r")

    def ask(self, prompt, reply, timeout=30):
        """Type a prompt and wait for `reply` to arrive.

        pi takes text before its startup finishes, but submits only once its editor is ready: a prompt typed during
        startup waits in the editor, and the first Enter only reports that startup is in progress. Press Enter again
        every two seconds until the reply arrives; an Enter on an empty editor does nothing.
        """
        return self.ask_until(prompt, lambda data: reply in plain(data), timeout, f"{reply!r}")

    def ask_until(self, prompt, reached, timeout=30, what="the stream"):
        """Type a prompt and return the bytes the moment `reached(bytes)` first holds.

        The predicate reads the whole stream written so far, so a caller can keep what the screen held at that
        instant: `ask_until` is how a check sees an ordering, not only an arrival. Enter is re-pressed as `ask` does.
        """
        self.type(prompt)
        end = time.time() + timeout
        next_enter = time.time() + 2
        while time.time() < end:
            data = self.bytes()
            if reached(data):
                return data
            if time.time() >= next_enter:
                os.write(self.master, b"\r")
                next_enter = time.time() + 2
            if self.proc.poll() is not None:
                break
            time.sleep(0.05)
        raise Timeout(f"timeout waiting for {what}; the screen held:\n{self.text()[-2000:]}")

    def settle(self, seconds=1.0):
        """Let the last redraws arrive, so a count of pictures includes them."""
        time.sleep(seconds)

    def pictures(self):
        """How many pictures the terminal received.

        pi also sends image deletions (`\\x1b_Ga=d`), one of them when it enters the alternate screen, so count only
        the `a=T` transmissions: the sequences that carry a picture.
        """
        return self.bytes().count(b"\x1b_Ga=T")

    def close(self):
        self.proc.terminate()
        try:
            self.proc.wait(5)
        except subprocess.TimeoutExpired:
            self.proc.kill()
        try:
            os.close(self.master)
        except OSError:
            pass
