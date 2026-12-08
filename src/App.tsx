import { lazy, Suspense, useEffect } from "react";
import { AsciiMatrixSurface } from "./components/ui";
import { SelectionActionBar } from "./components/ui/SelectionActionBar";
import { ThemeSync } from "./app/ThemeSync";
import { Titlebar } from "./app/Titlebar";
import { useGlobalShortcuts } from "./app/useGlobalShortcuts";
import { useProviderHealthCheck } from "./app/useProviderHealthCheck";
import { useDeviceStore } from "./core/store/useDeviceStore";
import { useProvidersStore } from "./core/store/useProvidersStore";
import { useSettingsStore } from "./core/store/useSettingsStore";
import { isTauriRuntime } from "./lib/tauri";
import { useZetaStore } from "./core/store/useZetaStore";
import { ChatWorkspace } from "./features/chat/ChatWorkspace";
import { CommandPalette } from "./features/command-palette/CommandPalette";
import { RightInspector } from "./features/inspector/RightInspector";
import { Sidebar } from "./features/sidebar/Sidebar";

const SettingsView = lazy(() =>
  import("./features/settings/SettingsView").then((m) => ({
    default: m.SettingsView,
  })),
);
const ComponentGallery = lazy(() =>
  import("./features/gallery/ComponentGallery").then((m) => ({
    default: m.ComponentGallery,
  })),
);
const FirstRunScreen = lazy(() =>
  import("./features/onboarding/FirstRunScreen").then((m) => ({
    default: m.FirstRunScreen,
  })),
);
const AddProjectModal = lazy(() =>
  import("./features/projects/AddProjectModal").then((m) => ({
    default: m.AddProjectModal,
  })),
);
const LoginSessionModal = lazy(() =>
  import("./features/auth/LoginSessionModal").then((m) => ({
    default: m.LoginSessionModal,
  })),
);

export function App() {
  const init = useZetaStore((s) => s.init);
  const activeView = useZetaStore((s) => s.activeView);
  const inspectorOpen = useZetaStore((s) => s.inspectorOpen);
  const inspectorExpanded = useZetaStore((s) => s.inspectorExpanded);
  const toastMessage = useZetaStore((s) => s.toastMessage);
  const setupCompleted = useSettingsStore((s) => s.setupCompleted);
  // tx() reads the language imperatively, so re-key the tree to re-render every label on switch
  const language = useSettingsStore((s) => s.language);

  useGlobalShortcuts();
  useProviderHealthCheck();

  useEffect(() => {
    void init();
  }, [init]);

  // Provider state is never trusted from storage: re-detect the real CLIs on every launch
  useEffect(() => {
    if (isTauriRuntime()) {
      const providers = useProvidersStore.getState();
      void providers.scanLocalProviders().then(() => providers.refreshIdentities());
    }
    void useDeviceStore.getState().load();
  }, []);

  // Suppress native browser right-click menu ("Inspect", "Reload") for true desktop app feel,
  // while keeping Copy/Paste intact inside inputs, textareas, and active text selections.
  useEffect(() => {
    const onContextMenu = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (window.getSelection()?.toString().trim()) {
        return;
      }
      e.preventDefault();
    };
    window.addEventListener("contextmenu", onContextMenu);
    return () => window.removeEventListener("contextmenu", onContextMenu);
  }, []);

  // First run: show only the onboarding (store init still runs underneath so imports work)
  if (!setupCompleted) {
    return (
      <>
        <ThemeSync />
        <Suspense fallback={<div className="h-full w-full bg-bg" />}>
          <FirstRunScreen />
          <LoginSessionModal />
        </Suspense>
        {toastMessage && (
          <div
            role="status"
            className="fixed bottom-4 right-4 z-50 max-w-sm px-3.5 py-2.5 rounded-xl border border-edge-strong bg-terminal text-xs text-ink shadow-xl"
          >
            {toastMessage}
          </div>
        )}
      </>
    );
  }

  return (
    <div key={language} className="flex flex-col h-full w-full overflow-hidden bg-bg text-ink">
      <ThemeSync />

      {/* Unified frameless Zeron-style titlebar */}
      <Titlebar />

      {/* Main workspace body with Zeron's 5px edge inset & smooth sidepanel spacing */}
      <div className="flex flex-1 min-h-0 w-full overflow-hidden p-[5px] pt-0">
        {activeView !== "settings" && <Sidebar />}

        <main className="flex flex-1 min-w-0 h-full overflow-hidden">
          {activeView === "chat" && (
            <>
              <div
                // The chat fades out faster than the panel grows (and back in only once it has
                // shrunk), so its text is never seen reflowing into a narrow column.
                className={`zc-pane flex flex-1 min-w-0 h-full overflow-hidden transition-opacity ease-out ${
                  inspectorOpen && inspectorExpanded
                    ? "opacity-0 pointer-events-none duration-100"
                    : "opacity-100 duration-200 delay-200"
                }`}
              >
                <ChatWorkspace />
              </div>
              <RightInspector />
            </>
          )}
          {activeView === "settings" && (
            <Suspense fallback={null}>
              <SettingsView />
            </Suspense>
          )}
          {activeView === "gallery" && (
            <Suspense fallback={null}>
              <ComponentGallery />
            </Suspense>
          )}
        </main>
      </div>

      <CommandPalette />
      <SelectionActionBar />
      <Suspense fallback={null}>
        <AddProjectModal />
        <LoginSessionModal />
      </Suspense>

      {/* Lightweight Matrix Toast */}
      {toastMessage && (
        <div
          key={toastMessage}
          role="status"
          className="fixed bottom-4 right-4 z-50 max-w-sm overflow-hidden px-3.5 py-2.5 rounded-xl border border-edge-strong bg-terminal text-xs text-ink shadow-xl animate-[deckReveal_240ms_cubic-bezier(0.22,1,0.36,1)_both]"
        >
          <AsciiMatrixSurface mode="reveal" revealDurationMs={800} opacity={0.24} />
          <div className="relative z-10 flex items-center gap-2">
            <span className="h-1.5 w-1.5 rounded-full bg-accent shrink-0" />
            <span>{toastMessage}</span>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
