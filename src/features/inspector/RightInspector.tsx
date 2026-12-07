import { useRef, useState, type PointerEvent } from "react";
import {
  BrainCircuit,
  Check,
  Copy,
  ExternalLink,
  FileCode2,
  FileDiff,
  FolderOpen,
  GitBranch,
  GitFork,
  History,
  Monitor,
  Plus,
  Sparkles,
  Terminal,
  X,
} from "lucide-react";
import {
  AsciiSignalBar,
  Badge,
  Button,
  DecodeText,
  Drawer,
  HoverGlideList,
  Kbd,
  ZetaLogo,
} from "../../components/ui";
import type { FileChange } from "../../core/contracts/types";
import { useSettingsStore } from "../../core/store/useSettingsStore";
import { useZetaStore, type InspectorTab } from "../../core/store/useZetaStore";
import { cn } from "../../lib/cn";
import { openInExternalEditor } from "../../lib/tauri";

function DiffViewer({
  file,
  projectPath,
}: {
  file: FileChange;
  projectPath?: string;
}) {
  const [copied, setCopied] = useState(false);
  const showToast = useZetaStore((s) => s.showToast);
  const defaultEditor = useSettingsStore((s) => s.defaultEditor);
  const lines = file.diff.split("\n");

  const handleCopy = () => {
    void navigator.clipboard?.writeText(file.diff);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  };

  const handleOpenEditor = () => {
    const fullPath =
      projectPath && !/^[A-Za-z]:|^\//.test(file.path)
        ? `${projectPath.replace(/\/$/, "")}/${file.path}`
        : file.path;
    void openInExternalEditor(fullPath, defaultEditor)
      .then((launched) =>
        showToast(
          launched
            ? `Opened ${file.path} in ${defaultEditor}`
            : `Run in Tauri desktop to open ${file.path} in ${defaultEditor}`,
        ),
      )
      .catch((err) => showToast(`Failed to open editor: ${String(err)}`));
  };

  let lineNo = 1;

  return (
    <div className="rounded-xl border border-edge bg-terminal overflow-hidden">
      {/* Pro file toolbar */}
      <div className="flex items-center justify-between gap-2 h-9 px-3 border-b border-edge bg-shell/70">
        <div className="flex items-center gap-2 min-w-0">
          <FileCode2 className="h-3.5 w-3.5 text-muted shrink-0" />
          <span className="font-mono text-[12px] text-ink/95 truncate">
            <DecodeText text={file.path} durationMs={260} />
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="flex items-center gap-1.5 font-mono text-[11px] tabular-nums">
            {file.additions > 0 && <span className="text-success">+{file.additions}</span>}
            {file.deletions > 0 && <span className="text-danger">-{file.deletions}</span>}
          </div>

          <div className="flex items-center gap-0.5 pl-1.5 border-l border-edge">
            <button
              type="button"
              onClick={handleCopy}
              title="Copy diff"
              className="flex items-center justify-center h-6 w-6 rounded-md text-faint hover:text-ink hover:bg-raised transition-colors cursor-pointer"
            >
              {copied ? <Check className="h-3 w-3 text-success" /> : <Copy className="h-3 w-3" />}
            </button>
            <button
              type="button"
              onClick={handleOpenEditor}
              title={`Open in ${defaultEditor}`}
              className="flex items-center justify-center h-6 w-6 rounded-md text-faint hover:text-ink hover:bg-raised transition-colors cursor-pointer"
            >
              <ExternalLink className="h-3 w-3" />
            </button>
          </div>
        </div>
      </div>

      {/* Numbered diff lines */}
      <div className="overflow-x-auto font-mono text-[12px] leading-[21px] py-1">
        {lines.map((line, idx) => {
          const isAdd = line.startsWith("+") && !line.startsWith("+++");
          const isDel = line.startsWith("-") && !line.startsWith("---");
          const isHunk = line.startsWith("@@");

          if (isHunk) {
            const m = line.match(/\+(\d+)/);
            if (m) lineNo = Number(m[1]);
          }

          const displayNo = isHunk ? "" : isDel ? "−" : String(lineNo++);

          return (
            <div
              key={idx}
              className={cn(
                "flex items-stretch min-w-max",
                isAdd && "bg-success-soft/75 text-success",
                isDel && "bg-danger-soft/75 text-danger",
                isHunk && "bg-raised/45 text-faint my-0.5",
                !isAdd && !isDel && !isHunk && "text-muted hover:bg-raised/30",
              )}
            >
              <span className="w-10 px-2 text-right text-[10.5px] text-faint/60 select-none shrink-0 border-r border-edge/50">
                {displayNo}
              </span>
              <span className="px-3 whitespace-pre flex-1">{line || " "}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function MockTerminalView({ projectPath }: { projectPath: string }) {
  return (
    <div className="h-full rounded-xl border border-edge bg-terminal p-3.5 font-mono text-[12px] leading-relaxed text-muted overflow-auto space-y-1.5">
      <div className="text-ink/90">
        PS {projectPath}&gt; <span className="text-accent">bun run tauri dev</span>
      </div>
      <div className="text-faint">$ tauri dev</div>
      <div className="text-faint">Running BeforeDevCommand (bun run dev)</div>
      <div className="text-success pt-1">VITE v8.4.1 ready in 225 ms</div>
      <div>
        <span className="text-success">➜</span> Local:{" "}
        <span className="text-accent underline">http://localhost:1420/</span>
      </div>
      <div className="text-faint pt-1">
        Running DevCommand (cargo run --no-default-features --color always --)
      </div>
      <div className="text-success">
        Finished dev profile [unoptimized + debuginfo] target(s) in 0.64s
      </div>
      <div className="text-ink/80">Running target\debug\zetacode.exe</div>
      <div className="flex items-center gap-2 pt-2 text-accent">
        <AsciiSignalBar width={32} height={8} tone="accent" />
        <span className="text-[11px] text-faint">watching workspace changes…</span>
      </div>
    </div>
  );
}

function PanelLauncher() {
  const thread = useZetaStore((s) =>
    s.activeThreadId ? s.threads[s.activeThreadId] : undefined,
  );
  const projects = useZetaStore((s) => s.projects);
  const setInspectorTab = useZetaStore((s) => s.setInspectorTab);
  const showToast = useZetaStore((s) => s.showToast);

  const project = projects.find((p) => p.id === thread?.projectId) ?? projects[0];

  const openItems: {
    id: string;
    label: string;
    shortcut: string;
    icon: typeof FileDiff;
    action: () => void;
  }[] = [
    {
      id: "changes",
      label: "Changes & Diffs",
      shortcut: "C",
      icon: FileDiff,
      action: () => setInspectorTab("diff"),
    },
    {
      id: "files",
      label: "File viewer",
      shortcut: "F",
      icon: FolderOpen,
      action: () => setInspectorTab("files"),
    },
    {
      id: "terminal",
      label: "Terminal",
      shortcut: "T",
      icon: Terminal,
      action: () => setInspectorTab("terminal"),
    },
    {
      id: "context",
      label: "Context & Handoff",
      shortcut: "H",
      icon: History,
      action: () => setInspectorTab("context"),
    },
    {
      id: "subq",
      label: "SubQ Audit",
      shortcut: "S",
      icon: Sparkles,
      action: () => {
        setInspectorTab("context");
        showToast("SubQ Savant context & delegation panel ready");
      },
    },
    {
      id: "worktree",
      label: "Git Worktree",
      shortcut: "W",
      icon: GitFork,
      action: () => showToast(`Active branch: ${thread?.branch ?? "main"}`),
    },
  ];

  const mockSubagents = [
    { id: "sa-1", title: "SubQ Audit: T3 Protocol & iOS Bridge", age: "12m" },
    { id: "sa-2", title: "SubQ Audit: Zeron Translucency & Shell", age: "1h" },
    { id: "sa-3", title: "SubQ Audit: Zeron ASCII Effort Shader", age: "1h" },
  ];

  return (
    <div className="mx-auto max-w-md py-4 px-2 space-y-6 select-none">
      {/* Workspace identity block */}
      <div className="space-y-2 px-2 text-xs text-muted">
        <div className="flex items-center gap-2.5">
          <Monitor className="h-3.5 w-3.5 text-faint shrink-0" />
          <span className="font-mono text-ink/90">LOCAL-PC</span>
        </div>
        <div className="flex items-center gap-2.5">
          <ZetaLogo size={14} className="text-accent" />
          <span className="font-medium text-ink">{project?.name ?? "ZetaCode"}</span>
        </div>
        <div className="flex items-center gap-2.5">
          <GitBranch className="h-3.5 w-3.5 text-faint shrink-0" />
          <span className="font-mono text-muted">{thread?.branch ?? "main"}</span>
        </div>
      </div>

      {/* Actions */}
      <div className="space-y-1">
        <div className="px-2 text-[11px] font-medium text-faint">Actions</div>
        <HoverGlideList>
          <button
            type="button"
            data-glide-item
            onClick={() => setInspectorTab("terminal")}
            className="w-full flex items-center justify-between gap-2.5 px-2 h-8 rounded-lg text-xs text-muted hover:text-ink transition-colors duration-150 cursor-pointer"
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Plus className="h-3.5 w-3.5 text-faint shrink-0" />
              <span className="truncate">Run dev server</span>
            </span>
            <span className="font-mono text-[10.5px] text-faint shrink-0">
              bun run tauri dev
            </span>
          </button>
        </HoverGlideList>
      </div>

      {/* Open tools with gliding hover wash */}
      <div className="space-y-0.5">
        <div className="px-2 pb-1 text-[11px] font-medium text-faint">Open</div>
        <HoverGlideList>
          <div className="space-y-0.5">
            {openItems.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  data-glide-item
                  onClick={item.action}
                  className="w-full flex items-center justify-between gap-2 px-2 h-8 rounded-lg text-[13px] text-ink/90 hover:text-ink transition-colors duration-150 cursor-pointer"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon className="h-3.5 w-3.5 text-muted shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  <Kbd>{item.shortcut}</Kbd>
                </button>
              );
            })}
          </div>
        </HoverGlideList>
      </div>

      {/* Delegated Subagents / Side chats tree */}
      <div className="space-y-1.5">
        <div className="px-2 text-[11px] font-medium text-faint">
          Subagents &amp; Side chats
        </div>
        <div className="px-2 space-y-1">
          <div className="flex items-center gap-2 text-xs text-ink font-medium">
            <ZetaLogo size={13} className="text-accent" />
            <span>{project?.name ?? "ZetaCode"}</span>
          </div>
          <div className="ml-2 pl-3 border-l border-edge space-y-1 pt-0.5">
            <div className="flex items-center gap-1.5 text-[11px] text-faint font-mono pb-0.5">
              <Monitor className="h-3 w-3" />
              <span>LOCAL-PC</span>
            </div>
            <HoverGlideList>
              <div className="space-y-0.5">
                {mockSubagents.map((sa) => (
                  <button
                    key={sa.id}
                    type="button"
                    data-glide-item
                    onClick={() => {
                      setInspectorTab("context");
                      showToast(`Inspecting ${sa.title}`);
                    }}
                    className="w-full flex items-center justify-between gap-2 px-2 h-7 rounded-md text-xs text-muted hover:text-ink transition-colors duration-150 cursor-pointer"
                  >
                    <span className="truncate">{sa.title}</span>
                    <span className="text-[11px] text-faint tabular-nums shrink-0">
                      {sa.age}
                    </span>
                  </button>
                ))}
              </div>
            </HoverGlideList>
          </div>
        </div>
      </div>
    </div>
  );
}

function InspectorBody() {
  const thread = useZetaStore((s) =>
    s.activeThreadId ? s.threads[s.activeThreadId] : undefined,
  );
  const projects = useZetaStore((s) => s.projects);
  const inspectorTab = useZetaStore((s) => s.inspectorTab);
  const selectedFilePath = useZetaStore((s) => s.selectedFilePath);
  const openInspectorFiles = useZetaStore((s) => s.openInspectorFiles);
  const setInspectorTab = useZetaStore((s) => s.setInspectorTab);
  const openFileInInspector = useZetaStore((s) => s.openFileInInspector);
  const closeInspectorFile = useZetaStore((s) => s.closeInspectorFile);
  const syncThreadGitDiffs = useZetaStore((s) => s.syncThreadGitDiffs);
  const setInspectorOpen = useZetaStore((s) => s.setInspectorOpen);

  const project = projects.find((p) => p.id === thread?.projectId) ?? projects[0];
  const files: FileChange[] = thread?.changedFiles ?? [];
  const activeFile =
    files.find((f) => f.path === selectedFilePath) ??
    files.find((f) => openInspectorFiles.includes(f.path)) ??
    null;

  const staticTabs: { id: InspectorTab; label: string; icon: typeof FileCode2 }[] = [
    { id: "terminal", label: "bun run tauri dev", icon: Terminal },
    { id: "context", label: "Context", icon: BrainCircuit },
  ];

  const swapKey = `${inspectorTab}-${activeFile?.path ?? ""}`;

  return (
    <div className="relative flex flex-col h-full w-full min-w-0 bg-shell text-ink overflow-hidden">
      {/* Flat 40px tab strip with closeable file tabs + static tabs + Launcher (+) */}
      <div className="relative z-10 flex items-center justify-between gap-1 h-10 px-1.5 border-b border-edge/60 shrink-0">
        <HoverGlideList className="min-w-0 overflow-x-auto">
          <div className="flex items-center gap-0.5">
            {openInspectorFiles.map((filePath) => {
              const name = filePath.split("/").pop() ?? filePath;
              const isActive = inspectorTab === "diff" && activeFile?.path === filePath;
              return (
                <div
                  key={filePath}
                  role="tab"
                  aria-selected={isActive}
                  data-glide-item
                  onClick={() => openFileInInspector(filePath)}
                  onMouseDown={(e) => {
                    if (e.button === 1) {
                      e.preventDefault();
                      closeInspectorFile(filePath);
                    }
                  }}
                  title={filePath}
                  className={cn(
                    "group inline-flex items-center gap-1.5 pl-2 pr-1 h-7 rounded-lg text-xs font-medium whitespace-nowrap transition-colors duration-150 cursor-pointer shrink-0",
                    isActive
                      ? "bg-raised-hover text-ink"
                      : "text-muted hover:text-ink",
                  )}
                >
                  <FileCode2 className="h-3.5 w-3.5 shrink-0 opacity-80" />
                  <span className="max-w-[130px] truncate">{name}</span>
                  <button
                    type="button"
                    aria-label={`Close ${name}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      closeInspectorFile(filePath);
                    }}
                    className={cn(
                      "flex items-center justify-center h-5 w-5 rounded hover:bg-raised-hover text-faint hover:text-ink transition-opacity shrink-0 cursor-pointer",
                      isActive
                        ? "opacity-80 hover:opacity-100"
                        : "opacity-0 group-hover:opacity-85 hover:!opacity-100",
                    )}
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              );
            })}

            {staticTabs.map((tab) => {
              const Icon = tab.icon;
              const active = inspectorTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  data-glide-item
                  onClick={() => setInspectorTab(tab.id)}
                  className={cn(
                    "inline-flex items-center gap-1.5 px-2.5 h-7 rounded-lg text-xs font-medium whitespace-nowrap transition-colors duration-150 cursor-pointer shrink-0",
                    active
                      ? "bg-raised-hover text-ink"
                      : "text-muted hover:text-ink",
                  )}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0 opacity-80" />
                  <span className="max-w-[140px] truncate">{tab.label}</span>
                </button>
              );
            })}

            <button
              type="button"
              data-glide-item
              onClick={() => setInspectorTab("launcher")}
              title="New panel tab / Launcher"
              className={cn(
                "flex items-center justify-center h-7 w-7 rounded-lg transition-colors duration-150 cursor-pointer shrink-0",
                inspectorTab === "launcher"
                  ? "bg-raised-hover text-ink"
                  : "text-muted hover:text-ink",
              )}
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>
        </HoverGlideList>

        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7 shrink-0"
          title="Close panel (Ctrl+J)"
          onClick={() => setInspectorOpen(false)}
        >
          <X className="h-3.5 w-3.5" />
        </Button>
      </div>

      {/* Animated Tab Content */}
      <div
        key={swapKey}
        className="relative z-10 flex-1 overflow-y-auto p-3 space-y-3.5 animate-[panelSwap_200ms_cubic-bezier(0.22,1,0.36,1)_both]"
      >
        {inspectorTab === "launcher" && <PanelLauncher />}

        {inspectorTab === "terminal" && (
          <MockTerminalView
            projectPath={project?.path ?? "C:/Users/Bryan/Desktop/ZetaCode"}
          />
        )}

        {inspectorTab === "diff" && (
          <>
            {!activeFile ? (
              <div className="py-10 text-center space-y-2">
                <p className="text-xs text-faint">No file open in this panel.</p>
                <Button
                  variant="secondary"
                  size="xs"
                  onClick={() => setInspectorTab("files")}
                >
                  Browse thread files
                </Button>
              </div>
            ) : (
              <DiffViewer file={activeFile} projectPath={project?.path} />
            )}
          </>
        )}

        {inspectorTab === "files" && (
          <div className="space-y-2">
            {thread && (
              <div className="flex items-center justify-between gap-2 px-1">
                <span className="font-mono text-[10.5px] uppercase tracking-wider text-faint">
                  Working tree ({files.length})
                </span>
                <Button
                  variant="secondary"
                  size="xs"
                  onClick={() => void syncThreadGitDiffs(thread.id)}
                >
                  <GitBranch className="h-3 w-3 text-accent" />
                  <span>Sync Git</span>
                </Button>
              </div>
            )}
            <HoverGlideList pillClassName="rounded-xl">
              <div className="space-y-1">
                {files.length === 0 ? (
                  <p className="text-xs text-faint py-8 text-center">
                    No modified files tracked yet.
                  </p>
                ) : (
                  files.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      data-glide-item
                      onClick={() => openFileInInspector(f.path)}
                      className="w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border border-edge bg-card/50 text-left transition-colors duration-150 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="font-mono text-xs text-ink truncate">{f.path}</div>
                        <div className="text-[11px] text-faint capitalize mt-0.5">{f.kind}</div>
                      </div>
                      <div className="flex items-center gap-1.5 font-mono text-xs shrink-0">
                        <span className="text-success">+{f.additions}</span>
                        <span className="text-danger">-{f.deletions}</span>
                      </div>
                    </button>
                  ))
                )}
              </div>
            </HoverGlideList>
          </div>
        )}

        {inspectorTab === "context" && thread && (
          <div className="space-y-3">
            <div className="rounded-xl border border-edge bg-card/60 p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-ink">Compact Context State</h3>
                <Badge variant="accent">
                  ~{thread.compactState.estimatedTokens.toLocaleString()} tokens
                </Badge>
              </div>
              <p className="text-xs text-muted leading-relaxed">
                {thread.compactState.goal}
              </p>
            </div>

            <div className="rounded-xl border border-edge bg-card/60 p-3.5 space-y-2">
              <h4 className="text-xs font-semibold text-ink">Key Decisions</h4>
              {thread.compactState.decisions.length === 0 ? (
                <p className="text-xs text-faint">None recorded yet.</p>
              ) : (
                <ul className="space-y-1.5 text-xs text-muted list-disc pl-4">
                  {thread.compactState.decisions.map((d, idx) => (
                    <li key={idx}>{d}</li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-xl border border-edge bg-card/60 p-3.5 space-y-2">
              <h4 className="text-xs font-semibold text-ink">Next Step</h4>
              <p className="text-xs text-muted">{thread.compactState.nextStep}</p>
            </div>

            <div className="rounded-xl border border-edge bg-card/60 p-3.5 space-y-2">
              <h4 className="text-xs font-semibold text-ink">Live Provider Sessions</h4>
              <div className="space-y-1.5">
                {Object.values(thread.providerSessions).map((ses) => (
                  <div
                    key={ses.provider}
                    className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-raised/60 text-xs"
                  >
                    <span className="font-medium text-ink">{ses.provider}</span>
                    <span className="font-mono text-[11px] text-faint truncate">
                      {ses.sessionId} · seq {ses.lastSeq}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function RightInspector() {
  const inspectorOpen = useZetaStore((s) => s.inspectorOpen);
  const inspectorExpanded = useZetaStore((s) => s.inspectorExpanded);
  const inspectorWidth = useZetaStore((s) => s.inspectorWidth);
  const inspectorPulseSeq = useZetaStore((s) => s.inspectorPulseSeq);
  const setInspectorOpen = useZetaStore((s) => s.setInspectorOpen);
  const setInspectorWidth = useZetaStore((s) => s.setInspectorWidth);

  const draggingRef = useRef(false);

  if (!inspectorOpen) return null;

  const onResizePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    draggingRef.current = true;
    const startX = e.clientX;
    const startW = inspectorWidth;
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";

    const onMove = (ev: globalThis.PointerEvent) => {
      if (!draggingRef.current) return;
      setInspectorWidth(startW - (ev.clientX - startX));
    };

    const onUp = () => {
      draggingRef.current = false;
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  return (
    <>
      {/* Desktop resizable inset card with accent focus pulse when opening files from chat */}
      <aside
        style={inspectorExpanded ? undefined : { width: `${inspectorWidth}px` }}
        className={cn(
          "hidden lg:flex relative shrink-0 border border-edge h-full rounded-xl overflow-hidden",
          inspectorExpanded && "flex-1 w-full min-w-0",
        )}
      >
        {/* Accent border pulse overlay whenever a file or tab is focused */}
        {inspectorPulseSeq > 0 && (
          <div
            key={`pulse-${inspectorPulseSeq}`}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-30 rounded-xl animate-[panelBorderPulse_560ms_ease-out_both]"
          />
        )}

        {!inspectorExpanded && (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize inspector"
            onPointerDown={onResizePointerDown}
            className="absolute top-0 left-0 -ml-1 w-2 h-full cursor-col-resize z-20 group flex justify-center"
          >
            <span className="w-0.5 h-full bg-transparent group-hover:bg-accent/70 transition-colors" />
          </div>
        )}
        <InspectorBody />
      </aside>

      {/* Mobile / Tablet right sheet (< lg) */}
      <div className="lg:hidden">
        <Drawer
          open={inspectorOpen}
          onClose={() => setInspectorOpen(false)}
          side="right"
          ariaLabel="Diff and Context Inspector"
        >
          <InspectorBody />
        </Drawer>
      </div>
    </>
  );
}
