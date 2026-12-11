import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  Download,
  ExternalLink,
  FolderInput,
  FolderOpen,
  Gamepad2,
  Globe,
  HardDrive,
  KeyRound,
  Layers,
  Link2,
  Loader2,
  Minus,
  ShieldCheck,
  Square,
  Stethoscope,
  X,
} from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { api, type DefaultPaths, type GameInstall } from "../api";
import logo from "../assets/logo.webp";
import slashes from "../assets/slashes.webp";
import { formatBytes } from "../format";
import { activeInstance, useApp } from "../store";
import { Button } from "./Button";

type Step = "splash" | "welcome" | "checks" | "features" | "setup" | "nexus";
type Mode = "build" | "mo2" | "existing";

const API_KEYS_URL = "https://next.nexusmods.com/settings/api-keys";
const ORDERED_STEPS: Step[] = ["checks", "features", "setup", "nexus"];

interface OnboardingProps {
  /** True when re-opened from Settings (can be dismissed without finishing). */
  canClose: boolean;
  onFinish: (startBuildInstall: boolean) => void;
  onClose?: () => void;
}

export function Onboarding({ canClose, onFinish, onClose }: OnboardingProps) {
  const {
    settings,
    status,
    build,
    nexus,
    progress,
    saveSettings,
    switchInstance,
    startMo2Setup,
    refreshStatus,
    refreshBuild,
    refreshNexus,
  } = useApp();

  const [step, setStep] = useState<Step>("splash");
  const [paths, setPaths] = useState<DefaultPaths | null>(null);
  const [detectedGames, setDetectedGames] = useState<GameInstall[] | null>(null);
  const [checksLoading, setChecksLoading] = useState(true);

  const [mode, setMode] = useState<Mode | null>(null);
  const [buildDir, setBuildDir] = useState("");
  const [mo2Dir, setMo2Dir] = useState("");
  const [existingDir, setExistingDir] = useState("");
  const [beta, setBeta] = useState(settings?.beta ?? false);
  const [autoInstallBuild, setAutoInstallBuild] = useState(true);
  const [freeBytes, setFreeBytes] = useState<number | null>(null);
  const [setupBusy, setSetupBusy] = useState(false);
  const [mo2Waiting, setMo2Waiting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [willInstallBuild, setWillInstallBuild] = useState(false);

  const [nexusMode, setNexusMode] = useState<"pick" | "key" | "sso">("pick");
  const [apiKey, setApiKey] = useState("");
  const [nexusBusy, setNexusBusy] = useState(false);

  const prevProgress = useRef(progress);
  const win = isTauri() ? getCurrentWindow() : null;

  // Splash → Welcome → Checks pacing (skippable by click or keyboard).
  useEffect(() => {
    if (step === "splash") {
      const t = setTimeout(() => setStep("welcome"), 1350);
      return () => clearTimeout(t);
    }
    if (step === "welcome") {
      const t = setTimeout(() => setStep("checks"), 1550);
      return () => clearTimeout(t);
    }
  }, [step]);

  useEffect(() => {
    if (step !== "splash" && step !== "welcome") return;
    const skip = (e: KeyboardEvent) => {
      if (e.key === "Enter" || e.key === " " || e.key === "Escape") setStep("checks");
    };
    window.addEventListener("keydown", skip);
    return () => window.removeEventListener("keydown", skip);
  }, [step]);

  // Run environment checks in parallel on mount.
  useEffect(() => {
    let alive = true;
    setChecksLoading(true);
    Promise.all([
      api.defaultPaths().catch(() => null),
      api.detectGames().catch(() => [] as GameInstall[]),
      refreshStatus(),
      refreshBuild(),
      refreshNexus(),
    ]).then(([defPaths, games]) => {
      if (!alive) return;
      if (defPaths) {
        setPaths(defPaths);
        const existingBuild = useApp.getState().settings?.instances.find((i) => i.build);
        setBuildDir(existingBuild?.dir ?? defPaths.buildDir);
        setMo2Dir(defPaths.mo2Dir);
      }
      setDetectedGames(games);
      setChecksLoading(false);
    });
    return () => {
      alive = false;
    };
  }, [refreshBuild, refreshNexus, refreshStatus]);

  useEffect(() => {
    if (settings) setBeta(settings.beta);
  }, [settings?.beta]);

  // Watch MO2 download completion when triggered from Step 4.
  useEffect(() => {
    if (mo2Waiting && prevProgress.current && !progress) {
      setMo2Waiting(false);
      const err = useApp.getState().error;
      if (err) {
        setLocalError(err);
      } else {
        setWillInstallBuild(false);
        setStep("nexus");
      }
    }
    prevProgress.current = progress;
  }, [mo2Waiting, progress]);

  // Refresh free disk space whenever the active target folder changes.
  const activeDir = mode === "build" ? buildDir : mode === "mo2" ? mo2Dir : mode === "existing" ? existingDir : "";
  useEffect(() => {
    if (!activeDir.trim()) {
      setFreeBytes(null);
      return;
    }
    let alive = true;
    const t = setTimeout(() => {
      void api.diskFree(activeDir.trim()).then((bytes) => {
        if (alive) setFreeBytes(bytes);
      });
    }, 180);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [activeDir]);

  const pickGameFolder = async () => {
    setLocalError(null);
    const picked = await api.pickFolder(settings?.gameDir ?? undefined);
    if (!picked || !settings) return;
    const ok = await saveSettings({ ...settings, gameDir: picked });
    if (!ok) {
      setLocalError(useApp.getState().error);
    }
  };

  const pickTargetFolder = async (current: string, setter: (v: string) => void) => {
    setLocalError(null);
    const picked = await api.pickFolder(current || undefined);
    if (picked) setter(picked);
  };

  const confirmSetup = async () => {
    if (!mode) return;
    setLocalError(null);
    setSetupBusy(true);
    try {
      if (mode === "build") {
        if (settings && settings.beta !== beta) {
          await saveSettings({ ...settings, beta });
        }
        const ok = await switchInstance(() => api.instanceAddBuild(buildDir.trim() || null));
        if (!ok) {
          setLocalError(useApp.getState().error);
          return;
        }
        const fresh = useApp.getState().status;
        setWillInstallBuild(autoInstallBuild && !fresh?.installedVersion);
        setStep("nexus");
      } else if (mode === "mo2") {
        setMo2Waiting(true);
        await startMo2Setup(mo2Dir.trim() || null);
        if (!useApp.getState().progress) {
          setMo2Waiting(false);
          const err = useApp.getState().error;
          if (err) setLocalError(err);
        }
      } else if (mode === "existing") {
        const ok = await switchInstance(() => api.instanceAdd(existingDir.trim()));
        if (!ok) {
          setLocalError(useApp.getState().error);
          return;
        }
        setWillInstallBuild(false);
        setStep("nexus");
      }
    } finally {
      setSetupBusy(false);
    }
  };

  const startNexusSso = async () => {
    setLocalError(null);
    setNexusMode("sso");
    setNexusBusy(true);
    try {
      const next = await api.nexusSsoLogin();
      useApp.setState({ nexus: next });
      await refreshNexus();
      setNexusMode("pick");
    } catch (e) {
      setLocalError(String(e));
      setNexusMode("pick");
    } finally {
      setNexusBusy(false);
    }
  };

  const cancelNexusSso = async () => {
    await api.nexusSsoCancel().catch(() => {});
    setNexusMode("pick");
    setNexusBusy(false);
  };

  const submitNexusKey = async () => {
    if (!apiKey.trim()) return;
    setLocalError(null);
    setNexusBusy(true);
    try {
      const next = await api.nexusSetKey(apiKey.trim());
      useApp.setState({ nexus: next });
      setApiKey("");
      await refreshNexus();
      setNexusMode("pick");
    } catch (e) {
      setLocalError(String(e));
    } finally {
      setNexusBusy(false);
    }
  };

  const toggleNxm = async (enable: boolean) => {
    if (!nexus) return;
    setLocalError(null);
    try {
      const handler = enable ? await api.nxmRegister() : await api.nxmUnregister();
      useApp.setState({ nexus: { ...nexus, handler } });
    } catch (e) {
      setLocalError(String(e));
    }
  };

  const stepIndex = ORDERED_STEPS.indexOf(step);
  const needSpace = mode === "build" && build ? Math.max(0, build.downloadSize - build.downloaded) : 0;
  const lowSpace = freeBytes !== null && needSpace > 0 && freeBytes < needSpace;
  const currentInstance = activeInstance(settings);

  return (
    <div className="relative flex h-full w-full flex-col overflow-hidden text-fg select-none">
      {/* Frameless window drag bar + minimal controls */}
      <div data-tauri-drag-region className="relative z-20 flex h-14 shrink-0 items-center justify-between pr-2 pl-6">
        <div data-tauri-drag-region className="flex items-center gap-4">
          {stepIndex >= 0 && (
            <>
              <img src={logo} alt="LYNO//HARDWIRED" draggable={false} className="pointer-events-none h-5 w-auto" />
              <div className="flex items-center gap-1.5 rounded-full bg-surface px-3 py-1 font-mono text-[11px] text-muted tabular-nums">
                {ORDERED_STEPS.map((s, i) => (
                  <span
                    key={s}
                    className={`h-1.5 rounded-full transition-all ${
                      i === stepIndex ? "w-4 bg-neon" : i < stepIndex ? "w-1.5 bg-ok" : "w-1.5 bg-line"
                    }`}
                  />
                ))}
                <span className="ml-1.5">
                  {stepIndex + 1}/{ORDERED_STEPS.length}
                </span>
              </div>
            </>
          )}
        </div>
        <div className="flex items-center gap-1">
          {canClose && onClose && (
            <Button variant="ghost" className="mr-1 h-8 text-[13px]" onClick={onClose}>
              Закрыть мастер
            </Button>
          )}
          <WinControl label="Свернуть" onClick={() => win?.minimize()}>
            <Minus size={14} />
          </WinControl>
          <WinControl label="Развернуть" onClick={() => win?.toggleMaximize()}>
            <Square size={11} />
          </WinControl>
          <WinControl label="Закрыть" danger onClick={() => win?.close()}>
            <X size={15} />
          </WinControl>
        </div>
      </div>

      {/* Main centered stage */}
      <div className="relative z-10 flex min-h-0 flex-1 items-center justify-center overflow-y-auto px-8 pb-10">
        {step === "splash" && (
          <button
            type="button"
            onClick={() => setStep("checks")}
            className="onboarding-fade flex flex-col items-center gap-4 outline-none"
          >
            <img src={logo} alt="LYNO//HARDWIRED" draggable={false} className="h-9 w-auto" />
            <span className="font-mono text-xs text-muted">Cyberpunk 2077 · Mod Organizer 2</span>
          </button>
        )}

        {step === "welcome" && (
          <button
            type="button"
            onClick={() => setStep("checks")}
            className="onboarding-fade flex flex-col items-center gap-3 text-center outline-none"
          >
            <h1 className="flex items-center gap-2 text-3xl font-semibold tracking-tight text-fg">
              <img src={slashes} alt="" draggable={false} className="h-[0.72em] w-auto shrink-0" />
              Добро пожаловать
            </h1>
            <p className="text-sm text-muted">Настроим игру, папку установки и окружение за пару шагов</p>
          </button>
        )}

        {step === "checks" && (
          <div key="checks" className="onboarding-step w-full max-w-[820px] space-y-5">
            <StepHeading sub="Автоматическая проверка игры, связи с GitHub и интеграции Nexus">
              Проверяем окружение, <span className="text-muted">игру и доступ к сборке</span>
            </StepHeading>

            <div className="grid grid-cols-3 gap-3">
              <CheckCard
                icon={<Gamepad2 size={16} />}
                title="Cyberpunk 2077"
                state={checksLoading ? "checking" : status?.gameFound ? "ready" : "warn"}
                statusText={
                  checksLoading
                    ? "Поиск игры…"
                    : status?.gameFound
                      ? status.gamePatch
                        ? `Патч ${status.gamePatch}`
                        : "Найдена"
                      : "Не найдена"
                }
                detail={
                  status?.gameDir ??
                  (detectedGames && detectedGames.length > 0 ? detectedGames[0].path : "Укажите папку с Cyberpunk2077.exe")
                }
                action={
                  <Button className="mt-3 h-8 px-3 text-[12px]" onClick={() => void pickGameFolder()}>
                    <FolderOpen size={13} />
                    {status?.gameFound ? "Изменить папку" : "Указать папку"}
                  </Button>
                }
              />

              <CheckCard
                icon={<Layers size={16} />}
                title="Сборка LYNO"
                state={checksLoading ? "checking" : build?.online ? "ready" : "muted"}
                statusText={
                  checksLoading
                    ? "Проверка GitHub…"
                    : build?.online
                      ? `Версия ${build.latestVersion}`
                      : currentInstance && !currentInstance.build
                        ? "Свой профиль MO2"
                        : "Доступна на GitHub"
                }
                detail={
                  build?.online
                    ? `Патч ${build.gameVersion} · ${formatBytes(build.downloadSize)}`
                    : "Можно выбрать сборку или чистый MO2 далее"
                }
              />

              <CheckCard
                icon={<Link2 size={16} />}
                title="Ссылки nxm://"
                state={checksLoading ? "checking" : nexus?.handler.ours ? "ready" : "muted"}
                statusText={
                  checksLoading
                    ? "Проверка…"
                    : !nexus?.handler.supported
                      ? "Только Windows"
                      : nexus.handler.ours
                        ? "Открывает лаунчер"
                        : "Не привязаны"
                }
                detail={
                  nexus?.handler.supported && !nexus.handler.ours
                    ? nexus.handler.other
                      ? `Сейчас: ${nexus.handler.other}`
                      : "Настраивается на последнем шаге"
                    : "Кнопка «Mod Manager Download»"
                }
              />
            </div>

            <div className="panel flex items-center justify-between gap-4 px-5 py-4">
              <div className="flex min-w-0 items-center gap-3.5">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-control bg-raised text-muted">
                  <Globe size={16} />
                </span>
                <div className="min-w-0">
                  <div className="text-sm font-medium text-fg">Nexus Mods</div>
                  <div className="truncate text-[13px] text-muted">
                    {checksLoading
                      ? "Проверка аккаунта…"
                      : nexus?.account
                        ? `${nexus.account.name} · ${nexus.account.premium ? "Premium" : "бесплатный"}`
                        : "Не подключён — можно подключить позже для скачивания модов"}
                  </div>
                </div>
              </div>
              <StatusBadge state={checksLoading ? "checking" : nexus?.account ? "ready" : "muted"} />
            </div>

            {localError && <ErrorBanner message={localError} onDismiss={() => setLocalError(null)} />}

            <StepFooter
              rightLabel="Продолжить"
              onRight={() => {
                setLocalError(null);
                setStep("features");
              }}
            />
          </div>
        )}

        {step === "features" && (
          <div key="features" className="onboarding-step w-full max-w-[840px] space-y-5">
            <div className="flex items-end justify-between gap-8">
              <StepHeading sub="Оболочка над портативным Mod Organizer 2 для Cyberpunk 2077">
                Как устроен LYNO//HARDWIRED
              </StepHeading>
              <p className="max-w-xs text-right text-[13px] leading-relaxed text-muted">
                Сборка и ваши моды живут раздельно: обновления никогда не затирают личные моды и сохранения.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <FeatureCard caption="Сборка и обновления в один клик — докачиваются только изменённые файлы.">
                <div className="w-full max-w-[290px] space-y-2.5 rounded-xl bg-bg/85 p-3.5">
                  <div className="flex items-center justify-between text-[12px]">
                    <span className="font-mono text-fg">LYNO//HARDWIRED</span>
                    <span className="rounded-full bg-accent/15 px-2 py-0.5 font-mono text-[10px] text-accent">v1.2 → v1.3</span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-raised">
                    <div className="h-full w-2/3 rounded-full bg-neon" />
                  </div>
                  <div className="flex justify-between font-mono text-[11px] text-muted">
                    <span>4 изменения</span>
                    <span>1,4 ГБ</span>
                  </div>
                </div>
              </FeatureCard>

              <FeatureCard caption="Ваши моды под защитой в секции LYNO USER MODS — обновления их не трогают.">
                <div className="w-full max-w-[290px] space-y-1.5 rounded-xl bg-bg/85 p-3">
                  <div className="flex items-center justify-between px-2 py-1 text-[12px] text-muted">
                    <span>RED4ext · Core</span>
                    <span className="size-2 rounded-full bg-ok" />
                  </div>
                  <div className="rounded-lg bg-neon/10 px-2.5 py-1 font-mono text-[10px] tracking-wider text-neon">
                    LYNO USER MODS
                  </div>
                  <div className="flex items-center justify-between px-2 py-1 text-[12px] text-fg">
                    <span>My Custom Weather</span>
                    <span className="size-2 rounded-full bg-ok" />
                  </div>
                </div>
              </FeatureCard>

              <FeatureCard caption="Поддержка Nexus Mods, установщиков FOMOD и перетаскивания архивов.">
                <div className="w-full max-w-[290px] space-y-2 rounded-xl bg-bg/85 p-3">
                  <div className="flex items-center gap-2 text-[12px]">
                    <Download size={13} className="text-neon" />
                    <span className="truncate text-fg">Nova LUT 2.3.zip</span>
                    <span className="ml-auto rounded-full bg-raised px-2 py-0.5 font-mono text-[10px] text-muted">FOMOD</span>
                  </div>
                  <div className="flex items-center gap-2 text-[12px] text-muted">
                    <Check size={13} className="text-ok" />
                    <span className="truncate">Immersive Rippers</span>
                    <span className="ml-auto font-mono text-[11px] text-ok">Готово</span>
                  </div>
                </div>
              </FeatureCard>

              <FeatureCard caption="Разбор логов после вылетов, проверка целостности и профиль Coop.">
                <div className="w-full max-w-[290px] space-y-2 rounded-xl bg-bg/85 p-3">
                  <div className="flex items-center gap-2 text-[12px]">
                    <Stethoscope size={13} className="text-ok" />
                    <span className="text-fg">redscript · RED4ext · CET</span>
                    <span className="ml-auto font-mono text-[11px] text-ok">OK</span>
                  </div>
                  <div className="flex items-center gap-2 text-[12px] text-muted">
                    <ShieldCheck size={13} className="text-accent" />
                    <span>Профиль Coop</span>
                    <span className="ml-auto rounded-full bg-raised px-2 py-0.5 font-mono text-[10px] text-fg">Готов</span>
                  </div>
                </div>
              </FeatureCard>
            </div>

            <StepFooter
              leftLabel="Назад"
              onLeft={() => setStep("checks")}
              rightLabel="Продолжить"
              onRight={() => setStep("setup")}
            />
          </div>
        )}

        {step === "setup" && (
          <div key="setup" className="onboarding-step w-full max-w-[820px] space-y-5">
            <StepHeading
              sub={
                mo2Waiting
                  ? "Скачивание и распаковка портативного Mod Organizer 2"
                  : "Выберите, как использовать лаунчер, и укажите папку установки"
              }
            >
              {mo2Waiting ? "Устанавливаем Mod Organizer 2" : "Режим работы и путь установки"}
            </StepHeading>

            {mo2Waiting ? (
              <div className="grid grid-cols-3 gap-3">
                <div className="panel flex min-h-[156px] flex-col justify-between p-5">
                  <span className="flex size-9 items-center justify-center rounded-control bg-raised text-neon">
                    <Loader2 size={17} className="animate-spin" />
                  </span>
                  <div>
                    <div className="text-sm font-medium text-fg">{progress?.step?.label ?? "Подготовка…"}</div>
                    {progress?.bytes && progress.bytes.total > 0 && (
                      <div className="mt-2 space-y-1.5">
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-raised">
                          <div
                            className="h-full rounded-full bg-neon transition-all"
                            style={{ width: `${Math.min(100, (progress.bytes.done / progress.bytes.total) * 100)}%` }}
                          />
                        </div>
                        <div className="font-mono text-[11px] text-muted">
                          {formatBytes(progress.bytes.done)} / {formatBytes(progress.bytes.total)}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
                <div className="panel flex min-h-[156px] flex-col justify-between p-5">
                  <span className="flex size-9 items-center justify-center rounded-control bg-raised text-muted">
                    <HardDrive size={17} />
                  </span>
                  <div>
                    <div className="text-[12px] text-muted">Папка установки</div>
                    <div className="mt-1 truncate font-mono text-[12px] text-fg" title={mo2Dir}>
                      {mo2Dir}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void api.cancelUpdate()}
                  className="panel flex min-h-[156px] flex-col justify-between p-5 text-left transition-colors hover:bg-raised/60"
                >
                  <span className="flex size-9 items-center justify-center rounded-control bg-raised text-muted">
                    <X size={17} />
                  </span>
                  <span className="text-sm font-medium text-fg">Отменить</span>
                </button>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-3 gap-3">
                  <ModeCard
                    active={mode === "build"}
                    icon={<Layers size={17} />}
                    title="Сборка LYNO//HARDWIRED"
                    subtitle="Готовая сборка модов со своим MO2"
                    badge="Рекомендуем"
                    onClick={() => {
                      setLocalError(null);
                      setMode("build");
                    }}
                  />
                  <ModeCard
                    active={mode === "mo2"}
                    icon={<Download size={17} />}
                    title="Чистый Mod Organizer 2"
                    subtitle="Официальный портативный MO2 с GitHub"
                    onClick={() => {
                      setLocalError(null);
                      setMode("mo2");
                    }}
                  />
                  <ModeCard
                    active={mode === "existing"}
                    icon={<FolderInput size={17} />}
                    title="Свой Mod Organizer 2"
                    subtitle="Подключить уже настроенную папку"
                    onClick={() => {
                      setLocalError(null);
                      setMode("existing");
                    }}
                  />
                </div>

                {mode && (
                  <div className="onboarding-step panel p-5">
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <div className="text-sm font-medium text-fg">
                          {mode === "build"
                            ? "Папка установки сборки"
                            : mode === "mo2"
                              ? "Папка установки Mod Organizer 2"
                              : "Папка существующего Mod Organizer 2"}
                        </div>
                        <div className="mt-0.5 text-[13px] text-muted">
                          {mode === "build"
                            ? "Сюда распакуются MO2 и все моды сборки. Лучше выбрать быстрый SSD с запасом места."
                            : mode === "mo2"
                              ? "Лаунчер скачает последнюю версию MO2 и сразу настроит её на Cyberpunk 2077."
                              : "Укажите папку портативного MO2 для Cyberpunk 2077, где лежат ModOrganizer.exe и portable.txt."}
                        </div>
                      </div>
                      {mode !== "existing" && paths && (
                        <button
                          type="button"
                          onClick={() => (mode === "build" ? setBuildDir(paths.buildDir) : setMo2Dir(paths.mo2Dir))}
                          className="shrink-0 text-[12px] text-muted underline-offset-2 hover:text-fg hover:underline"
                        >
                          По умолчанию
                        </button>
                      )}
                    </div>

                    <div className="mt-3 flex gap-2">
                      <input
                        value={activeDir}
                        spellCheck={false}
                        placeholder={mode === "existing" ? "D:\\Modding\\MO2" : "D:\\Modding\\LYNO-HARDWIRED"}
                        onChange={(e) => {
                          setLocalError(null);
                          if (mode === "build") setBuildDir(e.target.value);
                          else if (mode === "mo2") setMo2Dir(e.target.value);
                          else setExistingDir(e.target.value);
                        }}
                        className="h-9 min-w-0 flex-1 rounded-control border border-input bg-input/32 px-3 font-mono text-[13px] text-fg outline-none focus:border-neon/64 focus:ring-2 focus:ring-neon/16"
                      />
                      <Button
                        type="button"
                        onClick={() =>
                          void pickTargetFolder(activeDir, mode === "build" ? setBuildDir : mode === "mo2" ? setMo2Dir : setExistingDir)
                        }
                      >
                        <FolderOpen size={15} />
                        Обзор…
                      </Button>
                    </div>

                    <div className="mt-3.5 flex flex-wrap items-center justify-between gap-4 text-[12px]">
                      <div>
                        {freeBytes !== null && (
                          <span className={`inline-flex items-center gap-1.5 font-mono ${lowSpace ? "text-bad" : "text-muted"}`}>
                            {lowSpace ? <AlertTriangle size={13} /> : <HardDrive size={13} />}
                            Свободно на диске: {formatBytes(freeBytes)}
                            {needSpace > 0 && ` (нужно ~${formatBytes(needSpace)})`}
                          </span>
                        )}
                      </div>

                      {mode === "build" && (
                        <div className="flex flex-wrap items-center gap-4">
                          <div className="flex items-center gap-1.5">
                            <span className="text-muted">Канал:</span>
                            {([false, true] as const).map((isBeta) => (
                              <button
                                key={String(isBeta)}
                                type="button"
                                onClick={() => setBeta(isBeta)}
                                className={`h-7 rounded-md px-3 text-[12px] transition-colors ${
                                  beta === isBeta
                                    ? "bg-raised text-fg ring-1 ring-input"
                                    : "text-muted hover:bg-raised hover:text-fg"
                                }`}
                              >
                                {isBeta ? "Бета" : "Релиз"}
                              </button>
                            ))}
                          </div>
                          <label className="flex cursor-pointer items-center gap-2 text-muted hover:text-fg">
                            <input
                              type="checkbox"
                              checked={autoInstallBuild}
                              onChange={(e) => setAutoInstallBuild(e.target.checked)}
                              className="accent-neon"
                            />
                            Сразу начать загрузку после мастера
                          </label>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {localError && <ErrorBanner message={localError} onDismiss={() => setLocalError(null)} />}

                <StepFooter
                  leftLabel="Назад"
                  onLeft={() => {
                    setLocalError(null);
                    setStep("features");
                  }}
                  rightLabel={
                    setupBusy
                      ? "Применяем…"
                      : mode === "build"
                        ? "Выбрать сборку"
                        : mode === "mo2"
                          ? "Скачать и настроить MO2"
                          : mode === "existing"
                            ? "Подключить MO2"
                            : "Выберите вариант"
                  }
                  rightPrimary={!!mode}
                  rightDisabled={!mode || setupBusy || (mode === "existing" && !existingDir.trim())}
                  onRight={() => void confirmSetup()}
                />
              </>
            )}
          </div>
        )}

        {step === "nexus" && (
          <div key="nexus" className="onboarding-step w-full max-w-[820px] space-y-5">
            <StepHeading
              sub={
                nexusMode === "sso"
                  ? "Подтвердите доступ в открывшейся вкладке браузера"
                  : "Необязательный шаг — можно подключить позже в настройках"
              }
            >
              {nexus?.account
                ? `Аккаунт ${nexus.account.name} подключён`
                : nexusMode === "sso"
                  ? "Ожидаем вход через браузер"
                  : "Подключите Nexus Mods"}
            </StepHeading>

            {nexus?.account ? (
              <div className="panel flex items-center gap-4 p-5">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-control bg-ok/15 text-ok">
                  <Check size={18} />
                </span>
                <div>
                  <div className="flex items-center gap-2 text-sm font-medium text-fg">
                    {nexus.account.name}
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] ${
                        nexus.account.premium ? "bg-accent/15 text-accent" : "bg-raised text-muted"
                      }`}
                    >
                      {nexus.account.premium ? "Premium" : "бесплатный"}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[13px] text-muted">
                    {nexus.account.premium
                      ? "Моды и обновления будут скачиваться прямо из лаунчера."
                      : "Моды с Nexus можно устанавливать кнопкой «Mod Manager Download» на сайте."}
                  </div>
                </div>
              </div>
            ) : nexusMode === "sso" ? (
              <div className="grid grid-cols-3 gap-3">
                <div className="panel flex min-h-[156px] flex-col justify-between p-5">
                  <span className="flex size-9 items-center justify-center rounded-control bg-raised text-neon">
                    <Loader2 size={17} className="animate-spin" />
                  </span>
                  <span className="text-[13px] text-muted">Ожидание браузера…</span>
                </div>
                <button
                  type="button"
                  onClick={() => void startNexusSso()}
                  className="panel flex min-h-[156px] flex-col justify-between p-5 text-left transition-colors hover:bg-raised/60"
                >
                  <span className="flex size-9 items-center justify-center rounded-control bg-raised text-muted">
                    <ExternalLink size={17} />
                  </span>
                  <span className="text-sm font-medium text-fg">Открыть снова</span>
                </button>
                <button
                  type="button"
                  onClick={() => void cancelNexusSso()}
                  className="panel flex min-h-[156px] flex-col justify-between p-5 text-left transition-colors hover:bg-raised/60"
                >
                  <span className="flex size-9 items-center justify-center rounded-control bg-raised text-muted">
                    <X size={17} />
                  </span>
                  <span className="text-sm font-medium text-fg">Отмена</span>
                </button>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-3 gap-3">
                  {nexus?.sso ? (
                    <ModeCard
                      active={false}
                      icon={<Globe size={17} />}
                      title="Войти через сайт Nexus"
                      subtitle="Откроется браузер для подтверждения"
                      onClick={() => void startNexusSso()}
                    />
                  ) : (
                    <ModeCard
                      active={false}
                      icon={<ExternalLink size={17} />}
                      title="Получить API-ключ"
                      subtitle="Открыть настройки Nexus Mods в браузере"
                      onClick={() => void api.openUrl(API_KEYS_URL)}
                    />
                  )}
                  <ModeCard
                    active={nexusMode === "key"}
                    icon={<KeyRound size={17} />}
                    title="Ввести API-ключ"
                    subtitle="Personal API Key из настроек Nexus"
                    onClick={() => {
                      setLocalError(null);
                      setNexusMode(nexusMode === "key" ? "pick" : "key");
                    }}
                  />
                  <ModeCard
                    active={false}
                    icon={<ArrowRight size={17} />}
                    title="Пропустить"
                    subtitle="Можно подключить позже в настройках"
                    onClick={() => onFinish(willInstallBuild)}
                  />
                </div>

                {nexusMode === "key" && (
                  <div className="onboarding-step panel p-5">
                    <div className="text-sm font-medium text-fg">Personal API Key</div>
                    <div className="mt-0.5 text-[13px] text-muted">
                      На сайте Nexus: Settings → API Keys → внизу страницы «Personal API Key». Ключ сохраняется в диспетчере учётных данных Windows.
                    </div>
                    <div className="mt-3 flex gap-2">
                      <input
                        type="password"
                        value={apiKey}
                        spellCheck={false}
                        autoComplete="off"
                        placeholder="Вставьте ключ API…"
                        onChange={(e) => setApiKey(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && apiKey.trim() && !nexusBusy) void submitNexusKey();
                        }}
                        className="h-9 min-w-0 flex-1 rounded-control border border-input bg-input/32 px-3 font-mono text-[13px] text-fg outline-none focus:border-neon/64 focus:ring-2 focus:ring-neon/16"
                      />
                      <Button variant="primary" disabled={nexusBusy || !apiKey.trim()} onClick={() => void submitNexusKey()}>
                        {nexusBusy && <Loader2 size={14} className="animate-spin" />}
                        Войти
                      </Button>
                    </div>
                  </div>
                )}
              </>
            )}

            {nexus?.handler.supported && (
              <div className="panel flex items-center justify-between gap-4 px-5 py-4">
                <div className="flex items-center gap-3.5">
                  <span
                    className={`flex size-9 shrink-0 items-center justify-center rounded-control ${
                      nexus.handler.ours ? "bg-ok/15 text-ok" : "bg-raised text-muted"
                    }`}
                  >
                    <Link2 size={16} />
                  </span>
                  <div>
                    <div className="text-sm font-medium text-fg">Перехватывать ссылки nxm://</div>
                    <div className="text-[13px] text-muted">
                      {nexus.handler.ours
                        ? "Ссылки «Mod Manager Download» уже открываются в этом лаунчере."
                        : nexus.handler.other
                          ? `Сейчас открывает ${nexus.handler.other}. Можно вернуть обратно в настройках.`
                          : "Позволяет ставить моды прямо по кнопке «Mod Manager Download» на Nexus."}
                    </div>
                  </div>
                </div>
                <Button
                  variant={nexus.handler.ours ? "secondary" : "primary"}
                  className="h-8 shrink-0 px-3.5 text-[13px]"
                  onClick={() => void toggleNxm(!nexus.handler.ours)}
                >
                  {nexus.handler.ours ? "Включено" : "Включить"}
                </Button>
              </div>
            )}

            {localError && <ErrorBanner message={localError} onDismiss={() => setLocalError(null)} />}

            <StepFooter
              leftLabel="Назад"
              onLeft={() => {
                setLocalError(null);
                setStep("setup");
              }}
              rightLabel={willInstallBuild ? "Начать установку сборки" : "Открыть лаунчер"}
              rightPrimary
              onRight={() => onFinish(willInstallBuild)}
            />
          </div>
        )}
      </div>
    </div>
  );
}

function StepHeading({ children, sub }: { children: ReactNode; sub?: string }) {
  return (
    <div>
      <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
        <img src={slashes} alt="" draggable={false} className="h-[0.75em] w-auto shrink-0" />
        <span>{children}</span>
      </h1>
      {sub && <p className="mt-1.5 text-[13px] text-muted">{sub}</p>}
    </div>
  );
}

function StatusBadge({ state }: { state: "checking" | "ready" | "warn" | "muted" }) {
  if (state === "checking") return <Loader2 size={15} className="animate-spin text-muted" />;
  if (state === "ready") {
    return (
      <span className="flex size-6 items-center justify-center rounded-md bg-ok/15 text-ok">
        <Check size={13} />
      </span>
    );
  }
  if (state === "warn") {
    return (
      <span className="flex size-6 items-center justify-center rounded-md bg-warn/15 text-warn">
        <AlertTriangle size={13} />
      </span>
    );
  }
  return <span className="size-2 rounded-full bg-faint" />;
}

function CheckCard(props: {
  icon: ReactNode;
  title: string;
  state: "checking" | "ready" | "warn" | "muted";
  statusText: string;
  detail: string;
  action?: ReactNode;
}) {
  return (
    <div className="panel flex min-h-[168px] flex-col justify-between p-5">
      <div className="flex items-center justify-between">
        <span className="flex size-9 items-center justify-center rounded-control bg-raised text-muted">{props.icon}</span>
        <StatusBadge state={props.state} />
      </div>
      <div className="mt-5 min-w-0">
        <div className="text-sm font-medium text-fg">{props.title}</div>
        <div
          className={`mt-0.5 text-[13px] ${
            props.state === "ready" ? "text-ok" : props.state === "warn" ? "text-warn" : "text-muted"
          }`}
        >
          {props.statusText}
        </div>
        <div className="mt-1 truncate font-mono text-[11px] text-faint" title={props.detail}>
          {props.detail}
        </div>
        {props.action}
      </div>
    </div>
  );
}

function FeatureCard(props: { caption: string; children: ReactNode }) {
  return (
    <div className="panel flex min-h-[200px] flex-col justify-between p-5">
      <div className="flex flex-1 items-center justify-center py-2">{props.children}</div>
      <p className="mt-4 text-[13px] leading-snug text-fg/90">{props.caption}</p>
    </div>
  );
}

function ModeCard(props: {
  active: boolean;
  icon: ReactNode;
  title: string;
  subtitle: string;
  badge?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={props.onClick}
      className={`panel group flex min-h-[164px] flex-col justify-between p-5 text-left transition-colors ${
        props.active ? "ring-1 ring-neon" : "hover:bg-raised/60"
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <span
          className={`flex size-9 items-center justify-center rounded-control transition-colors ${
            props.active ? "bg-neon/15 text-neon" : "bg-raised text-muted group-hover:text-fg"
          }`}
        >
          {props.icon}
        </span>
        {props.badge && (
          <span className="rounded-full bg-accent/15 px-2.5 py-0.5 text-[11px] font-medium text-accent">{props.badge}</span>
        )}
      </div>
      <div className="mt-6">
        <div className="text-sm font-medium text-fg">{props.title}</div>
        <div className="mt-1 text-[12px] leading-snug text-muted">{props.subtitle}</div>
      </div>
    </button>
  );
}

function StepFooter(props: {
  leftLabel?: string;
  onLeft?: () => void;
  rightLabel: string;
  onRight: () => void;
  rightDisabled?: boolean;
  rightPrimary?: boolean;
}) {
  return (
    <div className="flex items-center justify-between pt-2">
      <div>
        {props.leftLabel && props.onLeft && (
          <Button variant="ghost" onClick={props.onLeft}>
            <ArrowLeft size={15} />
            {props.leftLabel}
          </Button>
        )}
      </div>
      <Button
        variant={props.rightPrimary ? "primary" : "secondary"}
        size="lg"
        disabled={props.rightDisabled}
        onClick={props.onRight}
      >
        {props.rightLabel}
        <ArrowRight size={16} />
      </Button>
    </div>
  );
}

function ErrorBanner({ message, onDismiss }: { message: string; onDismiss: () => void }) {
  return (
    <div role="alert" className="flex items-start gap-3 rounded-2xl bg-raised px-4 py-3 text-[13px] text-bad">
      <AlertTriangle size={15} className="mt-0.5 shrink-0" />
      <span className="flex-1">{message}</span>
      <button type="button" onClick={onDismiss} aria-label="Закрыть" className="text-muted hover:text-fg">
        <X size={14} />
      </button>
    </div>
  );
}

function WinControl(props: { label: string; danger?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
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
