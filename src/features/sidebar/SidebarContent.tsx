import { useState, type MouseEvent } from "react";
import {
  AddFolderIcon as FolderPlus,
  AddIcon as Plus,
  AltArrowDownIcon as ChevronDown,
  AltArrowRightIcon as ChevronRight,
  ArchiveIcon as Archive,
  CopyIcon as Copy,
  FolderWithFilesIcon as FolderGit2,
  PenNewSquareIcon as Pencil,
  PinIcon as Pin,
  SettingsMinimalisticIcon as Settings,
  TrashBinMinimalisticIcon as Trash2,
} from "@solar-icons/react/linear";
import {
  ArchiveRestore,
  ExternalLink,
  GitFork,
  Layers,
  List,
  Search,
  X,
} from "lucide-react";
import {
  AsciiSignalBar,
  Button,
  ContextMenu,
  HoverGlideList,
  ProviderBrandIcon,
  type ContextMenuItem,
} from "../../components/ui";
import type { Project, Thread, ThreadStatus } from "../../core/contracts/types";
import { useDeviceStore } from "../../core/store/useDeviceStore";
import { useSettingsStore } from "../../core/store/useSettingsStore";
import { isDraftThread, useZetaStore } from "../../core/store/useZetaStore";
import { cn } from "../../lib/cn";
import { openInExternalEditor, showInExplorerNative } from "../../lib/tauri";
import { tx } from "../../lib/i18n";

function CornerStatus({
  status,
  updatedAt,
}: {
  status: ThreadStatus;
  updatedAt: string;
}) {
  const shortAge = updatedAt.replace("Just now", "now").replace(" ago", "");

  if (status === "working") {
    return <AsciiSignalBar width={20} height={8} tone="accent" />;
  }
  if (status === "waiting") {
    return <AsciiSignalBar width={16} height={8} tone="warning" />;
  }
  if (status === "awaiting_input") {
    return (
      <span
        className="inline-flex items-center gap-1.5 shrink-0"
        title={tx("Agent is waiting for your input")}
      >
        <span className="h-1.5 w-1.5 rounded-full bg-accent animate-pulse" />
        <span className="text-[11px] tabular-nums text-faint">{shortAge}</span>
      </span>
    );
  }
  if (status === "rate_limited") {
    return (
      <span
        className="inline-flex items-center gap-1.5 shrink-0"
        title={tx("Provider usage limit reached — click to switch")}
      >
        <span className="h-1.5 w-1.5 rounded-full bg-warning animate-pulse" />
        <span className="text-[11px] tabular-nums text-faint">{shortAge}</span>
      </span>
    );
  }
  if (status === "error") {
    return (
      <span
        className="inline-flex items-center gap-1.5 shrink-0"
        title={tx("Last turn ended with an error")}
      >
        <span className="h-1.5 w-1.5 rounded-full bg-danger" />
        <span className="text-[11px] tabular-nums text-faint">{shortAge}</span>
      </span>
    );
  }
  if (status === "completed") {
    return (
      <span
        className="inline-flex items-center gap-1.5 shrink-0"
        title={tx("Completed")}
      >
        <span className="h-1.5 w-1.5 rounded-full bg-success" />
        <span className="text-[11px] tabular-nums text-faint">{shortAge}</span>
      </span>
    );
  }
  return <span className="text-[11px] tabular-nums text-faint shrink-0">{shortAge}</span>;
}

/**
 * Curved tree connector for a thread under its project: the trunk runs down from the
 * project's chevron and bends into the row. Each row draws 4px above itself to bridge the
 * `space-y-1` gap, so consecutive rows read as one continuous line.
 */
function TreeBranch({ last, active }: { last: boolean; active: boolean }) {
  return (
    <svg
      aria-hidden="true"
      width="22"
      height="36"
      viewBox="0 0 22 36"
      fill="none"
      className="pointer-events-none absolute left-0 -top-1 text-edge-strong"
    >
      {!last && <path d="M12 0V36" stroke="currentColor" strokeWidth="1.25" />}
      <path
        d="M12 0V12Q12 20 20 20H22"
        stroke="currentColor"
        strokeWidth="1.25"
        strokeLinecap="round"
        className={cn("transition-colors duration-150", active && "text-accent/70")}
      />
    </svg>
  );
}

function ThreadRow({
  thread,
  active,
  branch,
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
  /** Set for threads listed under a project: draws the tree connector. */
  branch?: "middle" | "last";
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
          "relative flex items-center gap-2 pr-2 h-8 rounded-lg bg-raised",
          branch ? "ml-[22px] pl-2" : "pl-2",
        )}
      >
        <ProviderBrandIcon providerId={thread.activeProvider} bare size={14} active />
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

  const needsAttention =
    thread.status === "working" ||
    thread.status === "awaiting_input" ||
    thread.status === "rate_limited";

  const row = (
    <button
      type="button"
      data-glide-item
      onClick={onSelect}
      onContextMenu={onContextMenu}
      className={cn(
        "relative w-full flex items-center gap-2.5 pl-2 pr-2 h-8 rounded-lg text-left transition-colors duration-150 cursor-pointer",
        active
          ? "bg-raised-hover text-ink"
          : needsAttention
            ? "text-ink/90 hover:text-ink"
            : "text-muted hover:text-ink",
      )}
    >
      <span
        className="flex items-center justify-center w-4 shrink-0"
        title={thread.activeProvider}
      >
        <ProviderBrandIcon
          providerId={thread.activeProvider}
          bare
          size={14}
          active={active || needsAttention}
        />
      </span>
      <span className="flex-1 min-w-0 text-[13px] whitespace-nowrap overflow-hidden [mask-image:linear-gradient(to_right,black_82%,transparent_100%)]">
        {thread.title}
      </span>
      {thread.pinned && (
        <Pin className="h-3 w-3 text-faint shrink-0" />
      )}
      <CornerStatus status={thread.status} updatedAt={thread.updatedAt} />
    </button>
  );
  if (!branch) return row;
  return (
    <div className="relative pl-[22px]">
      <TreeBranch last={branch === "last"} active={active} />
      {row}
    </div>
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
  const userName = useDeviceStore((s) => s.userName);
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
    // Untouched drafts (never sent a message) stay out of the list, like Zeron.
    if (isDraftThread(t)) return false;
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
          id: "reveal",
          label: tx("Reveal in File Explorer"),
          icon: <FolderGit2 className="h-3.5 w-3.5" />,
          onSelect: () => {
            void showInExplorerNative(project.path)
              .then((ok) => {
                if (!ok) showToast(tx("Could not open the folder"));
              })
              .catch(() => showToast(tx("Could not open the folder")));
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
          <span className="text-xs font-semibold text-ink">{tx("ZetaCode")}</span>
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
              <span className="truncate">{tx("New chat")}</span>
            </span>
            <span className="text-[11px] text-faint tabular-nums shrink-0">{tx("Ctrl+N")}</span>
          </button>

          <button
            type="button"
            data-glide-item
            onClick={() => setCommandPaletteOpen(true)}
            className="w-full flex items-center justify-between gap-2 px-2 h-[30px] rounded-lg text-[13px] text-muted hover:text-ink transition-colors duration-150 cursor-pointer"
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Search className="h-4 w-4 shrink-0" />
              <span className="truncate">{tx("Search")}</span>
            </span>
            <span className="text-[11px] text-faint tabular-nums shrink-0">{tx("Ctrl+K")}</span>
          </button>

          <button
            type="button"
            data-glide-item
            onClick={() => setAddProjectModalOpen(true)}
            className="w-full flex items-center gap-2.5 px-2 h-[30px] rounded-lg text-[13px] text-muted hover:text-ink transition-colors duration-150 cursor-pointer"
          >
            <FolderPlus className="h-4 w-4 shrink-0" />
            <span className="truncate">{tx("Open / Import project")}</span>
          </button>
        </div>
      </HoverGlideList>

      {/* Threads organized by Project (collapsible) or flat Activity with gliding hover wash */}
      <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden pt-1 space-y-1.5">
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
                <span>{tx("All")}</span>
              </>
            ) : (
              <>
                <Layers className="h-3 w-3" />
                <span>{tx("By project")}</span>
              </>
            )}
          </button>
        </div>

        <HoverGlideList>
          {groupByProject ? (
            <div className="space-y-4">
              {/* Project-less Quick Chats */}
              {(() => {
                const projectIds = new Set(projects.map((p) => p.id));
                const quickThreads = sortPinnedFirst(
                  allThreads.filter(
                    (t) => (!t.projectId || !projectIds.has(t.projectId)) && matchesFilter(t),
                  ),
                );
                if (quickThreads.length === 0) return null;
                return (
                  <div className="space-y-0.5">
                    <div className="group flex items-center justify-between gap-1 px-1.5 h-[26px] rounded-lg">
                      <span className="text-[11px] font-medium text-faint truncate">
                        {tx("Quick Chats")}
                      </span>
                      <button
                        type="button"
                        onClick={() => void createThread("")}
                        title={tx("New quick chat (no project)")}
                        className="flex items-center justify-center h-5 w-5 rounded text-muted hover:text-ink hover:bg-raised-hover transition-colors cursor-pointer"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                    </div>
                    <div className="space-y-1">
                      {quickThreads.map((thread) => (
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
                  </div>
                );
              })()}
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
                  <div key={project.id} className="space-y-1">
                    {/* Collapsible project group header (right-click for Project ContextMenu) */}
                    <div
                      data-glide-item
                      onContextMenu={(e) => {
                        e.preventDefault();
                        setCtxMenu({ kind: "project", project, x: e.clientX, y: e.clientY });
                      }}
                      className="group flex items-center justify-between gap-1 px-1.5 h-7 rounded-lg transition-colors duration-150"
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
                      <div className="space-y-1">
                        {projectThreads.length === 0 ? (
                          <button
                            type="button"
                            data-glide-item
                            onClick={() => void createThread(project.id)}
                            className="w-full pl-[30px] pr-2 h-8 rounded-lg text-left text-[11px] text-faint hover:text-ink transition-colors cursor-pointer"
                          >
                            + Start first chat
                          </button>
                        ) : (
                          projectThreads.map((thread, i) => (
                            <ThreadRow
                              key={thread.id}
                              thread={thread}
                              branch={i === projectThreads.length - 1 ? "last" : "middle"}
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
            <div className="space-y-1">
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
            {userName.slice(0, 1).toUpperCase()}
          </span>
          <span className="text-[13px] font-medium text-ink truncate">{userName}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveView("settings")}
          title={tx("Settings")}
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
