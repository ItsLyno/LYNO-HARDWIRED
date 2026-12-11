import { useEffect } from "react";
import { useAccentTheme } from "./accent";
import { api } from "./api";
import { BackgroundLayer } from "./background";
import { DragGhost } from "./components/DragGhost";
import { FomodWizard } from "./components/FomodWizard";
import { GameRunning } from "./components/GameRunning";
import { InstallDialog } from "./components/InstallDialog";
import { Onboarding } from "./components/onboarding/Onboarding";
import { RootPicker } from "./components/RootPicker";
import { Sidebar } from "./components/Sidebar";
import { Toaster } from "./components/Toaster";
import { Topbar } from "./components/Topbar";
import { Catalog } from "./pages/Catalog";
import { Mods } from "./pages/Mods";
import { Release } from "./pages/Release";
import { Settings } from "./pages/Settings";
import { checkDue, dropSpotAt, primaryAction, useApp, type Page } from "./store";

const STATUS_POLL_MS = 3000;
// How often the launcher asks itself whether a timed update check is due; the interval itself is a setting.
const CHECK_TICK_MS = 10 * 60_000;

function checkIfDue() {
  const { settings, lastCheck, checkUpdates } = useApp.getState();
  if (settings && checkDue(settings.updateCheckHours, lastCheck)) void checkUpdates();
}

const pages: Record<Page, () => React.JSX.Element | null> = {
  mods: Mods,
  catalog: Catalog,
  release: Release,
};

export default function App() {
  const {
    page,
    fomodJob,
    settingsOpen,
    setFomodJob,
    rootJob,
    setRootJob,
    status,
    build,
    progress,
    settings,
    onboardingOpen,
    tourSeen,
    closeOnboarding,
    setPage,
    startUpdate,
  } = useApp();
  // First start without any MO2 instance, a player updating from a launcher before the tour, or re-opened from
  // Settings. A game without an instance shows its own setup in place of the mod list.
  const firstRun = primaryAction(status, build, !!progress, settings) === "setup" && settings?.instances.length === 0;
  const showOnboarding = onboardingOpen || firstRun || (!!settings && !tourSeen);
  const PageView = pages[page];
  useAccentTheme();

  useEffect(() => {
    const {
      refreshStatus,
      refreshBuild,
      checkLauncherUpdate,
      onUpdateEvent,
      onUpdateFinished,
      onVerifyEvent,
      onAuthorEvent,
      refreshNexus,
      onNexusJob,
      refreshDownloads,
      refreshUserMods,
    } = useApp.getState();
    void refreshBuild();
    void checkLauncherUpdate();
    // The launcher may have been started by an nxm link: its download is already queued and shows in the footer.
    void refreshNexus();
    // The interval is a setting: due or not is known once settings are loaded.
    void refreshStatus().then(checkIfDue);
    void refreshDownloads();
    void refreshUserMods();
    void api.nexusLimits().then((l) => l && useApp.setState({ nexusLimits: l }));
    const poll = setInterval(refreshStatus, STATUS_POLL_MS);
    const checks = setInterval(checkIfDue, CHECK_TICK_MS);
    const unlisten = api.onUpdate(onUpdateEvent, (f) => onUpdateFinished(f.ok, f.error));
    const unlistenVerify = api.onVerifyProgress(onVerifyEvent);
    const unlistenAuthor = api.onAuthorEvent(onAuthorEvent);
    const unlistenCovers = api.onCoversChanged(() => void useApp.getState().refreshGames());
    const unlistenNexus = api.onNexus({
      job: onNexusJob,
      check: (p) => useApp.setState({ nexusChecking: p }),
      changed: () => {
        void refreshNexus();
        void refreshStatus();
        void refreshUserMods();
        // The author may have updated a build mod: the mods table shows installed versions.
        void refreshBuild();
      },
      link: () => {},
      limits: (l) => useApp.setState({ nexusLimits: l }),
    });
    // Archives dropped from Explorer, like on MO2's window: where they land in the list is where they go.
    const unlistenDrop = api.onFileDrop({
      over: (at) => useApp.setState({ fileOver: dropSpotAt(at.x, at.y) ?? { after: null, outside: true } }),
      leave: () => useApp.setState({ fileOver: null }),
      drop: (paths, at) => {
        const spot = dropSpotAt(at.x, at.y);
        useApp.setState({ fileOver: null });
        for (const p of paths) void useApp.getState().installArchive(p, spot?.after ?? null);
        if (paths.length > 0) useApp.getState().setPage("mods");
      },
    });
    return () => {
      clearInterval(poll);
      clearInterval(checks);
      void unlisten.then((f) => f());
      void unlistenVerify.then((f) => f());
      void unlistenAuthor.then((f) => f());
      void unlistenNexus.then((f) => f());
      void unlistenCovers.then((f) => f());
      void unlistenDrop.then((f) => f());
    };
  }, []);

  if (showOnboarding) {
    return (
      <Onboarding
        canClose={onboardingOpen && !firstRun && tourSeen}
        onClose={closeOnboarding}
        onFinish={(startBuildInstall) => {
          closeOnboarding();
          setPage("mods");
          if (startBuildInstall) void startUpdate();
        }}
      />
    );
  }

  return (
    <Toaster>
      <div className="flex h-full">
        <Sidebar />
        <div className="relative isolate flex min-w-0 flex-1 flex-col">
          <BackgroundLayer fade className="absolute inset-x-0 top-0 -z-10 h-34 [mask-image:linear-gradient(to_bottom,#000_70%,transparent)]" />
          <Topbar />
          <main className={`relative min-h-0 flex-1 overflow-y-auto ${page === "mods" ? "" : "px-6 pt-5 pb-6"}`}>
            <PageView />
          </main>
        </div>
        {fomodJob !== null && <FomodWizard key={fomodJob} jobId={fomodJob} onClose={() => setFomodJob(null)} />}
        {rootJob !== null && <RootPicker key={rootJob} jobId={rootJob} onClose={() => setRootJob(null)} />}
        {settingsOpen && <Settings />}
        <InstallDialog />
        <GameRunning />
        <DragGhost />
      </div>
    </Toaster>
  );
}
