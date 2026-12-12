import { Check, FolderOpen, Plus, RotateCw, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api, type DownloadItem, type NexusJob } from "../api";
import { formatBytes } from "../format";
import { pressToDrag } from "./DragGhost";
import { Skeleton } from "./Skeleton";
import { isJobActive, useApp } from "../store";

export function Downloads() {
  const { nexus, nexusJobs, downloads, refreshDownloads, run } = useApp();
  const active = nexusJobs.filter(isJobActive);
  const failed = nexusJobs.filter((j) => j.state.kind === "failed");
  const clearFailed = () =>
    run(async () => {
      await api.nexusClearJobs();
      useApp.setState({ nexusJobs: useApp.getState().nexusJobs.filter(isJobActive) });
    });
  const retryFailed = (j: NexusJob) =>
    run(async () => {
      if (nexus?.account?.premium) {
        await api.nexusDownload(j.game, j.modId, j.fileId);
      } else {
        await api.nexusOpenDownload([{ game: j.game, modId: j.modId, fileId: j.fileId, title: jobTitle(j) }]);
      }
    });

  useEffect(() => {
    void refreshDownloads();
  }, [refreshDownloads]);

  return (
    <div className="min-h-0 flex-1 overflow-y-auto text-[13px]">
      {active.length > 0 && (
        <section>
          <div className="px-4 py-2 text-xs text-muted">Активные · {active.length}</div>
          <ul className="divide-y divide-line/60 border-b border-line">
            {active.map((j) => (
              <ActiveJob key={j.id} job={j} />
            ))}
          </ul>
        </section>
      )}
      {failed.length > 0 && (
        <div className="border-b border-line">
          <div className="flex h-9 items-center justify-between px-4">
            <span className="label text-bad">Не удалось</span>
            <button onClick={clearFailed} className="text-muted hover:text-fg">
              Скрыть
            </button>
          </div>
          <ul className="divide-y divide-line/60">
            {failed.map((j) => (
              <li key={j.id} className="flex items-start gap-2 px-4 py-2" title={j.state.kind === "failed" ? j.state.error : undefined}>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13px]">{jobTitle(j)}</div>
                  <div className="line-clamp-2 text-bad">{j.state.kind === "failed" && j.state.error}</div>
                </div>
                {j.game && j.modId > 0 && j.fileId > 0 && (
                  <button
                    onClick={() => retryFailed(j)}
                    className="flex size-6 shrink-0 items-center justify-center rounded-md text-muted hover:bg-raised hover:text-fg"
                    title="Повторить загрузку"
                    aria-label="Повторить загрузку"
                  >
                    <RotateCw size={13} />
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="flex h-9 shrink-0 items-center justify-between px-4">
        <span className="label" title="Перетащите загрузку в список модов, чтобы поставить её в нужное место. Архивы из проводника можно бросать прямо на окно.">
          Архивы
        </span>
        <button
          onClick={() => run(() => api.openFolder("downloads"))}
          className="flex items-center gap-1.5 text-muted hover:text-fg"
          title="Папка загрузок MO2"
        >
          <FolderOpen size={13} />
          Папка
        </button>
      </div>
      <div className="pb-1">
        {downloads === null && (
          <div role="status" aria-label="Загрузка списка загрузок…" className="space-y-3 px-4 py-3">
            {["w-3/5", "w-2/5", "w-1/2"].map((w) => (
              <div key={w} className="space-y-1.5">
                <Skeleton shape="pill" className={`h-3 ${w}`} />
                <Skeleton shape="pill" className="h-2.5 w-24" />
              </div>
            ))}
          </div>
        )}
        {downloads?.length === 0 && (
          <p className="px-4 pb-3 text-[13px] text-muted">
            Пусто. Скачайте мод кнопкой «Mod Manager Download» на Nexus или перетащите архив из проводника в окно лаунчера.
          </p>
        )}
        {/* What is still to install comes first; both newest first, as the backend lists them. */}
        {[
          { title: "Не установлены", items: downloads?.filter((d) => !d.installed) ?? [] },
          { title: "Установлены", items: downloads?.filter((d) => d.installed) ?? [] },
        ].map(
          (g) =>
            g.items.length > 0 && (
              <section key={g.title}>
                <div className="px-4 pt-2 pb-1 text-[11px] text-faint">{`${g.title} · ${g.items.length}`}</div>
                <ul>
                  {g.items.map((d) => (
                    <DownloadRow key={d.fileName} item={d} />
                  ))}
                </ul>
              </section>
            ),
        )}
      </div>
    </div>
  );
}

/** Bytes a second of a download from its progress events, smoothed so the number doesn't jump with each one. */
function useRate(done: number | null): number | null {
  const last = useRef<{ t: number; done: number } | null>(null);
  const [rate, setRate] = useState<number | null>(null);
  useEffect(() => {
    if (done === null) {
      last.current = null;
      setRate(null);
      return;
    }
    const now = performance.now();
    const prev = last.current;
    if (prev && done > prev.done && now > prev.t) {
      const r = ((done - prev.done) / (now - prev.t)) * 1000;
      setRate((old) => (old === null ? r : old * 0.7 + r * 0.3));
    }
    if (!prev || done !== prev.done) last.current = { t: now, done };
  }, [done]);
  return rate;
}

function jobTitle(job: NexusJob): string {
  return job.title ?? (job.modId ? `Мод ${job.modId}` : "Загрузка");
}

function ActiveJob({ job }: { job: NexusJob }) {
  const { setFomodJob, setRootJob, run } = useApp();
  const s = job.state;
  const title = jobTitle(job);
  const pct = s.kind === "downloading" && s.total > 0 ? (s.done / s.total) * 100 : null;
  const rate = useRate(s.kind === "downloading" ? s.done : null);
  const text: Record<string, string> = {
    queued: "в очереди",
    downloading: pct !== null ? `${Math.floor(pct)}%` : "скачивается",
    retry: s.kind === "retry" ? `переподключение, попытка ${s.attempt}…` : "",
    waiting: "ждёт обновления сборки",
    waitingMo2: "поставится, когда закроются MO2 и игра",
    installing: "установка…",
    choosing: "выберите варианты",
    choosingRoot: "выберите папку мода",
  };
  const act = () => {
    if (s.kind === "choosing") setFomodJob(job.id);
    else if (s.kind === "choosingRoot") setRootJob(job.id);
  };
  return (
    <li className="flex items-center pr-2 hover:bg-raised/60">
      <button onClick={act} className="block min-w-0 flex-1 py-2 pl-4 pr-2 text-left">
        <div className="flex flex-col gap-0.5">
          <span className="truncate text-[13px]" title={title}>{title}</span>
          <span className={`shrink-0 ${s.kind.startsWith("choosing") ? "text-warn" : "text-muted"}`}>{text[s.kind] ?? ""}</span>
        </div>
        {pct !== null && s.kind === "downloading" && (
          <>
            <div className="mt-1.5 h-0.5 rounded-full bg-raised">
              <div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${pct}%` }} />
            </div>
            <div className="mt-1 flex flex-wrap justify-between font-mono text-[11px] text-faint tabular-nums">
              <span>{`${formatBytes(s.done)} из ${formatBytes(s.total)}`}</span>
              {rate !== null && <span>{`${formatBytes(rate)}/с`}</span>}
            </div>
          </>
        )}
      </button>
      {/* Unpacking into the mod folder doesn't stop halfway; everything before it does. */}
      {s.kind !== "installing" && (
        <button
          onClick={() => run(() => api.nexusCancelJob(job.id))}
          className="flex size-6 shrink-0 items-center justify-center rounded-md text-muted hover:bg-bad/10 hover:text-bad"
          title="Отменить"
          aria-label="Отменить"
        >
          <X size={13} />
        </button>
      )}
    </li>
  );
}

const downloadDateFormat = new Intl.DateTimeFormat("ru-RU", {
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});

function DownloadRow({ item }: { item: DownloadItem }) {
  const installArchive = useApp((s) => s.installArchive);
  const refreshDownloads = useApp((s) => s.refreshDownloads);
  const run = useApp((s) => s.run);
  const setPage = useApp((s) => s.setPage);
  const [confirm, setConfirm] = useState(false);
  const label = item.modName || item.fileName;
  const when = downloadDateFormat.format(new Date(item.modified * 1000));
  const details = [item.fileTitle, formatBytes(item.size), when].filter(Boolean).join(" · ");

  const press = (e: React.PointerEvent) =>
    pressToDrag(e, (ev) => {
      setPage("mods");
      useApp.setState({ drag: { file: item.fileName, label, x: ev.clientX, y: ev.clientY } });
    });
  const remove = () => {
    if (!confirm) return setConfirm(true);
    void run(async () => {
      await api.deleteDownload(item.fileName);
      await refreshDownloads();
    });
  };
  const btn = "flex size-6 shrink-0 items-center justify-center rounded-md text-muted hover:bg-raised hover:text-fg";

  return (
    <li
      onPointerDown={press}
      onPointerLeave={() => setConfirm(false)}
      title={item.fileName}
      className="group flex cursor-grab items-center gap-1 py-1.5 pl-4 pr-2 hover:bg-raised/60 active:cursor-grabbing"
    >
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 text-[13px] wrap-anywhere">
          {label}
          {item.version && <span className="ml-1.5 font-mono text-[11px] text-muted">{item.version}</span>}
        </span>
        <span className="block truncate text-[11px] text-faint" title={details}>{details}</span>
      </span>
      {confirm ? (
        <button onPointerDown={(e) => e.stopPropagation()} onClick={remove} className="shrink-0 rounded-full px-2 py-0.5 text-bad hover:bg-bad/10">
          Удалить?
        </button>
      ) : (
        <button onPointerDown={(e) => e.stopPropagation()} onClick={remove} className="flex size-6 shrink-0 items-center justify-center rounded-md text-muted opacity-0 hover:bg-bad/10 hover:text-bad group-hover:opacity-100" title="Удалить архив">
          <Trash2 size={13} />
        </button>
      )}
      {/* An installed archive installs again too: over its mod, or under another name beside it. */}
      <button
        onPointerDown={(e) => e.stopPropagation()}
        onClick={() => void installArchive(item.fileName, null)}
        className={`${btn} ${item.installed ? "text-ok" : ""}`}
        title={item.installed ? "Установлен. Нажмите, чтобы переустановить или поставить рядом под другим названием" : "Установить в конец списка ваших модов"}
      >
        {item.installed ? <Check size={13} /> : <Plus size={14} />}
      </button>
    </li>
  );
}
