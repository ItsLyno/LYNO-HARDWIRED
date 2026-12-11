import { describe, expect, it } from "vitest";
import { accentRgb, accentText } from "./accent";

describe("accent", () => {
  it("reads #rrggbb into channels", () => {
    expect(accentRgb("#f3e600")).toEqual([243, 230, 0]);
  });

  it("puts dark text on a light accent and light text on a dark one", () => {
    expect(accentText("#f3e600")).toBe("#121212");
    expect(accentText("#8fd14f")).toBe("#121212");
    expect(accentText("#1f3fbf")).toBe("#ffffff");
  });
});
