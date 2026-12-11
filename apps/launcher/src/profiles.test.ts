import { describe, expect, it } from "vitest";
import type { InstanceProfiles, ProfileRow } from "./api";
import { profileActions } from "./profiles";

const own = (name: string, active = false): ProfileRow => ({ name, kind: "own", active });
const instance = (active: boolean, profiles: ProfileRow[], build = false): InstanceProfiles => ({ name: "MO2", dir: "D:/MO2", build, active, profiles });

describe("profile actions", () => {
  it("edit the player's profiles of the active instance, deleting only when another is left", () => {
    const i = instance(true, [own("Default", true), own("Test")]);
    expect(profileActions(i, i.profiles[0])).toEqual(["rename", "copy", "delete"]);
    expect(profileActions(i, i.profiles[1])).toEqual(["open", "rename", "copy", "delete"]);
    const single = instance(true, [own("Default", true)]);
    expect(profileActions(single, single.profiles[0])).toEqual(["rename", "copy"]);
  });

  it("only open profiles of another instance and the build's", () => {
    const other = instance(false, [own("Default"), own("Test")]);
    expect(profileActions(other, other.profiles[0])).toEqual(["open"]);
    const build = instance(true, [{ name: "LYNO", kind: "build", active: true }, { name: "Coop", kind: "coop", active: false }], true);
    expect(profileActions(build, build.profiles[0])).toEqual([]);
    expect(profileActions(build, build.profiles[1])).toEqual(["open"]);
  });
});
