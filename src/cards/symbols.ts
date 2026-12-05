/**
 * Glyphs every card shares: frame corners, status icons, spinner frames, tree connectors and text punctuation.
 * The sets are pi-fast-tui's `unicode` and `ascii` card glyphs plus oh-my-pi's `nerd` preset: `ascii` swaps every
 * box-drawing and symbol glyph for plain ASCII, and `nerd` draws Nerd Font icons.
 */

import type { CardIconMode } from "../settings.ts";

/** Which glyph set the cards draw with. */
export type CardGlyphMode = CardIconMode;

/** Characters for card frames. */
export interface BoxGlyphs {
  topLeft: string;
  topRight: string;
  bottomLeft: string;
  bottomRight: string;
  horizontal: string;
  vertical: string;
  teeRight: string;
  teeLeft: string;
}

/** Tree connectors for grouped output and JSON trees. */
export interface TreeGlyphs {
  branch: string;
  last: string;
  vertical: string;
}

/** Glyphs of a card header's status icon; `running` is drawn when no spinner frame is given. */
export interface StatusGlyphs {
  pending: string;
  running: string;
  success: string;
  error: string;
  warning: string;
  info: string;
}

/** Row markers of the codemode card. */
export interface MarkGlyphs {
  cancelled: string;
  edit: string;
}

/** Punctuation the cards print between and around values. */
export interface TextGlyphs {
  /** Separator between short facts, with its surrounding spaces. */
  sep: string;
  ellipsis: string;
  /** Minus sign of diff counts such as `+3 −1`. */
  minus: string;
  /** Marker for a line break folded into one row, with its surrounding spaces. */
  lineBreak: string;
  /** Separator between an MCP server and its tool, with its surrounding spaces. */
  chevron: string;
  /** Placeholder for a missing value. */
  dash: string;
}

interface GlyphSet {
  box: BoxGlyphs;
  spinner: readonly string[];
  tree: TreeGlyphs;
  bracket: { left: string; right: string };
  status: StatusGlyphs;
  marks: MarkGlyphs;
  text: TextGlyphs;
}

const UNICODE: GlyphSet = {
  box: {
    topLeft: "╭",
    topRight: "╮",
    bottomLeft: "╰",
    bottomRight: "╯",
    horizontal: "─",
    vertical: "│",
    teeRight: "├",
    teeLeft: "┤",
  },
  // Braille spinner frames, as oh-my-pi draws a running call.
  spinner: ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"],
  tree: { branch: "├─", last: "└─", vertical: "│" },
  bracket: { left: "⟨", right: "⟩" },
  status: { pending: "◌", running: "⟳", success: "✔", error: "✘", warning: "⚠", info: "•" },
  marks: { cancelled: "⊘", edit: "✎" },
  text: { sep: " · ", ellipsis: "…", minus: "−", lineBreak: " ↵ ", chevron: " › ", dash: "—" },
};

const NERD: GlyphSet = {
  box: { ...UNICODE.box },
  spinner: [...UNICODE.spinner],
  tree: { ...UNICODE.tree },
  bracket: { ...UNICODE.bracket },
  // Nerd Font private-use icons, from oh-my-pi's `nerd` symbol preset.
  status: {
    pending: "\uf254",
    running: "\uf110",
    success: "\uf00c",
    error: "\uf00d",
    warning: "\uf12a",
    info: "\uf129",
  },
  marks: { cancelled: "\uf04d", edit: "\uea73" },
  text: { ...UNICODE.text },
};

const ASCII: GlyphSet = {
  box: {
    topLeft: "+",
    topRight: "+",
    bottomLeft: "+",
    bottomRight: "+",
    horizontal: "-",
    vertical: "|",
    teeRight: "+",
    teeLeft: "+",
  },
  spinner: ["|", "/", "-", "\\"],
  tree: { branch: "|-", last: "`-", vertical: "|" },
  bracket: { left: "<", right: ">" },
  // omp's ascii status marks: bracketed, so a test that reads the plain text knows the mode at a glance.
  status: {
    pending: "[ ]",
    running: "[~]",
    success: "[+]",
    error: "[-]",
    warning: "[!]",
    info: "[i]",
  },
  marks: { cancelled: "[#]", edit: "~" },
  text: { sep: " | ", ellipsis: "...", minus: "-", lineBreak: " \\n ", chevron: " > ", dash: "-" },
};

const SETS: Record<CardGlyphMode, GlyphSet> = { unicode: UNICODE, nerd: NERD, ascii: ASCII };

/** Characters for card frames in the active glyph set. */
export const BOX: BoxGlyphs = { ...UNICODE.box };

/** Spinner frames in the active glyph set. */
export const SPINNER_FRAMES: readonly string[] = [...UNICODE.spinner];

/** Tree connectors in the active glyph set. */
export const TREE: TreeGlyphs = { ...UNICODE.tree };

/** Text punctuation in the active glyph set. */
export const TEXT: TextGlyphs = { ...UNICODE.text };

/** Brackets around header badges such as diff counts. */
export const BRACKET: { left: string; right: string } = { ...UNICODE.bracket };

/** Status icon glyphs in the active glyph set. */
export const STATUS_GLYPHS: StatusGlyphs = { ...UNICODE.status };

/** Codemode row markers in the active glyph set. */
export const MARKS: MarkGlyphs = { ...UNICODE.marks };

let activeMode: CardGlyphMode = "unicode";
let epoch = 0;

/** Number of glyph set changes so far; part of every card's cache key. */
export function cardGlyphEpoch(): number {
  return epoch;
}

/** The glyph set cards currently draw with. */
export function cardGlyphMode(): CardGlyphMode {
  return activeMode;
}

/**
 * Switches every card to a glyph set. The exported objects are updated in place, so cards already on screen pick the
 * new set up on their next render. Returns whether anything changed.
 */
export function setCardGlyphMode(mode: CardGlyphMode): boolean {
  if (mode === activeMode) return false;
  const set = SETS[mode];
  Object.assign(BOX, set.box);
  Object.assign(TREE, set.tree);
  Object.assign(BRACKET, set.bracket);
  Object.assign(STATUS_GLYPHS, set.status);
  Object.assign(MARKS, set.marks);
  Object.assign(TEXT, set.text);
  (SPINNER_FRAMES as string[]).splice(0, SPINNER_FRAMES.length, ...set.spinner);
  activeMode = mode;
  epoch++;
  return true;
}
