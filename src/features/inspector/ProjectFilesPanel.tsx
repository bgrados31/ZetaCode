import { useCallback, useEffect, useMemo, useState } from "react";
import { FileIcon, FolderIcon } from "@react-symbols/icons/utils";
import {
  EyeClosedIcon,
  EyeIcon,
  RefreshIcon,
  SidebarMinimalisticIcon,
} from "@solar-icons/react/linear";
import {
  AtSign,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  ExternalLink,
  Eye,
  FileDiff,
  FoldVertical,
  Pencil,
  RotateCcw,
  Save,
  Search,
  WrapText,
  X,
} from "lucide-react";
import { AsciiMatrixSurface } from "../../components/ui/AsciiSignal";
import { Badge } from "../../components/ui/Badge";
import type { FileChange } from "../../core/contracts/types";
import { useSettingsStore } from "../../core/store/useSettingsStore";
import { cn } from "../../lib/cn";
import { detectLanguageLabel, highlightCodeLine } from "../../lib/syntaxHighlight";
import {
  isTauriRuntime,
  listProjectFilesNative,
  openInExternalEditor,
  readProjectFileNative,
  writeProjectFileNative,
  type ProjectFileContent,
  type ProjectFileEntry,
} from "../../lib/tauri";
import { tx } from "../../lib/i18n";

interface ProjectFilesPanelProps {
  projectPath: string;
  initialFilePath?: string | null;
  changedFiles?: FileChange[];
  openFilePaths?: string[];
  onSelectOpenFile?: (path: string) => void;
  onCloseOpenFile?: (path: string) => void;
  onReferenceInChat?: (relativePath: string) => void;
  onActiveFileChange?: (file: { relativePath: string; content: string } | null) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function ProjectFilesPanel({
  projectPath,
  initialFilePath,
  changedFiles = [],
  openFilePaths = [],
  onSelectOpenFile,
  onCloseOpenFile,
  onReferenceInChat,
  onActiveFileChange,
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
  const [viewMode, setViewMode] = useState<"file" | "diff">("file");
  const [loadingFile, setLoadingFile] = useState(false);
  const [wrapLines, setWrapLines] = useState(false);
  const [copiedFile, setCopiedFile] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedFlash, setSavedFlash] = useState(false);

  const activeDiff = useMemo(
    () =>
      selectedPath
        ? changedFiles.find(
            (f) =>
              f.path === selectedPath ||
              f.path.replace(/\\/g, "/") === selectedPath.replace(/\\/g, "/"),
          ) ?? null
        : null,
    [changedFiles, selectedPath],
  );

  const isDirty = isEditing && openFile !== null && draft !== openFile.content;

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
    setIsEditing(false);
    setDraft("");
    setSaveError(null);
    onActiveFileChange?.(null);
    void loadFolder("");
  }, [projectPath, loadFolder, onActiveFileChange]);

  const openFileByRelativePath = useCallback(
    async (relativePath: string, preferDiff = false) => {
      setSelectedPath(relativePath);
      setError(null);
      setSaveError(null);
      setIsEditing(false);

      const matchingDiff = changedFiles.find(
        (f) =>
          f.path === relativePath ||
          f.path.replace(/\\/g, "/") === relativePath.replace(/\\/g, "/"),
      );
      setViewMode(
        matchingDiff && (preferDiff || !isTauriRuntime()) ? "diff" : "file",
      );

      if (!projectPath || !isTauriRuntime()) {
        setOpenFile(null);
        onActiveFileChange?.(
          matchingDiff
            ? { relativePath: matchingDiff.path, content: matchingDiff.diff }
            : null,
        );
        return;
      }

      setLoadingFile(true);
      try {
        const content = await readProjectFileNative(projectPath, relativePath);
        setOpenFile(content);
        setDraft(content?.content ?? "");
        onActiveFileChange?.(
          content && !content.isBinary
            ? { relativePath: content.relativePath, content: content.content }
            : matchingDiff
              ? { relativePath: matchingDiff.path, content: matchingDiff.diff }
              : null,
        );
      } catch (err) {
        setOpenFile(null);
        if (!matchingDiff) {
          setError(err instanceof Error ? err.message : String(err));
        } else {
          setViewMode("diff");
        }
      } finally {
        setLoadingFile(false);
      }
    },
    [changedFiles, projectPath, onActiveFileChange],
  );

  useEffect(() => {
    if (initialFilePath && initialFilePath !== selectedPath) {
      void openFileByRelativePath(initialFilePath, true);
    }
  }, [initialFilePath, selectedPath, openFileByRelativePath]);

  const toggleDir = async (relPath: string) => {
    const nextOpen = !expandedDirs[relPath];
    setExpandedDirs((prev) => ({ ...prev, [relPath]: nextOpen }));
    if (nextOpen && !dirMap[relPath]) {
      await loadFolder(relPath);
    }
  };

  const handleSelectFile = async (entry: ProjectFileEntry) => {
    await openFileByRelativePath(entry.relativePath);
  };

  const handleSave = useCallback(async () => {
    if (!openFile || !isEditing || saving || draft === openFile.content) return;
    setSaving(true);
    setSaveError(null);
    try {
      await writeProjectFileNative(projectPath, openFile.relativePath, draft);
      const nextByteSize = new TextEncoder().encode(draft).length;
      const updated: ProjectFileContent = {
        ...openFile,
        content: draft,
        size: nextByteSize,
        lineCount: draft.split("\n").length,
      };
      setOpenFile(updated);
      onActiveFileChange?.({
        relativePath: updated.relativePath,
        content: updated.content,
      });
      setSavedFlash(true);
      setTimeout(() => setSavedFlash(false), 1600);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  }, [draft, isEditing, onActiveFileChange, openFile, projectPath, saving]);

  const handleRevert = useCallback(() => {
    if (!openFile) return;
    setDraft(openFile.content);
    setSaveError(null);
    setIsEditing(false);
  }, [openFile]);

  const handleToggleEdit = useCallback(() => {
    if (!openFile || openFile.isBinary || openFile.truncated) return;
    if (isEditing) {
      setDraft(openFile.content);
      setSaveError(null);
      setIsEditing(false);
    } else {
      setDraft(openFile.content);
      setSaveError(null);
      setIsEditing(true);
    }
  }, [isEditing, openFile]);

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

  const parsedDiffLines = useMemo(() => {
    if (!activeDiff) return [];
    let lineNo = 1;
    return activeDiff.diff.split("\n").map((line) => {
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
      const spans = isHunk ? null : highlightCodeLine(codeBody, activeDiff.path);
      return { line, isAdd, isDel, isHunk, displayNo, prefix, spans };
    });
  }, [activeDiff]);

  if (!isTauriRuntime() && changedFiles.length === 0 && openFilePaths.length === 0) {
    return (
      <div className="flex items-center justify-center h-full rounded-xl border border-edge bg-card/50 p-6 text-xs text-muted text-center">
        {tx("Project File Explorer reads your local workspace inside the ZetaCode")}
        desktop app.
      </div>
    );
  }

  const activeRelativePath = openFile?.relativePath ?? activeDiff?.path ?? selectedPath ?? "";
  const fullAbsolutePath = activeRelativePath
    ? `${projectPath.replace(/[\\/]$/, "")}/${activeRelativePath}`
    : "";
  const langLabel = activeRelativePath ? detectLanguageLabel(activeRelativePath) : "";
  const showingDiff = Boolean(activeDiff) && (viewMode === "diff" || !openFile);

  return (
    <div className="flex flex-col h-full min-h-0 rounded-xl border border-edge bg-terminal/60 overflow-hidden">
      {/* Zeron-style Top Toolbar */}
      <div className="flex items-center justify-between gap-2 px-2.5 h-9 border-b border-edge bg-shell/90 shrink-0">
        <div className="flex items-center gap-1.5 min-w-0 flex-1">
          <button
            type="button"
            onClick={() => setTreeOpen((v) => !v)}
            title={tx("Toggle file tree")}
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
              placeholder={tx("Filter files")}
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
            title={tx("Collapse all folders")}
            className="flex items-center justify-center h-6 w-6 rounded-md text-muted hover:text-ink hover:bg-raised transition-colors cursor-pointer shrink-0"
          >
            <FoldVertical className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => void loadFolder("")}
            title={tx("Refresh files")}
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
            {!openFile.isBinary && !openFile.truncated && (
              <>
                <button
                  type="button"
                  onClick={handleToggleEdit}
                  title={isEditing ? "Switch to read view" : "Edit file inline"}
                  className={cn(
                    "flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10.5px] font-medium transition-colors cursor-pointer",
                    isEditing
                      ? "bg-accent/15 text-accent"
                      : "text-muted hover:text-ink hover:bg-raised",
                  )}
                >
                  {isEditing ? (
                    <>
                      <Eye className="w-3 h-3" />
                      <span className="hidden sm:inline">{tx("View")}</span>
                    </>
                  ) : (
                    <>
                      <Pencil className="w-3 h-3" />
                      <span className="hidden sm:inline">{tx("Edit")}</span>
                    </>
                  )}
                </button>
                {isEditing && (
                  <>
                    <button
                      type="button"
                      onClick={() => void handleSave()}
                      disabled={!isDirty || saving}
                      title={tx("Save file (Ctrl+S)")}
                      className={cn(
                        "flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10.5px] font-medium transition-colors",
                        isDirty && !saving
                          ? "bg-accent text-accent-ink hover:opacity-90 cursor-pointer"
                          : "bg-raised text-faint cursor-not-allowed",
                      )}
                    >
                      {savedFlash ? (
                        <Check className="w-3 h-3" />
                      ) : (
                        <Save className="w-3 h-3" />
                      )}
                      <span className="hidden sm:inline">
                        {saving ? "Saving…" : savedFlash ? "Saved" : "Save"}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={handleRevert}
                      title={tx("Cancel and revert changes")}
                      className="p-1 rounded-md text-muted hover:text-ink hover:bg-raised transition-colors cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}
              </>
            )}
            <button
              type="button"
              onClick={() => setWrapLines((w) => !w)}
              title={tx("Toggle word wrap")}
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
              title={tx("Copy file contents")}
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
                title={tx("Copy @path reference for chat")}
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
          {isTauriRuntime() ? (
            <div className="space-y-0.5">{renderTreeNodes("", 0)}</div>
          ) : (
            <div className="space-y-0.5">
              {changedFiles
                .filter((f) => !query || f.path.toLowerCase().includes(query))
                .map((f) => {
                  const name = f.path.split("/").pop() ?? f.path;
                  const isSel = selectedPath === f.path;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => void openFileByRelativePath(f.path, true)}
                      className={cn(
                        "w-full flex items-center justify-between gap-1.5 px-2 py-1 rounded-md text-left text-[12px] transition-colors cursor-pointer",
                        isSel
                          ? "bg-accent/14 text-ink font-medium"
                          : "text-muted hover:text-ink hover:bg-raised/60",
                      )}
                    >
                      <span className="flex items-center gap-1.5 min-w-0">
                        <FileIcon fileName={name} autoAssign className="w-4 h-4 shrink-0" />
                        <span className="truncate font-mono text-[11.5px]">{name}</span>
                      </span>
                      <span className="font-mono text-[10px] shrink-0 flex items-center gap-1">
                        {f.additions > 0 && <span className="text-success">+{f.additions}</span>}
                        {f.deletions > 0 && <span className="text-danger">-{f.deletions}</span>}
                      </span>
                    </button>
                  );
                })}
            </div>
          )}
        </div>

        {/* Right Code / Diff Viewer */}
        <div className="flex-1 min-w-0 flex flex-col bg-terminal overflow-hidden">
          {/* Integrated Open File Tabs inside Files */}
          {openFilePaths.length > 0 && (
            <div className="flex items-center gap-1 px-2 py-1 border-b border-edge/60 bg-shell/70 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden shrink-0">
              {openFilePaths.map((fp) => {
                const name = fp.split("/").pop() ?? fp;
                const isTabActive = activeRelativePath === fp;
                const diffMeta = changedFiles.find((c) => c.path === fp);
                return (
                  <div
                    key={fp}
                    role="tab"
                    aria-selected={isTabActive}
                    onClick={() => {
                      onSelectOpenFile?.(fp);
                      void openFileByRelativePath(fp, Boolean(diffMeta));
                    }}
                    onMouseDown={(e) => {
                      if (e.button === 1) {
                        e.preventDefault();
                        onCloseOpenFile?.(fp);
                      }
                    }}
                    title={fp}
                    className={cn(
                      "group inline-flex items-center gap-1.5 pl-2 pr-1 h-6 rounded-md text-[11px] font-mono whitespace-nowrap transition-colors cursor-pointer shrink-0 border",
                      isTabActive
                        ? "bg-accent/14 text-accent border-accent/35"
                        : "bg-raised/40 text-muted hover:text-ink border-edge/50",
                    )}
                  >
                    <FileIcon fileName={name} autoAssign className="h-3 w-3 shrink-0" />
                    <span className="max-w-[140px] truncate">{name}</span>
                    {onCloseOpenFile && (
                      <button
                        type="button"
                        aria-label={`Close ${name}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onCloseOpenFile(fp);
                        }}
                        className="flex items-center justify-center h-4 w-4 rounded hover:bg-raised-hover text-faint hover:text-ink transition-opacity shrink-0 cursor-pointer"
                      >
                        <X className="h-2.5 w-2.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {loadingFile && !activeDiff ? (
            <div className="flex-1 flex items-center justify-center text-xs font-mono text-faint">
              {tx("Loading file…")}
            </div>
          ) : !openFile && !activeDiff ? (
            <div className="flex-1 flex items-center justify-center text-xs text-faint select-none">
              {tx("Choose a file to see it here")}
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
                    fileName={activeRelativePath.split("/").pop() ?? ""}
                    autoAssign
                    className="w-3.5 h-3.5 shrink-0"
                  />
                  <span className="font-mono text-[11px] text-ink/90 truncate">
                    {activeRelativePath}
                  </span>
                  {isDirty && (
                    <span
                      title={tx("Unsaved changes")}
                      className="w-2 h-2 rounded-full bg-warning shrink-0"
                    />
                  )}
                  {savedFlash && !isDirty && (
                    <span className="text-[10px] font-mono text-success shrink-0">
                      {tx("Saved")}
                    </span>
                  )}
                </div>

                <div className="relative z-10 flex items-center gap-2 shrink-0">
                  {activeDiff && (
                    <div className="inline-flex items-center p-0.5 rounded-md border border-edge bg-raised/70 text-[10.5px]">
                      <button
                        type="button"
                        onClick={() => {
                          setIsEditing(false);
                          setViewMode("diff");
                        }}
                        className={cn(
                          "inline-flex items-center gap-1 px-1.5 py-0.5 rounded transition-colors cursor-pointer",
                          showingDiff
                            ? "bg-card text-accent font-medium"
                            : "text-muted hover:text-ink",
                        )}
                      >
                        <FileDiff className="w-3 h-3" />
                        <span>{tx("Diff")}</span>
                      </button>
                      {openFile && (
                        <button
                          type="button"
                          onClick={() => setViewMode("file")}
                          className={cn(
                            "px-1.5 py-0.5 rounded transition-colors cursor-pointer",
                            !showingDiff
                              ? "bg-card text-ink font-medium"
                              : "text-muted hover:text-ink",
                          )}
                        >
                          {tx("File")}
                        </button>
                      )}
                    </div>
                  )}
                  <span className="font-mono text-[10px] text-faint shrink-0">
                    {showingDiff && activeDiff ? (
                      <span className="inline-flex items-center gap-1.5">
                        <span className="text-success">+{activeDiff.additions}</span>
                        <span className="text-danger">-{activeDiff.deletions}</span>
                      </span>
                    ) : openFile ? (
                      `${openFile.lineCount} lines · ${formatBytes(openFile.size)}`
                    ) : null}
                  </span>
                </div>
              </div>

              {saveError && (
                <div className="px-3 py-1.5 bg-danger-soft border-b border-danger/30 text-[11px] text-danger shrink-0">
                  {saveError}
                </div>
              )}

              <div className="flex-1 min-h-0 overflow-auto font-mono text-[12px] leading-[22px] py-1.5 flex flex-col">
                {showingDiff && activeDiff ? (
                  <div
                    data-selection-source={`diff:${activeDiff.path}`}
                    className={cn(!wrapLines && "min-w-max")}
                  >
                    {parsedDiffLines.map((row, idx) => (
                      <div
                        key={idx}
                        data-line-number={/^\d+$/.test(row.displayNo) ? row.displayNo : undefined}
                        className={cn(
                          "flex items-stretch",
                          row.isAdd && "bg-success-soft/55 border-l-2 border-success/70",
                          row.isDel && "bg-danger-soft/55 border-l-2 border-danger/70",
                          row.isHunk && "bg-accent/8 text-accent/85 my-1 border-y border-edge/50",
                          !row.isAdd &&
                            !row.isDel &&
                            !row.isHunk &&
                            "hover:bg-raised/30 border-l-2 border-transparent",
                        )}
                      >
                        <span className="w-11 px-2 text-right text-[10.5px] text-faint/60 select-none shrink-0 border-r border-edge/40">
                          {row.displayNo}
                        </span>
                        {row.isHunk ? (
                          <span className="px-3 whitespace-pre flex-1 text-[11px]">
                            {row.line}
                          </span>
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
                ) : openFile?.isBinary ? (
                  <div className="py-12 text-center text-xs text-faint">
                    Binary file ({formatBytes(openFile.size)}) — cannot preview inline.
                  </div>
                ) : isEditing && openFile ? (
                  <textarea
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
                        e.preventDefault();
                        void handleSave();
                      } else if (e.key === "Tab") {
                        e.preventDefault();
                        const target = e.currentTarget;
                        const start = target.selectionStart;
                        const end = target.selectionEnd;
                        const next = `${draft.slice(0, start)}  ${draft.slice(end)}`;
                        setDraft(next);
                        requestAnimationFrame(() => {
                          target.selectionStart = target.selectionEnd = start + 2;
                        });
                      }
                    }}
                    spellCheck={false}
                    aria-label={`Editing ${openFile.relativePath}`}
                    className={cn(
                      "flex-1 w-full min-h-[240px] px-3 py-1.5 bg-terminal text-ink font-mono text-[12px] leading-[22px] resize-none focus:outline-none",
                      wrapLines ? "whitespace-pre-wrap" : "whitespace-pre overflow-x-auto",
                    )}
                  />
                ) : openFile ? (
                  <div
                    data-selection-source={`file:${openFile.relativePath}`}
                    className={cn(!wrapLines && "min-w-max")}
                  >
                    {fileLines.map((line, i) => {
                      const spans = highlightCodeLine(line, openFile.relativePath);
                      return (
                        <div
                          key={i}
                          data-line-number={i + 1}
                          className="flex gap-3 hover:bg-raised/30 px-2"
                        >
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
                ) : null}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
