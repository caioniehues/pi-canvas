/**
 * Reads the pixels of a PNG the way a terminal does, so a test can ask what the picture really shows. A PNG from the
 * rasterizer is 8-bit RGBA, which keeps this decoder short: an inflate and the five scanline filters of the spec.
 */
import { inflateSync } from "node:zlib";

interface Png {
  readonly width: number;
  readonly height: number;
  /** RGBA, four bytes per pixel. */
  readonly pixels: Buffer;
}

function paeth(left: number, above: number, upperLeft: number): number {
  const estimate = left + above - upperLeft;
  const toLeft = Math.abs(estimate - left);
  const toAbove = Math.abs(estimate - above);
  const toUpperLeft = Math.abs(estimate - upperLeft);
  if (toLeft <= toAbove && toLeft <= toUpperLeft) return left;
  return toAbove <= toUpperLeft ? above : upperLeft;
}

function decode(base64: string): Png {
  const png = Buffer.from(base64, "base64");
  let offset = 8;
  let width = 0;
  let height = 0;
  const data: Buffer[] = [];
  while (offset + 8 <= png.length) {
    const length = png.readUInt32BE(offset);
    const type = png.subarray(offset + 4, offset + 8).toString("ascii");
    const body = png.subarray(offset + 8, offset + 8 + length);
    if (type === "IHDR") {
      width = body.readUInt32BE(0);
      height = body.readUInt32BE(4);
      if (body[8] !== 8 || body[9] !== 6)
        throw new Error(`unexpected PNG format ${body[8]}/${body[9]}`);
    }
    if (type === "IDAT") data.push(body);
    if (type === "IEND") break;
    offset += 12 + length;
  }
  const raw = inflateSync(Buffer.concat(data));
  const stride = width * 4;
  const pixels = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x++) {
      const left = x >= 4 ? (pixels[y * stride + x - 4] ?? 0) : 0;
      const above = y >= 1 ? (pixels[(y - 1) * stride + x] ?? 0) : 0;
      const upperLeft = x >= 4 && y >= 1 ? (pixels[(y - 1) * stride + x - 4] ?? 0) : 0;
      const value = line[x] ?? 0;
      const undone =
        filter === 0
          ? value
          : filter === 1
            ? value + left
            : filter === 2
              ? value + above
              : filter === 3
                ? value + Math.floor((left + above) / 2)
                : value + paeth(left, above, upperLeft);
      pixels[y * stride + x] = undone & 0xff;
    }
  }
  return { width, height, pixels };
}

/** The colour of one pixel, as the terminal receives it. */
export function pixelAt(
  base64: string,
  x: number,
  y: number,
): readonly [number, number, number, number] {
  const { width, pixels } = decode(base64);
  const at = (y * width + x) * 4;
  return [pixels[at] ?? 0, pixels[at + 1] ?? 0, pixels[at + 2] ?? 0, pixels[at + 3] ?? 0];
}

/** Whether the picture holds an opaque pixel close to `hex`, within `tolerance` per channel. */
export function hasColor(base64: string, hex: string, tolerance = 8): boolean {
  const channels = (hex.slice(1).match(/../gu) ?? []).map((part) => Number.parseInt(part, 16));
  const [red = 0, green = 0, blue = 0] = channels;
  const { pixels } = decode(base64);
  for (let index = 0; index < pixels.length; index += 4) {
    if ((pixels[index + 3] ?? 0) < 200) continue;
    if (Math.abs((pixels[index] ?? 0) - red) > tolerance) continue;
    if (Math.abs((pixels[index + 1] ?? 0) - green) > tolerance) continue;
    if (Math.abs((pixels[index + 2] ?? 0) - blue) > tolerance) continue;
    return true;
  }
  return false;
}

/** How many pixels of the picture are not fully transparent. */
export function countOpaquePixels(base64: string): number {
  const { pixels } = decode(base64);
  let count = 0;
  for (let index = 3; index < pixels.length; index += 4) {
    if ((pixels[index] ?? 0) !== 0) count += 1;
  }
  return count;
}
