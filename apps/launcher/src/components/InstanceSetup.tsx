import { Download, FolderInput, FolderOpen, Layers } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { api } from "../api";
import { useApp } from "../store";
import { Button } from "./Button";

/** Where the game's MO2 comes from: the official one, the player's own, or the game's modpack (it brings its own). */
export function InstanceSetup({ modpack }: { modpack?: string | null }) {
  const { switchInstance, startMo2Setup, progress, games, settings } = useApp();
  const game = games?.games.find((g) => g.id === settings?.activeGame);
  const gameName = game?.name ?? "игру";
  const required = game?.requires.length ? ` Вместе с ним поставится ${game.requires.join(", ")} — последняя версия с GitHub.` : "";
  const [dir, setDir] = useState("");
  const [mo2Dir, setMo2Dir] = useState("");
  const [buildDir, setBuildDir] = useState("");
  const busy = !!progress;

  useEffect(() => {
    void api.defaultPaths().then((p) => {
      setMo2Dir((prev) => prev || p.mo2Dir);
      setBuildDir((prev) => prev || p.buildDir);
    }).catch(() => {});
  }, []);

  const pick = async (current: string, set: (v: string) => void) => {
    const picked = await api.pickFolder(current || undefined);
    if (picked) set(picked);
  };

  return (
    <div className="divide-y divide-line/60">
      <Option
        icon={<Download size={17} />}
        title="Скачать Mod Organizer 2"
        hint={`Последняя официальная версия с GitHub, портативная и сразу настроенная на ${gameName}.${required} Моды ставятся с Nexus или из архивов.`}
      >
        <div className="flex gap-2">
          <input
            value={mo2Dir}
            spellCheck={false}
            placeholder="Папка установки MO2 (по умолчанию)"
            onChange={(e) => setMo2Dir(e.target.value)}
            className="h-9 min-w-0 flex-1 rounded-control border border-input bg-input/32 px-3 font-mono text-[13px] outline-none focus:border-accent/64 focus:ring-2 focus:ring-accent/16"
          />
          <Button disabled={busy} onClick={() => void pick(mo2Dir, setMo2Dir)}>
            <FolderOpen size={15} />
            Обзор…
          </Button>
          <Button variant="primary" disabled={busy} onClick={() => void startMo2Setup(mo2Dir.trim() || null)}>
            Скачать
          </Button>
        </div>
      </Option>
      <Option
        icon={<FolderInput size={17} />}
        title="Подключить свой Mod Organizer 2"
        hint={`Папка портативного MO2 для ${gameName}, в которой лежит ModOrganizer.exe. Лаунчер работает с ним как есть.`}
      >
        <div className="flex gap-2">
          <input
            value={dir}
            spellCheck={false}
            placeholder="D:\Modding\MO2"
            onChange={(e) => setDir(e.target.value)}
            className="h-9 min-w-0 flex-1 rounded-control border border-input bg-input/32 px-3 font-mono text-[13px] outline-none focus:border-accent/64 focus:ring-2 focus:ring-accent/16"
          />
          <Button disabled={busy} onClick={() => void pick(dir, setDir)}>
            <FolderOpen size={15} />
            Обзор…
          </Button>
          <Button disabled={busy || !dir.trim()} onClick={async () => (await switchInstance(() => api.instanceAdd(dir.trim()))) && setDir("")}>
            Подключить
          </Button>
        </div>
      </Option>
      {modpack && (
        <Option
          icon={<Layers size={17} />}
          title={`Сборка ${modpack}`}
          hint="Готовая сборка модов со своим MO2 в отдельной папке. Ваш Mod Organizer 2 она не трогает."
        >
          <div className="flex gap-2">
            <input
              value={buildDir}
              spellCheck={false}
              placeholder="Папка установки сборки (по умолчанию)"
              onChange={(e) => setBuildDir(e.target.value)}
              className="h-9 min-w-0 flex-1 rounded-control border border-input bg-input/32 px-3 font-mono text-[13px] outline-none focus:border-accent/64 focus:ring-2 focus:ring-accent/16"
            />
            <Button disabled={busy} onClick={() => void pick(buildDir, setBuildDir)}>
              <FolderOpen size={15} />
              Обзор…
            </Button>
            <Button disabled={busy} onClick={() => void switchInstance(() => api.instanceAddBuild(buildDir.trim() || null))}>
              Выбрать сборку
            </Button>
          </div>
        </Option>
      )}
    </div>
  );
}

function Option(props: { icon: ReactNode; title: string; hint: string; children: ReactNode }) {
  return (
    <div className="flex gap-4 px-5 py-5">
      <div className="mt-0.5 text-muted">{props.icon}</div>
      <div className="min-w-0 flex-1">
        <div className="text-sm font-medium">{props.title}</div>
        <div className="mt-0.5 text-[13px] text-muted">{props.hint}</div>
        <div className="mt-3">{props.children}</div>
      </div>
    </div>
  );
}
