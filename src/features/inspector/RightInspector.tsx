import {
  Suspense,
  lazy,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
} from "react";
import {
  AddIcon,
  AltArrowDownIcon,
  AltArrowUpIcon,
  BranchingPathsUpIcon,
  ChatRoundLineIcon,
  CheckCircleIcon,
  CodeSquareIcon,
  FolderIcon as SolarFolderIcon,
  GlobalIcon,
  HistoryIcon,
  MonitorIcon,
  ProgrammingIcon,
  RefreshIcon,
} from "@solar-icons/react/linear";
import {
  Check,
  Copy,
  ExternalLink,
  FileCode2,
  FileDiff,
  GitFork,
  Search,
  WrapText,
  X,
} from "lucide-react";
import {
  AsciiMatrixSurface,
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
import {
  useZetaStore,
  type ToolInspectorTab,
} from "../../core/store/useZetaStore";
import { cn } from "../../lib/cn";
import {
  beginUiInteraction,
  endUiInteraction,
  pulseUiInteraction,
} from "../../lib/perfMode";
import { detectLanguageLabel, highlightCodeLine } from "../../lib/syntaxHighlight";
import {
  detectLocalPortsNative,
  isTauriRuntime,
  openInExternalEditor,
  type LocalPort,
} from "../../lib/tauri";
import type { SideChatAttachment, SideChatSession } from "./SideChatPanel";

const BrowserPanel = lazy(() =>
  import("./BrowserPanel").then((m) => ({ default: m.BrowserPanel })),
);
const GitPanel = lazy(() =>
  import("./GitPanel").then((m) => ({ default: m.GitPanel })),
);
const IntegratedTerminal = lazy(() =>
  import("./IntegratedTerminal").then((m) => ({
    default: m.IntegratedTerminal,
  })),
);
const ProjectFilesPanel = lazy(() =>
  import("./ProjectFilesPanel").then((m) => ({ default: m.ProjectFilesPanel })),
);
const SearchPanel = lazy(() =>
  import("./SearchPanel").then((m) => ({ default: m.SearchPanel })),
);
const SideChatPanel = lazy(() =>
  import("./SideChatPanel").then((m) => ({ default: m.SideChatPanel })),
);

function DiffViewer({
  file,
  projectPath,
}: {
  file: FileChange;
  projectPath?: string;
}) {
  const [copied, setCopied] = useState(false);
  const [wrapLines, setWrapLines] = useState(false);
  const showToast = useZetaStore((s) => s.showToast);
  const defaultEditor = useSettingsStore((s) => s.defaultEditor);
  const langLabel = detectLanguageLabel(file.path);

  const parsedLines = useMemo(() => {
    let lineNo = 1;
    return file.diff.split("\n").map((line) => {
      const isAdd = line.startsWith("+") && !line.startsWith("+++");
      const isDel = line.startsWith("-") && !line.startsWith("---");
      const isHunk = line.startsWith("@@");
      if (isHunk) {
        const m = line.match(/\+(\d+)/);
        if (m) lineNo = Number(m[1]);
      }
      const displayNo = isHunk ? "···" : isDel ? "−" : String(lineNo++);
      const prefix = isAdd ? "+" : isDel ? "-" : "";
      const codeBody = isAdd || isDel ? line.slice(1) : line;
      const spans = isHunk ? null : highlightCodeLine(codeBody, file.path);
      return { line, isAdd, isDel, isHunk, displayNo, prefix, spans };
    });
  }, [file.diff, file.path]);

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

  return (
    <div className="flex flex-col h-full min-h-0 rounded-xl border border-edge bg-terminal overflow-hidden">
      {/* Matrix-tinted pro code toolbar */}
      <div className="relative overflow-hidden flex items-center justify-between gap-2 h-10 px-3 border-b border-edge bg-shell/85 shrink-0">
        <AsciiMatrixSurface
          mode="continuous"
          opacity={0.1}
          className="pointer-events-none"
        />
        <div className="relative z-10 flex items-center gap-2 min-w-0">
          <FileCode2 className="h-3.5 w-3.5 text-accent shrink-0" />
          <span className="font-mono text-[12px] text-ink font-medium truncate">
            <DecodeText text={file.path} durationMs={260} />
          </span>
          <Badge variant="muted" className="font-mono text-[10px] shrink-0">
            {langLabel}
          </Badge>
        </div>

        <div className="relative z-10 flex items-center gap-2 shrink-0">
          <div className="flex items-center gap-1.5 font-mono text-[11px] tabular-nums">
            {file.additions > 0 && <span className="text-success">+{file.additions}</span>}
            {file.deletions > 0 && <span className="text-danger">-{file.deletions}</span>}
          </div>

          <div className="flex items-center gap-0.5 pl-1.5 border-l border-edge">
            <button
              type="button"
              onClick={() => setWrapLines((w) => !w)}
              title="Toggle word wrap"
              className={cn(
                "flex items-center justify-center h-6 w-6 rounded-md transition-colors cursor-pointer",
                wrapLines
                  ? "bg-accent/15 text-accent"
                  : "text-faint hover:text-ink hover:bg-raised",
              )}
            >
              <WrapText className="h-3 w-3" />
            </button>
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

      {/* Full-height syntax-highlighted diff lines */}
      <div
        data-selection-source={`diff:${file.path}`}
        className="flex-1 min-h-0 overflow-auto font-mono text-[12px] leading-[22px] py-1.5"
      >
        {parsedLines.map((row, idx) => (
            <div
              key={idx}
              data-line-number={/^\d+$/.test(row.displayNo) ? row.displayNo : undefined}
              className={cn(
                "flex items-stretch",
                !wrapLines && "min-w-max",
                row.isAdd && "bg-success-soft/55 border-l-2 border-success/70",
                row.isDel && "bg-danger-soft/55 border-l-2 border-danger/70",
                row.isHunk && "bg-accent/8 text-accent/85 my-1 border-y border-edge/50",
                !row.isAdd && !row.isDel && !row.isHunk && "hover:bg-raised/30 border-l-2 border-transparent",
              )}
            >
              <span className="w-11 px-2 text-right text-[10.5px] text-faint/60 select-none shrink-0 border-r border-edge/40">
                {row.displayNo}
              </span>
              {row.isHunk ? (
                <span className="px-3 whitespace-pre flex-1 text-[11px]">{row.line}</span>
              ) : (
                <span
                  className={cn(
                    "px-3 flex-1 text-ink/95",
                    wrapLines ? "whitespace-pre-wrap break-all" : "whitespace-pre",
                  )}
                >
                  {row.prefix && (
                    <span
                      className={cn(
                        "inline-block w-3.5 select-none font-bold",
                        row.isAdd ? "text-success" : "text-danger",
                      )}
                    >
                      {row.prefix}
                    </span>
                  )}
                  {row.spans?.map((sp, sIdx) => (
                    <span key={sIdx} className={sp.className}>
                      {sp.text}
                    </span>
                  ))}
                </span>
              )}
            </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Zeron-style curved SVG tree connector (`╰─` with smooth 6px quadratic bend).
 * When `continues` is true, the vertical trunk continues downward to the next sibling.
 */
function TreeBranchSvg({ continues }: { continues: boolean }) {
  return (
    <svg
      width="18"
      height="28"
      viewBox="0 0 18 28"
      fill="none"
      aria-hidden="true"
      className="shrink-0 text-edge-strong pointer-events-none select-none"
    >
      {continues && (
        <path
          d="M 8.5 0 L 8.5 28"
          stroke="currentColor"
          strokeWidth="1.15"
        />
      )}
      <path
        d="M 8.5 0 L 8.5 8 Q 8.5 14 14.5 14 L 18 14"
        stroke="currentColor"
        strokeWidth="1.15"
        strokeLinecap="round"
      />
    </svg>
  );
}

function PanelLauncher({
  sideChats,
  onOpenSideChat,
  onCreateSideChat,
  onOpenPortUrl,
}: {
  sideChats: SideChatSession[];
  onOpenSideChat: (id: string) => void;
  onCreateSideChat: () => void;
  onOpenPortUrl: (url: string) => void;
}) {
  const thread = useZetaStore((s) =>
    s.activeThreadId ? s.threads[s.activeThreadId] : undefined,
  );
  const projects = useZetaStore((s) => s.projects);
  const setInspectorTab = useZetaStore((s) => s.setInspectorTab);
  const forkThread = useZetaStore((s) => s.forkThread);
  const terminalFavorites = useSettingsStore((s) => s.terminalFavorites);
  const [showAllSideChats, setShowAllSideChats] = useState(false);
  const [livePorts, setLivePorts] = useState<LocalPort[]>([]);
  const [scanningPorts, setScanningPorts] = useState(false);

  const scanPorts = () => {
    if (!isTauriRuntime()) return;
    setScanningPorts(true);
    void detectLocalPortsNative()
      .then((ports) => setLivePorts(ports))
      .catch(() => {})
      .finally(() => setScanningPorts(false));
  };

  useEffect(() => {
    scanPorts();
  }, []);

  const project = projects.find((p) => p.id === thread?.projectId) ?? projects[0];
  const visibleSideChats = showAllSideChats ? sideChats : sideChats.slice(0, 5);
  const hiddenCount = Math.max(0, sideChats.length - 5);

  const openItems: {
    id: string;
    label: string;
    shortcut: string;
    icon: React.ComponentType<{ className?: string }>;
    action: () => void;
  }[] = [
    {
      id: "browser",
      label: "Browser",
      shortcut: "B",
      icon: GlobalIcon,
      action: () => setInspectorTab("browser"),
    },
    {
      id: "files",
      label: "File viewer",
      shortcut: "F",
      icon: SolarFolderIcon,
      action: () => setInspectorTab("files"),
    },
    {
      id: "search",
      label: "Search files",
      shortcut: "⇧F",
      icon: Search,
      action: () => setInspectorTab("search"),
    },
    {
      id: "terminal",
      label: "Terminal",
      shortcut: "T",
      icon: ProgrammingIcon,
      action: () => setInspectorTab("terminal"),
    },
    {
      id: "sidechat",
      label: "Side chat",
      shortcut: "S",
      icon: ChatRoundLineIcon,
      action: onCreateSideChat,
    },
    {
      id: "fork",
      label: "Fork chat",
      shortcut: "K",
      icon: GitFork,
      action: () => {
        if (thread) void forkThread(thread.id);
      },
    },
    {
      id: "git",
      label: "Git & GitHub",
      shortcut: "G",
      icon: BranchingPathsUpIcon,
      action: () => setInspectorTab("git"),
    },
    {
      id: "changes",
      label: "Changes",
      shortcut: "C",
      icon: FileDiff,
      action: () => setInspectorTab("diff"),
    },
    {
      id: "context",
      label: "History & Context",
      shortcut: "H",
      icon: HistoryIcon,
      action: () => setInspectorTab("context"),
    },
  ];

  return (
    <div className="mx-auto max-w-md py-4 px-2 space-y-6 select-none">
      {/* Workspace identity block */}
      <div className="space-y-2 px-2 text-xs text-muted">
        <div className="flex items-center gap-2.5">
          <MonitorIcon className="h-3.5 w-3.5 text-faint shrink-0" />
          <span className="font-mono text-ink/90">LOCAL-PC</span>
        </div>
        <div className="flex items-center gap-2.5">
          <ZetaLogo size={14} className="text-accent" />
          <span className="font-medium text-ink">{project?.name ?? "ZetaCode"}</span>
        </div>
        <div className="flex items-center gap-2.5">
          <BranchingPathsUpIcon className="h-3.5 w-3.5 text-faint shrink-0" />
          <span className="font-mono text-muted">{thread?.branch ?? "main"}</span>
        </div>
      </div>

      {/* Actions */}
      <div className="space-y-1">
        <div className="px-2 text-[11px] font-medium text-faint">Actions</div>
        <HoverGlideList>
          <div className="space-y-0.5">
            {terminalFavorites.slice(0, 2).map((fav) => (
              <button
                key={fav.id}
                type="button"
                data-glide-item
                onClick={() => setInspectorTab("terminal")}
                className="w-full flex items-center justify-between gap-2.5 px-2 h-8 rounded-lg text-xs text-muted hover:text-ink transition-colors duration-150 cursor-pointer"
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <CodeSquareIcon className="h-3.5 w-3.5 text-faint shrink-0" />
                  <span className="truncate">{fav.label}</span>
                </span>
                <span className="font-mono text-[10.5px] text-faint shrink-0 truncate max-w-[140px]">
                  {fav.command}
                </span>
              </button>
            ))}
            <button
              type="button"
              data-glide-item
              onClick={() => setInspectorTab("terminal")}
              className="w-full flex items-center gap-2.5 px-2 h-8 rounded-lg text-xs text-faint hover:text-ink transition-colors duration-150 cursor-pointer"
            >
              <AddIcon className="h-3.5 w-3.5 shrink-0" />
              <span>Add action</span>
            </button>
          </div>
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
                    <Icon className="h-4 w-4 text-muted shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  <Kbd>{item.shortcut}</Kbd>
                </button>
              );
            })}
          </div>
        </HoverGlideList>
      </div>

      {/* Live Local Ports section */}
      {isTauriRuntime() && (
        <div className="space-y-1">
          <div className="flex items-center justify-between px-2 pb-0.5">
            <span className="text-[11px] font-medium text-faint">Ports</span>
            <button
              type="button"
              onClick={scanPorts}
              title="Refresh active local ports"
              className="flex items-center justify-center h-5 w-5 rounded-md text-faint hover:text-ink hover:bg-raised/60 transition-colors cursor-pointer"
            >
              <RefreshIcon
                className={cn("w-3 h-3", scanningPorts && "animate-spin")}
              />
            </button>
          </div>
          {livePorts.length === 0 ? (
            <div className="px-2 py-1 text-[11.5px] text-faint">
              {scanningPorts ? "Scanning local ports…" : "No active dev servers detected"}
            </div>
          ) : (
            <div className="flex flex-wrap gap-1.5 px-2">
              {livePorts.map((lp) => (
                <button
                  key={lp.port}
                  type="button"
                  onClick={() => onOpenPortUrl(lp.url)}
                  title={`Open ${lp.url} in Browser`}
                  className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-raised/60 hover:bg-raised border border-edge/70 text-[11.5px] font-mono text-ink/90 hover:text-ink transition-colors cursor-pointer"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-success shrink-0" />
                  <span>:{lp.port}</span>
                  <span className="text-[10.5px] text-faint">{lp.label}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Zeron-style Side chats tree with curved SVG branches */}
      <div className="space-y-1">
        <div className="px-2 pb-0.5 text-[11px] font-medium text-faint">Side chats</div>
        <div className="px-1.5">
          {/* Project root node */}
          <div className="flex items-center gap-2 h-7 px-1 text-xs text-ink font-medium">
            <span className="flex items-center justify-center w-[18px] h-[18px] rounded-[5px] bg-accent/15 text-accent shrink-0">
              <ZetaLogo size={12} />
            </span>
            <span className="truncate">{project?.name ?? "ZetaCode"}</span>
          </div>

          {/* Device child node with curved connector from project */}
          <div className="flex items-center h-7 pl-1">
            <TreeBranchSvg continues={false} />
            <div className="flex items-center gap-2 pl-1 min-w-0">
              <span className="flex items-center justify-center w-[18px] h-[18px] rounded-[5px] bg-raised border border-edge text-muted shrink-0">
                <MonitorIcon className="w-3 h-3" />
              </span>
              <span className="font-mono text-[11.5px] font-medium text-ink/90 truncate">
                LOCAL-PC
              </span>
            </div>
          </div>

          {/* Side chat rows with curved SVG branches descending from Device */}
          <div className="pl-[23px]">
            {visibleSideChats.length === 0 ? (
              <div className="flex items-center h-7">
                <TreeBranchSvg continues={false} />
                <button
                  type="button"
                  onClick={onCreateSideChat}
                  className="flex-1 flex items-center gap-2 h-7 px-2 rounded-lg text-xs text-faint hover:text-ink hover:bg-raised/60 transition-colors cursor-pointer"
                >
                  <AddIcon className="h-3.5 w-3.5 shrink-0" />
                  <span>Start a side chat</span>
                </button>
              </div>
            ) : (
              <>
                {visibleSideChats.map((sc, idx) => {
                  const hasNext =
                    idx < visibleSideChats.length - 1 || hiddenCount > 0;
                  return (
                    <div key={sc.id} className="flex items-center h-7">
                      <TreeBranchSvg continues={hasNext} />
                      <button
                        type="button"
                        onClick={() => onOpenSideChat(sc.id)}
                        className="group flex-1 min-w-0 flex items-center justify-between gap-2 h-7 px-2 rounded-lg text-left hover:bg-raised/65 transition-colors cursor-pointer"
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <span className="flex items-center justify-center w-4 h-4 rounded-[4px] bg-raised/80 text-muted group-hover:text-ink shrink-0">
                            <ChatRoundLineIcon className="w-3 h-3" />
                          </span>
                          <span className="text-[12.5px] text-ink/90 group-hover:text-ink truncate">
                            {sc.title}
                          </span>
                        </span>
                        {sc.messages.length > 0 ? (
                          <CheckCircleIcon className="w-3.5 h-3.5 text-success shrink-0" />
                        ) : (
                          <span className="text-[10.5px] font-mono text-faint shrink-0">
                            new
                          </span>
                        )}
                      </button>
                    </div>
                  );
                })}

                {hiddenCount > 0 && (
                  <div className="flex items-center h-7">
                    <TreeBranchSvg continues={false} />
                    <button
                      type="button"
                      onClick={() => setShowAllSideChats((v) => !v)}
                      className="flex-1 flex items-center gap-1.5 h-7 px-2 rounded-lg text-[11.5px] text-faint hover:text-ink hover:bg-raised/50 transition-colors cursor-pointer"
                    >
                      {showAllSideChats ? (
                        <>
                          <AltArrowUpIcon className="w-3 h-3" />
                          <span>Show less</span>
                        </>
                      ) : (
                        <>
                          <AltArrowDownIcon className="w-3 h-3" />
                          <span>Show {hiddenCount} more</span>
                        </>
                      )}
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function InspectorBody() {
  const adapter = useZetaStore((s) => s.adapter);
  const thread = useZetaStore((s) =>
    s.activeThreadId ? s.threads[s.activeThreadId] : undefined,
  );
  const projects = useZetaStore((s) => s.projects);
  const inspectorTab = useZetaStore((s) => s.inspectorTab);
  const inspectorPulseSeq = useZetaStore((s) => s.inspectorPulseSeq);
  const selectedFilePath = useZetaStore((s) => s.selectedFilePath);
  const openInspectorFiles = useZetaStore((s) => s.openInspectorFiles);
  const openInspectorTabs = useZetaStore((s) => s.openInspectorTabs);
  const setInspectorTab = useZetaStore((s) => s.setInspectorTab);
  const closeInspectorTab = useZetaStore((s) => s.closeInspectorTab);
  const openFileInInspector = useZetaStore((s) => s.openFileInInspector);
  const closeInspectorFile = useZetaStore((s) => s.closeInspectorFile);
  const syncThreadGitDiffs = useZetaStore((s) => s.syncThreadGitDiffs);
  const setInspectorOpen = useZetaStore((s) => s.setInspectorOpen);
  const sendMessage = useZetaStore((s) => s.sendMessage);
  const setActiveView = useZetaStore((s) => s.setActiveView);
  const showToast = useZetaStore((s) => s.showToast);

  const project = projects.find((p) => p.id === thread?.projectId) ?? projects[0];
  const projectPath = project?.path ?? "C:/Users/Bryan/Desktop/ZetaCode";
  const files: FileChange[] = thread?.changedFiles ?? [];
  const activeFile =
    files.find((f) => f.path === selectedFilePath) ??
    files.find((f) => openInspectorFiles.includes(f.path)) ??
    null;

  const handleDispatchPromptToChat = (prompt: string) => {
    setActiveView("chat");
    void sendMessage(prompt);
    showToast("Sent task to active chat thread");
  };

  const [filesInitialPath, setFilesInitialPath] = useState<string | null>(null);
  const [browserInitialUrl, setBrowserInitialUrl] = useState<string | null>(null);
  const [activeViewedFile, setActiveViewedFile] = useState<{
    relativePath: string;
    content: string;
  } | null>(null);

  const activeContextFile: SideChatAttachment | null = activeViewedFile
    ? {
        label: activeViewedFile.relativePath,
        content: activeViewedFile.content,
        kind: "file",
      }
    : activeFile
      ? {
          label: activeFile.path,
          content: activeFile.diff,
          kind: "diff",
        }
      : null;

  const handleOpenPortUrl = (url: string) => {
    setBrowserInitialUrl(url);
    setInspectorTab("browser");
  };

  const handleReferenceFileInChat = (relativePath: string) => {
    void navigator.clipboard?.writeText(`@${relativePath}`);
    showToast(`Copied @${relativePath} to clipboard`);
  };

  const handleCopySearchRef = (refText: string) => {
    void navigator.clipboard?.writeText(refText);
    showToast(`Copied ${refText} to clipboard`);
  };

  const handleOpenSearchResultInFiles = (relativePath: string) => {
    setFilesInitialPath(relativePath);
    setInspectorTab("files");
  };

  const parentId = thread?.id ?? "default";
  const [sideChats, setSideChats] = useState<SideChatSession[]>([
    {
      id: "sc-initial",
      parentThreadId: parentId,
      title: "Quick scratchpad",
      updatedAt: new Date().toISOString(),
      messages: [],
    },
  ]);
  const [activeSideChatId, setActiveSideChatId] = useState<string | null>("sc-initial");

  const handleCreateSideChat = () => {
    const id = `sc-${Date.now()}`;
    const next: SideChatSession = {
      id,
      parentThreadId: parentId,
      title: `Side chat ${sideChats.length + 1}`,
      updatedAt: new Date().toISOString(),
      messages: [],
    };
    setSideChats((prev) => [next, ...prev]);
    setActiveSideChatId(id);
    setInspectorTab("sidechat");
  };

  const handleDeleteSideChat = (id: string) => {
    setSideChats((prev) => {
      const remaining = prev.filter((c) => c.id !== id);
      if (activeSideChatId === id) {
        setActiveSideChatId(remaining[0]?.id ?? null);
      }
      return remaining;
    });
  };

  useEffect(() => {
    const unsubscribe = adapter.subscribe((event) => {
      if (event.type !== "text_delta" && event.type !== "turn_completed") {
        return;
      }

      setSideChats((prev) => {
        const hasMatch = prev.some((c) => c.backendThreadId === event.threadId);
        if (!hasMatch) return prev;

        return prev.map((c) => {
          if (c.backendThreadId !== event.threadId) return c;

          if (event.type === "text_delta") {
            const idx = c.messages.findIndex((m) => m.id === event.messageId);
            if (idx !== -1) {
              const nextMsgs = c.messages.map((m, i) =>
                i === idx ? { ...m, content: m.content + event.delta } : m,
              );
              return { ...c, messages: nextMsgs, streaming: true };
            }
            // Fallback: append to last assistant message if ids differ
            const lastIdx = c.messages.length - 1;
            if (lastIdx >= 0 && c.messages[lastIdx].role === "assistant") {
              const nextMsgs = c.messages.map((m, i) =>
                i === lastIdx ? { ...m, content: m.content + event.delta } : m,
              );
              return { ...c, messages: nextMsgs, streaming: true };
            }
            return c;
          }

          // turn_completed
          if (event.status === "error") {
            const lastIdx = c.messages.length - 1;
            const errNote = "\n[Turn ended with an error]";
            const nextMsgs =
              lastIdx >= 0 && c.messages[lastIdx].role === "assistant"
                ? c.messages.map((m, i) =>
                    i === lastIdx && !m.content.includes(errNote)
                      ? { ...m, content: m.content + errNote }
                      : m,
                  )
                : c.messages;
            return {
              ...c,
              messages: nextMsgs,
              streaming: false,
              updatedAt: new Date().toISOString(),
            };
          }

          return { ...c, streaming: false, updatedAt: new Date().toISOString() };
        });
      });
    });

    return () => unsubscribe();
  }, [adapter]);

  const handleSendSideMessage = async (
    sideChatId: string,
    text: string,
    attachment?: SideChatAttachment | null,
  ) => {
    const now = new Date().toISOString();
    const targetSession = sideChats.find((c) => c.id === sideChatId);
    const provider = thread?.activeProvider ?? "claude";
    const model = thread?.activeModel ?? "claude-sonnet-4-6";
    const reasoningLevel = thread?.reasoningLevel ?? "medium";

    let backendThreadId = targetSession?.backendThreadId;
    if (!backendThreadId) {
      try {
        const created = await adapter.createThread({
          projectId: project?.id ?? "proj-1",
          provider,
          model,
          title: `[Side] ${text.slice(0, 32)}`,
        });
        backendThreadId = created.id;
      } catch (err) {
        showToast(
          `Side chat error: ${err instanceof Error ? err.message : String(err)}`,
        );
        return;
      }
    }

    const promptToSend = attachment
      ? `Context (${attachment.kind}: ${attachment.label}):\n\`\`\`\n${attachment.content.slice(0, 6000)}\n\`\`\`\n\n${text}`
      : text;

    try {
      const { userMessage, assistantMessage } = await adapter.sendMessage({
        threadId: backendThreadId,
        content: promptToSend,
        provider,
        model,
        reasoningLevel,
        accessMode: "supervised",
        planMode: false,
      });

      const uiUserMsg = {
        id: userMessage.id,
        role: "user" as const,
        content: text,
        createdAt: now,
        attachedLabel: attachment?.label,
      };
      const uiAssistantMsg = {
        id: assistantMessage.id,
        role: "assistant" as const,
        content: "",
        createdAt: now,
      };

      setSideChats((prev) =>
        prev.map((c) =>
          c.id === sideChatId
            ? {
                ...c,
                backendThreadId,
                streaming: true,
                title: c.messages.length === 0 ? text.slice(0, 28) : c.title,
                updatedAt: now,
                messages: [...c.messages, uiUserMsg, uiAssistantMsg],
              }
            : c,
        ),
      );
    } catch (err) {
      showToast(
        `Side chat failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  };

  const toolTabMeta: Record<
    ToolInspectorTab,
    { label: string; icon: React.ComponentType<{ className?: string }>; badge?: number }
  > = {
    terminal: { label: "Terminal", icon: ProgrammingIcon },
    git: {
      label: "Git",
      icon: BranchingPathsUpIcon,
      badge: files.length > 0 ? files.length : undefined,
    },
    files: { label: "Files", icon: SolarFolderIcon },
    search: { label: "Search", icon: Search },
    browser: { label: "Browser", icon: GlobalIcon },
    sidechat: { label: "Side chat", icon: ChatRoundLineIcon },
    context: { label: "History", icon: HistoryIcon },
  };

  const isFullHeightTab =
    inspectorTab === "terminal" ||
    inspectorTab === "git" ||
    inspectorTab === "files" ||
    inspectorTab === "search" ||
    inspectorTab === "browser" ||
    inspectorTab === "sidechat" ||
    inspectorTab === "diff";

  return (
    <div className="relative flex flex-col h-full w-full min-w-0 bg-shell text-ink overflow-hidden">
      {/* Row 1: Dynamic Closeable Sidepanel Tool Tabs (open only what you need via +) */}
      <div className="relative z-10 flex items-center justify-between gap-1.5 h-10 px-2 border-b border-edge/70 bg-shell/95 shrink-0">
        <div className="flex items-center gap-1 min-w-0 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {openInspectorTabs.map((tabId) => {
            const tab = toolTabMeta[tabId];
            const Icon = tab.icon;
            const active = inspectorTab === tabId;
            return (
              <div
                key={tabId}
                role="tab"
                aria-selected={active}
                onClick={() => setInspectorTab(tabId)}
                onMouseDown={(e) => {
                  if (e.button === 1) {
                    e.preventDefault();
                    closeInspectorTab(tabId);
                  }
                }}
                title={`${tab.label} (middle-click to close)`}
                className={cn(
                  "group relative overflow-hidden inline-flex items-center gap-1.5 pl-2.5 pr-1 h-7 rounded-lg text-[11.5px] font-medium whitespace-nowrap transition-all duration-150 cursor-pointer shrink-0 border",
                  active
                    ? "bg-accent/14 text-accent border-accent/35 shadow-[0_0_12px_-4px_var(--zc-accent)]"
                    : "text-muted hover:text-ink hover:bg-raised/60 border-transparent",
                )}
              >
                {active && (
                  <AsciiMatrixSurface
                    mode="continuous"
                    opacity={0.14}
                    className="pointer-events-none"
                  />
                )}
                <Icon className="relative z-10 h-3.5 w-3.5 shrink-0" />
                <span className="relative z-10">{tab.label}</span>
                {tab.badge !== undefined && (
                  <span className="relative z-10 px-1 py-0 rounded bg-accent/20 text-accent font-mono text-[10px] leading-4">
                    {tab.badge}
                  </span>
                )}
                <button
                  type="button"
                  aria-label={`Close ${tab.label}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    closeInspectorTab(tabId);
                  }}
                  className={cn(
                    "relative z-10 flex items-center justify-center h-4.5 w-4.5 rounded hover:bg-raised-hover text-faint hover:text-ink transition-opacity shrink-0 cursor-pointer",
                    active
                      ? "opacity-75 hover:opacity-100"
                      : "opacity-0 group-hover:opacity-85 hover:!opacity-100",
                  )}
                >
                  <X className="h-2.5 w-2.5" />
                </button>
              </div>
            );
          })}

          <button
            type="button"
            onClick={() => setInspectorTab("launcher")}
            title="Open a panel tab (Terminal, Git & GitHub, Files, Context)"
            className={cn(
              "flex items-center justify-center h-7 w-7 rounded-lg transition-colors duration-150 cursor-pointer shrink-0 border",
              inspectorTab === "launcher"
                ? "bg-accent/14 text-accent border-accent/35"
                : "text-muted hover:text-ink hover:bg-raised/60 border-transparent",
            )}
          >
            <AddIcon className="h-3.5 w-3.5" />
          </button>
        </div>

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

      {/* Row 2: Dedicated Open Code / Diff File Tabs Strip (only shown when files are open) */}
      {openInspectorFiles.length > 0 && (
        <div className="relative z-10 flex items-center gap-1 px-2 py-1 border-b border-edge/50 bg-bg/35 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden shrink-0">
          <span className="text-[10px] font-mono uppercase tracking-wider text-faint px-1 shrink-0">
            Open
          </span>
          {openInspectorFiles.map((filePath) => {
            const name = filePath.split("/").pop() ?? filePath;
            const isActive = inspectorTab === "diff" && activeFile?.path === filePath;
            return (
              <div
                key={filePath}
                role="tab"
                aria-selected={isActive}
                onClick={() => openFileInInspector(filePath)}
                onMouseDown={(e) => {
                  if (e.button === 1) {
                    e.preventDefault();
                    closeInspectorFile(filePath);
                  }
                }}
                title={filePath}
                className={cn(
                  "group relative overflow-hidden inline-flex items-center gap-1.5 pl-2 pr-1 h-6 rounded-md text-[11px] font-mono whitespace-nowrap transition-colors duration-150 cursor-pointer shrink-0 border",
                  isActive
                    ? "bg-accent/14 text-accent border-accent/35"
                    : "bg-raised/40 text-muted hover:text-ink border-edge/50",
                )}
              >
                <FileCode2 className="h-3 w-3 shrink-0 opacity-85" />
                <span className="max-w-[140px] truncate">{name}</span>
                <button
                  type="button"
                  aria-label={`Close ${name}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    closeInspectorFile(filePath);
                  }}
                  className="flex items-center justify-center h-4 w-4 rounded hover:bg-raised-hover text-faint hover:text-ink transition-opacity shrink-0 cursor-pointer"
                >
                  <X className="h-2.5 w-2.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Tab Content (lazy-loaded panels, kept mounted without key-remounting) */}
      <div
        className={cn(
          "relative z-10 flex-1 min-h-0 p-3",
          isFullHeightTab ? "flex flex-col overflow-hidden" : "overflow-y-auto space-y-3.5",
        )}
      >
        <Suspense
          fallback={
            <div className="flex-1 flex items-center justify-center text-xs font-mono text-faint">
              Loading panel…
            </div>
          }
        >
        {inspectorTab === "launcher" && (
          <PanelLauncher
            sideChats={sideChats}
            onOpenSideChat={(id) => {
              setActiveSideChatId(id);
              setInspectorTab("sidechat");
            }}
            onCreateSideChat={handleCreateSideChat}
            onOpenPortUrl={handleOpenPortUrl}
          />
        )}

        {inspectorTab === "browser" && (
          <BrowserPanel initialUrl={browserInitialUrl} />
        )}

        {inspectorTab === "sidechat" && (
          <SideChatPanel
            parentThreadId={parentId}
            activeSideChatId={activeSideChatId}
            sideChats={sideChats}
            activeContextFile={activeContextFile}
            onSelectSideChat={setActiveSideChatId}
            onCreateSideChat={handleCreateSideChat}
            onDeleteSideChat={handleDeleteSideChat}
            onSendSideMessage={(id, text, att) =>
              void handleSendSideMessage(id, text, att)
            }
            onSendToMainChat={handleDispatchPromptToChat}
          />
        )}

        {inspectorTab === "terminal" && (
          <IntegratedTerminal
            projectPath={projectPath}
            onSendToChat={handleDispatchPromptToChat}
            autoFocusTrigger={inspectorPulseSeq}
          />
        )}

        {inspectorTab === "git" && (
          <GitPanel
            projectPath={projectPath}
            changes={files}
            onRefreshDiffs={
              thread ? () => void syncThreadGitDiffs(thread.id) : undefined
            }
            onSelectChange={(change) => openFileInInspector(change.path)}
            onSendToChat={handleDispatchPromptToChat}
            onOpenTerminal={() => setInspectorTab("terminal")}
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
                  onClick={() => setInspectorTab("git")}
                >
                  Browse Git changes
                </Button>
              </div>
            ) : (
              <DiffViewer file={activeFile} projectPath={project?.path} />
            )}
          </>
        )}

        {inspectorTab === "files" && (
          <ProjectFilesPanel
            projectPath={projectPath}
            initialFilePath={filesInitialPath}
            onReferenceInChat={handleReferenceFileInChat}
            onActiveFileChange={setActiveViewedFile}
          />
        )}

        {inspectorTab === "search" && (
          <SearchPanel
            projectPath={projectPath}
            autoFocusTrigger={inspectorPulseSeq}
            onOpenInFiles={handleOpenSearchResultInFiles}
            onCopyReference={handleCopySearchRef}
          />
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
        </Suspense>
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

  const asideRef = useRef<HTMLElement>(null);
  const draggingRef = useRef(false);
  const liveWidthRef = useRef(inspectorWidth);
  const [isDragging, setIsDragging] = useState(false);
  const [expandBurstKey, setExpandBurstKey] = useState(0);
  const prevExpandedRef = useRef(inspectorExpanded);
  const prevOpenRef = useRef(inspectorOpen);

  useEffect(() => {
    if (inspectorOpen !== prevOpenRef.current) {
      prevOpenRef.current = inspectorOpen;
      pulseUiInteraction(220);
    }
  }, [inspectorOpen]);

  useEffect(() => {
    if (inspectorExpanded !== prevExpandedRef.current) {
      if (inspectorExpanded) {
        // Trigger Matrix shockwave right after width transition settles (no simultaneous overlap)
        window.setTimeout(() => setExpandBurstKey((k) => k + 1), 180);
      }
      pulseUiInteraction(220);
    }
    prevExpandedRef.current = inspectorExpanded;
  }, [inspectorExpanded]);

  const onResizePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);

    draggingRef.current = true;
    setIsDragging(true);
    beginUiInteraction();

    const startX = e.clientX;
    const startW = inspectorWidth;
    liveWidthRef.current = startW;
    let latestX = startX;
    let rafId: number | null = null;

    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";

    const maxW = Math.max(420, window.innerWidth - 360);

    const flushWidth = () => {
      rafId = null;
      if (!draggingRef.current) return;
      const clamped = Math.max(
        300,
        Math.min(maxW, Math.round(startW - (latestX - startX))),
      );
      if (clamped === liveWidthRef.current) return;
      liveWidthRef.current = clamped;
      if (asideRef.current) asideRef.current.style.width = `${clamped}px`;
    };

    const onMove = (ev: globalThis.PointerEvent) => {
      if (!draggingRef.current) return;
      latestX = ev.clientX;
      if (rafId === null) {
        rafId = window.requestAnimationFrame(flushWidth);
      }
    };

    const onUp = () => {
      draggingRef.current = false;
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      setIsDragging(false);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      setInspectorWidth(liveWidthRef.current);
      endUiInteraction(80);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  };

  return (
    <>
      {/* Desktop resizable inset card — rAF-coalesced, CSS-contained, zero drag lag */}
      <aside
        ref={asideRef}
        aria-hidden={!inspectorOpen}
        style={
          !inspectorOpen
            ? { width: "0px" }
            : inspectorExpanded
              ? undefined
              : { width: `${inspectorWidth}px` }
        }
        className={cn(
          "zc-pane hidden lg:flex relative shrink-0 h-full rounded-xl overflow-hidden",
          !isDragging &&
            "transition-[width,flex,opacity,margin] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]",
          !inspectorOpen
            ? "opacity-0 pointer-events-none border-0 ml-0"
            : inspectorExpanded
              ? "flex-1 w-full min-w-0 opacity-100 ml-0 border border-accent/35"
              : "opacity-100 ml-1 border border-edge",
        )}
      >
        {/* Block iframe pointer-stealing during drag */}
        {isDragging && <div className="fixed inset-0 z-50 cursor-col-resize" />}

        {/* One-shot Matrix radial shockwave when expanding to full workspace */}
        {expandBurstKey > 0 && inspectorOpen && inspectorExpanded && (
          <AsciiMatrixSurface
            key={`expand-burst-${expandBurstKey}`}
            mode="radial-reveal"
            revealDurationMs={950}
            opacity={0.28}
            className="pointer-events-none z-40"
          />
        )}

        {/* Accent border pulse overlay whenever a file or tab is focused */}
        {inspectorOpen && inspectorPulseSeq > 0 && (
          <div
            key={`pulse-${inspectorPulseSeq}`}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-30 rounded-xl animate-[panelBorderPulse_560ms_ease-out_both]"
          />
        )}

        {inspectorOpen && !inspectorExpanded && (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize inspector (double-click to reset)"
            onPointerDown={onResizePointerDown}
            onDoubleClick={() => setInspectorWidth(440)}
            className="absolute top-0 left-0 -ml-2 w-4 h-full cursor-col-resize z-20 group flex justify-center touch-none"
          >
            <span
              className={cn(
                "w-px h-full transition-opacity duration-150",
                isDragging
                  ? "bg-accent opacity-100"
                  : "bg-edge-strong opacity-0 group-hover:opacity-100",
              )}
            />
          </div>
        )}
        {inspectorOpen && <InspectorBody />}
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
