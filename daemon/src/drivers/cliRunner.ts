import type { Subprocess } from "bun";

export interface CliRunOptions {
  threadId: string;
  messageId: string;
  provider: string;
  model: string;
  prompt: string;
  cwd: string;
  profileDir?: string;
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

function buildCliCommand(provider: string, model: string, prompt: string): string[] {
  switch (provider) {
    case "claude-code":
      return ["claude", "-p", prompt, "--model", model];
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
 * environment directories so multiple accounts can execute concurrently.
 */
export class CliRunnerManager {
  private active = new Map<string, Subprocess>();

  start(opts: CliRunOptions): void {
    // Stop any previous run on the same thread cleanly
    this.interrupt(opts.threadId);

    const cmd = buildCliCommand(opts.provider, opts.model, opts.prompt);
    const env: Record<string, string | undefined> = { ...process.env };
    const envVar = PROVIDER_ENV_VARS[opts.provider];
    if (envVar && opts.profileDir) {
      env[envVar] = opts.profileDir;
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
