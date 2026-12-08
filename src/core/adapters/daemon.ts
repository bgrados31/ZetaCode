import type {
  AcpAgent,
  AcpAgentsApi,
  AcpRegistryEntry,
  AddProjectInput,
  AgentBackendAdapter,
  AgentEvent,
  CreateThreadInput,
  HarnessCapabilities,
  Message,
  Project,
  ProviderId,
  SendMessageInput,
  SlashCommandDef,
  Thread,
  ThreadStatus,
} from "../contracts/types";
import { useProvidersStore } from "../store/useProvidersStore";
import { useSettingsStore } from "../store/useSettingsStore";
import { acpHarness, BUILTIN_HARNESSES } from "../harnesses";

function normalizeBase(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, "");
  if (!trimmed) return "http://127.0.0.1:3774";
  return /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
}

/**
 * Adapter speaking directly to our local detached `ZetaDaemon` (`daemon/src/index.ts`)
 * backed by SQLite + resumable `seq`-based WebSocket event journal.
 */
export class ZetaDaemonAdapter implements AgentBackendAdapter {
  readonly id = "zeta-daemon";
  readonly name = "ZetaDaemon (Local SQLite)";

  private readonly baseUrl: string;
  private ws: WebSocket | null = null;
  private lastSeq = 0;
  private listeners = new Set<(event: AgentEvent) => void>();

  constructor(baseUrl = "http://127.0.0.1:3774") {
    this.baseUrl = normalizeBase(baseUrl);
  }

  private async http<T>(path: string, init?: RequestInit): Promise<T> {
    const res = await fetch(`${this.baseUrl}${path}`, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        ...(init?.headers as Record<string, string> | undefined),
      },
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as { error?: string } | null;
      throw new Error(body?.error ?? `ZetaDaemon HTTP ${res.status} on ${path}`);
    }
    return (await res.json()) as T;
  }

  private ensureSocket(): void {
    if (this.ws && this.ws.readyState <= WebSocket.OPEN) return;
    const wsUrl = `${this.baseUrl.replace(/^http/i, "ws")}/ws/zeta?afterSeq=${this.lastSeq}`;
    const socket = new WebSocket(wsUrl);
    this.ws = socket;

    socket.onmessage = (ev) => {
      if (typeof ev.data !== "string") return;
      try {
        const parsed = JSON.parse(ev.data) as AgentEvent & { seq?: number };
        if (typeof parsed.seq === "number" && parsed.seq > this.lastSeq) {
          this.lastSeq = parsed.seq;
        }
        this.listeners.forEach((fn) => fn(parsed));
      } catch {
        // Ignore malformed frame
      }
    };

    socket.onclose = () => {
      if (this.ws === socket) this.ws = null;
    };
  }

  async listHarnesses(): Promise<HarnessCapabilities[]> {
    // Verify daemon health first, then serve the built-in catalogue plus the user's ACP agents
    await this.http("/api/zeta/health");
    this.ensureSocket();
    const acpAgents = await this.acp.listAgents().catch(() => []);
    return [...structuredClone([...BUILTIN_HARNESSES]), ...acpAgents.map(acpHarness)];
  }

  readonly acp: AcpAgentsApi = {
    listRegistry: async () => (await this.http<{ agents: AcpRegistryEntry[] }>("/api/zeta/acp/registry")).agents,
    listAgents: async () => (await this.http<{ agents: AcpAgent[] }>("/api/zeta/acp/agents")).agents,
    addFromRegistry: async (registryId) =>
      (await this.http<{ agent: AcpAgent }>("/api/zeta/acp/agents", { method: "POST", body: JSON.stringify({ registryId }) })).agent,
    addManual: async (input) =>
      (await this.http<{ agent: AcpAgent }>("/api/zeta/acp/agents", { method: "POST", body: JSON.stringify(input) })).agent,
    remove: async (id) => {
      await this.http(`/api/zeta/acp/agents/${encodeURIComponent(id)}`, { method: "DELETE" });
    },
  };

  async listCommands(
    providerId: ProviderId,
    projectPath?: string,
  ): Promise<SlashCommandDef[]> {
    const params = new URLSearchParams({ provider: providerId });
    if (projectPath) params.set("cwd", projectPath);
    const res = await this.http<{ commands?: SlashCommandDef[] }>(
      `/api/zeta/commands?${params.toString()}`,
    );
    return res.commands ?? [];
  }

  async listProjects(): Promise<Project[]> {
    const res = await this.http<{ projects: Project[] }>("/api/zeta/projects");
    return res.projects ?? [];
  }

  async addProject(input: AddProjectInput): Promise<Project> {
    const res = await this.http<{ project: Project }>("/api/zeta/projects", {
      method: "POST",
      body: JSON.stringify(input),
    });
    return res.project;
  }

  async listThreads(): Promise<Thread[]> {
    const res = await this.http<{ threads: Record<string, unknown>[] }>("/api/zeta/threads");
    return (res.threads ?? []).map((t) => ({
      id: String(t.id),
      projectId: String(t.projectId),
      title: String(t.title),
      status: (t.status as ThreadStatus) ?? "idle",
      branch: String(t.branch ?? "main"),
      worktreePath: typeof t.worktreePath === "string" ? t.worktreePath : undefined,
      activeProvider: String(t.activeProvider ?? "claude-code"),
      activeModel: String(t.activeModel ?? "claude-sonnet-4.6"),
      activeAccountId: typeof t.activeAccountId === "string" ? t.activeAccountId : undefined,
      reasoningLevel: String(t.reasoningLevel ?? "medium"),
      accessMode: (t.accessMode as Thread["accessMode"]) ?? "auto-accept-edits",
      planMode: Boolean(t.planMode),
      archived: Boolean(t.archived),
      pinned: Boolean(t.pinned),
      updatedAt: String(t.updatedAt ?? "Just now"),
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
    }));
  }

  async getThreadMessages(threadId: string): Promise<Message[]> {
    const res = await this.http<{ messages: Message[] }>(
      `/api/zeta/threads/${encodeURIComponent(threadId)}/messages`,
    );
    return res.messages ?? [];
  }

  async createThread(input: CreateThreadInput): Promise<Thread> {
    const res = await this.http<{ thread: Record<string, unknown> }>("/api/zeta/threads", {
      method: "POST",
      body: JSON.stringify(input),
    });
    const t = res.thread;
    return {
      id: String(t.id),
      projectId: String(t.projectId),
      title: String(t.title),
      status: "idle",
      branch: String(t.branch ?? "main"),
      activeProvider: String(t.activeProvider ?? input.provider),
      activeModel: String(t.activeModel ?? input.model),
      reasoningLevel: "medium",
      accessMode: "auto-accept-edits",
      planMode: false,
      updatedAt: "Just now",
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
  }

  async sendMessage(
    input: SendMessageInput,
  ): Promise<{ userMessage: Message; assistantMessage: Message }> {
    this.ensureSocket();
    const enabledMcp = useSettingsStore
      .getState()
      .mcpServers.filter((m) => m.enabled)
      .map((m) => ({ name: m.name, transport: m.transport, target: m.target }));
    const providerState = useProvidersStore.getState();
    const runtime = providerState.runtimes[input.provider];
    const accounts = providerState.accountsByProvider[input.provider] ?? [];
    const activeAcc = accounts.find((a) => a.isDefault) ?? accounts[0];

    return this.http<{ userMessage: Message; assistantMessage: Message }>(
      `/api/zeta/threads/${encodeURIComponent(input.threadId)}/messages`,
      {
        method: "POST",
        body: JSON.stringify({
          ...input,
          mcpServers: enabledMcp,
          onlyZetaMcp: runtime?.onlyZetaMcp ?? true,
          profileDir: activeAcc?.profileDir,
        }),
      },
    );
  }

  async interruptThread(threadId: string): Promise<void> {
    await this.http(`/api/zeta/threads/${encodeURIComponent(threadId)}/interrupt`, {
      method: "POST",
    });
  }

  async respondToApproval(
    threadId: string,
    requestId: string,
    optionId: string,
  ): Promise<void> {
    await this.http(`/api/zeta/threads/${encodeURIComponent(threadId)}/approval`, {
      method: "POST",
      body: JSON.stringify({ requestId, optionId }),
    });
  }

  async switchProvider(
    threadId: string,
    toProvider: ProviderId,
    toModel: string,
  ): Promise<{ mode: "compact" | "delta"; tokensSent: number }> {
    return this.http<{ mode: "compact" | "delta"; tokensSent: number }>(
      `/api/zeta/threads/${encodeURIComponent(threadId)}/switch-provider`,
      {
        method: "POST",
        body: JSON.stringify({ toProvider, toModel }),
      },
    );
  }

  subscribe(listener: (event: AgentEvent) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
}
