"""canvas.json is read by the pi that loads canvas: with figures off a reply keeps pi's drawing, a bad file gives one
warning on screen while the defaults draw, and "/canvas" changes the file the next reply follows.

The pty check proves what a terminal receives; the tmux check proves what the user reads. Run through test/run.sh.
"""
import json
import os
import time

from canvas_pi import *

DIAGRAM = '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="60"><rect width="120" height="60" fill="#3355ff"/></svg>'
FENCE = "```svg\n" + DIAGRAM + "\n```"
REPLY = f"Here is a diagram:\n\n{FENCE}\n\nDone."

# figures.enabled false: the fence stays code.
write_canvas({"figures": {"enabled": False}})
pi = start()
try:
    pi.ask(script([{"text": REPLY}]), "Done.")
    pi.settle()
    sent = pi.pictures()
    check("with figures.enabled false, no picture is sent", sent == 0,
          f"pictures sent: {sent}; the screen held:\n{pi.text()[-1500:]}")
finally:
    pi.close()

start_tmux()
typed(script([{"text": REPLY}]))
screen = wait_for(r"Done\.")
check("with figures.enabled false, the reply shows the fence code",
      "```svg" in screen and "<rect" in screen, screen[-1500:])

# A malformed file: a warning names the file, and the defaults draw.
write_canvas('{ "figures": ')
pi = start()
try:
    pi.ask(script([{"text": REPLY}]), "Done.")
    pi.settle()
    text = pi.text()
    check("a malformed canvas.json shows a warning that names the file",
          "canvas.json has an invalid value" in text, text[-1500:])
    sent = pi.pictures()
    check("a malformed canvas.json keeps the defaults, so the fence draws", sent >= 1,
          f"pictures sent: {sent}; the screen held:\n{pi.text()[-1500:]}")
finally:
    pi.close()

# "/canvas" in a real session: the list opens, a row changes the file, and the next reply follows it.
write_canvas({"figures": {"enabled": True}})
start_tmux()
typed("/canvas")
screen = wait_for(r"Table charts")
check("/canvas opens the settings list", "Figures" in screen, screen[-1500:])
send("Enter")
send("Escape")
time.sleep(0.5)
with open(os.path.join(AGENT, "canvas.json")) as f:
    saved = json.load(f)
check("/canvas writes figures.enabled false to canvas.json", saved["figures"]["enabled"] is False, str(saved))
typed(script([{"text": REPLY}]))
screen = wait_for(r"Done\.")
check("the reply after /canvas follows the new value, so the fence stays code",
      "```svg" in screen and "<rect" in screen, screen[-1500:])
finish()
