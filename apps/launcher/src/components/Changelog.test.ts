import { describe, expect, it } from "vitest";
import { noteLines, upcoming } from "./Changelog";

const log = [
  { version: "1.4.0", notes: ["c"] },
  { version: "1.3.2", notes: ["b"] },
  { version: "1.3.1", notes: ["a"] },
];

describe("upcoming", () => {
  it("lists the versions newer than the installed one", () => {
    expect(upcoming(log, "1.3.2").map((e) => e.version)).toEqual(["1.4.0"]);
  });

  it("lists everything when nothing is installed", () => {
    expect(upcoming(log, null)).toEqual(log);
  });

  it("lists everything when the installed version is older than the log", () => {
    expect(upcoming(log, "1.0.0")).toEqual(log);
  });
});

describe("noteLines", () => {
  it("splits release notes into lines without list markers", () => {
    expect(noteLines("Fixed menus.\n\n- Report for the author\n* Auto update\n")).toEqual(["Fixed menus.", "Report for the author", "Auto update"]);
  });
});
