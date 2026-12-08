import type { Subprocess } from "bun";
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, isAbsolute, relative, resolve } from "node:path";
import { assemblePrompt } from "../promptAssembler";
import type { CliRunOptions } from "../drivers/cliRunner";
import { getAcpAgent, type AcpAgentConfig } from "./acpAgents";

/** A permission the agent asks for, shown to the user as an approval card. */
export interface AcpPermissionRequest {
  requestId: string;
  title: string;
  description: string;
  options: Array<{ id: string; label: string; kind: string }>;
}

export interface AcpRunOptions extends CliRunOptions {
  /** Resolves with the chosen optionId, or null when the user dismissed it. */
  onPermission: (req: AcpPermissionRequest) => Promise<string | null>;
}

type Json = Record<string, unknown>;

interface Session {
  agentId: string;
  cwd: string;
  proc: Subprocess<"pipe", "pipe", "pipe">;
  sessionId: string | null;
  nextId: number;
  pending: Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>;
  /** Callbacks of the turn in flight; updates outside a turn (e.g. history replay) are ignored. */
  turn: AcpRunOptions | null;
  agentCaps: Json;
  toolNames: Map<string, string>;
  cancelPermissions: Array<() => void>;
}

const TOOL_NAME_BY_KIND: Record<string, string> = {
  read: "Read",
  edit: "Edit",
  delete: "Delete",
  move: "Move",
  search: "Grep",
  execute: "Bash",
  fetch: "WebFetch",
  think: "Think",
};

function textOf(content: unknown): string {
  const c = content as Json | undefined;
  if (!c) return "";
  if (c.type === "text") return String(c.text ?? "");
  if (c.type === "content") return textOf(c.content);
  if (c.type === "resource") return String((c.resource as Json | undefined)?.text ?? "");
  return "";
}

/**
 * Generic driver for any Agent Client Protocol agent (JSON-RPC 2.0 over newline-delimited
 * stdio). One agent process + ACP session per chat, kept alive between turns; after a daemon
 * restart the session is restored with `session/load` when the agent supports it.
 */
export class AcpRunnerManager {
  private sessions = new Map<string, Session>();

  async start(opts: AcpRunOptions): Promise<void> {
    const agentId = opts.provider.slice("acp:".length);
    const agent = getAcpAgent(agentId);
    if (!agent) {
      opts.onComplete("error", `ACP agent "${agentId}" is not configured. Add it in Settings → Providers.`);
      return;
    }
    try {
      const session = await this.ensureSession(opts.threadId, agent, opts);
      session.turn = opts;
      const assembled = assemblePrompt({ cwd: opts.cwd, userPrompt: opts.prompt, planMode: opts.planMode, pendingHandoffPacket: opts.pendingHandoffPacket });
      const result = (await this.request(session, "session/prompt", {
        sessionId: session.sessionId,
        prompt: [{ type: "text", text: assembled.userPrompt }],
      })) as Json;
      session.turn = null;
      const reason = String(result?.stopReason ?? "end_turn");
      if (reason === "cancelled") opts.onComplete("interrupted");
      else if (reason === "refusal") opts.onComplete("error", "The agent refused this request.");
      else opts.onComplete("completed");
    } catch (err) {
      const s = this.sessions.get(opts.threadId);
      if (s) s.turn = null;
      opts.onComplete("error", err instanceof Error ? err.message : String(err));
    }
  }

  interrupt(threadId: string): boolean {
    const s = this.sessions.get(threadId);
    if (!s?.turn || !s.sessionId) return false;
    this.notify(s, "session/cancel", { sessionId: s.sessionId });
    for (const cancel of s.cancelPermissions.splice(0)) cancel();
    return true;
  }

  private async ensureSession(threadId: string, agent: AcpAgentConfig, opts: AcpRunOptions): Promise<Session> {
    const existing = this.sessions.get(threadId);
    if (existing && existing.agentId === agent.id && existing.cwd === opts.cwd && existing.proc.exitCode === null) {
      return existing;
    }
    if (existing) this.dispose(threadId);

    const session = this.spawn(agent, opts.cwd);
    this.sessions.set(threadId, session);
    const init = (await this.request(session, "initialize", {
      protocolVersion: 1,
      clientCapabilities: { fs: { readTextFile: true, writeTextFile: true }, terminal: false },
      clientInfo: { name: "zetacode", title: "ZetaCode", version: "1" },
    })) as Json;
    session.agentCaps = (init?.agentCapabilities as Json) ?? {};

    if (opts.resumeSessionId && session.agentCaps.loadSession) {
      try {
        // History is replayed as session/update while turn === null, so it is not re-rendered.
        await this.request(session, "session/load", { sessionId: opts.resumeSessionId, cwd: opts.cwd, mcpServers: [] });
        session.sessionId = opts.resumeSessionId;
        return session;
      } catch {
        // Fall through to a fresh session.
      }
    }
    session.sessionId = await this.newSession(session, opts.cwd, (init?.authMethods as Json[]) ?? []);
    opts.onSessionId(session.sessionId);
    return session;
  }

  private async newSession(session: Session, cwd: string, authMethods: Json[]): Promise<string> {
    const params: Json = { cwd, mcpServers: [] };
    try {
      const res = (await this.request(session, "session/new", params)) as Json;
      return String(res.sessionId);
    } catch (err) {
      if (!(err instanceof AcpError) || err.code !== -32000) throw err;
      // Not signed in: agent-driven methods (browser OAuth) can run from here; terminal ones can't.
      const agentMethod = authMethods.find((m) => !m.type || m.type === "agent");
      if (!agentMethod) {
        const terminal = authMethods.find((m) => m.type === "terminal");
        const how = terminal ? ` Sign in by running the agent with: ${((terminal.args as string[]) ?? []).join(" ")}` : "";
        throw new Error(`This agent needs you to sign in first.${how}`);
      }
      await this.request(session, "authenticate", { methodId: agentMethod.id });
      const res = (await this.request(session, "session/new", params)) as Json;
      return String(res.sessionId);
    }
  }

  private spawn(agent: AcpAgentConfig, cwd: string): Session {
    const resolved = Bun.which(agent.command, { PATH: process.env.PATH ?? "" }) ?? agent.command;
    // npm shims on Windows are .cmd files that need cmd.exe.
    const cmd = process.platform === "win32" && /\.(cmd|bat)$/i.test(resolved)
      ? ["cmd", "/c", resolved, ...agent.args]
      : [resolved, ...agent.args];
    mkdirSync(cwd, { recursive: true });
    const proc = Bun.spawn(cmd, {
      cwd,
      env: { ...process.env, ...(agent.env ?? {}) },
      stdin: "pipe",
      stdout: "pipe",
      stderr: "pipe",
      windowsHide: true,
    });
    const session: Session = {
      agentId: agent.id, cwd, proc, sessionId: null, nextId: 1, pending: new Map(),
      turn: null, agentCaps: {}, toolNames: new Map(), cancelPermissions: [],
    };
    void this.readLoop(session);
    void proc.exited.then((code) => {
      const err = new Error(`${agent.name} stopped (exit ${code})`);
      for (const p of session.pending.values()) p.reject(err);
      session.pending.clear();
    });
    return session;
  }

  private dispose(threadId: string): void {
    const s = this.sessions.get(threadId);
    this.sessions.delete(threadId);
    try {
      s?.proc.kill();
    } catch {
      // already gone
    }
  }

  private send(s: Session, msg: Json): void {
    s.proc.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", ...msg })}\n`);
    void s.proc.stdin.flush();
  }

  private notify(s: Session, method: string, params: Json): void {
    this.send(s, { method, params });
  }

  private request(s: Session, method: string, params: Json): Promise<unknown> {
    const id = s.nextId++;
    return new Promise((resolvePromise, reject) => {
      s.pending.set(id, { resolve: resolvePromise, reject });
      this.send(s, { id, method, params });
    });
  }

  private async readLoop(s: Session): Promise<void> {
    const reader = s.proc.stdout.getReader();
    const decoder = new TextDecoder();
    let buf = "";
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        let nl = buf.indexOf("\n");
        while (nl >= 0) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (line) this.dispatch(s, line);
          nl = buf.indexOf("\n");
        }
      }
    } catch {
      // stream closed
    }
  }

  private dispatch(s: Session, line: string): void {
    let msg: Json;
    try {
      msg = JSON.parse(line) as Json;
    } catch {
      return; // agents must only write ACP to stdout; ignore stray output
    }
    const id = msg.id as number | string | undefined;
    if (id !== undefined && !msg.method) {
      const p = s.pending.get(Number(id));
      if (!p) return;
      s.pending.delete(Number(id));
      const error = msg.error as Json | undefined;
      if (error) p.reject(new AcpError(Number(error.code), String(error.message ?? "ACP error")));
      else p.resolve(msg.result);
      return;
    }
    const method = String(msg.method ?? "");
    const params = (msg.params as Json) ?? {};
    if (id === undefined) {
      if (method === "session/update") this.onUpdate(s, params.update as Json);
      return;
    }
    void this.onAgentRequest(s, method, params)
      .then((result) => this.send(s, { id, result }))
      .catch((err: unknown) => this.send(s, { id, error: { code: -32603, message: err instanceof Error ? err.message : String(err) } }));
  }

  private onUpdate(s: Session, u: Json | undefined): void {
    const t = s.turn;
    if (!t || !u) return;
    switch (u.sessionUpdate) {
      case "agent_message_chunk":
        t.onTextDelta(textOf(u.content));
        break;
      case "agent_thought_chunk":
        t.onReasoningDelta(textOf(u.content));
        break;
      case "tool_call": {
        const callId = String(u.toolCallId);
        const name = TOOL_NAME_BY_KIND[String(u.kind)] ?? String(u.title ?? "Tool");
        const loc = (u.locations as Json[] | undefined)?.[0];
        s.toolNames.set(callId, name);
        t.onToolCall(callId, name, String(loc?.path ?? u.title ?? name));
        this.onToolProgress(s, t, u);
        break;
      }
      case "tool_call_update":
        this.onToolProgress(s, t, u);
        break;
      case "plan": {
        const entries = (u.entries as Json[] | undefined) ?? [];
        const lines = entries.map((e) => `${e.status === "completed" ? "[x]" : "[ ]"} ${String(e.content ?? "")}`);
        if (lines.length) t.onReasoningDelta(`Plan:\n${lines.join("\n")}\n`);
        break;
      }
      case "usage_update":
        t.onContextUsage(Number(u.used ?? 0), Number(u.size ?? 0));
        break;
      case "available_commands_update": {
        const cmds = ((u.availableCommands as Json[] | undefined) ?? []).map((c) => String(c.name));
        t.onCommandsDiscovered?.(cmds, []);
        break;
      }
      default:
        break;
    }
  }

  private onToolProgress(s: Session, t: AcpRunOptions, u: Json): void {
    const callId = String(u.toolCallId);
    for (const item of (u.content as Json[] | undefined) ?? []) {
      if (item.type === "diff" && typeof item.path === "string") {
        t.onFileChanged(this.displayPath(s, item.path), item.oldText == null ? "created" : "modified");
      }
    }
    if (u.status === "completed" || u.status === "failed") {
      const output = ((u.content as Json[] | undefined) ?? []).map(textOf).filter(Boolean).join("\n");
      t.onToolResult(callId, output, u.status === "failed");
    }
  }

  private displayPath(s: Session, path: string): string {
    const rel = relative(s.cwd, path);
    return rel && !rel.startsWith("..") && !isAbsolute(rel) ? rel.replace(/\\/g, "/") : path;
  }

  private async onAgentRequest(s: Session, method: string, params: Json): Promise<unknown> {
    if (method === "session/request_permission") return this.askPermission(s, params);
    if (method === "fs/read_text_file") {
      const path = String(params.path ?? "");
      if (!isAbsolute(path) || !existsSync(path)) throw new Error(`File not found: ${path}`);
      let lines = readFileSync(path, "utf8").split("\n");
      const start = Math.max(0, Number(params.line ?? 1) - 1);
      lines = lines.slice(start, params.limit ? start + Number(params.limit) : undefined);
      return { content: lines.join("\n") };
    }
    if (method === "fs/write_text_file") {
      const path = resolve(String(params.path ?? ""));
      const rel = relative(s.cwd, path);
      // Writes stay inside the chat's working folder.
      if (rel.startsWith("..") || isAbsolute(rel)) throw new Error(`Refusing to write outside the project: ${path}`);
      const existed = existsSync(path);
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, String(params.content ?? ""), "utf8");
      s.turn?.onFileChanged(rel.replace(/\\/g, "/"), existed ? "modified" : "created");
      return {};
    }
    throw new AcpError(-32601, `Method not supported: ${method}`);
  }

  private async askPermission(s: Session, params: Json): Promise<unknown> {
    const t = s.turn;
    const tool = (params.toolCall as Json) ?? {};
    const options = ((params.options as Json[]) ?? []).map((o) => ({ id: String(o.optionId), label: String(o.name), kind: String(o.kind) }));
    if (!t) return { outcome: { outcome: "cancelled" } };
    const callId = String(tool.toolCallId ?? "");
    const title = String(tool.title ?? s.toolNames.get(callId) ?? "The agent wants to run a tool");
    const choice = await new Promise<string | null>((resolveChoice) => {
      s.cancelPermissions.push(() => resolveChoice(null));
      void t
        .onPermission({ requestId: `acp_${callId || Date.now()}_${Math.random().toString(36).slice(2, 6)}`, title, description: "", options })
        .then(resolveChoice);
    });
    // Unknown answers never count as approval.
    return choice && options.some((o) => o.id === choice)
      ? { outcome: { outcome: "selected", optionId: choice } }
      : { outcome: { outcome: "cancelled" } };
  }
}

class AcpError extends Error {
  constructor(
    readonly code: number,
    message: string,
  ) {
    super(message);
  }
}
