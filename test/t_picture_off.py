"""With pi's `terminal.showImages` off, the same reply draws no picture and keeps the fence code.

The pty check proves no picture is sent while the terminal can still draw one; the tmux check proves the user reads the
fence instead. Run through test/run.sh.
"""
from canvas_pi import *

DIAGRAM = '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="60"><rect width="120" height="60" fill="#3355ff"/></svg>'
FENCE = "```svg\n" + DIAGRAM + "\n```"
REPLY = f"Here is a diagram:\n\n{FENCE}\n\nDone."

write_settings({"terminal": {"showImages": False}})
pi = start()
try:
    pi.ask(script([{"text": REPLY}]), "Done.")
    pi.settle()
    sent = pi.pictures()
    check("with images off in pi settings, no picture is sent", sent == 0,
          f"pictures sent: {sent}; the screen held:\n{pi.text()[-1500:]}")
finally:
    pi.close()

start_tmux()
typed(script([{"text": REPLY}]))
screen = wait_for(r"Done\.")
check("with images off in pi settings, the reply shows the fence code",
      "```svg" in screen and "<rect" in screen, screen[-1500:])
finish()
