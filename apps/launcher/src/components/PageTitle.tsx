import type { ReactNode } from "react";
import { Slot } from "./Slot";

export function PageTitle({ children, sub }: { children: ReactNode; sub?: ReactNode }) {
  return (
    <Slot name="title">
      <h1 className="truncate text-sm font-medium">{children}</h1>
      {sub && <span className="truncate font-mono text-xs text-muted tabular-nums">{sub}</span>}
    </Slot>
  );
}
