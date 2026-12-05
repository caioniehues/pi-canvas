/**
 * The pi internals canvas figures use, and the Internals check that decides whether they are the shape canvas
 * expects. A pi update that moves one of them turns figures off with one warning; see `docs/pi-internals.md`.
 */
import { AssistantMessageComponent } from "@earendil-works/pi-coding-agent";
import {
  type CellDimensions,
  Image,
  Markdown,
  Spacer,
  type TerminalCapabilities,
  getCapabilities,
  getCellDimensions,
  getImageDimensions,
} from "@earendil-works/pi-tui";

export interface FigureInternals {
  readonly AssistantMessageComponent: typeof AssistantMessageComponent;
  readonly Image: typeof Image;
  readonly Markdown: typeof Markdown;
  readonly Spacer: typeof Spacer;
  readonly getCapabilities: () => TerminalCapabilities;
  readonly getCellDimensions: () => CellDimensions;
  readonly getImageDimensions: typeof getImageDimensions;
}

/** The internals as pi 1.8.x exports them, which is what a running pi hands the extension. */
export function piInternals(): FigureInternals {
  return {
    AssistantMessageComponent,
    Image,
    Markdown,
    Spacer,
    getCapabilities,
    getCellDimensions,
    getImageDimensions,
  };
}

export interface InternalsReport {
  readonly ok: boolean;
  /** The internals that are missing or changed, named as a user knows them. */
  readonly missing: readonly string[];
}

/** The instance fields the patch reads and writes. Nothing else about the class is used. */
interface Probe {
  contentContainer?: { children?: unknown; clear?: unknown };
  lastMessage?: unknown;
  markdownTheme?: unknown;
  outputPad?: unknown;
  markdownSlots?: unknown;
}

function probeAssistantMessage(internals: FigureInternals, missing: string[]): void {
  const component = internals.AssistantMessageComponent;
  if (typeof component.prototype?.updateContent !== "function") {
    missing.push("AssistantMessageComponent.updateContent");
    return;
  }
  let instance: Probe;
  try {
    instance = new component(undefined as never) as unknown as Probe;
  } catch {
    missing.push("AssistantMessageComponent");
    return;
  }
  const container = instance.contentContainer;
  if (!Array.isArray(container?.children) || typeof container?.clear !== "function") {
    missing.push("AssistantMessageComponent.contentContainer");
  }
  if (!Object.hasOwn(instance, "lastMessage"))
    missing.push("AssistantMessageComponent.lastMessage");
  // The source below an expanded Figure is pi's Markdown, built with the message's own theme and padding.
  if (!Object.hasOwn(instance, "markdownTheme"))
    missing.push("AssistantMessageComponent.markdownTheme");
  if (!Object.hasOwn(instance, "outputPad")) missing.push("AssistantMessageComponent.outputPad");
}

function probeImage(internals: FigureInternals, missing: string[]): void {
  if (typeof internals.Image !== "function") {
    missing.push("Image");
    return;
  }
  try {
    const image = new internals.Image("", "image/png", { fallbackColor: (text) => text });
    if (typeof image.render !== "function") missing.push("Image.render");
  } catch {
    missing.push("Image");
  }
  if (typeof internals.getImageDimensions !== "function") missing.push("getImageDimensions");
}

/** A cell dimension in pixels: a positive, finite number. */
function saneCellSize(value: unknown): boolean {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function probeTerminal(internals: FigureInternals, missing: string[]): void {
  if (typeof internals.getCapabilities !== "function") missing.push("getCapabilities");
  if (typeof internals.getCellDimensions !== "function") {
    missing.push("getCellDimensions");
    return;
  }
  const cells = internals.getCellDimensions();
  if (!saneCellSize(cells?.widthPx) || !saneCellSize(cells?.heightPx))
    missing.push("getCellDimensions");
}

/** Reports whether the patched method and the pi-tui image API still have the shape figures rely on. */
export function checkInternals(internals: FigureInternals): InternalsReport {
  const missing: string[] = [];
  probeAssistantMessage(internals, missing);
  if (typeof internals.Markdown !== "function") missing.push("Markdown");
  if (typeof internals.Spacer !== "function") missing.push("Spacer");
  probeImage(internals, missing);
  probeTerminal(internals, missing);
  return { ok: missing.length === 0, missing };
}
