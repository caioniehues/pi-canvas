"""A running codemode script shows what it printed so far, before the script ends, and keeps its nested call's row.

pi's codemode sandbox keeps a script's output until the script ends; canvas reads it from the sandbox worker. The
script prints a line, waits on a slow bash call, then prints another, so the tmux capture taken during the wait shows
the first line in the card's Output section and not the second. pi's live result for the finished script has no
nestedCalls record, so the bash row after the reply comes from the events canvas kept. Run through test/run.sh.
"""
from canvas_pi import *

start_tmux(extra=cards_args() + codemode_args())
code = ('// Print around a wait\nconsole.log("live-before-wait");\n'
        'await tools.bash({ command: "sleep 3" });\nconsole.log("live-after-wait");')
typed(script([{"tools": [{"name": "codemode", "args": {"code": code}}]}, {"text": "Script done."}]))
during = wait_for(r"│ live-before-wait")
check("a running script's card shows the line it printed before the wait",
      "Output" in during and "│ live-before-wait" in during, during[-2000:])
check("the line printed after the wait is not there yet", "│ live-after-wait" not in during, during[-2000:])
after = wait_for(r"Script done\.")
check("the finished card shows both lines", "│ live-before-wait" in after and "│ live-after-wait" in after,
      after[-2000:])
check("the finished card keeps the nested bash call's row", "✔ $ sleep 3" in after, after[-2000:])
finish()
