/**
 * The `code` tool of python-codemode's merged-tool prototype: one tool that runs JavaScript and TypeScript in pi's
 * codemode sandbox and Python in a kernel. A JavaScript or TypeScript call gets the Codemode card; a Python call keeps
 * the tool's own drawing.
 */
import type { ToolRenderers } from "@earendil-works/pi-coding-agent";
import { Box, type Component, Container } from "@earendil-works/pi-tui";
import { type CardBuilder, createCardRenderers } from "../card.ts";
import { isRecord } from "../format.ts";

/** Name of python-codemode's merged tool. */
export const CODE_TOOL_NAME = "code";

const MARKER = /^[ \t]*#!(javascript|typescript|python)[ \t]*\r?$/;

/**
 * The language and source of a `code` call: `{ language, code }`, or `{ code }` whose first line is `#!language`.
 * The language is `undefined` while neither has streamed in yet.
 */
export function readCodeCall(args: unknown): { language: string | undefined; code: string } {
  const record = isRecord(args) ? args : {};
  const code = typeof record.code === "string" ? record.code : "";
  if (typeof record.language === "string") return { language: record.language, code };
  const newline = code.indexOf("\n");
  const marker = MARKER.exec(newline === -1 ? code : code.slice(0, newline));
  if (marker === null) return { language: undefined, code };
  return { language: marker[1], code: newline === -1 ? "" : code.slice(newline + 1) };
}

type RenderCall = NonNullable<ToolRenderers["renderCall"]>;
type RenderResult = NonNullable<ToolRenderers["renderResult"]>;
type Context = Parameters<RenderCall>[2];

/** The tool's own components for one Python row, in the frame pi's default shell would draw around them. */
interface PythonRow {
  state: Record<string, unknown>;
  box: Box;
  call?: Component | undefined;
  result?: Component | undefined;
}

/**
 * Renderers for `code`. pi picks a row's shell once, before the call's language streams in, so every row takes the
 * card's own shell, and a Python row draws the tool's components inside a `Box` like pi's default shell.
 */
export function createCodeRenderers(
  codemode: CardBuilder,
  own: ToolRenderers | undefined,
): ToolRenderers {
  const card = createCardRenderers((input) =>
    codemode({ ...input, args: { code: readCodeCall(input.args).code } }),
  );
  const ownCall = own?.renderCall;
  const ownResult = own?.renderResult;
  if (ownCall === undefined) return card;
  const cardCall = card.renderCall as RenderCall;
  const cardResult = card.renderResult as RenderResult;
  const rows = new WeakMap<object, PythonRow>();
  const pythonRow = (context: Context): PythonRow | undefined => {
    if (readCodeCall(context.args).language !== "python") return undefined;
    let row = rows.get(context.state);
    if (row === undefined) {
      row = { state: {}, box: new Box(1, 1) };
      rows.set(context.state, row);
    }
    return row;
  };
  return {
    renderShell: "self",
    renderCall(args, theme, context) {
      const row = pythonRow(context);
      if (row === undefined) return cardCall(args, theme, context);
      const background = context.isPartial
        ? "toolPendingBg"
        : context.isError
          ? "toolErrorBg"
          : "toolSuccessBg";
      row.box.setBgFn((text) => theme.bg(background, text));
      row.box.setPaddingX(context.outputPad);
      row.call = ownCall(args, theme, { ...context, state: row.state, lastComponent: row.call });
      row.box.clear();
      row.box.addChild(row.call);
      return row.box;
    },
    renderResult(result, options, theme, context) {
      const row = pythonRow(context);
      if (row === undefined) return cardResult(result, options, theme, context);
      if (ownResult === undefined) return new Container();
      row.result = ownResult(result, options, theme, {
        ...context,
        state: row.state,
        lastComponent: row.result,
      });
      // pi draws the result after the call; inside the call's box it shares the row's background.
      row.box.addChild(row.result);
      return new Container();
    },
  };
}
