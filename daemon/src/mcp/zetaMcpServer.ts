#!/usr/bin/env bun
/**
 * Built-in ZetaCode Local MCP Server (`zeta`):
 * Exposes 3 lightweight meta-tools to ANY wrapped CLI (Claude, Codex, OpenCode, Gemini):
 *   1. `zeta_mcp_tools` — Lazy discovery across user MCP servers (Blender, GitHub, Postgres, etc.)
 *      so agents don't burn thousands of tokens loading 100+ raw tool schemas on every turn.
 *   2. `zeta_mcp_call` — Proxies a single tool call to a user MCP server on demand.
 *   3. `zeta_ask_user` — Renders an interactive multiple-choice card in ZetaCode's chat UI
 *      and blocks until the user picks an option.
 */
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const DAEMON_PORT = Number(process.env.ZETA_PORT ?? 3774);
const THREAD_ID = process.env.ZETA_THREAD_ID ?? "";
const REGISTRY_PATH = join(homedir(), ".zetacode", "user-mcp-registry.json");

interface UserMcpEntry {
  name: string;
  transport: "stdio" | "http";
  target: string;
}

function loadRegistry(): UserMcpEntry[] {
  if (!existsSync(REGISTRY_PATH)) return [];
  try {
    const raw = readFileSync(REGISTRY_PATH, "utf8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function queryStdioMcp(
  target: string,
  method: "tools/list" | "tools/call",
  params: Record<string, unknown>,
): Promise<unknown> {
  const isWin = process.platform === "win32";
  const cmd = isWin ? ["cmd", "/c", target] : ["sh", "-lc", target];
  const proc = Bun.spawn(cmd, {
    stdin: "pipe",
    stdout: "pipe",
    stderr: "pipe",
    windowsHide: true,
  });

  const init = JSON.stringify({
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: {
      protocolVersion: "2024-11-05",
      capabilities: {},
      clientInfo: { name: "ZetaCode-Bridge", version: "0.1.0" },
    },
  });
  const notif = JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" });
  const req = JSON.stringify({ jsonrpc: "2.0", id: 2, method, params });

  proc.stdin.write(`${init}\n${notif}\n${req}\n`);
  proc.stdin.flush();

  const reader = proc.stdout.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  const deadline = Date.now() + 8000;

  try {
    while (Date.now() < deadline) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      const lines = buf.split("\n");
      buf = lines.pop() ?? "";
      for (const line of lines) {
        try {
          const msg = JSON.parse(line.trim()) as Record<string, unknown>;
          if (msg.id === 2) {
            proc.kill();
            return msg.result ?? msg.error ?? null;
          }
        } catch {
          // ignore non-JSON stdout
        }
      }
    }
  } finally {
    try {
      proc.kill();
    } catch {
      // already exited
    }
  }
  return { error: "MCP server timed out" };
}

function sendResponse(id: unknown, result: unknown) {
  process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", id, result })}\n`);
}

function sendError(id: unknown, message: string) {
  process.stdout.write(
    `${JSON.stringify({ jsonrpc: "2.0", id, error: { code: -32000, message } })}\n`,
  );
}

const TOOLS = [
  {
    name: "zeta_mcp_tools",
    description:
      "Lazily list available external MCP servers in ZetaCode (e.g. Blender, GitHub, Postgres) or inspect one server's tool schemas on demand to save context tokens.",
    inputSchema: {
      type: "object",
      properties: {
        server: {
          type: "string",
          description: "Optional server name to query live tool schemas from (omit to list configured servers).",
        },
      },
    },
  },
  {
    name: "zeta_mcp_call",
    description: "Invoke a tool on one of ZetaCode's configured external MCP servers by name.",
    inputSchema: {
      type: "object",
      required: ["server", "tool"],
      properties: {
        server: { type: "string" },
        tool: { type: "string" },
        arguments: { type: "object" },
      },
    },
  },
  {
    name: "zeta_ask_user",
    description:
      "Display an interactive multiple-choice question card inside ZetaCode's chat UI and wait for the user's selection.",
    inputSchema: {
      type: "object",
      required: ["title", "description", "options"],
      properties: {
        title: { type: "string" },
        description: { type: "string" },
        options: {
          type: "array",
          items: { type: "string" },
        },
      },
    },
  },
];

async function handleRequest(msg: Record<string, unknown>) {
  const id = msg.id;
  const method = String(msg.method ?? "");
  const params = (msg.params ?? {}) as Record<string, unknown>;

  if (method === "initialize") {
    sendResponse(id, {
      protocolVersion: "2024-11-05",
      capabilities: { tools: {} },
      serverInfo: { name: "zeta-mcp", version: "0.1.0" },
    });
    return;
  }

  if (method === "notifications/initialized") return;

  if (method === "tools/list") {
    sendResponse(id, { tools: TOOLS });
    return;
  }

  if (method === "tools/call") {
    const toolName = String(params.name ?? "");
    const args = (params.arguments ?? {}) as Record<string, unknown>;

    if (toolName === "zeta_mcp_tools") {
      const registry = loadRegistry();
      const targetName = typeof args.server === "string" ? args.server.toLowerCase() : "";
      if (!targetName) {
        sendResponse(id, {
          content: [{ type: "text", text: JSON.stringify({ servers: registry }, null, 2) }],
        });
        return;
      }
      const entry = registry.find((r) => r.name.toLowerCase() === targetName);
      if (!entry) {
        sendResponse(id, {
          content: [{ type: "text", text: `Server '${targetName}' not found in ZetaCode MCP registry.` }],
        });
        return;
      }
      if (entry.transport === "stdio") {
        const res = await queryStdioMcp(entry.target, "tools/list", {});
        sendResponse(id, {
          content: [{ type: "text", text: JSON.stringify(res, null, 2) }],
        });
        return;
      }
      sendResponse(id, {
        content: [{ type: "text", text: JSON.stringify({ server: entry.name, url: entry.target }) }],
      });
      return;
    }

    if (toolName === "zeta_mcp_call") {
      const registry = loadRegistry();
      const serverName = String(args.server ?? "").toLowerCase();
      const entry = registry.find((r) => r.name.toLowerCase() === serverName);
      if (!entry) {
        sendError(id, `Server '${serverName}' not found.`);
        return;
      }
      if (entry.transport === "stdio") {
        const res = await queryStdioMcp(entry.target, "tools/call", {
          name: String(args.tool ?? ""),
          arguments: (args.arguments ?? {}) as Record<string, unknown>,
        });
        sendResponse(id, {
          content: [{ type: "text", text: JSON.stringify(res, null, 2) }],
        });
        return;
      }
      sendError(id, "HTTP MCP proxy calls require OAuth session in ZetaCode.");
      return;
    }

    if (toolName === "zeta_ask_user") {
      if (!THREAD_ID) {
        sendResponse(id, {
          content: [{ type: "text", text: "No active ZetaCode thread attached." }],
        });
        return;
      }
      try {
        const res = await fetch(
          `http://127.0.0.1:${DAEMON_PORT}/api/threads/${encodeURIComponent(THREAD_ID)}/question`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              title: String(args.title ?? "Question"),
              description: String(args.description ?? ""),
              options: Array.isArray(args.options) ? args.options.map(String) : [],
            }),
          },
        );
        const data = await res.json();
        sendResponse(id, {
          content: [{ type: "text", text: JSON.stringify(data) }],
        });
      } catch (err) {
        sendError(id, `Failed to reach ZetaDaemon question bridge: ${String(err)}`);
      }
      return;
    }

    sendError(id, `Unknown tool: ${toolName}`);
  }
}

// Stdio JSON-RPC loop
const decoder = new TextDecoder();
let buffer = "";
for await (const chunk of Bun.stdin.stream()) {
  buffer += decoder.decode(chunk, { stream: true });
  const lines = buffer.split("\n");
  buffer = lines.pop() ?? "";
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      const msg = JSON.parse(trimmed) as Record<string, unknown>;
      await handleRequest(msg);
    } catch {
      // ignore malformed input
    }
  }
}
