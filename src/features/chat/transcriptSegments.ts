import type { MessageBlock } from "../../core/contracts/types";

type Block<T extends MessageBlock["type"]> = Extract<MessageBlock, { type: T }>;

/** One row of an activity rail, in the order it happened. */
export type ActivityItem =
  | { kind: "reasoning"; block: Block<"reasoning"> }
  | { kind: "tool"; block: Block<"tool"> }
  | { kind: "file"; block: Block<"file_change"> };

/** One run of agent work (reasoning, tool calls, file edits) between two pieces of prose. */
export interface ActivitySegment {
  kind: "activity";
  id: string;
  /** Chronological rows (edit tool calls deduplicated against their file-change rows). */
  items: ActivityItem[];
  reasoning: Block<"reasoning">[];
  tools: Block<"tool">[];
  files: Block<"file_change">[];
}

export type ToolCategory = "edit" | "read" | "search" | "shell" | "web" | "tool";

const TOOL_CATEGORY: Record<string, ToolCategory> = {
  edit: "edit",
  multiedit: "edit",
  write: "edit",
  notebookedit: "edit",
  apply_patch: "edit",
  patch: "edit",
  read: "read",
  view: "read",
  notebookread: "read",
  grep: "search",
  glob: "search",
  search: "search",
  ls: "search",
  list: "search",
  webfetch: "web",
  websearch: "web",
  fetch: "web",
};

export function toolCategory(name: string): ToolCategory {
  if (isShellTool(name)) return "shell";
  return TOOL_CATEGORY[name.toLowerCase()] ?? "tool";
}

/** Last path segment, for compact "Read Composer.tsx"-style rows. */
export function shortTarget(summary: string): string {
  const s = summary.trim();
  if (/^[A-Za-z]:[\\/]|^\/|^~\/|[\\/]/.test(s) && !/\s/.test(s.replace(/^"|"$/g, ""))) {
    const parts = s.replace(/^"|"$/g, "").split(/[\\/]/).filter(Boolean);
    return parts[parts.length - 1] ?? s;
  }
  return s;
}

/** Zeron-style rail summary: "edited 1 file · read 2 files · ran 1 command · called 1 tool". */
export function summarizeActivity(seg: ActivitySegment): Array<{ verb: string; count: number; noun: [string, string] }> {
  const visibleTools = seg.items.flatMap((i) => (i.kind === "tool" ? [i.block] : []));
  const count = (c: ToolCategory) => visibleTools.filter((t) => toolCategory(t.name) === c).length;
  const edits = seg.files.length + count("edit");
  const out: Array<{ verb: string; count: number; noun: [string, string] }> = [
    { verb: "edited", count: edits, noun: ["file", "files"] },
    { verb: "read", count: count("read"), noun: ["file", "files"] },
    { verb: "searched", count: count("search"), noun: ["time", "times"] },
    { verb: "ran", count: count("shell"), noun: ["command", "commands"] },
    { verb: "fetched", count: count("web"), noun: ["page", "pages"] },
    { verb: "called", count: count("tool"), noun: ["tool", "tools"] },
  ];
  return out.filter((p) => p.count > 0);
}

export type TranscriptSegment =
  | ActivitySegment
  | { kind: "text"; id: string; block: Block<"text"> }
  | { kind: "subagent"; id: string; block: Block<"tool">; steps: Block<"tool">[] };

/**
 * Splits an assistant message into chronological segments so the chat reads like the agent
 * worked: "text → tools → text". Blocks keep their identity, so memoised children don't remount.
 * Calls made inside a subagent are nested under it instead of appearing in the main flow.
 */
export function buildTranscriptSegments(blocks: MessageBlock[]): TranscriptSegment[] {
  const segments: TranscriptSegment[] = [];
  const stepsBySubagent = new Map<string, Block<"tool">[]>();

  const currentActivity = (firstId: string): ActivitySegment => {
    const last = segments[segments.length - 1];
    if (last?.kind === "activity") return last;
    const seg: ActivitySegment = { kind: "activity", id: `act-${firstId}`, items: [], reasoning: [], tools: [], files: [] };
    segments.push(seg);
    return seg;
  };

  for (const b of blocks) {
    if (b.type === "text") {
      if (b.content.trim()) segments.push({ kind: "text", id: b.id, block: b });
    } else if (b.type === "reasoning") {
      if (b.content.trim()) {
        const seg = currentActivity(b.id);
        seg.reasoning.push(b);
        seg.items.push({ kind: "reasoning", block: b });
      }
    } else if (b.type === "file_change") {
      const seg = currentActivity(b.id);
      seg.files.push(b);
      seg.items.push({ kind: "file", block: b });
    } else if (b.type === "tool") {
      if (b.parentCallId) {
        const steps = stepsBySubagent.get(b.parentCallId) ?? [];
        steps.push(b);
        stepsBySubagent.set(b.parentCallId, steps);
      } else if (b.subagent) {
        const steps: Block<"tool">[] = stepsBySubagent.get(b.callId) ?? [];
        stepsBySubagent.set(b.callId, steps);
        segments.push({ kind: "subagent", id: b.id, block: b, steps });
      } else {
        const seg = currentActivity(b.id);
        seg.tools.push(b);
        seg.items.push({ kind: "tool", block: b });
      }
    }
  }

  // An Edit/Write call and the file-change it produced are the same action: keep the file row
  // (it opens the diff) and drop the duplicate tool row.
  for (const seg of segments) {
    if (seg.kind !== "activity" || seg.files.length === 0) continue;
    const edited = new Set(seg.files.map((f) => f.file.path.replace(/\\/g, "/").toLowerCase()));
    seg.items = seg.items.filter((i) => {
      if (i.kind !== "tool" || toolCategory(i.block.name) !== "edit") return true;
      const target = i.block.summary.replace(/\\/g, "/").toLowerCase();
      return ![...edited].some((p) => target.endsWith(p) || p.endsWith(target));
    });
  }
  return segments;
}

/** Shell-like tools read as "Ran <command>"; everything else as "Used <tool>". */
const SHELL_TOOLS = new Set(["bash", "shell", "powershell", "run_command", "exec", "command"]);

export function isShellTool(name: string): boolean {
  return SHELL_TOOLS.has(name.toLowerCase());
}
