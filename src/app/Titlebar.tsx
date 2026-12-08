import { useEffect, useState, type MouseEvent } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  AddIcon as Plus,
  ArchiveIcon as Archive,
  ArrowLeftIcon as ArrowLeft,
  ArrowRightIcon as ArrowRight,
  BranchingPathsUpIcon as GitBranch,
  CheckCircleIcon as CheckCircle2,
  CopyIcon as Copy,
  CpuIcon as Cpu,
  PinIcon as Pin,
  SettingsMinimalisticIcon as Settings,
  SidebarMinimalisticIcon as PanelLeft,
  SidebarMinimalisticIcon as PanelRight,
} from "@solar-icons/react/linear";
import {
  AlertCircle,
  Gauge,
  GitFork,
  Maximize2,
  Menu,
  Minimize2,
  Minus,
  MoreHorizontal,
  Power,
  Search,
  Square,
  X,
} from "lucide-react";
import {
  AsciiMatrixSurface,
  AsciiSignalBar,
  ContextMenu,
  ZetaLogo,
  type ContextMenuItem,
} from "../components/ui";
import { useZetaStore } from "../core/store/useZetaStore";
import { cn } from "../lib/cn";
import { useSettingsStore } from "../core/store/useSettingsStore";
import { quitZetaApp } from "../lib/tauri";
import { UpdatesPopover } from "./UpdatesPopover";
import { tx } from "../lib/i18n";

function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

type TitlebarMenu =
  | { kind: "tab"; threadId: string; x: number; y: number }
  | { kind: "more"; x: number; y: number }
  | null;

/**
 * Unified frameless Titlebar with multi-tab thread strip, middle-click/button close,
 * right-click tab action menu, and native Windows window controls.
 */
export function Titlebar() {
  const [isMaximized, setIsMaximized] = useState(false);
  const [menu, setMenu] = useState<TitlebarMenu>(null);

  const activeView = useZetaStore((s) => s.activeView);
  const activeThreadId = useZetaStore((s) => s.activeThreadId);
  const openTabIds = useZetaStore((s) => s.openTabIds);
  const threads = useZetaStore((s) => s.threads);
  const inspectorOpen = useZetaStore((s) => s.inspectorOpen);
  const inspectorExpanded = useZetaStore((s) => s.inspectorExpanded);

  const setMobileSidebarOpen = useZetaStore((s) => s.setMobileSidebarOpen);
  const toggleDesktopSidebar = useZetaStore((s) => s.toggleDesktopSidebar);
  const toggleInspector = useZetaStore((s) => s.toggleInspector);
  const toggleInspectorExpanded = useZetaStore((s) => s.toggleInspectorExpanded);
  const setCommandPaletteOpen = useZetaStore((s) => s.setCommandPaletteOpen);
  const selectThread = useZetaStore((s) => s.selectThread);
  const createThread = useZetaStore((s) => s.createThread);
  const closeTab = useZetaStore((s) => s.closeTab);
  const closeOtherTabs = useZetaStore((s) => s.closeOtherTabs);
  const closeTabsToRight = useZetaStore((s) => s.closeTabsToRight);
  const togglePinThread = useZetaStore((s) => s.togglePinThread);
  const toggleArchiveThread = useZetaStore((s) => s.toggleArchiveThread);
  const forkThread = useZetaStore((s) => s.forkThread);
  const syncThreadGitDiffs = useZetaStore((s) => s.syncThreadGitDiffs);
  const openSettings = useZetaStore((s) => s.openSettings);
  const setActiveView = useZetaStore((s) => s.setActiveView);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    const win = getCurrentWindow();
    let unlisten: (() => void) | undefined;

    void win.isMaximized().then(setIsMaximized).catch(() => {});
    void win
      .onResized(() => {
        void win.isMaximized().then(setIsMaximized).catch(() => {});
      })
      .then((fn) => {
        unlisten = fn;
      })
      .catch(() => {});

    return () => {
      if (unlisten) unlisten();
    };
  }, []);

  const currentTabIdx = activeThreadId ? openTabIds.indexOf(activeThreadId) : -1;
  const canPrev = activeView === "chat" && currentTabIdx > 0;
  const canNext =
    activeView === "chat" &&
    currentTabIdx >= 0 &&
    currentTabIdx < openTabIds.length - 1;

  const goPrev = () => {
    if (activeView !== "chat") {
      setActiveView("chat");
      return;
    }
    if (canPrev) void selectThread(openTabIds[currentTabIdx - 1]);
  };

  const goNext = () => {
    if (canNext) void selectThread(openTabIds[currentTabIdx + 1]);
  };

  const handleMinimize = () => {
    if (isTauriRuntime()) void getCurrentWindow().minimize();
  };

  const handleToggleMaximize = () => {
    if (isTauriRuntime()) void getCurrentWindow().toggleMaximize();
  };

  const handleClose = () => {
    if (!isTauriRuntime()) return;
    // The native CloseRequested handler always hides to tray; honour the user's setting here
    if (useSettingsStore.getState().closeToTray) void getCurrentWindow().close();
    else void quitZetaApp();
  };

  const handleHeaderMouseDown = (e: MouseEvent<HTMLElement>) => {
    if (!isTauriRuntime() || e.button !== 0 || e.detail > 1) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, [role="tab"], input, a')) return;
    void getCurrentWindow().startDragging();
  };

  const buildMenuItems = (): ContextMenuItem[] => {
    if (!menu) return [];

    if (menu.kind === "more") {
      return [
        {
          id: "new-chat",
          label: "New chat tab",
          icon: <Plus className="h-3.5 w-3.5" />,
          shortcut: "Ctrl+N",
          onSelect: () => void createThread(),
        },
        {
          id: "cmd-palette",
          label: "Command palette",
          icon: <Search className="h-3.5 w-3.5" />,
          shortcut: "Ctrl+K",
          onSelect: () => setCommandPaletteOpen(true),
        },
        ...(activeThreadId
          ? [
              {
                id: "fork-active",
                label: "Fork active chat",
                icon: <GitFork className="h-3.5 w-3.5" />,
                onSelect: () => void forkThread(activeThreadId),
              },
            ]
          : []),
        {
          id: "toggle-panel",
          label: inspectorOpen ? "Hide side panel" : "Show side panel",
          icon: <PanelRight className="h-3.5 w-3.5" />,
          shortcut: "Ctrl+J",
          dividerBefore: true,
          onSelect: toggleInspector,
        },
        ...(activeThreadId
          ? [
              {
                id: "sync-git",
                label: "Sync live Git diffs",
                icon: <GitBranch className="h-3.5 w-3.5" />,
                onSelect: () => void syncThreadGitDiffs(activeThreadId),
              },
            ]
          : []),
        {
          id: "open-providers",
          label: "Providers & Accounts",
          icon: <Cpu className="h-3.5 w-3.5" />,
          dividerBefore: true,
          onSelect: () => openSettings("providers"),
        },
        {
          id: "open-settings",
          label: "Settings",
          icon: <Settings className="h-3.5 w-3.5" />,
          onSelect: () => openSettings("general"),
        },
        {
          id: "quit-app",
          label: "Quit ZetaCode",
          icon: <Power className="h-3.5 w-3.5" />,
          danger: true,
          dividerBefore: true,
          onSelect: () => void quitZetaApp(),
        },
      ];
    }

    const thread = threads[menu.threadId];
    const tabIndex = openTabIds.indexOf(menu.threadId);
    const hasOthers = openTabIds.length > 1;
    const hasRight = tabIndex >= 0 && tabIndex < openTabIds.length - 1;

    return [
      {
        id: "close-tab",
        label: "Close tab",
        icon: <X className="h-3.5 w-3.5" />,
        onSelect: () => closeTab(menu.threadId),
      },
      ...(hasOthers
        ? [
            {
              id: "close-others",
              label: "Close other tabs",
              onSelect: () => closeOtherTabs(menu.threadId),
            },
          ]
        : []),
      ...(hasRight
        ? [
            {
              id: "close-right",
              label: "Close tabs to the right",
              onSelect: () => closeTabsToRight(menu.threadId),
            },
          ]
        : []),
      {
        id: "pin-tab",
        label: thread?.pinned ? "Unpin chat" : "Pin chat",
        icon: <Pin className="h-3.5 w-3.5" />,
        dividerBefore: true,
        onSelect: () => togglePinThread(menu.threadId),
      },
      {
        id: "fork-tab",
        label: "Fork chat",
        icon: <GitFork className="h-3.5 w-3.5" />,
        onSelect: () => void forkThread(menu.threadId),
      },
      {
        id: "archive-tab",
        label: "Archive chat",
        icon: <Archive className="h-3.5 w-3.5" />,
        onSelect: () => toggleArchiveThread(menu.threadId),
      },
    ];
  };

  const openMoreMenu = (e: MouseEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    setMenu({ kind: "more", x: rect.left, y: rect.bottom + 6 });
  };

  return (
    <header
      data-tauri-drag-region
      onMouseDown={handleHeaderMouseDown}
      onDoubleClick={(e) => {
        const target = e.target as HTMLElement | null;
        if (target?.closest('button, [role="tab"], input, a')) return;
        handleToggleMaximize();
      }}
      className="flex items-center justify-between gap-2 h-10 px-2 sm:px-2.5 bg-transparent select-none shrink-0"
    >
      {/* Left navigation + multi-tab thread strip */}
      <div
        data-tauri-drag-region
        className="flex items-center gap-1 min-w-0 flex-1 h-full overflow-hidden"
      >
        <button
          type="button"
          onClick={() => setMobileSidebarOpen(true)}
          title={tx("Open sidebar")}
          className="lg:hidden flex items-center justify-center h-8 w-8 rounded-lg text-muted hover:text-ink hover:bg-raised transition-colors cursor-pointer shrink-0"
        >
          <Menu className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={toggleDesktopSidebar}
          title={tx("Toggle sidebar (Ctrl+B)")}
          className="hidden lg:flex items-center justify-center h-7 w-7 rounded-lg text-muted hover:text-ink hover:bg-raised transition-colors cursor-pointer shrink-0"
        >
          <PanelLeft className="h-4 w-4" />
        </button>

        <div className="hidden sm:flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            disabled={!canPrev && activeView === "chat"}
            onClick={goPrev}
            title={tx("Previous tab")}
            className="flex items-center justify-center h-7 w-7 rounded-lg text-muted hover:text-ink hover:bg-raised disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={!canNext}
            onClick={goNext}
            title={tx("Next tab")}
            className="flex items-center justify-center h-7 w-7 rounded-lg text-muted hover:text-ink hover:bg-raised disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer"
          >
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={openMoreMenu}
            title={tx("Actions menu")}
            className="flex items-center justify-center h-7 w-7 rounded-lg text-muted hover:text-ink hover:bg-raised transition-colors cursor-pointer"
          >
            <MoreHorizontal className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Multi-tab open threads strip */}
        {activeView === "chat" ? (
          <div className="flex items-center gap-1 min-w-0 overflow-x-auto no-scrollbar py-0.5">
            {openTabIds.map((id) => {
              const t = threads[id];
              if (!t) return null;
              const isActive = activeThreadId === id;

              return (
                <div
                  key={id}
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => void selectThread(id)}
                  onMouseDown={(e) => {
                    if (e.button === 1) {
                      e.preventDefault();
                      closeTab(id);
                    }
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    setMenu({ kind: "tab", threadId: id, x: e.clientX, y: e.clientY });
                  }}
                  className={cn(
                    "group relative overflow-hidden flex items-center gap-1.5 h-7 pl-2 pr-1.5 rounded-lg text-xs transition-colors duration-150 cursor-pointer shrink-0 max-w-[190px] sm:max-w-[215px] border",
                    isActive
                      ? "bg-raised-hover border-edge text-ink font-medium"
                      : t.status === "awaiting_input"
                        ? "bg-terminal/85 border-accent/40 text-ink"
                        : t.status === "rate_limited"
                          ? "bg-terminal/85 border-warning/40 text-ink"
                          : t.status === "error"
                            ? "bg-danger-soft/30 border-danger/35 text-ink"
                            : t.status === "completed"
                              ? "bg-success-soft/30 border-success/30 text-ink"
                              : "bg-transparent hover:bg-raised border-transparent text-muted hover:text-ink",
                  )}
                >
                  {(t.status === "working" ||
                    t.status === "waiting" ||
                    t.status === "awaiting_input" ||
                    t.status === "rate_limited") && (
                    <AsciiMatrixSurface mode="continuous" opacity={0.14} />
                  )}
                  {t.status === "completed" && (
                    <AsciiMatrixSurface
                      key={`tab-done-${t.id}-${t.updatedAt}`}
                      mode="reveal"
                      revealDurationMs={900}
                      opacity={0.22}
                    />
                  )}
                  <span className="relative z-10 flex items-center shrink-0">
                    {t.status === "working" ? (
                      <AsciiSignalBar width={16} height={7} tone="accent" />
                    ) : t.status === "waiting" ? (
                      <AsciiSignalBar width={16} height={7} tone="warning" />
                    ) : t.status === "awaiting_input" ? (
                      <span
                        className="h-1.5 w-1.5 rounded-full bg-accent animate-pulse shrink-0"
                        title={tx("Needs input")}
                      />
                    ) : t.status === "rate_limited" ? (
                      <Gauge className="h-3.5 w-3.5 text-warning shrink-0" />
                    ) : t.status === "error" ? (
                      <AlertCircle className="h-3.5 w-3.5 text-danger shrink-0" />
                    ) : t.status === "completed" ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-success shrink-0" />
                    ) : (
                      <span className="flex items-center justify-center h-4 w-4 rounded bg-accent-soft text-accent shrink-0">
                        <ZetaLogo size={11} />
                      </span>
                    )}
                  </span>

                  <span className="relative z-10 truncate">{t.title}</span>

                  <button
                    type="button"
                    aria-label={`Close ${t.title}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      closeTab(id);
                    }}
                    className={cn(
                      "relative z-10 flex items-center justify-center h-4 w-4 rounded hover:bg-raised-hover text-faint hover:text-ink transition-opacity shrink-0 cursor-pointer",
                      isActive
                        ? "opacity-75 hover:opacity-100"
                        : "opacity-0 group-hover:opacity-80 hover:!opacity-100",
                    )}
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              );
            })}

            <button
              type="button"
              onClick={() => void createThread()}
              title={tx("New chat tab (Ctrl+N)")}
              className="flex items-center justify-center h-7 w-7 rounded-lg text-faint hover:text-ink hover:bg-raised transition-colors cursor-pointer shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-2 h-7 px-2.5 rounded-lg bg-raised border border-edge text-xs font-medium text-ink">
            <ZetaLogo size={12} className="text-accent" />
            <span>{activeView === "settings" ? "Settings" : "UI Workbench"}</span>
          </div>
        )}

        {/* Draggable spacer inside left flex */}
        <div data-tauri-drag-region className="flex-1 h-full min-w-6" />
      </div>

      {/* Right actions + native window controls */}
      <div className="flex items-center gap-1 shrink-0">
        {activeView === "chat" && (
          <>
            {inspectorOpen && (
              <button
                type="button"
                onClick={toggleInspectorExpanded}
                title={inspectorExpanded ? "Restore split view" : "Expand panel to full workspace"}
                className={cn(
                  "hidden sm:flex items-center justify-center h-7 w-7 rounded-lg border transition-all duration-200 cursor-pointer active:scale-90",
                  inspectorExpanded
                    ? "bg-accent/15 text-accent border-accent/35 shadow-[0_0_12px_-4px_var(--zc-accent)]"
                    : "text-muted hover:text-ink hover:bg-raised border-transparent",
                )}
              >
                {inspectorExpanded ? (
                  <Minimize2 className="h-3.5 w-3.5 transition-transform duration-200" />
                ) : (
                  <Maximize2 className="h-3.5 w-3.5 transition-transform duration-200" />
                )}
              </button>
            )}

            <button
              type="button"
              onClick={toggleInspector}
              title={tx("Toggle side panel (Ctrl+J)")}
              className={cn(
                "flex items-center justify-center h-7 w-7 rounded-lg transition-colors duration-150 cursor-pointer",
                inspectorOpen
                  ? "bg-raised-hover text-ink"
                  : "text-muted hover:text-ink hover:bg-raised",
              )}
            >
              <PanelRight className="h-4 w-4" />
            </button>
          </>
        )}

        <UpdatesPopover />

        <div className="flex items-center ml-1 pl-1.5 border-l border-edge/80 gap-0.5">
          <button
            type="button"
            onClick={handleMinimize}
            title={tx("Minimize")}
            className="flex items-center justify-center h-7 w-8 rounded-md text-muted hover:text-ink hover:bg-raised transition-colors cursor-pointer"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={handleToggleMaximize}
            title={isMaximized ? "Restore" : "Maximize"}
            className="flex items-center justify-center h-7 w-8 rounded-md text-muted hover:text-ink hover:bg-raised transition-colors cursor-pointer"
          >
            {isMaximized ? (
              <Copy className="h-3 w-3" />
            ) : (
              <Square className="h-3 w-3" />
            )}
          </button>
          <button
            type="button"
            onClick={handleClose}
            title={tx("Close")}
            className="flex items-center justify-center h-7 w-8 rounded-md text-muted hover:text-accent-fg hover:bg-danger transition-colors cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          items={buildMenuItems()}
          onClose={() => setMenu(null)}
        />
      )}
    </header>
  );
}
