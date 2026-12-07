import { useEffect } from "react";
import { AsciiMatrixSurface } from "./components/ui";
import { ThemeSync } from "./app/ThemeSync";
import { Titlebar } from "./app/Titlebar";
import { useGlobalShortcuts } from "./app/useGlobalShortcuts";
import { useZetaStore } from "./core/store/useZetaStore";
import { ChatWorkspace } from "./features/chat/ChatWorkspace";
import { CommandPalette } from "./features/command-palette/CommandPalette";
import { ComponentGallery } from "./features/gallery/ComponentGallery";
import { RightInspector } from "./features/inspector/RightInspector";
import { AddProjectModal } from "./features/projects/AddProjectModal";
import { SettingsView } from "./features/settings/SettingsView";
import { Sidebar } from "./features/sidebar/Sidebar";

export function App() {
  const init = useZetaStore((s) => s.init);
  const activeView = useZetaStore((s) => s.activeView);
  const inspectorOpen = useZetaStore((s) => s.inspectorOpen);
  const inspectorExpanded = useZetaStore((s) => s.inspectorExpanded);
  const toastMessage = useZetaStore((s) => s.toastMessage);

  useGlobalShortcuts();

  useEffect(() => {
    void init();
  }, [init]);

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

  return (
    <div className="flex flex-col h-full w-full overflow-hidden bg-bg text-ink">
      <ThemeSync />

      {/* Unified frameless Zeron-style titlebar */}
      <Titlebar />

      {/* Main workspace body with Zeron's 5px edge inset & 4px pane gaps */}
      <div className="flex flex-1 min-h-0 w-full overflow-hidden p-[5px] pt-0 gap-1">
        {activeView !== "settings" && <Sidebar />}

        <main className="flex flex-1 min-w-0 h-full overflow-hidden gap-1">
          {activeView === "chat" && (
            <>
              {!(inspectorOpen && inspectorExpanded) && <ChatWorkspace />}
              <RightInspector />
            </>
          )}
          {activeView === "settings" && <SettingsView />}
          {activeView === "gallery" && <ComponentGallery />}
        </main>
      </div>

      <CommandPalette />
      <AddProjectModal />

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
