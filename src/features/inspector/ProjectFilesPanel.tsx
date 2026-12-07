import { useCallback, useEffect, useMemo, useState } from "react";
import { FileIcon, FolderIcon } from "@react-symbols/icons/utils";
import {
  EyeClosedIcon,
  EyeIcon,
  RefreshIcon,
  SidebarMinimalisticIcon,
} from "@solar-icons/react/Linear";
import {
  AtSign,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  ExternalLink,
  FoldVertical,
  Search,
  WrapText,
} from "lucide-react";
import { AsciiMatrixSurface } from "../../components/ui/AsciiSignal";
import { Badge } from "../../components/ui/Badge";
import { useSettingsStore } from "../../core/store/useSettingsStore";
import { cn } from "../../lib/cn";
import { detectLanguageLabel, highlightCodeLine } from "../../lib/syntaxHighlight";
import {
  isTauriRuntime,
  listProjectFilesNative,
  openInExternalEditor,
  readProjectFileNative,
  type ProjectFileContent,
  type ProjectFileEntry,
} from "../../lib/tauri";

interface ProjectFilesPanelProps {
  projectPath: string;
  onReferenceInChat?: (relativePath: string) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function ProjectFilesPanel({
  projectPath,
  onReferenceInChat,
}: ProjectFilesPanelProps) {
  const defaultEditor = useSettingsStore((s) => s.defaultEditor);
  const [treeOpen, setTreeOpen] = useState(true);
  const [showHidden, setShowHidden] = useState(false);
  const [filter, setFilter] = useState("");
  const [dirMap, setDirMap] = useState<Record<string, ProjectFileEntry[]>>({});
  const [expandedDirs, setExpandedDirs] = useState<Record<string, boolean>>({});
  const [loadingRoot, setLoadingRoot] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [openFile, setOpenFile] = useState<ProjectFileContent | null>(null);
  const [loadingFile, setLoadingFile] = useState(false);
  const [wrapLines, setWrapLines] = useState(false);
  const [copiedFile, setCopiedFile] = useState(false);

  const loadFolder = useCallback(
    async (subPath: string) => {
      if (!projectPath || !isTauriRuntime()) return;
      if (subPath === "") setLoadingRoot(true);
      setError(null);
      try {
        const list = await listProjectFilesNative(
          projectPath,
          subPath || undefined,
        );
        setDirMap((prev) => ({ ...prev, [subPath]: list }));
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        if (subPath === "") setLoadingRoot(false);
      }
    },
    [projectPath],
  );

  useEffect(() => {
    setDirMap({});
    setExpandedDirs({});
    setSelectedPath(null);
    setOpenFile(null);
    void loadFolder("");
  }, [projectPath, loadFolder]);

  const toggleDir = async (relPath: string) => {
    const nextOpen = !expandedDirs[relPath];
    setExpandedDirs((prev) => ({ ...prev, [relPath]: nextOpen }));
    if (nextOpen && !dirMap[relPath]) {
      await loadFolder(relPath);
    }
  };

  const handleSelectFile = async (entry: ProjectFileEntry) => {
    setSelectedPath(entry.relativePath);
    setLoadingFile(true);
    setError(null);
    try {
      const content = await readProjectFileNative(
        projectPath,
        entry.relativePath,
      );
      setOpenFile(content);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoadingFile(false);
    }
  };

  const query = filter.trim().toLowerCase();

  const renderTreeNodes = useCallback(
    (parentKey: string, depth: number): React.ReactNode => {
      const list = dirMap[parentKey] ?? [];
      const visible = list.filter((e) => {
        if (!showHidden && e.name.startsWith(".")) return false;
        if (!query) return true;
        return e.isDir || e.name.toLowerCase().includes(query);
      });

      return visible.map((entry) => {
        const isExpanded = Boolean(expandedDirs[entry.relativePath]);
        const isSelected = selectedPath === entry.relativePath;

        return (
          <div key={entry.relativePath}>
            <button
              type="button"
              onClick={() =>
                entry.isDir
                  ? void toggleDir(entry.relativePath)
                  : void handleSelectFile(entry)
              }
              style={{ paddingLeft: `${8 + depth * 14}px` }}
              className={cn(
                "group w-full flex items-center gap-1.5 pr-2 py-1 rounded-md text-left text-[12px] transition-colors cursor-pointer",
                isSelected
                  ? "bg-accent/14 text-ink font-medium"
                  : "text-muted hover:text-ink hover:bg-raised/60",
              )}
            >
              {entry.isDir ? (
                <span className="w-3.5 h-3.5 flex items-center justify-center text-faint shrink-0">
                  {isExpanded ? (
                    <ChevronDown className="w-3 h-3" />
                  ) : (
                    <ChevronRight className="w-3 h-3" />
                  )}
                </span>
              ) : (
                <span className="w-3.5 shrink-0" />
              )}

              {entry.isDir ? (
                <FolderIcon
                  folderName={entry.name}
                  className="w-4 h-4 shrink-0"
                />
              ) : (
                <FileIcon
                  fileName={entry.name}
                  autoAssign
                  className="w-4 h-4 shrink-0"
                />
              )}

              <span className="truncate font-mono text-[11.5px]">
                {entry.name}
              </span>
            </button>

            {entry.isDir && isExpanded && (
              <div>{renderTreeNodes(entry.relativePath, depth + 1)}</div>
            )}
          </div>
        );
      });
    },
    [dirMap, expandedDirs, query, selectedPath, showHidden],
  );

  const fileLines = useMemo(
    () => (openFile ? openFile.content.split("\n") : []),
    [openFile],
  );

  if (!isTauriRuntime()) {
    return (
      <div className="flex items-center justify-center h-full rounded-xl border border-edge bg-card/50 p-6 text-xs text-muted text-center">
        Project File Explorer reads your local workspace inside the ZetaCode
        desktop app.
      </div>
    );
  }

  const fullAbsolutePath = openFile
    ? `${projectPath.replace(/[\\/]$/, "")}/${openFile.relativePath}`
    : "";
  const langLabel = openFile ? detectLanguageLabel(openFile.relativePath) : "";

  return (
    <div className="flex flex-col h-full min-h-0 rounded-xl border border-edge bg-terminal/60 overflow-hidden">
      {/* Zeron-style Top Toolbar */}
      <div className="flex items-center justify-between gap-2 px-2.5 h-9 border-b border-edge bg-shell/90 shrink-0">
        <div className="flex items-center gap-1.5 min-w-0 flex-1">
          <button
            type="button"
            onClick={() => setTreeOpen((v) => !v)}
            title="Toggle file tree"
            className={cn(
              "flex items-center justify-center h-6 w-6 rounded-md transition-colors cursor-pointer shrink-0",
              treeOpen
                ? "bg-raised-hover text-ink"
                : "text-muted hover:text-ink hover:bg-raised",
            )}
          >
            <SidebarMinimalisticIcon className="w-3.5 h-3.5" />
          </button>

          <div className="relative flex-1 max-w-[220px] min-w-[100px]">
            <Search className="w-3 h-3 text-faint absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Filter files"
              className="w-full pl-6.5 pr-2 py-1 rounded-md bg-raised/70 border border-edge/80 text-[11.5px] text-ink placeholder:text-faint focus:outline-none focus:border-accent/50"
            />
          </div>

          <button
            type="button"
            onClick={() => setShowHidden((v) => !v)}
            title={showHidden ? "Hide dotfiles" : "Show dotfiles"}
            className={cn(
              "flex items-center justify-center h-6 w-6 rounded-md transition-colors cursor-pointer shrink-0",
              showHidden
                ? "bg-accent/15 text-accent"
                : "text-muted hover:text-ink hover:bg-raised",
            )}
          >
            {showHidden ? (
              <EyeIcon className="w-3.5 h-3.5" />
            ) : (
              <EyeClosedIcon className="w-3.5 h-3.5" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setExpandedDirs({})}
            title="Collapse all folders"
            className="flex items-center justify-center h-6 w-6 rounded-md text-muted hover:text-ink hover:bg-raised transition-colors cursor-pointer shrink-0"
          >
            <FoldVertical className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => void loadFolder("")}
            title="Refresh files"
            className="flex items-center justify-center h-6 w-6 rounded-md text-muted hover:text-ink hover:bg-raised transition-colors cursor-pointer shrink-0"
          >
            <RefreshIcon
              className={cn("w-3.5 h-3.5", loadingRoot && "animate-spin")}
            />
          </button>
        </div>

        {openFile && (
          <div className="flex items-center gap-1 shrink-0">
            <Badge variant="muted" className="font-mono text-[10px] hidden sm:inline-flex">
              {langLabel}
            </Badge>
            <button
              type="button"
              onClick={() => setWrapLines((w) => !w)}
              title="Toggle word wrap"
              className={cn(
                "p-1 rounded-md transition-colors cursor-pointer",
                wrapLines
                  ? "bg-accent/15 text-accent"
                  : "text-muted hover:text-ink hover:bg-raised",
              )}
            >
              <WrapText className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(openFile.content);
                setCopiedFile(true);
                setTimeout(() => setCopiedFile(false), 1500);
              }}
              title="Copy file contents"
              className="p-1 rounded-md text-muted hover:text-ink hover:bg-raised transition-colors cursor-pointer"
            >
              {copiedFile ? (
                <Check className="w-3.5 h-3.5 text-success" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
            </button>
            {onReferenceInChat && (
              <button
                type="button"
                onClick={() => onReferenceInChat(openFile.relativePath)}
                title="Copy @path reference for chat"
                className="flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-accent/15 text-accent hover:bg-accent/25 text-[10.5px] font-mono transition-colors cursor-pointer"
              >
                <AtSign className="w-3 h-3" />
                <span>ref</span>
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                void openInExternalEditor(fullAbsolutePath, defaultEditor)
              }
              title={`Open in ${defaultEditor}`}
              className="p-1 rounded-md text-muted hover:text-ink hover:bg-raised transition-colors cursor-pointer"
            >
              <ExternalLink className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Split-Pane Body: File Tree (left) + Syntax-Highlighted Code Viewer (right) */}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        {/* Left Tree */}
        <div
          className={cn(
            "shrink-0 border-r border-edge/70 bg-shell/40 overflow-y-auto transition-[width,opacity] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]",
            treeOpen ? "w-[215px] sm:w-[235px] opacity-100 p-1.5" : "w-0 opacity-0 p-0 border-r-0 overflow-hidden",
          )}
        >
          {error && (
            <div className="px-2 py-1.5 mb-1.5 rounded-md bg-danger-soft text-[11px] text-danger">
              {error}
            </div>
          )}
          <div className="space-y-0.5">{renderTreeNodes("", 0)}</div>
        </div>

        {/* Right Code Viewer */}
        <div className="flex-1 min-w-0 flex flex-col bg-terminal overflow-hidden">
          {loadingFile ? (
            <div className="flex-1 flex items-center justify-center text-xs font-mono text-faint">
              Loading file…
            </div>
          ) : !openFile ? (
            <div className="flex-1 flex items-center justify-center text-xs text-faint select-none">
              Choose a file to see it here
            </div>
          ) : (
            <>
              <div className="relative overflow-hidden flex items-center justify-between gap-2 px-3 py-1.5 border-b border-edge/60 bg-shell/60 shrink-0">
                <AsciiMatrixSurface
                  mode="continuous"
                  opacity={0.08}
                  className="pointer-events-none"
                />
                <div className="relative z-10 flex items-center gap-1.5 min-w-0">
                  <FileIcon
                    fileName={openFile.relativePath.split("/").pop() ?? ""}
                    autoAssign
                    className="w-3.5 h-3.5 shrink-0"
                  />
                  <span className="font-mono text-[11px] text-ink/90 truncate">
                    {openFile.relativePath}
                  </span>
                </div>
                <span className="relative z-10 font-mono text-[10px] text-faint shrink-0">
                  {openFile.lineCount} lines · {formatBytes(openFile.size)}
                </span>
              </div>

              <div className="flex-1 min-h-0 overflow-auto font-mono text-[12px] leading-[22px] py-1.5">
                {openFile.isBinary ? (
                  <div className="py-12 text-center text-xs text-faint">
                    Binary file ({formatBytes(openFile.size)}) — cannot preview inline.
                  </div>
                ) : (
                  <div className={cn(!wrapLines && "min-w-max")}>
                    {fileLines.map((line, i) => {
                      const spans = highlightCodeLine(line, openFile.relativePath);
                      return (
                        <div key={i} className="flex gap-3 hover:bg-raised/30 px-2">
                          <span className="w-9 text-right text-[10.5px] text-faint/55 select-none shrink-0 border-r border-edge/40 pr-2">
                            {i + 1}
                          </span>
                          <span
                            className={cn(
                              "text-ink/95 flex-1",
                              wrapLines
                                ? "whitespace-pre-wrap break-all"
                                : "whitespace-pre",
                            )}
                          >
                            {spans.map((sp, sIdx) => (
                              <span key={sIdx} className={sp.className}>
                                {sp.text}
                              </span>
                            ))}
                          </span>
                        </div>
                      );
                    })}
                    {openFile.truncated && (
                      <div className="mt-2 px-3 py-1.5 text-[10.5px] text-warning border-t border-edge/60">
                        File truncated at 256 KB ({formatBytes(openFile.size)} total).
                      </div>
                    )}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
