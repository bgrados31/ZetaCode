import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, extname, join, relative } from "node:path";
import {
  getSharedSkillDirs,
  normalizeProviderKey,
  resolveProviderBinary,
  resolveProviderSpec,
} from "../drivers/providerSpecs";

export { normalizeProviderKey };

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
const INTROSPECT_TTL_MS = 60_000;
const discoveryCache = new Map<string, CacheEntry>();
const cliIntrospectCache = new Map<string, { expiresAt: number; names: string[] }>();

export function invalidateCommandCache(): void {
  discoveryCache.clear();
  cliIntrospectCache.clear();
}

/**
 * Minimal verified headless built-ins used only as a seed before live CLI discovery
 * or disk scanning populates authoritative commands.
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
  aider: [
    {
      name: "architect",
      description: "Plan architecture changes before editing code",
      argumentHint: "<request>",
      executionMode: "cli-native",
    },
    {
      name: "ask",
      description: "Ask questions about the codebase without editing files",
      argumentHint: "<question>",
      executionMode: "cli-native",
    },
  ],
  gemini: [],
  codex: [],
  antigravity: [],
  devin: [],
  cursor: [],
  grok: [],
  ollama: [],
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

const MARKDOWN_COMMAND_EXTS = new Set([".md", ".mdc", ".markdown", ".txt"]);

function scanMarkdownCommandDir(
  rootDir: string,
  providerId: string,
  source: "project" | "user",
  executionMode: DaemonSlashExecutionMode,
  separator: ":" | "/" = ":",
): DaemonSlashCommand[] {
  const out: DaemonSlashCommand[] = [];
  for (const file of walkFiles(rootDir)) {
    const ext = extname(file).toLowerCase();
    if (!MARKDOWN_COMMAND_EXTS.has(ext)) continue;
    const rel = relative(rootDir, file).replace(/\\/g, "/");
    const defaultName = rel
      .slice(0, rel.length - ext.length)
      .split("/")
      .join(separator);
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

/**
 * Recursively discovers `SKILL.md` files under any skill root (supports nested category folders
 * and the cross-provider `.agents/skills` standard).
 */
function scanSkillsDir(
  skillsRoot: string,
  providerId: string,
  executionMode: DaemonSlashExecutionMode,
): DaemonSlashCommand[] {
  if (!skillsRoot || !existsSync(skillsRoot)) return [];
  const out: DaemonSlashCommand[] = [];

  for (const file of walkFiles(skillsRoot, 4)) {
    if (basename(file).toUpperCase() !== "SKILL.MD") continue;
    const folderName = basename(dirname(file));
    if (!folderName) continue;
    try {
      const raw = readFileSync(file, "utf8");
      const parsed = parseMarkdownCommand(raw, folderName);
      const skillName = parsed.name || folderName;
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

/**
 * Runs a fast, cached CLI introspection command (e.g. `devin skills list`) when the provider spec
 * declares one, so installed CLI skills appear automatically even outside standard folders.
 */
function introspectCliSkillsSync(providerKey: string, cwd?: string): string[] {
  const spec = resolveProviderSpec(providerKey);
  if (!spec?.introspectCmd) return [];

  const cacheKey = `${providerKey}::${cwd ?? ""}`;
  const now = Date.now();
  const cached = cliIntrospectCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return cached.names;
  }

  const names: string[] = [];
  try {
    if (typeof Bun !== "undefined" && typeof Bun.spawnSync === "function") {
      const bin = resolveProviderBinary(spec);
      const argv = spec.introspectCmd(bin);
      const proc = Bun.spawnSync(argv, {
        cwd: cwd && existsSync(cwd) ? cwd : undefined,
        stdout: "pipe",
        stderr: "ignore",
        timeout: 1500,
        // Never flash a console window on Windows from the detached daemon
        windowsHide: true,
      });
      if (proc.exitCode === 0 && proc.stdout) {
        const text = new TextDecoder().decode(proc.stdout);
        for (const line of text.split(/\r?\n/)) {
          const clean = line.replace(/^[\s•*\-]+/, "").trim();
          if (!clean || clean.toLowerCase().startsWith("no skills")) continue;
          const token = clean.split(/[\s:()]+/)[0];
          if (token && /^[a-zA-Z0-9._:/-]{2,48}$/.test(token)) {
            names.push(token);
          }
        }
      }
    }
  } catch {
    // CLI not installed or timed out — ignore gracefully
  }

  cliIntrospectCache.set(cacheKey, { expiresAt: now + INTROSPECT_TTL_MS, names });
  return names;
}

function scanDiskCommands(providerKey: string, cwd?: string): DaemonSlashCommand[] {
  const home = homedir();
  const spec = resolveProviderSpec(providerKey);
  const discovered: DaemonSlashCommand[] = [];

  if (spec) {
    const skillExecMode: DaemonSlashExecutionMode =
      providerKey === "claude-code" ? "cli-native" : "expand-prompt";

    if (cwd) {
      for (const dirSpec of spec.getProjectCommandDirs(cwd)) {
        if (dirSpec.format === "toml") {
          discovered.push(...scanGeminiTomlDir(dirSpec.path, providerKey, "project"));
        } else {
          discovered.push(
            ...scanMarkdownCommandDir(
              dirSpec.path,
              providerKey,
              "project",
              dirSpec.executionMode,
              dirSpec.separator,
            ),
          );
        }
      }
      if (providerKey === "opencode") {
        discovered.push(...scanOpenCodeJsonConfig(cwd));
      }
      for (const skillDir of spec.getProjectSkillDirs(cwd)) {
        discovered.push(...scanSkillsDir(skillDir, providerKey, skillExecMode));
      }
    }

    for (const dirSpec of spec.getUserCommandDirs(home)) {
      if (dirSpec.format === "toml") {
        discovered.push(...scanGeminiTomlDir(dirSpec.path, providerKey, "user"));
      } else {
        discovered.push(
          ...scanMarkdownCommandDir(
            dirSpec.path,
            providerKey,
            "user",
            dirSpec.executionMode,
            dirSpec.separator,
          ),
        );
      }
    }
    for (const skillDir of spec.getUserSkillDirs(home)) {
      discovered.push(...scanSkillsDir(skillDir, providerKey, skillExecMode));
    }

    // Shared `.agents/skills` standard across all agent harnesses
    if (providerKey !== "ollama" && providerKey !== "aider") {
      for (const sharedDir of getSharedSkillDirs(cwd)) {
        discovered.push(...scanSkillsDir(sharedDir, providerKey, skillExecMode));
      }
    }

    // Optional live CLI introspection (e.g. `devin skills list`)
    for (const skillName of introspectCliSkillsSync(providerKey, cwd)) {
      discovered.push({
        id: `${providerKey}:skill:${skillName}`,
        providerId: providerKey,
        name: skillName,
        description: `Installed ${providerKey} skill`,
        source: "skill",
        executionMode: "cli-native",
      });
    }
  } else {
    // Unknown/custom provider still gets universal `.agents/skills` discovery
    for (const sharedDir of getSharedSkillDirs(cwd)) {
      discovered.push(...scanSkillsDir(sharedDir, providerKey, "expand-prompt"));
    }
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

  for (const cmd of diskCommands) {
    put(cmd);
  }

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
