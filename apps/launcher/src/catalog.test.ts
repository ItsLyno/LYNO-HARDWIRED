import { describe, expect, it } from "vitest";
import { compactCount, downloadWay } from "./catalog";

describe("a catalog download", () => {
  it("goes straight to the queue for a Premium account", () => {
    expect(downloadWay({ name: "V", premium: true })).toBe("direct");
  });

  it("opens the files page for a free account or without one", () => {
    expect(downloadWay({ name: "V", premium: false })).toBe("page");
    expect(downloadWay(null)).toBe("page");
  });
});

describe("a catalog count", () => {
  it("shortens thousands and millions the Russian way", () => {
    expect(compactCount(950)).toBe("950");
    expect(compactCount(45_136)).toBe("45 тыс.");
    expect(compactCount(1_500)).toBe("1,5 тыс.");
    expect(compactCount(2_106_387)).toBe("2,1 млн");
  });
});
