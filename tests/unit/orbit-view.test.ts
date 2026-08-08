import { describe, expect, it } from "vitest";

import { projectOrbitPosition } from "../../src/ui/orbit-view";

describe("orbit-view projection", () => {
  it("preserves direction and monotonically compresses radial distance", () => {
    const inner = projectOrbitPosition([50_000_000, 0, 0]);
    const middle = projectOrbitPosition([0, 500_000_000, 0]);
    const outer = projectOrbitPosition([-5_000_000_000, 0, 0]);
    expect(inner.x).toBeGreaterThan(50);
    expect(middle.y).toBeLessThan(50);
    expect(outer.x).toBeLessThan(50);
    expect(50 - outer.x).toBeGreaterThan(50 - middle.y);
    expect(50 - middle.y).toBeGreaterThan(inner.x - 50);
  });
});
