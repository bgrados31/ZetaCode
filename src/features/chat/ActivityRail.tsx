import { memo, useEffect, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  FileText,
  Globe,
  Pencil,
  Search,
  Terminal,
  Wrench,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import { AsciiMatrixSurface, AsciiSignalBar, DecodeText } from "../../components/ui";
import type { FileChange, MessageBlock } from "../../core/contracts/types";
import { useZetaStore } from "../../core/store/useZetaStore";
import { cn } from "../../lib/cn";
import { tx } from "../../lib/i18n";
import {
  shortTarget,
  summarizeActivity,
  toolCategory,
  type ActivitySegment,
  type ToolCategory,
} from "./transcriptSegments";

/**
 * Isolated elapsed timer so the 100ms tick only re-renders a tiny <span>
 * instead of re-parsing and re-rendering the entire streaming MessageItem.
 */
export const StreamingElapsedText = memo(function StreamingElapsedText({ active }: { active: boolean }) {
  const [elapsedMs, setElapsedMs] = useState(0);
  useEffect(() => {
    if (!active) {
      setElapsedMs(0);
      return;
    }
    const start = performance.now();
    const id = window.setInterval(() => setElapsedMs(performance.now() - start), 100);
    return () => window.clearInterval(id);
  }, [active]);
  return <span className="tabular-nums">{(elapsedMs / 1000).toFixed(1)}s</span>;
});

const CATEGORY_UI: Record<ToolCategory, { icon: LucideIcon; verb: string }> = {
  edit: { icon: Pencil, verb: "Edited" },
  read: { icon: FileText, verb: "Read" },
  search: { icon: Search, verb: "Searched" },
  shell: { icon: Terminal, verb: "Ran" },
  web: { icon: Globe, verb: "Fetched" },
  tool: { icon: Wrench, verb: "Used" },
};

function fileVerb(file: FileChange): string {
  if (file.kind === "created") return tx("Created");
  if (file.kind === "deleted") return tx("Deleted");
  return tx("Edited");
}

function RowIcon({ icon: Icon, status, working }: { icon: LucideIcon; status?: string; working: boolean }) {
  if (status === "running") return <AsciiSignalBar width={22} height={8} tone="accent" />;
  return (
    <span
      className={cn(
        "inline-flex items-center justify-center h-[18px] w-[18px] rounded-[5px] border shrink-0",
        status === "error" ? "border-danger/40 bg-danger-soft/30" : "border-edge bg-shell/80",
      )}
    >
      {status === "error" ? (
        <XCircle className="h-2.5 w-2.5 text-danger" />
      ) : (
        <Icon className={cn("h-2.5 w-2.5 transition-colors", working ? "text-accent/80" : "text-faint group-hover:text-ink")} />
      )}
    </span>
  );
}

function ToolRow({ block, working }: { block: Extract<MessageBlock, { type: "tool" }>; working: boolean }) {
  const [open, setOpen] = useState(false);
  const category = toolCategory(block.name);
  const ui = CATEGORY_UI[category];
  const target =
    category === "edit" || category === "read" ? shortTarget(block.summary) : block.summary !== block.name ? block.summary : "";

  return (
    <div className="space-y-1 animate-[fadeRoll_200ms_ease-out]">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        title={block.summary}
        className="group inline-flex items-center gap-2 px-1.5 py-0.5 -ml-1.5 rounded-md hover:bg-raised transition-colors duration-150 cursor-pointer text-[12.5px] max-w-full"
      >
        <RowIcon icon={ui.icon} status={block.status} working={working} />
        <span className="text-faint shrink-0">{tx(ui.verb)}</span>
        {category === "tool" && <span className="font-mono text-ink/90 shrink-0">{block.name}</span>}
        {target && (
          <span className={cn("font-mono truncate", category === "tool" ? "text-faint" : "text-ink/90 group-hover:text-ink")}>
            {target}
          </span>
        )}
      </button>
      {open && block.output && (
        <pre className="ml-4 px-3 py-2 rounded-lg border border-edge bg-terminal font-mono text-[11.5px] leading-relaxed text-muted overflow-x-auto whitespace-pre-wrap max-h-80 overflow-y-auto">
          {block.output}
        </pre>
      )}
      {!open && block.status === "running" && block.output && (
        <div className="ml-4 px-3 py-1.5 rounded-lg border border-edge/70 bg-terminal/80 font-mono text-[11px] leading-[1.45] text-faint overflow-hidden">
          <pre className="whitespace-pre-wrap truncate">{block.output.split("\n").slice(-2).join("\n")}</pre>
        </div>
      )}
    </div>
  );
}

function FileRow({ file, working }: { file: FileChange; working: boolean }) {
  const openFileInInspector = useZetaStore((s) => s.openFileInInspector);
  const name = file.path.split(/[\\/]/).pop() ?? file.path;
  return (
    <button
      type="button"
      onClick={() => openFileInInspector(file.path)}
      title={file.path}
      className="group inline-flex items-center gap-2 px-1.5 py-0.5 -ml-1.5 rounded-md hover:bg-raised transition-colors duration-150 cursor-pointer text-[12.5px] max-w-full animate-[fadeRoll_200ms_ease-out]"
    >
      <RowIcon icon={Pencil} working={working} />
      <span className="text-faint shrink-0">{fileVerb(file)}</span>
      <span className="font-mono text-ink/90 group-hover:text-accent transition-colors truncate">{name}</span>
      {file.additions > 0 && <span className="font-mono text-[11.5px] text-success">+{file.additions}</span>}
      {file.deletions > 0 && <span className="font-mono text-[11.5px] text-danger">-{file.deletions}</span>}
    </button>
  );
}

/**
 * One run of agent work, Zeron-style: a summary line ("edited 1 file · read 1 file · called 1
 * tool") that expands into the chronological rows: edits, reads, searches, commands and the
 * agent's own reasoning in between. Live (Matrix strip + timer) while it is the newest segment.
 */
export function ActivityRail({
  segment,
  isWorking,
  hasAnswer,
}: {
  segment: ActivitySegment | null;
  isWorking: boolean;
  hasAnswer: boolean;
}) {
  const [expanded, setExpanded] = useState(!hasAnswer);
  useEffect(() => {
    if (isWorking) setExpanded(true);
  }, [isWorking]);

  const items = segment?.items ?? [];
  if (!isWorking && items.length === 0) return null;

  const summary = segment
    ? summarizeActivity(segment)
        .map((p) => `${tx(p.verb)} ${p.count} ${p.count === 1 ? tx(p.noun[0]) : tx(p.noun[1])}`)
        .join(" · ")
    : "";
  const running = segment?.tools.some((t) => t.status === "running") ?? false;
  const livePhase = running ? tx("EXECUTING") : (segment?.files.length ?? 0) > 0 ? tx("PATCHING") : tx("THINKING");
  const Chevron = expanded ? ChevronDown : ChevronRight;

  return (
    <div className="space-y-2 select-none">
      {isWorking ? (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          className="relative w-full overflow-hidden flex items-center justify-between gap-2 h-8 px-3 rounded-xl border border-accent/25 bg-shell/75 text-left cursor-pointer group"
        >
          <AsciiMatrixSurface mode="continuous" opacity={0.18} />
          <div className="relative z-10 flex items-center gap-2.5 min-w-0">
            <AsciiSignalBar width={26} height={8} tone="accent" />
            <DecodeText text={livePhase} durationMs={260} className="font-mono text-[10.5px] font-semibold tracking-[0.14em] text-accent" />
            {summary && (
              <>
                <span className="text-faint/50">·</span>
                <span className="text-[12px] text-muted truncate">{summary}</span>
              </>
            )}
          </div>
          <div className="relative z-10 flex items-center gap-2 shrink-0 text-[11px] font-mono text-faint">
            <StreamingElapsedText active={isWorking} />
            <Chevron className="h-3 w-3 opacity-70" />
          </div>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          className="group inline-flex items-center gap-2 text-[12.5px] text-faint hover:text-muted transition-colors duration-150 cursor-pointer max-w-full"
        >
          <span className="flex items-center justify-center h-3 w-3 rounded-full border border-dashed border-faint/55 shrink-0" />
          <span className="font-medium text-muted/90 group-hover:text-ink transition-colors shrink-0">{tx("Thought process")}</span>
          {summary && <span className="truncate">· {summary}</span>}
          <Chevron className="h-3 w-3 opacity-55 shrink-0" />
        </button>
      )}

      {expanded && items.length > 0 && (
        <div className={cn("ml-[5.5px] pl-4 border-l space-y-1.5 py-0.5 transition-colors duration-200", isWorking ? "border-accent/40" : "border-edge")}>
          {items.map((item) =>
            item.kind === "reasoning" ? (
              <p key={item.block.id} className="text-[13px] leading-[1.6] text-faint max-w-[62ch] whitespace-pre-wrap py-0.5 animate-[fadeRoll_200ms_ease-out]">
                {item.block.content}
              </p>
            ) : item.kind === "file" ? (
              <div key={item.block.id}>
                <FileRow file={item.block.file} working={isWorking} />
              </div>
            ) : (
              <ToolRow key={item.block.id} block={item.block} working={isWorking} />
            ),
          )}
        </div>
      )}
    </div>
  );
}
