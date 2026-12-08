import { memo, useState, type ReactNode } from "react";
import {
  AlertCircle,
  Check,
  Copy,
  GitBranch,
  GitFork,
  LogIn,
  PanelRightOpen,
  RefreshCw,
  RotateCcw,
  Settings,
} from "lucide-react";
import {
  AsciiMatrixSurface,
  AsciiSignalBar,
  DecodeText,
  ZetaLogo,
} from "../../components/ui";
import type { Message, MessageBlock, ProviderId } from "../../core/contracts/types";
import { useLoginModalStore } from "../../core/store/useLoginModalStore";
import { CLI_LOGIN_PROVIDERS, useProvidersStore } from "../../core/store/useProvidersStore";
import { useZetaStore } from "../../core/store/useZetaStore";
import { cn } from "../../lib/cn";
import { ApprovalCard } from "./ApprovalCard";
import { HandoffPill } from "./HandoffPill";
import { RateLimitHandoffCard } from "./RateLimitHandoffCard";
import { linkifyRefs, looksLikePath, PathChip, UserMessageBody } from "./MessageRefs";
import { SubagentCard } from "./SubagentCard";
import { ActivityRail, StreamingElapsedText } from "./ActivityRail";
import { buildTranscriptSegments } from "./transcriptSegments";
import { tx } from "../../lib/i18n";

/** Agent prose: inline code, bold, and clickable chips for files, paths and links. */
function InlineProse({ text }: { text: string }) {
  const parts = text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g);

  return (
    <>
      {parts.map((part, i) => {
        if (part.startsWith("`") && part.endsWith("`")) {
          const inner = part.slice(1, -1);
          if (looksLikePath(inner)) {
            return <PathChip key={i} rawPath={inner} />;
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
        return <span key={i}>{linkifyRefs(part, `p${i}`)}</span>;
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

const AUTH_ERROR_RE =
  /\b(401|unauthorized|missing bearer|not logged in|authentication|auth required|login required|invalid api key|sign in)\b/i;

function ErrorResponseCard({
  message,
  provider,
}: {
  message: string;
  provider?: ProviderId;
}) {
  const openSettings = useZetaStore((s) => s.openSettings);
  const runtimes = useProvidersStore((s) => s.runtimes);
  const refreshIdentities = useProvidersStore((s) => s.refreshIdentities);

  const isAuthError = AUTH_ERROR_RE.test(message);
  const providerName =
    (provider && runtimes[provider]?.displayName) || provider || "Provider";
  const canCliLogin = Boolean(provider && CLI_LOGIN_PROVIDERS.has(provider));

  return (
    <div className="rounded-xl border border-danger/40 bg-danger-soft/75 px-3.5 py-3 space-y-2.5">
      <div className="flex items-start gap-2.5">
        <AlertCircle className="h-4 w-4 text-danger shrink-0 mt-0.5" />
        <div className="min-w-0 flex-1 space-y-1">
          <div className="text-[13px] font-semibold text-danger">
            {isAuthError
              ? `${tx("Sign in required for")} ${providerName}`
              : `${providerName} ${tx("returned an error")}`}
          </div>
          <p className="text-[12px] text-danger/90 font-mono whitespace-pre-wrap break-words leading-relaxed">
            {message}
          </p>
        </div>
      </div>

      {isAuthError && (
        <div className="flex flex-wrap items-center gap-2 pl-6">
          {canCliLogin && provider && (
            <button
              type="button"
              onClick={() => {
                useLoginModalStore.getState().openProviderLogin(
                  provider,
                  providerName,
                  undefined,
                  () => {
                    void refreshIdentities();
                  },
                );
              }}
              className="inline-flex items-center gap-1.5 h-7 px-3 rounded-lg bg-danger text-bg text-xs font-medium hover:opacity-90 transition-opacity cursor-pointer"
            >
              <LogIn className="h-3.5 w-3.5" />
              <span>
                {tx("Sign in to")} {providerName}
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={() => openSettings("providers")}
            className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-lg border border-danger/35 text-danger hover:bg-danger/15 text-xs font-medium transition-colors cursor-pointer"
          >
            <Settings className="h-3 w-3" />
            <span>{tx("Configure providers")}</span>
          </button>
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
              <UserMessageBody key={block.id} text={block.content} />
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
  const errorBlocks = message.blocks.filter(
    (b): b is Extract<MessageBlock, { type: "error" }> => b.type === "error",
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
            segment={seg}
            isWorking={isWorkingNow && isLast}
            hasAnswer={!isLast}
          />
        );
      })}

      {/* Nothing streamed yet: show the live working strip on its own */}
      {isWorkingNow && lastSegment?.kind !== "activity" && (
        <ActivityRail segment={null} isWorking hasAnswer={false} />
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

      {errorBlocks.map((b) => (
        <ErrorResponseCard
          key={b.id}
          message={b.message}
          provider={b.provider ?? message.provider}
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
