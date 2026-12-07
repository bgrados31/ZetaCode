import { normalizeProviderKey, resolveProviderSpec } from "./providerSpecs";

export const MAX_TOOL_OUTPUT_CHARS = 8000;

export function truncateToolOutput(raw: string): { text: string; omitted: boolean } {
  if (raw.length <= MAX_TOOL_OUTPUT_CHARS) {
    return { text: raw, omitted: false };
  }
  const head = raw.slice(0, 3500);
  const tail = raw.slice(-3500);
  const omittedCount = raw.length - 7000;
  return {
    text: `${head}\n\n... [${omittedCount.toLocaleString()} chars omitted by ZetaDaemon to save context tokens] ...\n\n${tail}`,
    omitted: true,
  };
}

export interface ParsedStreamCallbacks {
  onSessionId: (sessionId: string) => void;
  onTextDelta: (delta: string) => void;
  onReasoningDelta: (delta: string) => void;
  onToolCall: (toolId: string, name: string, summary: string) => void;
  onToolResult: (toolId: string, output: string, isError: boolean) => void;
  onFileChanged: (path: string, kind: "created" | "modified" | "deleted") => void;
  onContextUsage: (usedTokens: number, maxTokens: number, cachedTokens?: number) => void;
  onCommandsDiscovered?: (commands: string[], skills: string[]) => void;
  onQuestionRequested: (req: {
    requestId: string;
    title: string;
    description: string;
    options: Array<{ id: string; label: string }>;
  }) => void;
}

/**
 * Parses a single NDJSON line from Claude Code (`--output-format stream-json`),
 * Codex (`codex exec --json`), or OpenCode (`opencode run --format json`).
 * Returns `true` if the line was recognized as structured JSON, `false` for plain text fallback.
 */
export function parseStructuredCliLine(
  provider: string,
  line: string,
  cb: ParsedStreamCallbacks,
): boolean {
  const trimmed = line.trim();
  if (!trimmed.startsWith("{")) return false;

  let obj: Record<string, unknown>;
  try {
    obj = JSON.parse(trimmed) as Record<string, unknown>;
  } catch {
    return false;
  }

  // 1. Session ID discovery across providers
  const sid =
    (typeof obj.session_id === "string" && obj.session_id) ||
    (typeof obj.sessionID === "string" && obj.sessionID) ||
    (typeof obj.thread_id === "string" && obj.thread_id);
  if (sid) {
    cb.onSessionId(sid);
  }

  const type = typeof obj.type === "string" ? obj.type : "";
  const providerKey = normalizeProviderKey(provider);
  const parserKind = resolveProviderSpec(providerKey)?.parser ?? "plain";

  // Generic live command/skill discovery on any JSON `init` / `system` event across CLIs
  if (type === "system" || obj.subtype === "init") {
    const rawCmds = obj.slash_commands ?? obj.commands ?? obj.available_commands;
    const rawSkills = obj.skills ?? obj.available_skills;
    const slashCommands = Array.isArray(rawCmds)
      ? rawCmds.filter((v): v is string => typeof v === "string")
      : [];
    const skills = Array.isArray(rawSkills)
      ? rawSkills.filter((v): v is string => typeof v === "string")
      : [];
    if (slashCommands.length > 0 || skills.length > 0) {
      cb.onCommandsDiscovered?.(slashCommands, skills);
    }
    return true;
  }

  // 2. Claude Code / Cursor / Grok `stream-json` envelope
  if (
    parserKind === "claude" ||
    parserKind === "cursor" ||
    parserKind === "grok" ||
    type === "stream_event" ||
    type === "assistant" ||
    type === "result"
  ) {
    if (type === "stream_event" && obj.event && typeof obj.event === "object") {
      const ev = obj.event as Record<string, unknown>;
      if (ev.type === "content_block_delta" && ev.delta && typeof ev.delta === "object") {
        const delta = ev.delta as Record<string, unknown>;
        if (delta.type === "text_delta" && typeof delta.text === "string") {
          cb.onTextDelta(delta.text);
          return true;
        }
        if (delta.type === "thinking_delta" && typeof delta.thinking === "string") {
          cb.onReasoningDelta(delta.thinking);
          return true;
        }
      }
      return true;
    }

    if (type === "assistant" && obj.message && typeof obj.message === "object") {
      const msg = obj.message as Record<string, unknown>;
      const content = Array.isArray(msg.content) ? msg.content : [];
      for (const block of content) {
        if (!block || typeof block !== "object") continue;
        const b = block as Record<string, unknown>;
        if (b.type === "tool_use") {
          const toolId = String(b.id ?? `tool-${Date.now()}`);
          const name = String(b.name ?? "tool");
          const input = (b.input ?? {}) as Record<string, unknown>;
          if (name === "AskUserQuestion" && Array.isArray(input.questions)) {
            const q = input.questions[0] as Record<string, unknown> | undefined;
            const opts = Array.isArray(q?.options)
              ? (q.options as Array<Record<string, unknown>>).map((o, idx) => ({
                  id: String(o.label ?? `opt-${idx}`),
                  label: String(o.label ?? `Option ${idx + 1}`),
                }))
              : [];
            cb.onQuestionRequested({
              requestId: toolId,
              title: String(q?.header ?? "Agent Question"),
              description: String(q?.question ?? ""),
              options: opts,
            });
          } else {
            const filePath = typeof input.file_path === "string" ? input.file_path : null;
            if (filePath && (name === "Edit" || name === "Write" || name === "MultiEdit")) {
              cb.onFileChanged(filePath, name === "Write" ? "created" : "modified");
            }
            const summary =
              typeof input.command === "string"
                ? input.command
                : filePath
                  ? `${name} ${filePath}`
                  : name;
            cb.onToolCall(toolId, name, summary);
          }
        }
      }
      return true;
    }

    if (type === "user" && obj.message && typeof obj.message === "object") {
      const msg = obj.message as Record<string, unknown>;
      const content = Array.isArray(msg.content) ? msg.content : [];
      for (const block of content) {
        if (!block || typeof block !== "object") continue;
        const b = block as Record<string, unknown>;
        if (b.type === "tool_result") {
          const toolId = String(b.tool_use_id ?? "");
          const raw =
            typeof b.content === "string" ? b.content : JSON.stringify(b.content ?? "");
          const { text } = truncateToolOutput(raw);
          cb.onToolResult(toolId, text, Boolean(b.is_error));
        }
      }
      return true;
    }

    if (type === "result") {
      const usage = obj.usage as Record<string, unknown> | undefined;
      if (usage) {
        const inputTok = Number(usage.input_tokens ?? 0);
        const outputTok = Number(usage.output_tokens ?? 0);
        const cacheRead = Number(usage.cache_read_input_tokens ?? 0);
        const total = inputTok + outputTok + cacheRead;
        if (total > 0) {
          cb.onContextUsage(total, 200_000, cacheRead);
        }
      }
      return true;
    }
  }

  // 3. Codex CLI (`codex exec --json`)
  if (provider === "codex" || type.startsWith("item.") || type === "turn.completed" || type === "thread.started") {
    if (type === "item.completed" && obj.item && typeof obj.item === "object") {
      const item = obj.item as Record<string, unknown>;
      const itemType = String(item.type ?? "");
      if (itemType === "agent_message" && typeof item.text === "string") {
        cb.onTextDelta(item.text);
      } else if (itemType === "reasoning" && typeof item.text === "string") {
        cb.onReasoningDelta(item.text);
      } else if (itemType === "command_execution") {
        const id = String(item.id ?? `cmd-${Date.now()}`);
        cb.onToolCall(id, "shell", String(item.command ?? "command"));
        const rawOut = String(item.aggregated_output ?? "");
        const { text } = truncateToolOutput(rawOut);
        cb.onToolResult(id, text, Number(item.exit_code ?? 0) !== 0);
      } else if (itemType === "file_change" && Array.isArray(item.changes)) {
        for (const ch of item.changes as Array<Record<string, unknown>>) {
          if (typeof ch.path === "string") {
            const k =
              ch.kind === "add" ? "created" : ch.kind === "delete" ? "deleted" : "modified";
            cb.onFileChanged(ch.path, k);
          }
        }
      }
      return true;
    }
    if (type === "turn.completed" && obj.usage && typeof obj.usage === "object") {
      const u = obj.usage as Record<string, unknown>;
      const total = Number(u.input_tokens ?? 0) + Number(u.output_tokens ?? 0);
      const cached = Number(u.cached_input_tokens ?? 0);
      if (total > 0) cb.onContextUsage(total, 200_000, cached);
      return true;
    }
    if (type === "thread.started" || type === "turn.started" || type === "item.started") {
      return true;
    }
  }

  // 4. OpenCode (`opencode run --format json`)
  if (provider === "opencode") {
    const part = obj.part as Record<string, unknown> | undefined;
    if (type === "text" && part && typeof part.text === "string") {
      cb.onTextDelta(part.text);
      return true;
    }
    if (type === "reasoning" && part && typeof part.text === "string") {
      cb.onReasoningDelta(part.text);
      return true;
    }
    if (type === "tool_use" && part) {
      const id = String(part.callID ?? `oc-${Date.now()}`);
      const tool = String(part.tool ?? "tool");
      cb.onToolCall(id, tool, tool);
      const state = part.state as Record<string, unknown> | undefined;
      if (state && typeof state.output === "string") {
        const { text } = truncateToolOutput(state.output);
        cb.onToolResult(id, text, state.status === "error");
      }
      return true;
    }
    if (type === "step_finish" && part?.tokens && typeof part.tokens === "object") {
      const tok = part.tokens as Record<string, unknown>;
      const total = Number(tok.input ?? 0) + Number(tok.output ?? 0);
      const cache = tok.cache as Record<string, unknown> | undefined;
      const cached = Number(cache?.read ?? 0);
      if (total > 0) cb.onContextUsage(total, 256_000, cached);
      return true;
    }
    return true;
  }

  return false;
}
