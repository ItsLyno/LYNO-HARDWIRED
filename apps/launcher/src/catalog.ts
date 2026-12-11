import type { CatalogPeriod, NexusUser } from "./api";

export type DownloadWay = "direct" | "page";

export function downloadWay(account: NexusUser | null): DownloadWay {
  return account?.premium ? "direct" : "page";
}

export function compactCount(n: number): string {
  const [value, unit] = n >= 1_000_000 ? [n / 1_000_000, " млн"] : n >= 1_000 ? [n / 1_000, " тыс."] : [n, ""];
  const digits = value < 10 && unit ? 1 : 0;
  return `${Number(value.toFixed(digits)).toString().replace(".", ",")}${unit}`;
}

export interface CatalogFilters {
  category: string | null;
  tags: string[];
  period: CatalogPeriod | null;
  hideAi: boolean;
  adult: boolean;
}

export const NO_FILTERS: CatalogFilters = { category: null, tags: [], period: null, hideAi: false, adult: false };

export function filtersActive(f: CatalogFilters): boolean {
  return f.category !== null || f.tags.length > 0 || f.period !== null || f.hideAi || f.adult;
}

export function toggleTag(tags: string[], tag: string): string[] {
  return tags.includes(tag) ? tags.filter((t) => t !== tag) : [...tags, tag];
}
