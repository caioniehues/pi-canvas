# pi internals that canvas depends on

Checked against pi 1.8.0 (`@earendil-works/pi-coding-agent` and `@earendil-works/pi-tui` 1.8.0). Paths are relative to each package's `dist/` in the installed pi release. After a pi update, check each line again and update the version above.

## The assistant message (what figures patch, ADR 0001)

- `AssistantMessageComponent` is exported from the package root (`index.js:43`), so canvas can reach its prototype without deep imports.
- `modes/interactive/components/assistant-message.js:82`: `updateContent(message, isStreaming)` clears `contentContainer` and rebuilds it on every update. It reuses `Markdown` components across updates through `markdownSlots` (line 88), keyed by position and kind.
- Same file, lines 115–116: each assistant text block becomes one `new Markdown(text, outputPad, 0, markdownTheme, undefined, { transform })`. The transform runs pi's Markdown transformers, including pi-fluid's and pi's own Mermaid transformer.
- `modes/interactive/interactive-mode.js:3022` creates the streaming component; line 3407 creates components for finished and restored messages. Both pass the same constructor arguments.

## Pictures in the terminal

- `terminal-image.js:60`: `TERM_PROGRAM=rex` is detected as `images: "kitty"`.
- `terminal-image.js`: `getCapabilities` (129), `setCapabilities` (156; tests force a capability with it), `getCellDimensions` (10), `isImageLine` (161), `allocateImageId` (210), `encodeKitty` (215), `calculateImageRows` (456), `getImageDimensions` (570), `renderImage` (585). All are exported from the pi-tui root (`index.js:46`), with `Image` (`index.js:12`).
- `components/image.js:52`: `Image.render(width)` returns the Kitty sequence on the first line and `rows - 1` empty lines, so the TUI reserves the picture's height. It caps width at `maxWidthCells` (default 60); pass a larger value for **Figures**.
- `components/markdown.js:334`: `Markdown` passes image lines through unwrapped and splits them on newlines.

## Tool calls (what cards draw)

- `docs/extensions.md` → `pi.registerToolRenderer(resolver)`: one resolver per extension; `next()` returns what later resolvers or the tool itself would draw.
- `core/nested-tool-calls.js`: a codemode script's nested calls emit `tool_execution_*` events with `parentToolCallId` (lines 116, 144, 163). `NestedCallRecorder` (line 27) caps the record at 256 calls (line 17) and marks it incomplete beyond that.
- `core/agent-session.js:792`: the finished record lands on the tool result message as `nestedCalls`.
- `core/keybindings.js:38`: the expand action is `app.tools.expand` (default `ctrl+o`). Read it from the keybindings passed into render contexts, not from an imported copy.

## Neighbours

- pi-fluid patches `Markdown.prototype.render` (pi-fluid `src/patches.ts`) and paces streaming text through a Markdown transformer. Its "fully shown" signal for canvas is the ADR 0003 contract.
