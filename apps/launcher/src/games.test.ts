import { describe, expect, it } from "vitest";
import type { GameInfo } from "./api";
import { addedGames, availableGames } from "./games";

const game = (id: string) => ({ id, name: id }) as GameInfo;
const all = [game("cyberpunk2077"), game("stardewvalley"), game("witcher3")];

describe("added games", () => {
  it("are the player's, in the order they were added, without games no longer loaded", () => {
    expect(addedGames(all, ["witcher3", "bg3", "cyberpunk2077"]).map((g) => g.id)).toEqual(["witcher3", "cyberpunk2077"]);
  });

  it("leave the rest to add", () => {
    expect(availableGames(all, ["witcher3"]).map((g) => g.id)).toEqual(["cyberpunk2077", "stardewvalley"]);
  });
});
