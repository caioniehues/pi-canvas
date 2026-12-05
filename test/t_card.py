"""A scripted bash call draws a Card: the call in the top border and its facts in the bottom border.

The tmux capture is what a user reads, so the check reads the two border rows: the command in the top one, and `Wall`,
`Timeout` and `Exit` in the bottom one. Run through test/run.sh.
"""
from canvas_pi import *

start_tmux(extra=cards_args())
typed(script([{"tools": [{"name": "bash", "args": {"command": "echo hello-from-card | tr a-z A-Z"}}]}, {"text": "Card done."}]))
screen = wait_for(r"Card done\.")
rows = screen.splitlines()
top = next((row for row in rows if "╭" in row), "")
bottom = next((row for row in rows if "╰" in row), "")
check("a bash call draws a framed Card with its command in the top border",
      "Bash: echo hello-from-card" in top, screen[-1500:])
check("the Card's body holds the command's output", "HELLO-FROM-CARD" in screen, screen[-1500:])
check("the Card's bottom border holds Wall, Timeout and the exit code",
      "Wall:" in bottom and "Timeout: none" in bottom and "Exit: 0" in bottom, bottom)
finish()
