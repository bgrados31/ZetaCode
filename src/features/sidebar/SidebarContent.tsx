import { useState, type MouseEvent } from "react";
import {
  AlertCircle,
  Archive,
  ArchiveRestore,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  ExternalLink,
  FolderGit2,
  FolderPlus,
  Gauge,
  GitFork,
  Layers,
  List,
  Pencil,
  Pin,
  Plus,
  Search,
  Settings,
  Sparkles,
  Terminal,
  Trash2,
  X,
} from "lucide-react";
import {
  AsciiMatrixSurface,
  AsciiSignalBar,
  Button,
  ContextMenu,
  HoverGlideList,
  type ContextMenuItem,
} from "../../components/ui";
import type { Project, Thread, ThreadStatus } from "../../core/contracts/types";
import { useSettingsStore } from "../../core/store/useSettingsStore";
import { useZetaStore } from "../../core/store/useZetaStore";
import { cn } from "../../lib/cn";
import { openInExternalEditor } from "../../lib/tauri";

function ProviderIcon({ provider, active }: { provider: string; active: boolean }) {
  const cls = cn(
    "h-3.5 w-3.5 shrink-0 transition-opacity",
    active ? "opacity-95 text-accent" : "opacity-55 text-ink",
  );
  if (provider === "codex") return <Terminal className={cls} />;
  return <Sparkles className={cls} />;
}

function CornerStatus({
  status,
  updatedAt,
  changedFileCount,
}: {
  status: ThreadStatus;
  updatedAt: string;
  changedFileCount: number;
}) {
  if (status === "working") {
    return <AsciiSignalBar width={22} height={8} tone="accent" />;
  }
  if (status === "waiting") {
    return <AsciiSignalBar width={18} height={8} tone="warning" />;
  }
  if (status === "awaiting_input") {
    return (
      <span
        className="inline-flex items-center gap-1 px-1.5 py-[1px] rounded bg-accent-soft border border-accent/35 font-mono text-[9.5px] uppercase tracking-wider text-accent shrink-0"
        title="Agent is waiting for your input"
      >
        <span className="h-1.5 w-1.5 rounded-full bg-accent animate-pulse" />
        <span>Ask</span>
      </span>
    );
  }
  if (status === "rate_limited") {
    return (
      <span
        className="inline-flex items-center gap-1 px-1.5 py-[1px] rounded bg-warning-soft border border-warning/35 font-mono text-[9.5px] uppercase tracking-wider text-warning shrink-0"
        title="Provider usage limit reached — click to switch"
      >
        <Gauge className="h-2.5 w-2.5" />
        <span>Limit</span>
      </span>
    );
  }
  if (status === "error") {
    return (
      <span
        className="inline-flex items-center text-danger shrink-0"
        title="Last turn ended with an error"
      >
        <AlertCircle className="h-3.5 w-3.5" />
      </span>
    );
  }
  if (status === "completed") {
    return (
      <span
        className="inline-flex items-center gap-1 font-mono text-[10px] text-success shrink-0"
        title="Completed"
      >
        <CheckCircle2 className="h-3.5 w-3.5" />
      </span>
    );
  }
  const shortAge = updatedAt.replace("Just now", "now").replace(" ago", "");
  return (
    <span className="inline-flex items-center gap-1.5 shrink-0">
      {changedFileCount > 0 && (
        <span
          className="font-mono text-[10px] text-faint/90 px-1 rounded bg-raised"
          title={`${changedFileCount} modified files`}
        >
          +{changedFileCount}
        </span>
      )}
      <span className="text-[11px] tabular-nums text-faint">{shortAge}</span>
    </span>
  );
}

function ThreadRow({
  thread,
  active,
  indented = false,
  renaming = false,
  renameDraft,
  onRenameDraftChange,
  onRenameCommit,
  onRenameCancel,
  onSelect,
  onContextMenu,
}: {
  thread: Thread;
  active: boolean;
  indented?: boolean;
  renaming?: boolean;
  renameDraft: string;
  onRenameDraftChange: (v: string) => void;
  onRenameCommit: () => void;
  onRenameCancel: () => void;
  onSelect: () => void;
  onContextMenu: (e: MouseEvent<HTMLButtonElement>) => void;
}) {
  if (renaming) {
    return (
      <div
        className={cn(
          "flex items-center gap-2 pr-2 h-[30px] rounded-lg bg-raised",
          indented ? "pl-5" : "pl-2",
        )}
      >
        <ProviderIcon provider={thread.activeProvider} active />
        <input
          autoFocus
          value={renameDraft}
          onChange={(e) => onRenameDraftChange(e.target.value)}
          onBlur={onRenameCommit}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              onRenameCommit();
            } else if (e.key === "Escape") {
              e.preventDefault();
              onRenameCancel();
            }
          }}
          className="flex-1 min-w-0 bg-transparent text-[13px] text-ink focus:outline-none"
        />
      </div>
    );
  }

  const isLiveMatrix =
    thread.status === "working" ||
    thread.status === "waiting" ||
    thread.status === "awaiting_input" ||
    thread.status === "rate_limited";
  const isCompleted = thread.status === "completed";

  return (
    <button
      type="button"
      data-glide-item
      onClick={onSelect}
      onContextMenu={onContextMenu}
      className={cn(
        "relative overflow-hidden w-full flex items-center gap-2 pr-2 h-[30px] rounded-lg text-left transition-colors duration-150 cursor-pointer border",
        indented ? "pl-5" : "pl-2",
        active
          ? "bg-raised-hover border-edge text-ink"
          : thread.status === "awaiting_input"
            ? "bg-terminal/80 border-accent/30 text-ink"
            : thread.status === "rate_limited"
              ? "bg-terminal/80 border-warning/35 text-ink"
              : thread.status === "error"
                ? "bg-danger-soft/25 border-danger/30 text-ink"
                : isCompleted
                  ? "bg-success-soft/30 border-success/25 text-ink"
                  : "border-transparent text-muted hover:text-ink",
      )}
    >
      {isLiveMatrix && (
        <AsciiMatrixSurface mode="continuous" opacity={0.14} />
      )}
      {isCompleted && (
        <AsciiMatrixSurface
          key={`done-${thread.id}-${thread.updatedAt}`}
          mode="reveal"
          revealDurationMs={950}
          opacity={0.22}
        />
      )}
      <span className="relative z-10 flex items-center shrink-0">
        <ProviderIcon provider={thread.activeProvider} active={active || isCompleted} />
      </span>
      <span className="relative z-10 flex-1 min-w-0 text-[13px] truncate">
        {thread.title}
      </span>
      {thread.pinned && (
        <Pin className="relative z-10 h-3 w-3 text-accent/80 shrink-0" />
      )}
      <span className="relative z-10 flex items-center shrink-0">
        <CornerStatus
          status={thread.status}
          updatedAt={thread.updatedAt}
          changedFileCount={thread.changedFiles.length}
        />
      </span>
    </button>
  );
}

type ActiveContextMenu =
  | { kind: "project"; project: Project; x: number; y: number }
  | { kind: "thread"; thread: Thread; x: number; y: number }
  | null;

interface SidebarContentProps {
  onCloseMobile?: () => void;
}

/**
 * Calm Zeron-inspired Sidebar with collapsible Project grouping (default),
 * right-click context menus on projects & threads, and inline thread rename.
 */
type SidebarFilter = "all" | "active" | "ask" | "archived";

export function SidebarContent({ onCloseMobile }: SidebarContentProps) {
  const [groupByProject, setGroupByProject] = useState(true);
  const [filter, setFilter] = useState<SidebarFilter>("all");
  const [collapsedProjects, setCollapsedProjects] = useState<Record<string, boolean>>({});
  const [ctxMenu, setCtxMenu] = useState<ActiveContextMenu>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");

  const projects = useZetaStore((s) => s.projects);
  const threads = useZetaStore((s) => s.threads);
  const threadOrder = useZetaStore((s) => s.threadOrder);
  const activeThreadId = useZetaStore((s) => s.activeThreadId);
  const activeView = useZetaStore((s) => s.activeView);

  const selectThread = useZetaStore((s) => s.selectThread);
  const createThread = useZetaStore((s) => s.createThread);
  const renameThread = useZetaStore((s) => s.renameThread);
  const togglePinThread = useZetaStore((s) => s.togglePinThread);
  const toggleArchiveThread = useZetaStore((s) => s.toggleArchiveThread);
  const forkThread = useZetaStore((s) => s.forkThread);
  const deleteThread = useZetaStore((s) => s.deleteThread);
  const removeProject = useZetaStore((s) => s.removeProject);
  const setActiveView = useZetaStore((s) => s.setActiveView);
  const setCommandPaletteOpen = useZetaStore((s) => s.setCommandPaletteOpen);
  const setAddProjectModalOpen = useZetaStore((s) => s.setAddProjectModalOpen);
  const showToast = useZetaStore((s) => s.showToast);

  const defaultEditor = useSettingsStore((s) => s.defaultEditor);

  const toggleProject = (projectId: string) => {
    setCollapsedProjects((prev) => ({ ...prev, [projectId]: !prev[projectId] }));
  };

  const sortPinnedFirst = (list: Thread[]) =>
    [...list].sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)));

  const allThreads = threadOrder
    .map((id) => threads[id])
    .filter((t): t is Thread => Boolean(t));

  const askCount = allThreads.filter(
    (t) => !t.archived && (t.status === "awaiting_input" || t.status === "rate_limited"),
  ).length;
  const archivedCount = allThreads.filter((t) => Boolean(t.archived)).length;

  const matchesFilter = (t: Thread): boolean => {
    if (filter === "archived") return Boolean(t.archived);
    if (t.archived) return false;
    if (filter === "active") {
      return t.status === "working" || t.status === "waiting" || t.status === "completed";
    }
    if (filter === "ask") {
      return t.status === "awaiting_input" || t.status === "rate_limited";
    }
    return true;
  };

  const startRename = (thread: Thread) => {
    setRenamingId(thread.id);
    setRenameDraft(thread.title);
  };

  const commitRename = () => {
    if (renamingId && renameDraft.trim()) {
      renameThread(renamingId, renameDraft);
    }
    setRenamingId(null);
  };

  const buildMenuItems = (): ContextMenuItem[] => {
    if (!ctxMenu) return [];

    if (ctxMenu.kind === "project") {
      const { project } = ctxMenu;
      return [
        {
          id: "new-chat",
          label: `New chat in ${project.name}`,
          icon: <Plus className="h-3.5 w-3.5" />,
          onSelect: () => void createThread(project.id),
        },
        {
          id: "open-editor",
          label: `Open in ${defaultEditor}`,
          icon: <ExternalLink className="h-3.5 w-3.5" />,
          onSelect: () => {
            void openInExternalEditor(project.path, defaultEditor)
              .then((launched) =>
                showToast(
                  launched
                    ? `Opened ${project.name} in ${defaultEditor}`
                    : `Run in Tauri desktop to open ${project.name} in ${defaultEditor}`,
                ),
              )
              .catch((err) => showToast(`Failed to open editor: ${String(err)}`));
          },
        },
        {
          id: "copy-path",
          label: "Copy folder path",
          icon: <Copy className="h-3.5 w-3.5" />,
          onSelect: () => {
            void navigator.clipboard?.writeText(project.path);
            showToast(`Copied ${project.path}`);
          },
        },
        {
          id: "remove-project",
          label: "Remove from workspace",
          icon: <Trash2 className="h-3.5 w-3.5" />,
          danger: true,
          dividerBefore: true,
          onSelect: () => {
            removeProject(project.id);
            showToast(`Removed ${project.name} from sidebar`);
          },
        },
      ];
    }

    const { thread } = ctxMenu;
    return [
      {
        id: "rename",
        label: "Rename",
        icon: <Pencil className="h-3.5 w-3.5" />,
        onSelect: () => startRename(thread),
      },
      {
        id: "pin",
        label: thread.pinned ? "Unpin chat" : "Pin to top",
        icon: <Pin className="h-3.5 w-3.5" />,
        onSelect: () => togglePinThread(thread.id),
      },
      {
        id: "fork",
        label: "Fork chat",
        icon: <GitFork className="h-3.5 w-3.5" />,
        onSelect: () => void forkThread(thread.id),
      },
      {
        id: "archive",
        label: thread.archived ? "Restore from archive" : "Archive chat",
        icon: thread.archived ? (
          <ArchiveRestore className="h-3.5 w-3.5" />
        ) : (
          <Archive className="h-3.5 w-3.5" />
        ),
        onSelect: () => toggleArchiveThread(thread.id),
      },
      {
        id: "delete",
        label: "Delete chat",
        icon: <Trash2 className="h-3.5 w-3.5" />,
        danger: true,
        dividerBefore: true,
        onSelect: () => {
          deleteThread(thread.id);
          showToast(`Deleted "${thread.title}"`);
        },
      },
    ];
  };

  return (
    <div className="flex flex-col h-full w-full min-w-0 bg-shell text-ink select-none p-2 gap-2">
      {/* Mobile drawer close header */}
      {onCloseMobile && (
        <div className="flex items-center justify-between h-8 px-1 shrink-0">
          <span className="text-xs font-semibold text-ink">ZetaCode</span>
          <Button variant="ghost" size="icon" onClick={onCloseMobile}>
            <X className="h-4 w-4" />
          </Button>
        </div>
      )}

      {/* Top flat 30px action rows with gliding hover wash */}
      <HoverGlideList className="shrink-0">
        <div className="space-y-0.5">
          <button
            type="button"
            data-glide-item
            onClick={() => void createThread()}
            className="w-full flex items-center justify-between gap-2 px-2 h-[30px] rounded-lg text-[13px] font-medium text-ink transition-colors duration-150 cursor-pointer"
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Plus className="h-4 w-4 text-muted shrink-0" />
              <span className="truncate">New chat</span>
            </span>
            <span className="text-[11px] text-faint tabular-nums shrink-0">Ctrl+N</span>
          </button>

          <button
            type="button"
            data-glide-item
            onClick={() => setCommandPaletteOpen(true)}
            className="w-full flex items-center justify-between gap-2 px-2 h-[30px] rounded-lg text-[13px] text-muted hover:text-ink transition-colors duration-150 cursor-pointer"
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Search className="h-4 w-4 shrink-0" />
              <span className="truncate">Search</span>
            </span>
            <span className="text-[11px] text-faint tabular-nums shrink-0">Ctrl+K</span>
          </button>

          <button
            type="button"
            data-glide-item
            onClick={() => setAddProjectModalOpen(true)}
            className="w-full flex items-center gap-2.5 px-2 h-[30px] rounded-lg text-[13px] text-muted hover:text-ink transition-colors duration-150 cursor-pointer"
          >
            <FolderPlus className="h-4 w-4 shrink-0" />
            <span className="truncate">Open / Import project</span>
          </button>
        </div>
      </HoverGlideList>

      {/* Threads organized by Project (collapsible) or flat Activity with gliding hover wash */}
      <div className="flex-1 overflow-y-auto pt-1 space-y-1.5">
        {/* Compact status filter pills */}
        <div className="flex items-center gap-1 px-1">
          {(
            [
              { id: "all", label: "All" },
              { id: "active", label: "Active" },
              { id: "ask", label: "Ask", count: askCount },
              { id: "archived", label: "Archived", count: archivedCount },
            ] as const
          ).map((item) => {
            const selected = filter === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setFilter(item.id)}
                className={cn(
                  "inline-flex items-center gap-1 h-5 px-1.5 rounded-md text-[10.5px] transition-colors cursor-pointer",
                  selected
                    ? "bg-raised-hover text-ink font-medium"
                    : "text-faint hover:text-ink hover:bg-raised",
                )}
              >
                <span>{item.label}</span>
                {"count" in item && item.count > 0 && (
                  <span
                    className={cn(
                      "font-mono text-[9.5px] tabular-nums",
                      item.id === "ask" ? "text-accent" : "text-faint",
                    )}
                  >
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-between h-6 px-2">
          <span className="text-[11px] font-medium text-faint">
            {filter === "archived"
              ? "Archived"
              : groupByProject
                ? "Projects"
                : "Activity"}
          </span>
          <button
            type="button"
            onClick={() => setGroupByProject((v) => !v)}
            title={groupByProject ? "Switch to flat Activity list" : "Group threads by project"}
            className="flex items-center gap-1 px-1.5 h-5 rounded text-[10px] text-faint hover:text-ink hover:bg-raised transition-colors duration-150 cursor-pointer"
          >
            {groupByProject ? (
              <>
                <List className="h-3 w-3" />
                <span>All</span>
              </>
            ) : (
              <>
                <Layers className="h-3 w-3" />
                <span>By project</span>
              </>
            )}
          </button>
        </div>

        <HoverGlideList>
          {groupByProject ? (
            <div className="space-y-2.5">
              {projects.map((project) => {
                const projectThreads = sortPinnedFirst(
                  allThreads.filter((t) => t.projectId === project.id && matchesFilter(t)),
                );
                if (filter !== "all" && projectThreads.length === 0) {
                  return null;
                }
                const isCollapsed = Boolean(collapsedProjects[project.id]);
                const hasAttention = projectThreads.some(
                  (t) =>
                    t.status === "working" ||
                    t.status === "awaiting_input" ||
                    t.status === "rate_limited",
                );

                return (
                  <div key={project.id} className="space-y-0.5">
                    {/* Collapsible project group header (right-click for Project ContextMenu) */}
                    <div
                      data-glide-item
                      onContextMenu={(e) => {
                        e.preventDefault();
                        setCtxMenu({ kind: "project", project, x: e.clientX, y: e.clientY });
                      }}
                      className="group flex items-center justify-between gap-1 px-1.5 h-[26px] rounded-lg transition-colors duration-150"
                    >
                      <button
                        type="button"
                        onClick={() => toggleProject(project.id)}
                        className="flex items-center gap-1.5 min-w-0 flex-1 text-left cursor-pointer"
                      >
                        {isCollapsed ? (
                          <ChevronRight className="h-3 w-3 text-faint shrink-0" />
                        ) : (
                          <ChevronDown className="h-3 w-3 text-faint shrink-0" />
                        )}
                        <FolderGit2 className="h-3.5 w-3.5 text-muted shrink-0" />
                        <span className="text-[12px] font-medium text-ink/90 truncate">
                          {project.name}
                        </span>
                        {isCollapsed && hasAttention && (
                          <span className="h-1.5 w-1.5 rounded-full bg-accent shrink-0" />
                        )}
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        <span className="text-[10px] tabular-nums text-faint group-hover:hidden px-1">
                          {projectThreads.length}
                        </span>
                        <button
                          type="button"
                          onClick={() => void createThread(project.id)}
                          title={`New chat in ${project.name}`}
                          className="hidden group-hover:flex items-center justify-center h-5 w-5 rounded text-muted hover:text-ink hover:bg-raised-hover transition-colors cursor-pointer"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                      </div>
                    </div>

                    {/* Project threads */}
                    {!isCollapsed && (
                      <div className="space-y-0.5">
                        {projectThreads.length === 0 ? (
                          <button
                            type="button"
                            data-glide-item
                            onClick={() => void createThread(project.id)}
                            className="w-full pl-5 pr-2 h-7 rounded-lg text-left text-[11px] text-faint hover:text-ink transition-colors cursor-pointer"
                          >
                            + Start first chat
                          </button>
                        ) : (
                          projectThreads.map((thread) => (
                            <ThreadRow
                              key={thread.id}
                              thread={thread}
                              indented
                              active={activeView === "chat" && activeThreadId === thread.id}
                              renaming={renamingId === thread.id}
                              renameDraft={renameDraft}
                              onRenameDraftChange={setRenameDraft}
                              onRenameCommit={commitRename}
                              onRenameCancel={() => setRenamingId(null)}
                              onSelect={() => void selectThread(thread.id)}
                              onContextMenu={(e) => {
                                e.preventDefault();
                                setCtxMenu({ kind: "thread", thread, x: e.clientX, y: e.clientY });
                              }}
                            />
                          ))
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="space-y-0.5">
              {sortPinnedFirst(allThreads.filter(matchesFilter)).map((thread) => (
                <ThreadRow
                  key={thread.id}
                  thread={thread}
                  active={activeView === "chat" && activeThreadId === thread.id}
                  renaming={renamingId === thread.id}
                  renameDraft={renameDraft}
                  onRenameDraftChange={setRenameDraft}
                  onRenameCommit={commitRename}
                  onRenameCancel={() => setRenamingId(null)}
                  onSelect={() => void selectThread(thread.id)}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    setCtxMenu({ kind: "thread", thread, x: e.clientX, y: e.clientY });
                  }}
                />
              ))}
            </div>
          )}
        </HoverGlideList>
      </div>

      {/* Bottom 30px user bar */}
      <div className="flex items-center justify-between gap-2 pt-1 shrink-0">
        <button
          type="button"
          onClick={() => setActiveView("settings")}
          className="flex items-center gap-2 px-1.5 h-[30px] rounded-lg hover:bg-raised transition-colors duration-150 cursor-pointer min-w-0 flex-1"
        >
          <span className="flex items-center justify-center h-5 w-5 rounded-full bg-accent-soft text-accent text-[10px] font-semibold shrink-0">
            B
          </span>
          <span className="text-[13px] font-medium text-ink truncate">Bryan</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveView("settings")}
          title="Settings"
          className={cn(
            "flex items-center justify-center h-[30px] w-[30px] rounded-lg transition-colors duration-150 cursor-pointer shrink-0",
            activeView === "settings"
              ? "bg-raised-hover text-ink"
              : "text-muted hover:text-ink hover:bg-raised",
          )}
        >
          <Settings className="h-4 w-4" />
        </button>
      </div>

      {/* Right-click Context Menu */}
      {ctxMenu && (
        <ContextMenu
          x={ctxMenu.x}
          y={ctxMenu.y}
          items={buildMenuItems()}
          onClose={() => setCtxMenu(null)}
        />
      )}
    </div>
  );
}
