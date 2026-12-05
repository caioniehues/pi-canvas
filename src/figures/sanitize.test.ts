import { describe, expect, it } from "vitest";
import { sanitizeSvg } from "./sanitize.ts";

describe("an SVG source before it is drawn", () => {
  it("loses an href that names a file or a URL", () => {
    const source =
      '<svg><image xlink:href="file:///etc/passwd"/><use href="https://example.com/x.svg#a"/></svg>';
    const clean = sanitizeSvg(source);
    expect(clean).not.toContain("file:///etc/passwd");
    expect(clean).not.toContain("https://example.com");
  });

  it("keeps an href that points inside the same source", () => {
    const source = '<svg><linearGradient id="g"/><rect fill="url(#g)" href="#g"/></svg>';
    expect(sanitizeSvg(source)).toBe(source);
  });

  it("loses an inline image too, so no SVG source draws a picture inside a picture", () => {
    const source = '<svg><image href="data:image/png;base64,iVBORw0KGgo="/></svg>';
    expect(sanitizeSvg(source)).toBe("<svg><image/></svg>");
  });

  it("loses a foreignObject and everything inside it", () => {
    const source =
      '<svg><rect width="10" height="10"/><foreignObject width="40" height="20"><div>secret</div></foreignObject><circle r="2"/></svg>';
    const clean = sanitizeSvg(source);
    expect(clean).not.toContain("foreignObject");
    expect(clean).not.toContain("secret");
    expect(clean).toContain("<rect");
    expect(clean).toContain("<circle");
  });
});
