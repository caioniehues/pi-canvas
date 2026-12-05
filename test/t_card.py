"""A scripted bash call draws a Card: the frame with the call in the top border and its facts in the bottom border.

The tmux capture is what a user reads, so the check looks for the border glyphs, the call's output and the `Wall` fact
the bottom border carries. Run through test/run.sh.
"""
from canvas_pi import *

start_tmux(extra=cards_args())
typed(script([{"tools": [{"name": "bash", "args": {"command": "echo hello-from-card"}}]}, {"text": "Card done."}]))
screen = wait_for(r"Card done\.")
check("a bash call draws a framed Card with its command", "╭" in screen and "Bash" in screen,
      screen[-1500:])
check("the Card's body holds the command's output", "hello-from-card" in screen, screen[-1500:])
check("the Card's bottom border holds the Wall fact", "╰" in screen and "Wall:" in screen,
      screen[-1500:])
finish()
