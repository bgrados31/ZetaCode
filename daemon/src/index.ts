import type { ServerWebSocket } from "bun";
import { ZetaDatabase, type DaemonThread } from "./db";
import { CliRunnerManager } from "./drivers/cliRunner";

const PORT = Number(process.env.ZETA_PORT || 3774);
const HOST = process.env.ZETA_HOST || "127.0.0.1";

const db = new ZetaDatabase();
const runner = new CliRunnerManager();
const sockets = new Set<ServerWebSocket<{ afterSeq: number }>>();

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, x-t3-orchestration-protocol",
};

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", ...CORS_HEADERS },
  });
}

function broadcastEvent(threadId: string, event: Record<string, unknown>): void {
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

const server = Bun.serve<{ afterSeq: number }>({
  hostname: HOST,
  port: PORT,

  async fetch(req, srv) {
    const url = new URL(req.url);

    if (req.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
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
        version: "0.1.0",
        orchestrationProtocolVersion: 2,
        port: PORT,
      });
    }

    // Projects CRUD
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
        const cwd = thread?.worktreePath || project?.path || process.cwd();

        const blockId = `blk_${Date.now()}_txt`;
        let accumulated = "";

        runner.start({
          threadId,
          messageId: assistantMessage.id,
          provider,
          model,
          prompt: content,
          cwd,
          profileDir,
          onToolCall: (summary) => {
            broadcastEvent(threadId, {
              type: "tool_call",
              threadId,
              messageId: assistantMessage.id,
              callId: `cli-${Date.now()}`,
              name: "cli_exec",
              summary,
              status: "running",
            });
          },
          onTextDelta: (chunk) => {
            accumulated += chunk;
            broadcastEvent(threadId, {
              type: "text_delta",
              threadId,
              messageId: assistantMessage.id,
              blockId,
              delta: chunk,
            });
          },
          onComplete: (status, error) => {
            if (accumulated) {
              db.saveMessage({
                ...assistantMessage,
                blocks: [{ id: blockId, type: "text", content: accumulated }],
              });
            }
            db.updateThreadStatus(threadId, status === "error" ? "error" : "completed");
            broadcastEvent(threadId, {
              type: "turn_completed",
              threadId,
              status,
              ...(error ? { error } : {}),
            });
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
      db.updateThreadStatus(threadId, "idle");
      broadcastEvent(threadId, {
        type: "turn_completed",
        threadId,
        status: "interrupted",
      });
      return json({ ok: true });
    }

    // Switch provider
    const switchMatch = url.pathname.match(/^\/api\/zeta\/threads\/([^/]+)\/switch-provider$/);
    if (switchMatch && req.method === "POST") {
      const threadId = decodeURIComponent(switchMatch[1]);
      const body = (await req.json()) as Record<string, unknown>;
      const toProvider = String(body.toProvider || "claude-code");
      const toModel = String(body.toModel || "claude-sonnet-4.6");
      db.updateThreadProvider(threadId, toProvider, toModel);
      return json({ mode: "compact", tokensSent: 1850 });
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
