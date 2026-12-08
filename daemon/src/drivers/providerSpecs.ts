import { homedir } from "node:os";
import { join } from "node:path";

export type ProviderParserKind =
  | "claude"
  | "codex"
  | "opencode"
  | "cursor"
  | "grok"
  | "plain";

export type CommandDirFormat = "markdown" | "toml";

export interface CommandDirSpec {
  path: string;
  format: CommandDirFormat;
  executionMode: "cli-native" | "cli-command-flag" | "expand-prompt";
  separator: ":" | "/";
}

export interface HeadlessBuildOpts {
  bin: string;
  model: string;
  userPrompt: string;
  stableSystemAppend: string;
  resumeSessionId?: string | null;
  mcpConfigPath?: string | null;
  onlyZetaMcp?: boolean;
  commandFlag?: string;
  planMode?: boolean;
}

export interface ProviderSpec {
  id: string;
  aliases: string[];
  bins: string[];
  envVar?: string;
  parser: ProviderParserKind;
  headless: (o: HeadlessBuildOpts) => string[];
  /** Optional safe CLI introspection command to discover live installed skills/commands. */
  introspectCmd?: (bin: string) => string[];
  getProjectCommandDirs: (cwd: string) => CommandDirSpec[];
  getUserCommandDirs: (home: string) => CommandDirSpec[];
  getProjectSkillDirs: (cwd: string) => string[];
  getUserSkillDirs: (home: string) => string[];
}

/** The model to pass explicitly, or null when the CLI should use its own default. */
export function explicitModel(model: string | null | undefined): string | null {
  const m = model?.trim();
  return !m || m === "default" || m === "auto" ? null : m;
}

function getAppDataDir(home: string): string {
  return process.env.APPDATA || join(home, ".config");
}

export const PROVIDER_SPECS: Record<string, ProviderSpec> = {
  "claude-code": {
    id: "claude-code",
    aliases: ["claude", "claude-code"],
    bins: ["claude"],
    envVar: "CLAUDE_CONFIG_DIR",
    parser: "claude",
    headless: (o) => {
      const args = [
        o.bin,
        "-p",
        o.userPrompt,
        "--output-format",
        "stream-json",
        "--verbose",
        "--include-partial-messages",
      ];
      const model = explicitModel(o.model);
      if (model) args.push("--model", model);
      if (o.resumeSessionId) args.push("--resume", o.resumeSessionId);
      if (o.stableSystemAppend) args.push("--append-system-prompt", o.stableSystemAppend);
      if (o.mcpConfigPath) {
        args.push("--mcp-config", o.mcpConfigPath);
        if (o.onlyZetaMcp) args.push("--strict-mcp-config");
      }
      return args;
    },
    getProjectCommandDirs: (cwd) => [
      {
        path: join(cwd, ".claude", "commands"),
        format: "markdown",
        executionMode: "cli-native",
        separator: ":",
      },
    ],
    getUserCommandDirs: (home) => [
      {
        path: join(home, ".claude", "commands"),
        format: "markdown",
        executionMode: "cli-native",
        separator: ":",
      },
    ],
    getProjectSkillDirs: (cwd) => [join(cwd, ".claude", "skills")],
    getUserSkillDirs: (home) => [join(home, ".claude", "skills")],
  },

  codex: {
    id: "codex",
    aliases: ["codex", "openai"],
    bins: ["codex"],
    envVar: "CODEX_HOME",
    parser: "codex",
    headless: (o) => {
      const model = explicitModel(o.model);
      const modelArgs = model ? ["-m", model] : [];
      if (o.resumeSessionId) {
        return [o.bin, "exec", "resume", o.resumeSessionId, "--json", ...modelArgs, o.userPrompt];
      }
      return [o.bin, "exec", "--json", ...modelArgs, o.userPrompt];
    },
    getProjectCommandDirs: () => [],
    getUserCommandDirs: (home) => [
      {
        path: join(home, ".codex", "prompts"),
        format: "markdown",
        executionMode: "expand-prompt",
        separator: ":",
      },
    ],
    getProjectSkillDirs: (cwd) => [join(cwd, ".codex", "skills")],
    getUserSkillDirs: (home) => [join(home, ".codex", "skills")],
  },

  opencode: {
    id: "opencode",
    aliases: ["opencode"],
    bins: ["opencode"],
    envVar: "OPENCODE_CONFIG_DIR",
    parser: "opencode",
    headless: (o) => {
      const args = [o.bin, "run", "--format", "json"];
      const model = explicitModel(o.model);
      if (model) args.push("-m", model);
      if (o.resumeSessionId) args.push("-s", o.resumeSessionId);
      if (o.commandFlag) args.push("--command", o.commandFlag);
      if (o.userPrompt.trim()) args.push(o.userPrompt);
      return args;
    },
    getProjectCommandDirs: (cwd) => [
      {
        path: join(cwd, ".opencode", "commands"),
        format: "markdown",
        executionMode: "cli-command-flag",
        separator: "/",
      },
      {
        path: join(cwd, ".opencode", "command"),
        format: "markdown",
        executionMode: "cli-command-flag",
        separator: "/",
      },
    ],
    getUserCommandDirs: (home) => [
      {
        path: join(home, ".config", "opencode", "commands"),
        format: "markdown",
        executionMode: "cli-command-flag",
        separator: "/",
      },
    ],
    getProjectSkillDirs: (cwd) => [join(cwd, ".opencode", "skills")],
    getUserSkillDirs: (home) => [join(home, ".config", "opencode", "skills")],
  },

  gemini: {
    id: "gemini",
    aliases: ["gemini", "gemini-cli"],
    bins: ["gemini"],
    envVar: "GEMINI_CLI_HOME",
    parser: "plain",
    headless: (o) => {
      const args = [o.bin, "-p", o.userPrompt];
      if (explicitModel(o.model)) args.push("-m", o.model);
      return args;
    },
    getProjectCommandDirs: (cwd) => [
      {
        path: join(cwd, ".gemini", "commands"),
        format: "toml",
        executionMode: "expand-prompt",
        separator: ":",
      },
    ],
    getUserCommandDirs: (home) => [
      {
        path: join(home, ".gemini", "commands"),
        format: "toml",
        executionMode: "expand-prompt",
        separator: ":",
      },
    ],
    getProjectSkillDirs: (cwd) => [join(cwd, ".gemini", "skills")],
    getUserSkillDirs: (home) => [join(home, ".gemini", "skills")],
  },

  antigravity: {
    id: "antigravity",
    aliases: ["antigravity", "agy"],
    bins: ["agy", "antigravity"],
    envVar: "ANTIGRAVITY_HOME",
    parser: "plain",
    headless: (o) => [o.bin, "run", o.userPrompt],
    getProjectCommandDirs: (cwd) => [
      {
        path: join(cwd, ".agent", "workflows"),
        format: "markdown",
        executionMode: "expand-prompt",
        separator: "/",
      },
    ],
    getUserCommandDirs: () => [],
    getProjectSkillDirs: (cwd) => [join(cwd, ".agent", "skills")],
    getUserSkillDirs: (home) => [join(home, ".gemini", "antigravity", "skills")],
  },

  devin: {
    id: "devin",
    aliases: ["devin", "cognition"],
    bins: ["devin"],
    parser: "plain",
    headless: (o) => {
      const args = [o.bin, "-p", o.userPrompt, "--permission-mode", "accept-edits"];
      if (explicitModel(o.model)) args.push("--model", o.model);
      if (o.resumeSessionId) args.push("-r", o.resumeSessionId);
      return args;
    },
    introspectCmd: (bin) => [bin, "skills", "list"],
    getProjectCommandDirs: (cwd) => [
      {
        path: join(cwd, ".devin", "commands"),
        format: "markdown",
        executionMode: "expand-prompt",
        separator: ":",
      },
      {
        path: join(cwd, ".windsurf", "workflows"),
        format: "markdown",
        executionMode: "expand-prompt",
        separator: "/",
      },
    ],
    getUserCommandDirs: (home) => [
      {
        path: join(getAppDataDir(home), "devin", "commands"),
        format: "markdown",
        executionMode: "expand-prompt",
        separator: ":",
      },
    ],
    getProjectSkillDirs: (cwd) => [
      join(cwd, ".devin", "skills"),
      join(cwd, ".cognition", "skills"),
      join(cwd, ".windsurf", "skills"),
      join(cwd, ".kiro", "skills"),
    ],
    getUserSkillDirs: (home) => [
      join(getAppDataDir(home), "devin", "skills"),
      join(getAppDataDir(home), "cognition", "skills"),
    ],
  },

  cursor: {
    id: "cursor",
    aliases: ["cursor", "cursor-agent", "agent"],
    bins: ["agent", "cursor-agent"],
    parser: "cursor",
    headless: (o) => {
      const args = [
        o.bin,
        "-p",
        o.userPrompt,
        "--output-format",
        "stream-json",
        "--stream-partial-output",
        "--force",
        "--trust",
      ];
      if (explicitModel(o.model)) args.push("--model", o.model);
      if (o.resumeSessionId) args.push("--resume", o.resumeSessionId);
      if (o.planMode) args.push("--mode", "plan");
      return args;
    },
    getProjectCommandDirs: (cwd) => [
      {
        path: join(cwd, ".cursor", "commands"),
        format: "markdown",
        executionMode: "expand-prompt",
        separator: ":",
      },
    ],
    getUserCommandDirs: (home) => [
      {
        path: join(home, ".cursor", "commands"),
        format: "markdown",
        executionMode: "expand-prompt",
        separator: ":",
      },
    ],
    getProjectSkillDirs: (cwd) => [join(cwd, ".cursor", "skills")],
    getUserSkillDirs: (home) => [join(home, ".cursor", "skills")],
  },

  grok: {
    id: "grok",
    aliases: ["grok", "xai"],
    bins: ["grok"],
    envVar: "GROK_HOME",
    parser: "grok",
    headless: (o) => {
      const args = [
        o.bin,
        "-p",
        o.userPrompt,
        "--output-format",
        "streaming-json",
        "--always-approve",
        "--no-auto-update",
      ];
      if (explicitModel(o.model)) args.push("-m", o.model);
      if (o.resumeSessionId) args.push("-r", o.resumeSessionId);
      return args;
    },
    getProjectCommandDirs: (cwd) => [
      {
        path: join(cwd, ".grok", "commands"),
        format: "markdown",
        executionMode: "expand-prompt",
        separator: ":",
      },
    ],
    getUserCommandDirs: (home) => [
      {
        path: join(home, ".grok", "commands"),
        format: "markdown",
        executionMode: "expand-prompt",
        separator: ":",
      },
    ],
    getProjectSkillDirs: (cwd) => [join(cwd, ".grok", "skills")],
    getUserSkillDirs: (home) => [join(home, ".grok", "skills")],
  },

  aider: {
    id: "aider",
    aliases: ["aider"],
    bins: ["aider"],
    parser: "plain",
    headless: (o) => {
      const args = [
        o.bin,
        "--message",
        o.userPrompt,
        "--yes-always",
        "--no-pretty",
        "--no-stream",
      ];
      if (explicitModel(o.model)) args.push("--model", o.model);
      return args;
    },
    getProjectCommandDirs: () => [],
    getUserCommandDirs: () => [],
    getProjectSkillDirs: () => [],
    getUserSkillDirs: () => [],
  },

  ollama: {
    id: "ollama",
    aliases: ["ollama"],
    bins: ["ollama"],
    parser: "plain",
    headless: (o) => [o.bin, "run", explicitModel(o.model) ?? "qwen2.5-coder:7b", o.userPrompt],
    getProjectCommandDirs: () => [],
    getUserCommandDirs: () => [],
    getProjectSkillDirs: () => [],
    getUserSkillDirs: () => [],
  },
};

const ALIAS_TO_ID = new Map<string, string>();
for (const spec of Object.values(PROVIDER_SPECS)) {
  ALIAS_TO_ID.set(spec.id.toLowerCase(), spec.id);
  for (const alias of spec.aliases) {
    ALIAS_TO_ID.set(alias.toLowerCase(), spec.id);
  }
}

export function resolveProviderSpec(provider: string): ProviderSpec | null {
  const id = ALIAS_TO_ID.get(provider.trim().toLowerCase());
  return id ? PROVIDER_SPECS[id] ?? null : null;
}

export function normalizeProviderKey(provider: string): string {
  const lower = provider.trim().toLowerCase();
  return ALIAS_TO_ID.get(lower) ?? lower;
}

let pathRefreshedAt = 0;

/**
 * The daemon outlives installs done from Settings → Providers (winget/npm/scripts update the
 * OS PATH, not ours). Re-read the user + machine PATH at most every 15 s and merge it into
 * process.env so both binary lookup and spawned agents (npm shims need node) see new tools.
 */
function refreshProcessPath(): void {
  if (Date.now() - pathRefreshedAt < 15_000) return;
  pathRefreshedAt = Date.now();
  const sep = process.platform === "win32" ? ";" : ":";
  const extra: string[] = [];
  if (process.platform === "win32") {
    try {
      const out = Bun.spawnSync(
        [
          "powershell",
          "-NoProfile",
          "-NonInteractive",
          "-Command",
          "[Environment]::GetEnvironmentVariable('Path','User'); [Environment]::GetEnvironmentVariable('Path','Machine')",
        ],
        { windowsHide: true, stdout: "pipe", stderr: "ignore" },
      );
      extra.push(...new TextDecoder().decode(out.stdout).split(/[;\r\n]+/));
      if (process.env.LOCALAPPDATA) extra.push(join(process.env.LOCALAPPDATA, "Microsoft", "WinGet", "Links"));
    } catch {
      // PowerShell unavailable: keep the current PATH.
    }
  } else {
    const home = homedir();
    extra.push(join(home, ".local/bin"), join(home, ".opencode/bin"), join(home, ".bun/bin"), "/opt/homebrew/bin", "/usr/local/bin");
  }
  const current = (process.env.PATH ?? "").split(sep);
  const seen = new Set(current.map((d) => d.toLowerCase()));
  const added = extra.map((d) => d.trim()).filter((d) => d && !seen.has(d.toLowerCase()) && seen.add(d.toLowerCase()));
  if (added.length) process.env.PATH = [...current, ...added].join(sep);
}

export function resolveProviderBinary(spec: ProviderSpec): string {
  if (typeof Bun === "undefined" || typeof Bun.which !== "function") return spec.bins[0];
  const find = () => spec.bins.map((bin) => Bun.which(bin, { PATH: process.env.PATH ?? "" })).find(Boolean);
  let resolved = find();
  if (!resolved) {
    refreshProcessPath();
    resolved = find();
  }
  return resolved ?? spec.bins[0];
}

export function getSharedSkillDirs(cwd?: string): string[] {
  const home = homedir();
  const dirs: string[] = [];
  if (cwd) dirs.push(join(cwd, ".agents", "skills"));
  dirs.push(join(home, ".agents", "skills"));
  return dirs;
}
