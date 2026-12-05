# pi internals that canvas depends on

Checked against pi 1.8.0 (`@earendil-works/pi-coding-agent` and `@earendil-works/pi-tui` 1.8.0). Paths are relative to each package's `dist/` in the installed pi release. After a pi update, check each line again and update the version above.

## The assistant message (what figures patch, ADR 0001)

- `AssistantMessageComponent` is exported from the package root (`index.js:43`), so canvas can reach its prototype without deep imports.
- `modes/interactive/components/assistant-message.js:82`: `updateContent(message, isStreaming)` clears `contentContainer` and rebuilds it on every update. It reuses `Markdown` components across updates through `markdownSlots` (line 88), keyed by position and kind.
- The instance fields the patch reads and writes (line numbers in the same file): `contentContainer` (line 11, a `Container` whose `children` is a plain array), `lastMessage` (line 17; `invalidate` at lines 43 and 51 hands it back to `updateContent`, so the patch puts the whole message back there), `isStreaming` (line 20). One text block becomes one unwrapped `Markdown` child; a thinking run is wrapped in a `MouseRegion`, which is how the patch tells them apart. The patch never reads `outputPad`, `markdownTheme` or the `Markdown` options: pi builds every Markdown run itself, so pi's transformers still apply.
- Same file, lines 115–116: each assistant text block becomes one `new Markdown(text, outputPad, 0, markdownTheme, undefined, { transform })`. The transform runs pi's Markdown transformers, including pi-fluid's and pi's own Mermaid transformer.
- `modes/interactive/interactive-mode.js:3022` creates the streaming component; line 3407 creates components for finished and restored messages. Both pass the same constructor arguments.
- `new AssistantMessageComponent()` accepts no message, which the Internals check uses to look at an instance without drawing one.

## The TUI components the patch identifies

- `components/markdown.js:213` and `components/spacer.js:4`: `Markdown` and `Spacer` are exported from the pi-tui root (`index.js`), so `instanceof` works on the children pi made. The patch uses both to find the child that carried a text run and the blank line that opens a message.

## Pictures in the terminal

- `terminal-image.js:60`: `TERM_PROGRAM=rex` is detected as `images: "kitty"`. Lines 46–47: under `TMUX` (or `TERM=tmux…`) pi always returns `images: null`, so an end-to-end check that needs pictures forces the capability with `PI_IMAGE_PROTOCOL=kitty` (read at line 115).
- `terminal-image.js`: `getCapabilities` (129), `setCapabilities` (156; tests force a capability with it), `getCellDimensions` (10), `allocateImageId` (210), `encodeKitty` (215), `calculateImageRows` (456), `getImageDimensions` (570), `renderImage` (585). These are exported from the pi-tui root (`index.js:46`), with `Image` (`index.js:12`). `isImageLine` (161) is **not** exported; a picture line is one that contains `\x1b_G` or `\x1b]1337;File=`.
- `components/image.js:52`: `Image.render(width)` returns the Kitty sequence on the first line and `rows - 1` empty lines, so the TUI reserves the picture's height. It caps width at `maxWidthCells` (default 60, and at `width - 2`); pass a larger value for **Figures**. A Figure passes `maxWidthCells: 100` and `maxHeightCells: 30` (line 59) and lets pi fit the aspect ratio. `Image` draws its text fallback only when `renderImage` returns nothing, which a PNG never does when the capability has images.
- `components/markdown.js:334`: `Markdown` passes image lines through unwrapped and splits them on newlines.
- `core/settings-manager.js:932`: `getTerminalCapabilityOverrides()` turns `terminal.images: false` into `images: null`; that is pi's own switch for pictures, and canvas only sees it through the capability. Lines 941–943: `terminal.showImages` (default `true`) is a separate opt-out that pi applies to tool output, so canvas reads it itself and keeps the fence code when it is false.
- `pi.getSettings()` throws during extension loading (`core/extensions/loader.js:132`, "Extension runtime not initialized"), so canvas reads `terminal.showImages` in its `session_start` handler.

## Tool calls (what cards draw)

- `docs/extensions.md` → `pi.registerToolRenderer(resolver)`: one resolver per extension; `next()` returns what later resolvers or the tool itself would draw.
- `core/nested-tool-calls.js`: a codemode script's nested calls emit `tool_execution_*` events with `parentToolCallId` (lines 116, 144, 163). `NestedCallRecorder` (line 27) caps the record at 256 calls (line 17) and marks it incomplete beyond that.
- `core/agent-session.js:792`: the finished record lands on the tool result message as `nestedCalls`.
- `core/keybindings.js:38`: the expand action is `app.tools.expand` (default `ctrl+o`). Read it from the keybindings passed into render contexts, not from an imported copy.

## Neighbours

- pi-fluid patches `Markdown.prototype.render` (pi-fluid `src/patches.ts`) and paces streaming text through a Markdown transformer. Its "fully shown" signal for canvas is the ADR 0003 contract.
