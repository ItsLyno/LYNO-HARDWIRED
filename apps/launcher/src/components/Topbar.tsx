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
    <header data-tauri-drag-region className="flex h-12 shrink-0 items-center gap-3 border-b border-line bg-bg/70 pl-5 backdrop-blur-md">
      <div ref={slotRef("title")} data-tauri-drag-region className="flex min-w-0 flex-1 items-baseline gap-3" />
      <div className="flex items-center gap-1">
        <Inbox />
        <Launch />
      </div>
      <div className="h-4 w-px bg-line" />
      <div className="flex h-full items-stretch">
        <WinButton label="Свернуть" onClick={() => win?.minimize()}>
          <Minus size={16} strokeWidth={1.5} />
        </WinButton>
        <WinButton label="Развернуть" onClick={() => win?.toggleMaximize()}>
          <Square size={12} strokeWidth={1.5} />
        </WinButton>
        <WinButton label="Закрыть" danger onClick={() => win?.close()}>
          <X size={16} strokeWidth={1.5} />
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
      className={`flex w-11 items-center justify-center text-muted transition-colors ${
        props.danger ? "hover:bg-[#c42b1c] hover:text-white" : "hover:bg-white/6 hover:text-fg"
      }`}
    >
      {props.children}
    </button>
  );
}
