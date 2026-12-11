import { ArrowLeft, Plus, Rocket, Settings as SettingsIcon, Users } from "lucide-react";
import type { ReactNode } from "react";
import logo from "../assets/logo.webp";
import { SETTINGS_TABS } from "../pages/Settings";
import { activeInstance, profiles, useApp, type Profile } from "../store";
import { Downloads, Limits, Updates } from "./SidebarStatus";
import { slotRef } from "./Slot";

const ROW = "flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-[13px] transition-colors";
const rowTone = (on: boolean) => (on ? "bg-raised text-fg" : "text-muted hover:bg-raised hover:text-fg");

export function Sidebar() {
  const page = useApp((s) => s.page);
  return (
    <aside className="relative z-30 flex w-64 shrink-0 flex-col border-r border-line bg-surface">
      <div data-tauri-drag-region className="flex h-13 shrink-0 items-center px-4">
        <img src={logo} alt="LYNO//HARDWIRED" draggable={false} className="pointer-events-none h-4.5 w-auto" />
      </div>
      {page === "settings" ? <SettingsNav /> : <MainNav />}
    </aside>
  );
}

function MainNav() {
  const { page, setPage, openSettings, settings, status, progress, switchInstance } = useApp();
  const isBuild = !!activeInstance(settings)?.build;
  return (
    <>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
        <Label action={<IconButton label="Добавить профиль MO2" onClick={() => openSettings("profiles")}><Plus size={14} /></IconButton>}>
          Профили
        </Label>
        {profiles(settings, status).map((p) => (
          <div key={p.key}>
            <button
              disabled={!!progress && !p.active}
              onClick={() => (p.active ? setPage("mods") : void switchInstance(p.select))}
              title={p.kind === "coop" ? "Только моды автора, как у всех игроков" : p.dir}
              className={`${ROW} ${rowTone(p.active && page === "mods")} ${p.active ? "font-medium text-fg" : ""} disabled:opacity-50`}
            >
              <ProfileMark profile={p} />
              <span className="min-w-0 flex-1 truncate">{p.name}</span>
            </button>
            {p.active && page === "mods" && <div ref={slotRef("categories")} />}
          </div>
        ))}
        {settings?.authorMode && isBuild && (
          <>
            <Label>Автор</Label>
            <button onClick={() => setPage("release")} className={`${ROW} ${rowTone(page === "release")}`}>
              <Rocket size={14} />
              Выпуск
            </button>
          </>
        )}
      </div>
      <div className="shrink-0 space-y-0.5 border-t border-line p-2">
        <Updates />
        <Downloads />
        <Limits />
        <button onClick={() => openSettings("profiles")} className={`${ROW} ${rowTone(false)}`}>
          <SettingsIcon size={14} />
          Настройки
        </button>
      </div>
    </>
  );
}

function SettingsNav() {
  const { setPage, settingsTab } = useApp();
  return (
    <nav className="min-h-0 flex-1 space-y-0.5 overflow-y-auto px-2">
      <button onClick={() => setPage("mods")} className={`${ROW} mb-2 ${rowTone(false)}`}>
        <ArrowLeft size={14} />
        Назад
      </button>
      {SETTINGS_TABS.map(([id, label, Icon]) => (
        <button
          key={id}
          onClick={() => useApp.setState({ settingsTab: id })}
          aria-current={settingsTab === id}
          className={`${ROW} ${rowTone(settingsTab === id)}`}
        >
          <Icon size={14} />
          {label}
        </button>
      ))}
    </nav>
  );
}

function ProfileMark({ profile }: { profile: Profile }) {
  if (profile.kind === "coop") return <Users size={14} className={profile.active ? "text-neon" : ""} />;
  return (
<span className={`mx-[3px] size-2 shrink-0 rounded-full ${profile.active ? "bg-neon" : "bg-faint/60"}`} />
  );
}

function Label(props: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex h-8 items-center justify-between pt-3 pr-1 pl-2 text-[11px] font-medium tracking-wide text-faint uppercase">
      {props.children}
      {props.action}
    </div>
  );
}

function IconButton(props: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      aria-label={props.label}
      title={props.label}
      onClick={props.onClick}
      className="flex size-6 items-center justify-center rounded-md text-faint transition-colors hover:bg-raised hover:text-fg"
    >
      {props.children}
    </button>
  );
}
