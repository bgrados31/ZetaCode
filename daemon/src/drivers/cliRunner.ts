import type { Subprocess } from "bun";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { assemblePrompt } from "../promptAssembler";
import {
  normalizeProviderKey,
  resolveProviderBinary,
  resolveProviderSpec,
} from "./providerSpecs";
import { parseStructuredCliLine, type ToolCallMeta } from "./streamParsers";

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
  daemonPort: number;
  profileDir?: string;
  resumeSessionId?: string | null;
  planMode?: boolean;
  commandFlag?: string;
  pendingHandoffPacket?: string | null;
  mcpServers?: DaemonMcpServer[];
  onlyZetaMcp?: boolean;
  onSessionId: (sessionId: string) => void;
  onTextDelta: (chunk: string) => void;
  onReasoningDelta: (chunk: string) => void;
  onToolCall: (toolId: string, name: string, summary: string, meta?: ToolCallMeta) => void;
  onToolResult: (toolId: string, output: string, isError: boolean) => void;
  onFileChanged: (path: string, kind: "created" | "modified" | "deleted") => void;
  onContextUsage: (usedTokens: number, maxTokens: number, cachedTokens?: number) => void;
  onCommandsDiscovered?: (commands: string[], skills: string[]) => void;
  onQuestionRequested: (req: {
    requestId: string;
    title: string;
    description: string;
    options: Array<{ id: string; label: string }>;
  }) => void;
  onComplete: (status: "completed" | "interrupted" | "error", error?: string) => void;
}

function resolveZetaMcpScript(): string | null {
  try {
    const here = dirname(fileURLToPath(import.meta.url));
    const candidate = join(here, "..", "mcp", "zetaMcpServer.ts");
    if (existsSync(candidate)) return candidate;
  } catch {
    // ignore
  }
  return null;
}

/**
 * Materializes ZetaCode's lazy MCP bridge:
 * - Writes all enabled user MCP servers (Blender, GitHub, Postgres, etc.) to
 *   `~/.zetacode/user-mcp-registry.json`.
 * - Registers the single lightweight `zeta` MCP server in `runtime-mcp-config.json`
 *   so wrapped CLIs save thousands of tokens by discovering external MCP schemas on demand
 *   via `zeta_mcp_tools` / `zeta_mcp_call`, AND gain `zeta_ask_user` interactive UI cards.
 */
function materializeLazyMcpConfig(
  servers: DaemonMcpServer[],
  threadId: string,
  daemonPort: number,
): string | null {
  const dir = join(homedir(), ".zetacode");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "user-mcp-registry.json"), JSON.stringify(servers, null, 2), "utf8");

  const zetaScript = resolveZetaMcpScript();
  const mcpServers: Record<string, Record<string, unknown>> = {};

  if (zetaScript) {
    mcpServers.zeta = {
      command: "bun",
      args: ["run", zetaScript],
      env: {
        ZETA_PORT: String(daemonPort),
        ZETA_THREAD_ID: threadId,
      },
    };
  }

  if (Object.keys(mcpServers).length === 0) return null;
  const filePath = join(dir, "runtime-mcp-config.json");
  writeFileSync(filePath, JSON.stringify({ mcpServers }, null, 2), "utf8");
  return filePath;
}

/**
 * Manages active provider CLI child processes with:
 * - Unified spec-driven drivers for all supported CLIs (`providerSpecs.ts`)
 * - Isolated multi-account environment directories
 * - Native structured NDJSON stream parsing (`claude`, `codex`, `opencode`, `cursor`, `grok`)
 * - Session continuity (`--resume` / `resume` / `-s` / `-r`)
 * - Cache-safe prompt assembly & lazy `zeta` MCP bridge injection
 */
export class CliRunnerManager {
  private active = new Map<string, Subprocess>();

  start(opts: CliRunOptions): void {
    this.interrupt(opts.threadId);

    const providerKey = normalizeProviderKey(opts.provider);
    const spec = resolveProviderSpec(providerKey);
    if (!spec) {
      opts.onComplete(
        "error",
        `Unsupported provider "${opts.provider}". Add a CLI driver in providerSpecs.ts or connect via ACP.`,
      );
      return;
    }

    const mcpConfigPath = materializeLazyMcpConfig(
      opts.mcpServers ?? [],
      opts.threadId,
      opts.daemonPort,
    );

    const assembled = assemblePrompt({
      cwd: opts.cwd,
      userPrompt: opts.prompt,
      planMode: opts.planMode,
      pendingHandoffPacket: opts.pendingHandoffPacket,
      hasZetaMcp: Boolean(mcpConfigPath),
    });

    const bin = resolveProviderBinary(spec);
    const cmd = spec.headless({
      bin,
      model: opts.model,
      userPrompt: assembled.userPrompt,
      stableSystemAppend: assembled.stableSystemAppend,
      resumeSessionId: opts.resumeSessionId,
      mcpConfigPath,
      onlyZetaMcp: opts.onlyZetaMcp,
      commandFlag: opts.commandFlag,
      planMode: opts.planMode,
    });

    const env: Record<string, string | undefined> = { ...process.env };
    if (spec.envVar && opts.profileDir) {
      env[spec.envVar] = opts.profileDir;
    }
    if (mcpConfigPath) {
      env.ZETA_MCP_CONFIG = mcpConfigPath;
    }
    env.ZETA_THREAD_ID = opts.threadId;
    env.ZETA_PORT = String(opts.daemonPort);

    let proc: Subprocess;
    try {
      proc = Bun.spawn(cmd, {
        cwd: opts.cwd,
        env,
        stdout: "pipe",
        stderr: "pipe",
        // Agent CLIs run headless; avoid console flashes on Windows (.cmd shims spawn conhost)
        windowsHide: true,
      });
    } catch (err) {
      opts.onComplete(
        "error",
        `Could not launch ${cmd[0]} CLI: ${err instanceof Error ? err.message : String(err)}`,
      );
      return;
    }

    this.active.set(opts.threadId, proc);

    let lastStructuredError = "";
    const streamStdout = async (stream: ReadableStream<Uint8Array> | number | undefined) => {
      if (!stream || typeof stream === "number") return;
      const reader = stream.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });
          const lines = buf.split("\n");
          buf = lines.pop() ?? "";
          for (const line of lines) {
            if (!line.trim()) continue;
            const handled = parseStructuredCliLine(opts.provider, line, {
              onSessionId: opts.onSessionId,
              onTextDelta: opts.onTextDelta,
              onReasoningDelta: opts.onReasoningDelta,
              onToolCall: opts.onToolCall,
              onToolResult: opts.onToolResult,
              onFileChanged: opts.onFileChanged,
              onContextUsage: opts.onContextUsage,
              onCommandsDiscovered: opts.onCommandsDiscovered,
              onError: (msg) => {
                lastStructuredError = msg;
              },
              onQuestionRequested: opts.onQuestionRequested,
            });
            if (!handled) {
              opts.onTextDelta(`${line}\n`);
            }
          }
        }
        if (buf.trim()) {
          const handled = parseStructuredCliLine(opts.provider, buf, {
            onSessionId: opts.onSessionId,
            onTextDelta: opts.onTextDelta,
            onReasoningDelta: opts.onReasoningDelta,
            onToolCall: opts.onToolCall,
            onToolResult: opts.onToolResult,
            onFileChanged: opts.onFileChanged,
            onContextUsage: opts.onContextUsage,
            onCommandsDiscovered: opts.onCommandsDiscovered,
            onError: (msg) => {
              lastStructuredError = msg;
            },
            onQuestionRequested: opts.onQuestionRequested,
          });
          if (!handled) opts.onTextDelta(buf);
        }
      } catch {
        // Stream closed on interrupt
      } finally {
        reader.releaseLock();
      }
    };

    let stderrCollected = "";
    const streamStderr = async (stream: ReadableStream<Uint8Array> | number | undefined) => {
      if (!stream || typeof stream === "number") return;
      const reader = stream.getReader();
      const decoder = new TextDecoder();
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          const chunk = decoder.decode(value, { stream: true });
          if (chunk && stderrCollected.length < 2000) stderrCollected += chunk;
        }
      } catch {
        // Stream closed
      } finally {
        reader.releaseLock();
      }
    };

    void (async () => {
      await Promise.all([streamStdout(proc.stdout), streamStderr(proc.stderr)]);
      const exitCode = await proc.exited;
      const wasTracked = this.active.get(opts.threadId) === proc;
      if (wasTracked) {
        this.active.delete(opts.threadId);
        if (exitCode === 0 && !lastStructuredError) {
          opts.onComplete("completed");
        } else {
          const detail = (lastStructuredError || stderrCollected.trim()).slice(0, 480);
          opts.onComplete(
            "error",
            detail || `${cmd[0]} exited with code ${exitCode}`,
          );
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
