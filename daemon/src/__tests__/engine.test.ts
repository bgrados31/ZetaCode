import { describe, expect, it } from "bun:test";
import { resolve } from "node:path";
import {
  PROVIDER_SPECS,
  resolveProviderSpec,
} from "../drivers/providerSpecs";
import {
  discoverCommandsForProvider,
  expandCommandTemplate,
  parseGeminiTomlCommand,
  parseMarkdownCommand,
  resolveSlashCommandExecution,
} from "../commands/discovery";
import {
  MAX_TOOL_OUTPUT_CHARS,
  parseStructuredCliLine,
  truncateToolOutput,
  type ParsedStreamCallbacks,
} from "../drivers/streamParsers";
import { assemblePrompt } from "../promptAssembler";
import { buildCompactHandoff } from "../../../src/core/handoff/deltaBuilder";
import type { Message, Thread } from "../../../src/core/contracts/types";

function makeCallbacks() {
  const events: Array<{ kind: string; payload: unknown }> = [];
  const cb: ParsedStreamCallbacks = {
    onSessionId: (sessionId) => events.push({ kind: "session", payload: sessionId }),
    onTextDelta: (delta) => events.push({ kind: "text", payload: delta }),
    onReasoningDelta: (delta) => events.push({ kind: "reasoning", payload: delta }),
    onToolCall: (toolId, name, summary, meta) =>
      events.push({ kind: "tool_call", payload: { toolId, name, summary, ...meta } }),
    onToolResult: (toolId, output, isError) =>
      events.push({ kind: "tool_result", payload: { toolId, output, isError } }),
    onFileChanged: (path, kind) =>
      events.push({ kind: "file", payload: { path, kind } }),
    onContextUsage: (usedTokens, maxTokens, cachedTokens) =>
      events.push({ kind: "usage", payload: { usedTokens, maxTokens, cachedTokens } }),
    onQuestionRequested: (req) => events.push({ kind: "question", payload: req }),
  };
  return { events, cb };
}

describe("subagents", () => {
  it("marks Claude Task/Agent calls as subagents and nests their inner calls", () => {
    const { events, cb } = makeCallbacks();
    parseStructuredCliLine(
      "claude-code",
      JSON.stringify({
        type: "assistant",
        message: {
          content: [
            {
              type: "tool_use",
              id: "toolu_sub",
              name: "Agent",
              input: { description: "Audit auth flow", subagent_type: "Explore", prompt: "..." },
            },
          ],
        },
      }),
      cb,
    );
    parseStructuredCliLine(
      "claude-code",
      JSON.stringify({
        type: "assistant",
        parent_tool_use_id: "toolu_sub",
        message: { content: [{ type: "tool_use", id: "toolu_in", name: "Grep", input: {} }] },
      }),
      cb,
    );
    // The subagent's own streamed prose must not leak into the main answer
    parseStructuredCliLine(
      "claude-code",
      JSON.stringify({
        type: "stream_event",
        parent_tool_use_id: "toolu_sub",
        event: { type: "content_block_delta", delta: { type: "text_delta", text: "inner" } },
      }),
      cb,
    );

    const calls = events.filter((e) => e.kind === "tool_call").map((e) => e.payload);
    expect(calls[0]).toMatchObject({
      toolId: "toolu_sub",
      summary: "Audit auth flow",
      subagent: { agentType: "Explore", description: "Audit auth flow" },
    });
    expect(calls[1]).toMatchObject({ toolId: "toolu_in", parentCallId: "toolu_sub" });
    expect(events.some((e) => e.kind === "text")).toBe(false);
  });
});

describe("streamParsers", () => {
  it("keeps short tool output intact and truncates oversized output with head+tail", () => {
    const short = truncateToolOutput("ok");
    expect(short.omitted).toBe(false);
    expect(short.text).toBe("ok");

    const huge = "A".repeat(4000) + "M".repeat(6000) + "Z".repeat(4000);
    const res = truncateToolOutput(huge);
    expect(res.omitted).toBe(true);
    expect(res.text.length).toBeLessThan(MAX_TOOL_OUTPUT_CHARS);
    expect(res.text.startsWith("AAAA")).toBe(true);
    expect(res.text.endsWith("ZZZZ")).toBe(true);
    expect(res.text).toContain("omitted by ZetaDaemon");
  });

  it("parses Claude Code stream-json text, thinking, session_id, and tool_use events", () => {
    const { events, cb } = makeCallbacks();

    expect(
      parseStructuredCliLine(
        "claude-code",
        JSON.stringify({
          type: "stream_event",
          session_id: "ses_123",
          event: {
            type: "content_block_delta",
            delta: { type: "text_delta", text: "Hello " },
          },
        }),
        cb,
      ),
    ).toBe(true);

    expect(
      parseStructuredCliLine(
        "claude-code",
        JSON.stringify({
          type: "stream_event",
          event: {
            type: "content_block_delta",
            delta: { type: "thinking_delta", thinking: "Checking files..." },
          },
        }),
        cb,
      ),
    ).toBe(true);

    expect(
      parseStructuredCliLine(
        "claude-code",
        JSON.stringify({
          type: "assistant",
          message: {
            content: [
              {
                type: "tool_use",
                id: "tu_1",
                name: "Edit",
                input: { file_path: "src/App.tsx" },
              },
            ],
          },
        }),
        cb,
      ),
    ).toBe(true);

    expect(events.some((e) => e.kind === "session" && e.payload === "ses_123")).toBe(
      true,
    );
    expect(events.some((e) => e.kind === "text" && e.payload === "Hello ")).toBe(true);
    expect(
      events.some(
        (e) => e.kind === "reasoning" && e.payload === "Checking files...",
      ),
    ).toBe(true);
    expect(events.some((e) => e.kind === "tool_call")).toBe(true);
  });

  it("returns false for plain non-JSON stdout lines", () => {
    const { cb } = makeCallbacks();
    expect(parseStructuredCliLine("codex", "plain terminal line", cb)).toBe(false);
    expect(parseStructuredCliLine("opencode", "{invalid json", cb)).toBe(false);
  });

  it("captures Claude Code system/init slash_commands & skills without leaking JSON text", () => {
    const discovered: Array<{ commands: string[]; skills: string[] }> = [];
    const { events, cb } = makeCallbacks();
    cb.onCommandsDiscovered = (commands, skills) =>
      discovered.push({ commands, skills });

    const handled = parseStructuredCliLine(
      "claude-code",
      JSON.stringify({
        type: "system",
        subtype: "init",
        session_id: "ses_init_1",
        slash_commands: ["compact", "review", "custom:audit"],
        skills: ["frontend-design"],
      }),
      cb,
    );

    expect(handled).toBe(true);
    expect(events.some((e) => e.kind === "text")).toBe(false);
    expect(discovered.length).toBe(1);
    expect(discovered[0].commands).toContain("custom:audit");
    expect(discovered[0].skills).toContain("frontend-design");
  });
});

describe("commands/discovery (auto-discovery & template expansion)", () => {
  it("parses markdown frontmatter and Gemini TOML commands accurately", () => {
    const md = parseMarkdownCommand(
      "---\ndescription: Review staged diff\nargument-hint: <scope>\n---\nPlease review $ARGUMENTS carefully.",
      "review",
    );
    expect(md.description).toBe("Review staged diff");
    expect(md.argumentHint).toBe("<scope>");
    expect(md.body).toBe("Please review $ARGUMENTS carefully.");

    const toml = parseGeminiTomlCommand(
      'description = "Commit helper"\nprompt = """\nDraft a commit for {{args}}\n"""',
      "git:commit",
    );
    expect(toml.description).toBe("Commit helper");
    expect(toml.prompt).toBe("Draft a commit for {{args}}");
  });

  it("expands {{args}}, $ARGUMENTS, and positional $1/$2 placeholders", () => {
    expect(expandCommandTemplate("Fix {{args}} now", "sidebar bug")).toBe(
      "Fix sidebar bug now",
    );
    expect(expandCommandTemplate("Audit $ARGUMENTS", "src/App.tsx")).toBe(
      "Audit src/App.tsx",
    );
    expect(expandCommandTemplate("Compare $1 with $2", "main feat")).toBe(
      "Compare main with feat",
    );
  });

  it("merges live session commands and resolves OpenCode --command flag execution", () => {
    const merged = discoverCommandsForProvider(
      "claude-code",
      undefined,
      ["my-live-cmd"],
      ["my-live-skill"],
    );
    expect(merged.some((c) => c.name === "my-live-cmd" && c.source === "session")).toBe(
      true,
    );
    expect(merged.some((c) => c.name === "my-live-skill" && c.source === "skill")).toBe(
      true,
    );

    const oc = resolveSlashCommandExecution("/init src/", "opencode");
    expect(oc.matched?.name).toBe("init");
    expect(oc.commandFlag).toBe("init");
    expect(oc.effectivePrompt).toBe("src/");
  });

  it("registers unified specs & headless builders for all 10 supported providers including Devin and Cursor", () => {
    const ids = Object.keys(PROVIDER_SPECS);
    expect(ids).toContain("claude-code");
    expect(ids).toContain("codex");
    expect(ids).toContain("opencode");
    expect(ids).toContain("gemini");
    expect(ids).toContain("antigravity");
    expect(ids).toContain("devin");
    expect(ids).toContain("cursor");
    expect(ids).toContain("grok");
    expect(ids).toContain("aider");
    expect(ids).toContain("ollama");

    const devin = resolveProviderSpec("devin");
    expect(devin).not.toBeNull();
    const devinArgv = devin!.headless({
      bin: "devin",
      model: "auto",
      userPrompt: "Fix tests",
      stableSystemAppend: "",
    });
    expect(devinArgv[0]).toBe("devin");
    expect(devinArgv).toContain("-p");
    expect(devinArgv).toContain("Fix tests");

    const cursor = resolveProviderSpec("cursor-agent");
    expect(cursor?.id).toBe("cursor");
    const cursorArgv = cursor!.headless({
      bin: "agent",
      model: "auto",
      userPrompt: "Refactor",
      stableSystemAppend: "",
      planMode: true,
    });
    expect(cursorArgv).toContain("--output-format");
    expect(cursorArgv).toContain("stream-json");
    expect(cursorArgv).toContain("--mode");
    expect(cursorArgv).toContain("plan");
  });
});

describe("promptAssembler (cache safety)", () => {
  const repoRoot = resolve(import.meta.dir, "../../..");

  it("keeps stableSystemAppend byte-identical across planMode and handoff toggles", () => {
    const turn1 = assemblePrompt({
      cwd: repoRoot,
      userPrompt: "Fix the sidebar",
      planMode: false,
      pendingHandoffPacket: null,
      hasZetaMcp: true,
    });

    const turn2 = assemblePrompt({
      cwd: repoRoot,
      userPrompt: "Now add tests",
      planMode: true,
      pendingHandoffPacket: "# ZetaCode Compact Context Handoff\nGoal: Sidebar",
      hasZetaMcp: true,
    });

    // Critical for Anthropic/OpenAI/Gemini prompt caching
    expect(turn1.stableSystemAppend).toBe(turn2.stableSystemAppend);
    expect(turn1.stableSystemAppend).toContain("zeta_ask_user");
    expect(turn1.stableSystemAppend).toContain("Project Rules");

    // Volatile directives strictly live in userPrompt tail
    expect(turn1.userPrompt).toBe("Fix the sidebar");
    expect(turn2.userPrompt).toContain("[ZetaCode Plan Mode]");
    expect(turn2.userPrompt).toContain("Compact Context Handoff");
    expect(turn2.userPrompt.endsWith("Now add tests")).toBe(true);
  });
});

describe("deltaBuilder (compact & delta handoff)", () => {
  const baseThread: Thread = {
    id: "thr-1",
    projectId: "proj-1",
    title: "Build Integrated Terminal",
    branch: "main",
    worktreePath: "C:/Users/Bryan/Desktop/ZetaCode",
    activeProvider: "claude-code",
    activeModel: "claude-sonnet-4-5",
    reasoningLevel: "medium",
    accessMode: "auto",
    planMode: false,
    status: "idle",
    updatedAt: new Date().toISOString(),
    changedFiles: [
      {
        id: "fc-1",
        path: "src/features/inspector/IntegratedTerminal.tsx",
        kind: "created",
        additions: 220,
        deletions: 0,
        diff: "+export function IntegratedTerminal() {}",
      },
    ],
    contextUsage: { usedTokens: 4200, maxTokens: 200000 },
    providerSessions: {
      "claude-code": {
        provider: "claude-code",
        sessionId: "ses_claude_1",
        lastSeq: 14,
      },
    },
    compactState: {
      goal: "Build Integrated Terminal",
      decisions: [],
      touchedFiles: [],
      nextStep: "Run tests",
      estimatedTokens: 300,
    },
    unread: false,
    pinned: false,
    archived: false,
  };

  const messages: Message[] = [
    {
      id: "m-1",
      threadId: "thr-1",
      role: "user",
      createdAt: new Date().toISOString(),
      blocks: [
        {
          id: "b-1",
          type: "text",
          content: "Add a Matrix integrated terminal with Ctrl+C support",
        },
      ],
    },
    {
      id: "m-2",
      threadId: "thr-1",
      role: "assistant",
      provider: "claude-code",
      createdAt: new Date().toISOString(),
      blocks: [
        {
          id: "b-2",
          type: "approval",
          approval: {
            id: "apr-1",
            kind: "question",
            title: "Shell backend",
            description: "Which shell should Windows use?",
            status: "resolved",
            selectedOptionId: "ps",
            options: [
              { id: "ps", label: "PowerShell" },
              { id: "cmd", label: "CMD" },
            ],
          },
        },
      ],
    },
  ];

  it("uses compact mode for a fresh provider and delta mode when returning to an existing session", () => {
    const toCodex = buildCompactHandoff(baseThread, messages, "codex");
    expect(toCodex.mode).toBe("compact");
    expect(toCodex.promptPacket).toContain("Compact Context Handoff");
    expect(toCodex.promptPacket).toContain("Shell backend -> PowerShell");
    expect(toCodex.promptPacket).toContain("IntegratedTerminal.tsx (+220/-0)");
    expect(toCodex.estimatedTokens).toBeLessThanOrEqual(2400);

    const backToClaude = buildCompactHandoff(baseThread, messages, "claude-code");
    expect(backToClaude.mode).toBe("delta");
    expect(backToClaude.promptPacket).toContain("Delta Resume");
  });
});
