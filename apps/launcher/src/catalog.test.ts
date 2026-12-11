import { describe, expect, it } from "vitest";
import { compactCount, downloadWay, filtersActive, NO_FILTERS, toggleTag } from "./catalog";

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

describe("catalog filters", () => {
  it("are active once anything narrows the list", () => {
    expect(filtersActive(NO_FILTERS)).toBe(false);
    expect(filtersActive({ ...NO_FILTERS, category: "Vehicles" })).toBe(true);
    expect(filtersActive({ ...NO_FILTERS, tags: ["Gameplay"] })).toBe(true);
    expect(filtersActive({ ...NO_FILTERS, period: "week" })).toBe(true);
    expect(filtersActive({ ...NO_FILTERS, hideAi: true })).toBe(true);
    expect(filtersActive({ ...NO_FILTERS, adult: true })).toBe(true);
  });

  it("toggle a tag in and out keeping the order of choice", () => {
    expect(toggleTag(["Gameplay"], "Vehicles")).toEqual(["Gameplay", "Vehicles"]);
    expect(toggleTag(["Gameplay", "Vehicles"], "Gameplay")).toEqual(["Vehicles"]);
  });
});
