import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

const RULE_FILENAMES = ["AGENTS.md", "CLAUDE.md", "GEMINI.md"] as const;
const MAX_RULE_CHARS = 6000;

/**
 * Cache-safe Prompt Assembler:
 * - Discovers project rules (`AGENTS.md` / `CLAUDE.md`) upward from `cwd` and keeps
 *   the appended system prompt byte-stable across turns so provider prompt caches stay warm.
 * - Keeps volatile per-turn context (Plan mode flag, pending cross-provider compact/delta
 *   handoff packet) strictly in the user message tail so early prefixes are never invalidated.
 */
export interface AssembledPrompt {
  /** Byte-stable system appendix (safe for `--append-system-prompt`). */
  stableSystemAppend: string;
  /** Final user prompt with optional volatile tail (plan flag + one-time handoff packet). */
  userPrompt: string;
}

const ruleCache = new Map<string, string>();

function discoverProjectRules(cwd: string): string {
  const normalized = resolve(cwd);
  const cached = ruleCache.get(normalized);
  if (cached !== undefined) return cached;

  let cur = normalized;
  for (let depth = 0; depth < 6; depth++) {
    for (const filename of RULE_FILENAMES) {
      const candidate = join(cur, filename);
      if (existsSync(candidate)) {
        try {
          const content = readFileSync(candidate, "utf8").trim().slice(0, MAX_RULE_CHARS);
          ruleCache.set(normalized, content);
          return content;
        } catch {
          // ignore unreadable rule file
        }
      }
    }
    const parent = dirname(cur);
    if (parent === cur) break;
    cur = parent;
  }

  ruleCache.set(normalized, "");
  return "";
}

export function assemblePrompt(opts: {
  cwd: string;
  userPrompt: string;
  planMode?: boolean;
  pendingHandoffPacket?: string | null;
  hasZetaMcp?: boolean;
}): AssembledPrompt {
  const parts: string[] = [
    "You are running inside ZetaCode (a local-first desktop ADE).",
    "Keep responses concise, concrete, and avoid dumping raw full-file contents when a targeted diff suffices.",
  ];

  if (opts.hasZetaMcp) {
    parts.push(
      "ZetaCode provides the `zeta` MCP server: use `zeta_ask_user` when you need a structured multiple-choice decision from the user, and `zeta_mcp_tools` / `zeta_mcp_call` to discover and invoke external MCP tools (e.g. Blender, GitHub, Postgres) lazily without bloating context.",
    );
  }

  const projectRules = discoverProjectRules(opts.cwd);
  if (projectRules) {
    parts.push(`--- Project Rules ---\n${projectRules}`);
  }

  const stableSystemAppend = parts.join("\n\n");

  const tailSections: string[] = [];
  if (opts.pendingHandoffPacket) {
    tailSections.push(opts.pendingHandoffPacket);
  }
  if (opts.planMode) {
    tailSections.push(
      "[ZetaCode Plan Mode] Propose a clear step-by-step plan and wait for confirmation before editing files or running destructive commands.",
    );
  }
  tailSections.push(opts.userPrompt);

  return {
    stableSystemAppend,
    userPrompt: tailSections.join("\n\n"),
  };
}
