import { mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { ServerWebSocket } from "bun";
import {
  discoverCommandsForProvider,
  invalidateCommandCache,
  normalizeProviderKey,
  resolveSlashCommandExecution,
} from "./commands/discovery";
import { ZetaDatabase, type DaemonThread } from "./db";
import { CliRunnerManager, type CliRunOptions, type DaemonMcpServer } from "./drivers/cliRunner";
import { AcpRunnerManager, type AcpPermissionRequest } from "./acp/acpRunner";
import {
  addAgentFromRegistry,
  addManualAgent,
  fetchAcpRegistry,
  listAcpAgents,
  removeAcpAgent,
} from "./acp/acpAgents";

const PORT = Number(process.env.ZETA_PORT || 3774);
const HOST = process.env.ZETA_HOST || "127.0.0.1";
const SCRATCHPAD_DIR = join(homedir(), ".zetacode", "scratchpad");
try {
  mkdirSync(SCRATCHPAD_DIR, { recursive: true });
} catch {
  // best-effort scratchpad folder creation
}

/**
 * Project-less chats each get their own folder (`~/.zetacode/scratchpad/<thread>`), so two quick
 * chats never overwrite each other's files and agents never run inside the daemon's install dir.
 */
function quickChatDir(threadId: string): string {
  const safe = threadId.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 80) || "default";
  const dir = join(SCRATCHPAD_DIR, safe);
  try {
    mkdirSync(dir, { recursive: true });
    return dir;
  } catch {
    return SCRATCHPAD_DIR;
  }
}

const db = new ZetaDatabase();
const runner = new CliRunnerManager();
const acpRunner = new AcpRunnerManager();
const sockets = new Set<ServerWebSocket<{ afterSeq: number }>>();

/** Pending blocking user-question / approval gates keyed by `requestId`. */
const pendingApprovals = new Map<
  string,
  { threadId: string; resolve: (choice: { optionId: string }) => void }
>();

/** Shows an ACP permission request as an approval card and waits for the user's choice. */
function askAcpPermission(threadId: string, req: AcpPermissionRequest): Promise<string | null> {
  db.updateThreadStatus(threadId, "awaiting_input");
  broadcastEvent(threadId, {
    type: "approval_requested",
    threadId,
    approval: {
      requestId: req.requestId,
      kind: "approval",
      title: req.title,
      description: req.description,
      status: "pending",
      options: req.options.map((o) => ({
        id: o.id,
        label: o.label,
        variant: o.kind.startsWith("reject") ? "danger" : o.kind === "allow_once" ? "primary" : "secondary",
      })),
    },
  });
  return new Promise((resolveChoice) => {
    pendingApprovals.set(req.requestId, { threadId, resolve: (c) => resolveChoice(c.optionId || null) });
  });
}

const TRUSTED_ORIGIN_RE =
  /^(https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?|tauri:\/\/localhost|https?:\/\/tauri\.localhost(:\d+)?)$/i;

function isAllowedOrigin(origin: string | null): boolean {
  if (!origin) return true; // Local CLI / non-browser clients (no Origin header)
  return TRUSTED_ORIGIN_RE.test(origin);
}

function buildCorsHeaders(origin: string | null): Record<string, string> {
  const allowOrigin =
    origin && TRUSTED_ORIGIN_RE.test(origin) ? origin : "http://localhost:1420";
  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization, x-t3-orchestration-protocol",
    Vary: "Origin",
  };
}

let activeRequestOrigin: string | null = null;

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json",
      ...buildCorsHeaders(activeRequestOrigin),
    },
  });
}

interface DaemonDeltaEntry {
  type: "text_delta" | "reasoning_delta";
  threadId: string;
  messageId: string;
  blockId: string;
  delta: string;
}

const daemonDeltaBuffer = new Map<string, DaemonDeltaEntry>();
let daemonDeltaTimer: ReturnType<typeof setTimeout> | null = null;

function broadcastImmediate(threadId: string, event: Record<string, unknown>): void {
  const seq = db.appendEvent(threadId, String(event.type ?? "event"), event);
  const packet = JSON.stringify({ ...event, seq });
  for (const ws of sockets) {
    try {
      ws.send(packet);
    } catch {
      sockets.delete(ws);
    }
  }
}

function flushDaemonDeltas(onlyThreadId?: string): void {
  if (!onlyThreadId && daemonDeltaTimer !== null) {
    clearTimeout(daemonDeltaTimer);
    daemonDeltaTimer = null;
  }
  if (daemonDeltaBuffer.size === 0) return;

  for (const [key, entry] of Array.from(daemonDeltaBuffer.entries())) {
    if (onlyThreadId && entry.threadId !== onlyThreadId) continue;
    daemonDeltaBuffer.delete(key);
    broadcastImmediate(entry.threadId, {
      type: entry.type,
      threadId: entry.threadId,
      messageId: entry.messageId,
      blockId: entry.blockId,
      delta: entry.delta,
    });
  }
}

/**
 * Coalesces rapid `text_delta` / `reasoning_delta` chunks over a 35ms window to avoid
 * synchronous per-token SQLite write storms on long runs, while flushing immediately
 * before any structural event to guarantee strict event ordering.
 */
function broadcastEvent(threadId: string, event: Record<string, unknown>): void {
  const evType = event.type;
  if (
    (evType === "text_delta" || evType === "reasoning_delta") &&
    typeof event.messageId === "string" &&
    typeof event.blockId === "string" &&
    typeof event.delta === "string"
  ) {
    const key = `${evType}:${threadId}:${event.messageId}:${event.blockId}`;
    const existing = daemonDeltaBuffer.get(key);
    if (existing) {
      existing.delta += event.delta;
    } else {
      daemonDeltaBuffer.set(key, {
        type: evType,
        threadId,
        messageId: event.messageId,
        blockId: event.blockId,
        delta: event.delta,
      });
    }
    if (daemonDeltaTimer === null) {
      daemonDeltaTimer = setTimeout(() => {
        daemonDeltaTimer = null;
        flushDaemonDeltas();
      }, 35);
    }
    return;
  }

  flushDaemonDeltas(threadId);
  broadcastImmediate(threadId, event);
}

function buildDaemonHandoffPacket(threadId: string, toProvider: string): {
  mode: "compact" | "delta";
  tokensSent: number;
  packet: string;
  state: Record<string, unknown>;
} {
  const existingSession = db.getProviderSession(threadId, toProvider);
  const mode: "compact" | "delta" = existingSession ? "delta" : "compact";
  const msgs = db.getThreadMessages(threadId);
  const recent = msgs.slice(-6).map((m) => {
    const text = (m.blocks as Array<Record<string, unknown>>)
      .filter((b) => b.type === "text" && typeof b.content === "string")
      .map((b) => String(b.content).slice(0, 320))
      .join(" ");
    return `- [${m.role}${m.provider ? `/${m.provider}` : ""}]: ${text}`;
  });

  const packet = [
    mode === "delta"
      ? `[ZetaCode Delta Resume → ${toProvider}] Recent turns since your last run:`
      : `[ZetaCode Compact Handoff → ${toProvider}] Continue seamlessly from this thread summary:`,
    ...recent,
  ].join("\n");

  const tokensSent = Math.max(80, Math.round(packet.length / 4));
  const state = {
    goal: msgs[0]
      ? String(
          ((msgs[0].blocks as Array<Record<string, unknown>>)[0]?.content as string) ??
            "Continue thread",
        ).slice(0, 120)
      : "Continue thread",
    decisions: recent.slice(-3),
    touchedFiles: [],
    nextStep: "Respond to the user's next prompt.",
    estimatedTokens: tokensSent,
    updatedAt: new Date().toISOString(),
  };

  return { mode, tokensSent, packet, state };
}

const server = Bun.serve<{ afterSeq: number }>({
  hostname: HOST,
  port: PORT,

  async fetch(req, srv) {
    const origin = req.headers.get("origin");
    activeRequestOrigin = origin;

    // Block cross-origin browser requests & Cross-Site WebSocket Hijacking (CSWSH)
    if (!isAllowedOrigin(origin)) {
      return new Response(JSON.stringify({ error: "Forbidden origin" }), {
        status: 403,
        headers: { "Content-Type": "application/json" },
      });
    }

    const url = new URL(req.url);

    if (req.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: buildCorsHeaders(origin),
      });
    }

    // WebSocket upgrade for live resumable event stream
    if (url.pathname === "/ws/zeta") {
      const afterSeq = Number(url.searchParams.get("afterSeq") || 0);
      if (srv.upgrade(req, { data: { afterSeq } })) {
        return undefined;
      }
      return json({ error: "WebSocket upgrade failed" }, 400);
    }

    // Health & environment probe (compatible with T3 well-known discovery)
    if (
      req.method === "GET" &&
      (url.pathname === "/api/zeta/health" || url.pathname === "/.well-known/t3/environment")
    ) {
      return json({
        ok: true,
        service: "ZetaDaemon",
        version: "0.8.4",
        orchestrationProtocolVersion: 2,
        port: PORT,
      });
    }

    // Auto-discovered slash commands for the active provider & workspace
    if (url.pathname === "/api/zeta/commands" && req.method === "GET") {
      const provider = url.searchParams.get("provider") || "claude-code";
      const cwd = url.searchParams.get("cwd") || undefined;
      const providerKey = normalizeProviderKey(provider);
      const live = db.getProviderCommands(providerKey);
      const commands = discoverCommandsForProvider(
        providerKey,
        cwd,
        live.commands,
        live.skills,
      ).map(({ template: _template, ...pub }) => pub);
      return json({ provider: providerKey, commands });
    }

    if (url.pathname === "/api/zeta/commands/reload" && req.method === "POST") {
      invalidateCommandCache();
      return json({ ok: true });
    }

    // Projects CRUD
    // ACP: official registry + the agents this user added
    if (url.pathname === "/api/zeta/acp/registry" && req.method === "GET") {
      try {
        return json({ agents: await fetchAcpRegistry() });
      } catch (err) {
        return json({ error: err instanceof Error ? err.message : String(err) }, 502);
      }
    }
    if (url.pathname === "/api/zeta/acp/agents" && req.method === "GET") {
      return json({ agents: listAcpAgents() });
    }
    if (url.pathname === "/api/zeta/acp/agents" && req.method === "POST") {
      const body = (await req.json()) as Record<string, unknown>;
      try {
        const agent = body.registryId
          ? await addAgentFromRegistry(String(body.registryId))
          : addManualAgent({
              name: String(body.name ?? ""),
              command: String(body.command ?? ""),
              args: Array.isArray(body.args) ? body.args.map(String) : [],
            });
        return json({ agent }, 201);
      } catch (err) {
        return json({ error: err instanceof Error ? err.message : String(err) }, 400);
      }
    }
    const acpDel = url.pathname.match(/^\/api\/zeta\/acp\/agents\/([^/]+)$/);
    if (acpDel && req.method === "DELETE") {
      removeAcpAgent(decodeURIComponent(acpDel[1]));
      return json({ ok: true });
    }

    if (url.pathname === "/api/zeta/projects" && req.method === "GET") {
      return json({ projects: db.listProjects() });
    }
    if (url.pathname === "/api/zeta/projects" && req.method === "POST") {
      const body = (await req.json()) as Record<string, unknown>;
      const project = db.upsertProject({
        id: String(body.id || `prj_${Date.now()}`),
        name: String(body.name || "Project"),
        path: String(body.path || process.cwd()),
        gitBranch: String(body.gitBranch || "main"),
        hasWorktrees: Boolean(body.hasWorktrees),
      });
      return json({ project }, 201);
    }

    // Threads CRUD
    if (url.pathname === "/api/zeta/threads" && req.method === "GET") {
      return json({ threads: db.listThreads() });
    }
    if (url.pathname === "/api/zeta/threads" && req.method === "POST") {
      const body = (await req.json()) as Record<string, unknown>;
      const thread: DaemonThread = {
        id: String(body.id || `thr_${Date.now()}`),
        projectId: String(body.projectId || ""),
        title: String(body.title || "New thread"),
        status: "idle",
        branch: String(body.branch || "main"),
        worktreePath: typeof body.worktreePath === "string" ? body.worktreePath : null,
        activeProvider: String(body.provider || "claude-code"),
        activeModel: String(body.model || "claude-sonnet-4.6"),
        activeAccountId: typeof body.accountId === "string" ? body.accountId : null,
        reasoningLevel: String(body.reasoningLevel || "medium"),
        accessMode: String(body.accessMode || "auto-accept-edits"),
        planMode: Boolean(body.planMode),
        archived: false,
        pinned: false,
        updatedAt: new Date().toISOString(),
      };
      db.createThread(thread);
      return json({ thread }, 201);
    }

    // Blocking interactive question bridge called by `zeta_ask_user` MCP tool
    const questionMatch = url.pathname.match(/^\/api\/threads\/([^/]+)\/question$/);
    if (questionMatch && req.method === "POST") {
      const threadId = decodeURIComponent(questionMatch[1]);
      const body = (await req.json()) as Record<string, unknown>;
      const requestId = `q_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const rawOptions = Array.isArray(body.options) ? body.options.map(String) : ["Continue"];
      const options = rawOptions.map((label, i) => ({
        id: label,
        label,
        variant: i === 0 ? "primary" : "secondary",
      }));

      db.updateThreadStatus(threadId, "awaiting_input");
      broadcastEvent(threadId, {
        type: "approval_requested",
        threadId,
        approval: {
          requestId,
          kind: "question",
          title: String(body.title || "Agent Question"),
          description: String(body.description || ""),
          status: "pending",
          allowCustomInput: true,
          options,
        },
      });

      const choice = await new Promise<{ optionId: string }>((resolve) => {
        pendingApprovals.set(requestId, { threadId, resolve });
      });
      return json({ selected: choice.optionId });
    }

    // Resolve pending approval / question from UI
    const approvalMatch = url.pathname.match(/^\/api\/zeta\/threads\/([^/]+)\/approval$/);
    if (approvalMatch && req.method === "POST") {
      const threadId = decodeURIComponent(approvalMatch[1]);
      const body = (await req.json()) as Record<string, unknown>;
      const requestId = String(body.requestId || "");
      const optionId = String(body.optionId || "");
      const pending = pendingApprovals.get(requestId);
      if (pending) {
        pendingApprovals.delete(requestId);
        pending.resolve({ optionId });
      }
      db.updateThreadStatus(threadId, "working");
      return json({ ok: true, resolved: Boolean(pending) });
    }

    // Thread messages
    const msgMatch = url.pathname.match(/^\/api\/zeta\/threads\/([^/]+)\/messages$/);
    if (msgMatch) {
      const threadId = decodeURIComponent(msgMatch[1]);
      if (req.method === "GET") {
        return json({ messages: db.getThreadMessages(threadId) });
      }
      if (req.method === "POST") {
        const body = (await req.json()) as Record<string, unknown>;
        const content = String(body.content || "").trim();
        const provider = String(body.provider || "claude-code");
        const model = String(body.model || "claude-sonnet-4.6");
        const profileDir = typeof body.profileDir === "string" ? body.profileDir : undefined;
        const planMode = Boolean(body.planMode);
        const onlyZetaMcp = Boolean(body.onlyZetaMcp);
        const mcpServers = Array.isArray(body.mcpServers)
          ? (body.mcpServers as DaemonMcpServer[])
          : [];

        const now = new Date().toISOString();
        const userMessage = {
          id: `msg_${Date.now()}_u`,
          threadId,
          role: "user",
          blocks: [{ id: `blk_${Date.now()}_u`, type: "text", content }],
          createdAt: now,
        };
        const assistantMessage = {
          id: `msg_${Date.now()}_a`,
          threadId,
          role: "assistant",
          provider,
          model,
          blocks: [] as unknown[],
          createdAt: now,
        };

        db.saveMessage(userMessage);
        db.saveMessage(assistantMessage);
        db.updateThreadStatus(threadId, "working");

        const projects = db.listProjects();
        const thread = db.listThreads().find((t) => t.id === threadId);
        const project = projects.find((p) => p.id === thread?.projectId);
        const cwd = thread?.worktreePath || project?.path || quickChatDir(threadId);

        const resumeSessionId = db.getProviderSession(threadId, provider);
        const pendingHandoffPacket = db.consumePendingHandoffPacket(threadId);
        const providerKey = normalizeProviderKey(provider);
        const liveCmds = db.getProviderCommands(providerKey);
        const resolvedSlash = resolveSlashCommandExecution(
          content,
          providerKey,
          cwd,
          liveCmds.commands,
          liveCmds.skills,
        );

        // The transcript is chronological: text that resumes after a tool call starts a new
        // block, so the UI can render "text → tools → text" like the agent actually worked.
        // `ordered` mirrors what the UI builds live and is what gets persisted for reloads.
        const turnStamp = Date.now();
        let segment = 0;
        let textBlockId = `blk_${turnStamp}_txt_0`;
        let reasoningBlockId = `blk_${turnStamp}_rsn_0`;
        let textBreakPending = false;
        let reasoningBreakPending = false;
        const ordered: Array<Record<string, unknown>> = [];
        const appendToBlock = (id: string, type: "text" | "reasoning", delta: string) => {
          const last = ordered[ordered.length - 1];
          if (last && last.id === id) last.content = String(last.content ?? "") + delta;
          else ordered.push({ id, type, content: delta });
        };
        const breakSegments = () => {
          textBreakPending = true;
          reasoningBreakPending = true;
        };

        // `acp:<id>` providers speak the Agent Client Protocol; everything else is a CLI driver.
        const startRun = (o: CliRunOptions) =>
          provider.startsWith("acp:")
            ? void acpRunner.start({ ...o, onPermission: (r) => askAcpPermission(threadId, r) })
            : runner.start(o);
        startRun({
          threadId,
          messageId: assistantMessage.id,
          provider,
          model,
          prompt: resolvedSlash.effectivePrompt,
          commandFlag: resolvedSlash.commandFlag,
          cwd,
          daemonPort: PORT,
          profileDir,
          resumeSessionId,
          planMode,
          pendingHandoffPacket,
          mcpServers,
          onlyZetaMcp,
          onSessionId: (sid) => {
            db.saveProviderSession(threadId, provider, sid);
          },
          onCommandsDiscovered: (commands, skills) => {
            db.saveProviderCommands(providerKey, commands, skills);
            const merged = discoverCommandsForProvider(
              providerKey,
              cwd,
              commands,
              skills,
            ).map(({ template: _template, ...pub }) => pub);
            broadcastEvent(threadId, {
              type: "commands_discovered",
              threadId,
              provider: providerKey,
              commands: merged,
            });
          },
          onReasoningDelta: (delta) => {
            if (reasoningBreakPending) {
              reasoningBreakPending = false;
              segment += 1;
              reasoningBlockId = `blk_${turnStamp}_rsn_${segment}`;
            }
            appendToBlock(reasoningBlockId, "reasoning", delta);
            broadcastEvent(threadId, {
              type: "reasoning_delta",
              threadId,
              messageId: assistantMessage.id,
              blockId: reasoningBlockId,
              delta,
            });
          },
          onToolCall: (callId, name, summary, meta) => {
            // Calls made inside a subagent don't interrupt the main agent's prose
            if (!meta?.parentCallId) breakSegments();
            ordered.push({
              id: `tool-${callId}`,
              type: "tool",
              callId,
              name,
              summary,
              status: "running",
              ...(meta?.parentCallId ? { parentCallId: meta.parentCallId } : {}),
              ...(meta?.subagent ? { subagent: meta.subagent } : {}),
            });
            broadcastEvent(threadId, {
              type: "tool_call",
              threadId,
              messageId: assistantMessage.id,
              callId,
              name,
              summary,
              status: "running",
              parentCallId: meta?.parentCallId,
              subagent: meta?.subagent,
            });
          },
          onToolResult: (callId, output, isError) => {
            const tool = ordered.find((b) => b.type === "tool" && b.callId === callId);
            if (tool) {
              tool.status = isError ? "error" : "success";
              tool.exitCode = isError ? 1 : 0;
              tool.output = output;
            }
            broadcastEvent(threadId, {
              type: "tool_result",
              threadId,
              messageId: assistantMessage.id,
              callId,
              output,
              status: isError ? "error" : "done",
              exitCode: isError ? 1 : 0,
            });
          },
          onFileChanged: (path, kind) => {
            breakSegments();
            const file = {
              id: `fc_${Date.now()}_${path}`,
              path,
              kind,
              additions: 0,
              deletions: 0,
              diff: "",
            };
            ordered.push({ id: `file-${file.id}`, type: "file_change", file });
            broadcastEvent(threadId, {
              type: "file_changed",
              threadId,
              messageId: assistantMessage.id,
              file,
            });
          },
          onContextUsage: (usedTokens, maxTokens, cachedTokens) => {
            broadcastEvent(threadId, {
              type: "context_usage",
              threadId,
              usedTokens,
              maxTokens,
              cachedTokens: cachedTokens ?? 0,
            });
          },
          onQuestionRequested: (q) => {
            db.updateThreadStatus(threadId, "awaiting_input");
            broadcastEvent(threadId, {
              type: "approval_requested",
              threadId,
              approval: {
                requestId: q.requestId,
                kind: "question",
                title: q.title,
                description: q.description,
                status: "pending",
                allowCustomInput: true,
                options: q.options.map((o, i) => ({
                  id: o.id,
                  label: o.label,
                  variant: i === 0 ? "primary" : "secondary",
                })),
              },
            });
          },
          onTextDelta: (chunk) => {
            if (textBreakPending) {
              textBreakPending = false;
              segment += 1;
              textBlockId = `blk_${turnStamp}_txt_${segment}`;
            }
            appendToBlock(textBlockId, "text", chunk);
            broadcastEvent(threadId, {
              type: "text_delta",
              threadId,
              messageId: assistantMessage.id,
              blockId: textBlockId,
              delta: chunk,
            });
          },
          onComplete: (status, error) => {
            // Persist the whole chronological transcript (text, reasoning, tools, files) so a
            // reload shows exactly what the agent did, not just its final prose.
            const finalBlocks = ordered.map((b) =>
              b.type === "tool" && b.status === "running"
                ? { ...b, status: status === "error" ? "error" : "success" }
                : b,
            );
            if (status === "error" && error) {
              finalBlocks.push({
                id: `err-${Date.now()}`,
                type: "error",
                message: error,
                provider,
              });
              broadcastEvent(threadId, {
                type: "error",
                threadId,
                message: error,
              });
            }
            if (finalBlocks.length > 0) {
              db.saveMessage({ ...assistantMessage, blocks: finalBlocks });
            }
            db.updateThreadStatus(threadId, status === "error" ? "error" : "completed");
            broadcastEvent(threadId, {
              type: "turn_completed",
              threadId,
              status,
              ...(error ? { error } : {}),
            });
            db.pruneOldEvents(2000);
          },
        });

        return json({ userMessage, assistantMessage }, 201);
      }
    }

    // Interrupt thread
    const intMatch = url.pathname.match(/^\/api\/zeta\/threads\/([^/]+)\/interrupt$/);
    if (intMatch && req.method === "POST") {
      const threadId = decodeURIComponent(intMatch[1]);
      runner.interrupt(threadId);
      acpRunner.interrupt(threadId);
      db.updateThreadStatus(threadId, "idle");
      broadcastEvent(threadId, {
        type: "turn_completed",
        threadId,
        status: "interrupted",
      });
      return json({ ok: true });
    }

    // Switch provider with real persisted compact/delta handoff packet
    const switchMatch = url.pathname.match(/^\/api\/zeta\/threads\/([^/]+)\/switch-provider$/);
    if (switchMatch && req.method === "POST") {
      const threadId = decodeURIComponent(switchMatch[1]);
      const body = (await req.json()) as Record<string, unknown>;
      const toProvider = String(body.toProvider || "claude-code");
      const toModel = String(body.toModel || "claude-sonnet-4.6");
      const existingThread = db.listThreads().find((t) => t.id === threadId);
      const fromProvider = existingThread?.activeProvider ?? "claude-code";

      const handoff = buildDaemonHandoffPacket(threadId, toProvider);
      if (fromProvider === toProvider) {
        // Explicit same-provider compaction: clear the old bloated CLI session so the next
        // turn starts fresh seeded with the compact summary packet.
        db.clearProviderSession(threadId, toProvider);
      }
      db.saveCompactHandoff(threadId, handoff.state, handoff.packet);
      db.updateThreadProvider(threadId, toProvider, toModel);

      broadcastEvent(threadId, {
        type: "handoff_completed",
        threadId,
        fromProvider,
        toProvider,
        mode: handoff.mode,
        tokensSent: handoff.tokensSent,
        compactState: handoff.state,
      });

      return json({ mode: handoff.mode, tokensSent: handoff.tokensSent });
    }

    return json({ error: "Not found" }, 404);
  },

  websocket: {
    open(ws) {
      sockets.add(ws);
      const afterSeq = ws.data?.afterSeq ?? 0;
      if (afterSeq > 0) {
        const missed = db.getEventsSince(afterSeq);
        for (const row of missed) {
          ws.send(
            JSON.stringify({
              ...(JSON.parse(row.payloadJson) as Record<string, unknown>),
              seq: row.seq,
            }),
          );
        }
      }
    },
    message() {
      // Reserved for future client -> daemon WS control frames
    },
    close(ws) {
      sockets.delete(ws);
    },
  },
});

console.log(`[ZetaDaemon] listening on http://${server.hostname}:${server.port}`);
