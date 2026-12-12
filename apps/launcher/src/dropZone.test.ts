import { afterEach, describe, expect, it, vi } from "vitest";
import {
  formatDropHint,
  highlightDropLine,
  registerDropTarget,
  resolveDropSpot,
} from "./dropZone";

describe("dropZone", () => {
  afterEach(() => {
    registerDropTarget(null);
  });

  it("delegates spot resolution and line highlight to the registered target", () => {
    expect(resolveDropSpot(10, 20)).toBeNull();
    const resolve = vi.fn(() => ({ after: "ModA", lineY: 144 }));
    const highlight = vi.fn();
    registerDropTarget({ resolve, highlight });

    expect(resolveDropSpot(10, 20)).toEqual({ after: "ModA", lineY: 144 });
    expect(resolve).toHaveBeenCalledWith(10, 20);

    highlightDropLine(144);
    highlightDropLine(null);
    expect(highlight).toHaveBeenNthCalledWith(1, 144);
    expect(highlight).toHaveBeenNthCalledWith(2, null);
  });

  it("formats ghost destination hints for move and archive drags", () => {
    expect(formatDropHint(true, null)).toBe("");
    expect(formatDropHint(false, null)).toBe("· в список модов");
    expect(formatDropHint(true, { after: null, lineY: 200 })).toBe("· в конец: важнее всех");
    expect(formatDropHint(true, { after: "CET", lineY: 100 })).toBe("· важнее CET");
    expect(formatDropHint(true, { after: "Core_separator", lineY: 64 })).toBe("· сюда");
  });
});
