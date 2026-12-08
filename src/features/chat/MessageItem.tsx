import { memo, useEffect, useState, type ReactNode } from "react";
import {
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  FileCode2,
  Film,
  Folder,
  GitBranch,
  GitFork,
  Image as ImageIcon,
  PanelRightOpen,
  Pencil,
  RefreshCw,
  RotateCcw,
  Terminal,
  XCircle,
} from "lucide-react";
import {
  AsciiMatrixSurface,
  AsciiSignalBar,
  DecodeText,
  ZetaLogo,
} from "../../components/ui";
import type { FileChange, Message, MessageBlock } from "../../core/contracts/types";
import { useZetaStore } from "../../core/store/useZetaStore";
import { cn } from "../../lib/cn";
import { ApprovalCard } from "./ApprovalCard";
import { HandoffPill } from "./HandoffPill";
import { RateLimitHandoffCard } from "./RateLimitHandoffCard";
import { SubagentCard } from "./SubagentCard";
import { buildTranscriptSegments, isShellTool } from "./transcriptSegments";
import { tx } from "../../lib/i18n";

const FILE_EXT_RE = /\.(tsx?|jsx?|css|json|sql|rs|md|luau|toml|html)$/i;
const VIDEO_EXT_RE = /\.(mp4|webm|mov|mkv)$/i;
const IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif|svg)$/i;
const RAW_PATH_RE = /("[A-Za-z]:[\\/][^"\n\r]+"|[A-Za-z]:[\\/][^"\n\r]+?\.[a-zA-Z0-9]{2,5}(?=\s|$|[),.;:])|[A-Za-z]:[\\/][^\s"'<>]+|\b(?:src|docs|migrations|public)\/[\w./-]+\.[a-z0-9]+)/g;
const RAW_PATH_MATCH_RE = /^("[A-Za-z]:[\\/][^"\n\r]+"|[A-Za-z]:[\\/][^"\n\r]+?\.[a-zA-Z0-9]{2,5}|[A-Za-z]:[\\/][^\s"'<>]+|(?:src|docs|migrations|public)\/[\w./-]+\.[a-z0-9]+)$/;

function PathChip({ rawPath }: { rawPath: string }) {
  const openFileInInspector = useZetaStore((s) => s.openFileInInspector);
  const showToast = useZetaStore((s) => s.showToast);

  const clean = rawPath.replace(/^"|"$/g, "");
  const normalized = clean.replace(/\\/g, "/");
  const basename = normalized.split("/").pop() || clean;
  const isVideo = VIDEO_EXT_RE.test(basename);
  const isImage = IMAGE_EXT_RE.test(basename);
  const isCode = FILE_EXT_RE.test(basename);

  const Icon = isVideo ? Film : isImage ? ImageIcon : isCode ? FileCode2 : Folder;

  return (
    <button
      type="button"
      title={clean}
      onClick={() => {
        if (isCode && !/^[A-Za-z]:/.test(clean)) {
          openFileInInspector(normalized);
        } else {
          void navigator.clipboard?.writeText(clean);
          showToast(`Path copied: ${basename}`);
        }
      }}
      className="inline-flex items-center gap-1.5 mx-0.5 px-2 py-[1px] rounded-md border border-edge bg-terminal/85 hover:bg-raised-hover hover:border-edge-strong text-ink/95 font-mono text-[12.5px] transition-colors duration-150 cursor-pointer align-baseline max-w-full"
    >
      <Icon className="h-3 w-3 text-accent shrink-0" />
      <span className="truncate max-w-[240px]">{basename}</span>
    </button>
  );
}

function UserMessageText({ text }: { text: string }) {
  const parts = text.split(RAW_PATH_RE);
  return (
    <p className="text-[15px] leading-[1.65] tracking-[-0.006em] whitespace-pre-wrap break-words">
      {parts.map((part, idx) =>
        RAW_PATH_MATCH_RE.test(part) ? (
          <PathChip key={idx} rawPath={part} />
        ) : (
          <span key={idx}>{part}</span>
        ),
      )}
    </p>
  );
}

function InlineProse({ text }: { text: string }) {
  const openFileInInspector = useZetaStore((s) => s.openFileInInspector);
  const parts = text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g);

  return (
    <>
      {parts.map((part, i) => {
        if (part.startsWith("`") && part.endsWith("`")) {
          const inner = part.slice(1, -1);
          const isFile = FILE_EXT_RE.test(inner) && !inner.includes(" ");
          if (isFile) {
            return (
              <button
                key={i}
                type="button"
                onClick={() => openFileInInspector(inner)}
                title={`Inspect ${inner} in side panel`}
                className="inline-flex items-center gap-1 mx-0.5 px-1.5 py-[1px] rounded-[5px] bg-accent-soft/80 hover:bg-accent/25 text-accent font-mono text-[13px] transition-colors duration-150 cursor-pointer align-baseline"
              >
                <FileCode2 className="h-3 w-3 shrink-0 opacity-85" />
                <span>{inner}</span>
              </button>
            );
          }
          // Calm neutral inline code pill (easy on the eyes, doesn't shout)
          return (
            <code
              key={i}
              className="px-1.5 py-[1px] rounded-[5px] bg-raised text-ink/90 font-mono text-[13px]"
            >
              {inner}
            </code>
          );
        }
        if (part.startsWith("**") && part.endsWith("**")) {
          return (
            <strong key={i} className="font-semibold text-ink">
              {part.slice(2, -2)}
            </strong>
          );
        }
        return <span key={i}>{part}</span>;
      })}
    </>
  );
}

const CODE_TOKEN_RE =
  /(\/\/.*$|#.*$|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b(?:const|let|var|function|return|import|export|from|type|interface|async|await|if|else|for|while|switch|case|break|default|new|class|extends|implements|try|catch|throw|pub|fn|struct|enum|impl|match|use|mod|mut|true|false|null|undefined|SELECT|FROM|WHERE|CREATE|TABLE|ALTER|INSERT|UPDATE|DELETE)\b|\b[A-Z][A-Za-z0-9_]*\b|\b\d+(?:\.\d+)?\b|\b[a-zA-Z_]\w*(?=\s*\())/gm;

function HighlightedCode({ code }: { code: string }) {
  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  CODE_TOKEN_RE.lastIndex = 0;

  while ((match = CODE_TOKEN_RE.exec(code)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(code.slice(lastIndex, match.index));
    }
    const token = match[0];
    let cls = "";
    if (token.startsWith("//") || token.startsWith("/*") || token.startsWith("#")) {
      cls = "text-syn-comment italic";
    } else if (token.startsWith('"') || token.startsWith("'") || token.startsWith("`")) {
      cls = "text-syn-str";
    } else if (/^\d/.test(token)) {
      cls = "text-syn-num";
    } else if (/^[A-Z][A-Za-z0-9_]*$/.test(token) && token !== token.toUpperCase()) {
      cls = "text-syn-type";
    } else if (
      /^(?:const|let|var|function|return|import|export|from|type|interface|async|await|if|else|for|while|switch|case|break|default|new|class|extends|implements|try|catch|throw|pub|fn|struct|enum|impl|match|use|mod|mut|true|false|null|undefined|SELECT|FROM|WHERE|CREATE|TABLE|ALTER|INSERT|UPDATE|DELETE)$/.test(
        token,
      )
    ) {
      cls = "text-syn-kw";
    } else {
      cls = "text-syn-fn";
    }
    nodes.push(
      <span key={match.index} className={cls}>
        {token}
      </span>,
    );
    lastIndex = match.index + token.length;
  }

  if (lastIndex < code.length) {
    nodes.push(code.slice(lastIndex));
  }
  return <>{nodes}</>;
}

const CodeFence = memo(function CodeFence({
  lang,
  code,
}: {
  lang: string;
  code: string;
}) {
  const [copied, setCopied] = useState(false);
  const openSnippetInInspector = useZetaStore((s) => s.openSnippetInInspector);

  const handleCopy = () => {
    void navigator.clipboard?.writeText(code);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="my-2.5 rounded-xl border border-edge bg-terminal overflow-hidden">
      <div className="flex items-center justify-between h-8 px-3 border-b border-edge/70 text-[11px] text-faint">
        <span className="font-mono">{lang || "code"}</span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => openSnippetInInspector(lang || "snippet", lang || "ts", code)}
            title={tx("Open snippet in side panel")}
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-raised hover:text-ink transition-colors cursor-pointer"
          >
            <PanelRightOpen className="h-3 w-3" />
            <span>{tx("Panel")}</span>
          </button>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-raised hover:text-ink transition-colors cursor-pointer"
          >
            {copied ? <Check className="h-3 w-3 text-success" /> : <Copy className="h-3 w-3" />}
            <span>{copied ? "Copied" : "Copy"}</span>
          </button>
        </div>
      </div>
      <pre className="p-3.5 font-mono text-[13px] leading-[21px] text-ink/90 overflow-x-auto">
        <code>
          <HighlightedCode code={code} />
        </code>
      </pre>
    </div>
  );
});

/**
 * Isolated elapsed timer so the 100ms tick only re-renders a tiny <span>
 * instead of re-parsing and re-rendering the entire streaming MessageItem.
 */
const StreamingElapsedText = memo(function StreamingElapsedText({
  active,
}: {
  active: boolean;
}) {
  const [elapsedMs, setElapsedMs] = useState(0);

  useEffect(() => {
    if (!active) {
      setElapsedMs(0);
      return;
    }
    const start = performance.now();
    const id = window.setInterval(() => {
      setElapsedMs(performance.now() - start);
    }, 100);
    return () => window.clearInterval(id);
  }, [active]);

  return <span className="tabular-nums">{(elapsedMs / 1000).toFixed(1)}s</span>;
});

function EditorialProse({
  text,
  isStreaming = false,
}: {
  text: string;
  isStreaming?: boolean;
}) {
  // Split fenced code blocks first
  const segments = text.split(/(```[\s\S]*?```)/g);

  return (
    <div className="space-y-2.5 text-[15px] leading-[1.72] tracking-[-0.008em] text-ink/88">
      {segments.map((seg, sIdx) => {
        const isLastSegment = sIdx === segments.length - 1;
        if (seg.startsWith("```") && seg.endsWith("```")) {
          const inner = seg.slice(3, -3);
          const firstNewline = inner.indexOf("\n");
          const lang = firstNewline >= 0 ? inner.slice(0, firstNewline).trim() : "";
          const code = firstNewline >= 0 ? inner.slice(firstNewline + 1).trimEnd() : inner.trim();
          return <CodeFence key={sIdx} lang={lang} code={code} />;
        }

        const lines = seg.split("\n");
        const nonEmptyIndices = lines
          .map((l, idx) => (l.trim() ? idx : -1))
          .filter((idx) => idx >= 0);
        const lastNonEmptyIdx = nonEmptyIndices[nonEmptyIndices.length - 1] ?? -1;

        const caret = (
          <span className="inline-flex items-center gap-1 ml-1.5 align-middle select-none">
            <span className="inline-block h-[14px] w-[2px] rounded-full bg-accent animate-pulse" />
            <AsciiSignalBar width={20} height={9} tone="accent" />
          </span>
        );

        return (
          <div key={sIdx} className="space-y-2">
            {lines.map((line, idx) => {
              const trimmed = line.trim();
              if (!trimmed) return null;
              const showCaret = isStreaming && isLastSegment && idx === lastNonEmptyIdx;

              if (trimmed.startsWith("### ")) {
                return (
                  <h3 key={idx} className="text-[15px] font-semibold text-ink pt-2">
                    <InlineProse text={trimmed.slice(4)} />
                    {showCaret && caret}
                  </h3>
                );
              }
              if (trimmed.startsWith("## ")) {
                return (
                  <h2 key={idx} className="text-[16px] font-semibold text-ink pt-2.5">
                    <InlineProse text={trimmed.slice(3)} />
                    {showCaret && caret}
                  </h2>
                );
              }
              if (trimmed.startsWith("> ")) {
                return (
                  <blockquote
                    key={idx}
                    className="pl-3.5 border-l-2 border-accent/40 text-muted text-[14px] leading-relaxed"
                  >
                    <InlineProse text={trimmed.slice(2)} />
                    {showCaret && caret}
                  </blockquote>
                );
              }
              if (trimmed.startsWith("- ") || trimmed.startsWith("• ")) {
                return (
                  <div key={idx} className="flex gap-2.5 pl-1">
                    <span className="text-faint/70 select-none">•</span>
                    <span className="flex-1 min-w-0">
                      <InlineProse text={trimmed.slice(2)} />
                      {showCaret && caret}
                    </span>
                  </div>
                );
              }
              const ordered = trimmed.match(/^(\d+)\.\s+(.*)$/);
              if (ordered) {
                return (
                  <div key={idx} className="flex gap-2.5 pl-1">
                    <span className="text-faint font-mono text-[13px] pt-[1px] select-none shrink-0">
                      {ordered[1]}.
                    </span>
                    <span className="flex-1 min-w-0">
                      <InlineProse text={ordered[2]} />
                      {showCaret && caret}
                    </span>
                  </div>
                );
              }

              return (
                <p key={idx} className="break-words">
                  <InlineProse text={line} />
                  {showCaret && caret}
                </p>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}

/**
 * Calm vertical timeline rail:
 * - Expanded while working so you watch progress live
 * - Auto-collapses to a quiet 1-line summary once the final answer arrives (click to expand anytime)
 */
function ActivityRail({
  reasoningBlocks,
  toolBlocks,
  fileBlocks,
  isWorking,
  hasAnswer,
}: {
  reasoningBlocks: Extract<MessageBlock, { type: "reasoning" }>[];
  toolBlocks: Extract<MessageBlock, { type: "tool" }>[];
  fileBlocks: Extract<MessageBlock, { type: "file_change" }>[];
  isWorking: boolean;
  hasAnswer: boolean;
}) {
  const [expanded, setExpanded] = useState(!hasAnswer);
  const [openToolId, setOpenToolId] = useState<string | null>(null);
  const openFileInInspector = useZetaStore((s) => s.openFileInInspector);

  useEffect(() => {
    if (isWorking) setExpanded(true);
  }, [isWorking]);

  const fileCount = fileBlocks.length;
  const toolCount = toolBlocks.length;
  if (!isWorking && reasoningBlocks.length === 0 && fileCount === 0 && toolCount === 0) {
    return null;
  }

  const summaryParts: string[] = [];
  if (toolCount > 0) {
    summaryParts.push(`${tx("Called")} ${toolCount} ${toolCount === 1 ? tx("tool") : tx("tools")}`);
  }
  if (fileCount > 0) {
    summaryParts.push(`${tx("edited")} ${fileCount} ${fileCount === 1 ? tx("file") : tx("files")}`);
  }

  const hasRunningTool = toolBlocks.some((t) => t.status === "running");
  const livePhase = hasRunningTool
    ? tx("EXECUTING")
    : fileCount > 0
      ? tx("PATCHING")
      : tx("THINKING");

  const renderFileActionLabel = (file: FileChange) => {
    if (file.kind === "created") return tx("Created");
    if (file.kind === "deleted") return tx("Deleted");
    return tx("Edited");
  };

  return (
    <div className="space-y-2 select-none">
      {/* Live 60fps Matrix signal strip while working; quiet 1-line toggle once settled */}
      {isWorking ? (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="relative w-full overflow-hidden flex items-center justify-between gap-2 h-8 px-3 rounded-xl border border-accent/25 bg-shell/75 text-left cursor-pointer group"
        >
          <AsciiMatrixSurface mode="continuous" opacity={0.18} />
          <div className="relative z-10 flex items-center gap-2.5 min-w-0">
            <AsciiSignalBar width={26} height={8} tone="accent" />
            <DecodeText
              text={livePhase}
              durationMs={260}
              className="font-mono text-[10.5px] font-semibold tracking-[0.14em] text-accent"
            />
            {summaryParts.length > 0 && (
              <>
                <span className="text-faint/50">·</span>
                <span className="text-[12px] text-muted truncate">
                  {summaryParts.join(" · ")}
                </span>
              </>
            )}
          </div>
          <div className="relative z-10 flex items-center gap-2 shrink-0 text-[11px] font-mono text-faint">
            <StreamingElapsedText active={isWorking} />
            {expanded ? (
              <ChevronDown className="h-3 w-3 opacity-70" />
            ) : (
              <ChevronRight className="h-3 w-3 opacity-70" />
            )}
          </div>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="group inline-flex items-center gap-2 text-[12.5px] text-faint hover:text-muted transition-colors duration-150 cursor-pointer"
        >
          <span className="flex items-center justify-center h-3 w-3 rounded-full border border-dashed border-faint/55" />
          <span className="font-medium text-muted/90 group-hover:text-ink transition-colors">
            {summaryParts.length > 0 ? summaryParts.join(" · ") : tx("Thought process")}
          </span>
          {expanded ? (
            <ChevronDown className="h-3 w-3 opacity-55" />
          ) : (
            <ChevronRight className="h-3 w-3 opacity-55" />
          )}
        </button>
      )}

      {/* Compact inline file pills visible even when Thought process is collapsed */}
      {!expanded && fileBlocks.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 pl-5">
          {fileBlocks.map(({ id, file }) => {
            const basename = file.path.split("/").pop() ?? file.path;
            return (
              <button
                key={id}
                type="button"
                onClick={() => openFileInInspector(file.path)}
                title={`${file.path} — Click to inspect diff`}
                className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-shell hover:bg-raised border border-edge/80 text-[11.5px] transition-colors duration-150 cursor-pointer"
              >
                <Pencil className="h-2.5 w-2.5 text-faint" />
                <span className="font-mono text-ink/85">{basename}</span>
                {file.additions > 0 && (
                  <span className="font-mono text-[11px] text-success">+{file.additions}</span>
                )}
                {file.deletions > 0 && (
                  <span className="font-mono text-[11px] text-danger">-{file.deletions}</span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Expanded vertical timeline rail */}
      {expanded && (reasoningBlocks.length > 0 || fileCount > 0 || toolCount > 0) && (
        <div
          className={cn(
            "ml-[5.5px] pl-4 border-l space-y-2 py-0.5 transition-colors duration-200",
            isWorking ? "border-accent/40" : "border-edge",
          )}
        >
          {reasoningBlocks.map((r) => (
            <p
              key={r.id}
              className="text-[13px] leading-[1.6] text-faint max-w-[60ch] whitespace-pre-wrap animate-[fadeRoll_200ms_ease-out]"
            >
              {r.content}
            </p>
          ))}

          {fileBlocks.map(({ id, file }) => {
            const basename = file.path.split("/").pop() ?? file.path;
            return (
              <div
                key={id}
                className="relative flex items-center animate-[fadeRoll_200ms_ease-out]"
              >
                <span
                  className={cn(
                    "absolute -left-4 w-3 h-px",
                    isWorking ? "bg-accent/40" : "bg-edge",
                  )}
                />
                <button
                  type="button"
                  onClick={() => openFileInInspector(file.path)}
                  title={`${file.path} — Click to inspect diff`}
                  className="group inline-flex items-center gap-2 px-1.5 py-0.5 -ml-1.5 rounded-md hover:bg-raised transition-colors duration-150 cursor-pointer text-[12.5px]"
                >
                  <span className="inline-flex items-center justify-center h-[18px] w-[18px] rounded-[5px] border border-edge bg-shell/80 shrink-0">
                  <Pencil className="h-2.5 w-2.5 text-faint group-hover:text-accent transition-colors" />
                </span>
                  <span className="text-faint">{renderFileActionLabel(file)}</span>
                  <span className="font-mono text-ink/90 group-hover:text-accent transition-colors">
                    {basename}
                  </span>
                  {file.additions > 0 && (
                    <span className="font-mono text-[11.5px] text-success">
                      +{file.additions}
                    </span>
                  )}
                  {file.deletions > 0 && (
                    <span className="font-mono text-[11.5px] text-danger">
                      -{file.deletions}
                    </span>
                  )}
                </button>
              </div>
            );
          })}

          {toolBlocks.map((t) => {
            const isOpen = openToolId === t.id;
            return (
              <div
                key={t.id}
                className="relative space-y-1 animate-[fadeRoll_200ms_ease-out]"
              >
                <span
                  className={cn(
                    "absolute -left-4 top-3 w-3 h-px",
                    isWorking ? "bg-accent/40" : "bg-edge",
                  )}
                />
                <button
                  type="button"
                  onClick={() => setOpenToolId(isOpen ? null : t.id)}
                  className="group inline-flex items-center gap-2 px-1.5 py-0.5 -ml-1.5 rounded-md hover:bg-raised transition-colors duration-150 cursor-pointer text-[12.5px] max-w-full"
                >
                {t.status === "running" ? (
                  <AsciiSignalBar width={22} height={8} tone="accent" />
                ) : t.status === "error" ? (
                  <span className="inline-flex items-center justify-center h-[18px] w-[18px] rounded-[5px] border border-danger/40 bg-danger-soft/30 shrink-0">
                    <XCircle className="h-2.5 w-2.5 text-danger" />
                  </span>
                ) : (
                  <span className="inline-flex items-center justify-center h-[18px] w-[18px] rounded-[5px] border border-edge bg-shell/80 shrink-0">
                    <Terminal className="h-2.5 w-2.5 text-faint group-hover:text-ink transition-colors" />
                  </span>
                )}
                  {isShellTool(t.name) ? (
                    <>
                      <span className="text-faint shrink-0">{tx("Ran")}</span>
                      <span className="font-mono text-muted group-hover:text-ink truncate">{t.summary}</span>
                    </>
                  ) : (
                    <>
                      <span className="text-faint shrink-0">{tx("Used")}</span>
                      <span className="font-mono text-muted group-hover:text-ink shrink-0">{t.name}</span>
                      {t.summary && t.summary !== t.name && (
                        <span className="text-faint truncate">{t.summary.replace(`${t.name} `, "")}</span>
                      )}
                    </>
                  )}
                  {typeof t.exitCode === "number" && (
                    <span className="font-mono text-[10.5px] text-faint shrink-0">
                      exit {t.exitCode}
                    </span>
                  )}
                </button>
                {isOpen && t.output && (
                  <pre className="ml-4 px-3 py-2 rounded-lg border border-edge bg-terminal font-mono text-[11.5px] leading-relaxed text-muted overflow-x-auto whitespace-pre-wrap">
                    {t.output}
                  </pre>
                )}
                {!isOpen && t.status === "running" && t.output && (
                  <div className="relative ml-4 px-3 py-1.5 rounded-lg border border-edge/70 bg-terminal/80 font-mono text-[11px] leading-[1.45] text-faint overflow-hidden">
                    <div className="pointer-events-none absolute inset-x-0 top-0 h-3 bg-gradient-to-b from-terminal/90 to-transparent" />
                    <pre className="whitespace-pre-wrap truncate">
                      {t.output.split("\n").slice(-2).join("\n")}
                    </pre>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export const MessageItem = memo(function MessageItem({
  message,
  isLatest = false,
  checkpointNumber,
}: {
  message: Message;
  isLatest?: boolean;
  checkpointNumber?: number;
}) {
  const [copied, setCopied] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editDraft, setEditDraft] = useState("");
  const isStreaming = useZetaStore((s) =>
    Boolean(
      message.role === "assistant" &&
        isLatest &&
        s.threads[message.threadId]?.status === "working",
    ),
  );
  const rollbackAndEditMessage = useZetaStore((s) => s.rollbackAndEditMessage);
  const restoreGitCheckpoint = useZetaStore((s) => s.restoreGitCheckpoint);
  const forkThreadFromMessage = useZetaStore((s) => s.forkThreadFromMessage);
  const regenerateMessage = useZetaStore((s) => s.regenerateMessage);

  if (message.role === "system") {
    return (
      <div className="space-y-2">
        {message.blocks.map((block) =>
          block.type === "handoff" ? (
            <HandoffPill
              key={block.id}
              fromProvider={block.fromProvider}
              toProvider={block.toProvider}
              mode={block.mode}
              tokensSent={block.tokensSent}
            />
          ) : null,
        )}
      </div>
    );
  }

  if (message.role === "user") {
    const rawUserText = message.blocks
      .filter((b): b is Extract<MessageBlock, { type: "text" }> => b.type === "text")
      .map((b) => b.content)
      .join("\n");

    const startEdit = () => {
      setEditDraft(rawUserText);
      setEditing(true);
    };

    const submitRollback = () => {
      if (!editDraft.trim()) return;
      setEditing(false);
      void rollbackAndEditMessage(message.threadId, message.id, editDraft);
    };

    if (editing) {
      return (
        <div className="flex flex-col items-end">
          <div className="relative w-full max-w-[90%] rounded-2xl border border-edge-strong bg-card/95 overflow-hidden shadow-xl animate-[deckReveal_220ms_cubic-bezier(0.22,1,0.36,1)_both]">
            <AsciiMatrixSurface mode="reveal" revealDurationMs={950} opacity={0.24} />

            {/* Living Matrix header strip matching ApprovalCard */}
            <div className="relative overflow-hidden flex items-center justify-between gap-2 h-8 px-3.5 bg-terminal border-b border-edge">
              <AsciiMatrixSurface mode="continuous" opacity={0.22} />
              <div className="relative z-10 flex items-center gap-2 min-w-0">
                <RotateCcw className="h-3 w-3 text-accent shrink-0" />
                <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink/90 truncate">
                  <DecodeText text="CHECKPOINT // EDIT & ROLLBACK" durationMs={320} />
                </span>
              </div>
              {typeof checkpointNumber === "number" && (
                <span className="relative z-10 font-mono text-[10px] text-faint shrink-0">
                  #{String(checkpointNumber).padStart(2, "0")}
                </span>
              )}
            </div>

            <div className="relative z-10 p-3.5 space-y-2.5">
              <textarea
                autoFocus
                rows={3}
                value={editDraft}
                onChange={(e) => setEditDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    submitRollback();
                  } else if (e.key === "Escape") {
                    setEditing(false);
                  }
                }}
                className="w-full resize-none rounded-xl border border-edge bg-terminal px-3 py-2 text-[14px] leading-relaxed text-ink focus:outline-none focus:border-accent/50"
              />
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[10.5px] text-faint">
                  {tx("Rewinds files & transcript to this turn")}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditing(false)}
                    className="h-7 px-2.5 rounded-lg text-xs text-muted hover:text-ink hover:bg-raised transition-colors cursor-pointer"
                  >
                    {tx("Cancel")}
                  </button>
                  <button
                    type="button"
                    disabled={!editDraft.trim()}
                    onClick={submitRollback}
                    className="inline-flex items-center gap-1.5 h-7 px-3 rounded-lg bg-ink text-bg text-xs font-medium hover:opacity-90 disabled:opacity-40 transition-opacity cursor-pointer"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>{tx("Rollback & Re-run")}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      );
    }

    const checkpointLabel =
      typeof checkpointNumber === "number"
        ? `#${String(checkpointNumber).padStart(2, "0")}`
        : null;

    return (
      <div className="group/user flex flex-col items-end gap-1.5">
        {checkpointLabel && checkpointNumber && checkpointNumber > 1 && (
          <div className="w-full flex items-center gap-2.5 pb-1 select-none opacity-60 group-hover/user:opacity-100 transition-opacity">
            <span className="flex-1 h-px bg-edge/70" />
            <span className="font-mono text-[10px] tracking-[0.12em] text-faint">
              CHECKPOINT {checkpointLabel}
            </span>
            <span className="w-6 h-px bg-edge/70" />
          </div>
        )}
        <div className="max-w-[82%] rounded-2xl bg-raised/90 px-4 py-2.5 text-ink/95">
          {message.blocks.map((block) =>
            block.type === "text" ? (
              <UserMessageText key={block.id} text={block.content} />
            ) : null,
          )}
        </div>
        <div className="flex items-center gap-1.5 opacity-0 group-hover/user:opacity-100 transition-opacity duration-150 pr-1">
          {checkpointLabel && (
            <span className="font-mono text-[10.5px] text-faint/80 px-1">
              {checkpointLabel}
            </span>
          )}
          {message.gitCheckpointHash && (
            <button
              type="button"
              onClick={() =>
                void restoreGitCheckpoint(
                  message.threadId,
                  message.gitCheckpointHash!,
                )
              }
              title={`Restore Git working tree to pre-turn snapshot (${message.gitCheckpointHash.slice(0, 7)})`}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] text-faint hover:text-accent hover:bg-accent/10 transition-colors cursor-pointer"
            >
              <GitBranch className="h-3 w-3" />
              <span>{tx("Restore checkpoint")}</span>
            </button>
          )}
          <button
            type="button"
            onClick={startEdit}
            title={tx("Edit prompt & rollback thread to this checkpoint")}
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] text-faint hover:text-ink hover:bg-raised transition-colors cursor-pointer"
          >
            <RotateCcw className="h-3 w-3" />
            <span>{tx("Edit & Rollback")}</span>
          </button>
        </div>
      </div>
    );
  }

  // Chronological "text → tools → text" flow, the way the agent actually worked
  const segments = buildTranscriptSegments(message.blocks);
  const lastSegment = segments[segments.length - 1];
  const textBlocks = message.blocks.filter(
    (b): b is Extract<MessageBlock, { type: "text" }> => b.type === "text",
  );
  const approvalBlocks = message.blocks.filter(
    (b): b is Extract<MessageBlock, { type: "approval" }> => b.type === "approval",
  );
  const rateLimitBlocks = message.blocks.filter(
    (b): b is Extract<MessageBlock, { type: "rate_limit" }> => b.type === "rate_limit",
  );

  // Working = streaming and the newest thing on screen is not prose (or nothing arrived yet)
  const isWorkingNow = isStreaming && (!lastSegment || lastSegment.kind !== "text");
  const isStreamingText = isStreaming && lastSegment?.kind === "text";
  const plainText = textBlocks.map((b) => b.content).join("\n\n");

  const handleCopy = () => {
    if (!plainText) return;
    void navigator.clipboard?.writeText(plainText);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  return (
    <div className="group/msg space-y-3">
      {/* Quiet agent turn identity header — glows with accent while actively streaming */}
      {(message.model || isStreaming) && (
        <div className="flex items-center gap-2 select-none">
          <span
            className={cn(
              "flex items-center justify-center h-5 w-5 rounded-md border transition-colors duration-200",
              isStreaming
                ? "border-accent/40 bg-accent-soft text-accent"
                : "border-edge bg-shell text-muted",
            )}
          >
            <ZetaLogo size={11} />
          </span>
          {message.model && (
            <span className="font-mono text-[11.5px] text-muted">
              {message.model}
            </span>
          )}
          {isStreaming ? (
            <span className="inline-flex items-center gap-1.5 font-mono text-[10.5px] text-accent">
              <span className="h-1.5 w-1.5 rounded-full bg-accent animate-pulse" />
              <span>{tx("LIVE")}</span>
            </span>
          ) : (
            <span className="font-mono text-[10.5px] text-faint opacity-0 group-hover/msg:opacity-100 transition-opacity tabular-nums">
              {message.createdAt}
            </span>
          )}
        </div>
      )}

      {segments.map((seg) => {
        const isLast = seg === lastSegment;
        if (seg.kind === "text") {
          return (
            <EditorialProse key={seg.id} text={seg.block.content} isStreaming={isStreamingText && isLast} />
          );
        }
        if (seg.kind === "subagent") {
          return <SubagentCard key={seg.id} block={seg.block} steps={seg.steps} />;
        }
        return (
          <ActivityRail
            key={seg.id}
            reasoningBlocks={seg.reasoning}
            toolBlocks={seg.tools}
            fileBlocks={seg.files}
            isWorking={isWorkingNow && isLast}
            hasAnswer={!isLast}
          />
        );
      })}

      {/* Nothing streamed yet: show the live working strip on its own */}
      {isWorkingNow && lastSegment?.kind !== "activity" && (
        <ActivityRail reasoningBlocks={[]} toolBlocks={[]} fileBlocks={[]} isWorking hasAnswer={false} />
      )}

      {isStreamingText && (
        <div className="flex items-center gap-2 pt-0.5 text-[11px] font-mono text-faint select-none">
          <AsciiSignalBar width={28} height={8} tone="accent" />
          <span className="text-accent/90">{tx("Streaming")}</span>
          <span className="opacity-45">·</span>
          <StreamingElapsedText active={isStreamingText} />
        </div>
      )}

      {approvalBlocks.map((b) => (
        <ApprovalCard
          key={b.id}
          threadId={message.threadId}
          approval={b.approval}
        />
      ))}

      {rateLimitBlocks.map((b) => (
        <RateLimitHandoffCard
          key={b.id}
          threadId={message.threadId}
          blockId={b.id}
          provider={b.provider}
          model={b.model}
          resetLabel={b.resetLabel}
          resolved={b.resolved}
          resumedWith={b.resumedWith}
        />
      ))}

      {/* Discreet hover-only action bar */}
      {plainText && !isStreaming && (
        <div className="flex flex-wrap items-center gap-1 pt-0.5 text-[11px] text-faint opacity-0 group-hover/msg:opacity-100 transition-opacity duration-150">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-raised hover:text-ink transition-colors cursor-pointer"
          >
            {copied ? <Check className="h-3 w-3 text-success" /> : <Copy className="h-3 w-3" />}
            <span>{copied ? "Copied" : "Copy"}</span>
          </button>
          <button
            type="button"
            onClick={() => void forkThreadFromMessage(message.threadId, message.id)}
            title={tx("Fork a new branch from this message")}
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-raised hover:text-ink transition-colors cursor-pointer"
          >
            <GitFork className="h-3 w-3" />
            <span>{tx("Fork from here")}</span>
          </button>
          <button
            type="button"
            onClick={() => void regenerateMessage(message.threadId, message.id)}
            title={tx("Regenerate response from this checkpoint")}
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-raised hover:text-ink transition-colors cursor-pointer"
          >
            <RefreshCw className="h-3 w-3" />
            <span>{tx("Regenerate")}</span>
          </button>
          <span className="opacity-35 px-0.5">·</span>
          {message.model && <span className="font-mono">{message.model}</span>}
          <span className="tabular-nums">{message.createdAt}</span>
        </div>
      )}
    </div>
  );
});
