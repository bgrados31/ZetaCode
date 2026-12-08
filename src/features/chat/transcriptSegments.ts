import type { MessageBlock } from "../../core/contracts/types";

type Block<T extends MessageBlock["type"]> = Extract<MessageBlock, { type: T }>;

/** One run of agent work (reasoning, tool calls, file edits) between two pieces of prose. */
export interface ActivitySegment {
  kind: "activity";
  id: string;
  reasoning: Block<"reasoning">[];
  tools: Block<"tool">[];
  files: Block<"file_change">[];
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
    const seg: ActivitySegment = { kind: "activity", id: `act-${firstId}`, reasoning: [], tools: [], files: [] };
    segments.push(seg);
    return seg;
  };

  for (const b of blocks) {
    if (b.type === "text") {
      if (b.content.trim()) segments.push({ kind: "text", id: b.id, block: b });
    } else if (b.type === "reasoning") {
      if (b.content.trim()) currentActivity(b.id).reasoning.push(b);
    } else if (b.type === "file_change") {
      currentActivity(b.id).files.push(b);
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
        currentActivity(b.id).tools.push(b);
      }
    }
  }
  return segments;
}

/** Shell-like tools read as "Ran <command>"; everything else as "Used <tool>". */
const SHELL_TOOLS = new Set(["bash", "shell", "powershell", "run_command", "exec", "command"]);

export function isShellTool(name: string): boolean {
  return SHELL_TOOLS.has(name.toLowerCase());
}
