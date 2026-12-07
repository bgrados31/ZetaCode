import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { extname, join, relative } from "node:path";

export type DaemonSlashSource =
  | "session"
  | "project"
  | "user"
  | "skill"
  | "builtin";

export type DaemonSlashExecutionMode =
  | "cli-native"
  | "cli-command-flag"
  | "expand-prompt";

export interface DaemonSlashCommand {
  id: string;
  providerId: string;
  name: string;
  description: string;
  argumentHint?: string;
  source: DaemonSlashSource;
  executionMode: DaemonSlashExecutionMode;
  template?: string;
}

export interface ResolvedSlashExecution {
  matched: DaemonSlashCommand | null;
  effectivePrompt: string;
  commandFlag?: string;
}

interface CacheEntry {
  expiresAt: number;
  commands: DaemonSlashCommand[];
}

const CACHE_TTL_MS = 15_000;
const discoveryCache = new Map<string, CacheEntry>();

export function invalidateCommandCache(): void {
  discoveryCache.clear();
}

export function normalizeProviderKey(provider: string): string {
  const lower = provider.trim().toLowerCase();
  if (lower === "claude" || lower === "claude-code") return "claude-code";
  if (lower === "codex" || lower === "openai") return "codex";
  if (lower === "opencode") return "opencode";
  if (lower === "gemini" || lower === "gemini-cli") return "gemini";
  if (lower === "antigravity" || lower === "agy") return "antigravity";
  return lower;
}

/**
 * Minimal verified headless built-ins used only as a seed before live CLI discovery
 * populates authoritative commands from runtime `init` events or local files.
 */
const MINIMAL_BUILTIN_SEEDS: Record<
  string,
  Array<{
    name: string;
    description: string;
    argumentHint?: string;
    executionMode: DaemonSlashExecutionMode;
  }>
> = {
  "claude-code": [
    {
      name: "compact",
      description: "Compact Claude Code conversation context",
      argumentHint: "[focus instructions]",
      executionMode: "cli-native",
    },
    {
      name: "init",
      description: "Initialize or update CLAUDE.md project memory",
      executionMode: "cli-native",
    },
    {
      name: "review",
      description: "Review recent code changes or pull request",
      argumentHint: "[target]",
      executionMode: "cli-native",
    },
    {
      name: "security-review",
      description: "Audit current changes for security vulnerabilities",
      executionMode: "cli-native",
    },
    {
      name: "cost",
      description: "Show token usage and estimated session cost",
      executionMode: "cli-native",
    },
  ],
  opencode: [
    {
      name: "init",
      description: "Generate or update AGENTS.md for this repository",
      executionMode: "cli-command-flag",
    },
  ],
  gemini: [],
  codex: [],
  antigravity: [],
};

/**
 * Parses YAML frontmatter (`description`, `argument-hint`, `name`) + markdown body.
 */
export function parseMarkdownCommand(
  raw: string,
  fallbackName: string,
): {
  name: string;
  description: string;
  argumentHint?: string;
  body: string;
} {
  const trimmed = raw.replace(/^\uFEFF/, "");
  let name = fallbackName;
  let description = "";
  let argumentHint: string | undefined;
  let body = trimmed;

  const fmMatch = trimmed.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (fmMatch) {
    const fm = fmMatch[1];
    body = fmMatch[2].trim();
    for (const line of fm.split(/\r?\n/)) {
      const kv = line.match(/^([a-zA-Z0-9_-]+)\s*:\s*(.+)$/);
      if (!kv) continue;
      const key = kv[1].toLowerCase();
      const val = kv[2].trim().replace(/^["']|["']$/g, "");
      if (key === "name" && val) name = val;
      if (key === "description" && val) description = val;
      if ((key === "argument-hint" || key === "argument_hint" || key === "args") && val) {
        argumentHint = val;
      }
    }
  }

  if (!description) {
    const firstTextLine = body
      .split(/\r?\n/)
      .map((l) => l.replace(/^#+\s*/, "").trim())
      .find((l) => l.length > 0);
    description = firstTextLine ? firstTextLine.slice(0, 110) : `Run /${name}`;
  }

  return { name, description, argumentHint, body };
}

/**
 * Parses Gemini CLI `.toml` custom command files (`description` + `prompt`).
 */
export function parseGeminiTomlCommand(
  raw: string,
  fallbackName: string,
): {
  description: string;
  prompt: string;
} {
  const content = raw.replace(/^\uFEFF/, "");
  const descMatch = content.match(/^\s*description\s*=\s*"([^"]*)"/m);
  const description = descMatch?.[1]?.trim() || `Run /${fallbackName}`;

  const tripleDouble = content.match(/^\s*prompt\s*=\s*"""([\s\S]*?)"""/m);
  if (tripleDouble) {
    return { description, prompt: tripleDouble[1].trim() };
  }
  const tripleSingle = content.match(/^\s*prompt\s*=\s*'''([\s\S]*?)'''/m);
  if (tripleSingle) {
    return { description, prompt: tripleSingle[1].trim() };
  }
  const singleLine = content.match(/^\s*prompt\s*=\s*"((?:[^"\\]|\\.)*)"/m);
  if (singleLine) {
    return {
      description,
      prompt: singleLine[1].replace(/\\n/g, "\n").replace(/\\"/g, '"').trim(),
    };
  }
  return { description, prompt: content.trim() };
}

/**
 * Expands `{{args}}`, `$ARGUMENTS`, or positional `$1`..`$9` placeholders in a command template.
 */
export function expandCommandTemplate(template: string, rawArgs: string): string {
  const args = rawArgs.trim();
  let expanded = template;
  let hadPlaceholder = false;

  if (/\{\{\s*args\s*\}\}/i.test(expanded)) {
    hadPlaceholder = true;
    expanded = expanded.replace(/\{\{\s*args\s*\}\}/gi, args);
  }
  if (/\$ARGUMENTS\b/.test(expanded)) {
    hadPlaceholder = true;
    expanded = expanded.replace(/\$ARGUMENTS\b/g, args);
  }

  const parts = args ? args.split(/\s+/) : [];
  if (/\$[1-9]\b/.test(expanded)) {
    hadPlaceholder = true;
    expanded = expanded.replace(/\$([1-9])\b/g, (_, idxStr: string) => {
      const idx = Number(idxStr) - 1;
      return parts[idx] ?? "";
    });
  }

  if (!hadPlaceholder && args) {
    return `${expanded.trim()}\n\n${args}`;
  }
  return expanded.trim();
}

function walkFiles(dir: string, maxDepth = 4): string[] {
  if (!dir || !existsSync(dir)) return [];
  const results: string[] = [];

  const visit = (current: string, depth: number) => {
    if (depth > maxDepth) return;
    let entries: string[];
    try {
      entries = readdirSync(current);
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.startsWith(".") || entry === "node_modules") continue;
      const full = join(current, entry);
      try {
        const st = statSync(full);
        if (st.isDirectory()) {
          visit(full, depth + 1);
        } else if (st.isFile() && st.size <= 128 * 1024) {
          results.push(full);
        }
      } catch {
        // skip unreadable entries
      }
    }
  };

  visit(dir, 0);
  return results;
}

function scanMarkdownCommandDir(
  rootDir: string,
  providerId: string,
  source: "project" | "user",
  executionMode: DaemonSlashExecutionMode,
  separator: ":" | "/" = ":",
): DaemonSlashCommand[] {
  const out: DaemonSlashCommand[] = [];
  for (const file of walkFiles(rootDir)) {
    if (extname(file).toLowerCase() !== ".md") continue;
    const rel = relative(rootDir, file).replace(/\\/g, "/");
    const defaultName = rel.replace(/\.md$/i, "").split("/").join(separator);
    try {
      const raw = readFileSync(file, "utf8");
      const parsed = parseMarkdownCommand(raw, defaultName);
      out.push({
        id: `${providerId}:${source}:${defaultName}`,
        providerId,
        name: defaultName,
        description: parsed.description,
        argumentHint: parsed.argumentHint,
        source,
        executionMode,
        template: parsed.body,
      });
    } catch {
      // ignore malformed file
    }
  }
  return out;
}

function scanGeminiTomlDir(
  rootDir: string,
  providerId: string,
  source: "project" | "user",
): DaemonSlashCommand[] {
  const out: DaemonSlashCommand[] = [];
  for (const file of walkFiles(rootDir)) {
    if (extname(file).toLowerCase() !== ".toml") continue;
    const rel = relative(rootDir, file).replace(/\\/g, "/");
    const cmdName = rel.replace(/\.toml$/i, "").split("/").join(":");
    try {
      const raw = readFileSync(file, "utf8");
      const parsed = parseGeminiTomlCommand(raw, cmdName);
      out.push({
        id: `${providerId}:${source}:${cmdName}`,
        providerId,
        name: cmdName,
        description: parsed.description,
        argumentHint: /\{\{\s*args\s*\}\}/i.test(parsed.prompt) ? "<args>" : undefined,
        source,
        executionMode: "expand-prompt",
        template: parsed.prompt,
      });
    } catch {
      // ignore malformed TOML
    }
  }
  return out;
}

function scanSkillsDir(
  skillsRoot: string,
  providerId: string,
  executionMode: DaemonSlashExecutionMode,
): DaemonSlashCommand[] {
  if (!skillsRoot || !existsSync(skillsRoot)) return [];
  const out: DaemonSlashCommand[] = [];
  let entries: string[];
  try {
    entries = readdirSync(skillsRoot);
  } catch {
    return [];
  }

  for (const entry of entries) {
    const skillMd = join(skillsRoot, entry, "SKILL.md");
    if (!existsSync(skillMd)) continue;
    try {
      const raw = readFileSync(skillMd, "utf8");
      const parsed = parseMarkdownCommand(raw, entry);
      const skillName = parsed.name || entry;
      out.push({
        id: `${providerId}:skill:${skillName}`,
        providerId,
        name: skillName,
        description: parsed.description,
        argumentHint: parsed.argumentHint,
        source: "skill",
        executionMode,
        template: parsed.body,
      });
    } catch {
      // skip unreadable skill
    }
  }
  return out;
}

function scanOpenCodeJsonConfig(cwd: string): DaemonSlashCommand[] {
  const candidates = [join(cwd, "opencode.json"), join(cwd, ".opencode", "opencode.json")];
  const out: DaemonSlashCommand[] = [];
  for (const cfgPath of candidates) {
    if (!existsSync(cfgPath)) continue;
    try {
      const raw = readFileSync(cfgPath, "utf8");
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      const cmdMap =
        (parsed.command as Record<string, Record<string, unknown>> | undefined) ??
        (parsed.commands as Record<string, Record<string, unknown>> | undefined);
      if (!cmdMap || typeof cmdMap !== "object") continue;
      for (const [name, def] of Object.entries(cmdMap)) {
        if (!def || typeof def !== "object") continue;
        out.push({
          id: `opencode:project:${name}`,
          providerId: "opencode",
          name,
          description:
            typeof def.description === "string" ? def.description : `OpenCode command /${name}`,
          source: "project",
          executionMode: "cli-command-flag",
          template: typeof def.template === "string" ? def.template : undefined,
        });
      }
    } catch {
      // ignore non-strict JSONC or unreadable files
    }
  }
  return out;
}

function scanDiskCommands(providerKey: string, cwd?: string): DaemonSlashCommand[] {
  const home = homedir();
  const discovered: DaemonSlashCommand[] = [];

  if (providerKey === "claude-code") {
    if (cwd) {
      discovered.push(
        ...scanMarkdownCommandDir(join(cwd, ".claude", "commands"), "claude-code", "project", "cli-native", ":"),
        ...scanSkillsDir(join(cwd, ".claude", "skills"), "claude-code", "cli-native"),
      );
    }
    discovered.push(
      ...scanMarkdownCommandDir(join(home, ".claude", "commands"), "claude-code", "user", "cli-native", ":"),
      ...scanSkillsDir(join(home, ".claude", "skills"), "claude-code", "cli-native"),
    );
  } else if (providerKey === "gemini") {
    if (cwd) {
      discovered.push(
        ...scanGeminiTomlDir(join(cwd, ".gemini", "commands"), "gemini", "project"),
        ...scanSkillsDir(join(cwd, ".gemini", "skills"), "gemini", "expand-prompt"),
      );
    }
    discovered.push(
      ...scanGeminiTomlDir(join(home, ".gemini", "commands"), "gemini", "user"),
      ...scanSkillsDir(join(home, ".gemini", "skills"), "gemini", "expand-prompt"),
    );
  } else if (providerKey === "opencode") {
    if (cwd) {
      discovered.push(
        ...scanMarkdownCommandDir(join(cwd, ".opencode", "commands"), "opencode", "project", "cli-command-flag", "/"),
        ...scanMarkdownCommandDir(join(cwd, ".opencode", "command"), "opencode", "project", "cli-command-flag", "/"),
        ...scanOpenCodeJsonConfig(cwd),
      );
    }
    discovered.push(
      ...scanMarkdownCommandDir(join(home, ".config", "opencode", "commands"), "opencode", "user", "cli-command-flag", "/"),
    );
  } else if (providerKey === "codex") {
    if (cwd) {
      discovered.push(...scanSkillsDir(join(cwd, ".agents", "skills"), "codex", "expand-prompt"));
    }
    discovered.push(
      ...scanSkillsDir(join(home, ".agents", "skills"), "codex", "expand-prompt"),
      ...scanSkillsDir(join(home, ".codex", "skills"), "codex", "expand-prompt"),
      ...scanMarkdownCommandDir(join(home, ".codex", "prompts"), "codex", "user", "expand-prompt", ":"),
    );
  } else if (providerKey === "antigravity") {
    if (cwd) {
      discovered.push(
        ...scanMarkdownCommandDir(join(cwd, ".agent", "workflows"), "antigravity", "project", "expand-prompt", "/"),
        ...scanSkillsDir(join(cwd, ".agents", "skills"), "antigravity", "expand-prompt"),
      );
    }
    discovered.push(
      ...scanSkillsDir(join(home, ".gemini", "antigravity", "skills"), "antigravity", "expand-prompt"),
    );
  }

  return discovered;
}

/**
 * Automatically discovers and merges all commands for a provider:
 * precedence = project > user > skill > live CLI session > minimal builtin seed.
 */
export function discoverCommandsForProvider(
  provider: string,
  cwd?: string,
  liveSessionCommands: string[] = [],
  liveSessionSkills: string[] = [],
): DaemonSlashCommand[] {
  const providerKey = normalizeProviderKey(provider);
  const cacheKey = `${providerKey}::${cwd ?? ""}`;
  const now = Date.now();

  let diskCommands: DaemonSlashCommand[];
  const cached = discoveryCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    diskCommands = cached.commands;
  } else {
    diskCommands = scanDiskCommands(providerKey, cwd);
    discoveryCache.set(cacheKey, {
      expiresAt: now + CACHE_TTL_MS,
      commands: diskCommands,
    });
  }

  const byName = new Map<string, DaemonSlashCommand>();
  const put = (cmd: DaemonSlashCommand) => {
    const key = cmd.name.toLowerCase();
    if (!byName.has(key)) {
      byName.set(key, cmd);
    }
  };

  // 1. Project & User & Skill commands on disk (highest priority, carry rich descriptions & templates)
  for (const cmd of diskCommands) {
    put(cmd);
  }

  // 2. Live runtime commands discovered from CLI init events (e.g. Claude `system/init`)
  for (const rawName of liveSessionCommands) {
    const clean = rawName.replace(/^\//, "").trim();
    if (!clean) continue;
    put({
      id: `${providerKey}:session:${clean}`,
      providerId: providerKey,
      name: clean,
      description: `Live ${providerKey} CLI command`,
      source: "session",
      executionMode: providerKey === "opencode" ? "cli-command-flag" : "cli-native",
    });
  }

  for (const rawSkill of liveSessionSkills) {
    const clean = rawSkill.replace(/^\//, "").trim();
    if (!clean) continue;
    put({
      id: `${providerKey}:skill:${clean}`,
      providerId: providerKey,
      name: clean,
      description: `Live ${providerKey} skill`,
      source: "skill",
      executionMode: "cli-native",
    });
  }

  // 3. Minimal verified built-in seed (fallback before first live session)
  for (const seed of MINIMAL_BUILTIN_SEEDS[providerKey] ?? []) {
    put({
      id: `${providerKey}:builtin:${seed.name}`,
      providerId: providerKey,
      name: seed.name,
      description: seed.description,
      argumentHint: seed.argumentHint,
      source: "builtin",
      executionMode: seed.executionMode,
    });
  }

  return Array.from(byName.values()).sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Resolves a leading `/command [args]` prompt against the provider's discovered commands
 * so each CLI executes it accurately (native pass-through, `--command` flag, or template expansion).
 */
export function resolveSlashCommandExecution(
  rawPrompt: string,
  provider: string,
  cwd?: string,
  liveSessionCommands: string[] = [],
  liveSessionSkills: string[] = [],
): ResolvedSlashExecution {
  const trimmed = rawPrompt.trim();
  const match = trimmed.match(/^\/([^\s]+)(?:\s+([\s\S]*))?$/);
  if (!match) {
    return { matched: null, effectivePrompt: rawPrompt };
  }

  const cmdName = match[1].toLowerCase();
  const args = (match[2] ?? "").trim();
  const commands = discoverCommandsForProvider(
    provider,
    cwd,
    liveSessionCommands,
    liveSessionSkills,
  );
  const found = commands.find((c) => c.name.toLowerCase() === cmdName);
  if (!found) {
    return { matched: null, effectivePrompt: rawPrompt };
  }

  if (found.executionMode === "cli-command-flag") {
    return {
      matched: found,
      effectivePrompt: args,
      commandFlag: found.name,
    };
  }

  if (found.executionMode === "expand-prompt" && found.template) {
    return {
      matched: found,
      effectivePrompt: expandCommandTemplate(found.template, args),
    };
  }

  return {
    matched: found,
    effectivePrompt: rawPrompt,
  };
}
