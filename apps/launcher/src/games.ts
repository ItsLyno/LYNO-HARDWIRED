import type { GameInfo } from "./api";

export function addedGames(games: GameInfo[], added: string[]): GameInfo[] {
  return added.flatMap((id) => games.filter((g) => g.id === id));
}

export function availableGames(games: GameInfo[], added: string[]): GameInfo[] {
  return games.filter((g) => !added.includes(g.id));
}
