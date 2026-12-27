import { describe, expect, test } from "vitest";
import { renderScaleFor } from "./resolution";

describe("canvas render scale", () => {
  test("matches the physical pixels of high-density phones up to the cap", () => {
    expect(renderScaleFor(360, 2, 560)).toBeCloseTo(720 / 560);
    expect(renderScaleFor(390, 3, 560)).toBe(2);
    expect(renderScaleFor(430, 3, 560)).toBe(2);
  });

  test("never drops below the original resolution", () => {
    expect(renderScaleFor(320, 1, 560)).toBe(1);
    expect(renderScaleFor(1920, 1, 560)).toBe(1);
    expect(renderScaleFor(Number.NaN, 1, 560)).toBe(1);
  });
});
