import type {
  CompactContextState,
  FileChange,
  Message,
  ProviderId,
  Thread,
} from "../contracts/types";

export interface HandoffPayload {
  mode: "compact" | "delta";
  state: CompactContextState;
  promptPacket: string;
  estimatedTokens: number;
}

function estimateTokens(text: string): number {
  return Math.max(120, Math.ceil(text.length / 4));
}

function extractPlainText(msg: Message): string {
  return msg.blocks
    .filter((b) => b.type === "text")
    .map((b) => b.content)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Deterministically builds a compact structured context state (~1.5k–3k tokens)
 * from the active thread's messages and file changes, plus a delta packet when
 * returning to a provider that already holds a live session reference.
 */
export function buildCompactHandoff(
  thread: Thread,
  messages: Message[],
  toProvider: ProviderId,
  tokenBudget = 2400,
): HandoffPayload {
  const existingSession = thread.providerSessions[toProvider];
  const mode: "compact" | "delta" =
    existingSession && existingSession.lastSeq > 0 ? "delta" : "compact";

  const userMessages = messages.filter((m) => m.role === "user");
  const firstUserGoal =
    (userMessages[0] ? extractPlainText(userMessages[0]) : thread.title).slice(0, 220) ||
    thread.title;

  const latestUserText =
    userMessages.length > 0
      ? extractPlainText(userMessages[userMessages.length - 1]).slice(0, 220)
      : "Continue active task";

  // Extract resolved approvals/decisions & concise assistant conclusions
  const decisions: string[] = [];
  for (const msg of messages) {
    for (const block of msg.blocks) {
      if (block.type === "approval" && block.approval.status === "resolved") {
        const chosen =
          block.approval.options.find(
            (o) => o.id === block.approval.selectedOptionId,
          )?.label ?? block.approval.selectedOptionId;
        if (chosen) {
          decisions.push(`${block.approval.title} -> ${chosen}`);
        }
      }
    }
  }
  if (decisions.length === 0) {
    const assistantTurns = messages.filter((m) => m.role === "assistant").slice(-3);
    for (const a of assistantTurns) {
      const snippet = extractPlainText(a).slice(0, 140);
      if (snippet) decisions.push(snippet);
    }
  }

  const touchedFiles = thread.changedFiles.map(
    (f: FileChange) => `${f.path} (+${f.additions}/-${f.deletions})`,
  );

  const lines = [
    `# ZetaCode ${mode === "delta" ? "Delta Resume" : "Compact Context Handoff"}`,
    `Thread: ${thread.title} (branch: ${thread.branch})`,
    `Goal: ${firstUserGoal}`,
    decisions.length > 0
      ? `Key decisions:\n${decisions.slice(-6).map((d) => `- ${d}`).join("\n")}`
      : "Key decisions: none recorded yet",
    touchedFiles.length > 0
      ? `Touched files:\n${touchedFiles.slice(-12).map((f) => `- ${f}`).join("\n")}`
      : "Touched files: none yet",
    `Next step: ${latestUserText}`,
  ];

  // Enforce budget cleanly by trimming from the middle if needed
  const maxChars = tokenBudget * 4;
  let promptPacket = lines.join("\n\n");
  if (promptPacket.length > maxChars) {
    promptPacket = `${promptPacket.slice(0, maxChars - 32)}\n… [trimmed to token budget]`;
  }

  const estimatedTokens = estimateTokens(promptPacket);
  const state: CompactContextState = {
    goal: firstUserGoal,
    decisions: decisions.slice(-6),
    touchedFiles: thread.changedFiles.map((f) => f.path),
    nextStep: latestUserText,
    estimatedTokens,
    updatedAt: "Just now",
  };

  return { mode, state, promptPacket, estimatedTokens };
}
