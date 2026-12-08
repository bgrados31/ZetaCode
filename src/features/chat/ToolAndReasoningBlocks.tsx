import { useState } from "react";
import {
  Brain,
  Check,
  ChevronDown,
  ChevronRight,
  Terminal,
  XCircle,
} from "lucide-react";
import { AsciiSignalBar } from "../../components/ui";
import { tx } from "../../lib/i18n";

export function ReasoningBlock({
  content,
  durationMs,
}: {
  content: string;
  durationMs?: number;
}) {
  const [open, setOpen] = useState(false);

  return (
    <div className="rounded-xl border border-edge bg-shell/60 overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between gap-2 px-3 py-2 text-xs text-muted hover:text-ink transition-colors cursor-pointer"
      >
        <span className="flex items-center gap-2 min-w-0">
          <Brain className="h-3.5 w-3.5 text-accent shrink-0" />
          <span className="font-medium truncate">{tx("Reasoning")}</span>
          {durationMs && (
            <span className="text-[11px] text-faint font-mono">
              {(durationMs / 1000).toFixed(1)}s
            </span>
          )}
        </span>
        {open ? (
          <ChevronDown className="h-3.5 w-3.5 shrink-0" />
        ) : (
          <ChevronRight className="h-3.5 w-3.5 shrink-0" />
        )}
      </button>
      {open && (
        <div className="px-3 pb-3 pt-1 text-xs text-muted leading-relaxed border-t border-edge/60 whitespace-pre-wrap">
          {content}
        </div>
      )}
    </div>
  );
}

export function ToolBlock({
  name,
  summary,
  status,
  exitCode,
  output,
}: {
  name: string;
  summary: string;
  status: "running" | "success" | "error";
  exitCode?: number;
  output?: string;
}) {
  const [open, setOpen] = useState(false);

  return (
    <div className="rounded-xl border border-edge bg-terminal overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between gap-2 px-3 py-2 text-xs hover:bg-raised/40 transition-colors cursor-pointer"
      >
        <div className="flex items-center gap-2 min-w-0">
          {status === "running" ? (
            <AsciiSignalBar width={28} height={9} tone="success" />
          ) : status === "success" ? (
            <Check className="h-3.5 w-3.5 text-success shrink-0" />
          ) : (
            <XCircle className="h-3.5 w-3.5 text-danger shrink-0" />
          )}
          <Terminal className="h-3.5 w-3.5 text-faint shrink-0" />
          <span className="font-mono text-ink/90 shrink-0">{name}</span>
          <span className="text-muted truncate">{summary}</span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {typeof exitCode === "number" && (
            <span className="font-mono text-[10px] text-faint">exit {exitCode}</span>
          )}
          {output &&
            (open ? (
              <ChevronDown className="h-3.5 w-3.5 text-faint" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5 text-faint" />
            ))}
        </div>
      </button>

      {open && output && (
        <pre className="px-3 py-2.5 border-t border-edge font-mono text-[11px] leading-relaxed text-muted overflow-x-auto whitespace-pre-wrap">
          {output}
        </pre>
      )}
    </div>
  );
}
