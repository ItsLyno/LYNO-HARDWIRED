import type { InstanceProfiles, ProfileRow } from "./api";

export type ProfileAction = "open" | "rename" | "copy" | "delete";

export function profileActions(instance: InstanceProfiles, row: ProfileRow): ProfileAction[] {
  const open: ProfileAction[] = row.active ? [] : ["open"];
  if (row.kind !== "own" || !instance.active) return open;
  return [...open, "rename", "copy", ...(instance.profiles.length > 1 ? (["delete"] as const) : [])];
}
