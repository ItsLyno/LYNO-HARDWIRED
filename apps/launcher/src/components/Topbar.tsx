import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Minus, Square, X } from "lucide-react";
import type { ReactNode } from "react";
import { Inbox } from "./Inbox";
import { Launch } from "./Launch";
import { slotRef } from "./Slot";

// The window is frameless: this bar is the title bar and holds the window controls.
export function Topbar() {
  return (
    <header data-tauri-drag-region className="relative z-30 flex h-12 shrink-0 items-center gap-2 px-6">
      <div
        ref={slotRef("title")}
        data-tauri-drag-region
        className="flex h-9 min-w-0 shrink items-center gap-3 rounded-lg border border-line bg-surface/80 px-3.5 backdrop-blur-md empty:hidden"
      />
      <div data-tauri-drag-region className="h-full flex-1" />
      <div className="flex h-9 shrink-0 items-center gap-1 rounded-lg border border-line bg-surface/80 px-1 backdrop-blur-md">
        <Inbox />
        <Launch />
      </div>
      <WindowControls />
    </header>
  );
}

export function WindowControls() {
  const win = isTauri() ? getCurrentWindow() : null;
  return (
    <div className="flex h-9 items-center gap-0.5 rounded-lg border border-line bg-surface/80 px-1 backdrop-blur-md">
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
  );
}

function WinButton(props: { label: string; danger?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      aria-label={props.label}
      title={props.label}
      onClick={props.onClick}
      className={`flex size-7 items-center justify-center rounded-md text-muted transition-colors ${
        props.danger ? "hover:bg-[#c42b1c] hover:text-white" : "hover:bg-white/6 hover:text-fg"
      }`}
    >
      {props.children}
    </button>
  );
}
