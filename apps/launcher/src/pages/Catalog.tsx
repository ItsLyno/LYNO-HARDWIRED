import { Check, Download, ExternalLink, Search, ThumbsUp, TriangleAlert } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  api,
  type CatalogDetails,
  type CatalogFacets,
  type CatalogFile,
  type CatalogMod,
  type CatalogPage,
  type CatalogPeriod,
  type CatalogSort,
  type Facet,
} from "../api";
import { BetaBadge } from "../components/BetaBadge";
import { Button } from "../components/Button";
import { Checkbox } from "../components/Checkbox";
import { Dialog, DialogClose } from "../components/Dialog";
import { PageTitle } from "../components/PageTitle";
import { Skeleton } from "../components/Skeleton";
import { Slot } from "../components/Slot";
import { compactCount, downloadWay, filtersActive, NO_FILTERS, toggleTag, type CatalogFilters } from "../catalog";
import { formatBytes, plural } from "../format";
import { useApp } from "../store";

const SORTS: [CatalogSort, string][] = [
  ["endorsements", "Популярные"],
  ["updated", "Обновлённые"],
  ["created", "Новые"],
];

const PERIODS: [CatalogPeriod | null, string][] = [
  [null, "За всё время"],
  ["day", "24 часа"],
  ["week", "Неделя"],
  ["month", "Месяц"],
  ["year", "Год"],
];

const TAGS_SHOWN = 16;

const SEARCH_DELAY_MS = 400;

const CATEGORIES: Record<string, string> = {
  MAIN: "Основной",
  OPTIONAL: "Дополнительный",
  UPDATE: "Обновление",
  MISCELLANEOUS: "Прочее",
};

const day = (iso: string) => (iso ? new Date(iso).toLocaleDateString("ru-RU") : "");

export function Catalog() {
  const [input, setInput] = useState("");
  const [text, setText] = useState("");
  const [sort, setSort] = useState<CatalogSort>("endorsements");
  const [filters, setFilters] = useState<CatalogFilters>(NO_FILTERS);
  const [facets, setFacets] = useState<CatalogFacets | null>(null);
  const [page, setPage] = useState<CatalogPage | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<CatalogMod | null>(null);
  const request = useRef(0);

  useEffect(() => {
    const timer = setTimeout(() => setText(input), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [input]);

  const load = async (offset: number) => {
    const id = ++request.current;
    setLoading(true);
    setError(null);
    try {
      const next = await api.nexusCatalog({ text, sort, offset, ...filters });
      if (id !== request.current) return;
      setPage((prev) => (offset > 0 && prev ? { ...next, mods: [...prev.mods, ...next.mods] } : next));
    } catch (e) {
      if (id === request.current) setError(String(e));
    } finally {
      if (id === request.current) setLoading(false);
    }
  };

  useEffect(() => {
    setPage(null);
    void load(0);
  }, [text, sort, filters]);

  useEffect(() => {
    api.nexusCatalogFacets(filters.adult).then(setFacets, () => setFacets(null));
  }, [filters.adult]);

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <PageTitle sub={page ? `${page.total} ${plural(page.total, "мод", "мода", "модов")}` : undefined}>
        <span className="flex items-center gap-2">
          Каталог Nexus
          <BetaBadge />
        </span>
      </PageTitle>
      <Slot name="catalogFilters">
        <Filters filters={filters} sort={sort} facets={facets} onChange={setFilters} />
      </Slot>

      <div className="flex flex-wrap items-center gap-3">
        <label className="relative w-72">
          <Search size={15} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-faint" />
          <input
            autoFocus
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === "Escape" && setInput("")}
            placeholder="Поиск по названию"
            spellCheck={false}
            className="h-8 w-full rounded-control border border-input bg-surface pr-3 pl-9 text-[13px] outline-none placeholder:text-faint focus:border-accent/64 focus:ring-2 focus:ring-accent/16"
          />
        </label>
        <div className="flex gap-1.5">
          {SORTS.map(([value, label]) => (
            <button
              key={value}
              onClick={() => setSort(value)}
              aria-pressed={sort === value}
              className={`h-8 rounded-md px-3.5 text-[13px] transition-colors ${
                sort === value ? "bg-raised text-fg ring-1 ring-input" : "text-muted hover:bg-raised hover:text-fg"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <WayHint />

      {error && (
        <div className="panel flex items-center gap-3 px-4 py-3 text-[13px]">
          <TriangleAlert size={16} className="shrink-0 text-bad" />
          <span className="flex-1">{error}</span>
          <Button size="sm" onClick={() => void load(0)}>
            Повторить
          </Button>
        </div>
      )}

      {page && page.mods.length === 0 && !loading && <p className="text-[13px] text-muted">Ничего не нашлось.</p>}

      <div className="grid grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] gap-3">
        {page?.mods.map((m) => <ModTile key={m.modId} mod={m} onOpen={() => setOpen(m)} />)}
        {loading && Array.from({ length: page ? 4 : 8 }, (_, i) => <TileSkeleton key={`s${i}`} />)}
      </div>

      {page && !loading && page.mods.length < page.total && (
        <div className="flex justify-center">
          <Button onClick={() => void load(page.mods.length)}>Показать ещё</Button>
        </div>
      )}

      {open && page && <ModCard game={page.game} mod={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

function Filters(props: { filters: CatalogFilters; sort: CatalogSort; facets: CatalogFacets | null; onChange: (f: CatalogFilters) => void }) {
  const { filters, facets, onChange } = props;
  const [allTags, setAllTags] = useState(false);
  const set = (patch: Partial<CatalogFilters>) => onChange({ ...filters, ...patch });
  const tags = facets ? (allTags ? facets.tags : facets.tags.slice(0, TAGS_SHOWN)) : [];
  const shownTags = [...filters.tags.filter((t) => !tags.some((f) => f.name === t)).map((name) => ({ name, count: 0 })), ...tags];
  return (
    <div className="space-y-1 pb-2">
      <FilterLabel action={filtersActive(filters) ? <ResetButton onClick={() => onChange(NO_FILTERS)} /> : undefined}>
        {props.sort === "updated" ? "Обновлены за" : "Опубликованы за"}
      </FilterLabel>
      <div className="flex flex-wrap gap-1 px-2">
        {PERIODS.map(([value, label]) => (
          <Pill key={label} on={filters.period === value} onClick={() => set({ period: value })}>
            {label}
          </Pill>
        ))}
      </div>

      <FilterLabel>Категории</FilterLabel>
      {!facets && <FacetSkeleton />}
      {facets && (
        <div>
          <FacetRow on={filters.category === null} onClick={() => set({ category: null })} name="Все категории" />
          {facets.categories.map((c) => (
            <FacetRow key={c.name} on={filters.category === c.name} onClick={() => set({ category: c.name })} name={c.name} count={c.count} />
          ))}
        </div>
      )}

      <FilterLabel>Теги</FilterLabel>
      {!facets && <FacetSkeleton />}
      {facets && (
        <div className="flex flex-wrap gap-1 px-2">
          {shownTags.map((t) => (
            <Pill key={t.name} on={filters.tags.includes(t.name)} onClick={() => set({ tags: toggleTag(filters.tags, t.name) })}>
              {t.name}
            </Pill>
          ))}
          {facets.tags.length > TAGS_SHOWN && (
            <button onClick={() => setAllTags(!allTags)} className="h-6 rounded-md px-2 text-[11px] text-faint hover:text-fg">
              {allTags ? "Меньше" : `Ещё ${facets.tags.length - TAGS_SHOWN}`}
            </button>
          )}
        </div>
      )}
      {filters.tags.length > 1 && <div className="px-2 text-[11px] text-faint">Моды со всеми выбранными тегами</div>}

      <FilterLabel>Содержимое</FilterLabel>
      <label className="flex h-8 cursor-pointer items-center gap-2 px-2 text-[13px] text-muted hover:text-fg">
        <Checkbox checked={filters.hideAi} onChange={(hideAi) => set({ hideAi })} />
        Скрыть ИИ-контент
      </label>
      <label className="flex h-8 cursor-pointer items-center gap-2 px-2 text-[13px] text-muted hover:text-fg">
        <Checkbox checked={filters.adult} onChange={(adult) => set({ adult })} />
        Показывать 18+
      </label>
    </div>
  );
}

function FilterLabel(props: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex h-8 items-center justify-between pt-3 pr-1 pl-2 text-[11px] font-medium text-faint">
      {props.children}
      {props.action}
    </div>
  );
}

function ResetButton({ onClick }: { onClick: () => void }) {
  return (
    <button onClick={onClick} className="rounded-md px-1.5 py-0.5 text-[11px] text-faint transition-colors hover:bg-raised hover:text-fg">
      Сбросить
    </button>
  );
}

function Pill(props: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      onClick={props.onClick}
      aria-pressed={props.on}
      className={`h-6 max-w-full truncate rounded-md px-2 text-[11px] transition-colors ${
        props.on ? "bg-accent/15 text-accent ring-1 ring-accent/40" : "bg-raised/60 text-muted hover:bg-raised hover:text-fg"
      }`}
    >
      {props.children}
    </button>
  );
}

function FacetRow(props: Partial<Facet> & { name: string; on: boolean; onClick: () => void }) {
  return (
    <button
      onClick={props.onClick}
      aria-pressed={props.on}
      className={`flex h-7 w-full items-center gap-2 rounded-md px-2 text-left text-[13px] transition-colors ${
        props.on ? "bg-raised text-fg" : "text-muted hover:bg-raised hover:text-fg"
      }`}
    >
      <span className="min-w-0 flex-1 truncate">{props.name}</span>
      {props.count !== undefined && <span className="font-mono text-[11px] text-faint tabular-nums">{compactCount(props.count)}</span>}
    </button>
  );
}

function FacetSkeleton() {
  return (
    <div className="space-y-2 px-2 py-1">
      {["w-24", "w-32", "w-20"].map((w) => (
        <Skeleton key={w} shape="pill" className={`h-3 ${w}`} />
      ))}
    </div>
  );
}

function WayHint() {
  const { nexus, openSettings } = useApp();
  if (downloadWay(nexus?.account ?? null) === "direct") {
    return <p className="text-[13px] text-muted">Premium: файлы скачиваются прямо в «Загрузки», оттуда мод перетаскивается в список.</p>;
  }
  const handler = nexus?.handler;
  const problem = !nexus?.account
    ? "Войдите в Nexus Mods, чтобы загрузки с сайта приходили в лаунчер."
    : handler?.supported && !handler.ours
      ? `Ссылки «Mod Manager Download» сейчас открывает ${handler.other ?? "другая программа"}, а не лаунчер.`
      : null;
  return (
    <div className="flex items-center gap-3 text-[13px] text-muted">
      <span className="flex-1">
        Без Premium Nexus отдаёт файлы только на сайте: «Скачать» откроет страницу файлов, там нажмите «Mod Manager Download».
        {problem && <span className="text-warn"> {problem}</span>}
      </span>
      {problem && (
        <Button size="sm" onClick={() => openSettings("nexus")}>
          Настройки Nexus
        </Button>
      )}
    </div>
  );
}

function ModTile({ mod, onOpen }: { mod: CatalogMod; onOpen: () => void }) {
  return (
    <button onClick={onOpen} className="panel flex flex-col overflow-hidden text-left transition-colors hover:border-accent/40">
      <Thumbnail src={mod.thumbnail} className="aspect-video w-full" />
      <div className="flex flex-1 flex-col gap-1 px-3.5 py-3">
        <div className="line-clamp-1 text-[13px] font-medium">{mod.name}</div>
        <div className="truncate text-[11px] text-faint">{mod.author}</div>
        <div className="line-clamp-2 text-[12px] text-muted">{mod.summary}</div>
        <Stats mod={mod} />
      </div>
    </button>
  );
}

function Stats({ mod }: { mod: CatalogMod }) {
  return (
    <div className="mt-auto flex items-center gap-3 pt-1 font-mono text-[11px] text-faint tabular-nums">
      <span className="flex items-center gap-1" title="Одобрения">
        <ThumbsUp size={11} />
        {compactCount(mod.endorsements)}
      </span>
      <span className="flex items-center gap-1" title="Загрузки">
        <Download size={11} />
        {compactCount(mod.downloads)}
      </span>
      <span className="ml-auto" title="Обновлён">
        {day(mod.updatedAt)}
      </span>
    </div>
  );
}

function Thumbnail({ src, className }: { src: string | null; className: string }) {
  return src ? (
    <img src={src} alt="" loading="lazy" className={`${className} bg-raised object-cover`} />
  ) : (
    <div className={`${className} bg-raised`} />
  );
}

function TileSkeleton() {
  return (
    <div className="panel overflow-hidden">
      <Skeleton className="aspect-video w-full rounded-none" />
      <div className="space-y-2 px-3.5 py-3">
        <Skeleton shape="pill" className="h-3 w-3/4" />
        <Skeleton shape="pill" className="h-2.5 w-1/3" />
        <Skeleton shape="pill" className="h-2.5 w-full" />
      </div>
    </div>
  );
}

function ModCard({ game, mod, onClose }: { game: string; mod: CatalogMod; onClose: () => void }) {
  const { nexus, run } = useApp();
  const [details, setDetails] = useState<CatalogDetails | null>(null);
  const [error, setError] = useState<string | null>(null);
  const way = downloadWay(nexus?.account ?? null);

  useEffect(() => {
    api.nexusCatalogMod(mod.modId).then(setDetails, (e) => setError(String(e)));
  }, [mod.modId]);

  return (
    <Dialog onClose={onClose} label={mod.name} className="max-h-[85vh] max-w-3xl">
      <div className="flex items-start gap-4 border-b border-line px-5 py-4">
        <div className="min-w-0 flex-1">
          <div className="truncate text-base font-medium">{mod.name}</div>
          <div className="mt-0.5 truncate text-[12px] text-muted">
            {mod.author}
            {mod.version && <span className="font-mono"> · {mod.version}</span>}
          </div>
        </div>
        <Button variant="ghost" onClick={() => run(() => api.openUrl(mod.pageUrl))}>
          <ExternalLink size={15} />
          Nexus
        </Button>
        {way === "page" && (
          <Button variant="primary" onClick={() => run(() => api.openUrl(mod.filesUrl))}>
            <Download size={15} />
            Скачать на Nexus
          </Button>
        )}
        <DialogClose onClick={onClose} />
      </div>
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
        {mod.picture && <img src={mod.picture} alt="" className="max-h-80 w-full rounded-lg bg-raised object-cover" />}
        {error && <p className="text-[13px] text-bad">{error}</p>}
        {!details && !error && <Skeleton shape="pill" className="h-3 w-2/3" />}
        {details?.files && <Files game={game} modId={mod.modId} files={details.files} />}
        {details && (
          <div className="text-[13px] whitespace-pre-wrap text-muted">{details.description || mod.summary}</div>
        )}
      </div>
    </Dialog>
  );
}

function Files({ game, modId, files }: { game: string; modId: number; files: CatalogFile[] }) {
  const { run } = useApp();
  const [queued, setQueued] = useState<number[]>([]);
  const download = (fileId: number) =>
    run(async () => {
      await api.nexusDownload(game, modId, fileId);
      setQueued((q) => [...q, fileId]);
    });
  if (files.length === 0) return <p className="text-[13px] text-muted">У мода нет файлов для скачивания.</p>;
  return (
    <div className="space-y-1.5">
      <div className="text-[12px] text-faint">Файлы скачиваются в «Загрузки»; установите архив, перетащив его в список модов.</div>
      {files.map((f) => {
        const size = f.size_in_bytes ?? (f.size_kb === null ? null : f.size_kb * 1024);
        const done = queued.includes(f.file_id);
        return (
          <div key={f.file_id} className="panel flex items-center gap-3 px-3.5 py-2.5">
            <div className="min-w-0 flex-1">
              <div className="truncate text-[13px]">{f.name || f.file_name}</div>
              <div className="truncate font-mono text-[11px] text-faint tabular-nums">
                {[CATEGORIES[f.category_name ?? ""] ?? f.category_name, f.version, size === null ? null : formatBytes(size)]
                  .filter(Boolean)
                  .join(" · ")}
              </div>
            </div>
            <Button size="sm" variant={done ? "ghost" : "secondary"} disabled={done} onClick={() => void download(f.file_id)}>
              {done ? <Check size={14} /> : <Download size={14} />}
              {done ? "В очереди" : "Скачать"}
            </Button>
          </div>
        );
      })}
    </div>
  );
}
