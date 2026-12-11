import { Select } from "@base-ui/react/select";
import { Check, ChevronsUpDown, Plus, TriangleAlert } from "lucide-react";
import { useEffect, useState } from "react";
import type { GameInfo } from "../api";
import { plural } from "../format";
import { addedGames } from "../games";
import { cn } from "../lib/cn";
import { useApp } from "../store";
import { Skeleton } from "./Skeleton";

export function GameCover(props: { game: Pick<GameInfo, "name" | "cover">; className?: string }) {
  const initials = props.game.name
    .split(/\s+/)
    .filter((w) => /^[\p{L}\p{N}]/u.test(w))
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("");
  return props.game.cover ? (
    <img src={props.game.cover} alt="" draggable={false} className={cn("shrink-0 rounded-md object-cover", props.className)} />
  ) : (
    <span
      aria-hidden
      className={cn("flex shrink-0 items-center justify-center rounded-md border border-line bg-raised font-semibold text-muted", props.className)}
    >
      {initials}
    </span>
  );
}

function found(g: GameInfo) {
  const where = g.dir ? (g.store ? `Найдена в ${g.store}` : "Папка указана") : "Не найдена на этом компьютере";
  const mo2 = g.instances ? `${g.instances} ${plural(g.instances, "установка", "установки", "установок")} MO2` : "MO2 ещё нет";
  return `${where} · ${mo2}`;
}

/** The game the launcher shows. `card`: the sidebar's, with the games the player added; otherwise every game it can manage. */
export function GamePicker(props: { variant?: "field" | "card" }) {
  const { games, settings, progress, refreshGames, selectGame, openSettings } = useApp();
  useEffect(() => {
    if (!games) void refreshGames();
  }, [games, refreshGames]);
  const active = games?.games.find((g) => g.id === settings?.activeGame);
  const card = props.variant === "card";
  const [open, setOpen] = useState(false);
  const listed = games && settings && card ? addedGames(games.games, settings.games) : (games?.games ?? []);
  if (!games || !active) {
    return (
      <div
        role="status"
        aria-label="Загрузка игры…"
        className={cn("flex w-full items-center gap-2.5 rounded-lg border border-line p-1.5", card ? "bg-surface" : "bg-bg pr-3")}
      >
        <Skeleton className={cn("shrink-0 rounded-md", card ? "h-10 w-7.5" : "h-9 w-7")} />
        <span className="min-w-0 flex-1 space-y-2">
          <Skeleton shape="pill" className="h-3 w-28" />
          <Skeleton shape="pill" className="h-2.5 w-40 max-w-full" />
        </span>
      </div>
    );
  }
  return (
    <Select.Root
      open={open}
      onOpenChange={setOpen}
      value={active.id}
      disabled={!!progress}
      onValueChange={(id) => {
        if (typeof id === "string" && id !== active.id) void selectGame(id);
      }}
    >
      <Select.Trigger
        aria-label="Игра"
        className={cn(
          "flex w-full items-center gap-2.5 rounded-lg text-left transition-colors outline-none hover:bg-raised/60 focus-visible:ring-1 focus-visible:ring-accent disabled:opacity-60",
          card ? "bg-surface p-1.5" : "border border-line bg-bg p-1.5 pr-3",
        )}
      >
        <GameCover game={active} className={card ? "h-8 w-6 text-[11px]" : "h-9 w-7 text-[10px]"} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] font-medium">{active.name}</span>
          {!card && <span className="block truncate text-[11px] text-faint">{found(active)}</span>}
        </span>
        <ChevronsUpDown size={14} className="shrink-0 text-faint" />
      </Select.Trigger>
      <Select.Portal>
        <Select.Positioner sideOffset={6} alignItemWithTrigger={false} className="z-60 outline-none">
          <Select.Popup className="popover max-h-[min(420px,var(--available-height))] w-(--anchor-width) min-w-72 overflow-y-auto p-1 shadow-2xl outline-none">
            <Select.List>
              {listed.map((g) => (
                <Select.Item
                  key={g.id}
                  value={g.id}
                  className="flex cursor-default items-center gap-2.5 rounded-md p-1.5 pr-2.5 outline-none select-none data-highlighted:bg-raised"
                >
                  <GameCover game={g} className="h-10 w-7.5 text-[11px]" />
                  <span className="min-w-0 flex-1">
                    <Select.ItemText className="block truncate text-[13px] font-medium">{g.name}</Select.ItemText>
                    <span className="block truncate text-[11px] text-faint">{found(g)}</span>
                  </span>
                  <Select.ItemIndicator>
                    <Check size={14} className="text-accent" />
                  </Select.ItemIndicator>
                </Select.Item>
              ))}
            </Select.List>
            {card && (
              <>
                <div className="mx-1 my-1 border-t border-line" />
                <button
                  onClick={() => {
                    setOpen(false);
                    openSettings("games");
                  }}
                  className="flex w-full cursor-default items-center gap-2.5 rounded-md p-1.5 pr-2.5 text-left text-[13px] text-muted outline-none hover:bg-raised hover:text-fg"
                >
                  <span className="flex h-6 w-7.5 shrink-0 items-center justify-center">
                    <Plus size={15} />
                  </span>
                  Добавить игру…
                </button>
              </>
            )}
            {!card && games.errors.length > 0 && (
              <>
                <div className="mx-1 my-1 border-t border-line" />
                {games.errors.map((e) => (
                  <div key={e.dir} className="flex items-center gap-2.5 p-1.5 pr-2.5" title={e.dir}>
                    <span className="flex h-10 w-7.5 shrink-0 items-center justify-center rounded-md border border-line bg-raised">
                      <TriangleAlert size={14} className="text-bad" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] text-muted">plugins/{e.dir.split(/[\\/]/).pop()}</span>
                      <span className="block truncate text-[11px] text-bad">{e.message}</span>
                    </span>
                  </div>
                ))}
              </>
            )}
          </Select.Popup>
        </Select.Positioner>
      </Select.Portal>
    </Select.Root>
  );
}
