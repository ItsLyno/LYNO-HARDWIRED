import type { NexusUser } from "./api";

export type DownloadWay = "direct" | "page";

export function downloadWay(account: NexusUser | null): DownloadWay {
  return account?.premium ? "direct" : "page";
}

export function compactCount(n: number): string {
  const [value, unit] = n >= 1_000_000 ? [n / 1_000_000, " млн"] : n >= 1_000 ? [n / 1_000, " тыс."] : [n, ""];
  const digits = value < 10 && unit ? 1 : 0;
  return `${Number(value.toFixed(digits)).toString().replace(".", ",")}${unit}`;
}
