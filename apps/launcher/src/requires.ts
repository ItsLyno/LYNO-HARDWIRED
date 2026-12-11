import type { RequireInfo } from "./api";

export function requireAction(r: RequireInfo): "install" | "update" | null {
  if (r.manual) return null;
  if (r.installed === null) return "install";
  return r.latest !== null && r.latest !== r.installed ? "update" : null;
}
