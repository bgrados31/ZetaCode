/**
 * Core typed contracts for ZetaCode.
 * UI components depend strictly on these interfaces—never on vendor CLI formats.
 */

export type ProviderId = string;

export type AccessMode = "supervised" | "auto-accept-edits" | "auto" | "full-access";

export type ThreadStatus =
  | "idle"
  | "working"
  | "waiting"
  | "awaiting_input"
  | "rate_limited"
  | "completed"
  | "error";

export type FileChangeKind = "created" | "modified" | "deleted";

export type ModelTier = "flagship" | "reasoning" | "balanced" | "fast" | "free";

/**
 * A delegated agent run inside the same chat (Claude `Task`/`Agent`, OpenCode `task`).
 * Shown as its own card plus a live entry in the composer's Running tray.
 */
export interface SubagentInfo {
  agentType: string;
  description: string;
}

export interface ModelOption {
  id: string;
  label: string;
  contextWindow: number;
  tier?: ModelTier;
  note?: string;
}

/**
 * A provider login ZetaCode can run agents under. Identity fields are only ever read back
 * from the provider's own CLI after an official sign-in; users never type credentials.
 */
export interface ProviderAccount {
  id: string;
  providerId: ProviderId;
  label: string;
  /** Email reported by the provider CLI ("" until signed in or if the CLI doesn't expose it). */
  email: string;
  /** Isolated config dir; absent for the system-wide default login. */
  profileDir?: string;
  envHint?: string;
  isDefault?: boolean;
  /** The CLI's own default login (outside ZetaCode profiles); cannot be removed. */
  isSystem?: boolean;
  status?: "pending" | "signed-in" | "signed-out";
  /** Plan / auth method reported by the CLI, e.g. "pro", "API key". */
  plan?: string;
  /** Extra identity detail, e.g. connected OpenCode integrations. */
  detail?: string;
}

/**
 * Capability-driven UI contract: UI features inspect these flags
 * instead of hardcoding `if (provider === 'claude')`.
 */
export interface HarnessCapabilities {
  id: ProviderId;
  displayName: string;
  shortName: string;
  connected: boolean;
  supportsSteering: boolean;
  supportsPlan: boolean;
  supportsWorktrees: boolean;
  reasoningLevels: string[];
  accessModes: AccessMode[];
  models: ModelOption[];
  defaultModel: string;
}

export interface Project {
  id: string;
  name: string;
  path: string;
  gitBranch: string;
  hasWorktrees: boolean;
  /** Optional user-chosen short icon/emoji or monogram for project avatar. */
  icon?: string;
  /** Optional semantic color key (teal, sky, violet, emerald, amber, rose) for project avatar. */
  color?: string;
}

export interface LiveSessionRef {
  provider: ProviderId;
  sessionId: string;
  lastSeq: number;
  updatedAt: string;
}

/**
 * Compact structured state (~1.5k–3k tokens) transferred when switching
 * agents in the same thread without replaying raw 100k+ token transcripts.
 */
export interface CompactContextState {
  goal: string;
  decisions: string[];
  touchedFiles: string[];
  nextStep: string;
  estimatedTokens: number;
  updatedAt: string;
}

export interface FileChange {
  id: string;
  path: string;
  kind: FileChangeKind;
  additions: number;
  deletions: number;
  diff: string;
}

export interface ApprovalOption {
  id: string;
  label: string;
  description?: string;
  recommended?: boolean;
  variant?: "primary" | "secondary" | "danger";
}

export interface ApprovalRequest {
  requestId: string;
  kind?: "approval" | "question";
  title: string;
  description: string;
  commandPreview?: string;
  options: ApprovalOption[];
  allowCustomInput?: boolean;
  status: "pending" | "resolved";
  selectedOptionId?: string;
}

export interface ContextUsage {
  usedTokens: number;
  maxTokens: number;
  cachedTokens: number;
}

export type MessageBlock =
  | {
      id: string;
      type: "text";
      content: string;
    }
  | {
      id: string;
      type: "reasoning";
      content: string;
      durationMs?: number;
    }
  | {
      id: string;
      type: "tool";
      callId: string;
      name: string;
      summary: string;
      status: "running" | "success" | "error";
      exitCode?: number;
      output?: string;
      /** Set when this call ran inside a subagent (the subagent's tool call id). */
      parentCallId?: string;
      /** Set when this call launched a subagent; its own calls point back via parentCallId. */
      subagent?: SubagentInfo;
      /** Epoch ms when the UI first saw the call (drives live elapsed timers). */
      startedAt?: number;
    }
  | {
      id: string;
      type: "file_change";
      file: FileChange;
    }
  | {
      id: string;
      type: "approval";
      approval: ApprovalRequest;
    }
  | {
      id: string;
      type: "handoff";
      fromProvider: ProviderId;
      toProvider: ProviderId;
      mode: "compact" | "delta";
      tokensSent: number;
    }
  | {
      id: string;
      type: "rate_limit";
      provider: ProviderId;
      model: string;
      resetLabel: string;
      resolved?: boolean;
      resumedWith?: ProviderId;
    }
  | {
      id: string;
      type: "error";
      message: string;
      provider?: ProviderId;
    };

export interface Message {
  id: string;
  threadId: string;
  role: "user" | "assistant" | "system";
  provider?: ProviderId;
  model?: string;
  createdAt: string;
  /** Optional Git stash-create commit hash captured automatically right before this user turn. */
  gitCheckpointHash?: string;
  blocks: MessageBlock[];
}

export interface Thread {
  id: string;
  projectId: string;
  title: string;
  pinned?: boolean;
  archived?: boolean;
  status: ThreadStatus;
  branch: string;
  worktreePath?: string;
  activeProvider: ProviderId;
  activeModel: string;
  activeAccountId?: string;
  reasoningLevel: string;
  accessMode: AccessMode;
  planMode: boolean;
  updatedAt: string;
  contextUsage: ContextUsage;
  providerSessions: Record<ProviderId, LiveSessionRef>;
  compactState: CompactContextState;
  changedFiles: FileChange[];
}

/**
 * Normalized AgentEvent discriminated union.
 * Every backend adapter translates its wire format into these events.
 */
export type AgentEvent =
  | {
      type: "session_started";
      threadId: string;
      provider: ProviderId;
      sessionId: string;
      seq: number;
    }
  | {
      type: "text_delta";
      threadId: string;
      messageId: string;
      blockId: string;
      delta: string;
      seq: number;
    }
  | {
      type: "reasoning_delta";
      threadId: string;
      messageId: string;
      blockId: string;
      delta: string;
      seq: number;
    }
  | {
      type: "tool_call";
      threadId: string;
      messageId: string;
      callId: string;
      name: string;
      summary: string;
      status: "running" | "success" | "error";
      parentCallId?: string;
      subagent?: SubagentInfo;
      seq: number;
    }
  | {
      type: "tool_result";
      threadId: string;
      messageId: string;
      callId: string;
      exitCode: number;
      output: string;
      seq: number;
    }
  | {
      type: "file_changed";
      threadId: string;
      messageId: string;
      file: FileChange;
      seq: number;
    }
  | {
      type: "approval_requested";
      threadId: string;
      messageId: string;
      approval: ApprovalRequest;
      seq: number;
    }
  | {
      type: "context_usage";
      threadId: string;
      usedTokens: number;
      maxTokens: number;
      cachedTokens: number;
      seq: number;
    }
  | {
      type: "handoff_completed";
      threadId: string;
      fromProvider: ProviderId;
      toProvider: ProviderId;
      mode: "compact" | "delta";
      tokensSent: number;
      compactState: CompactContextState;
      seq: number;
    }
  | {
      type: "rate_limited";
      threadId: string;
      messageId: string;
      provider: ProviderId;
      model: string;
      resetLabel: string;
      seq: number;
    }
  | {
      type: "commands_discovered";
      threadId: string;
      provider: ProviderId;
      commands: SlashCommandDef[];
      seq: number;
    }
  | {
      type: "turn_completed";
      threadId: string;
      status: "completed" | "interrupted" | "error";
      error?: string;
      seq: number;
    }
  | {
      type: "error";
      threadId: string;
      message: string;
      seq: number;
    };

export type SlashCommandSource =
  | "zeta"
  | "session"
  | "project"
  | "user"
  | "skill"
  | "builtin";

export type SlashCommandExecutionMode =
  | "zeta-native"
  | "cli-native"
  | "cli-command-flag"
  | "expand-prompt";

/**
 * Provider-scoped slash command discovered automatically from CLI init metadata,
 * project/user command folders (.claude, .gemini, .opencode, .agents), or ZetaCode built-ins.
 */
export interface SlashCommandDef {
  id: string;
  providerId: ProviderId;
  /** Command name without leading slash, e.g. "compact", "git:commit", "review". */
  name: string;
  description: string;
  argumentHint?: string;
  source: SlashCommandSource;
  executionMode: SlashCommandExecutionMode;
}

export interface SendMessageInput {
  threadId: string;
  content: string;
  provider: ProviderId;
  model: string;
  reasoningLevel: string;
  accessMode: AccessMode;
  planMode: boolean;
}

export interface CreateThreadInput {
  projectId: string;
  title?: string;
  provider: ProviderId;
  model: string;
  useWorktree?: boolean;
}

export interface AddProjectInput {
  name: string;
  path: string;
  gitBranch: string;
  hasWorktrees?: boolean;
}

/**
 * Swappable backend contract: implemented by MockAdapter (Phase 1),
 * T3ProtocolAdapter (Phase 2), and ZetaDaemonAdapter (Phase 3).
 */
/** An agent from the official ACP registry (https://agentclientprotocol.com/registry). */
export interface AcpRegistryEntry {
  id: string;
  name: string;
  version: string;
  description?: string;
  icon?: string;
  website?: string;
  repository?: string;
}

/** An ACP agent the user added; runs as harness `acp:<id>`. */
export interface AcpAgent {
  id: string;
  name: string;
  description?: string;
  icon?: string;
  version?: string;
  source: "registry" | "manual";
  command: string;
  args: string[];
}

/**
 * Backends that can run Agent Client Protocol agents expose this, so any ACP agent works
 * without a dedicated driver. The UI checks for its presence instead of the backend's name.
 */
export interface AcpAgentsApi {
  listRegistry(): Promise<AcpRegistryEntry[]>;
  listAgents(): Promise<AcpAgent[]>;
  addFromRegistry(registryId: string): Promise<AcpAgent>;
  addManual(input: { name: string; command: string; args: string[] }): Promise<AcpAgent>;
  remove(id: string): Promise<void>;
}

export interface AgentBackendAdapter {
  readonly id: string;
  readonly name: string;
  /** Present when the backend can run ACP agents. */
  readonly acp?: AcpAgentsApi;
  listHarnesses(): Promise<HarnessCapabilities[]>;
  listCommands?(providerId: ProviderId, projectPath?: string): Promise<SlashCommandDef[]>;
  listProjects(): Promise<Project[]>;
  addProject(input: AddProjectInput): Promise<Project>;
  listThreads(): Promise<Thread[]>;
  getThreadMessages(threadId: string): Promise<Message[]>;
  createThread(input: CreateThreadInput): Promise<Thread>;
  sendMessage(input: SendMessageInput): Promise<{ userMessage: Message; assistantMessage: Message }>;
  interruptThread(threadId: string): Promise<void>;
  respondToApproval(threadId: string, requestId: string, optionId: string): Promise<void>;
  switchProvider(
    threadId: string,
    toProvider: ProviderId,
    toModel: string,
  ): Promise<{ mode: "compact" | "delta"; tokensSent: number }>;
  subscribe(listener: (event: AgentEvent) => void): () => void;
}
