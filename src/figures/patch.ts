/**
 * The prototype patch (ADR 0001): `AssistantMessageComponent.updateContent` is wrapped once per process and
 * dispatches through a hook slot on `globalThis`. Each extension load binds the slot and each disposal clears it, so
 * `/reload` swaps the drawing instead of stacking wrappers.
 *
 * The wrapper hands pi a copy of the message whose text blocks are cut down to their Markdown runs, lets pi build the
 * content as it always does, and then puts a Figure component after the run that carried each fence. Every Markdown
 * component is pi's own, with pi's transformers, so pi-fluid and pi's Mermaid drawing still see them.
 */
import type { Component } from "@earendil-works/pi-tui";
import type { FigureInternals } from "./internals.ts";

/** What the hook says one assistant text block is drawn as. */
export type Segment =
  | { readonly kind: "markdown"; readonly text: string }
  | { readonly kind: "figure"; readonly key: string; readonly create: () => Component };

/** The drawing bound by one extension load. */
export interface FiguresHook {
  segments(text: string): readonly Segment[];
}

const SLOT = Symbol.for("pi-canvas.figures");

interface Slot {
  hook?: FiguresHook | undefined;
  patch?: UpdateContent | undefined;
}

/** The hook slot: one per process, shared by every copy of this module. */
function slot(): Slot {
  const holder = globalThis as unknown as Record<symbol, Slot | undefined>;
  holder[SLOT] ??= {};
  return holder[SLOT];
}

/** Binds this load's hook. The returned disposal clears the slot only while this load still owns it. */
export function bindFigures(hook: FiguresHook): () => void {
  slot().hook = hook;
  return () => {
    if (slot().hook === hook) slot().hook = undefined;
  };
}

interface AssistantInstance {
  contentContainer?: { children?: Component[] };
  lastMessage?: unknown;
}

type UpdateContent = (this: AssistantInstance, message: unknown, isStreaming?: boolean) => unknown;

interface PlannedFigure {
  readonly after: number;
  readonly key: string;
  readonly create: () => Component;
}

interface Plan {
  readonly message: unknown;
  readonly figures: readonly PlannedFigure[];
}

/** The figures already created for one assistant message, so a redraw keeps the same components. */
const figureSlots = new WeakMap<object, { key: string; component: Component }[]>();

/**
 * Cuts the reply's text blocks down to their Markdown runs. Each Figure records the run it follows, counted across the
 * whole message, because that is the order in which pi adds the Markdown children.
 */
function plan(message: unknown, hook: FiguresHook): Plan | undefined {
  const content = (message as { content?: readonly unknown[] } | undefined)?.content;
  if (!Array.isArray(content)) return undefined;
  const blocks: unknown[] = [];
  const figures: PlannedFigure[] = [];
  let runs = -1;
  for (const block of content) {
    const text = block as { type?: unknown; text?: unknown } | undefined;
    if (text?.type !== "text" || typeof text.text !== "string") {
      blocks.push(block);
      continue;
    }
    for (const segment of hook.segments(text.text)) {
      if (segment.kind === "figure") {
        figures.push({ after: runs, key: segment.key, create: segment.create });
        continue;
      }
      // pi skips a text block that renders nothing, so an empty run produces no child to place a Figure after.
      if (segment.text.trim() === "") continue;
      blocks.push({ ...(block as object), text: segment.text });
      runs += 1;
    }
  }
  // Unchanged text needs no copy: pi draws it exactly as it always does.
  if (figures.length === 0 && blocks.length === content.length) return undefined;
  return { message: { ...(message as object), content: blocks }, figures };
}

/** Puts each Figure after the Markdown child that carried its fence. */
function draw(
  instance: AssistantInstance,
  planned: readonly PlannedFigure[],
  internals: FigureInternals,
): void {
  const container = instance.contentContainer;
  const children = container?.children;
  if (container === undefined || !Array.isArray(children)) return;
  const previous = figureSlots.get(instance as object) ?? [];
  const slots: { key: string; component: Component }[] = [];
  const after = new Map<number, Component[]>();
  planned.forEach((figure, index) => {
    const reused = previous[index];
    const kept =
      reused !== undefined && reused.key === figure.key
        ? reused
        : { key: figure.key, component: figure.create() };
    slots.push(kept);
    after.set(figure.after, [...(after.get(figure.after) ?? []), kept.component]);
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
    out.push(...leading);
  };
  let runs = 0;
  for (let index = 0; index < children.length; index++) {
    if (index === leadingAt) addLeading();
    const child = children[index];
    if (child === undefined) continue;
    out.push(child);
    if (child instanceof internals.Markdown) {
      for (const component of after.get(runs) ?? []) out.push(new internals.Spacer(1), component);
      runs += 1;
    }
  }
  if (leadingAt === children.length) addLeading();
  container.children = out;
}

/**
 * Wraps pi's `updateContent` once per process. Returns false when pi has no such method, which the Internals check
 * has already reported.
 */
export function installFiguresPatch(internals: FigureInternals): boolean {
  const prototype = internals.AssistantMessageComponent.prototype as unknown as {
    updateContent?: UpdateContent;
  };
  const original = prototype.updateContent;
  if (typeof original !== "function") return false;
  const state = slot();
  if (state.patch === original) return true;
  const patched: UpdateContent = function (this: AssistantInstance, message, isStreaming) {
    const hook = state.hook;
    const planned = hook === undefined ? undefined : plan(message, hook);
    if (planned === undefined) return original.call(this, message, isStreaming);
    const result = original.call(this, planned.message, isStreaming);
    // pi hands the message back on invalidate and on a width change, so it must keep the whole reply.
    this.lastMessage = message;
    draw(this, planned.figures, internals);
    return result;
  };
  prototype.updateContent = patched;
  state.patch = patched;
  return true;
}
