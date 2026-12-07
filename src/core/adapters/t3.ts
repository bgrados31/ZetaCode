import type {
  AccessMode,
  AddProjectInput,
  AgentBackendAdapter,
  AgentEvent,
  ApprovalRequest,
  CreateThreadInput,
  FileChange,
  HarnessCapabilities,
  Message,
  MessageBlock,
  Project,
  ProviderId,
  SendMessageInput,
  Thread,
  ThreadStatus,
} from "../contracts/types";

const ORCHESTRATION_PROTOCOL_VERSION = 2;

export interface T3ConnectionConfig {
  baseUrl: string;
  authToken?: string;
}

export interface T3ProbeResult {
  reachable: boolean;
  environmentId?: string;
  label?: string;
  protocolVersion?: number;
  error?: string;
}

interface EffectRpcRequest {
  _tag: "Request";
  id: string;
  tag: string;
  payload: Record<string, unknown>;
  headers: [string, string][];
}

interface EffectRpcEnvelope {
  _tag: string;
  requestId?: string | number;
  values?: unknown[];
  exit?: {
    _tag: "Success" | "Failure";
    value?: unknown;
    cause?: unknown;
  };
  defect?: unknown;
}

function normalizeBaseUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, "");
  if (!trimmed) return "http://127.0.0.1:3773";
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `http://${trimmed}`;
}

function toWsBaseUrl(httpBase: string): string {
  return httpBase.replace(/^http:\/\//i, "ws://").replace(/^https:\/\//i, "wss://");
}

function makeCommandId(): string {
  return `zc_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function mapRuntimeModeToAccess(mode: unknown): AccessMode {
  if (mode === "approval-required") return "supervised";
  if (mode === "auto-accept-edits" || mode === "auto" || mode === "full-access") {
    return mode;
  }
  return "auto-accept-edits";
}

function mapThreadStatus(status: unknown): ThreadStatus {
  switch (status) {
    case "working":
    case "running":
      return "working";
    case "waiting":
      return "waiting";
    case "awaiting_input":
    case "awaiting-input":
    case "needs_input":
      return "awaiting_input";
    case "rate_limited":
      return "rate_limited";
    case "completed":
    case "settled":
      return "completed";
    case "error":
    case "failed":
      return "error";
    default:
      return "idle";
  }
}

/**
 * Probes a T3-compatible server via `GET /.well-known/t3/environment`
 * without requiring an active WebSocket connection.
 */
export async function probeT3Server(
  config: T3ConnectionConfig,
): Promise<T3ProbeResult> {
  const base = normalizeBaseUrl(config.baseUrl);
  try {
    const headers: Record<string, string> = {};
    if (config.authToken?.trim()) {
      headers.Authorization = `Bearer ${config.authToken.trim()}`;
    }
    const res = await fetch(`${base}/.well-known/t3/environment`, { headers });
    if (!res.ok) {
      return { reachable: false, error: `HTTP ${res.status} ${res.statusText}` };
    }
    const data = (await res.json()) as Record<string, unknown>;
    return {
      reachable: true,
      environmentId: typeof data.environmentId === "string" ? data.environmentId : undefined,
      label: typeof data.label === "string" ? data.label : undefined,
      protocolVersion:
        typeof data.orchestrationProtocolVersion === "number"
          ? data.orchestrationProtocolVersion
          : ORCHESTRATION_PROTOCOL_VERSION,
    };
  } catch (err) {
    return {
      reachable: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

/**
 * Phase 2 live backend adapter speaking `pingdotgg/t3code` Orchestration Protocol v2
 * (HTTP snapshots + Effect RPC JSON framing over `/ws`), preserving full compatibility
 * with the native T3 Code iOS companion app.
 */
export class T3ProtocolAdapter implements AgentBackendAdapter {
  readonly id = "t3-live";
  readonly name = "T3 Protocol v2 (Live)";

  private readonly baseUrl: string;
  private readonly authToken?: string;
  private ws: WebSocket | null = null;
  private wsConnecting: Promise<WebSocket> | null = null;
  private nextRequestId = 1;
  private listeners = new Set<(event: AgentEvent) => void>();
  private pendingUnary = new Map<
    string,
    { resolve: (value: unknown) => void; reject: (err: Error) => void }
  >();
  private subscribedThreads = new Map<string, number>(); // threadId -> lastSequence
  private turnItemTypeById = new Map<string, string>(); // turnItemId -> "reasoning" | "assistant_message" | ...
  private requestThreadMap = new Map<string, string>(); // rpc requestId -> threadId

  constructor(config: T3ConnectionConfig) {
    this.baseUrl = normalizeBaseUrl(config.baseUrl);
    this.authToken = config.authToken?.trim() || undefined;
  }

  private authHeaders(extra?: Record<string, string>): Record<string, string> {
    const headers: Record<string, string> = {
      "x-t3-orchestration-protocol": String(ORCHESTRATION_PROTOCOL_VERSION),
      ...extra,
    };
    if (this.authToken) {
      headers.Authorization = `Bearer ${this.authToken}`;
    }
    return headers;
  }

  private async httpJson<T>(path: string, init?: RequestInit): Promise<T> {
    const res = await fetch(`${this.baseUrl}${path}`, {
      ...init,
      headers: this.authHeaders(
        init?.headers as Record<string, string> | undefined,
      ),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(`T3 HTTP ${res.status} on ${path}${text ? `: ${text}` : ""}`);
    }
    return (await res.json()) as T;
  }

  private async mintWsTicket(): Promise<string | null> {
    try {
      const res = await this.httpJson<{ ticket?: string }>(
        "/api/auth/websocket-ticket/rpc",
        { method: "POST" },
      );
      return typeof res.ticket === "string" ? res.ticket : null;
    } catch {
      return null;
    }
  }

  private async ensureSocket(): Promise<WebSocket> {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      return this.ws;
    }
    if (this.wsConnecting) {
      return this.wsConnecting;
    }

    this.wsConnecting = (async () => {
      const ticket = await this.mintWsTicket();
      const params = new URLSearchParams({
        orchestrationProtocol: String(ORCHESTRATION_PROTOCOL_VERSION),
        clientSurface: "desktop",
      });
      if (ticket) params.set("wsTicket", ticket);

      const wsUrl = `${toWsBaseUrl(this.baseUrl)}/ws?${params.toString()}`;

      return await new Promise<WebSocket>((resolve, reject) => {
        const socket = new WebSocket(wsUrl);

        socket.onopen = () => {
          this.ws = socket;
          this.wsConnecting = null;
          // Re-subscribe any active threads with their last known sequence cursor
          for (const [threadId, lastSeq] of this.subscribedThreads.entries()) {
            this.sendThreadSubscription(socket, threadId, lastSeq);
          }
          resolve(socket);
        };

        socket.onmessage = (ev) => {
          if (typeof ev.data === "string") {
            this.handleWsFrame(ev.data);
          }
        };

        socket.onerror = () => {
          this.wsConnecting = null;
          reject(new Error(`WebSocket connection failed (${wsUrl})`));
        };

        socket.onclose = () => {
          if (this.ws === socket) {
            this.ws = null;
          }
          this.wsConnecting = null;
          for (const pending of this.pendingUnary.values()) {
            pending.reject(new Error("T3 WebSocket closed"));
          }
          this.pendingUnary.clear();
        };
      });
    })();

    return this.wsConnecting;
  }

  private sendRaw(socket: WebSocket, payload: unknown): void {
    if (socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify(payload));
    }
  }

  private async rpcCall<T = unknown>(
    tag: string,
    payload: Record<string, unknown>,
  ): Promise<T> {
    const socket = await this.ensureSocket();
    const id = String(this.nextRequestId++);
    const req: EffectRpcRequest = {
      _tag: "Request",
      id,
      tag,
      payload,
      headers: [],
    };

    return new Promise<T>((resolve, reject) => {
      this.pendingUnary.set(id, {
        resolve: (v) => resolve(v as T),
        reject,
      });
      this.sendRaw(socket, req);
    });
  }

  private sendThreadSubscription(
    socket: WebSocket,
    threadId: string,
    afterSequence?: number,
  ): void {
    const id = String(this.nextRequestId++);
    this.requestThreadMap.set(id, threadId);
    const req: EffectRpcRequest = {
      _tag: "Request",
      id,
      tag: "orchestration.subscribeThread",
      payload: {
        threadId,
        ...(typeof afterSequence === "number" && afterSequence > 0
          ? { afterSequence }
          : {}),
        acceptTextDeltas: true,
      },
      headers: [],
    };
    this.sendRaw(socket, req);
  }

  private emit(event: AgentEvent): void {
    this.listeners.forEach((fn) => fn(event));
  }

  private handleWsFrame(raw: string): void {
    let env: EffectRpcEnvelope;
    try {
      env = JSON.parse(raw) as EffectRpcEnvelope;
    } catch {
      return;
    }

    if (env._tag === "Ping") {
      if (this.ws) this.sendRaw(this.ws, { _tag: "Pong" });
      return;
    }

    const reqId = env.requestId !== undefined ? String(env.requestId) : "";

    if (env._tag === "Exit") {
      const pending = this.pendingUnary.get(reqId);
      if (pending) {
        this.pendingUnary.delete(reqId);
        if (env.exit?._tag === "Success") {
          pending.resolve(env.exit.value);
        } else {
          pending.reject(
            new Error(`T3 RPC failed: ${JSON.stringify(env.exit?.cause ?? "unknown")}`),
          );
        }
      }
      this.requestThreadMap.delete(reqId);
      return;
    }

    if (env._tag === "Chunk" && Array.isArray(env.values)) {
      const threadId = this.requestThreadMap.get(reqId);
      if (threadId) {
        for (const item of env.values) {
          this.translateThreadStreamItem(threadId, item);
        }
      }
      if (this.ws && reqId) {
        this.sendRaw(this.ws, { _tag: "Ack", requestId: reqId });
      }
    }
  }

  private translateThreadStreamItem(threadId: string, rawItem: unknown): void {
    if (!rawItem || typeof rawItem !== "object") return;
    const item = rawItem as Record<string, unknown>;
    const kind = item.kind;
    const seq = typeof item.sequence === "number" ? item.sequence : Date.now();

    if (typeof item.sequence === "number") {
      this.subscribedThreads.set(threadId, item.sequence);
    }

    if (kind === "text-delta") {
      const target = item.target;
      const chunk = typeof item.chunk === "string" ? item.chunk : "";
      const id = typeof item.id === "string" ? item.id : `blk-${seq}`;
      const mirrorId = typeof item.mirrorItemId === "string" ? item.mirrorItemId : id;
      if (!chunk) return;

      if (target === "turn-item" && this.turnItemTypeById.get(id) === "reasoning") {
        this.emit({
          type: "reasoning_delta",
          threadId,
          messageId: mirrorId,
          blockId: id,
          delta: chunk,
          seq,
        });
      } else {
        this.emit({
          type: "text_delta",
          threadId,
          messageId: id,
          blockId: mirrorId,
          delta: chunk,
          seq,
        });
      }
      return;
    }

    if (kind === "event" && item.event && typeof item.event === "object") {
      this.translateDomainEvent(threadId, seq, item.event as Record<string, unknown>);
    }
  }

  private translateDomainEvent(
    threadId: string,
    seq: number,
    ev: Record<string, unknown>,
  ): void {
    const type = ev.type;
    const payload = (ev.payload ?? {}) as Record<string, unknown>;

    if (type === "provider-session.attached") {
      this.emit({
        type: "session_started",
        threadId,
        provider: String(ev.providerInstanceId ?? payload.providerInstanceId ?? "claude"),
        sessionId: String(payload.id ?? `ses-${seq}`),
        seq,
      });
      return;
    }

    if (type === "provider-thread.updated" && payload.contextUsage && typeof payload.contextUsage === "object") {
      const cu = payload.contextUsage as Record<string, unknown>;
      this.emit({
        type: "context_usage",
        threadId,
        usedTokens: Number(cu.usedTokens ?? 0),
        maxTokens: Number(cu.maxTokens ?? 200_000),
        cachedTokens: Number(cu.cachedInputTokens ?? 0),
        seq,
      });
      return;
    }

    if (type === "run.updated") {
      const status = payload.status;
      if (status === "completed") {
        this.emit({ type: "turn_completed", threadId, status: "completed", seq });
      } else if (status === "interrupted" || status === "cancelled") {
        this.emit({ type: "turn_completed", threadId, status: "interrupted", seq });
      } else if (status === "failed") {
        this.emit({
          type: "turn_completed",
          threadId,
          status: "error",
          error: typeof payload.error === "string" ? payload.error : "Run failed",
          seq,
        });
      }
      return;
    }

    if (type === "turn-item.updated") {
      const itemId = String(payload.id ?? `item-${seq}`);
      const itemType = String(payload.type ?? "");
      this.turnItemTypeById.set(itemId, itemType);
      const messageId = String(payload.messageId ?? ev.runId ?? itemId);

      if (itemType === "command_execution") {
        const status = String(payload.status ?? "running");
        if (status === "running" || status === "pending") {
          this.emit({
            type: "tool_call",
            threadId,
            messageId,
            callId: itemId,
            name: "command_execution",
            summary: String(payload.input ?? payload.title ?? "command"),
            status: "running",
            seq,
          });
        } else if (status === "completed" || status === "failed") {
          this.emit({
            type: "tool_result",
            threadId,
            messageId,
            callId: itemId,
            exitCode:
              typeof payload.exitCode === "number"
                ? payload.exitCode
                : payload.outputIndicatesFailure
                  ? 1
                  : 0,
            output: typeof payload.output === "string" ? payload.output : "",
            seq,
          });
        }
      } else if (itemType === "file_change") {
        const changes = Array.isArray(payload.changes)
          ? (payload.changes as Record<string, unknown>[])
          : [];
        const op = String(changes[0]?.operation ?? "modified");
        const kind: FileChange["kind"] =
          op === "create" || op === "created"
            ? "created"
            : op === "delete" || op === "deleted"
              ? "deleted"
              : "modified";
        this.emit({
          type: "file_changed",
          threadId,
          messageId,
          file: {
            id: itemId,
            path: String(payload.fileName ?? changes[0]?.path ?? "unknown"),
            kind,
            additions: Number(payload.additions ?? 0),
            deletions: Number(payload.deletions ?? 0),
            diff: typeof payload.diffStr === "string" ? payload.diffStr : "",
          },
          seq,
        });
      } else if (itemType === "approval_request" || itemType === "user_input_request") {
        const rawOpts = Array.isArray(payload.options)
          ? (payload.options as Record<string, unknown>[])
          : [];
        const approval: ApprovalRequest = {
          requestId: String(payload.requestId ?? itemId),
          kind: itemType === "user_input_request" ? "question" : "approval",
          title: String(payload.prompt ?? payload.title ?? "Action requires confirmation"),
          description: String(payload.reason ?? ""),
          commandPreview: typeof payload.prompt === "string" ? payload.prompt : undefined,
          options:
            rawOpts.length > 0
              ? rawOpts.map((o, i) => ({
                  id: String(o.decision ?? `opt-${i}`),
                  label: String(o.label ?? o.decision ?? "Continue"),
                  description: typeof o.warning === "string" ? o.warning : undefined,
                  variant: i === 0 ? "primary" : "secondary",
                }))
              : [
                  { id: "accept", label: "Approve", variant: "primary" },
                  { id: "decline", label: "Decline", variant: "secondary" },
                ],
          allowCustomInput: itemType === "user_input_request",
          status: "pending",
        };
        this.emit({ type: "approval_requested", threadId, messageId, approval, seq });
      } else if (itemType === "error" && payload.failure && typeof payload.failure === "object") {
        const failure = payload.failure as Record<string, unknown>;
        if (failure.class === "usage_limit") {
          this.emit({
            type: "rate_limited",
            threadId,
            messageId,
            provider: String(ev.providerInstanceId ?? "claude"),
            model: String(payload.model ?? "unknown"),
            resetLabel: String(failure.resetAt ?? "soon"),
            seq,
          });
        } else {
          this.emit({
            type: "turn_completed",
            threadId,
            status: "error",
            error: String(failure.message ?? "Provider error"),
            seq,
          });
        }
      }
    }
  }

  /**
   * Provider list will be hydrated dynamically from the T3 server config
   * once user provider specifications are finalized in the next phase.
   */
  async listHarnesses(): Promise<HarnessCapabilities[]> {
    try {
      const cfg = await this.rpcCall<Record<string, unknown>>("server.getConfig", {});
      const providers = Array.isArray(cfg?.providers)
        ? (cfg.providers as Record<string, unknown>[])
        : [];
      if (providers.length > 0) {
        return providers.map((p) => {
          const id = String(p.id ?? p.instanceId ?? "provider");
          const modelsRaw = Array.isArray(p.models)
            ? (p.models as Record<string, unknown>[])
            : [];
          const models =
            modelsRaw.length > 0
              ? modelsRaw.map((m) => ({
                  id: String(m.id ?? "default"),
                  label: String(m.label ?? m.id ?? "Default"),
                  contextWindow: Number(m.contextWindow ?? 200_000),
                }))
              : [{ id: "default", label: "Default", contextWindow: 200_000 }];
          return {
            id,
            displayName: String(p.displayName ?? p.name ?? id),
            shortName: String(p.shortName ?? p.name ?? id),
            connected: Boolean(p.connected ?? true),
            supportsSteering: true,
            supportsPlan: true,
            supportsWorktrees: true,
            reasoningLevels: ["low", "medium", "high", "xhigh"],
            accessModes: ["supervised", "auto-accept-edits", "auto", "full-access"],
            models,
            defaultModel: models[0].id,
          };
        });
      }
    } catch {
      // Fallback placeholder until server is reachable
    }

    return [
      {
        id: "t3-default",
        displayName: "T3 Server Default",
        shortName: "T3",
        connected: false,
        supportsSteering: true,
        supportsPlan: true,
        supportsWorktrees: true,
        reasoningLevels: ["low", "medium", "high"],
        accessModes: ["supervised", "auto-accept-edits", "auto", "full-access"],
        models: [{ id: "default", label: "Server Default", contextWindow: 200_000 }],
        defaultModel: "default",
      },
    ];
  }

  async listProjects(): Promise<Project[]> {
    const snap = await this.httpJson<{ projects?: Record<string, unknown>[] }>("/api/projects");
    const list = Array.isArray(snap.projects) ? snap.projects : [];
    return list.map((p) => ({
      id: String(p.id ?? p.projectId ?? ""),
      name: String(p.title ?? p.name ?? "Project"),
      path: String(p.workspaceRoot ?? p.path ?? ""),
      gitBranch: String(p.branch ?? "main"),
      hasWorktrees: Boolean(p.hasWorktrees ?? false),
    }));
  }

  async addProject(input: AddProjectInput): Promise<Project> {
    const projectId = `prj_${Date.now()}`;
    await this.httpJson("/api/projects/mutate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "project.create",
        commandId: makeCommandId(),
        projectId,
        title: input.name,
        workspaceRoot: input.path,
      }),
    });
    return {
      id: projectId,
      name: input.name,
      path: input.path,
      gitBranch: input.gitBranch,
      hasWorktrees: Boolean(input.hasWorktrees),
    };
  }

  async listThreads(): Promise<Thread[]> {
    const snap = await this.httpJson<{
      threads?: Record<string, unknown>[];
      archivedThreads?: Record<string, unknown>[];
    }>("/api/orchestration/shell");

    const mapShell = (t: Record<string, unknown>, archived: boolean): Thread => {
      const sel = (t.modelSelection ?? {}) as Record<string, unknown>;
      const provider = String(sel.instanceId ?? t.providerInstanceId ?? "t3-default");
      const model = String(sel.model ?? "default");
      return {
        id: String(t.id ?? ""),
        projectId: String(t.projectId ?? ""),
        title: String(t.title ?? "Untitled thread"),
        pinned: Boolean(t.pinned),
        archived,
        status: mapThreadStatus(t.status),
        branch: typeof t.branch === "string" && t.branch ? t.branch : "main",
        worktreePath: typeof t.worktreePath === "string" ? t.worktreePath : undefined,
        activeProvider: provider,
        activeModel: model,
        reasoningLevel: "medium",
        accessMode: mapRuntimeModeToAccess(t.runtimeMode),
        planMode: t.interactionMode === "plan",
        updatedAt: typeof t.updatedAt === "string" ? t.updatedAt : "Just now",
        contextUsage: { usedTokens: 0, maxTokens: 200_000, cachedTokens: 0 },
        providerSessions: {},
        compactState: {
          goal: String(t.title ?? ""),
          decisions: [],
          touchedFiles: [],
          nextStep: "",
          estimatedTokens: 0,
          updatedAt: "Just now",
        },
        changedFiles: [],
      };
    };

    const active = (snap.threads ?? []).map((t) => mapShell(t, false));
    const archived = (snap.archivedThreads ?? []).map((t) => mapShell(t, true));
    return [...active, ...archived];
  }

  async getThreadMessages(threadId: string): Promise<Message[]> {
    // Subscribe to live WS updates for this thread as soon as it is opened
    this.subscribedThreads.set(threadId, this.subscribedThreads.get(threadId) ?? 0);
    void this.ensureSocket()
      .then((sock) =>
        this.sendThreadSubscription(sock, threadId, this.subscribedThreads.get(threadId)),
      )
      .catch(() => {});

    const data = await this.httpJson<{ messages?: Record<string, unknown>[] }>(
      `/api/orchestration/threads/${encodeURIComponent(threadId)}/transcript`,
    );
    const list = Array.isArray(data.messages) ? data.messages : [];
    return list.map((m, idx) => {
      const id = String(m.id ?? `msg-${idx}`);
      const role = m.role === "user" || m.role === "system" ? m.role : "assistant";
      const text = typeof m.text === "string" ? m.text : "";
      const blocks: MessageBlock[] = text
        ? [{ id: `txt-${id}`, type: "text", content: text }]
        : [];
      return {
        id,
        threadId,
        role,
        model: typeof m.model === "string" ? m.model : undefined,
        createdAt: typeof m.createdAt === "string" ? m.createdAt : "Just now",
        blocks,
      };
    });
  }

  async createThread(input: CreateThreadInput): Promise<Thread> {
    const threadId = `thr_${Date.now()}`;
    await this.rpcCall("orchestration.dispatchCommand", {
      type: "thread.create",
      commandId: makeCommandId(),
      threadId,
      projectId: input.projectId,
      title: input.title ?? "New thread",
      modelSelection: { instanceId: input.provider, model: input.model },
      runtimeMode: "auto-accept-edits",
      interactionMode: "default",
      branch: null,
      worktreePath: null,
    });
    return {
      id: threadId,
      projectId: input.projectId,
      title: input.title ?? "New thread",
      status: "idle",
      branch: "main",
      activeProvider: input.provider,
      activeModel: input.model,
      reasoningLevel: "medium",
      accessMode: "auto-accept-edits",
      planMode: false,
      updatedAt: "Just now",
      contextUsage: { usedTokens: 0, maxTokens: 200_000, cachedTokens: 0 },
      providerSessions: {},
      compactState: {
        goal: input.title ?? "",
        decisions: [],
        touchedFiles: [],
        nextStep: "",
        estimatedTokens: 0,
        updatedAt: "Just now",
      },
      changedFiles: [],
    };
  }

  async sendMessage(
    input: SendMessageInput,
  ): Promise<{ userMessage: Message; assistantMessage: Message }> {
    const messageId = `msg_${Date.now()}`;
    const assistantId = `asst_${Date.now()}`;
    await this.rpcCall("orchestration.dispatchCommand", {
      type: "message.dispatch",
      commandId: makeCommandId(),
      threadId: input.threadId,
      messageId,
      text: input.content,
      attachments: [],
      modelSelection: { instanceId: input.provider, model: input.model },
      dispatchMode: { type: "start_immediately" },
    });
    return {
      userMessage: {
        id: messageId,
        threadId: input.threadId,
        role: "user",
        createdAt: "Just now",
        blocks: [{ id: `txt-${messageId}`, type: "text", content: input.content }],
      },
      assistantMessage: {
        id: assistantId,
        threadId: input.threadId,
        role: "assistant",
        provider: input.provider,
        model: input.model,
        createdAt: "Just now",
        blocks: [],
      },
    };
  }

  async interruptThread(threadId: string): Promise<void> {
    await this.rpcCall("orchestration.dispatchCommand", {
      type: "thread.stop",
      commandId: makeCommandId(),
      threadId,
      reason: "Interrupted by user in ZetaCode",
      stopDelegatedTasks: true,
    });
  }

  async respondToApproval(
    threadId: string,
    requestId: string,
    optionId: string,
  ): Promise<void> {
    await this.rpcCall("orchestration.dispatchCommand", {
      type: "runtime-request.respond",
      commandId: makeCommandId(),
      threadId,
      requestId,
      decision: optionId,
    });
  }

  async switchProvider(
    threadId: string,
    toProvider: ProviderId,
    toModel: string,
  ): Promise<{ mode: "compact" | "delta"; tokensSent: number }> {
    await this.rpcCall("orchestration.dispatchCommand", {
      type: "provider.switch",
      commandId: makeCommandId(),
      threadId,
      modelSelection: { instanceId: toProvider, model: toModel },
    });
    return { mode: "compact", tokensSent: 0 };
  }

  subscribe(listener: (event: AgentEvent) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
}
