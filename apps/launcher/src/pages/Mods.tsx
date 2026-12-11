import { ChevronRight, ExternalLink, Power, PowerOff, FolderOpen, Lock, MoreHorizontal, Pencil, RefreshCw, Search, Trash2, type LucideIcon, TriangleAlert, Undo2, ArrowUp, Plus, RotateCw, CircleArrowUp, Wrench, Palette, Eraser, PackagePlus, SeparatorHorizontal, ScrollText, History, Anchor, Info, Link2, UserRound, Layers } from "lucide-react";
import { Switch as BaseSwitch } from "@base-ui/react/switch";
import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { api, OVERWRITE, type ModRow, type Need, type UserRow } from "../api";
import { Button } from "../components/Button";
import { Chip } from "../components/Chip";
import { ConflictViewer } from "../components/ConflictViewer";
import { LogViewer } from "../components/LogViewer";
import { ModMetadataEditor } from "../components/ModMetadataEditor";
import { ModlistHistory } from "../components/ModlistHistory";
import { pressToDrag } from "../components/DragGhost";
import { Notices } from "../components/Notices";
import { PageTitle } from "../components/PageTitle";
import { Skeleton } from "../components/Skeleton";
import { Slot } from "../components/Slot";
import { formatBytes, plural } from "../format";
import { activeInstance, useApp } from "../store";
import { GameCover } from "../components/GamePicker";
import { InstanceSetup } from "../components/InstanceSetup";
import { Dialog, DialogClose } from "../components/Dialog";
import { Checkbox } from "../components/Checkbox";

type Mod = Extract<ModRow, { kind: "mod" }>;
type UserMod = Extract<UserRow, { kind: "mod" }>;
/** A build group shows the player's mods still among the build's too: their version of a build mod, or one put there in MO2. */
type Group = { title: string | null; color: string | null; mods: (Mod | UserMod)[] };
type UserSeparator = Extract<UserRow, { kind: "separator" }>;
/** The player's mods under one of their separators; `sep` null: right under the section's header. */
type UserGroup = { sep: UserSeparator | null; mods: UserMod[] };
type Filter = "all" | "off" | "changes" | "updates";
/** A row the context menu acts on: a mod, a separator of the player or MO2's overwrite. `id`: manifest id of a build mod. */
type Target = {
  kind: "mod" | "separator" | "overwrite";
  folder: string;
  label: string;
  id: string | null;
  nexusUrl: string | null;
  installed: boolean;
  enabled: boolean;
  /** A build mod the player may remove (not core), and one they removed. */
  optional: boolean;
  removed: boolean;
  /** The player's version of this optional build mod. */
  buildId: string | null;
  /** A build mod of the installed (published) build: the author can take back their edits. */
  published: boolean;
  needs: Need[];
  color: string | null;
};
type Menu = { target: Target; x: number; y: number };
/** `after`: where a new separator goes. */
/** `many`: every selected row a delete goes to. */
type DialogRequest = { kind: "metadata" | "delete" | "reinstall" | "rollback" | "rename" | "color" | "separator" | "toMod" | "clear" | "logs" | "conflicts"; target: Target; after?: string | null; many?: Target[] };

/** MO2's folder of the separator above the player's own mods (`plan::USER_SEPARATOR`). */
const USER_SEPARATOR = "LYNO USER MODS_separator";

export function Mods() {
  const { run, build, buildError, status, progress, setModEnabled, settings, nexus, nexusUpdates, nexusChecking, checkNexus, userMods, refreshUserMods, refreshBuild, drag, fileOver, overwrite, installArchive } =
    useApp();
  // Both sections mirror MO2, where mods may have changed since the launcher last looked: reread on open and,
  // like MO2's Refresh, on F5 (which would otherwise reload the whole webview).
  const [reloading, setReloading] = useState(false);
  const reload = async () => {
    setReloading(true);
    try {
      await Promise.all([refreshUserMods(), refreshBuild()]);
    } finally {
      setReloading(false);
    }
  };
  useEffect(() => {
    void reload();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "F5") return;
      e.preventDefault();
      void reload();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  // A player's build mods come with the build: only the author (`canUpdate`) is shown their Nexus updates.
  const nexusUpdate = new Map(
    (nexusUpdates?.mods ?? []).flatMap((m) => (m.status.kind === "update" && m.canUpdate ? [[m.folder, { version: m.status.version, url: m.pageUrl }] as const] : [])),
  );
  const needs = new Map((nexusUpdates?.mods ?? []).map((m) => [m.folder, m.needs] as const));
  const buildTarget = (m: Mod): Target => ({
    kind: "mod",
    color: null,
    folder: m.name,
    label: m.title ?? m.name,
    id: m.id,
    nexusUrl: m.nexusUrl,
    installed: m.installed,
    enabled: m.enabled,
    optional: m.optional,
    removed: m.removed,
    buildId: null,
    published: m.published,
    needs: needs.get(m.name) ?? [],
  });
  const userTarget = (r: UserRow): Target =>
    r.kind === "mod"
      ? { kind: "mod", color: null, folder: r.name, label: r.name, id: null, nexusUrl: r.nexusUrl, installed: true, enabled: r.enabled, optional: false, removed: false, buildId: r.buildId, published: false, needs: needs.get(r.name) ?? [] }
      : { kind: "separator", color: r.color, folder: rowKey(r), label: r.title, id: null, nexusUrl: null, installed: true, enabled: true, optional: false, removed: false, buildId: null, published: false, needs: [] };
  // The author changes the build's separators like the player their own: title and color, from the launcher.
  const buildSeparator = (g: Group): Target => ({ kind: "separator", color: g.color, folder: `${g.title}_separator`, label: g.title!, id: null, nexusUrl: null, installed: true, enabled: true, optional: false, removed: false, buildId: null, published: false, needs: [] });
  const overwriteTarget: Target = { kind: "overwrite", color: null, folder: "overwrite", label: "Overwrite", id: null, nexusUrl: null, installed: true, enabled: true, optional: false, removed: false, buildId: null, published: false, needs: [] };
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [collapsed, setCollapsed] = useState<Set<string>>(loadCollapsed);
  const [menu, setMenu] = useState<Menu | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [current, setCurrent] = useState<string | null>(null);
  const [dialog, setDialog] = useState<DialogRequest | null>(null);
  const [history, setHistory] = useState(false);
  const [allConflicts, setAllConflicts] = useState(false);
  // Typing anywhere on the page searches, as in Explorer: a letter outside a text field goes to the search box.
  // Space stays the list's switch, the rest of the keys their own.
  const searchRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const onType = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1 || e.key === " ") return;
      const t = e.target as HTMLElement | null;
      if (t?.closest("input, textarea, select, [contenteditable=true]") || document.querySelector("[aria-modal=true], [role=menu]")) return;
      // Focused during keydown, the box itself receives the character.
      searchRef.current?.focus();
    };
    window.addEventListener("keydown", onType);
    return () => window.removeEventListener("keydown", onType);
  }, []);
  // Like MO2's list: a click selects a mod, Ctrl adds or takes one away, Shift a range of the rows shown.
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const anchor = useRef<string | null>(null);
  const shownRows = () => [...(listRef.current?.querySelectorAll<HTMLElement>("[data-row]") ?? [])].map((el) => el.dataset.row!);
  const select = (e: MouseEvent, key: string) => {
    const add = e.ctrlKey || e.metaKey;
    const next = add ? new Set(selected) : new Set<string>();
    const rows = shownRows();
    const [a, b] = [rows.indexOf(anchor.current ?? ""), rows.indexOf(key)];
    if (e.shiftKey && a >= 0) {
      for (const k of rows.slice(Math.min(a, b), Math.max(a, b) + 1)) next.add(k);
    } else {
      if (!add || !next.delete(key)) next.add(key);
      anchor.current = key;
    }
    setSelected(next);
  };
  const openMenu = (e: MouseEvent, target: Target) => {
    e.preventDefault();
    // A right click outside the selection selects that row, as in MO2.
    if (target.kind === "mod" && !selected.has(target.folder)) {
      setSelected(new Set([target.folder]));
      anchor.current = target.folder;
    }
    setMenu({ target, x: e.clientX, y: e.clientY });
  };
  const toggleGroup = (title: string) => {
    const next = new Set(collapsed);
    if (!next.delete(title)) next.add(title);
    setCollapsed(next);
    saveCollapsed(next);
  };
  const setAllCollapsed = (titles: string[]) => {
    const next = new Set(titles);
    setCollapsed(next);
    saveCollapsed(next);
  };
  // The sidebar opens a folded group and scrolls it under the table header.
  const jump = (key: string) => {
    if (collapsed.has(key)) toggleGroup(key);
    requestAnimationFrame(() => {
      const list = listRef.current;
      const group = list?.querySelector<HTMLElement>(`tbody[data-group="${CSS.escape(key)}"]`);
      if (!list || !group) return;
      const top = list.scrollTop + group.getBoundingClientRect().top - list.getBoundingClientRect().top - HEADER_PX;
      list.scrollTo({ top, behavior: "smooth" });
    });
  };
  // The group under the table header is the one highlighted in the sidebar.
  const trackCurrent = () => {
    const list = listRef.current;
    if (!list) return;
    const edge = list.getBoundingClientRect().top + HEADER_PX + 1;
    let key: string | null = null;
    for (const g of list.querySelectorAll<HTMLElement>("tbody[data-group]")) {
      if (g.getBoundingClientRect().top > edge) break;
      key = g.dataset.group!;
    }
    setCurrent(key);
  };

  const isChange = (m: Mod) => !!m.recent || m.outdated || m.damaged || (!m.installed && !m.removed && !!build?.installedVersion);
  const isOff = (m: Mod) => !m.enabled || m.removed;
  const keep = (m: Mod) =>
    filter === "all" || (filter === "off" ? isOff(m) : filter === "updates" ? nexusUpdate.has(m.name) : isChange(m));
  const keepUser = (r: UserMod) => filter === "all" || (filter === "off" ? !r.enabled : filter === "updates" && nexusUpdate.has(r.name));
  const amongBuild = (userMods ?? []).filter((r): r is UserMod => r.kind === "mod" && r.after !== null);
  const groups = groupMods(build?.mods ?? [], amongBuild, query, keep, keepUser);
  // The whole list's order, lowest first, as MO2 applies it: a mod lower in the list wins a conflict. Numbered so
  // which way is "more important" reads at a glance; separators and mods not on disk have no place in it.
  const priority = new Map(
    [
      ...groupMods(build?.mods ?? [], amongBuild, "", () => true, () => true).flatMap((g) => g.mods),
      ...(userMods ?? []).filter((r): r is UserMod => r.kind === "mod" && r.after === null),
    ]
      .filter((m) => !isBuildMod(m) || (m.installed && !m.removed))
      .map((m, i) => [m.name, i + 1] as const),
  );
  const all = (build?.mods ?? []).filter((m): m is Mod => m.kind === "mod");
  const shown = groups.reduce((n, g) => n + g.mods.length, 0);
  const offCount = all.filter(isOff).length;
  const changeCount = all.filter(isChange).length;
  const updateCount = nexusUpdate.size;
  // MO2 rewrites modlist.txt on exit, so switching mods while it runs would be lost.
  const locked = !!progress || !!status?.gameRunning || !!status?.mo2Running;
  const lockReason = progress
    ? "Дождитесь окончания обновления"
    : "Закройте игру и Mod Organizer 2, чтобы включать и выключать моды";
  const targets = new Map<string, Target>([
    ...(build?.mods ?? []).flatMap((m) => (m.kind === "mod" ? [[m.name, buildTarget(m)] as const] : [])),
    ...(userMods ?? []).flatMap((r) => (r.kind === "mod" ? [[r.name, userTarget(r)] as const] : [])),
  ]);
  const picked = [...targets.values()].filter((t) => selected.has(t.folder));
  const author = !!settings?.authorMode;
  const requiredBy = (id: string) => all.filter((m) => m.id !== id && m.installed && m.enabled && !m.removed && m.requires.includes(id));
  const dependencyReason = (id: string) => `Нужен включённым модам: ${requiredBy(id).map((m) => m.title ?? m.name).join(", ")}`;
  const switchable = (t: Target) => t.installed && !t.removed && (author || !t.id || (t.optional && requiredBy(t.id).length === 0));
  // The player's own, any in author mode; a player's optional build mod leaves the build (`remove_build_mod`).
  // What moveUserMod moves: the player's own rows, the author's any.
  const own = (folder: string) => author || (userMods ?? []).some((r) => r.kind === "mod" && r.name === folder);
  const deletable = (t: Target) => !t.id || author || (t.optional && t.installed && !t.removed && requiredBy(t.id).length === 0);
  const switchMany = (ts: Target[], enabled: boolean) =>
    void run(async () => {
      for (const t of ts.filter((t) => switchable(t) && t.enabled !== enabled)) {
        if (t.id) await setModEnabled(t.id, enabled);
        else await api.setUserModEnabled(t.folder, enabled);
      }
      await refreshUserMods();
    });
  // Space switches the selection as its first mod goes, Delete removes it.
  const onKey = (e: React.KeyboardEvent) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === "Escape") setSelected(new Set());
    else if (e.key === "a" && (e.ctrlKey || e.metaKey)) setSelected(new Set(shownRows()));
    else if (e.key === " " && picked.length > 0 && !locked) switchMany(picked, !picked[0].enabled);
    else if (e.key === "Delete" && !locked && picked.some(deletable)) {
      const many = picked.filter(deletable);
      setDialog({ kind: "delete", target: many[0], many });
    } else return;
    e.preventDefault();
  };

  // The player's own MO2: the whole list is their section.
  const isBuild = !!activeInstance(settings)?.build;
  if (!settings) return <ModsSkeleton />;
  if (!activeInstance(settings) || (!isBuild && status && !status.mo2Installed)) return <NoInstance />;
  if (isBuild && !build && buildError) {
    return (
      <div className="mx-auto max-w-[1600px] px-6 pt-4">
        <p className="text-muted">{buildError}</p>
        <Notices />
      </div>
    );
  }
  if ((isBuild && !build) || (!isBuild && userMods === null)) return <ModsSkeleton />;
  const last = build?.lastUpdate ?? null;
  // Where an archive being dragged or dropped from Explorer, or a row of the player, would land: in the player's
  // section, over the build (the author's anywhere). Only those rows are drop targets.
  const spot = drag?.over ?? (fileOver && !fileOver.outside ? fileOver : null);
  const dropping = !!drag || (!!fileOver && !fileOver.outside);
  const lineAfter = spot && (spot.after === null ? "end" : spot.after);
  const userRows = (userMods ?? []).filter((r) => r.kind === "separator" || (r.after === null && keepUser(r)));
  const q = query.trim().toLowerCase();
  const shownUser = userRows.filter((r) => !q || r.kind === "separator" || r.name.toLowerCase().includes(q));
  const userModCount = (userMods ?? []).filter((r) => r.kind === "mod").length;
  // The player's separators fold their mods like the build's; a search or a filter hides the empty ones.
  const userGroups: UserGroup[] = [{ sep: null, mods: [] }];
  for (const r of shownUser) {
    if (r.kind === "separator") userGroups.push({ sep: r, mods: [] });
    else userGroups[userGroups.length - 1].mods.push(r);
  }
  const userSeps = userGroups.slice(1).filter((g) => g.mods.length > 0 || (!q && filter === "all"));
  // An archive from the downloads opens folded groups to land in; a moved row doesn't: the list would jump under the pointer.
  const expand = dropping && !drag?.move;
  const userOpen = !!q || expand || !collapsed.has(USER_SEPARATOR);
  const groupOpen = (key: string) => !!q || expand || !collapsed.has(key);
  const userModsShown = shownUser.filter((r) => r.kind === "mod").length;
  // The row a drop at the end of the list lands under: the last one shown.
  const lastUser = [userGroups[0], ...userSeps].reverse().find((g) => g.sep || g.mods.length > 0);
  const endKey = !lastUser
    ? USER_SEPARATOR
    : lastUser.sep && !groupOpen(rowKey(lastUser.sep))
      ? rowKey(lastUser.sep)
      : lastUser.mods.length > 0
        ? lastUser.mods[lastUser.mods.length - 1].name
        : rowKey(lastUser.sep!);
  // Like MO2, overwrite/ is the last row of the list: above every mod.
  const showOverwrite = !!overwrite && overwrite.files > 0 && filter === "all" && !q;
  const showUser = (shownUser.length > 0 || dropping || showOverwrite) && filter !== "changes";
  // A drag reorders the player's own rows, the author's any; MO2 would overwrite the list on exit, so it waits for it to close.
  // A selected mod takes the player's other selected mods along (build mods keep their places, the author's come too);
  // an unselected one becomes the selection.
  const startMove = (e: React.PointerEvent, target: Target) =>
    !locked &&
    pressToDrag(e, (ev) => {
      const together = target.kind === "mod" && selected.has(target.folder);
      // `targets` holds the list's order: the build section, then the player's.
      const order = author ? [...targets.keys()] : (userMods ?? []).flatMap((r) => (r.kind === "mod" ? [r.name] : []));
      const files = together ? order.filter((f) => selected.has(f)) : [target.folder];
      if (target.kind === "mod" && !together) {
        setSelected(new Set(files));
        anchor.current = target.folder;
      }
      const label = files.length > 1 ? `${files.length} ${plural(files.length, "мод", "мода", "модов")}` : target.label;
      useApp.setState({ drag: { file: target.folder, files, label, x: ev.clientX, y: ev.clientY, over: null, move: true } });
    });
  const userRow = (r: UserMod) => (
    <UserModRow
      key={r.name}
      row={r}
      drop={author || r.after === null}
      priority={priority.get(r.name)}
      update={nexusUpdate.get(r.name)}
      needs={needs.get(r.name)}
      locked={locked}
      lockReason={lockReason}
      lineClass={line(r.name)}
      active={menu?.target.folder === r.name}
      selected={selected.has(r.name)}
      onSelect={(e) => select(e, r.name)}
      onContext={(e) => openMenu(e, userTarget(r))}
      onMenu={(x, y) => setMenu({ target: userTarget(r), x, y })}
      onPress={(e) => startMove(e, userTarget(r))}
    />
  );
  const nav = [
    ...groups.flatMap((g) => (g.title ? [{ key: g.title, title: g.title, color: g.color, count: g.mods.length }] : [])),
    ...(showUser ? [{ key: USER_SEPARATOR, title: isBuild ? "Мои моды" : "Моды", color: null, count: userModsShown }] : []),
    ...(showUser ? userSeps.map((g) => ({ key: rowKey(g.sep!), title: g.sep!.title, color: g.sep!.color, count: g.mods.length })) : []),
  ];
  const active = nav.some((n) => n.key === current) ? current : nav[0]?.key;
  const allFolded = nav.length > 0 && nav.every((n) => collapsed.has(n.key));
  const line = (key: string) => (lineAfter === key || (lineAfter === "end" && key === endKey) ? DROP_LINE : "");

  return (
    <div className="flex h-full flex-col">
      <div className="relative z-20 px-6 pt-4">
      <div className="flex items-end justify-between gap-6">
        <PageTitle
          sub={
            (build
              ? `${all.length} ${plural(all.length, "мод", "мода", "модов")} · сборка ${build.latestVersion}`
              : `${userModCount} ${plural(userModCount, "мод", "мода", "модов")} · Mod Organizer 2`) +
            (status?.coopActive ? " · профиль Coop: набор автора, не меняется" : "")
          }
        >
          Моды
        </PageTitle>
        {/* What the list shows, then what to do with it: icon buttons for the rare ones, a label for the main one. */}
        <div className="flex items-center gap-3">
          {(offCount > 0 || changeCount > 0 || updateCount > 0 || filter !== "all") && (
            <div className="flex items-center gap-0.5 rounded-lg border border-line bg-surface p-0.5">
              <Chip active={filter === "all"} onClick={() => setFilter("all")}>
                Все
              </Chip>
              {offCount > 0 && (
                <Chip active={filter === "off"} onClick={() => setFilter("off")} count={offCount}>
                  Выключенные
                </Chip>
              )}
              {changeCount > 0 && (
                <Chip active={filter === "changes"} onClick={() => setFilter("changes")} count={changeCount}>
                  Изменения
                </Chip>
              )}
              {updateCount > 0 && (
                <Chip active={filter === "updates"} onClick={() => setFilter("updates")} count={updateCount}>
                  Обновления
                </Chip>
              )}
            </div>
          )}
          <label className="relative w-64">
            <Search size={15} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-faint" />
            <input
              value={query}
              ref={searchRef}
              onKeyDown={(e) => {
                // Esc empties the search and gives the keys back to the list.
                if (e.key !== "Escape") return;
                setQuery("");
                listRef.current?.focus();
              }}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Поиск: просто начните печатать"
              spellCheck={false}
              className="h-8 w-full rounded-control border border-input bg-surface pr-3 pl-9 text-[13px] outline-none placeholder:text-faint focus:border-accent/64 focus:ring-2 focus:ring-accent/16"
            />
          </label>
          {/* The rare actions share one menu; a running one still shows itself next to it. */}
          {(reloading || nexusChecking) && (
            <span className="flex items-center gap-1.5 text-[12px] text-muted">
              {nexusChecking ? <CircleArrowUp size={14} className="animate-pulse" /> : <RotateCw size={14} className="animate-spin" />}
              {nexusChecking && <span className="font-mono tabular-nums">{`Nexus ${nexusChecking.done}/${nexusChecking.total}`}</span>}
            </span>
          )}
          <PageMenu
            items={[
              { label: "Перечитать с диска", hint: "F5", icon: RotateCw, disabled: reloading, onClick: () => void reload() },
              { label: "История списка", icon: History, title: "Вернуть порядок и включённость модов, как было раньше", onClick: () => setHistory(true) },
              { label: "Конфликты модов", icon: Layers, title: "Какие моды заменяют файлы и ресурсы друг друга и что попадает в игру", onClick: () => setAllConflicts(true) },
              {
                label: "Проверить обновления на Nexus",
                icon: CircleArrowUp,
                disabled: !!nexusChecking || !nexus?.account,
                title: nexus?.account ? "Спросить Nexus про каждый мод сборки и списка" : "Войдите в Nexus Mods в настройках, чтобы проверять обновления",
                onClick: () => void checkNexus(true),
              },
            ]}
          />
          <Button
            title="Установить мод из архива (zip, 7z, rar), как в MO2. Архив можно и перетащить на список"
            onClick={async () => {
              for (const file of await api.pickArchives()) await installArchive(file, null);
            }}
          >
            <PackagePlus size={15} />
            Установить мод
          </Button>
        </div>
      </div>

      <Notices />
      {filter === "off" && (
        <p className="mt-3 text-[13px] text-muted">
          Выбор сохраняется при обновлениях сборки. Выключенный мод остаётся установленным, удалённый обновления не
          вернут, пока вы сами не вернёте его через меню мода. Подтверждённые автором зависимости защищены:
          сначала выключите моды, которым они нужны.
        </p>
      )}
      {filter === "changes" && last && last.removed.length > 0 && (
        <p className="mt-3 text-[13px] text-muted">
          Удалены в {last.to}: {last.removed.join(", ")}
        </p>
      )}
      </div>

      <div className="mt-4 flex min-h-0 flex-1">
        <Slot name="categories">
          {nav.length > 0 && (
            <button
              onClick={() => setAllCollapsed(allFolded ? [] : nav.map((n) => n.key))}
              className="mt-0.5 ml-6 rounded-md px-2 py-0.5 text-[11px] text-faint transition-colors hover:bg-raised hover:text-fg"
            >
              {allFolded ? "Развернуть все" : "Свернуть все"}
            </button>
          )}
          <CategoryNav nav={nav} active={active} folded={(key) => collapsed.has(key) && !q} searching={!!q} onJump={jump} />
        </Slot>

        <div
          ref={listRef}
          onScroll={trackCurrent}
          onKeyDown={onKey}
          tabIndex={0}
          data-drop-zone
          className={`min-h-0 flex-1 overflow-y-auto border-t border-line bg-bg outline-none transition-shadow ${dropping ? "ring-1 ring-accent/40 ring-inset" : ""}`}
        >
          <table className="w-full table-fixed text-left select-none">
            <colgroup>
              <col className="w-16" />
              <col />
              <col className="w-32" />
              <col className="w-24" />
            </colgroup>
            <thead className="sticky top-0 z-10 bg-bg">
              <tr className="label h-9 border-b border-line">
                <th className="pl-5 font-medium" title={PRIORITY_HINT}>
                  #
                </th>
                <th className="font-medium" title={PRIORITY_HINT}>
                  Название <span className="font-normal text-faint">· ниже в списке — важнее</span>
                </th>
                <th className="font-medium">Версия</th>
                <th className="pr-5" />
              </tr>
            </thead>
            {groups.map((g, i) => (
              <tbody key={g.title ?? `group-${i}`} data-group={g.title ?? undefined}>
                {g.title && (
                  <SeparatorRow
                    dropKey={author ? `${g.title}_separator` : undefined}
                    lineClass={line(`${g.title}_separator`)}
                    title={g.title}
                    color={g.color}
                    count={g.mods.length}
                    // A search shows every match, folded or not.
                    open={!!query.trim() || !collapsed.has(g.title)}
                    onToggle={() => toggleGroup(g.title!)}
                    active={menu?.target.folder === `${g.title}_separator`}
                    onMenu={author ? (x, y) => setMenu({ target: buildSeparator(g), x, y }) : undefined}
                    onPress={author ? (e) => startMove(e, buildSeparator(g)) : undefined}
                  />
                )}
                {(!g.title || query.trim() || !collapsed.has(g.title)) && g.mods.map((m) => !isBuildMod(m) ? userRow(m) : (
                  <tr
                    key={m.id}
                    data-drop-after={author ? m.name : undefined}
                    data-row={m.name}
                    onPointerDown={author ? (e) => startMove(e, buildTarget(m)) : undefined}
                    onClick={(e) => select(e, m.name)}
                    onContextMenu={(e) => openMenu(e, buildTarget(m))}
                    className={`group/row h-10 cursor-pointer border-b border-line/60 last:border-b-0 ${rowTone(selected.has(m.name), menu?.target.folder === m.name)} ${line(m.name)}`}
                  >
                    <PriorityCell n={priority.get(m.name)} />
                    <td>
                     <div className="flex min-w-0 items-center gap-2">
                      <span title={m.description ?? undefined} className={`truncate ${m.enabled && !m.removed ? "" : "text-faint"}`}>{m.title ?? m.name}</span>
                      <span className="flex shrink-0 items-center gap-1">
                      {/* Switched off reads from the faded name and the switch; the rest is an icon, its words in the tooltip. */}
                      {m.removed && <Badge tone="state" icon={Trash2} title="Вы удалили этот мод: обновления сборки его не вернут" />}
                      {m.recent && last && (
                        <Badge tone="info" icon={m.recent === "added" ? Plus : ArrowUp} title={`${m.recent === "added" ? "Добавлен" : "Обновлён"} в версии ${last.to}`} />
                      )}
                      {m.outdated && <Badge tone="pending" icon={ArrowUp} title="Обновится со следующим обновлением сборки" />}
                      {m.damaged && !m.outdated && (
                        <Badge tone="pending" icon={Wrench} title="Восстановится: проверка нашла изменённые или удалённые файлы" />
                      )}
                      {!m.installed && !m.removed && build?.installedVersion && <Badge tone="pending" icon={Plus} title="Новый: установится со следующим обновлением сборки" />}
                      {m.requires.length > 0 && <Badge tone="state" icon={Link2} title={`Обязательные моды: ${m.requires.map((id) => all.find((r) => r.id === id)?.title ?? all.find((r) => r.id === id)?.name ?? id).join(", ")}`}>{String(m.requires.length)}</Badge>}
                      {requiredBy(m.id).length > 0 && <Badge tone="state" icon={Anchor} title={dependencyReason(m.id)} />}
                      {m.enabled && m.requires.some((id) => !all.some((r) => r.id === id && r.installed && r.enabled && !r.removed)) && <Badge tone="problem" icon={TriangleAlert} title="Обязательный мод выключен или отсутствует">нет зависимости</Badge>}
                      <NeedsBadge needs={needs.get(m.name)} />
                      </span>
                     </div>
                    </td>
                    <VersionCell version={m.version} update={nexusUpdate.get(m.name)} />
                    <td className="pr-5">
                      <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
                        {(author || (m.optional && requiredBy(m.id).length === 0)) && m.installed && (
                          <Switch
                            checked={m.enabled}
                            disabled={locked}
                            title={locked ? lockReason : m.enabled ? "Выключить мод" : "Включить мод"}
                            onChange={(v) => setModEnabled(m.id, v)}
                          />
                        )}
                        {m.installed && !author && (!m.optional || requiredBy(m.id).length > 0) && (
                          <span
                            className="mr-1 inline-flex h-[18px] w-8 items-center justify-center text-faint"
                            title={!m.optional ? "Обязательный мод: отмечен автором как основа сборки" : dependencyReason(m.id)}
                          >
                            <Lock size={14} />
                          </span>
                        )}
                        <MenuButton onOpen={(x, y) => setMenu({ target: buildTarget(m), x, y })} />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            ))}
            {showUser && (
              <tbody data-group={USER_SEPARATOR}>
                <SeparatorRow
                  title={isBuild ? "Мои моды" : "Моды"}
                  hint={isBuild ? "поверх сборки: важнее любого её мода" : undefined}
                  color={null}
                  count={userModsShown}
                  open={userOpen}
                  onToggle={() => toggleGroup(USER_SEPARATOR)}
                  dropKey={USER_SEPARATOR}
                  lineClass={line(USER_SEPARATOR)}
                />
                {userOpen && userGroups[0].mods.map(userRow)}
                {dropping && shownUser.length === 0 && !drag?.move && (
                  <tr data-drop-after={USER_SEPARATOR}>
                    <td colSpan={4} className="px-5 py-4 text-center text-[13px] text-accent">
                      Отпустите архив, чтобы установить его в ваши моды
                    </td>
                  </tr>
                )}
              </tbody>
            )}
            {showUser &&
              userOpen &&
              userSeps.map((g) => {
                const key = rowKey(g.sep!);
                const target = userTarget(g.sep!);
                return (
                  <tbody key={key} data-group={key}>
                    <SeparatorRow
                      title={g.sep!.title}
                      color={g.sep!.color}
                      count={g.mods.length}
                      open={groupOpen(key)}
                      onToggle={() => toggleGroup(key)}
                      dropKey={key}
                      lineClass={line(key)}
                      active={menu?.target.folder === key}
                      onMenu={(x, y) => setMenu({ target, x, y })}
                      onPress={(e) => startMove(e, target)}
                    />
                    {groupOpen(key) && g.mods.map(userRow)}
                  </tbody>
                );
              })}
            {showUser && userOpen && showOverwrite && (
              <tbody>
                <tr
                  onClick={(e) => openMenu(e, overwriteTarget)}
                  onContextMenu={(e) => openMenu(e, overwriteTarget)}
                  className={`group/row h-10 cursor-pointer hover:bg-raised/50 ${menu?.target.kind === "overwrite" ? "bg-raised/50" : ""}`}
                  title="Файлы, которые игра и моды создали через Mod Organizer 2: настройки CET, логи, кэш. Они важнее любого мода."
                >
                  <td />
                  <td>
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="truncate text-muted">Overwrite</span>
                      <Badge tone="state">{`${overwrite!.files} ${plural(overwrite!.files, "файл", "файла", "файлов")} · ${formatBytes(overwrite!.size)}`}</Badge>
                    </div>
                  </td>
                  <td />
                  <td className="pr-5">
                    <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
                      <MenuButton onOpen={(x, y) => setMenu({ target: overwriteTarget, x, y })} />
                    </div>
                  </td>
                </tr>
              </tbody>
            )}
          </table>
          {shown === 0 && shownUser.length === 0 && !dropping && <p className="px-5 py-8 text-center text-[13px] text-muted">Ничего не найдено</p>}
        </div>
      </div>

      {menu && (
        <ModMenu
          menu={menu}
          many={menu.target.kind === "mod" && picked.length > 1 && selected.has(menu.target.folder) ? picked : null}
          switchable={switchable}
          deletable={deletable}
          onSwitch={switchMany}
          locked={locked}
          lockReason={lockReason}
          onDialog={setDialog}
          onClose={() => setMenu(null)}
        />
      )}
      {allConflicts && <ConflictViewer priority={priority} own={own} locked={locked ? lockReason : null} onMoved={reload} onClose={() => setAllConflicts(false)} />}
      {history && <ModlistHistory locked={locked} lockReason={lockReason} onClose={() => setHistory(false)} onRestored={reload} />}
      {dialog?.kind === "metadata" ? <ModMetadataEditor folder={dialog.target.folder} locked={locked} onClose={() => setDialog(null)} onSaved={reload} /> : dialog?.kind === "logs" ? <LogViewer onClose={() => setDialog(null)} /> : dialog?.kind === "conflicts" ? (
        <ConflictViewer priority={priority} own={own} locked={locked ? lockReason : null} onMoved={reload} initial={dialog.target.kind === "overwrite" ? OVERWRITE : dialog.target.folder} onClose={() => setDialog(null)} />
      ) : dialog && <ModDialog dialog={dialog} onClose={() => setDialog(null)} />}
    </div>
  );
}

type NavItem = { key: string; title: string; color: string | null; count: number };

// Two dozen categories are as long a list as the mods were: the sidebar folds them into sections named by the
// separators themselves, "NN - Section - Category" (`navSections`), so the build's author keeps them in MO2.
function CategoryNav(props: { nav: NavItem[]; active: string | null | undefined; folded: (key: string) => boolean; searching: boolean; onJump: (key: string) => void }) {
  const [open, setOpen] = useState<Set<string>>(loadOpenSections);
  const toggle = (name: string) => {
    const next = new Set(open);
    if (!next.delete(name)) next.add(name);
    setOpen(next);
    saveOpenSections(next);
  };
  const item = (n: NavItem, label: string, nested: boolean) => (
    <button
      key={n.key}
      onClick={() => props.onJump(n.key)}
      title={n.title}
      className={`flex h-7 w-full items-center gap-2.5 rounded-md pr-2 text-left text-[13px] transition-colors hover:bg-raised hover:text-fg ${nested ? "pl-10" : "pl-6"} ${
        props.active === n.key ? "bg-raised text-fg" : "text-muted"
      } ${props.folded(n.key) ? "opacity-70" : ""}`}
    >
      <span className="size-2 shrink-0 rounded-full" style={{ background: n.color ?? "var(--color-faint)" }} />
      <span className="min-w-0 flex-1 truncate">{label}</span>
      <span className="font-mono text-[11px] text-muted tabular-nums">{n.count}</span>
    </button>
  );
  return (
    <nav className="py-0.5">
      {navSections(props.nav).map((e) => {
        if (!("section" in e)) return item(e.item, e.label, false);
        // A search shows where its matches are: every section with one is open.
        const shown = props.searching || open.has(e.section);
        const here = e.items.some((i) => i.item.key === props.active);
        return (
          <div key={`section-${e.items[0].item.key}`}>
            <button
              onClick={() => toggle(e.section)}
              aria-expanded={shown}
              className={`flex h-7 w-full items-center gap-2 rounded-md pr-2 pl-5 text-left text-[13px] font-medium transition-colors hover:bg-raised hover:text-fg ${
                here && !shown ? "bg-raised text-fg" : "text-muted"
              }`}
            >
              <ChevronRight size={14} className={`shrink-0 opacity-60 transition-transform ${shown ? "rotate-90" : ""}`} />
              <span className="flex shrink-0 gap-0.5">
                {[...new Set(e.items.map((i) => i.item.color ?? "var(--color-faint)"))].slice(0, 3).map((c) => (
                  <span key={c} className="size-2 rounded-full" style={{ background: c }} />
                ))}
              </span>
              <span className="min-w-0 flex-1 truncate">{e.section}</span>
              <span className="font-mono text-[11px] font-normal text-muted tabular-nums">{e.items.reduce((n, i) => n + i.item.count, 0)}</span>
            </button>
            {shown && e.items.map((i) => item(i.item, i.label, true))}
          </div>
        );
      })}
    </nav>
  );
}

function MenuButton({ onOpen }: { onOpen: (x: number, y: number) => void }) {
  return (
    <button
      onClick={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        onOpen(r.right, r.bottom + 4);
      }}
      className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted opacity-0 transition-[opacity,background-color] group-hover/row:opacity-100 group-hover/sep:opacity-100 hover:bg-raised hover:text-fg focus-visible:opacity-100 aria-expanded:opacity-100"
      title="Действия с модом"
      aria-haspopup="menu"
    >
      <MoreHorizontal size={16} />
    </button>
  );
}

type Item = { label: string; icon: LucideIcon; onClick: () => void; disabled?: boolean; title?: string; danger?: boolean; hint?: string };

// The page's rare actions behind one button, so the toolbar keeps to what the list shows and the main action.
function PageMenu({ items }: { items: Item[] }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (e: Event) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("mousedown", outside);
    window.addEventListener("keydown", esc);
    return () => {
      window.removeEventListener("mousedown", outside);
      window.removeEventListener("keydown", esc);
    };
  }, [open]);
  return (
    <div ref={ref} className="relative">
      <Button size="icon" title="Ещё" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        <MoreHorizontal size={16} />
      </Button>
      {open && (
        <div role="menu" className="popover absolute top-full right-0 z-50 mt-2 w-72 p-1 shadow-lg">
          {items.map((it) => (
            <button
              key={it.label}
              role="menuitem"
              disabled={it.disabled}
              title={it.title}
              onClick={() => {
                setOpen(false);
                it.onClick();
              }}
              className="flex h-8 w-full items-center gap-2.5 rounded-md px-2.5 text-left text-[13px] text-fg outline-none hover:bg-raised focus:bg-raised disabled:cursor-not-allowed disabled:text-faint"
            >
              <it.icon size={14} className="shrink-0 opacity-80" />
              <span className="flex-1 truncate">{it.label}</span>
              {it.hint && <span className="font-mono text-[11px] text-faint">{it.hint}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// Like MO2's right-click menu on a mod. Deleting and renaming are for the player's own mods: a build mod
// would come back with the next update, so the player only switches it off (the author changes any).
function ModMenu(props: {
  menu: Menu;
  /** Several selected mods: the menu acts on all of them. */
  many: Target[] | null;
  switchable: (t: Target) => boolean;
  deletable: (t: Target) => boolean;
  onSwitch: (ts: Target[], enabled: boolean) => void;
  locked: boolean;
  lockReason: string;
  onDialog: (d: DialogRequest) => void;
  onClose: () => void;
}) {
  const { run, settings, userMods, build, refreshBuild, refreshUserMods, openSettings, verify } = useApp();
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: props.menu.x, top: props.menu.y });
  const t = props.menu.target;
  const author = !!settings?.authorMode;
  const own = !t.id || author;
  // A player's optional build mod goes for good: updates leave it out (`remove_build_mod`).
  const buildMods = (build?.mods ?? []).filter((m): m is Mod => m.kind === "mod");
  const requiredBy = buildMods.filter((m) => m.installed && m.enabled && !m.removed && m.requires.includes(t.id ?? ""));
  const spec = buildMods.find((m) => m.id === t.id);
  const removable = own || (t.optional && t.installed && requiredBy.length === 0);
  const dialog = (kind: DialogRequest["kind"], after?: string | null) => () => props.onDialog({ kind, target: t, after });
  // A player's build mod comes again with the build (repair), which needs MO2 closed; an archive install waits for it.
  const repair = !!t.id && !author;
  const lock = props.locked ? props.lockReason : undefined;
  // Above the mod, as MO2's "Create separator": below the row before it, or at the top of the section.
  // Not among the build's: MO2 would put build mods under it.
  const section = (userMods ?? []).filter((r) => r.kind === "separator" || r.after === null);
  const at = section.findIndex((r) => rowKey(r) === t.folder);
  const above = at > 0 ? rowKey(section[at - 1]) : USER_SEPARATOR;
  const many = props.many;
  const off = many?.filter((m) => props.switchable(m) && !m.enabled).length ?? 0;
  const on = many?.filter((m) => props.switchable(m) && m.enabled).length ?? 0;
  const gone = many?.filter(props.deletable) ?? [];
  const items: (Item | null)[] = many ? [
    { label: `Включить (${off})`, icon: Power, disabled: off === 0 || props.locked, title: lock, onClick: () => props.onSwitch(many, true) },
    { label: `Выключить (${on})`, icon: PowerOff, disabled: on === 0 || props.locked, title: lock, onClick: () => props.onSwitch(many, false) },
    null,
    {
      label: `Удалить (${gone.length})`,
      icon: Trash2,
      danger: true,
      disabled: gone.length === 0 || props.locked,
      title: lock ?? (gone.length < many.length ? "Основу сборки удалить нельзя" : undefined),
      onClick: () => props.onDialog({ kind: "delete", target: gone[0], many: gone }),
    },
  ] : t.kind === "separator" ? [
    { label: "Переименовать", icon: Pencil, disabled: props.locked, title: lock, onClick: dialog("rename") },
    { label: "Цвет", icon: Palette, disabled: props.locked, title: lock, onClick: dialog("color") },
    { label: "Удалить", icon: Trash2, danger: true, disabled: props.locked, title: lock, onClick: dialog("delete") },
  ] : t.kind === "overwrite" ? [
    ...(!author && activeInstance(settings)?.build ? [{ label: "Настройки и переопределения", icon: Wrench, disabled: props.locked, title: lock, onClick: () => { openSettings("tools"); void verify(); } }] : []),
    { label: "Логи игры", icon: ScrollText, onClick: dialog("logs") },
    { label: "Конфликты", icon: Layers, onClick: dialog("conflicts") },
    { label: "Открыть в проводнике", icon: FolderOpen, onClick: () => run(() => api.openFolder("overwrite")) },
    null,
    { label: "Сделать модом", icon: PackagePlus, disabled: props.locked, title: lock, onClick: dialog("toMod") },
    { label: "Очистить", icon: Eraser, danger: true, disabled: props.locked, title: lock, onClick: dialog("clear") },
  ] : [
    {
      label: "Открыть в проводнике",
      icon: FolderOpen,
      disabled: !t.installed,
      title: t.installed ? undefined : "Мод ещё не установлен",
      onClick: () => run(() => (t.id ? api.openModFolder(t.id) : api.openUserModFolder(t.folder))),
    },
    {
      label: "Открыть на Nexus",
      icon: ExternalLink,
      disabled: !t.nexusUrl,
      title: t.nexusUrl ?? "У мода нет страницы на Nexus",
      onClick: () => run(() => api.openUrl(t.nexusUrl!)),
    },
    { label: "Конфликты", icon: Layers, disabled: !t.installed, title: t.installed ? undefined : "Мод ещё не установлен", onClick: dialog("conflicts") },
    null,
    {
      label: "Переустановить",
      icon: RefreshCw,
      disabled: !t.installed || (repair && props.locked),
      title: !t.installed ? "Мод ещё не установлен" : repair && props.locked ? props.lockReason : undefined,
      onClick: dialog("reinstall"),
    },
    {
      label: "Переименовать",
      icon: Pencil,
      disabled: !own || props.locked,
      title: !own ? "Мод сборки можно только выключить" : props.locked ? props.lockReason : undefined,
      onClick: dialog("rename"),
    },
    ...(author && t.id && t.installed ? [{ label: "Метаданные и зависимости", icon: Pencil, disabled: props.locked, title: lock, onClick: dialog("metadata") }] : []),
    ...(spec?.requires ?? []).map((id) => ({ label: `Обязательный мод: ${buildMods.find((m) => m.id === id)?.title ?? buildMods.find((m) => m.id === id)?.name ?? id}`, icon: Lock, disabled: true, onClick: () => {} })),
    ...requiredBy.map((m) => ({ label: `Нужен: ${m.title ?? m.name}`, icon: Lock, disabled: true, onClick: () => {} })),
    // The author's undo for a build mod: the published package over their edits or a Nexus update.
    ...(author && t.id && t.published
      ? [
          {
            label: "Вернуть опубликованную версию",
            icon: History,
            disabled: props.locked,
            title: props.locked ? props.lockReason : "Мод скачается с GitHub в том виде, в каком вышел в установленной версии сборки",
            onClick: dialog("rollback"),
          },
        ]
      : []),
    ...(t.buildId
      ? [
          {
            label: "Вернуть версию сборки",
            icon: Undo2,
            disabled: props.locked,
            title: props.locked ? props.lockReason : "Версия сборки скачается со следующим обновлением и заменит вашу",
            onClick: () =>
              void run(async () => {
                await api.restoreBuildMod(t.buildId!);
                await Promise.all([refreshBuild(), refreshUserMods()]);
              }),
          },
        ]
      : []),
    t.removed
      ? {
          label: "Вернуть в сборку",
          icon: Undo2,
          disabled: props.locked,
          title: props.locked ? props.lockReason : "Мод установится со следующим обновлением сборки",
          onClick: () =>
            void run(async () => {
              await api.restoreBuildMod(t.id!);
              await refreshBuild();
            }),
        }
      : {
          label: "Удалить",
          icon: Trash2,
          danger: true,
          disabled: !removable || props.locked,
          title: !removable ? (t.installed ? "Основа сборки: от этого мода зависят другие, удалить его нельзя" : "Мод ещё не установлен") : props.locked ? props.lockReason : undefined,
          onClick: dialog("delete"),
        },
    ...(t.id || at < 0
      ? []
      : [null, { label: "Разделитель над модом", icon: SeparatorHorizontal, disabled: props.locked, title: lock, onClick: dialog("separator", above) }]),
    // What its Nexus page asks for and the list lacks: a way to the page, the install stays the player's drag.
    ...(t.needs.length > 0 ? [null] : []),
    ...t.needs.map((n) => ({
      label: `Nexus: ${n.name}${n.disabled ? " — выключен" : ""}`,
      icon: ExternalLink,
      disabled: !n.url,
      title: [n.disabled && `Включите «${n.disabled}»`, n.notes, n.url].filter(Boolean).join("\n") || undefined,
      onClick: () => run(() => api.openUrl(n.url)),
    })),
  ];

  // Opened near an edge, the menu flips inside the window.
  useLayoutEffect(() => {
    const r = ref.current!.getBoundingClientRect();
    setPos({
      left: Math.max(8, Math.min(props.menu.x, window.innerWidth - r.width - 8)),
      top: props.menu.y + r.height > window.innerHeight - 8 ? Math.max(8, props.menu.y - r.height) : props.menu.y,
    });
    ref.current!.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus();
  }, [props.menu]);

  useEffect(() => {
    const outside = (e: Event) => !ref.current?.contains(e.target as Node) && props.onClose();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") props.onClose();
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      e.preventDefault();
      const buttons = [...ref.current!.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")];
      const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
      buttons[(at + (e.key === "ArrowDown" ? 1 : buttons.length - 1)) % buttons.length]?.focus();
    };
    window.addEventListener("mousedown", outside);
    window.addEventListener("contextmenu", outside, true);
    window.addEventListener("scroll", props.onClose, true);
    window.addEventListener("resize", props.onClose);
    window.addEventListener("blur", props.onClose);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("mousedown", outside);
      window.removeEventListener("contextmenu", outside, true);
      window.removeEventListener("scroll", props.onClose, true);
      window.removeEventListener("resize", props.onClose);
      window.removeEventListener("blur", props.onClose);
      window.removeEventListener("keydown", key);
    };
  }, [props.onClose]);

  return (
    <div
      ref={ref}
      role="menu"
      style={pos}
      onContextMenu={(e) => e.preventDefault()}
      className="popover fixed z-50 w-60 p-1 shadow-lg"
    >
      <div className="truncate px-3.5 pt-1 pb-2 text-[12px] font-semibold text-muted">
        {many ? `Выбрано: ${many.length} ${plural(many.length, "мод", "мода", "модов")}` : t.label}
      </div>
      {items.map((it, i) =>
        it === null ? (
          <div key={i} className="my-1.5 border-t border-line" />
        ) : (
          <button
            key={`${i}-${it.label}`}
            role="menuitem"
            disabled={it.disabled}
            title={it.title}
            onClick={() => {
              props.onClose();
              it.onClick();
            }}
            className={`flex h-8 w-full items-center gap-2.5 rounded-md px-2.5 text-left text-[13px] transition-colors outline-none disabled:cursor-not-allowed disabled:text-faint ${
              it.danger ? "text-bad hover:bg-bad/10 focus:bg-bad/10" : "text-fg hover:bg-raised focus:bg-raised"
            }`}
          >
            <it.icon size={14} className="shrink-0 opacity-80" />
            <span className="truncate">{it.label}</span>
          </button>
        ),
      )}
    </div>
  );
}

function ModDialog({ dialog, onClose }: { dialog: DialogRequest; onClose: () => void }) {
  const { run, settings, status, refreshUserMods, refreshBuild, startRepair, startRollback } = useApp();
  const t = dialog.target;
  const initial = { rename: t.kind === "separator" ? t.label : t.folder, separator: "", toMod: "Overwrite" }[dialog.kind as string] ?? "";
  const [name, setName] = useState(initial);
  const [color, setColor] = useState(t.color ?? "#3cf2a0");
  const [keepSettings, setKeepSettings] = useState(false);
  const repair = !!t.id && !settings?.authorMode;

  const act = (action: () => Promise<unknown>) => {
    onClose();
    void run(async () => {
      await action();
      await Promise.all([refreshUserMods(), t.id || t.kind === "separator" ? refreshBuild() : null]);
    });
  };
  const newName = name.trim();
  const named = dialog.kind === "rename" || dialog.kind === "separator" || dialog.kind === "toMod";
  const submit = () => {
    if (!newName || newName === initial) return;
    if (dialog.kind === "rename") act(() => api.renameMod(t.folder, newName));
    if (dialog.kind === "separator") act(() => api.addSeparator(newName, dialog.after ?? null));
    if (dialog.kind === "toMod") act(() => api.overwriteToMod(newName));
  };
  const nameInput = (
    <input
      autoFocus
      value={name}
      onChange={(e) => setName(e.target.value)}
      onFocus={(e) => e.target.select()}
      onKeyDown={(e) => e.key === "Enter" && submit()}
      placeholder={dialog.kind === "separator" ? "Название разделителя" : undefined}
      spellCheck={false}
      className="h-9 w-full rounded-control border border-input bg-input/32 px-3 text-sm text-fg outline-none placeholder:text-faint focus:border-accent/64 focus:ring-2 focus:ring-accent/16"
    />
  );

  const view: Record<Exclude<DialogRequest["kind"], "logs" | "metadata" | "conflicts">, { title: string; body: ReactNode; confirm: string; danger?: boolean; ok: () => void }> = {
    delete: t.kind === "separator" ? {
      title: "Удалить разделитель?",
      body: <p>Моды под ним останутся на своих местах.</p>,
      confirm: "Удалить",
      danger: true,
      ok: () => act(() => api.deleteMod(t.folder)),
    } : repair ? {
      title: "Удалить мод сборки?",
      body: (
        <p>
          Папка мода удалится с диска, мод пропадёт из списка, и обновления сборки его не вернут. Передумаете — «Вернуть в сборку»
          в меню мода, и он скачается заново со следующим обновлением. Если от мода зависят другие, удалите или выключите и их.
        </p>
      ),
      confirm: "Удалить",
      danger: true,
      ok: () => act(() => api.removeBuildMod(t.id!)),
    } : {
      title: "Удалить мод?",
      body: <p>Папка мода удалится с диска вместе со всеми файлами, мод пропадёт из списка во всех профилях. Отменить это нельзя.</p>,
      confirm: "Удалить",
      danger: true,
      ok: () => act(() => api.deleteMod(t.folder)),
    },
    reinstall: {
      title: "Переустановить мод?",
      body: repair ? (
        <p>Мод скачается заново из сборки. Изменённые вами файлы настроек сохранятся.</p>
      ) : (
        <p>Мод установится заново из своего архива в загрузках Mod Organizer 2. Файлы мода заменятся целиком, место в списке и включённость сохранятся.</p>
      ),
      confirm: "Переустановить",
      ok: () => {
        if (!repair) return act(() => api.reinstallMod(t.folder));
        onClose();
        void startRepair([t.id!], false, false);
      },
    },
    rollback: {
      title: "Вернуть опубликованную версию?",
      body: (
        <>
          <p>
            Файлы мода заменятся версией из сборки {status?.installedVersion ?? ""}, скачанной с GitHub: ваши правки и обновления
            с Nexus пропадут. Название папки, место в списке и включённость останутся.
          </p>
          <label className="flex cursor-pointer items-start gap-2.5">
            <Checkbox checked={keepSettings} onChange={(v) => setKeepSettings(v)} className="mt-0.5" />
            <span>Оставить мои файлы настроек мода. Иначе вернутся и настройки, с которыми мод вышел.</span>
          </label>
        </>
      ),
      confirm: "Вернуть",
      danger: true,
      ok: () => {
        onClose();
        void startRollback(t.id!, t.folder, keepSettings);
      },
    },
    rename: { title: t.kind === "separator" ? "Переименовать разделитель" : "Переименовать мод", body: t.kind === "separator" ? <>{nameInput}{SEPARATOR_HINT}</> : nameInput, confirm: "Переименовать", ok: submit },
    separator: { title: "Новый разделитель", body: <>{nameInput}{SEPARATOR_HINT}</>, confirm: "Добавить", ok: submit },
    toMod: {
      title: "Сделать модом",
      body: (
        <>
          <p>Файлы из overwrite станут отдельным модом в конце вашего списка: их можно будет выключить или удалить как обычный мод.</p>
          {nameInput}
        </>
      ),
      confirm: "Создать мод",
      ok: submit,
    },
    clear: {
      title: "Очистить overwrite?",
      body: (
        <p>
          Удалятся все файлы, которые игра и моды создали через Mod Organizer 2: настройки CET и других модов, логи, кэш.
          Моды создадут их заново с настройками по умолчанию. Отменить это нельзя.
        </p>
      ),
      confirm: "Очистить",
      danger: true,
      ok: () => act(() => api.clearOverwrite()),
    },
    color: {
      title: "Цвет разделителя",
      body: (
        <div className="flex items-center gap-3">
          <input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="h-9 w-14 cursor-pointer rounded-lg bg-raised" />
          <span className="font-mono text-xs">{color}</span>
          {t.color && (
            <button onClick={() => act(() => api.setSeparatorColor(t.folder, null))} className="ml-auto text-[13px] text-muted hover:text-fg">
              Убрать цвет
            </button>
          )}
        </div>
      ),
      confirm: "Сохранить",
      ok: () => act(() => api.setSeparatorColor(t.folder, color)),
    },
  };
  const many = dialog.many && dialog.many.length > 1 ? dialog.many : null;
  if (many) {
    // A player's build mods leave the build, the rest goes from the disk.
    const fromBuild = (m: Target) => !!m.id && !settings?.authorMode;
    view.delete = {
      title: `Удалить ${many.length} ${plural(many.length, "мод", "мода", "модов")}?`,
      body: (
        <>
          <p>
            Папки модов удалятся с диска. Моды сборки обновления не вернут, пока вы не вернёте их через меню мода; ваши моды не
            вернуть.
          </p>
          <p className="max-h-40 overflow-y-auto font-mono text-xs text-faint">{many.map((m) => m.label).join("\n")}</p>
        </>
      ),
      confirm: "Удалить",
      danger: true,
      ok: () => {
        onClose();
        void run(async () => {
          for (const m of many) await (fromBuild(m) ? api.removeBuildMod(m.id!) : api.deleteMod(m.folder));
          await Promise.all([refreshUserMods(), refreshBuild()]);
        });
      },
    };
  }
  const v = view[dialog.kind as Exclude<DialogRequest["kind"], "logs" | "metadata" | "conflicts">];

  return (
    <Dialog onClose={onClose} className="max-w-md">
      <div className="flex h-14 shrink-0 items-center gap-3 border-b border-line px-5">
        <div className="min-w-0 flex-1">
          <div className="text-sm font-semibold">{v.title}</div>
          <div className="truncate text-xs text-muted">{t.label}</div>
        </div>
        <DialogClose onClick={onClose} label="Отмена" />
      </div>
      <div className="space-y-2 px-5 py-4 text-[13px] text-muted">{v.body}</div>
      <div className="flex justify-end gap-2 border-t border-line px-5 py-3">
        <Button variant="ghost" onClick={onClose}>
          Отмена
        </Button>
        <Button
          variant={v.danger ? "danger" : "primary"}
          autoFocus={!named}
          disabled={named && (!newName || newName === initial)}
          onClick={v.ok}
        >
          {v.confirm}
        </Button>
      </div>
    </Dialog>
  );
}

// By kind: state is plain text, info (what the last build changed) is tinted, pending (what the next
// update will do) is outlined, problem (needs the player's action) is solid.
// An insertion line on the row's lower edge with a dot at its start. Drawn on the cells: a <tr> can't hold positioned
// children. A sticky separator cell keeps `sticky` (it holds the line as well): turned `relative`, it would move away
// from under the pointer, the line would go, the cell come back, and so on with every pointer move.
const DROP_LINE =
  "[&>td:not(.sticky)]:relative [&>td]:after:pointer-events-none [&>td]:after:absolute [&>td]:after:inset-x-0 [&>td]:after:-bottom-px [&>td]:after:z-10 [&>td]:after:h-0.5 [&>td]:after:bg-accent [&>td]:after:shadow-[0_0_8px_var(--color-accent)] " +
  "[&>td:first-child]:before:pointer-events-none [&>td:first-child]:before:absolute [&>td:first-child]:before:bottom-[-4px] [&>td:first-child]:before:left-2 [&>td:first-child]:before:z-20 [&>td:first-child]:before:size-2 [&>td:first-child]:before:rounded-full [&>td:first-child]:before:bg-accent";

const badgeTones = {
  state: "text-faint",
  info: "bg-ok/10 text-ok",
  pending: "bg-white/4 text-muted",
  problem: "bg-warn/15 font-medium text-warn",
};

/** Without text, an icon whose meaning is its `title`; a count or a short word may follow it. */
function Badge(props: { children?: string; tone: keyof typeof badgeTones; icon?: LucideIcon; title?: string }) {
  const Icon = props.icon;
  const bare = !props.children;
  const shape = props.tone === "state" ? "" : bare ? "size-5 justify-center" : "h-5 px-1.5";
  return (
    <span
      title={props.title}
      role={bare ? "img" : undefined}
      aria-label={bare ? props.title : undefined}
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md text-[11px] leading-4 ${shape} ${badgeTones[props.tone]}`}
    >
      {Icon && <Icon size={bare ? 14 : 12} />}
      {props.children}
    </span>
  );
}

// Only what the launcher can check: links outside Nexus (ReShade, a site) stay in the mod's menu.
function NeedsBadge({ needs }: { needs?: Need[] }) {
  const missing = (needs ?? []).filter((n) => n.modId !== null);
  if (missing.length === 0) return null;
  const lines = missing.map((n) => (n.disabled ? `${n.name} — выключен` : `${n.name} — не установлен`));
  return (
    <Badge tone="state" icon={Info} title={`Nexus: ${missing.length} ${plural(missing.length, "подсказка", "подсказки", "подсказок")}. Указано на странице Nexus (может относиться к другим вариантам установки):\n${lines.join("\n")}\n\nЭто подсказки, а не подтверждённые зависимости сборки. Ссылки — в меню мода`}>
      {String(missing.length)}
    </Badge>
  );
}

type NexusUpdate = { version: string | null; url: string };

// An outdated version is a link to the mod's files on Nexus; installing the download is the player's drag.
const TOOLTIP_WIDTH = 288;

function VersionCell({ version, update }: { version: string | null; update?: NexusUpdate }) {
  const { run } = useApp();
  const [tip, setTip] = useState<{ left: number; top: number } | null>(null);
  // Fixed, so the cell's truncate and the list's scroll don't clip it; scrolling would leave it behind.
  useEffect(() => {
    if (!tip) return;
    const hide = () => setTip(null);
    window.addEventListener("scroll", hide, true);
    return () => window.removeEventListener("scroll", hide, true);
  }, [tip]);
  if (!update) return <td className="truncate font-mono text-xs text-muted tabular-nums">{version ?? "—"}</td>;
  const show = (e: { currentTarget: HTMLElement }) => {
    const r = e.currentTarget.getBoundingClientRect();
    setTip({ left: Math.max(8, Math.min(r.left, window.innerWidth - TOOLTIP_WIDTH - 8)), top: r.bottom + 6 });
  };
  return (
    <td className="truncate" onClick={(e) => e.stopPropagation()}>
      <button
        onClick={() => run(() => api.openUrl(update.url))}
        onMouseEnter={show}
        onMouseLeave={() => setTip(null)}
        onFocus={show}
        onBlur={() => setTip(null)}
        aria-label={`Новая версия на Nexus: ${update.version ?? "без номера"}`}
        className="rounded-md bg-warn/10 px-1.5 py-0.5 font-mono text-xs text-warn tabular-nums transition-colors outline-none hover:bg-warn/20 focus-visible:ring-1 focus-visible:ring-warn/50"
      >
        {version ?? "—"}
      </button>
      {tip && (
        <div role="tooltip" style={tip} className="popover pointer-events-none fixed z-50 w-72 px-3.5 py-2.5 shadow-2xl">
          <div className="flex items-center gap-2 text-[13px]">
            <span className="text-muted">Новая версия</span>
            <span className="font-mono text-xs text-warn tabular-nums">{update.version ?? "без номера"}</span>
          </div>
          <div className="mt-1 flex items-center gap-1.5 text-[11px] text-faint">
            <ExternalLink size={11} />
            Нажмите, чтобы открыть на Nexus Mods
          </div>
        </div>
      )}
    </td>
  );
}

function Switch(props: { checked: boolean; disabled?: boolean; title: string; onChange: (v: boolean) => void }) {
  return (
    <BaseSwitch.Root
      checked={props.checked}
      disabled={props.disabled}
      title={props.title}
      onCheckedChange={props.onChange}
      className="mr-1 inline-flex h-[18px] w-8 shrink-0 cursor-pointer items-center rounded-full p-[2px] transition-[background-color] duration-200 outline-none focus-visible:ring-2 focus-visible:ring-accent/60 data-checked:bg-accent data-unchecked:bg-input data-disabled:cursor-not-allowed data-disabled:opacity-64"
    >
      <BaseSwitch.Thumb className="block size-3.5 rounded-full bg-fg shadow-sm transition-[translate,background-color] duration-150 data-checked:translate-x-3.5 data-checked:bg-accent-fg" />
    </BaseSwitch.Root>
  );
}

function rowTone(selected: boolean, active: boolean): string {
  return selected ? "bg-accent/10 hover:bg-accent/15" : active ? "bg-raised/50" : "hover:bg-raised/50";
}

function rowKey(r: UserRow): string {
  return r.kind === "mod" ? r.name : `${r.title}_separator`;
}

// The player's own mods: theirs to switch, in MO2's list order, in their section over the build. Updates of
// the build never touch them.
function UserModRow(props: {
  row: UserMod;
  /** A drop target: in the player's section, or any row for the author. */
  drop: boolean;
  priority?: number;
  update?: NexusUpdate;
  needs?: Need[];
  locked: boolean;
  lockReason: string;
  lineClass: string;
  active: boolean;
  selected: boolean;
  onSelect: (e: MouseEvent) => void;
  onContext: (e: MouseEvent) => void;
  onMenu: (x: number, y: number) => void;
  onPress: (e: React.PointerEvent) => void;
}) {
  const { run, refreshUserMods } = useApp();
  const r = props.row;
  const toggle = (enabled: boolean) =>
    run(async () => {
      await api.setUserModEnabled(r.name, enabled);
      await refreshUserMods();
    });
  return (
    <tr
      data-drop-after={props.drop ? r.name : undefined}
      data-row={r.name}
      onPointerDown={props.onPress}
      onClick={props.onSelect}
      onContextMenu={props.onContext}
      className={`group/row h-10 cursor-pointer border-b border-line/60 last:border-b-0 ${rowTone(props.selected, props.active)} ${props.lineClass}`}
    >
      <PriorityCell n={props.priority} />
      <td>
        <div className="flex min-w-0 items-center gap-2">
          <span className={`truncate ${r.enabled ? "" : "text-faint"}`}>{r.name}</span>
          <span className="flex shrink-0 items-center gap-1">
            {r.buildId && (
              <Badge tone="info" icon={UserRound} title="Своя версия мода сборки: обновления сборки её не трогают. Вернуть версию сборки — в меню мода" />
            )}
            <NeedsBadge needs={props.needs} />
          </span>
        </div>
      </td>
      <VersionCell version={r.version} update={props.update} />
      <td className="pr-5">
        <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
          <Switch
            checked={r.enabled}
            disabled={props.locked}
            title={props.locked ? props.lockReason : r.enabled ? "Выключить мод" : "Включить мод"}
            onChange={toggle}
          />
          <MenuButton onOpen={props.onMenu} />
        </div>
      </td>
    </tr>
  );
}

// Separators of the build come from the author's MO2 (title, order and color), the player's from theirs; like in MO2,
// a click folds the group. The player's have a menu and are dragged like their mods.
function SeparatorRow(props: {
  title: string;
  color: string | null;
  count: number;
  open: boolean;
  onToggle: () => void;
  dropKey?: string;
  lineClass?: string;
  /** What the group is to the rest of the list. */
  hint?: string;
  active?: boolean;
  onMenu?: (x: number, y: number) => void;
  onPress?: (e: React.PointerEvent) => void;
}) {
  const onMenu = props.onMenu;
  const tint = { "--sep": props.color ?? "var(--color-faint)" } as React.CSSProperties;
  return (
    <tr data-drop-after={props.dropKey} className={props.lineClass}>
      <td colSpan={4} className="sticky top-[35px] z-[5] p-0">
        <div
          style={tint}
          onPointerDown={props.onPress}
          onContextMenu={
            onMenu &&
            ((e) => {
              e.preventDefault();
              onMenu(e.clientX, e.clientY);
            })
          }
          className={`group/sep flex h-8 items-center border-b border-line bg-[color-mix(in_srgb,var(--sep)_10%,var(--color-surface))] pr-5 shadow-[inset_3px_0_0_var(--sep)] transition-[filter] hover:brightness-125 ${props.active ? "brightness-125" : ""}`}
        >
          <button
            onClick={props.onToggle}
            aria-expanded={props.open}
            className="flex h-full min-w-0 flex-1 items-center gap-2 pl-4 text-left text-[13px] font-semibold text-fg"
          >
            <ChevronRight size={14} className={`shrink-0 text-muted transition-transform ${props.open ? "rotate-90" : ""}`} />
            <span className="truncate">{props.title}</span>
            <span className="rounded-md bg-white/6 px-1.5 font-mono text-[11px] font-normal text-muted tabular-nums">{props.count}</span>
            {props.hint && <span className="truncate text-[12px] font-normal text-faint">{props.hint}</span>}
          </button>
          {onMenu && (
            <span onPointerDown={(e) => e.stopPropagation()}>
              <MenuButton onOpen={onMenu} />
            </span>
          )}
        </div>
      </td>
    </tr>
  );
}

const SEPARATOR_HINT = (
  <p className="text-[12px] text-muted">
    «02 - Fixes - Engine» попадёт в раздел «Fixes» в сайдбаре вместе с соседними разделителями этого раздела. Номер в
    начале держит порядок в MO2 и в сайдбаре не показывается.
  </p>
);

const PRIORITY_HINT =
  "Порядок, в котором Mod Organizer 2 подключает моды. Если два мода меняют один и тот же файл, побеждает тот, что ниже в списке (с большим номером). Ваши моды всегда ниже сборки.";

function PriorityCell({ n }: { n?: number }) {
  return <td className="pl-5 font-mono text-[11px] text-faint tabular-nums">{n ?? ""}</td>;
}

const COLLAPSED_KEY = "mods.collapsed";
/** Height of the sticky table header (`h-9`): separators stick under it, jumps land under it. */
const HEADER_PX = 36;

function loadCollapsed(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(COLLAPSED_KEY) ?? "[]") as string[]);
  } catch {
    return new Set();
  }
}

function saveCollapsed(titles: Set<string>) {
  try {
    localStorage.setItem(COLLAPSED_KEY, JSON.stringify([...titles]));
  } catch {
    // Folding is a convenience; losing it is fine.
  }
}

const SECTIONS_KEY = "mods.sections";

function loadOpenSections(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(SECTIONS_KEY) ?? "[]") as string[]);
  } catch {
    return new Set();
  }
}

function saveOpenSections(names: Set<string>) {
  try {
    localStorage.setItem(SECTIONS_KEY, JSON.stringify([...names]));
  } catch {
    // Like folding: a convenience.
  }
}

type NavEntry = { item: NavItem; label: string } | { section: string; items: { item: NavItem; label: string }[] };

/** Separators titled "NN - Section - Category" (the number keeps the order readable in MO2, the sidebar drops it):
 *  neighbours with the same section go under it. A title without one, or a section of a single category, stays as is. */
function navSections(nav: NavItem[]): NavEntry[] {
  const out: NavEntry[] = [];
  for (const item of nav) {
    const title = item.title.replace(/^\d+\s*-\s*/, "");
    const cut = title.indexOf(" - ");
    const section = cut > 0 ? title.slice(0, cut).trim() : null;
    const last = out[out.length - 1];
    if (!section) out.push({ item, label: title });
    else if (last && "section" in last && last.section === section) last.items.push({ item, label: title.slice(cut + 3).trim() });
    else out.push({ section, items: [{ item, label: title.slice(cut + 3).trim() }] });
  }
  // A section of one category is just a longer name for it.
  return out.map((e) => ("section" in e && e.items.length === 1 ? { item: e.items[0].item, label: `${e.section} · ${e.items[0].label}` } : e));
}

/** The game has no MO2 yet, or the one it had is gone: where to get one, in place of the list. */
const SKELETON_GROUPS = [
  { title: "w-28", rows: ["w-2/5", "w-1/3", "w-1/2", "w-1/4"] },
  { title: "w-20", rows: ["w-1/3", "w-3/5", "w-2/5"] },
  { title: "w-32", rows: ["w-1/2", "w-1/4", "w-2/5", "w-1/3", "w-3/5"] },
];

function ModsSkeleton() {
  return (
    <div role="status" aria-label="Загрузка списка модов…" className="flex h-full flex-col">
      <PageTitle sub={<Skeleton shape="pill" className="mt-1 h-3 w-40" />}>
        <Skeleton shape="pill" className="my-1 h-3.5 w-16" />
      </PageTitle>
      <div className="px-6 pt-4">
        <div className="flex items-center justify-end gap-3">
          <Skeleton className="h-8 w-64 rounded-control" />
          <Skeleton className="size-8 rounded-control" />
          <Skeleton className="h-8 w-36 rounded-control" />
        </div>
        <Notices />
      </div>
      <div className="mt-4 min-h-0 flex-1 overflow-hidden border-t border-line">
        <div className="flex h-9 items-center gap-6 border-b border-line pl-5">
          <Skeleton shape="pill" className="h-2.5 w-3" />
          <Skeleton shape="pill" className="h-2.5 w-20" />
        </div>
        {SKELETON_GROUPS.map((g, i) => (
          <div key={i}>
            <div className="flex h-8 items-center gap-2 border-b border-line bg-surface pl-4">
              <Skeleton className="size-3.5" />
              <Skeleton shape="pill" className={`h-3 ${g.title}`} />
              <Skeleton className="h-4 w-6 rounded-md" />
            </div>
            {g.rows.map((w, j) => (
              <div key={j} className="flex h-10 items-center border-b border-line/60 pr-5 pl-5">
                <Skeleton shape="pill" className="h-2.5 w-4" />
                <div className="ml-7 min-w-0 flex-1">
                  <Skeleton shape="pill" className={`h-3 ${w}`} />
                </div>
                <Skeleton shape="pill" className="h-2.5 w-14" />
                <div className="flex w-24 items-center justify-end gap-2">
                  <Skeleton shape="pill" className="h-[18px] w-8" />
                  <Skeleton className="size-5" />
                </div>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

function NoInstance() {
  const { settings, games } = useApp();
  const game = games?.games.find((g) => g.id === settings?.activeGame);
  if (!game || !settings) return null;
  return (
    <div className="mx-auto max-w-2xl py-10">
      <div className="flex flex-col items-center text-center">
        <GameCover game={game} className="mb-4 h-24 w-18 text-xl" />
        <h1 className="text-base font-semibold">Для {game.name} ещё нет Mod Organizer 2</h1>
        <p className="mt-1 text-[13px] text-muted">
          {game.dir ? `Игра найдена: ${game.dir}` : "Игра не найдена: укажите её папку в настройках, без неё MO2 не запустит игру."}
        </p>
      </div>
      <div className="panel mt-6">
        <InstanceSetup key={game.id} modpack={game.modpack} />
      </div>
    </div>
  );
}

function isBuildMod(m: Mod | UserMod): m is Mod {
  return "id" in m;
}

/** Build rows by separator, each followed by the player's mods placed under it (`after`). */
function groupMods(rows: ModRow[], user: UserMod[], query: string, keep: (m: Mod) => boolean, keepUser: (m: UserMod) => boolean): Group[] {
  const q = query.trim().toLowerCase();
  const matches = (m: Mod | UserMod) =>
    (isBuildMod(m) ? keep(m) : keepUser(m)) && (!q || [m.name, isBuildMod(m) ? m.title : null].some((s) => s?.toLowerCase().includes(q)));
  const under = new Map<string, UserMod[]>();
  for (const u of user) under.set(u.after!, [...(under.get(u.after!) ?? []), u]);
  const groups: Group[] = [{ title: null, color: null, mods: [] }];
  const add = (m: Mod | UserMod) => matches(m) && groups[groups.length - 1].mods.push(m);
  const addUnder = (key: string) => {
    for (const u of under.get(key) ?? []) add(u);
    under.delete(key);
  };
  addUnder("");
  for (const r of rows) {
    if (r.kind === "separator") {
      groups.push({ title: r.title, color: r.color, mods: [] });
      addUnder(`${r.title}_separator`);
    } else {
      add(r);
      addUnder(r.name);
    }
  }
  // Under a row the build list no longer shows: the end of the build section, where MO2 has them too.
  for (const key of [...under.keys()]) addUnder(key);
  return groups.filter((g) => g.mods.length > 0);
}
