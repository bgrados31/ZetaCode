import type {
  AddProjectInput,
  AgentBackendAdapter,
  AgentEvent,
  CreateThreadInput,
  FileChange,
  HarnessCapabilities,
  Message,
  Project,
  ProviderId,
  SendMessageInput,
  SlashCommandDef,
  Thread,
} from "../contracts/types";

const MOCK_HARNESSES: HarnessCapabilities[] = [
  {
    id: "claude-code",
    displayName: "Claude Code",
    shortName: "Claude",
    connected: true,
    supportsSteering: true,
    supportsPlan: true,
    supportsWorktrees: true,
    reasoningLevels: ["low", "medium", "high", "max"],
    accessModes: ["supervised", "auto-accept-edits", "auto", "full-access"],
    defaultModel: "claude-opus-4.6",
    models: [
      { id: "claude-opus-4.6", label: "Opus 4.6", contextWindow: 200_000, tier: "flagship", note: "Deepest architecture & multi-file" },
      { id: "claude-sonnet-4.6", label: "Sonnet 4.6", contextWindow: 200_000, tier: "balanced", note: "Daily driver for coding" },
      { id: "claude-haiku-4.5", label: "Haiku 4.5", contextWindow: 200_000, tier: "fast", note: "Instant edits & triage" },
    ],
  },
  {
    id: "codex",
    displayName: "Codex CLI",
    shortName: "Codex",
    connected: true,
    supportsSteering: true,
    supportsPlan: true,
    supportsWorktrees: true,
    reasoningLevels: ["low", "medium", "high", "xhigh"],
    accessModes: ["supervised", "auto", "full-access"],
    defaultModel: "gpt-5.3-codex",
    models: [
      { id: "gpt-5.3-codex", label: "GPT-5.3 Codex", contextWindow: 256_000, tier: "flagship", note: "Top autonomous coding" },
      { id: "o4-pro", label: "o4 Pro", contextWindow: 200_000, tier: "reasoning", note: "Hard debugging & proofs" },
      { id: "gpt-5.2-mini", label: "GPT-5.2 Mini", contextWindow: 128_000, tier: "fast", note: "Low-latency tasks" },
    ],
  },
  {
    id: "antigravity",
    displayName: "Antigravity (agy)",
    shortName: "Antigravity",
    connected: true,
    supportsSteering: true,
    supportsPlan: true,
    supportsWorktrees: true,
    reasoningLevels: ["low", "medium", "high", "max"],
    accessModes: ["supervised", "auto-accept-edits", "auto", "full-access"],
    defaultModel: "gemini-2.5-pro",
    models: [
      { id: "gemini-2.5-pro", label: "Gemini 2.5 Pro", contextWindow: 1_000_000, tier: "flagship", note: "1M context + multimodal" },
      { id: "claude-sonnet-4.6-agy", label: "Sonnet 4.6 (AGY)", contextWindow: 200_000, tier: "balanced", note: "Balanced agentic flow" },
      { id: "gemini-2.5-flash", label: "Gemini 2.5 Flash", contextWindow: 1_000_000, tier: "fast", note: "Ultra-fast 1M context" },
    ],
  },
  {
    id: "opencode",
    displayName: "OpenCode + SubQ",
    shortName: "OpenCode",
    connected: true,
    supportsSteering: false,
    supportsPlan: true,
    supportsWorktrees: true,
    reasoningLevels: ["low", "medium", "high", "max"],
    accessModes: ["supervised", "auto-accept-edits", "full-access"],
    defaultModel: "opencode/subq-savant-1.4-free",
    models: [
      { id: "opencode/subq-savant-1.4-free", label: "SubQ Savant 1.4", contextWindow: 512_000, tier: "reasoning", note: "Repo audits & deep research" },
      { id: "opencode/deepseek-v4.1-flash-free", label: "DeepSeek V4.1 Flash", contextWindow: 256_000, tier: "free", note: "Fast free reasoning" },
      { id: "opencode/subq-snap", label: "SubQ Snap", contextWindow: 128_000, tier: "fast", note: "Cheap summaries & checks" },
    ],
  },
  {
    id: "gemini",
    displayName: "Gemini CLI",
    shortName: "Gemini",
    connected: true,
    supportsSteering: true,
    supportsPlan: true,
    supportsWorktrees: true,
    reasoningLevels: ["low", "medium", "high"],
    accessModes: ["supervised", "auto-accept-edits", "full-access"],
    defaultModel: "gemini-2.5-pro-cli",
    models: [
      { id: "gemini-2.5-pro-cli", label: "Gemini 2.5 Pro", contextWindow: 1_000_000, tier: "flagship", note: "Huge codebase analysis" },
      { id: "gemini-2.5-flash-cli", label: "Gemini 2.5 Flash", contextWindow: 1_000_000, tier: "fast", note: "Quick terminal commands" },
    ],
  },
  {
    id: "devin",
    displayName: "Devin CLI",
    shortName: "Devin",
    connected: true,
    supportsSteering: true,
    supportsPlan: true,
    supportsWorktrees: true,
    reasoningLevels: ["low", "medium", "high"],
    accessModes: ["supervised", "auto-accept-edits", "auto", "full-access"],
    defaultModel: "auto",
    models: [
      { id: "auto", label: "Devin Default", contextWindow: 200_000, tier: "flagship", note: "Uses Devin CLI active model & skills" },
    ],
  },
  {
    id: "cursor",
    displayName: "Cursor Agent",
    shortName: "Cursor",
    connected: false,
    supportsSteering: true,
    supportsPlan: true,
    supportsWorktrees: true,
    reasoningLevels: ["low", "medium", "high"],
    accessModes: ["supervised", "auto-accept-edits", "full-access"],
    defaultModel: "auto",
    models: [
      { id: "auto", label: "Cursor Auto", contextWindow: 200_000, tier: "flagship", note: "Uses Cursor Agent CLI model" },
    ],
  },
  {
    id: "grok",
    displayName: "Grok CLI",
    shortName: "Grok",
    connected: false,
    supportsSteering: true,
    supportsPlan: false,
    supportsWorktrees: true,
    reasoningLevels: ["low", "medium", "high"],
    accessModes: ["auto", "full-access"],
    defaultModel: "auto",
    models: [
      { id: "auto", label: "Grok Default", contextWindow: 256_000, tier: "flagship", note: "xAI Grok Build CLI" },
    ],
  },
  {
    id: "aider",
    displayName: "Aider",
    shortName: "Aider",
    connected: false,
    supportsSteering: false,
    supportsPlan: true,
    supportsWorktrees: true,
    reasoningLevels: ["medium"],
    accessModes: ["auto-accept-edits", "full-access"],
    defaultModel: "auto",
    models: [
      { id: "auto", label: "Aider Configured", contextWindow: 200_000, tier: "balanced", note: "Uses ~/.aider.conf.yml model" },
    ],
  },
];

const MOCK_PROJECTS: Project[] = [
  {
    id: "proj-zetacode",
    name: "ZetaCode",
    path: "C:/Users/Bryan/Desktop/ZetaCode",
    gitBranch: "main",
    hasWorktrees: true,
  },
  {
    id: "proj-pulseapi",
    name: "PulseAPI",
    path: "C:/Users/Bryan/Projects/PulseAPI",
    gitBranch: "feat/ws-journal",
    hasWorktrees: true,
  },
];

const SAMPLE_DIFF_TOKENS = `@@ -1,6 +1,14 @@
 @import "tailwindcss";
 
 @theme {
+  --color-bg: var(--zc-bg);
+  --color-shell: var(--zc-shell);
+  --color-card: var(--zc-card);
+  --color-raised: var(--zc-raised);
+  --color-edge: var(--zc-edge);
+  --color-ink: var(--zc-ink);
+  --color-muted: var(--zc-muted);
+  --color-accent: var(--zc-accent);
 }`;

const SAMPLE_DIFF_ADAPTER = `@@ -12,7 +12,15 @@ export interface AgentBackendAdapter {
   listThreads(): Promise<Thread[]>;
-  sendPrompt(threadId: string, text: string): Promise<void>;
+  sendMessage(input: SendMessageInput): Promise<{
+    userMessage: Message;
+    assistantMessage: Message;
+  }>;
+  switchProvider(
+    threadId: string,
+    toProvider: ProviderId,
+    toModel: string,
+  ): Promise<{ mode: "compact" | "delta"; tokensSent: number }>;
 }`;

const SAMPLE_DIFF_MIGRATION = `@@ -1,4 +1,12 @@
+-- Durable sequence journal for decoupled daemon replay
+CREATE TABLE IF NOT EXISTS event_journal (
+  seq INTEGER PRIMARY KEY AUTOINCREMENT,
+  thread_id TEXT NOT NULL,
+  payload_json TEXT NOT NULL,
+  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
+);
+CREATE INDEX idx_journal_thread_seq ON event_journal(thread_id, seq);`;

const INITIAL_FILES_THREAD_1: FileChange[] = [
  {
    id: "fc-1",
    path: "src/styles/tokens.css",
    kind: "created",
    additions: 64,
    deletions: 0,
    diff: SAMPLE_DIFF_TOKENS,
  },
  {
    id: "fc-2",
    path: "src/core/contracts/types.ts",
    kind: "modified",
    additions: 142,
    deletions: 12,
    diff: SAMPLE_DIFF_ADAPTER,
  },
];

const INITIAL_FILES_THREAD_2: FileChange[] = [
  {
    id: "fc-3",
    path: "migrations/004_event_journal.sql",
    kind: "created",
    additions: 12,
    deletions: 0,
    diff: SAMPLE_DIFF_MIGRATION,
  },
];

const INITIAL_THREADS: Thread[] = [
  {
    id: "thread-1",
    projectId: "proj-zetacode",
    title: "Phase 1: Theme tokens & responsive App Shell",
    status: "completed",
    branch: "feat/phase-1-ui",
    worktreePath: ".worktrees/phase-1-ui",
    activeProvider: "claude-code",
    activeModel: "claude-sonnet-4.6",
    reasoningLevel: "high",
    accessMode: "auto-accept-edits",
    planMode: false,
    updatedAt: "2m ago",
    contextUsage: {
      usedTokens: 28_400,
      maxTokens: 200_000,
      cachedTokens: 19_200,
    },
    providerSessions: {
      "claude-code": {
        provider: "claude-code",
        sessionId: "ses_claude_9a41",
        lastSeq: 18,
        updatedAt: "2m ago",
      },
      codex: {
        provider: "codex",
        sessionId: "ses_codex_3f10",
        lastSeq: 11,
        updatedAt: "9m ago",
      },
    },
    compactState: {
      goal: "Build ZetaCode Phase 1 semantic design system, responsive 3-pane shell, T3-style file cards, and MockAdapter.",
      decisions: [
        "Use semantic CSS variables in src/styles/tokens.css with [data-theme] and [data-accent].",
        "Keep UI strictly capability-driven via HarnessCapabilities.",
        "Switch agents in-thread via compact state (~1.8k tokens) + delta on return.",
      ],
      touchedFiles: ["src/styles/tokens.css", "src/core/contracts/types.ts"],
      nextStep: "Verify mobile drawer behavior at 360px and run bun run build.",
      estimatedTokens: 1840,
      updatedAt: "2m ago",
    },
    changedFiles: INITIAL_FILES_THREAD_1,
  },
  {
    id: "thread-2",
    projectId: "proj-pulseapi",
    title: "Add SQLite seq-based event journal",
    status: "awaiting_input",
    branch: "feat/ws-journal",
    worktreePath: ".worktrees/ws-journal",
    activeProvider: "codex",
    activeModel: "gpt-5.3-codex",
    reasoningLevel: "high",
    accessMode: "supervised",
    planMode: false,
    updatedAt: "6m ago",
    contextUsage: {
      usedTokens: 41_200,
      maxTokens: 256_000,
      cachedTokens: 24_000,
    },
    providerSessions: {
      codex: {
        provider: "codex",
        sessionId: "ses_codex_7c88",
        lastSeq: 9,
        updatedAt: "6m ago",
      },
    },
    compactState: {
      goal: "Persist WebSocket agent events in SQLite with monotonic seq numbers for instant reconnect replay.",
      decisions: [
        "Index (thread_id, seq) for O(log N) replay queries.",
        "Wait for user approval before running migration on local dev DB.",
      ],
      touchedFiles: ["migrations/004_event_journal.sql"],
      nextStep: "Approve migration execution and run integration test.",
      estimatedTokens: 1420,
      updatedAt: "6m ago",
    },
    changedFiles: INITIAL_FILES_THREAD_2,
  },
  {
    id: "thread-3",
    projectId: "proj-zetacode",
    title: "Audit t3code WebSocket & iOS pairing protocol",
    status: "awaiting_input",
    branch: "main",
    activeProvider: "opencode",
    activeModel: "opencode/subq-savant-1.4",
    reasoningLevel: "high",
    accessMode: "auto",
    planMode: true,
    updatedAt: "1h ago",
    contextUsage: {
      usedTokens: 112_000,
      maxTokens: 512_000,
      cachedTokens: 96_000,
    },
    providerSessions: {
      opencode: {
        provider: "opencode",
        sessionId: "ses_subq_1102",
        lastSeq: 6,
        updatedAt: "1h ago",
      },
    },
    compactState: {
      goal: "Map t3code HTTP/WS contracts so ZetaCode Phase 2 works seamlessly with the native T3 iOS app.",
      decisions: [
        "Isolate ZetaCode-only handoff endpoints under /api/zeta/*.",
      ],
      touchedFiles: ["docs/ARCHITECTURE.md"],
      nextStep: "Generate T3ProtocolAdapter mapping table.",
      estimatedTokens: 2150,
      updatedAt: "1h ago",
    },
    changedFiles: [],
  },
];

const INITIAL_MESSAGES: Record<string, Message[]> = {
  "thread-1": [
    {
      id: "msg-101",
      threadId: "thread-1",
      role: "user",
      createdAt: "11:32 AM",
      blocks: [
        {
          id: "blk-101",
          type: "text",
          content:
            "Set up the Zeron-inspired semantic token system and typed AgentBackendAdapter contracts so we can swap MockAdapter for T3ProtocolAdapter later.",
        },
      ],
    },
    {
      id: "msg-102",
      threadId: "thread-1",
      role: "assistant",
      provider: "codex",
      model: "gpt-5.3-codex",
      createdAt: "11:33 AM",
      blocks: [
        {
          id: "blk-102-r",
          type: "reasoning",
          durationMs: 1420,
          content:
            "Checking docs/DESIGN_SYSTEM.md and docs/ARCHITECTURE.md to ensure every surface uses semantic CSS variables and all events conform to the normalized AgentEvent discriminated union.",
        },
        {
          id: "blk-102-t",
          type: "tool",
          callId: "call-1",
          name: "bun",
          summary: "bun run build — verify Tailwind v4 token compilation",
          status: "success",
          exitCode: 0,
          output: "vite v8.0.16 building for production...\n✓ 42 modules transformed.\n✓ built in 612ms",
        },
        {
          id: "blk-102-f1",
          type: "file_change",
          file: INITIAL_FILES_THREAD_1[0],
        },
        {
          id: "blk-102-f2",
          type: "file_change",
          file: INITIAL_FILES_THREAD_1[1],
        },
        {
          id: "blk-102-txt",
          type: "text",
          content:
            "Semantic tokens and core contracts are wired up. Click either file card above to inspect the unified diff in the right inspector, or try switching providers in the composer to see compact/delta handoff in action.",
        },
      ],
    },
    {
      id: "msg-103",
      threadId: "thread-1",
      role: "system",
      createdAt: "11:35 AM",
      blocks: [
        {
          id: "blk-103-h",
          type: "handoff",
          fromProvider: "codex",
          toProvider: "claude-code",
          mode: "delta",
          tokensSent: 420,
        },
      ],
    },
  ],
  "thread-2": [
    {
      id: "msg-201",
      threadId: "thread-2",
      role: "user",
      createdAt: "11:20 AM",
      blocks: [
        {
          id: "blk-201",
          type: "text",
          content:
            "Create the SQLite migration for the resumable event journal and run it against our local dev database.",
        },
      ],
    },
    {
      id: "msg-202",
      threadId: "thread-2",
      role: "assistant",
      provider: "codex",
      model: "gpt-5.3-codex",
      createdAt: "11:21 AM",
      blocks: [
        {
          id: "blk-202-f1",
          type: "file_change",
          file: INITIAL_FILES_THREAD_2[0],
        },
        {
          id: "blk-202-txt",
          type: "text",
          content:
            "I drafted `migrations/004_event_journal.sql` with a composite index on `(thread_id, seq)`. Since this thread is in **Supervised** access mode, please approve running the migration locally.",
        },
        {
          id: "blk-202-app",
          type: "approval",
          approval: {
            requestId: "req-migrate-004",
            title: "Run SQLite migration on local dev DB?",
            description: "Applies 004_event_journal.sql to .zeta/dev.sqlite inside the active Git worktree.",
            commandPreview: "bun run db:migrate --file migrations/004_event_journal.sql",
            status: "pending",
            options: [
              { id: "approve", label: "Approve & Run", variant: "primary" },
              { id: "dry-run", label: "Dry Run Only", variant: "secondary" },
              { id: "reject", label: "Cancel", variant: "danger" },
            ],
          },
        },
      ],
    },
  ],
  "thread-3": [
    {
      id: "msg-301",
      threadId: "thread-3",
      role: "user",
      createdAt: "10:15 AM",
      blocks: [
        {
          id: "blk-301",
          type: "text",
          content:
            "Analyze the T3 Code server protocol so we know which WebSocket frames the iOS companion expects.",
        },
      ],
    },
    {
      id: "msg-302",
      threadId: "thread-3",
      role: "assistant",
      provider: "opencode",
      model: "opencode/subq-savant-1.4",
      createdAt: "10:16 AM",
      blocks: [
        {
          id: "blk-302-txt",
          type: "text",
          content:
            "I finished mapping `pingdotgg/t3code` and found 3 clean ways to bridge Phase 2 while keeping native iOS companion compatibility. Pick the direction you prefer below so I can generate the adapter:",
        },
        {
          id: "blk-302-q",
          type: "approval",
          approval: {
            requestId: "req-phase2-arch",
            kind: "question",
            title: "Choose your Phase 2 backend architecture",
            description:
              "Select one of the 3 approaches (or write your own preference below) to continue.",
            allowCustomInput: true,
            status: "pending",
            options: [
              {
                id: "t3-bridge",
                label: "T3 Protocol Bridge + Native iOS Companion",
                description:
                  "Preserve T3 WebSocket frames out of the box and isolate ZetaCode handoff endpoints under /api/zeta/*.",
                recommended: true,
              },
              {
                id: "acp-daemon",
                label: "Standalone Rust ACP Daemon (ZetaDaemon)",
                description:
                  "Zero Node runtime overhead, shared ACP driver for all agents, plus SQLite seq-based replay.",
              },
              {
                id: "hybrid-local",
                label: "Hybrid Local Runner (Bun + Tauri IPC)",
                description:
                  "Fastest iteration speed for local CLI orchestration with direct Tauri Rust command hooks.",
              },
            ],
          },
        },
      ],
    },
  ],
};

function uid(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}`;
}

function nowLabel(): string {
  return new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export class MockAdapter implements AgentBackendAdapter {
  readonly id = "mock";
  readonly name = "MockAdapter (Phase 1 Local Sim)";

  private listeners = new Set<(event: AgentEvent) => void>();
  private projects: Project[] = structuredClone(MOCK_PROJECTS);
  private threads: Thread[] = structuredClone(INITIAL_THREADS);
  private messages: Record<string, Message[]> = structuredClone(INITIAL_MESSAGES);
  private activeTimers = new Map<string, number[]>();
  private seq = 100;

  private emit(event: AgentEvent) {
    this.listeners.forEach((fn) => fn(event));
  }

  private nextSeq(): number {
    this.seq += 1;
    return this.seq;
  }

  private schedule(threadId: string, delayMs: number, fn: () => void) {
    const id = window.setTimeout(fn, delayMs);
    const list = this.activeTimers.get(threadId) ?? [];
    list.push(id);
    this.activeTimers.set(threadId, list);
  }

  private clearTimers(threadId: string) {
    const list = this.activeTimers.get(threadId);
    if (list) {
      list.forEach((id) => window.clearTimeout(id));
      this.activeTimers.delete(threadId);
    }
  }

  subscribe(listener: (event: AgentEvent) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  async listHarnesses(): Promise<HarnessCapabilities[]> {
    return structuredClone(MOCK_HARNESSES);
  }

  async listCommands(providerId: ProviderId): Promise<SlashCommandDef[]> {
    const map: Record<string, SlashCommandDef[]> = {
      "claude-code": [
        {
          id: "claude-code:builtin:compact",
          providerId: "claude-code",
          name: "compact",
          description: "Compact Claude Code conversation context",
          argumentHint: "[focus]",
          source: "builtin",
          executionMode: "cli-native",
        },
        {
          id: "claude-code:builtin:review",
          providerId: "claude-code",
          name: "review",
          description: "Review recent code changes or pull request",
          argumentHint: "[target]",
          source: "builtin",
          executionMode: "cli-native",
        },
        {
          id: "claude-code:builtin:security-review",
          providerId: "claude-code",
          name: "security-review",
          description: "Audit current diff for security vulnerabilities",
          source: "builtin",
          executionMode: "cli-native",
        },
        {
          id: "claude-code:builtin:init",
          providerId: "claude-code",
          name: "init",
          description: "Initialize or update CLAUDE.md project instructions",
          source: "builtin",
          executionMode: "cli-native",
        },
        {
          id: "claude-code:builtin:cost",
          providerId: "claude-code",
          name: "cost",
          description: "Show token usage and estimated session cost",
          source: "builtin",
          executionMode: "cli-native",
        },
      ],
      gemini: [
        {
          id: "gemini:project:git:commit",
          providerId: "gemini",
          name: "git:commit",
          description: "Custom Gemini .toml command to draft & verify a commit",
          argumentHint: "<scope>",
          source: "project",
          executionMode: "expand-prompt",
        },
      ],
      opencode: [
        {
          id: "opencode:builtin:init",
          providerId: "opencode",
          name: "init",
          description: "Generate or update AGENTS.md via opencode --command",
          source: "builtin",
          executionMode: "cli-command-flag",
        },
      ],
      codex: [],
      antigravity: [],
    };
    return structuredClone(map[providerId] ?? []);
  }

  async listProjects(): Promise<Project[]> {
    return structuredClone(this.projects);
  }

  async addProject(input: AddProjectInput): Promise<Project> {
    const existing = this.projects.find(
      (p) => p.path.toLowerCase() === input.path.toLowerCase(),
    );
    if (existing) return structuredClone(existing);

    const project: Project = {
      id: uid("proj"),
      name: input.name,
      path: input.path,
      gitBranch: input.gitBranch || "main",
      hasWorktrees: input.hasWorktrees ?? true,
    };
    this.projects = [project, ...this.projects];
    return structuredClone(project);
  }

  async listThreads(): Promise<Thread[]> {
    return structuredClone(this.threads);
  }

  async getThreadMessages(threadId: string): Promise<Message[]> {
    return structuredClone(this.messages[threadId] ?? []);
  }

  async createThread(input: CreateThreadInput): Promise<Thread> {
    const project = this.projects.find((p) => p.id === input.projectId) ?? this.projects[0];
    const harness = MOCK_HARNESSES.find((h) => h.id === input.provider) ?? MOCK_HARNESSES[0];
    const id = uid("thread");
    const branchSlug = `feat/${id.slice(-4)}`;

    const thread: Thread = {
      id,
      projectId: project.id,
      title: input.title?.trim() || "New thread",
      status: "idle",
      branch: input.useWorktree ? branchSlug : project.gitBranch,
      worktreePath: input.useWorktree ? `.worktrees/${id.slice(-4)}` : undefined,
      activeProvider: harness.id,
      activeModel: input.model || harness.defaultModel,
      reasoningLevel: harness.reasoningLevels[Math.min(1, harness.reasoningLevels.length - 1)] ?? "medium",
      accessMode: "auto-accept-edits",
      planMode: false,
      updatedAt: "Just now",
      contextUsage: {
        usedTokens: 1_200,
        maxTokens: harness.models[0]?.contextWindow ?? 200_000,
        cachedTokens: 0,
      },
      providerSessions: {
        [harness.id]: {
          provider: harness.id,
          sessionId: uid(`ses_${harness.id}`),
          lastSeq: 1,
          updatedAt: "Just now",
        },
      },
      compactState: {
        goal: "Awaiting initial prompt.",
        decisions: [],
        touchedFiles: [],
        nextStep: "Describe the task in the composer.",
        estimatedTokens: 320,
        updatedAt: "Just now",
      },
      changedFiles: [],
    };

    this.threads = [thread, ...this.threads];
    this.messages[id] = [];
    return structuredClone(thread);
  }

  async sendMessage(
    input: SendMessageInput,
  ): Promise<{ userMessage: Message; assistantMessage: Message }> {
    this.clearTimers(input.threadId);

    const userMessage: Message = {
      id: uid("msg-u"),
      threadId: input.threadId,
      role: "user",
      createdAt: nowLabel(),
      blocks: [{ id: uid("blk"), type: "text", content: input.content }],
    };

    const assistantMessage: Message = {
      id: uid("msg-a"),
      threadId: input.threadId,
      role: "assistant",
      provider: input.provider,
      model: input.model,
      createdAt: nowLabel(),
      blocks: [],
    };

    this.messages[input.threadId] = [
      ...(this.messages[input.threadId] ?? []),
      userMessage,
      assistantMessage,
    ];

    const reasoningBlockId = uid("blk-r");
    const textBlockId = uid("blk-t");
    const callId = uid("call");
    const needsApproval = /\b(deploy|delete|migrate|approve|push)\b/i.test(input.content);
    const needsChoice = /\b(idea|ideas|option|options|choose|elige|opci[oó]n|propuesta)\b/i.test(
      input.content,
    );
    const needsRateLimit = /\b(limit|l[ií]mite|quota|cuota|rate)\b/i.test(input.content);

    const reasoningChunks = [
      "Inspecting active worktree and compact context state... ",
      `Using ${input.provider} (${input.model}) with reasoning=${input.reasoningLevel}. `,
      "Preparing minimal, token-safe edits.",
    ];

    let cursor = 140;
    reasoningChunks.forEach((chunk) => {
      this.schedule(input.threadId, cursor, () => {
        this.emit({
          type: "reasoning_delta",
          threadId: input.threadId,
          messageId: assistantMessage.id,
          blockId: reasoningBlockId,
          delta: chunk,
          seq: this.nextSeq(),
        });
      });
      cursor += 180;
    });

    this.schedule(input.threadId, cursor + 100, () => {
      this.emit({
        type: "tool_call",
        threadId: input.threadId,
        messageId: assistantMessage.id,
        callId,
        name: "workspace_check",
        summary: "Inspecting changed files and running typecheck",
        status: "running",
        seq: this.nextSeq(),
      });
    });

    cursor += 680;
    this.schedule(input.threadId, cursor, () => {
      this.emit({
        type: "tool_result",
        threadId: input.threadId,
        messageId: assistantMessage.id,
        callId,
        exitCode: 0,
        output: "tsc --noEmit: 0 errors\nWorktree clean and ready.",
        seq: this.nextSeq(),
      });
    });

    if (needsRateLimit) {
      cursor += 240;
      this.schedule(input.threadId, cursor, () => {
        this.emit({
          type: "rate_limited",
          threadId: input.threadId,
          messageId: assistantMessage.id,
          provider: input.provider,
          model: input.model,
          resetLabel: "Resets in 2h 14m",
          seq: this.nextSeq(),
        });
      });
      return { userMessage, assistantMessage };
    }

    if (needsChoice) {
      cursor += 260;
      this.schedule(input.threadId, cursor, () => {
        this.emit({
          type: "approval_requested",
          threadId: input.threadId,
          messageId: assistantMessage.id,
          approval: {
            requestId: uid("req-q"),
            kind: "question",
            title: "Choose an architecture direction to continue",
            description:
              "Select one of the 3 approaches below (or type your own preference) and I will implement it right away.",
            allowCustomInput: true,
            status: "pending",
            options: [
              {
                id: "t3-bridge",
                label: "T3 Protocol Bridge + Native iOS Companion",
                description:
                  "Keep 100% compatibility with the T3 iOS app while isolating ZetaCode features under /api/zeta/*.",
                recommended: true,
              },
              {
                id: "acp-daemon",
                label: "Standalone Rust ACP Daemon (ZetaDaemon)",
                description:
                  "Minimal RAM footprint with a shared ACP driver and SQLite seq-based resumable journal.",
              },
              {
                id: "hybrid-local",
                label: "Hybrid Local Runner (Bun + Tauri IPC)",
                description:
                  "Fastest iteration speed for local CLI orchestration with direct Tauri command hooks.",
              },
            ],
          },
          seq: this.nextSeq(),
        });
      });
      return { userMessage, assistantMessage };
    }

    if (needsApproval) {
      cursor += 260;
      this.schedule(input.threadId, cursor, () => {
        this.emit({
          type: "approval_requested",
          threadId: input.threadId,
          messageId: assistantMessage.id,
          approval: {
            requestId: uid("req"),
            kind: "approval",
            title: "Confirm sensitive action",
            description: `The agent requested approval before executing: "${input.content.slice(0, 80)}"`,
            commandPreview: "zeta-runner --verify --apply",
            status: "pending",
            options: [
              { id: "approve", label: "Approve", variant: "primary" },
              { id: "reject", label: "Decline", variant: "danger" },
            ],
          },
          seq: this.nextSeq(),
        });
      });
      return { userMessage, assistantMessage };
    }

    const simulatedFile: FileChange = {
      id: uid("fc"),
      path: "src/features/chat/Composer.tsx",
      kind: "modified",
      additions: 18,
      deletions: 4,
      diff: `@@ -42,6 +42,14 @@ export function Composer() {\n   const handleSubmit = () => {\n     if (!draft.trim()) return;\n+    // Capability-driven dispatch via AgentBackendAdapter\n     sendMessage(draft.trim());\n     setDraft("");\n   };\n }`,
    };

    cursor += 220;
    this.schedule(input.threadId, cursor, () => {
      this.emit({
        type: "file_changed",
        threadId: input.threadId,
        messageId: assistantMessage.id,
        file: simulatedFile,
        seq: this.nextSeq(),
      });
    });

    const replyWords = (
      `Done! I processed your request ("${input.content.slice(0, 64)}${input.content.length > 64 ? "…" : ""}") ` +
      `using **${input.model}** via the normalized \`AgentEvent\` stream. ` +
      `Click the file card above to open its unified diff in the right inspector.`
    ).split(" ");

    replyWords.forEach((word, idx) => {
      cursor += 42;
      this.schedule(input.threadId, cursor, () => {
        this.emit({
          type: "text_delta",
          threadId: input.threadId,
          messageId: assistantMessage.id,
          blockId: textBlockId,
          delta: (idx === 0 ? "" : " ") + word,
          seq: this.nextSeq(),
        });
      });
    });

    cursor += 140;
    this.schedule(input.threadId, cursor, () => {
      const thread = this.threads.find((t) => t.id === input.threadId);
      const nextUsed = (thread?.contextUsage.usedTokens ?? 12_000) + 1_480;
      const maxTokens = thread?.contextUsage.maxTokens ?? 200_000;
      this.emit({
        type: "context_usage",
        threadId: input.threadId,
        usedTokens: Math.min(nextUsed, maxTokens),
        maxTokens,
        cachedTokens: Math.round(nextUsed * 0.65),
        seq: this.nextSeq(),
      });
      this.emit({
        type: "turn_completed",
        threadId: input.threadId,
        status: "completed",
        seq: this.nextSeq(),
      });
    });

    return { userMessage, assistantMessage };
  }

  async interruptThread(threadId: string): Promise<void> {
    this.clearTimers(threadId);
    this.emit({
      type: "turn_completed",
      threadId,
      status: "interrupted",
      seq: this.nextSeq(),
    });
  }

  async respondToApproval(
    threadId: string,
    _requestId: string,
    optionId: string,
  ): Promise<void> {
    const msgs = this.messages[threadId] ?? [];
    const lastAssistant = [...msgs].reverse().find((m) => m.role === "assistant");
    if (!lastAssistant) return;

    const blockId = uid("blk-follow");
    const responseText =
      optionId === "reject"
        ? "Understood — action cancelled without modifying your local workspace."
        : `Locked in **${optionId}**. Continuing with your chosen direction cleanly.`;

    this.schedule(threadId, 260, () => {
      this.emit({
        type: "text_delta",
        threadId,
        messageId: lastAssistant.id,
        blockId,
        delta: responseText,
        seq: this.nextSeq(),
      });
      this.emit({
        type: "turn_completed",
        threadId,
        status: "completed",
        seq: this.nextSeq(),
      });
    });
  }

  async switchProvider(
    threadId: string,
    toProvider: ProviderId,
    _toModel: string,
  ): Promise<{ mode: "compact" | "delta"; tokensSent: number }> {
    const thread = this.threads.find((t) => t.id === threadId);
    const fromProvider = thread?.activeProvider ?? "claude-code";
    const hasExistingSession = Boolean(thread?.providerSessions[toProvider]);
    const mode: "compact" | "delta" = hasExistingSession ? "delta" : "compact";
    const tokensSent = mode === "delta" ? 420 : 1840;

    if (thread) {
      thread.activeProvider = toProvider;
      thread.providerSessions[toProvider] = {
        provider: toProvider,
        sessionId: thread.providerSessions[toProvider]?.sessionId ?? uid(`ses_${toProvider}`),
        lastSeq: this.nextSeq(),
        updatedAt: "Just now",
      };
    }

    const compactState = thread?.compactState ?? {
      goal: "Continue active thread seamlessly.",
      decisions: [],
      touchedFiles: [],
      nextStep: "Resume work.",
      estimatedTokens: tokensSent,
      updatedAt: "Just now",
    };

    this.emit({
      type: "handoff_completed",
      threadId,
      fromProvider,
      toProvider,
      mode,
      tokensSent,
      compactState,
      seq: this.nextSeq(),
    });

    return { mode, tokensSent };
  }
}

export const defaultAdapter: AgentBackendAdapter = new MockAdapter();
