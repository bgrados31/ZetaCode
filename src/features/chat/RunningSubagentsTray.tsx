import { useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { Bot, ChevronDown, ChevronUp } from "lucide-react";
import { useZetaStore } from "../../core/store/useZetaStore";
import { tx } from "../../lib/i18n";
import { formatElapsed, SubagentStatusIcon, useNowTicker, type ToolMessageBlock } from "./SubagentCard";

const NONE: ToolMessageBlock[] = [];

/**
 * Live list of subagents working in the active chat, docked above the composer. Only shown while
 * the turn runs; a subagent that finished stays in its transcript card, not here.
 */
export function RunningSubagentsTray() {
  const [collapsed, setCollapsed] = useState(false);
  // useShallow keeps this stable across token deltas: block objects keep their identity
  const running = useZetaStore(
    useShallow((s) => {
      const id = s.activeThreadId;
      const status = id ? s.threads[id]?.status : undefined;
      // A turn that ended (done, error, interrupted) can leave stale "running" blocks behind
      if (!id || (status !== "working" && status !== "waiting" && status !== "awaiting_input")) return NONE;
      const out: ToolMessageBlock[] = [];
      for (const m of s.messagesByThread[id] ?? []) {
        for (const b of m.blocks) {
          if (b.type === "tool" && b.subagent && b.status === "running") out.push(b);
        }
      }
      return out.length ? out : NONE;
    }),
  );
  const now = useNowTicker(running.length > 0);

  if (running.length === 0) return null;

  return (
    <div className="mb-2 rounded-2xl border border-edge bg-overlay/95 backdrop-blur-xl shadow-sm overflow-hidden animate-[fadeRoll_180ms_ease-out]">
      <button
        type="button"
        onClick={() => setCollapsed((v) => !v)}
        aria-expanded={!collapsed}
        className="w-full min-h-10 flex items-center justify-between gap-2 px-3 py-2 text-xs text-muted hover:text-ink transition-colors cursor-pointer"
      >
        <span className="flex items-center gap-2">
          <Bot className="h-3.5 w-3.5 text-accent" />
          <span className="font-medium text-ink">{tx("Running")}</span>
          <span className="font-mono text-faint tabular-nums">{running.length}</span>
        </span>
        {collapsed ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
      </button>
      {!collapsed && (
        <ul className="px-1 pb-1 space-y-0.5">
          {running.map((b) => (
            <li
              key={b.id}
              className="flex items-center justify-between gap-2 min-w-0 px-2 py-1.5 rounded-xl bg-raised/50 text-xs"
            >
              <span className="flex items-center gap-2 min-w-0">
                <SubagentStatusIcon status={b.status} />
                <span className="font-mono text-[11px] text-muted shrink-0">{b.subagent?.agentType}</span>
                <span className="text-ink/90 truncate">{b.summary}</span>
              </span>
              {b.startedAt && (
                <span className="font-mono text-[10.5px] text-faint tabular-nums shrink-0">
                  {formatElapsed(now - b.startedAt)}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
