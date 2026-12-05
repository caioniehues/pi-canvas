# Figures wait for pi-fluid's reveal

pi-fluid shows streaming reply text a little at a time, but canvas finds a closed **SVG fence** or **Chart fence** in the raw message, so a **Figure** could appear before the text above it. pi-fluid therefore publishes a small read-only signal on `globalThis` that tells whether a given `Markdown` has shown all its text, and canvas holds each **Figure** until the Markdown run above it is fully shown. Without pi-fluid, the signal is absent and **Figures** appear when their fence closes.

The signal is `globalThis.__piFluid.reveal`, a frozen `{version: 1, shown(component)}` where `component` is the pi-tui
`Markdown` canvas built for the text run above the Figure. canvas asks it in the Figure's `render`, so pi-fluid's own
tick is the frame that draws the picture; it starts no timer. A missing signal, a `version` canvas does not know, a
`shown` that is not a function and a `shown` that throws all mean "pi-fluid absent". pi-fluid documents the same
contract in its README ("For other extensions: the reveal signal").

## Considered Options

- **Show Figures only when the message is complete** (oh-my-pi's choice). Rejected: a long reply would hold every picture to the end.
- **Accept that Figures can appear early.** Rejected: a picture above unrevealed text looks like a rendering bug.

## Consequences

- The signal is a contract between two repos. A change to its name or shape needs a change in both; canvas treats a missing or malformed signal as "pi-fluid absent".
