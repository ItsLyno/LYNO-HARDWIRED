import type {
  CatalogFile,
  CatalogPeriod,
  DownloadItem,
  ModRow,
  NexusJob,
  NexusUser,
  UpdatesView,
  UserRow,
} from "./api";
import { isJobActive } from "./store";

export type DownloadWay = "direct" | "webview" | "page";

export function downloadWay(account: NexusUser | null): DownloadWay {
  if (account?.premium) return "direct";
  return account ? "webview" : "page";
}

export function fileDownloadUrl(game: string, modId: number, fileId: number): string {
  return `https://www.nexusmods.com/${game}/mods/${modId}?tab=files&file_id=${fileId}&nmm=1`;
}

export function fileSize(file: CatalogFile): number | null {
  return file.size_in_bytes ?? (file.size_kb === null ? null : file.size_kb * 1024);
}

export function primaryFile(files: CatalogFile[]): CatalogFile | null {
  if (files.length === 1) return files[0];
  const mains = files.filter((f) => f.category_name === "MAIN");
  return mains.length === 1 ? mains[0] : null;
}

export function nexusModIdFromUrl(url: string | null): number | null {
  if (!url) return null;
  const m = /nexusmods\.com\/[^/]+\/mods\/(\d+)/i.exec(url);
  if (!m) return null;
  const id = Number(m[1]);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

export type InstalledState = "build" | "installed" | "disabled";

export function installedModState(
  modId: number,
  buildMods: ModRow[] | null,
  userMods: UserRow[] | null,
  updates: UpdatesView | null,
): InstalledState | null {
  let disabled = false;
  for (const row of buildMods ?? []) {
    if (row.kind !== "mod" || !row.installed || nexusModIdFromUrl(row.nexusUrl) !== modId) continue;
    if (row.enabled) return "build";
    disabled = true;
  }
  for (const row of userMods ?? []) {
    if (row.kind !== "mod" || nexusModIdFromUrl(row.nexusUrl) !== modId) continue;
    if (row.enabled) return "installed";
    disabled = true;
  }
  for (const row of updates?.mods ?? []) {
    if (row.modId !== modId) continue;
    return row.managed ? "build" : "installed";
  }
  return disabled ? "disabled" : null;
}

export function findDownloadedFile(downloads: DownloadItem[] | null, modId: number, fileId?: number): DownloadItem | null {
  if (!downloads) return null;
  if (fileId !== undefined) {
    return downloads.find((d) => d.modId === modId && d.fileId === fileId) ?? null;
  }
  return downloads.find((d) => d.modId === modId && !d.installed) ?? downloads.find((d) => d.modId === modId) ?? null;
}

export function findActiveJob(jobs: NexusJob[], modId: number, fileId?: number): NexusJob | null {
  return (
    jobs.find((j) => isJobActive(j) && j.modId === modId && (fileId === undefined || j.fileId === fileId)) ?? null
  );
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
  hideInstalled: boolean;
  adult: boolean;
}

export const NO_FILTERS: CatalogFilters = {
  category: null,
  tags: [],
  period: null,
  hideAi: false,
  hideInstalled: false,
  adult: false,
};

export function filtersActive(f: CatalogFilters): boolean {
  return f.category !== null || f.tags.length > 0 || f.period !== null || f.hideAi || f.hideInstalled || f.adult;
}

export function toggleTag(tags: string[], tag: string): string[] {
  return tags.includes(tag) ? tags.filter((t) => t !== tag) : [...tags, tag];
}
