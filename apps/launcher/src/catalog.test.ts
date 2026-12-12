import { describe, expect, it } from "vitest";
import {
  compactCount,
  downloadWay,
  fileDownloadUrl,
  filtersActive,
  installedModState,
  nexusModIdFromUrl,
  NO_FILTERS,
  primaryFile,
  toggleTag,
} from "./catalog";

describe("a catalog download", () => {
  it("goes straight to the queue for a Premium account", () => {
    expect(downloadWay({ name: "V", premium: true })).toBe("direct");
  });

  it("uses the built-in download window for a logged-in free account", () => {
    expect(downloadWay({ name: "V", premium: false })).toBe("webview");
  });

  it("opens the files page when not logged in", () => {
    expect(downloadWay(null)).toBe("page");
  });

  it("builds a direct nmm file download url", () => {
    expect(fileDownloadUrl("cyberpunk2077", 107, 9876)).toBe(
      "https://www.nexusmods.com/cyberpunk2077/mods/107?tab=files&file_id=9876&nmm=1",
    );
  });
});

describe("primaryFile", () => {
  const file = (file_id: number, category_name: string | null) => ({
    file_id,
    name: `f${file_id}`,
    version: "1.0",
    category_name,
    file_name: `f${file_id}.zip`,
    size_in_bytes: 1024,
    size_kb: null,
    uploaded_timestamp: 100,
  });

  it("picks the sole MAIN file or the only file", () => {
    expect(primaryFile([file(1, "MAIN"), file(2, "OPTIONAL")])?.file_id).toBe(1);
    expect(primaryFile([file(5, "OPTIONAL")])?.file_id).toBe(5);
  });

  it("returns null when multiple MAIN files exist or the list is empty", () => {
    expect(primaryFile([file(1, "MAIN"), file(2, "MAIN")])).toBeNull();
    expect(primaryFile([])).toBeNull();
  });
});

describe("installedModState", () => {
  it("parses Nexus mod ids from URLs", () => {
    expect(nexusModIdFromUrl("https://www.nexusmods.com/cyberpunk2077/mods/107?tab=files")).toBe(107);
    expect(nexusModIdFromUrl("https://example.com/foo")).toBeNull();
    expect(nexusModIdFromUrl(null)).toBeNull();
  });

  it("detects build, enabled user and disabled mods", () => {
    const buildMods = [
      { kind: "mod" as const, id: "cet", name: "CET", title: null, version: "1.0", author: null, nexusUrl: "https://www.nexusmods.com/cyberpunk2077/mods/107", enabled: true, optional: false, description: null, requires: [], size: 1, outdated: false, installed: true, recent: null, damaged: false, removed: false, published: true },
    ];
    const userMods = [
      { kind: "mod" as const, name: "My Mod", enabled: true, version: "1.0", nexusUrl: "https://www.nexusmods.com/cyberpunk2077/mods/200", after: null, buildId: null },
      { kind: "mod" as const, name: "Off Mod", enabled: false, version: "1.0", nexusUrl: "https://www.nexusmods.com/cyberpunk2077/mods/300", after: null, buildId: null },
    ];
    expect(installedModState(107, buildMods, userMods, null)).toBe("build");
    expect(installedModState(200, buildMods, userMods, null)).toBe("installed");
    expect(installedModState(300, buildMods, userMods, null)).toBe("disabled");
    expect(installedModState(999, buildMods, userMods, null)).toBeNull();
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
    expect(filtersActive({ ...NO_FILTERS, hideInstalled: true })).toBe(true);
    expect(filtersActive({ ...NO_FILTERS, adult: true })).toBe(true);
  });

  it("toggle a tag in and out keeping the order of choice", () => {
    expect(toggleTag(["Gameplay"], "Vehicles")).toEqual(["Gameplay", "Vehicles"]);
    expect(toggleTag(["Gameplay", "Vehicles"], "Gameplay")).toEqual(["Vehicles"]);
  });
});
