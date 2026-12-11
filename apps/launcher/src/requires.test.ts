import { describe, expect, it } from "vitest";
import { requireAction } from "./requires";

const smapi = (installed: string | null, latest: string | null, manual = false) => ({ name: "SMAPI", github: "Pathoschild/SMAPI", installed, latest, manual });

describe("a required mod", () => {
  it("is installed when missing and updated when GitHub has a newer release", () => {
    expect(requireAction(smapi(null, "4.5.2"))).toBe("install");
    expect(requireAction(smapi(null, null))).toBe("install");
    expect(requireAction(smapi("4.5.1", "4.5.2"))).toBe("update");
  });

  it("needs nothing when up to date or GitHub is out of reach", () => {
    expect(requireAction(smapi("4.5.2", "4.5.2"))).toBeNull();
    expect(requireAction(smapi("4.5.2", null))).toBeNull();
  });

  it("is left alone when the player put it into the game by hand", () => {
    expect(requireAction(smapi(null, "4.5.2", true))).toBeNull();
  });
});
