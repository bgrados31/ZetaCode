import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  AlertCircle,
  CheckCircle2,
  CornerDownLeft,
  FolderGit2,
  FolderPlus,
  Gauge,
  MessageSquare,
  Moon,
  Palette,
  PanelRight,
  Plus,
  Search,
  Settings,
  Sun,
} from "lucide-react";
import {
  AsciiMatrixSurface,
  AsciiSignalBar,
  DecodeText,
  HoverGlideList,
  Kbd,
  Modal,
} from "../../components/ui";
import type { Thread } from "../../core/contracts/types";
import { useSettingsStore } from "../../core/store/useSettingsStore";
import { useZetaStore } from "../../core/store/useZetaStore";
import { cn } from "../../lib/cn";
import { tx } from "../../lib/i18n";

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function HighlightMatch({ text, query }: { text: string; query: string }) {
  const q = query.trim();
  if (!q) return <>{text}</>;

  const re = new RegExp(`(${escapeRegExp(q)})`, "ig");
  const parts = text.split(re);
  return (
    <>
      {parts.map((part, idx) =>
        part.toLowerCase() === q.toLowerCase() ? (
          <mark
            key={idx}
            className="bg-accent-soft text-accent font-semibold rounded-[3px] px-0.5 py-[0.5px]"
          >
            {part}
          </mark>
        ) : (
          <span key={idx}>{part}</span>
        ),
      )}
    </>
  );
}

function ThreadStatusMini({ thread }: { thread: Thread }) {
  if (thread.status === "working") {
    return <AsciiSignalBar width={18} height={7} tone="accent" />;
  }
  if (thread.status === "awaiting_input") {
    return (
      <span className="inline-flex items-center gap-1 px-1.5 py-[1px] rounded bg-accent-soft border border-accent/35 font-mono text-[9.5px] uppercase text-accent">
        <span className="h-1.5 w-1.5 rounded-full bg-accent animate-pulse" />
        {tx("Ask")}
      </span>
    );
  }
  if (thread.status === "rate_limited") {
    return (
      <span className="inline-flex items-center gap-1 px-1.5 py-[1px] rounded bg-warning-soft border border-warning/35 font-mono text-[9.5px] uppercase text-warning">
        <Gauge className="h-2.5 w-2.5" />
        {tx("Limit")}
      </span>
    );
  }
  if (thread.status === "completed") {
    return <CheckCircle2 className="h-3.5 w-3.5 text-success shrink-0" />;
  }
  if (thread.status === "error") {
    return <AlertCircle className="h-3.5 w-3.5 text-danger shrink-0" />;
  }
  return null;
}

interface PaletteItem {
  id: string;
  section: "actions" | "threads" | "projects";
  label: string;
  secondary?: string;
  shortcut?: string;
  icon: ReactNode;
  badge?: ReactNode;
  run: () => void;
}

export function CommandPalette() {
  const [query, setQuery] = useState("");
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [pulseKey, setPulseKey] = useState(0);

  const open = useZetaStore((s) => s.commandPaletteOpen);
  const setOpen = useZetaStore((s) => s.setCommandPaletteOpen);
  const projects = useZetaStore((s) => s.projects);
  const threadOrder = useZetaStore((s) => s.threadOrder);
  const threads = useZetaStore((s) => s.threads);
  const selectThread = useZetaStore((s) => s.selectThread);
  const createThread = useZetaStore((s) => s.createThread);
  const setActiveView = useZetaStore((s) => s.setActiveView);
  const toggleInspector = useZetaStore((s) => s.toggleInspector);
  const setAddProjectModalOpen = useZetaStore((s) => s.setAddProjectModalOpen);

  const theme = useSettingsStore((s) => s.theme);
  const setTheme = useSettingsStore((s) => s.setTheme);

  const close = () => {
    setQuery("");
    setSelectedIdx(0);
    setOpen(false);
  };

  // Trigger a fresh Matrix reveal sweep when opening or actively typing a query
  useEffect(() => {
    if (open) {
      setPulseKey((k) => k + 1);
      setSelectedIdx(0);
    }
  }, [open]);

  const q = query.trim().toLowerCase();

  const items = useMemo<PaletteItem[]>(() => {
    const allActions: PaletteItem[] = [
      {
        id: "act-new-thread",
        section: "actions",
        label: tx("New Thread"),
        shortcut: "Ctrl+N",
        icon: <Plus className="h-3.5 w-3.5" />,
        run: () => {
          void createThread();
          close();
        },
      },
      {
        id: "act-open-project",
        section: "actions",
        label: tx("Open Local Folder or Import from GitHub"),
        icon: <FolderPlus className="h-3.5 w-3.5" />,
        run: () => {
          close();
          setAddProjectModalOpen(true);
        },
      },
      {
        id: "act-toggle-theme",
        section: "actions",
        label: theme === "light" ? tx("Switch to Dark Theme") : tx("Switch to Light Theme"),
        icon: theme === "light" ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />,
        run: () => {
          setTheme(theme === "light" ? "dark" : "light");
          close();
        },
      },
      {
        id: "act-toggle-inspector",
        section: "actions",
        label: tx("Toggle Diff & Context Inspector"),
        shortcut: "Ctrl+J",
        icon: <PanelRight className="h-3.5 w-3.5" />,
        run: () => {
          toggleInspector();
          close();
        },
      },
      {
        id: "act-open-settings",
        section: "actions",
        label: tx("Open Settings"),
        icon: <Settings className="h-3.5 w-3.5" />,
        run: () => {
          setActiveView("settings");
          close();
        },
      },
      // Internal UI workbench: development builds only
      ...(import.meta.env.DEV ? [{
        id: "act-open-gallery",
        section: "actions",
        label: "Open UI Workbench (/gallery)",
        icon: <Palette className="h-3.5 w-3.5" />,
        run: () => {
          setActiveView("gallery");
          close();
        },
      } satisfies PaletteItem] : []),
    ];
    const actionItems = allActions.filter((a) => !q || a.label.toLowerCase().includes(q));

    const threadItems: PaletteItem[] = threadOrder
      .map((id) => threads[id])
      .filter((t): t is Thread =>
        Boolean(
          t &&
            (!q ||
              t.title.toLowerCase().includes(q) ||
              t.branch.toLowerCase().includes(q)),
        ),
      )
      .map((t) => ({
        id: `thr-${t.id}`,
        section: "threads" as const,
        label: t.title,
        secondary: t.branch,
        icon: <MessageSquare className="h-3.5 w-3.5" />,
        badge: (
          <span className="inline-flex items-center gap-1.5">
            {t.archived && (
              <span className="px-1.5 py-[1px] rounded bg-raised font-mono text-[9.5px] text-faint">
                {tx("Archived")}
              </span>
            )}
            <ThreadStatusMini thread={t} />
          </span>
        ),
        run: () => {
          void selectThread(t.id);
          close();
        },
      }));

    const projectItems: PaletteItem[] = q
      ? projects
          .filter(
            (p) =>
              p.name.toLowerCase().includes(q) ||
              p.path.toLowerCase().includes(q),
          )
          .map((p) => ({
            id: `prj-${p.id}`,
            section: "projects" as const,
            label: p.name,
            secondary: p.gitBranch,
            icon: <FolderGit2 className="h-3.5 w-3.5" />,
            run: () => {
              void createThread(p.id);
              close();
            },
          }))
      : [];

    // When actively searching, prioritize Threads & Projects first!
    return q
      ? [...threadItems, ...projectItems, ...actionItems]
      : [...actionItems, ...threadItems];
  }, [
    q,
    theme,
    threadOrder,
    threads,
    projects,
    createThread,
    selectThread,
    setActiveView,
    setAddProjectModalOpen,
    setTheme,
    toggleInspector,
  ]);

  useEffect(() => {
    setSelectedIdx((prev) => (items.length === 0 ? 0 : Math.min(prev, items.length - 1)));
  }, [items.length]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (items.length > 0) setSelectedIdx((i) => (i + 1) % items.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (items.length > 0) setSelectedIdx((i) => (i - 1 + items.length) % items.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      const target = items[selectedIdx];
      if (target) target.run();
    }
  };

  const sections: { key: PaletteItem["section"]; title: string; list: { item: PaletteItem; globalIdx: number }[] }[] = [];
  items.forEach((item, globalIdx) => {
    const existing = sections.find((s) => s.key === item.section);
    if (existing) {
      existing.list.push({ item, globalIdx });
    } else {
      sections.push({
        key: item.section,
        title:
          item.section === "actions"
            ? "Actions"
            : item.section === "threads"
              ? "Threads"
              : "Projects",
        list: [{ item, globalIdx }],
      });
    }
  });

  return (
    <Modal open={open} onClose={close} ariaLabel={tx("Command Palette")}>
      {/* One-shot 60fps Matrix reveal sweep when opening the palette */}
      <AsciiMatrixSurface
        key={`palette-open-${pulseKey}`}
        mode="reveal"
        revealDurationMs={900}
        opacity={0.22}
      />

      {/* Living 60fps Matrix Search Header */}
      <div className="relative overflow-hidden flex items-center gap-2.5 px-3.5 h-12 bg-terminal border-b border-edge">
        <AsciiMatrixSurface mode="continuous" opacity={0.2} />
        <Search className="relative z-10 h-4 w-4 text-accent shrink-0" />
        <input
          autoFocus
          spellCheck={false}
          autoComplete="off"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setSelectedIdx(0);
          }}
          onKeyDown={handleKeyDown}
          placeholder={tx("Type a command, branch, or jump to a thread…")}
          className="relative z-10 flex-1 bg-transparent text-sm text-ink placeholder:text-faint focus:outline-none"
        />
        {q && (
          <div className="relative z-10 hidden sm:flex items-center gap-2 pr-1">
            <AsciiSignalBar width={20} height={8} tone="accent" />
            <DecodeText
              text={`${items.length} ${items.length === 1 ? "match" : "matches"}`}
              durationMs={220}
              className="font-mono text-[10.5px] text-accent tabular-nums"
            />
          </div>
        )}
        <span className="relative z-10">
          <Kbd>{tx("Esc")}</Kbd>
        </span>
      </div>

      {/* Results list with gliding hover + active keyboard selection */}
      <div className="relative z-10 max-h-[58vh] overflow-y-auto p-2 space-y-3">
        {items.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-8 px-4 text-center space-y-2.5">
            <AsciiSignalBar width={44} height={9} tone="accent" />
            <div className="text-xs text-muted">
              No matches for <span className="font-mono text-ink">"{query}"</span>
            </div>
            <button
              type="button"
              onClick={() => {
                void createThread();
                close();
              }}
              className="inline-flex items-center gap-1.5 h-7 px-3 rounded-lg border border-edge bg-raised hover:bg-raised-hover text-xs text-ink transition-colors cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5 text-accent" />
              <span>{tx("Start a new thread instead")}</span>
            </button>
          </div>
        ) : (
          <HoverGlideList>
            <div className="space-y-3">
              {sections.map((sec) => (
                <div key={sec.key} className="space-y-0.5">
                  <div className="px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.12em] text-faint">
                    {sec.title}
                  </div>
                  {sec.list.map(({ item, globalIdx }) => {
                    const isSelected = globalIdx === selectedIdx;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        data-glide-item
                        onMouseEnter={() => setSelectedIdx(globalIdx)}
                        onClick={item.run}
                        className={cn(
                          "relative overflow-hidden w-full flex items-center justify-between gap-2 px-2.5 h-10 sm:h-9 rounded-lg text-xs transition-colors cursor-pointer border",
                          isSelected
                            ? "bg-raised-hover border-accent/35 text-ink"
                            : "border-transparent text-ink/90 hover:text-ink",
                        )}
                      >
                        {isSelected && q && (
                          <AsciiMatrixSurface mode="continuous" opacity={0.12} />
                        )}
                        <span className="relative z-10 flex items-center gap-2.5 min-w-0">
                          <span
                            className={cn(
                              "shrink-0 transition-colors",
                              isSelected ? "text-accent" : "text-muted",
                            )}
                          >
                            {item.icon}
                          </span>
                          <span className="truncate">
                            <HighlightMatch text={item.label} query={query} />
                          </span>
                        </span>

                        <span className="relative z-10 flex items-center gap-2 shrink-0">
                          {item.badge}
                          {item.secondary && (
                            <span className="font-mono text-[10.5px] text-faint">
                              <HighlightMatch text={item.secondary} query={query} />
                            </span>
                          )}
                          {item.shortcut && <Kbd>{item.shortcut}</Kbd>}
                          {isSelected && !item.shortcut && (
                            <CornerDownLeft className="h-3 w-3 text-accent shrink-0" />
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </HoverGlideList>
        )}
      </div>

      {/* Subtle keyboard navigation footer */}
      <div className="relative z-10 flex items-center justify-between px-3.5 h-8 border-t border-edge bg-shell/60 text-[10.5px] text-faint select-none">
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1">
            <Kbd>↑↓</Kbd> Navigate
          </span>
          <span className="inline-flex items-center gap-1">
            <Kbd>↵</Kbd> Open
          </span>
        </div>
        <span className="font-mono text-[10px] opacity-75">{tx("ZetaCode Search")}</span>
      </div>
    </Modal>
  );
}
