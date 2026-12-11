import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Minus, Square, X } from "lucide-react";
import type { ReactNode } from "react";
import logo from "../assets/logo.webp";
import { activeInstance, useApp, type Page } from "../store";
import { Inbox } from "./Inbox";
import { Launch } from "./Launch";

/** `build`: only with the build's instance. */
const tabs: { id: Page; label: string; author?: boolean; build?: boolean }[] = [
  { id: "mods", label: "Моды" },
  { id: "release", label: "Выпуск", author: true, build: true },
  { id: "settings", label: "Настройки" },
];

// The window is frameless: this bar is the title bar, navigation and window controls.
export function Header() {
  const { page, setPage, settings } = useApp();
  const authorMode = !!settings?.authorMode;
  const isBuild = !!activeInstance(settings)?.build;
  const win = isTauri() ? getCurrentWindow() : null;

  return (
    <header data-tauri-drag-region className="flex h-14 shrink-0 items-center gap-6 pr-2 pl-6">
      <div data-tauri-drag-region className="flex items-center">
        {/* pointer-events-none: the drag region only reacts to the element it is set on, not its children. */}
        <img src={logo} alt="LYNO//HARDWIRED" draggable={false} className="pointer-events-none h-5 w-auto" />
      </div>
      <nav className="flex items-center gap-0.5 rounded-lg border border-line bg-surface p-0.5">
        {tabs.filter((t) => (!t.author || authorMode) && (!t.build || isBuild)).map((t) => (
          <button
            key={t.id}
            onClick={() => setPage(t.id)}
            className={`h-8 rounded-md px-4 text-[13px] transition-colors ${page === t.id ? "bg-raised text-fg" : "text-muted hover:text-fg"}`}
          >
            {t.label}
          </button>
        ))}
      </nav>
      <div data-tauri-drag-region className="h-full flex-1" />
      <div className="flex items-center gap-1 rounded-lg border border-line bg-surface p-0.5">
        <Inbox />
        <Launch />
      </div>
      <div className="flex items-center gap-1">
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
      className={`flex size-9 items-center justify-center rounded-control text-muted transition-colors ${
        props.danger ? "hover:bg-bad hover:text-white" : "hover:bg-raised hover:text-fg"
      }`}
    >
      {props.children}
    </button>
  );
}
