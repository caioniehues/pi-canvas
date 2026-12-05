# canvas

canvas changes how pi draws assistant replies and tool calls in the terminal, in the style of oh-my-pi. It adds pictures and cards; it does not change what the session or the model context holds.

## Figures

**Figure**:
A picture that canvas draws in a reply in place of, or after, a block of the reply's Markdown.
_Avoid_: image block, graphic, illustration

**SVG fence**:
A fenced code block with the language `svg`, drawn as a **Figure**.

**Chart fence**:
A fenced code block with the language `chart` that describes a chart in a short text format, drawn as a **Figure**.
_Avoid_: chart block, unicode chart

**Table chart**:
A **Figure** that canvas adds after a Markdown table whose columns hold numbers.
_Avoid_: autograph, auto chart

**Local image**:
A Markdown image whose target is a file on this machine, drawn as a **Figure**.

**Text fallback**:
What a reply shows in place of a **Figure** when the terminal cannot draw pictures.

**Prompt hint**:
The short text that tells the model which **Figures** it can ask for.

## Cards

**Card**:
The framed drawing of one tool call: the call in the top border, the result in the body, and its facts in the bottom border.
_Avoid_: tool box, tool row

**Codemode card**:
A **Card** for a codemode script, with one row for each tool call the script makes and, while the script runs, the output it printed so far.

**Generic card**:
The **Card** for a tool that has no card of its own, such as an MCP tool.

## Safety

**Internals check**:
The report of which pi internals canvas found, and which parts it switched off because one is missing.
_Avoid_: probe, compatibility check
