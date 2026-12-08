import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join, resolve } from "node:path";

/**
 * ACP agents the user added: from the official registry (installed on demand) or a manual
 * local command. Stored in `~/.zetacode/acp-agents.json`; harness ids are `acp:<id>`.
 */
export interface AcpAgentConfig {
  id: string;
  name: string;
  description?: string;
  icon?: string;
  version?: string;
  source: "registry" | "manual";
  command: string;
  args: string[];
  env?: Record<string, string>;
}

/** One entry of the official registry (subset we use). */
export interface AcpRegistryAgent {
  id: string;
  name: string;
  version: string;
  description?: string;
  icon?: string;
  website?: string;
  repository?: string;
  distribution: {
    binary?: Record<string, { archive: string; cmd: string; args?: string[]; env?: Record<string, string>; sha256?: string }>;
    npx?: { package: string; args?: string[]; env?: Record<string, string> };
    uvx?: { package: string; args?: string[]; env?: Record<string, string> };
  };
}

export const ACP_REGISTRY_URL = "https://cdn.agentclientprotocol.com/registry/v1/latest/registry.json";
const ROOT = join(homedir(), ".zetacode");
const STORE = join(ROOT, "acp-agents.json");

export function listAcpAgents(): AcpAgentConfig[] {
  try {
    const parsed = JSON.parse(readFileSync(STORE, "utf8")) as unknown;
    return Array.isArray(parsed) ? (parsed as AcpAgentConfig[]) : [];
  } catch {
    return [];
  }
}

function saveAgents(agents: AcpAgentConfig[]): void {
  mkdirSync(ROOT, { recursive: true });
  writeFileSync(STORE, JSON.stringify(agents, null, 2), "utf8");
}

export function getAcpAgent(id: string): AcpAgentConfig | undefined {
  return listAcpAgents().find((a) => a.id === id);
}

export function upsertAcpAgent(agent: AcpAgentConfig): AcpAgentConfig {
  saveAgents([...listAcpAgents().filter((a) => a.id !== agent.id), agent]);
  return agent;
}

export function removeAcpAgent(id: string): void {
  saveAgents(listAcpAgents().filter((a) => a.id !== id));
}

let registryCache: { at: number; agents: AcpRegistryAgent[] } | null = null;

export async function fetchAcpRegistry(): Promise<AcpRegistryAgent[]> {
  if (registryCache && Date.now() - registryCache.at < 60 * 60 * 1000) return registryCache.agents;
  const res = await fetch(ACP_REGISTRY_URL, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`ACP registry unavailable (${res.status})`);
  const body = (await res.json()) as { agents?: AcpRegistryAgent[] };
  const agents = (body.agents ?? []).filter((a) => a && a.id && a.name && a.distribution);
  registryCache = { at: Date.now(), agents };
  return agents;
}

/** Registry platform key for this machine (glibc assumed on Linux). */
function platformKey(): string {
  const os = process.platform === "win32" ? "windows" : process.platform === "darwin" ? "darwin" : "linux";
  const arch = process.arch === "arm64" ? "aarch64" : "x86_64";
  return `${os}-${arch}`;
}

function safeId(id: string): string {
  return id.replace(/[^a-zA-Z0-9._-]/g, "_");
}

async function installBinary(
  entry: AcpRegistryAgent,
  dist: { archive: string; cmd: string; sha256?: string },
): Promise<string> {
  const dir = join(ROOT, "acp", safeId(entry.id), safeId(entry.version));
  const cmdPath = resolve(dir, dist.cmd);
  if (!cmdPath.startsWith(resolve(dir))) throw new Error("Registry entry points outside its folder");
  if (existsSync(cmdPath)) return cmdPath;
  mkdirSync(dir, { recursive: true });

  const res = await fetch(dist.archive, { signal: AbortSignal.timeout(180_000) });
  if (!res.ok) throw new Error(`Download failed (${res.status}) for ${entry.name}`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (dist.sha256) {
    const hash = new Bun.CryptoHasher("sha256").update(bytes).digest("hex");
    if (hash.toLowerCase() !== dist.sha256.toLowerCase()) throw new Error(`Checksum mismatch for ${entry.name}`);
  }

  const name = dist.archive.split("?")[0].split("/").pop() ?? "download";
  const isArchive = /\.(zip|tar\.gz|tgz|tar\.bz2|tbz2)$/i.test(name);
  if (isArchive) {
    const archivePath = join(dir, name);
    writeFileSync(archivePath, bytes);
    // tar ships with Windows 10+ and reads zip as well as tarballs.
    const out = Bun.spawnSync(["tar", "-xf", archivePath, "-C", dir], { windowsHide: true, stderr: "pipe" });
    if (out.exitCode !== 0) throw new Error(`Could not extract ${name}: ${new TextDecoder().decode(out.stderr).slice(0, 200)}`);
  } else {
    writeFileSync(cmdPath, bytes);
  }
  if (!existsSync(cmdPath)) throw new Error(`${entry.name}: ${dist.cmd} not found after extracting`);
  if (process.platform !== "win32") chmodSync(cmdPath, 0o755);
  return cmdPath;
}

/**
 * Installs a registry agent for this platform. Prefers a prebuilt binary (no runtime needed),
 * then `npx` (Node.js), then `uvx` (uv).
 */
export async function addAgentFromRegistry(registryId: string): Promise<AcpAgentConfig> {
  const entry = (await fetchAcpRegistry()).find((a) => a.id === registryId);
  if (!entry) throw new Error(`Unknown ACP agent "${registryId}"`);
  const base = { id: entry.id, name: entry.name, description: entry.description, icon: entry.icon, version: entry.version, source: "registry" as const };

  const bin = entry.distribution.binary?.[platformKey()];
  if (bin) {
    const command = await installBinary(entry, bin);
    return upsertAcpAgent({ ...base, command, args: bin.args ?? [], env: bin.env });
  }
  const npx = entry.distribution.npx;
  if (npx) {
    if (!Bun.which("npx")) throw new Error(`${entry.name} needs Node.js (npx). Install Node.js LTS and try again.`);
    return upsertAcpAgent({ ...base, command: "npx", args: ["-y", npx.package, ...(npx.args ?? [])], env: npx.env });
  }
  const uvx = entry.distribution.uvx;
  if (uvx) {
    if (!Bun.which("uvx")) throw new Error(`${entry.name} needs uv (uvx). Install uv and try again.`);
    return upsertAcpAgent({ ...base, command: "uvx", args: [uvx.package, ...(uvx.args ?? [])], env: uvx.env });
  }
  throw new Error(`${entry.name} has no build for this platform`);
}

/** A local ACP command the user typed (e.g. `gemini --acp`). */
export function addManualAgent(input: { name: string; command: string; args?: string[]; env?: Record<string, string> }): AcpAgentConfig {
  const name = input.name.trim();
  const command = input.command.trim();
  if (!name || !command) throw new Error("Name and command are required");
  if (isAbsolute(command) && !existsSync(command)) throw new Error(`Command not found: ${command}`);
  const id = `local-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || Date.now()}`;
  return upsertAcpAgent({ id, name, source: "manual", command, args: input.args ?? [], env: input.env });
}
