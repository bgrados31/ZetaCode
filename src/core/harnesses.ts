import type { AcpAgent, HarnessCapabilities, ModelOption } from "./contracts/types";

/**
 * Built-in harness catalogue. Model ids here are ones the CLIs actually accept:
 * "default" means "don't pass --model, let the CLI use its own configured/latest model",
 * which keeps ZetaCode correct as vendors ship new models without an app update.
 */
const DEFAULT_MODEL: ModelOption = {
  id: "default",
  label: "Default",
  contextWindow: 200_000,
  tier: "flagship",
  note: "The CLI's own configured model",
};

function cliDefault(note: string, contextWindow = 200_000): ModelOption {
  return { ...DEFAULT_MODEL, contextWindow, note };
}

export const BUILTIN_HARNESSES: readonly HarnessCapabilities[] = [
  {
    id: "claude-code",
    displayName: "Claude Code",
    shortName: "Claude",
    connected: true,
    supportsSteering: true,
    supportsPlan: true,
    supportsWorktrees: true,
    reasoningLevels: ["low", "medium", "high", "max"],
    accessModes: ["supervised", "auto-accept-edits", "auto", "full-access"],
    defaultModel: "default",
    models: [
      cliDefault("Claude Code's configured model"),
      { id: "opus", label: "Opus (latest)", contextWindow: 200_000, tier: "flagship", note: "Deepest reasoning & multi-file work" },
      { id: "sonnet", label: "Sonnet (latest)", contextWindow: 200_000, tier: "balanced", note: "Daily driver for coding" },
      { id: "haiku", label: "Haiku (latest)", contextWindow: 200_000, tier: "fast", note: "Quick edits & triage" },
    ],
  },
  {
    id: "codex",
    displayName: "Codex CLI",
    shortName: "Codex",
    connected: true,
    supportsSteering: true,
    supportsPlan: true,
    supportsWorktrees: true,
    reasoningLevels: ["low", "medium", "high", "xhigh"],
    accessModes: ["supervised", "auto", "full-access"],
    defaultModel: "default",
    models: [cliDefault("Codex's configured model (config.toml)", 256_000)],
  },
  {
    id: "antigravity",
    displayName: "Antigravity",
    shortName: "Antigravity",
    connected: true,
    supportsSteering: true,
    supportsPlan: true,
    supportsWorktrees: true,
    reasoningLevels: ["low", "medium", "high"],
    accessModes: ["supervised", "auto-accept-edits", "auto", "full-access"],
    defaultModel: "default",
    models: [cliDefault("Model selected inside Antigravity", 1_000_000)],
  },
  {
    id: "opencode",
    displayName: "OpenCode",
    shortName: "OpenCode",
    connected: true,
    supportsSteering: false,
    supportsPlan: true,
    supportsWorktrees: true,
    reasoningLevels: ["low", "medium", "high", "max"],
    accessModes: ["supervised", "auto-accept-edits", "full-access"],
    defaultModel: "default",
    models: [
      cliDefault("OpenCode's configured model"),
      { id: "opencode/subq-savant-1.4-free", label: "SubQ Savant 1.4", contextWindow: 512_000, tier: "reasoning", note: "Repo audits & deep research" },
      { id: "opencode/deepseek-v4.1-flash-free", label: "DeepSeek V4.1 Flash", contextWindow: 256_000, tier: "free", note: "Fast free model" },
      { id: "opencode/big-pickle", label: "Big Pickle", contextWindow: 200_000, tier: "free", note: "Free OpenCode Zen model" },
    ],
  },
  {
    id: "gemini",
    displayName: "Gemini CLI",
    shortName: "Gemini",
    connected: true,
    supportsSteering: true,
    supportsPlan: true,
    supportsWorktrees: true,
    reasoningLevels: ["low", "medium", "high"],
    accessModes: ["supervised", "auto-accept-edits", "full-access"],
    defaultModel: "default",
    models: [
      cliDefault("Gemini CLI's configured model", 1_000_000),
      { id: "gemini-2.5-pro", label: "Gemini 2.5 Pro", contextWindow: 1_000_000, tier: "flagship", note: "Large codebase analysis" },
      { id: "gemini-2.5-flash", label: "Gemini 2.5 Flash", contextWindow: 1_000_000, tier: "fast", note: "Quick terminal tasks" },
    ],
  },
  {
    id: "devin",
    displayName: "Devin CLI",
    shortName: "Devin",
    connected: true,
    supportsSteering: true,
    supportsPlan: true,
    supportsWorktrees: true,
    reasoningLevels: ["low", "medium", "high"],
    accessModes: ["supervised", "auto-accept-edits", "auto", "full-access"],
    defaultModel: "default",
    models: [cliDefault("Devin CLI's active model")],
  },
  {
    id: "cursor",
    displayName: "Cursor Agent",
    shortName: "Cursor",
    connected: false,
    supportsSteering: true,
    supportsPlan: true,
    supportsWorktrees: true,
    reasoningLevels: ["low", "medium", "high"],
    accessModes: ["supervised", "auto-accept-edits", "full-access"],
    defaultModel: "default",
    models: [cliDefault("Cursor Agent's selected model")],
  },
  {
    id: "grok",
    displayName: "Grok CLI",
    shortName: "Grok",
    connected: false,
    supportsSteering: true,
    supportsPlan: false,
    supportsWorktrees: true,
    reasoningLevels: ["low", "medium", "high"],
    accessModes: ["auto", "full-access"],
    defaultModel: "default",
    models: [cliDefault("Grok CLI's configured model", 256_000)],
  },
  {
    id: "aider",
    displayName: "Aider",
    shortName: "Aider",
    connected: false,
    supportsSteering: false,
    supportsPlan: true,
    supportsWorktrees: true,
    reasoningLevels: ["medium"],
    accessModes: ["auto-accept-edits", "full-access"],
    defaultModel: "default",
    models: [cliDefault("Model from ~/.aider.conf.yml")],
  },
];

/** Ids that mean "let the CLI pick its own model" (older threads stored "auto"). */
export function isCliDefaultModel(model: string | null | undefined): boolean {
  return !model || model === "default" || model === "auto";
}

/**
 * Maps a stored model id onto one this harness still offers. Threads created by older
 * builds carry invented ids (e.g. "claude-opus-4.6") that the real CLI would reject.
 */
export function resolveHarnessModel(harness: HarnessCapabilities | undefined, model: string | null | undefined): string {
  if (!harness) return model || "default";
  if (model && harness.models.some((m) => m.id === model)) return model;
  return harness.defaultModel;
}

/**
 * Harness for a user-added ACP agent. The agent picks its own model and asks for permissions
 * itself (shown as approval cards), so only the defaults apply.
 */
export function acpHarness(agent: AcpAgent): HarnessCapabilities {
  return {
    id: `acp:${agent.id}`,
    displayName: agent.name,
    shortName: agent.name,
    connected: true,
    supportsSteering: false,
    supportsPlan: false,
    supportsWorktrees: true,
    reasoningLevels: ["medium"],
    accessModes: ["supervised"],
    defaultModel: "default",
    models: [cliDefault(`${agent.name}'s own model (ACP)`)],
  };
}
