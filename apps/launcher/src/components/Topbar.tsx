import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Minus, Square, X } from "lucide-react";
import type { ReactNode } from "react";
import { Inbox } from "./Inbox";
import { Launch } from "./Launch";
import { slotRef } from "./Slot";

// The window is frameless: this bar is the title bar and holds the window controls.
export function Topbar() {
  const win = isTauri() ? getCurrentWindow() : null;
  return (
    <header data-tauri-drag-region className="flex h-13 shrink-0 items-center gap-3 border-b border-line pr-2 pl-5">
      <div ref={slotRef("title")} data-tauri-drag-region className="flex min-w-0 flex-1 items-baseline gap-3" />
      <div className="flex items-center gap-1">
        <Inbox />
        <Launch />
      </div>
      <div className="ml-1 flex items-center">
        <WinButton label="Свернуть" onClick={() => win?.minimize()}>
          <Minus size={14} />
        </WinButton>
        <WinButton label="Развернуть" onClick={() => win?.toggleMaximize()}>
          <Square size={11} />
        </WinButton>
        <WinButton label="Закрыть" danger onClick={() => win?.close()}>
          <X size={15} />
        </WinButton>
      </div>
    </header>
  );
}

function WinButton(props: { label: string; danger?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      aria-label={props.label}
      title={props.label}
      onClick={props.onClick}
      className={`flex size-8 items-center justify-center rounded-control text-muted transition-colors ${
        props.danger ? "hover:bg-bad hover:text-white" : "hover:bg-raised hover:text-fg"
      }`}
    >
      {props.children}
    </button>
  );
}
