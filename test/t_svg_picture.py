"""A reply with a closed SVG fence sends a Kitty picture; a reply without one sends none.

The check reads a pty the test owns: a terminal that can draw pictures consumes the `ESC _ G` sequences and keeps no
record of them, so this is the only capture that still holds them. Run through test/run.sh.
"""
from canvas_pi import *

DIAGRAM = '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="60"><rect width="120" height="60" fill="#3355ff"/></svg>'
FENCE = "```svg\n" + DIAGRAM + "\n```"

pi = start()
try:
    pi.ask(script([{"text": f"Here is a diagram:\n\n{FENCE}\n\nDone."}]), "Done.")
    pi.settle()
    sent = pi.pictures()
    check("a reply with an SVG fence sends a Kitty picture", sent >= 1,
          f"pictures sent: {sent}; the screen held:\n{pi.text()[-1500:]}")
finally:
    pi.close()

pi = start()
try:
    pi.ask(script([{"text": "Just words, no picture.\n\nDone."}]), "Done.")
    pi.settle()
    sent = pi.pictures()
    check("a reply without an SVG fence sends no picture", sent == 0,
          f"pictures sent: {sent}; the screen held:\n{pi.text()[-1500:]}")
finally:
    pi.close()
finish()
