import type { Subprocess } from "bun";
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export interface DaemonMcpServer {
  name: string;
  transport: "stdio" | "http";
  target: string;
}

export interface CliRunOptions {
  threadId: string;
  messageId: string;
  provider: string;
  model: string;
  prompt: string;
  cwd: string;
  profileDir?: string;
  mcpServers?: DaemonMcpServer[];
  onlyZetaMcp?: boolean;
  onTextDelta: (chunk: string) => void;
  onToolCall: (summary: string) => void;
  onComplete: (status: "completed" | "interrupted" | "error", error?: string) => void;
}

const PROVIDER_ENV_VARS: Record<string, string> = {
  "claude-code": "CLAUDE_CONFIG_DIR",
  codex: "CODEX_HOME",
  opencode: "OPENCODE_CONFIG_DIR",
  antigravity: "ANTIGRAVITY_HOME",
  gemini: "GEMINI_CLI_HOME",
};

/**
 * Materializes ZetaCode's unified MCP server registry into a standard `mcpServers` JSON file
 * (with automatic Windows `cmd /c` stdio wrapping for `npx`/`uvx`) so every isolated CLI
 * profile or container sees the exact same MCP tools (e.g. Blender, GitHub, Postgres).
 */
function materializeMcpConfig(servers: DaemonMcpServer[]): string | null {
  if (!servers.length) return null;
  const dir = join(homedir(), ".zetacode");
  mkdirSync(dir, { recursive: true });
  const filePath = join(dir, "runtime-mcp-config.json");
  const isWin = process.platform === "win32";

  const mcpServers: Record<string, Record<string, unknown>> = {};
  for (const s of servers) {
    const key = s.name.toLowerCase().replace(/[^a-z0-9_-]+/g, "-") || "mcp";
    if (s.transport === "http") {
      mcpServers[key] = { type: "http", url: s.target };
    } else {
      const parts = s.target.trim().split(/\s+/).filter(Boolean);
      const bin = parts[0] ?? "";
      const args = parts.slice(1);
      if (isWin && (bin === "npx" || bin === "uvx" || bin === "bunx")) {
        mcpServers[key] = { command: "cmd", args: ["/c", bin, ...args] };
      } else {
        mcpServers[key] = { command: bin, args };
      }
    }
  }

  writeFileSync(filePath, JSON.stringify({ mcpServers }, null, 2), "utf8");
  return filePath;
}

function buildCliCommand(
  provider: string,
  model: string,
  prompt: string,
  mcpConfigPath?: string | null,
  onlyZetaMcp?: boolean,
): string[] {
  switch (provider) {
    case "claude-code": {
      const args = ["claude", "-p", prompt, "--model", model];
      if (mcpConfigPath) {
        args.push("--mcp-config", mcpConfigPath);
        if (onlyZetaMcp) args.push("--strict-mcp-config");
      }
      return args;
    }
    case "codex":
      return ["codex", "exec", prompt];
    case "opencode":
      return ["opencode", "run", prompt, "-m", model];
    case "antigravity":
      return ["agy", "run", prompt];
    case "gemini":
      return ["gemini", "-p", prompt];
    default:
      return ["claude", "-p", prompt];
  }
}

/**
 * Manages active provider CLI child processes with isolated multi-account
 * environment directories and unified ZetaCode MCP injection.
 */
export class CliRunnerManager {
  private active = new Map<string, Subprocess>();

  start(opts: CliRunOptions): void {
    // Stop any previous run on the same thread cleanly
    this.interrupt(opts.threadId);

    const mcpConfigPath = opts.mcpServers?.length
      ? materializeMcpConfig(opts.mcpServers)
      : null;

    const cmd = buildCliCommand(
      opts.provider,
      opts.model,
      opts.prompt,
      mcpConfigPath,
      opts.onlyZetaMcp,
    );
    const env: Record<string, string | undefined> = { ...process.env };
    const envVar = PROVIDER_ENV_VARS[opts.provider];
    if (envVar && opts.profileDir) {
      env[envVar] = opts.profileDir;
    }
    if (mcpConfigPath) {
      env.ZETA_MCP_CONFIG = mcpConfigPath;
    }

    opts.onToolCall(`${cmd[0]} (${opts.model})`);

    let proc: Subprocess;
    try {
      proc = Bun.spawn(cmd, {
        cwd: opts.cwd,
        env,
        stdout: "pipe",
        stderr: "pipe",
      });
    } catch (err) {
      opts.onComplete(
        "error",
        `Could not launch ${cmd[0]} CLI: ${err instanceof Error ? err.message : String(err)}`,
      );
      return;
    }

    this.active.set(opts.threadId, proc);

    const streamPipe = async (stream: ReadableStream<Uint8Array> | number | undefined) => {
      if (!stream || typeof stream === "number") return;
      const reader = stream.getReader();
      const decoder = new TextDecoder();
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          const chunk = decoder.decode(value, { stream: true });
          if (chunk) opts.onTextDelta(chunk);
        }
      } catch {
        // Stream closed on interrupt
      } finally {
        reader.releaseLock();
      }
    };

    void (async () => {
      await Promise.all([streamPipe(proc.stdout), streamPipe(proc.stderr)]);
      const exitCode = await proc.exited;
      const wasTracked = this.active.get(opts.threadId) === proc;
      if (wasTracked) {
        this.active.delete(opts.threadId);
        if (exitCode === 0) {
          opts.onComplete("completed");
        } else {
          opts.onComplete("error", `${cmd[0]} exited with code ${exitCode}`);
        }
      }
    })();
  }

  interrupt(threadId: string): boolean {
    const proc = this.active.get(threadId);
    if (!proc) return false;
    this.active.delete(threadId);
    try {
      proc.kill();
    } catch {
      // Already exited
    }
    return true;
  }
}
