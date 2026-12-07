import { invoke } from "@tauri-apps/api/core";
import type { FileChange } from "../core/contracts/types";
import type { ExternalEditor } from "../core/store/useSettingsStore";

export interface GitWorktreeInfo {
  path: string;
  branch: string;
  isMain: boolean;
}

export interface DetectedProviderCli {
  id: string;
  installed: boolean;
  source: "system" | "managed" | "none";
  version: string | null;
  executablePath: string | null;
}

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

/**
 * Scans system PATH and `~/.zetacode/runtimes` for installed agent CLIs via Rust.
 */
export async function detectInstalledProviders(): Promise<DetectedProviderCli[] | null> {
  if (!isTauriRuntime()) return null;
  return invoke<DetectedProviderCli[]>("detect_installed_providers");
}

/**
 * Creates an isolated multi-account profile directory (`~/.zetacode/profiles/...`) via Rust.
 */
export async function createProviderProfileDir(
  providerId: string,
  profileId: string,
): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  return invoke<string>("create_provider_profile", { providerId, profileId });
}

/**
 * Installs a provider CLI cleanly into `~/.zetacode/runtimes/<provider>` via Rust.
 */
export async function installManagedProviderCli(
  providerId: string,
): Promise<DetectedProviderCli | null> {
  if (!isTauriRuntime()) return null;
  return invoke<DetectedProviderCli>("install_managed_provider", { providerId });
}

/**
 * Cleanly removes `~/.zetacode/runtimes/<provider>` via Rust.
 */
export async function uninstallManagedProviderCli(
  providerId: string,
): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  await invoke("uninstall_managed_provider", { providerId });
  return true;
}

/**
 * Creates a real isolated Git worktree for parallel agent execution via Rust.
 */
export async function createLocalGitWorktree(
  repoPath: string,
  branchName: string,
): Promise<GitWorktreeInfo | null> {
  if (!isTauriRuntime()) return null;
  return invoke<GitWorktreeInfo>("create_git_worktree", { repoPath, branchName });
}

/**
 * Removes an isolated Git worktree cleanly via Rust.
 */
export async function removeLocalGitWorktree(
  repoPath: string,
  worktreePath: string,
): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  await invoke("remove_git_worktree", { repoPath, worktreePath });
  return true;
}

/**
 * Ensures the detached local `ZetaDaemon` is running on the given port (default 3774).
 */
export async function ensureLocalDaemon(port = 3774): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  return invoke<boolean>("ensure_daemon_running", { port });
}

/**
 * Exits ZetaCode completely (bypasses hide-to-tray on close).
 */
export async function quitZetaApp(): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("quit_app");
}

/**
 * Opens `~/.zetacode` in the native OS file explorer.
 */
export async function openZetaDataFolder(): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  return invoke<string>("open_data_folder");
}

/**
 * Opens a local file or folder in the user's configured external editor via Rust.
 */
export async function openInExternalEditor(
  path: string,
  editor: ExternalEditor,
): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  await invoke("open_in_editor", { path, editor });
  return true;
}

/**
 * Reads live Git status & unified diffs from a local repository via Rust.
 */
export async function getLocalGitDiffs(repoPath: string): Promise<FileChange[]> {
  if (!isTauriRuntime()) return [];
  return invoke<FileChange[]>("get_git_diffs", { repoPath });
}

/**
 * Lists Git worktrees for a local repository via Rust.
 */
export async function listLocalGitWorktrees(
  repoPath: string,
): Promise<GitWorktreeInfo[]> {
  if (!isTauriRuntime()) return [];
  return invoke<GitWorktreeInfo[]>("list_git_worktrees", { repoPath });
}

export interface McpTestResult {
  ok: boolean;
  summary: string;
  tools: string[];
  bridgeReachable: boolean | null;
  stderr: string | null;
}

export interface ImportedMcpServer {
  name: string;
  transport: "stdio" | "http";
  target: string;
  source: string;
}

/**
 * Tests an MCP server via Rust: checks PATH binaries, pings optional local bridge ports
 * (e.g. Blender :9876), and runs a real JSON-RPC `initialize` + `tools/list` handshake.
 */
export async function testMcpServerNative(
  transport: "stdio" | "http",
  target: string,
  localPort?: number,
): Promise<McpTestResult | null> {
  if (!isTauriRuntime()) return null;
  return invoke<McpTestResult>("test_mcp_server", {
    transport,
    target,
    localPort: localPort ?? null,
  });
}

/**
 * Imports existing MCP server definitions from Claude Desktop, Claude Code, Cursor, VS Code, and Windsurf.
 */
export async function importLocalMcpConfigs(): Promise<ImportedMcpServer[] | null> {
  if (!isTauriRuntime()) return null;
  return invoke<ImportedMcpServer[]>("import_local_mcp_configs");
}

/**
 * Prevents the laptop from sleeping while allowing the screen to turn off (`ES_SYSTEM_REQUIRED`).
 */
export async function setKeepAwakeNative(enabled: boolean): Promise<boolean> {
  if (!isTauriRuntime()) return enabled;
  return invoke<boolean>("set_keep_awake", { enabled });
}
