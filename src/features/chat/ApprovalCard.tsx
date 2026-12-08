import { useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CornerDownLeft,
  ShieldAlert,
  Sparkles,
  Terminal,
} from "lucide-react";
import {
  AsciiMatrixSurface,
  DecodeText,
  HoverGlideList,
} from "../../components/ui";
import type { ApprovalRequest } from "../../core/contracts/types";
import { useZetaStore } from "../../core/store/useZetaStore";
import { cn } from "../../lib/cn";
import { tx } from "../../lib/i18n";

interface ApprovalCardProps {
  threadId: string;
  approval: ApprovalRequest;
}

/**
 * Calm monochrome + single-accent Matrix Decision & Approval Card:
 * - Full-width Matrix ASCII texture across the top header band.
 * - On appear, a full-card Matrix reveal sweeps across the background and dissolves cleanly.
 * - Restrained monochrome + active accent palette (zero rainbow clutter).
 */
export function ApprovalCard({ threadId, approval }: ApprovalCardProps) {
  const [showDetails, setShowDetails] = useState(false);
  const [customReply, setCustomReply] = useState("");

  const respondToApproval = useZetaStore((s) => s.respondToApproval);
  const isResolved = approval.status === "resolved";
  const isQuestion = approval.kind === "question";

  const chosenLabel =
    approval.options.find((o) => o.id === approval.selectedOptionId)?.label ??
    approval.selectedOptionId;

  if (isResolved) {
    return (
      <div className="rounded-xl border border-edge bg-shell/80 overflow-hidden">
        <button
          type="button"
          onClick={() => setShowDetails((v) => !v)}
          className="w-full flex items-center justify-between gap-2.5 px-3 py-2 text-left hover:bg-raised/60 transition-colors duration-150 cursor-pointer"
        >
          <div className="flex items-center gap-2 min-w-0">
            <CheckCircle2 className="h-3.5 w-3.5 text-muted shrink-0" />
            <span className="text-xs font-medium text-ink/90 truncate">
              {approval.title}
            </span>
            {chosenLabel && (
              <span className="font-mono text-[11px] text-faint truncate">
                · {chosenLabel}
              </span>
            )}
          </div>
          {approval.commandPreview &&
            (showDetails ? (
              <ChevronDown className="h-3.5 w-3.5 text-faint shrink-0" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5 text-faint shrink-0" />
            ))}
        </button>

        {showDetails && approval.commandPreview && (
          <div className="px-3 pb-2.5 pt-0.5">
            <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-terminal border border-edge font-mono text-[11.5px] text-muted overflow-x-auto">
              <Terminal className="h-3 w-3 text-faint shrink-0" />
              <code className="whitespace-pre">{approval.commandPreview}</code>
            </div>
          </div>
        )}
      </div>
    );
  }

  const handleCustomSubmit = () => {
    const trimmed = customReply.trim();
    if (!trimmed) return;
    setCustomReply("");
    void respondToApproval(threadId, approval.requestId, trimmed);
  };

  return (
    <div className="relative rounded-2xl border border-edge-strong bg-card/95 overflow-hidden shadow-lg">
      {/* One-shot Matrix reveal backdrop across the whole card on mount -> fades out cleanly */}
      <AsciiMatrixSurface mode="reveal" revealDurationMs={1200} opacity={0.26} />

      {/* Top header strip with full-width flowing Matrix ASCII background */}
      <div className="relative flex items-center justify-between gap-2 h-8 px-3.5 bg-terminal border-b border-edge overflow-hidden">
        <AsciiMatrixSurface mode="continuous" opacity={0.22} />
        <div className="relative z-10 flex items-center gap-2 min-w-0">
          <span className="h-1.5 w-1.5 rounded-full bg-accent shrink-0" />
          <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink/85 truncate">
            <DecodeText
              text={
                isQuestion
                  ? "SIGNAL // SELECT DIRECTION"
                  : "EXECUTION GATE // APPROVAL REQUIRED"
              }
              durationMs={380}
            />
          </span>
        </div>
        <span className="relative z-10 font-mono text-[10px] text-faint shrink-0">
          {isQuestion ? `${approval.options.length} options` : "supervised"}
        </span>
      </div>

      {/* Body (calm monochrome + single accent) */}
      <div className="relative z-10 p-4 space-y-3.5">
        <div className="flex items-start gap-2.5">
          {isQuestion ? (
            <Sparkles className="h-4 w-4 text-muted mt-0.5 shrink-0" />
          ) : (
            <ShieldAlert className="h-4 w-4 text-muted mt-0.5 shrink-0" />
          )}
          <div className="min-w-0">
            <h4 className="text-[14px] font-semibold text-ink">{approval.title}</h4>
            <p className="text-xs text-muted mt-0.5 leading-relaxed">
              {approval.description}
            </p>
          </div>
        </div>

        {/* Command preview */}
        {approval.commandPreview && (
          <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-terminal border border-edge font-mono text-[12px] text-ink/90 overflow-x-auto">
            <Terminal className="h-3.5 w-3.5 text-faint shrink-0" />
            <code className="whitespace-pre">{approval.commandPreview}</code>
          </div>
        )}

        {/* Multi-choice Question options */}
        {isQuestion ? (
          <div className="space-y-2.5">
            <HoverGlideList pillClassName="rounded-xl">
              <div className="space-y-1">
                {approval.options.map((opt, idx) => (
                  <button
                    key={opt.id}
                    type="button"
                    data-glide-item
                    onClick={() =>
                      void respondToApproval(threadId, approval.requestId, opt.id)
                    }
                    className="group w-full flex items-start gap-3 px-3 py-2.5 rounded-xl border border-edge/80 hover:border-edge-strong text-left transition-colors duration-150 cursor-pointer"
                  >
                    <span className="font-mono text-[11px] text-faint group-hover:text-accent pt-0.5 transition-colors shrink-0">
                      {String(idx + 1).padStart(2, "0")}
                    </span>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[13px] font-medium text-ink">
                          {opt.label}
                        </span>
                        {opt.recommended && (
                          <span className="px-1.5 py-0.5 rounded bg-raised text-[10px] font-medium text-accent">
                            {tx("Recommended")}
                          </span>
                        )}
                      </div>
                      {opt.description && (
                        <p className="text-[11.5px] text-faint mt-0.5 leading-relaxed">
                          {opt.description}
                        </p>
                      )}
                    </div>
                    <ArrowRight className="h-3.5 w-3.5 text-faint group-hover:text-ink group-hover:translate-x-0.5 transition-all mt-1 shrink-0" />
                  </button>
                ))}
              </div>
            </HoverGlideList>

            {approval.allowCustomInput && (
              <div className="flex items-center gap-2 px-3 h-9 rounded-xl border border-edge bg-terminal focus-within:border-edge-strong transition-colors">
                <input
                  value={customReply}
                  onChange={(e) => setCustomReply(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleCustomSubmit();
                    }
                  }}
                  placeholder={tx("Or type your own direction…")}
                  className="flex-1 min-w-0 bg-transparent text-xs text-ink placeholder:text-faint focus:outline-none"
                />
                <button
                  type="button"
                  disabled={!customReply.trim()}
                  onClick={handleCustomSubmit}
                  className="inline-flex items-center gap-1 px-2 h-6 rounded-md bg-raised hover:bg-raised-hover text-[11px] text-ink disabled:opacity-35 transition-colors cursor-pointer"
                >
                  <span>{tx("Send")}</span>
                  <CornerDownLeft className="h-3 w-3" />
                </button>
              </div>
            )}
          </div>
        ) : (
          /* Clean monochrome approval buttons (high-contrast white primary + subtle secondary + quiet cancel) */
          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            {approval.options.map((opt) => {
              const isPrimary = opt.variant === "primary";
              const isDanger = opt.variant === "danger";
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() =>
                    void respondToApproval(threadId, approval.requestId, opt.id)
                  }
                  className={cn(
                    "inline-flex items-center justify-center h-8 px-3 rounded-lg text-xs font-medium transition-colors duration-150 cursor-pointer",
                    isPrimary && "bg-ink text-bg hover:opacity-90",
                    !isPrimary &&
                      !isDanger &&
                      "bg-raised text-ink border border-edge hover:bg-raised-hover",
                    isDanger &&
                      "bg-transparent text-muted hover:text-ink hover:bg-raised border border-transparent",
                  )}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
