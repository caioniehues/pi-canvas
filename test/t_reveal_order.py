"""A streamed reply sends its picture only after the text above it is on screen, with the real pi-fluid loaded.

pi-fluid reveals a reply a little behind the arrivals, so the fence's closing line is drawn while the end of the text
above it is still hidden (ADR 0003). canvas holds the Figure until pi-fluid reports that text shown. The mock delivers
this reply in bursts, as a provider does, and the check reads the pty stream it left: the picture's bytes must come
after the last word of the text above, or the picture was drawn too early.

`PI_FLUID` names the pi-fluid checkout to load; see test/README.md. Run through test/run.sh.
"""
from capture import plain
from canvas_pi import *

# A small diagram, so the fence's closing line can share a burst with the last word above the fence.
DIAGRAM = '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40"/>'
FENCE = "```svg\n" + DIAGRAM + "\n```"
# One word, so it reaches the terminal whole: it is the last thing the text above the fence says.
END = "endofabovemarker"
# The mock's "chunked" script step sends this many characters per burst.
CHUNK = 85
TAIL = f"\n\n{FENCE}"
ABOVE = "A paragraph above the picture, long enough that pi-fluid is still revealing it. " * 6
# Grow the paragraph until the closing fence arrives in the same burst as its last word: pi-fluid then has no time to
# catch up before the fence closes, which is the moment canvas must hold the Figure.
while (len(ABOVE) + len(END) - 1) % CHUNK + len(TAIL) >= CHUNK:
    ABOVE += "padding words "
REPLY = f"{ABOVE}{END}{TAIL}\n\nDone."

# A Reveal that trails the arrivals by half a second makes the order visible without reaching the lag limit where
# pi-fluid speeds up to catch the backlog.
write_fluid_settings({"stream": {"enabled": True, "latencyMs": 500}})

pi = start(extra=fluid_args())
try:
    pi.ask(script([{"text": REPLY, "chunked": True}]), "Done.")
    pi.settle()
    data = pi.bytes()
    picture = data.find(b"\x1b_Ga=T")
    # The text above may be drawn again later (a full redraw repeats it); what matters is the screen when the picture
    # was sent, so look for the word only in the bytes before it.
    above = data.rfind(END.encode(), 0, picture) if picture >= 0 else -1
    check("the reply's picture is sent", picture >= 0,
          f"no picture in the stream; the screen held:\n{plain(data)[-1500:]}")
    check("the picture is sent only after the text above it is on screen", above >= 0,
          f"the picture came at byte {picture} with no text above it yet; the screen held:\n{plain(data)[-1500:]}")
    # A sanity check that pi-fluid drew this run: its summary line is part of the same screen.
    check("pi-fluid drew the run", "Worked for" in plain(data), plain(data)[-800:])
finally:
    pi.close()
finish()
