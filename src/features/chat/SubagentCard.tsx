import { memo, useEffect, useState } from "react";
import { Bot, Check, ChevronDown, ChevronRight, XCircle } from "lucide-react";
import { AsciiSignalBar } from "../../components/ui";
import type { MessageBlock } from "../../core/contracts/types";
import { cn } from "../../lib/cn";
import { tx } from "../../lib/i18n";

export type ToolMessageBlock = Extract<MessageBlock, { type: "tool" }>;

/** Re-renders once a second while `active`, for live elapsed timers. */
export function useNowTicker(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [active]);
  return now;
}

export function formatElapsed(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  return `${m}m ${String(s % 60).padStart(2, "0")}s`;
}

export function SubagentStatusIcon({ status }: { status: ToolMessageBlock["status"] }) {
  if (status === "running") return <AsciiSignalBar width={22} height={9} tone="accent" />;
  if (status === "success") return <Check className="h-3.5 w-3.5 text-success shrink-0" />;
  return <XCircle className="h-3.5 w-3.5 text-danger shrink-0" />;
}

interface SubagentCardProps {
  block: ToolMessageBlock;
  /** Tool calls the subagent itself made (blocks whose parentCallId is this call). */
  steps: ToolMessageBlock[];
}

/**
 * One delegated agent inside the chat: what it was asked to do, live progress and the tools
 * it used. Its own prose never streams into the main answer; the final report is in the card.
 */
export const SubagentCard = memo(function SubagentCard({ block, steps }: SubagentCardProps) {
  const [open, setOpen] = useState(false);
  const running = block.status === "running";
  const now = useNowTicker(running);
  const elapsed = running && block.startedAt ? formatElapsed(now - block.startedAt) : null;
  const lastStep = steps[steps.length - 1];

  return (
    <div
      className={cn(
        "rounded-xl border bg-shell/60 overflow-hidden transition-colors duration-200",
        running ? "border-accent/35" : "border-edge",
      )}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="w-full min-h-10 flex items-center justify-between gap-2 px-3 py-2 text-xs hover:bg-raised/40 transition-colors cursor-pointer"
      >
        <span className="flex items-center gap-2 min-w-0">
          <SubagentStatusIcon status={block.status} />
          <Bot className={cn("h-3.5 w-3.5 shrink-0", running ? "text-accent" : "text-faint")} />
          <span className="font-mono text-[11px] text-muted shrink-0">
            {block.subagent?.agentType ?? tx("Subagent")}
          </span>
          <span className="text-ink/90 truncate">{block.summary}</span>
        </span>
        <span className="flex items-center gap-2 shrink-0 font-mono text-[10.5px] text-faint tabular-nums">
          <span>
            {steps.length} {steps.length === 1 ? tx("step") : tx("steps")}
          </span>
          {elapsed && <span className="text-accent/90">{elapsed}</span>}
          {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
        </span>
      </button>

      {running && !open && lastStep && (
        <div className="px-3 pb-2 -mt-0.5 text-[11px] text-faint truncate">
          <span className="font-mono text-muted">{lastStep.name}</span> {lastStep.summary}
        </div>
      )}

      {open && (
        <div className="border-t border-edge/60">
          {steps.length > 0 && (
            <ul className="px-3 py-2 space-y-1">
              {steps.map((s) => (
                <li key={s.id} className="flex items-center gap-2 min-w-0 text-[11px]">
                  <SubagentStatusIcon status={s.status} />
                  <span className="font-mono text-muted shrink-0">{s.name}</span>
                  <span className="text-faint truncate">{s.summary}</span>
                </li>
              ))}
            </ul>
          )}
          {block.output && (
            <pre className="px-3 py-2.5 border-t border-edge/60 font-mono text-[11px] leading-relaxed text-muted whitespace-pre-wrap max-h-72 overflow-y-auto">
              {block.output}
            </pre>
          )}
          {steps.length === 0 && !block.output && (
            <div className="px-3 py-2 text-[11px] text-faint">{tx("Starting…")}</div>
          )}
        </div>
      )}
    </div>
  );
});
