import { ContextMenu } from "@base-ui/react/context-menu";
import { Plus, Rocket, Settings as SettingsIcon, Users } from "lucide-react";
import type { GameInfo } from "../api";
import { useEffect, useState, type PointerEvent, type ReactNode } from "react";
import { api, type InstanceProfiles, type ProfileRow } from "../api";
import Wordmark from "../assets/tessera-logo.svg?react";
import { addedGames } from "../games";
import { activeInstance, useApp } from "../store";
import { GameCover } from "./GamePicker";
import { ProfileDialog, type ProfileEdit } from "./ProfileDialog";
import { Skeleton } from "./Skeleton";
import { Downloads, Limits, Updates } from "./SidebarStatus";
import { slotRef } from "./Slot";

const ROW = "flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-[13px] transition-colors";
const rowTone = (on: boolean) => (on ? "bg-raised text-fg" : "text-muted hover:bg-raised hover:text-fg");

const WIDTH_KEY = "lyno.sidebarWidth";
const WIDTH_MIN = 240;
const WIDTH_MAX = 480;
const WIDTH_DEFAULT = 288;
const clampWidth = (w: number) => Math.min(WIDTH_MAX, Math.max(WIDTH_MIN, w));

function useSidebarWidth() {
  const [width, setWidth] = useState(() => {
    const saved = Number(localStorage.getItem(WIDTH_KEY));
    return saved ? clampWidth(saved) : WIDTH_DEFAULT;
  });
  const resize = (to: number) => {
    const next = clampWidth(to);
    setWidth(next);
    localStorage.setItem(WIDTH_KEY, String(next));
  };
  return { width, resize };
}

export function Sidebar() {
  const { width, resize } = useSidebarWidth();
  const drag = (e: PointerEvent<HTMLDivElement>) => {
    if (e.buttons !== 1) return;
    resize(e.clientX);
  };
  return (
    <aside style={{ width }} className="relative z-30 flex shrink-0 flex-col border-r border-line bg-bg">
      <div data-tauri-drag-region className="flex h-12 shrink-0 items-center px-4">
        <Wordmark role="img" aria-label="Tessera" className="pointer-events-none h-4 w-auto text-accent" />
      </div>
      <MainNav />
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Ширина боковой панели"
        onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
        onPointerMove={drag}
        onDoubleClick={() => resize(WIDTH_DEFAULT)}
        className="absolute inset-y-0 -right-1 z-10 w-2 cursor-col-resize after:absolute after:inset-y-0 after:left-1/2 after:w-px after:-translate-x-1/2 after:transition-colors hover:after:bg-accent/60 active:after:bg-accent"
      />
    </aside>
  );
}

function MainNav() {
  const { page, setPage, openSettings, settings, games, refreshGames } = useApp();
  useEffect(() => {
    if (!games) void refreshGames();
  }, [games, refreshGames]);
  const isBuild = !!activeInstance(settings)?.build;
  const shown = games && settings ? addedGames(games.games, settings.games) : null;
  return (
    <>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
        {!shown && <ProfilesSkeleton />}
        {shown?.map((g) => (
          <div key={g.id} className="pt-1">
            <GameRow game={g} active={g.id === settings?.activeGame} />
            {g.id === settings?.activeGame && <GameProfiles />}
          </div>
        ))}
        {shown && (
          <button onClick={() => openSettings("games")} className={`${ROW} mt-1 ${rowTone(false)}`}>
            <span className="flex w-6 justify-center">
              <Plus size={16} className="text-faint" />
            </span>
            Добавить игру
          </button>
        )}
        {settings?.authorMode && isBuild && (
          <>
            <Label>Автор</Label>
            <button onClick={() => setPage("release")} className={`${ROW} ${rowTone(page === "release")}`}>
              <Rocket size={16} className="text-faint" />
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
          <SettingsIcon size={16} className="text-faint" />
          Настройки
        </button>
      </div>
    </>
  );
}

function GameRow({ game, active }: { game: GameInfo; active: boolean }) {
  const { progress, selectGame } = useApp();
  return (
    <button
      disabled={!!progress && !active}
      onClick={() => !active && void selectGame(game.id)}
      className={`flex h-11 w-full items-center gap-2.5 rounded-md px-1.5 text-left text-[13px] transition-colors disabled:opacity-50 ${
        active ? "font-medium text-fg" : "text-muted hover:bg-raised hover:text-fg"
      }`}
    >
      <GameCover game={game} className={`h-9 w-6.5 text-[10px] ${active ? "ring-1 ring-accent" : ""}`} />
      <span className="min-w-0 flex-1 truncate">{game.name}</span>
    </button>
  );
}

function GameProfiles() {
  const { page, openSettings, profileTree } = useApp();
  const [edit, setEdit] = useState<{ edit: ProfileEdit; instance: string } | null>(null);
  const titled = profileTree.length > 1;
  return (
    <div className="pl-2">
      {profileTree.length === 0 && (
        <Label action={<IconButton label="Установить Mod Organizer 2" onClick={() => openSettings("profiles")}><Plus size={14} /></IconButton>}>
          Профили
        </Label>
      )}
      {profileTree.map((i) => (
        <div key={i.dir}>
          <Label
            action={
              i.active && !i.build ? (
                <IconButton
                  label="Новый профиль"
                  onClick={() => setEdit({ instance: i.name, edit: { kind: "create", from: i.profiles.find((p) => p.active)?.name ?? "Default" } })}
                >
                  <Plus size={14} />
                </IconButton>
              ) : undefined
            }
          >
            <span title={i.dir} className="truncate">{titled ? i.name : "Профили"}</span>
          </Label>
          {i.profiles.length === 0 && (
            <ProfileButton instance={i} row={{ name: "Не установлена", kind: "build", active: false }} />
          )}
          {i.profiles.map((p) => (
            <div key={p.name}>
              <ProfileButton instance={i} row={p} onEdit={(e) => setEdit({ instance: i.name, edit: e })} />
              {p.active && page === "mods" && <div ref={slotRef("categories")} />}
            </div>
          ))}
        </div>
      ))}
      {edit && <ProfileDialog edit={edit.edit} instance={edit.instance} onClose={() => setEdit(null)} />}
    </div>
  );
}

/** A profile of the sidebar. Right click on a player's profile of the active instance edits it. */
function ProfileButton(props: { instance: InstanceProfiles; row: ProfileRow; onEdit?: (edit: ProfileEdit) => void }) {
  const { page, setPage, progress, switchInstance } = useApp();
  const { instance, row } = props;
  const open = () => switchInstance(() => (instance.profiles.length ? api.profileSelect(instance.dir, row.name) : api.instanceSelect(instance.dir)));
  const button = (
    <button
      disabled={!!progress && !row.active}
      onClick={() => (row.active ? setPage("mods") : void open())}
      title={row.kind === "coop" ? "Только моды автора, как у всех игроков" : undefined}
      className={`${ROW} ${rowTone(row.active && page === "mods")} ${row.active ? "font-medium text-fg" : ""} disabled:opacity-50`}
    >
      <ProfileMark profile={row} />
      <span className="min-w-0 flex-1 truncate">{row.name}</span>
      {row.kind === "build" && instance.profiles.length > 0 && <span className="rounded-full border border-line px-1.5 text-[10px] text-faint">сборка</span>}
    </button>
  );
  if (row.kind !== "own" || !instance.active || !props.onEdit) return button;
  const onEdit = props.onEdit;
  return (
    <ContextMenu.Root>
      <ContextMenu.Trigger render={<div />}>{button}</ContextMenu.Trigger>
      <ContextMenu.Portal>
        <ContextMenu.Positioner className="z-60 outline-none">
          <ContextMenu.Popup className="popover w-48 p-1 text-[13px] shadow-lg outline-none">
            {!row.active && <MenuItem onClick={() => void open()}>Открыть</MenuItem>}
            <MenuItem onClick={() => onEdit({ kind: "rename", name: row.name })}>Переименовать…</MenuItem>
            <MenuItem onClick={() => onEdit({ kind: "create", from: row.name })}>Копировать…</MenuItem>
            <ContextMenu.Separator className="mx-1 my-1 border-t border-line" />
            <MenuItem danger onClick={() => onEdit({ kind: "delete", name: row.name })}>
              Удалить…
            </MenuItem>
          </ContextMenu.Popup>
        </ContextMenu.Positioner>
      </ContextMenu.Portal>
    </ContextMenu.Root>
  );
}

function MenuItem(props: { onClick: () => void; danger?: boolean; children: ReactNode }) {
  return (
    <ContextMenu.Item
      onClick={props.onClick}
      className={`flex h-8 cursor-default items-center rounded-md px-2.5 outline-none select-none data-highlighted:bg-raised ${props.danger ? "text-bad" : "text-fg"}`}
    >
      {props.children}
    </ContextMenu.Item>
  );
}

function ProfileMark({ profile }: { profile: ProfileRow }) {
  if (profile.kind === "coop") return <Users size={16} className={profile.active ? "text-accent" : "text-faint"} />;
  return (
<span className={`mx-1 size-2 shrink-0 rounded-full ${profile.active ? "bg-accent" : "bg-faint/60"}`} />
  );
}

function ProfilesSkeleton() {
  return (
    <div role="status" aria-label="Загрузка профилей…">
      <div className="flex h-8 items-center pt-3 pl-2">
        <Skeleton shape="pill" className="h-2.5 w-14" />
      </div>
      {["w-24", "w-16", "w-20"].map((w) => (
        <div key={w} className="flex h-8 items-center gap-2 px-2">
          <Skeleton className="size-4" />
          <Skeleton shape="pill" className={`h-3 ${w}`} />
        </div>
      ))}
    </div>
  );
}

function Label(props: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex h-8 items-center justify-between pt-3 pr-1 pl-2 text-[11px] font-medium text-faint">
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
