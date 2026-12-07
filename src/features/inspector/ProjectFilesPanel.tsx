import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  AtSign,
  Check,
  ChevronRight,
  Copy,
  ExternalLink,
  FileCode2,
  Folder,
  RefreshCw,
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
  const [currentDir, setCurrentDir] = useState("");
  const [entries, setEntries] = useState<ProjectFileEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const [openFile, setOpenFile] = useState<ProjectFileContent | null>(null);
  const [loadingFile, setLoadingFile] = useState(false);
  const [wrapLines, setWrapLines] = useState(false);
  const [copiedFile, setCopiedFile] = useState(false);

  const loadDir = useCallback(
    async (subPath: string) => {
      if (!projectPath || !isTauriRuntime()) return;
      setLoading(true);
      setError(null);
      try {
        const list = await listProjectFilesNative(
          projectPath,
          subPath || undefined,
        );
        setEntries(list);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
        setEntries([]);
      } finally {
        setLoading(false);
      }
    },
    [projectPath],
  );

  useEffect(() => {
    setCurrentDir("");
    setOpenFile(null);
    void loadDir("");
  }, [projectPath, loadDir]);

  const handleOpenEntry = async (entry: ProjectFileEntry) => {
    if (entry.isDir) {
      setCurrentDir(entry.relativePath);
      setFilter("");
      await loadDir(entry.relativePath);
      return;
    }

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

  const breadcrumbs = useMemo(() => {
    if (!currentDir) return [];
    const parts = currentDir.split("/").filter(Boolean);
    return parts.map((name, idx) => ({
      name,
      path: parts.slice(0, idx + 1).join("/"),
    }));
  }, [currentDir]);

  const filteredEntries = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter((e) => e.name.toLowerCase().includes(q));
  }, [entries, filter]);

  if (!isTauriRuntime()) {
    return (
      <div className="rounded-xl border border-edge bg-card p-4 text-xs text-muted text-center">
        Project File Explorer reads your local workspace inside the ZetaCode
        desktop app.
      </div>
    );
  }

  // Inline File Preview Mode (Syntax-Highlighted Pro Viewer)
  if (openFile) {
    const lines = openFile.content.split("\n");
    const fullAbsolutePath = `${projectPath.replace(/[\\/]$/, "")}/${openFile.relativePath}`;
    const langLabel = detectLanguageLabel(openFile.relativePath);

    return (
      <div className="flex flex-col h-full min-h-0 rounded-xl border border-edge bg-terminal overflow-hidden">
        <div className="relative overflow-hidden flex items-center justify-between gap-2 px-2.5 py-2 border-b border-edge bg-shell/85 shrink-0">
          <AsciiMatrixSurface
            mode="continuous"
            opacity={0.1}
            className="pointer-events-none"
          />
          <div className="relative z-10 flex items-center gap-1.5 min-w-0">
            <button
              type="button"
              onClick={() => setOpenFile(null)}
              className="p-1 rounded-md text-muted hover:text-ink hover:bg-raised transition-colors cursor-pointer"
              title="Back to file tree"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
            </button>
            <span className="text-[11.5px] font-mono text-ink font-medium truncate">
              {openFile.relativePath}
            </span>
            <Badge variant="muted" className="font-mono text-[10px] shrink-0">
              {langLabel}
            </Badge>
          </div>
          <div className="relative z-10 flex items-center gap-1 shrink-0">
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
                className="flex items-center gap-1 px-2 py-1 rounded-md bg-accent/15 text-accent hover:bg-accent/25 text-[10.5px] font-medium transition-colors cursor-pointer"
              >
                <AtSign className="w-3 h-3" />
                <span>Ref</span>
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
        </div>

        <div className="flex-1 min-h-0 overflow-auto bg-terminal font-mono text-[12px] leading-[22px] py-1.5">
          {openFile.isBinary ? (
            <div className="py-10 text-center text-faint">
              Binary file ({formatBytes(openFile.size)}) — cannot preview inline.
            </div>
          ) : (
            <div className={cn(!wrapLines && "min-w-max")}>
              {lines.map((line, i) => {
                const spans = highlightCodeLine(line, openFile.relativePath);
                return (
                  <div key={i} className="flex gap-3 hover:bg-raised/30 px-2">
                    <span className="w-9 text-right text-[10.5px] text-faint/55 select-none shrink-0 border-r border-edge/40 pr-2">
                      {i + 1}
                    </span>
                    <span
                      className={cn(
                        "text-ink/95 flex-1",
                        wrapLines ? "whitespace-pre-wrap break-all" : "whitespace-pre",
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
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full min-h-0 gap-2">
      {/* Breadcrumbs & Refresh */}
      <div className="flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1 min-w-0 overflow-x-auto text-[11px] font-mono">
          <button
            type="button"
            onClick={() => {
              setCurrentDir("");
              void loadDir("");
            }}
            className={cn(
              "px-1.5 py-0.5 rounded hover:bg-raised transition-colors cursor-pointer shrink-0",
              !currentDir ? "text-accent font-semibold" : "text-muted",
            )}
          >
            root
          </button>
          {breadcrumbs.map((crumb, idx) => (
            <div key={crumb.path} className="flex items-center gap-0.5 shrink-0">
              <ChevronRight className="w-3 h-3 text-faint" />
              <button
                type="button"
                onClick={() => {
                  setCurrentDir(crumb.path);
                  void loadDir(crumb.path);
                }}
                className={cn(
                  "px-1.5 py-0.5 rounded hover:bg-raised transition-colors cursor-pointer",
                  idx === breadcrumbs.length - 1
                    ? "text-accent font-semibold"
                    : "text-muted",
                )}
              >
                {crumb.name}
              </button>
            </div>
          ))}
        </div>

        <button
          type="button"
          onClick={() => void loadDir(currentDir)}
          title="Refresh directory"
          className="p-1.5 rounded-lg text-muted hover:text-ink hover:bg-raised border border-edge transition-colors cursor-pointer shrink-0"
        >
          <RefreshCw className={cn("w-3.5 h-3.5", loading && "animate-spin")} />
        </button>
      </div>

      {/* Filter Input */}
      <div className="relative shrink-0">
        <Search className="w-3.5 h-3.5 text-faint absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Filter files in folder…"
          className="w-full pl-8 pr-2.5 py-1.5 rounded-lg bg-card border border-edge text-xs text-ink placeholder:text-faint focus:outline-none focus:border-accent/60"
        />
      </div>

      {error && (
        <div className="px-2.5 py-1.5 rounded-lg bg-danger/10 border border-danger/30 text-[11px] text-danger">
          {error}
        </div>
      )}

      {/* Entries List */}
      <div className="flex-1 min-h-0 overflow-y-auto space-y-0.5 pr-0.5">
        {loadingFile && (
          <div className="py-4 text-center text-xs text-faint font-mono">
            Opening file…
          </div>
        )}
        {filteredEntries.map((entry) => (
          <div
            key={entry.relativePath}
            className="group flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg hover:bg-raised/70 transition-colors"
          >
            <button
              type="button"
              onClick={() => void handleOpenEntry(entry)}
              className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
            >
              {entry.isDir ? (
                <Folder className="w-3.5 h-3.5 text-accent shrink-0" />
              ) : (
                <FileCode2 className="w-3.5 h-3.5 text-muted shrink-0" />
              )}
              <span className="text-xs font-mono text-ink truncate">
                {entry.name}
              </span>
            </button>

            <div className="flex items-center gap-1.5 shrink-0">
              {!entry.isDir && (
                <span className="text-[10px] font-mono text-faint group-hover:hidden">
                  {formatBytes(entry.size)}
                </span>
              )}
              {!entry.isDir && onReferenceInChat && (
                <button
                  type="button"
                  onClick={() => onReferenceInChat(entry.relativePath)}
                  title="Reference in chat"
                  className="hidden group-hover:flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-accent/15 text-accent text-[10px] font-mono cursor-pointer"
                >
                  <AtSign className="w-2.5 h-2.5" />
                  <span>ref</span>
                </button>
              )}
            </div>
          </div>
        ))}
        {!loading && filteredEntries.length === 0 && (
          <div className="py-10 text-center text-xs text-faint">
            No matching files in this folder.
          </div>
        )}
      </div>
    </div>
  );
}
