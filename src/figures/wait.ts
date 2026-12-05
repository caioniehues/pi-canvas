/**
 * A Figure waits until pi-fluid has shown the text above it (ADR 0003).
 *
 * pi-fluid publishes a small read-only signal on `globalThis.__piFluid.reveal` that answers whether a given Markdown
 * component has drawn all its text. Canvas owns the Markdown run above each Figure, so it asks that signal on every
 * frame: while the answer is no, the Figure draws its source instead of its picture, and the frame that finishes the
 * run also draws the picture. A missing or malformed signal means pi-fluid is absent, and the Figure draws as soon as its fence
 * closes.
 */
import type { Component } from "@earendil-works/pi-tui";

/** The signal pi-fluid publishes. A consumer that does not know `version` treats the signal as absent. */
interface RevealSignal {
  readonly version: number;
  shown(component: object): boolean;
}

/** The process-wide pi-fluid global, shared across `/reload`. */
const GLOBALS = globalThis as {
  __piFluid?: { readonly reveal?: unknown } | undefined;
};

/**
 * Whether the given Markdown has drawn all its text. True also when pi-fluid is absent, when its signal is malformed,
 * and when the signal throws: a Figure never gets stuck behind a signal canvas cannot read.
 */
export function fullyShown(run: object | undefined): boolean {
  if (run === undefined) return true;
  const signal = GLOBALS.__piFluid?.reveal;
  if (signal === null || typeof signal !== "object") return true;
  const { version, shown } = signal as Partial<RevealSignal>;
  if (version !== 1 || typeof shown !== "function") return true;
  try {
    return shown(run) !== false;
  } catch {
    return true;
  }
}

/**
 * A Figure that waits: the picture once the Markdown run above it is fully shown, its source before that.
 *
 * `render` asks the signal each frame. pi-fluid's own tick redraws the tree, so the frame that finishes the run above
 * is the frame that draws the picture; canvas starts no timer.
 */
export class WaitedFigure implements Component {
  /** The Markdown run above the Figure, which pi-fluid paces; undefined when no text precedes it. */
  run: object | undefined;
  /** The Figure's source as pi's Markdown: drawn while the run above is not shown, and below the picture when expanded. */
  source: Component | undefined;
  /** Whether pi's tool output expansion shows the source below the picture. */
  expanded = false;

  constructor(readonly picture: Component) {}

  render(width: number): readonly string[] {
    if (this.source !== undefined && !fullyShown(this.run)) return this.source.render(width);
    const lines = this.picture.render(width);
    if (!this.expanded || this.source === undefined) return lines;
    return [...lines, ...this.source.render(width)];
  }

  invalidate(): void {
    this.picture.invalidate?.();
    this.source?.invalidate?.();
  }
}
