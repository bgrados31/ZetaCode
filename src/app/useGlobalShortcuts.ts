import { useEffect } from "react";
import { useZetaStore } from "../core/store/useZetaStore";

/**
 * Keyboard-first navigation:
 * - Ctrl/Cmd + K: Command Palette
 * - Ctrl/Cmd + B: Toggle Sidebar
 * - Ctrl/Cmd + J: Toggle Right Inspector
 * - Ctrl/Cmd + `: Toggle / Focus Integrated Terminal
 * - Ctrl/Cmd + N: New Thread
 */
export function useGlobalShortcuts() {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;

      const key = e.key.toLowerCase();
      const state = useZetaStore.getState();

      if (key === "k") {
        e.preventDefault();
        state.setCommandPaletteOpen(!state.commandPaletteOpen);
      } else if (key === "b") {
        e.preventDefault();
        if (window.innerWidth < 1024) {
          state.setMobileSidebarOpen(!state.mobileSidebarOpen);
        } else {
          state.toggleDesktopSidebar();
        }
      } else if (key === "j") {
        e.preventDefault();
        state.toggleInspector();
      } else if (key === "`" || e.code === "Backquote") {
        e.preventDefault();
        if (state.inspectorOpen && state.inspectorTab === "terminal") {
          state.setInspectorOpen(false);
        } else {
          state.setInspectorTab("terminal");
          state.setInspectorOpen(true);
        }
      } else if (key === "f" && e.shiftKey) {
        e.preventDefault();
        state.setInspectorTab("search");
        state.setInspectorOpen(true);
      } else if (key === "n" && !e.shiftKey) {
        e.preventDefault();
        void state.createThread();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
}
