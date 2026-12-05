"""canvas.json is read by the pi that loads canvas: with figures off a reply keeps pi's drawing, and a bad file
gives one warning on screen while the defaults draw.

The pty check proves what a terminal receives; the tmux check proves what the user reads. Run through test/run.sh.
"""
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

# A malformed file: one warning names the file, and the defaults draw.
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
finish()
