# pi internals that canvas depends on

Checked against pi 1.8.0 (`@earendil-works/pi-coding-agent` and `@earendil-works/pi-tui` 1.8.0). Paths are relative to each package's `dist/` in the installed pi release. After a pi update, check each line again and update the version above.

## The assistant message (what figures patch, ADR 0001)

- `AssistantMessageComponent` is exported from the package root (`index.js:43`), so canvas can reach its prototype without deep imports.
- `modes/interactive/components/assistant-message.js:82`: `updateContent(message, isStreaming)` clears `contentContainer` and rebuilds it on every update. The flag defaults to `this.isStreaming` (line 19), and the constructor (line 38) and `invalidate` (line 44) call the method without it, so the patch reads the instance flag to know whether a reply is complete: a Table chart waits for it. It reuses `Markdown` components across updates through `markdownSlots` (line 88), keyed by position and kind.
- The instance fields the patch reads and writes (line numbers in the same file): `contentContainer` (line 11, a `Container` whose `children` is a plain array), `lastMessage` (line 17; `invalidate` at line 44 and `setHideThinkingBlock` at line 51 hand it back to `updateContent`, so the patch puts the whole message back there), `isStreaming` (line 19), `markdownTheme` (line 13) and `outputPad` (line 15), which the expanded source below a **Figure** is built with. One text block becomes one unwrapped `Markdown` child; a thinking run is wrapped in a `MouseRegion`, which is how the patch tells them apart. pi builds every Markdown run for the reply itself, options included, so pi's transformers still apply; the patch builds only the source below an expanded **Figure**.
- Same file, lines 115–116: each assistant text block becomes one `new Markdown(text, outputPad, 0, markdownTheme, undefined, { transform })`. The transform runs pi's Markdown transformers, including pi-fluid's and pi's own Mermaid transformer.
- `modes/interactive/interactive-mode.js:3022` creates the streaming component; line 3407 creates components for finished and restored messages. Both pass the same constructor arguments.
- `new AssistantMessageComponent()` accepts no message, which the Internals check uses to look at an instance without drawing one.

## Theme colors (what a chart is drawn with)

- `core/extensions/types.d.ts:204`: `ExtensionUIContext.theme` holds the current pi `Theme`. In `modes/interactive/interactive-mode.js:2276` its getter returns the module-level `theme` proxy, so reading `ctx.ui.theme` at drawing time follows a theme change made with `/theme`. canvas keeps the `ui` object from `session_start` and reads `.theme` on each chart.
- `modes/interactive/theme/theme.d.ts`: `Theme.colors` holds the concrete `Color` of every token (`text`, `muted`, `borderMuted`, `accent`, `borderAccent`, `success`, `warning`, `error`, `mdLink`, …), and `Theme.appearance` is `"dark"` or `"light"`.
- `@earendil-works/pi-tui` exports `colorToHex` from its root (`index.d.ts:3`), which is how canvas turns those colors into the hex strings resvg draws. `getResolvedThemeColors` and `isLightTheme` exist in the theme module but are **not** exported from the pi root, and the package `exports` map blocks a deep import, so canvas reads `ctx.ui.theme` instead.

## The TUI components the patch identifies

- `components/markdown.js:213` and `components/spacer.js:4`: `Markdown` and `Spacer` are exported from the pi-tui root (`index.js`), so `instanceof` works on the children pi made. The patch uses both to find the child that carried a text run and the blank line that opens a message.

## Pictures in the terminal

- `terminal-image.js:60`: `TERM_PROGRAM=rex` is detected as `images: "kitty"`. Lines 46–47: under `TMUX` (or `TERM=tmux…`) pi always returns `images: null`, so an end-to-end check that needs pictures forces the capability with `PI_IMAGE_PROTOCOL=kitty` (read at line 115).
- `terminal-image.js`: `getCapabilities` (129), `setCapabilities` (156; tests force a capability with it), `getCellDimensions` (10), `allocateImageId` (210), `encodeKitty` (215), `calculateImageRows` (456), `getImageDimensions` (570), `renderImage` (585). These are exported from the pi-tui root (`index.js:46`), with `Image` (`index.js:12`). `isImageLine` (161) is **not** exported; a picture line is one that contains `\x1b_G` or `\x1b]1337;File=`.
- `terminal-image.js:570`: `getImageDimensions(base64, mimeType)` reads a PNG, JPEG, GIF or WebP header. Figures use it to accept a file as an image and to size the picture, and the Internals check requires it (`src/figures/internals.ts`).
- `components/image.js:52`: `Image.render(width)` returns the Kitty sequence on the first line and `rows - 1` empty lines, so the TUI reserves the picture's height. It caps width at `maxWidthCells` (default 60, and at `width - 2`); pass a larger value for **Figures**. A Figure passes `maxWidthCells: 100` and `maxHeightCells: 30` (line 59) and lets pi fit the aspect ratio. `Image` draws its text fallback only when `renderImage` returns nothing, which a PNG never does when the capability has images.
- `components/markdown.js:334`: `Markdown` passes image lines through unwrapped and splits them on newlines.
- `core/settings-manager.js:932`: `getTerminalCapabilityOverrides()` turns `terminal.images: false` into `images: null`; that is pi's own switch for pictures, and canvas only sees it through the capability. Lines 941–943: `terminal.showImages` (default `true`) is a separate opt-out that pi applies to tool output, so canvas reads it itself and keeps the fence code when it is false.
- `pi.getSettings()` throws during extension loading (`core/extensions/loader.js:132`, "Extension runtime not initialized"), so canvas reads `terminal.showImages` in its `session_start` handler.
- `components/image.js:9-33`: `setImageTranscoder` registers the converter Kitty needs, and the cache it clears. pi's interactive mode registers a photon one at startup (`modes/interactive/interactive-mode.js:1715` → `utils/image-convert.js:69`), so pi-tui's `Image` draws a JPEG, GIF or WebP on a Kitty terminal; without it, a non-PNG image draws pi's text fallback. Figures hand `Image` the file's own bytes and mime type, so they get whichever conversion pi has registered.
- `Markdown` draws a Markdown image (`![alt](target)`) as its alt text alone, so a remote image that must stay a link is rewritten as a Markdown link before pi sees it.

## The session

- `core/extensions/types.d.ts:247`: `ExtensionContext.cwd` is the session's working directory. Figures take it at `session_start` and resolve a relative image path against it, with `process.cwd()` as the value before that.

## The system prompt (what the Prompt hint edits)

- `core/extensions/types.d.ts:237-242`: `ExtensionContext.mode` is `"tui" | "rpc" | "json" | "print"`; only `"tui"` is interactive. `ctx.hasUI` is also true in RPC mode, so it is not the gate for anything terminal-only.
- `core/extensions/types.d.ts:748-753`: a `before_agent_start` event carries `systemPromptOptions` as a mutable `NormalizedBuildSystemPromptOptions`; later handlers see in-place changes.
- `core/system-prompt.js:68-119`: `buildSystemPromptSections` copies `sections`, rejects a name that is not `[a-z][a-z0-9_-]*` (line 7), skips empty content and wraps each custom section in a tag of its own name. That is how `canvas_figures` reaches the model, and what pi diffs into one appended system message.
- `core/system-prompt.js:125-128`: when `forceSystemPrompt` is set, `buildSystemPromptState` returns that text alone with no sections, so the hint appends to the forced prompt instead.
- `core/config.js:517`: `getAgentDir()` reads `PI_CODING_AGENT_DIR` on every call (line 495 names the variable), so `canvas.json` follows the run's agent directory, including the e2e harness's throwaway one.

## Expanding a Figure

- pi 1.8.0 has no expanded flag on an assistant message, and `AssistantMessageComponent` has no `setExpanded`. The expand key runs `toggleToolOutputExpansion` → `setToolsExpanded` (`modes/interactive/interactive-mode.js:3969` and `:3972`), which calls `setExpanded(expanded)` on every chat child that passes `isExpandable` (line 105: the object has a `setExpanded` function). The key itself is bound by pi at line 2638 (`app.tools.expand`), so canvas adds `setExpanded` to the patched prototype and never reads a key.
- pi creates an assistant message component without applying the current expansion state (line 3022 streaming, line 3407 restored), while tool components get `setExpanded(toolOutputExpanded)` at creation (line 3041). The patch therefore reads `ctx.ui.getToolsExpanded()` (line 2293; the non-interactive UI answers `false`, `core/extensions/runner.js:162`) and keeps the last `setExpanded` value as its fallback.
- `setExpanded` re-runs the patched `updateContent` with `lastMessage`, the way pi's own `setHideThinkingBlock` does (line 47). The source below the picture is a pi `Markdown` built from `markdownTheme` and `outputPad`.

## Tool calls (what cards draw)

- `docs/extensions.md` → `pi.registerToolRenderer(resolver)`: one resolver per extension; `next()` returns what later resolvers or the tool itself would draw. A tool with no renderers of its own and no other resolver yields `undefined`.
- `core/tools/renderers/index.js:35`: `withBuiltInRenderers` is the end of the chain. It returns pi's built-in renderers for a built-in name, the tool definition when the tool is registered, and `undefined` when neither exists. That `undefined` is the gap the **Generic card** fills, and it is also what a resumed session gets for a tool whose server or extension has not loaded.
- `extensions/mcp/index.js:277`: pi's MCP extension registers its own resolver, `next() ?? createMcpToolRenderers(...)` for `mcp__<server>__<tool>`. `next()` therefore never reports "nothing draws this" for an MCP tool, and a resolver that wants the **Generic card** must claim the `mcp__` prefix itself. `extensions/mcp/tools.js:103` is that one-line renderer; it shows five preview lines and is the drawing the Generic card replaces.
- `modes/interactive/interactive-mode.js:1883` resolves a tool's renderers once per row (`getRegisteredToolDefinition`) and hands the result to `ToolExecutionComponent` as the tool definition, so what the resolver returns is what pi draws.
- `core/extensions/types.d.ts:372`: `ToolRenderContext` carries `state` (one object shared by a row's call and result slots), `lastComponent` (the previous component of the same slot), `invalidate()`, `expanded`, `durationMs`, and `outputPad` (line 402). `renderShell: "self"` (line 494) tells pi to skip its own `Box` padding and background.
- `core/extensions/types.d.ts:78`: `KeybindingHints` gives `keyText()` and `keyHint()`. `core/keybindings.js:38`: the expand action is `app.tools.expand` (default `ctrl+o`); read it through `context.keyHint("app.tools.expand", "to expand")`, never from an imported copy.
- `modes/interactive/components/tool-execution.js:76`: `getRenderContext` builds that context, and `:220` calls the call renderer and then the result renderer on every display update. A renderer that throws falls back to pi's own row (`:233`, `:252`).
- `modes/interactive/components/tool-execution.js:116`: every returned component is wrapped in a `MouseRegion` whose left click calls `setExpanded(!expanded)` (`:120`), so a card expands on click in fullscreen mode without any code of its own. With `renderShell: "self"`, `render()` adds one blank line above the components and gives the row no background or padding.
- `modes/interactive/interactive-mode.js:3969`: the expand key runs `toggleToolOutputExpansion` → `setToolsExpanded` → `setExpanded` on every tool row (`:3972`), and a row created later gets the current value at `:3041`. A card therefore only has to read `context.expanded`.
- `core/nested-tool-calls.js`: a codemode script's nested calls emit `tool_execution_*` events with `parentToolCallId` (lines 116, 144, 163). `NestedCallRecorder` (line 27) caps the record at 256 calls (line 17) and marks it incomplete beyond that.
- `core/agent-session.js:792`: the finished record lands on the tool result message as `nestedCalls`.

## What the built-in tool cards read

- `index.d.ts:37` exports `renderDiff`, and `index.d.ts:38` exports `highlightCode`, `getLanguageFromPath` and `initTheme`. `renderDiff` (`modes/interactive/components/diff.js:11`) and `highlightCode` (`modes/interactive/theme/theme.js:757`) paint from pi's global theme proxy (`theme.js:507`), which throws until pi called `initTheme()`; the cards' highlight helper catches that and draws plain rows. `getLanguageFromPath` (`theme.js:805`) maps a file name to a grammar name and needs no theme.
- `core/tools/edit.js:136` returns `details` as `EditDiff` (`core/tools/edit-diff.d.ts`): `{ diff, patch, firstChangedLine }`, where `diff` is the display diff `renderDiff` takes (context rows carry a line number, changed rows a sign).
- The notices a card splits off the bottom of a result, through `splitNotice` in `src/cards/tools/common.ts`: read appends `[Showing lines 9-10 of 40. Use offset=11 to continue.]` and `[N more lines in file. ...]` (`core/tools/read.js:259-270`); grep `[N matches limit reached. Use limit=...]` (`core/tools/grep.js:235`); find `[N results limit reached ...]` (`core/tools/find.js:107,275`); ls `[N entries limit reached. Use limit=...]` (`core/tools/ls.js:99`). Each tool also appends a `[<size> limit reached]` notice for the byte cap.
- `core/tools/grep.js:157`: grep prints a match as `path:12: text` and a context row as `path-12- text`, which is what `parseGrep` splits. read, find and ls print one plain line per result.

## The `/canvas` menu (what settings are drawn with)

- `@earendil-works/pi-tui` exports `SettingsList` and the `SettingItem` type from its root (`index.d.ts:15`), so canvas builds the menu without a deep import. `pi.getSettingsListTheme()` is exported from the pi root (`index.d.ts:38`) and paints the list with the live theme, so canvas writes no theme code.
- `docs/extensions.md` → `pi.registerCommand(name, { description, handler })` (line 1754) and `ctx.ui.custom(factory, { overlay: true })` (line 3077). The overlay keeps the transcript visible; the factory returns `{ capturesViewportInput: true, render, invalidate, handleInput }` and pi restores editor focus after `done()`.
- `components/settings-list.js`: `values` on a row cycles on Enter or Space (`activateItem`, line 209), and every key comes from pi-tui's own `tui.select.*` bindings through `getKeybindings()` (line 228), so canvas reads no key itself. `onChange` gets the row's id and its new value; canvas writes the file inside it.
- `core/extensions/types.d.ts:237` and `:242`: `ExtensionMode` is `"tui" | "rpc" | "json" | "print"` and `ctx.mode` holds it; `/canvas` opens only in `"tui"`.
- `config.js:517`: `getAgentDir()` reads `PI_CODING_AGENT_DIR` (line 495) on every call and falls back to `~/.pi/agent`. Its own comment says never to cache it at module load, because `--agent-dir` sets the variable after the modules load; canvas calls it once per extension load.
- `core/extensions/types.d.ts:96`: `ctx.ui.notify(message, type)` is a no-op in print and JSON runs, which is how one warning reaches the screen without breaking a headless run. The extension factory gets no context, so the settings warning is shown from the first `session_start`.

## Neighbours

- pi-fluid patches `Markdown.prototype.render` (pi-fluid `src/patches.ts`) and paces streaming text through a Markdown transformer. It publishes `globalThis.__piFluid.reveal`, the ADR 0003 signal: `{version: 1, shown(component)}`, where `component` is the pi-tui `Markdown` canvas builds for the text above a Figure. pi-fluid's `RevealService` binds it with `acquireRelease`, so a `/reload` replaces it and a shutdown leaves none; `hasShownAll` in its `Pacing` answers it, and a component pi-fluid never paced answers `true`. canvas reads it on every frame (`src/figures/wait.ts`), which is also the frame pi-fluid's tick redraws, so no timer of canvas's is involved.
