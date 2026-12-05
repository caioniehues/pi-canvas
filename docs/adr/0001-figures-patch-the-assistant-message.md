# Figures patch the assistant message

pi's public extension API can only change a reply's Markdown text (`registerMarkdownTransformer`); it cannot put a picture component into a reply. canvas therefore patches `AssistantMessageComponent.updateContent` once per process, splits each text block into Markdown runs and **Figures**, and adds pi's `Image` component for each **Figure**. This is the shape oh-my-pi uses (`figure-markdown.tsx`), and the shape pi-better-render and fhgs-pi-rich-markdown prove on pi.

## Considered Options

- **A Markdown transformer that writes Kitty image lines into the Markdown.** pi's `Markdown` passes image lines through unwrapped (`pi-tui/dist/components/markdown.js:333`), so it may work without a patch. Rejected: it depends on how marked tokenizes escape sequences and blank lines, it is untested, and it cannot size a picture per width change.
- **Tools that the model calls (`render_svg`, `show_image`).** Rejected for v1: the picture would sit in a tool result, not in the reply, and every picture would cost a tool call.

## Consequences

- An **Internals check** verifies the shape of `updateContent` at load. When it changed, **Figures** turn off with one warning, and **Cards** stay on.
- The patch is process-global and dispatches through a hook slot, as in pi-fluid ADR 0002, so `/reload` does not stack wrappers.
- pi-fluid patches `Markdown.render` and paces the text of streaming replies. Each Markdown run that canvas makes is a normal `Markdown`, so pi-fluid still sees it.
