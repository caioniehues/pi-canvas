"""A real reply with a Chart fence, with a table of numbers, and with a local image each sends a Kitty picture.

The pty keeps the bytes a terminal consumes, so a picture is one `ESC _ G` transmission; a reply that only draws the
fence code or the plain table sends none. Run through test/run.sh.
"""
import shutil

from canvas_pi import *

CHART = "\n".join(
    [
        "```chart",
        "type: bar",
        "title: Monthly net change",
        "data:",
        "Jan -8",
        "Feb 5",
        "Mar 12",
        "```",
    ]
)
TABLE = "\n".join(
    [
        "| Day | Requests |",
        "| --- | -------- |",
        "| Mon | 12       |",
        "| Tue | 30       |",
        "| Wed | 41       |",
    ]
)
# A 120x60 PNG, like an agent's plot; the reply names it relative to the session's working directory.
shutil.copyfile(os.path.join(ROOT, "src", "figures", "fixtures", "plot.png"), os.path.join(TEST_ROOT, "plot.png"))
IMAGE = "![trend](plot.png)"


def sent_pictures(pi, reply):
    pi.ask(script([{"text": f"{reply}\n\nDone."}]), "Done.")
    pi.settle()
    return pi.pictures(), pi.text()


pi = start()
try:
    sent, screen = sent_pictures(pi, f"Net change:\n\n{CHART}")
    check("a reply with a Chart fence sends a Kitty picture", sent >= 1,
          f"pictures sent: {sent}; the screen held:\n{screen[-1500:]}")
finally:
    pi.close()

pi = start()
try:
    sent, screen = sent_pictures(pi, f"Requests per day:\n\n{TABLE}")
    check("a reply with a table of numbers sends its Table chart as a Kitty picture", sent >= 1,
          f"pictures sent: {sent}; the screen held:\n{screen[-1500:]}")
finally:
    pi.close()

pi = start()
try:
    sent, screen = sent_pictures(pi, IMAGE)
    check("a reply naming a local image sends a Kitty picture", sent >= 1,
          f"pictures sent: {sent}; the screen held:\n{screen[-1500:]}")
finally:
    pi.close()
finish()
