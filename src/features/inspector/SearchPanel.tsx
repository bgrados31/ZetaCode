import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FileIcon } from "@react-symbols/icons/utils";
import {
  AtSign,
  Check,
  ChevronDown,
  ChevronRight,
  FolderOpen,
  Search,
  X,
} from "lucide-react";
import { Badge } from "../../components/ui/Badge";
import { cn } from "../../lib/cn";
import {
  isTauriRuntime,
  searchProjectFilesNative,
  type SearchMatch,
} from "../../lib/tauri";
import { tx } from "../../lib/i18n";

interface SearchPanelProps {
  projectPath: string;
  autoFocusTrigger?: number;
  onOpenInFiles?: (relativePath: string) => void;
  onCopyReference?: (refText: string) => void;
}

function renderHighlightedText(
  text: string,
  query: string,
  caseSensitive: boolean,
) {
  const trimmed = query.trim();
  if (!trimmed) return text;

  const haystack = caseSensitive ? text : text.toLowerCase();
  const needle = caseSensitive ? trimmed : trimmed.toLowerCase();
  const parts: React.ReactNode[] = [];
  let cursor = 0;
  let matchIdx = haystack.indexOf(needle, cursor);
  let keyCounter = 0;

  while (matchIdx !== -1 && keyCounter < 12) {
    if (matchIdx > cursor) {
      parts.push(
        <span key={`t-${keyCounter}`}>{text.slice(cursor, matchIdx)}</span>,
      );
    }
    parts.push(
      <mark
        key={`m-${keyCounter}`}
        className="rounded-xs bg-accent/25 text-ink px-0.5 font-semibold"
      >
        {text.slice(matchIdx, matchIdx + trimmed.length)}
      </mark>,
    );
    cursor = matchIdx + trimmed.length;
    matchIdx = haystack.indexOf(needle, cursor);
    keyCounter += 1;
  }

  if (cursor < text.length) {
    parts.push(<span key="tail">{text.slice(cursor)}</span>);
  }
  return parts;
}

export function SearchPanel({
  projectPath,
  autoFocusTrigger,
  onOpenInFiles,
  onCopyReference,
}: SearchPanelProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const requestSeqRef = useRef(0);

  const [query, setQuery] = useState("");
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [matches, setMatches] = useState<SearchMatch[]>([]);
  const [collapsedFiles, setCollapsedFiles] = useState<Record<string, boolean>>(
    {},
  );
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [autoFocusTrigger]);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed || !projectPath || !isTauriRuntime()) {
      setMatches([]);
      setError(null);
      setLoading(false);
      return;
    }

    const seq = ++requestSeqRef.current;
    setLoading(true);
    setError(null);

    const timer = window.setTimeout(() => {
      void searchProjectFilesNative(projectPath, trimmed, caseSensitive)
        .then((res) => {
          if (requestSeqRef.current !== seq) return;
          setMatches(res);
          setCollapsedFiles({});
        })
        .catch((err) => {
          if (requestSeqRef.current !== seq) return;
          setError(err instanceof Error ? err.message : String(err));
          setMatches([]);
        })
        .finally(() => {
          if (requestSeqRef.current === seq) setLoading(false);
        });
    }, 260);

    return () => window.clearTimeout(timer);
  }, [projectPath, query, caseSensitive]);

  const grouped = useMemo(() => {
    const map = new Map<string, SearchMatch[]>();
    for (const m of matches) {
      const existing = map.get(m.file);
      if (existing) {
        existing.push(m);
      } else {
        map.set(m.file, [m]);
      }
    }
    return Array.from(map.entries());
  }, [matches]);

  const handleCopyRef = useCallback(
    (file: string, line: number) => {
      const refText = `@${file}#L${line}`;
      if (onCopyReference) {
        onCopyReference(refText);
      } else {
        void navigator.clipboard?.writeText(refText);
      }
      const key = `${file}:${line}`;
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1500);
    },
    [onCopyReference],
  );

  if (!isTauriRuntime()) {
    return (
      <div className="flex items-center justify-center h-full rounded-xl border border-edge bg-card/50 p-6 text-xs text-muted text-center">
        {tx("Global Project Search runs natively inside the ZetaCode desktop app.")}
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full min-h-0 rounded-xl border border-edge bg-terminal/60 overflow-hidden">
      {/* Top Search Toolbar */}
      <div className="flex items-center gap-1.5 px-2.5 py-2 border-b border-edge bg-shell/90 shrink-0">
        <div className="relative flex-1 min-w-0">
          <Search className="w-3.5 h-3.5 text-faint absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={tx("Search across project files…")}
            aria-label={tx("Search across project files")}
            className="w-full pl-8 pr-7 py-1.5 rounded-lg bg-raised/70 border border-edge/80 text-xs text-ink placeholder:text-faint focus:outline-none focus:border-accent/55"
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                inputRef.current?.focus();
              }}
              aria-label={tx("Clear search")}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-faint hover:text-ink cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => setCaseSensitive((v) => !v)}
          title={tx("Match case")}
          aria-pressed={caseSensitive}
          className={cn(
            "px-2 h-8 rounded-lg border font-mono text-[11px] font-semibold transition-colors cursor-pointer shrink-0",
            caseSensitive
              ? "bg-accent/15 text-accent border-accent/40"
              : "bg-raised/50 text-muted border-edge/70 hover:text-ink hover:bg-raised",
          )}
        >
          Aa
        </button>
      </div>

      {/* Status Bar */}
      <div className="flex items-center justify-between gap-2 px-3 py-1.5 border-b border-edge/50 bg-shell/50 text-[11px] text-faint shrink-0">
        <span className="truncate font-mono">
          {loading
            ? "Searching…"
            : query.trim()
              ? `${matches.length} ${matches.length === 1 ? "match" : "matches"} in ${grouped.length} ${grouped.length === 1 ? "file" : "files"}`
              : "Type to search workspace (Ctrl+Shift+F)"}
        </span>
        {matches.length >= 150 && (
          <Badge variant="warning" className="text-[10px] shrink-0">
            {tx("Capped at 150")}
          </Badge>
        )}
      </div>

      {error && (
        <div className="px-3 py-2 bg-danger-soft border-b border-danger/30 text-xs text-danger shrink-0">
          {error}
        </div>
      )}

      {/* Results List */}
      <div className="flex-1 min-h-0 overflow-y-auto p-2 space-y-2">
        {!query.trim() ? (
          <div className="py-12 text-center space-y-1.5 text-xs text-faint">
            <p>{tx("Fast ripgrep search across your active project.")}</p>
            <p className="font-mono text-[11px] opacity-80">
              Skips .git, node_modules, target, dist
            </p>
          </div>
        ) : !loading && grouped.length === 0 && !error ? (
          <div className="py-12 text-center text-xs text-faint">
            No matches found for &ldquo;{query.trim()}&rdquo;.
          </div>
        ) : (
          grouped.map(([file, fileMatches]) => {
            const isCollapsed = Boolean(collapsedFiles[file]);
            const fileName = file.split("/").pop() ?? file;
            return (
              <div
                key={file}
                className="rounded-lg border border-edge/70 bg-card/50 overflow-hidden"
              >
                <div className="flex items-center justify-between gap-1.5 px-2 py-1.5 bg-shell/60 border-b border-edge/50">
                  <button
                    type="button"
                    onClick={() =>
                      setCollapsedFiles((prev) => ({
                        ...prev,
                        [file]: !prev[file],
                      }))
                    }
                    className="flex items-center gap-1.5 min-w-0 flex-1 text-left cursor-pointer"
                  >
                    {isCollapsed ? (
                      <ChevronRight className="w-3.5 h-3.5 text-faint shrink-0" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5 text-faint shrink-0" />
                    )}
                    <FileIcon
                      fileName={fileName}
                      autoAssign
                      className="w-3.5 h-3.5 shrink-0"
                    />
                    <span className="font-mono text-[11.5px] text-ink truncate">
                      {file}
                    </span>
                    <Badge
                      variant="muted"
                      className="text-[10px] font-mono shrink-0"
                    >
                      {fileMatches.length}
                    </Badge>
                  </button>

                  {onOpenInFiles && (
                    <button
                      type="button"
                      onClick={() => onOpenInFiles(file)}
                      title={tx("Open in Files")}
                      className="flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10.5px] text-muted hover:text-ink hover:bg-raised transition-colors cursor-pointer shrink-0"
                    >
                      <FolderOpen className="w-3 h-3" />
                      <span className="hidden sm:inline">{tx("Open")}</span>
                    </button>
                  )}
                </div>

                {!isCollapsed && (
                  <div className="divide-y divide-edge/35">
                    {fileMatches.map((m) => {
                      const rowKey = `${m.file}:${m.line}:${m.column}`;
                      const copyId = `${m.file}:${m.line}`;
                      const isCopied = copiedKey === copyId;
                      return (
                        <div
                          key={rowKey}
                          className="group flex items-start gap-2 px-2.5 py-1.5 hover:bg-raised/45 transition-colors"
                        >
                          <button
                            type="button"
                            onClick={() => onOpenInFiles?.(m.file)}
                            className="flex items-start gap-2 min-w-0 flex-1 text-left cursor-pointer"
                          >
                            <span className="font-mono text-[10.5px] text-faint w-8 text-right shrink-0 pt-0.5">
                              {m.line}
                            </span>
                            <span className="font-mono text-[11.5px] text-muted group-hover:text-ink break-all leading-relaxed min-w-0">
                              {renderHighlightedText(
                                m.text,
                                query,
                                caseSensitive,
                              )}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleCopyRef(m.file, m.line)}
                            title={`Copy @${m.file}#L${m.line}`}
                            className="flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-raised/70 text-muted hover:text-accent hover:bg-accent/15 font-mono text-[10px] transition-colors cursor-pointer shrink-0"
                          >
                            {isCopied ? (
                              <Check className="w-3 h-3 text-success" />
                            ) : (
                              <AtSign className="w-3 h-3" />
                            )}
                            <span className="hidden sm:inline">
                              L{m.line}
                            </span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
