/**
 * The prototype patch (ADR 0001): `AssistantMessageComponent.updateContent` is wrapped once per process and
 * dispatches through a hook slot on `globalThis`. Each extension load binds the slot and each disposal clears it, so
 * `/reload` swaps the drawing instead of stacking wrappers.
 *
 * The wrapper hands pi a copy of the message whose text blocks are cut down to their Markdown runs, lets pi build the
 * content as it always does, and then puts a Figure component after the run that carried each fence. Every Markdown
 * component is pi's own, with pi's transformers, so pi-fluid and pi's Mermaid drawing still see them.
 */
import type { Component, MarkdownTheme } from "@earendil-works/pi-tui";
import type { FigureInternals } from "./internals.ts";
import { WaitedFigure } from "./wait.ts";

/** What the hook says one assistant text block is drawn as. */
export type Segment =
  | { readonly kind: "markdown"; readonly text: string }
  | {
      readonly kind: "figure";
      readonly key: string;
      /**
       * The Figure's source as Markdown (the fence text, the table, or the image's path): drawn in place of the
       * picture while the Markdown above it is not fully shown (ADR 0003), and below the picture when the reply is
       * expanded.
       */
      readonly source: string;
      readonly create: () => Component;
    };

/** The drawing bound by one extension load. */
export interface FiguresHook {
  /** `complete` is false while the reply still streams, which holds back a Table chart. */
  segments(text: string, complete: boolean): readonly Segment[];
}

const SLOT = Symbol.for("pi-canvas.figures");

interface Slot {
  hook?: FiguresHook | undefined;
  patch?: UpdateContent | undefined;
  /** pi's tool output expansion, as the last `setExpanded` call or the session reported it. */
  expanded: boolean;
  /** pi's live expansion state while a session is bound. */
  readExpanded?: (() => boolean) | undefined;
}

/** The hook slot: one per process, shared by every copy of this module. */
function slot(): Slot {
  const holder = globalThis as unknown as Record<symbol, Slot | undefined>;
  holder[SLOT] ??= { expanded: false };
  return holder[SLOT];
}

/** Binds this load's hook. The returned disposal clears the slot only while this load still owns it. */
export function bindFigures(hook: FiguresHook): () => void {
  const state = slot();
  state.hook = hook;
  // pi's expansion belongs to its session: a fresh load learns it at session_start or from the first toggle.
  state.expanded = false;
  return () => {
    if (slot().hook === hook) slot().hook = undefined;
  };
}

/**
 * Lets the drawing read pi's expansion state from the session. `setExpanded` already reports every toggle, but a reply
 * that starts after the toggle is expanded only if canvas asks pi. The returned disposal clears the reader.
 */
export function watchFiguresExpanded(read: () => boolean): () => void {
  slot().readExpanded = read;
  return () => {
    if (slot().readExpanded === read) slot().readExpanded = undefined;
  };
}

/** Whether pi has the tool output expanded right now. */
function expandedNow(): boolean {
  const state = slot();
  if (state.readExpanded === undefined) return state.expanded;
  try {
    return state.readExpanded();
  } catch {
    return state.expanded;
  }
}

interface AssistantInstance {
  contentContainer?: { children?: Component[] };
  lastMessage?: unknown;
  isStreaming?: boolean;
  markdownTheme?: MarkdownTheme;
  outputPad?: number;
  updateContent?: UpdateContent;
}

type UpdateContent = (this: AssistantInstance, message: unknown, isStreaming?: boolean) => unknown;
type SetExpanded = (this: AssistantInstance, expanded: boolean) => void;

interface PlannedFigure {
  readonly after: number;
  readonly key: string;
  readonly source: string;
  readonly create: () => Component;
}

interface PlannedReply {
  readonly message: unknown;
  readonly figures: readonly PlannedFigure[];
}

/** The figure components one message keeps across redraws, so a toggle reuses the picture it drew. */
interface FigureSlot {
  readonly key: string;
  readonly sourceText: string;
  readonly gate: WaitedFigure;
  /** The source as pi's Markdown, built on the message's theme: what a held Figure draws, and an expanded one's. */
  source?: Component | undefined;
}

/** The figures already created for one assistant message, so a redraw keeps the same components. */
const figureSlots = new WeakMap<object, FigureSlot[]>();

/**
 * Cuts the reply's text blocks down to their Markdown runs. Each Figure records the run it follows, counted across the
 * whole message, because that is the order in which pi adds the Markdown children.
 */
function planFigures(
  message: unknown,
  hook: FiguresHook,
  complete: boolean,
): PlannedReply | undefined {
  const content = (message as { content?: readonly unknown[] } | undefined)?.content;
  if (!Array.isArray(content)) return undefined;
  const blocks: unknown[] = [];
  const figures: PlannedFigure[] = [];
  let runs = -1;
  let changed = false;
  for (const block of content) {
    const text = block as { type?: unknown; text?: unknown } | undefined;
    if (text?.type !== "text" || typeof text.text !== "string") {
      blocks.push(block);
      continue;
    }
    for (const segment of hook.segments(text.text, complete)) {
      if (segment.kind === "figure") {
        figures.push({
          after: runs,
          key: segment.key,
          source: segment.source,
          create: segment.create,
        });
        changed = true;
        continue;
      }
      // pi skips a text block that renders nothing, so an empty run produces no child to place a Figure after.
      if (segment.text.trim() === "") continue;
      if (segment.text !== text.text) changed = true;
      blocks.push({ ...(block as object), text: segment.text });
      runs += 1;
    }
  }
  // Unchanged text needs no copy: pi draws it exactly as it always does.
  if (!changed) return undefined;
  return { message: { ...(message as object), content: blocks }, figures };
}

/** The Figure's source as pi's Markdown, so a held Figure and an expanded one draw it as pi draws that Markdown. */
function sourceBlock(
  instance: AssistantInstance,
  figure: PlannedFigure,
  kept: FigureSlot,
  internals: FigureInternals,
): Component | undefined {
  const theme = instance.markdownTheme;
  if (theme === undefined) return undefined;
  kept.source ??= new internals.Markdown(figure.source, instance.outputPad ?? 1, 0, theme);
  return kept.source;
}

/** Puts each Figure, and its source when the reply is expanded, after the Markdown child that carried it. */
function draw(
  instance: AssistantInstance,
  planned: readonly PlannedFigure[],
  internals: FigureInternals,
  expanded: boolean,
): void {
  const container = instance.contentContainer;
  const children = container?.children;
  if (container === undefined || !Array.isArray(children)) return;
  const previous = figureSlots.get(instance as object) ?? [];
  const slots: FigureSlot[] = [];
  const after = new Map<number, FigureSlot[]>();
  planned.forEach((figure, index) => {
    const reused = previous[index];
    const kept: FigureSlot =
      reused !== undefined && reused.key === figure.key && reused.sourceText === figure.source
        ? reused
        : {
            key: figure.key,
            sourceText: figure.source,
            gate: new WaitedFigure(figure.create()),
          };
    slots.push(kept);
    kept.gate.expanded = expanded;
    kept.gate.source = sourceBlock(instance, figure, kept, internals);
    after.set(figure.after, [...(after.get(figure.after) ?? []), kept]);
  });
  figureSlots.set(instance as object, slots);

  const out: Component[] = [];
  // A Figure before the block's first run stands where that run's child stands: after whatever content came before
  // the block, which may be a thinking run, and before the next block's text.
  const leading = after.get(-1) ?? [];
  const firstRun = children.findIndex((child) => child instanceof internals.Markdown);
  const leadingAt = firstRun < 0 ? children.length : firstRun;
  const addLeading = (): void => {
    if (leading.length === 0) return;
    const before = out.at(-1);
    // A blank line above the picture, as pi puts between its own visible blocks.
    if (before !== undefined && !(before instanceof internals.Spacer))
      out.push(new internals.Spacer(1));
    // A Figure that opens the block has no Markdown above it, so there is nothing pi-fluid could still be revealing.
    for (const opening of leading) {
      opening.gate.run = undefined;
      out.push(opening.gate);
    }
  };
  let runs = 0;
  for (let index = 0; index < children.length; index++) {
    if (index === leadingAt) addLeading();
    const child = children[index];
    if (child === undefined) continue;
    out.push(child);
    if (child instanceof internals.Markdown) {
      // A blank line above the picture, as pi puts between its own visible blocks.
      for (const following of after.get(runs) ?? []) {
        following.gate.run = child;
        out.push(new internals.Spacer(1), following.gate);
      }
      runs += 1;
    }
  }
  if (leadingAt === children.length) addLeading();
  // pi trims the blank lines at the start of a text block, so the run after a Figure would start on the picture's
  // last row. One Spacer restores the blank line pi draws between the picture and the text below it.
  const gates = new Set<Component>(slots.map((figure) => figure.gate));
  for (let index = out.length - 2; index >= 0; index--) {
    const child = out[index];
    if (child === undefined || !gates.has(child)) continue;
    if (!(out[index + 1] instanceof internals.Spacer)) {
      out.splice(index + 1, 0, new internals.Spacer(1));
    }
  }
  container.children = out;
}

/**
 * Wraps pi's `updateContent` and adds the `setExpanded` method pi's own toggle calls on every chat child, once per
 * process. Returns false when pi has no such method, which the Internals check has already reported.
 */
export function installFiguresPatch(internals: FigureInternals): boolean {
  const prototype = internals.AssistantMessageComponent.prototype as unknown as {
    updateContent?: UpdateContent;
    setExpanded?: SetExpanded;
  };
  const original = prototype.updateContent;
  if (typeof original !== "function") return false;
  const state = slot();
  if (state.patch === original) return true;
  const patched: UpdateContent = function (this: AssistantInstance, message, isStreaming) {
    const hook = state.hook;
    // pi keeps its own streaming flag when the caller names none, as the constructor and invalidate do.
    const complete = !(isStreaming ?? this.isStreaming === true);
    const planned = hook === undefined ? undefined : planFigures(message, hook, complete);
    if (planned === undefined) return original.call(this, message, isStreaming);
    const result = original.call(this, planned.message, isStreaming);
    // pi hands the message back on invalidate and on a width change, so it must keep the whole reply.
    this.lastMessage = message;
    draw(this, planned.figures, internals, expandedNow());
    return result;
  };
  prototype.updateContent = patched;
  state.patch = patched;

  const piSetExpanded = prototype.setExpanded;
  prototype.setExpanded = function (this: AssistantInstance, expanded) {
    slot().expanded = expanded;
    piSetExpanded?.call(this, expanded);
    const message = this.lastMessage;
    if (message !== undefined) this.updateContent?.(message);
  };
  return true;
}
