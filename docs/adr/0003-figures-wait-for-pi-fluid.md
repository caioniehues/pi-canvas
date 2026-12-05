# Figures wait for pi-fluid's reveal

pi-fluid shows streaming reply text a little at a time, but canvas finds a closed **SVG fence** or **Chart fence** in the raw message, so a **Figure** could appear before the text above it. pi-fluid therefore publishes a small read-only signal on `globalThis` that tells whether a given `Markdown` has shown all its text, and canvas holds each **Figure** until the Markdown run above it is fully shown. Without pi-fluid, the signal is absent and **Figures** appear when their fence closes.

## Considered Options

- **Show Figures only when the message is complete** (oh-my-pi's choice). Rejected: a long reply would hold every picture to the end.
- **Accept that Figures can appear early.** Rejected: a picture above unrevealed text looks like a rendering bug.

## Consequences

- The signal is a contract between two repos. A change to its name or shape needs a change in both; canvas treats a missing or malformed signal as "pi-fluid absent".
