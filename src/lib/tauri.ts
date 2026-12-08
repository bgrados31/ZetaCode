import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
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
 * Installs a provider CLI through its official channel (winget on Windows, vendor scripts or
 * npm elsewhere). Rejects with a message starting `UNSUPPORTED:` when only the vendor's
 * download page can install it on this system.
 */
export async function installProviderCliNative(providerId: string): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  await invoke<void>("install_provider_cli", { providerId });
  return true;
}

/** Ids of the supported code editors whose launcher is installed on this PC. */
export async function detectEditorsNative(): Promise<string[]> {
  if (!isTauriRuntime()) return [];
  return invoke<string[]>("detect_editors").catch(() => []);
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
 * Opens a local folder or file's parent directory in the native OS file manager.
 */
export async function showInExplorerNative(path: string): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  await invoke<void>("show_in_explorer", { path });
  return true;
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

// ============================================================================
// Integrated Terminal, Project File Explorer, GitHub CLI & Git Source Control
// ============================================================================

export interface TerminalOutputPayload {
  sessionId: string;
  stream: "stdout" | "stderr";
  text: string;
}

export interface TerminalExitPayload {
  sessionId: string;
  exitCode: number;
  cwd: string;
  durationMs: number;
}

export interface TerminalExecResult {
  exitCode: number;
  cwd: string;
  durationMs: number;
}

export async function terminalExecNative(
  sessionId: string,
  command: string,
  cwd: string,
): Promise<TerminalExecResult | null> {
  if (!isTauriRuntime()) return null;
  return invoke<TerminalExecResult>("terminal_exec", { sessionId, command, cwd });
}

export async function terminalKillNative(sessionId: string): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  return invoke<boolean>("terminal_kill", { sessionId });
}

export interface TerminalCompletion {
  value: string;
  label: string;
  kind: "dir" | "file" | "command" | "script";
}

export interface TerminalCompleteResponse {
  replaceFrom: number;
  items: TerminalCompletion[];
}

export async function terminalCompleteNative(
  cwd: string,
  input: string,
): Promise<TerminalCompleteResponse | null> {
  if (!isTauriRuntime()) return null;
  return invoke<TerminalCompleteResponse>("terminal_complete", {
    cwd,
    input,
  });
}

export async function onTerminalOutput(
  handler: (payload: TerminalOutputPayload) => void,
): Promise<UnlistenFn | null> {
  if (!isTauriRuntime()) return null;
  return listen<TerminalOutputPayload>("terminal-output", (event) => {
    handler(event.payload);
  });
}

export async function onTerminalExit(
  handler: (payload: TerminalExitPayload) => void,
): Promise<UnlistenFn | null> {
  if (!isTauriRuntime()) return null;
  return listen<TerminalExitPayload>("terminal-exit", (event) => {
    handler(event.payload);
  });
}

export interface ProjectFileEntry {
  name: string;
  relativePath: string;
  isDir: boolean;
  size: number;
}

export interface ProjectFileContent {
  relativePath: string;
  content: string;
  truncated: boolean;
  isBinary: boolean;
  size: number;
  lineCount: number;
}

export async function listProjectFilesNative(
  repoPath: string,
  subPath?: string,
): Promise<ProjectFileEntry[]> {
  if (!isTauriRuntime()) return [];
  return invoke<ProjectFileEntry[]>("list_project_files", {
    repoPath,
    subPath: subPath ?? null,
  });
}

export async function readProjectFileNative(
  repoPath: string,
  relativePath: string,
): Promise<ProjectFileContent | null> {
  if (!isTauriRuntime()) return null;
  return invoke<ProjectFileContent>("read_project_file", {
    repoPath,
    relativePath,
  });
}

export type GitHubErrorKind =
  | "gh_missing"
  | "not_authenticated"
  | "no_remote"
  | "gh_error";

export interface GitHubPullRequest {
  number: number;
  title: string;
  state: string;
  author: string;
  headRefName: string;
  baseRefName: string;
  url: string;
  updatedAt: string;
  isDraft: boolean;
  reviewDecision: string;
  additions: number;
  deletions: number;
  labels: string[];
}

export interface GitHubIssue {
  number: number;
  title: string;
  state: string;
  author: string;
  url: string;
  updatedAt: string;
  labels: string[];
  commentsCount: number;
}

export interface GitHubListResponse<T> {
  ok: boolean;
  errorKind: GitHubErrorKind | null;
  message: string | null;
  items: T[];
}

export async function listGitHubPrsNative(
  repoPath: string,
  state: "open" | "all" | "closed" | "merged" = "open",
): Promise<GitHubListResponse<GitHubPullRequest> | null> {
  if (!isTauriRuntime()) return null;
  return invoke<GitHubListResponse<GitHubPullRequest>>("list_github_prs", {
    repoPath,
    state,
  });
}

export async function listGitHubIssuesNative(
  repoPath: string,
  state: "open" | "all" | "closed" = "open",
): Promise<GitHubListResponse<GitHubIssue> | null> {
  if (!isTauriRuntime()) return null;
  return invoke<GitHubListResponse<GitHubIssue>>("list_github_issues", {
    repoPath,
    state,
  });
}

export async function checkoutGitHubPrNative(
  repoPath: string,
  prNumber: number,
): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  return invoke<string>("checkout_github_pr", { repoPath, prNumber });
}

export interface GitCommitInfo {
  hash: string;
  message: string;
  author: string;
  relativeDate: string;
}

export interface GitStatusSummary {
  branch: string;
  ahead: number;
  behind: number;
  changedCount: number;
  recentCommits: GitCommitInfo[];
}

export async function getGitStatusSummaryNative(
  repoPath: string,
): Promise<GitStatusSummary | null> {
  if (!isTauriRuntime()) return null;
  return invoke<GitStatusSummary>("get_git_status_summary", { repoPath });
}

export async function gitCommitAllNative(
  repoPath: string,
  message: string,
  push: boolean,
): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  return invoke<string>("git_commit_all", { repoPath, message, push });
}

export interface SearchMatch {
  file: string;
  line: number;
  column: number;
  text: string;
}

export interface LocalPort {
  port: number;
  url: string;
  label: string;
}

export async function writeProjectFileNative(
  repoPath: string,
  relativePath: string,
  content: string,
): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  await invoke<void>("write_project_file", {
    repoPath,
    relativePath,
    content,
  });
  return true;
}

export async function searchProjectFilesNative(
  repoPath: string,
  query: string,
  caseSensitive = false,
): Promise<SearchMatch[]> {
  if (!isTauriRuntime()) return [];
  return invoke<SearchMatch[]>("search_project_files", {
    repoPath,
    query,
    caseSensitive,
  });
}

export async function detectLocalPortsNative(): Promise<LocalPort[]> {
  if (!isTauriRuntime()) return [];
  return invoke<LocalPort[]>("detect_local_ports");
}

export async function createGitCheckpointNative(
  repoPath: string,
  label: string,
): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  return invoke<string>("create_git_checkpoint", { repoPath, label });
}

export async function restoreGitCheckpointNative(
  repoPath: string,
  hash: string,
): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  return invoke<string>("restore_git_checkpoint", { repoPath, hash });
}

export async function sendOsNotificationNative(
  title: string,
  body: string,
): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke<void>("send_os_notification", { title, body });
}

export interface AppUpdateInfo {
  currentVersion: string;
  latestVersion: string;
  updateAvailable: boolean;
  releaseUrl: string;
  releaseNotes: string | null;
  publishedAt: string | null;
  message: string;
}

export async function checkAppUpdateNative(): Promise<AppUpdateInfo> {
  if (isTauriRuntime()) {
    return invoke<AppUpdateInfo>("check_app_update");
  }
  return {
    currentVersion: __APP_VERSION__,
    latestVersion: __APP_VERSION__,
    updateAvailable: false,
    releaseUrl: "https://github.com/bgrados31/ZetaCode/releases",
    releaseNotes: null,
    publishedAt: null,
    message: "Update check runs natively in the ZetaCode desktop app.",
  };
}

export interface AppUpdateProgress {
  phase: "downloading" | "verifying" | "installing";
  downloaded: number;
  total: number;
}

/**
 * Downloads the latest release for this platform, checks its sha256, and restarts into the
 * installer. Rejects with `UNSUPPORTED:<release url>` when this install kind can't self-update.
 */
export async function installAppUpdateNative(
  onProgress: (p: AppUpdateProgress) => void,
): Promise<void> {
  const unlisten = await listen<AppUpdateProgress>("app-update-progress", (e) =>
    onProgress(e.payload),
  );
  try {
    await invoke<void>("install_app_update");
  } finally {
    unlisten();
  }
}

export interface ProviderUpdateInfo {
  id: string;
  displayName: string;
  currentVersion: string;
  latestVersion: string;
  updateAvailable: boolean;
  packageName: string | null;
}

export async function checkProviderUpdatesNative(): Promise<ProviderUpdateInfo[]> {
  if (!isTauriRuntime()) return [];
  return invoke<ProviderUpdateInfo[]>("check_provider_updates");
}

export async function updateProviderCliNative(providerId: string): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  return invoke<string>("update_provider_cli", { providerId });
}

export interface GitHubAuthStatus {
  installed: boolean;
  authenticated: boolean;
  username: string | null;
}

export interface GitHubRepoItem {
  nameWithOwner: string;
  name: string;
  description: string | null;
  isPrivate: boolean;
  updatedAt: string | null;
  url: string;
  primaryLanguage: string | null;
  defaultBranch: string | null;
}

export async function getGitHubAuthStatusNative(): Promise<GitHubAuthStatus> {
  if (!isTauriRuntime()) {
    return { installed: false, authenticated: false, username: null };
  }
  return invoke<GitHubAuthStatus>("get_github_auth_status");
}

export async function listGitHubReposNative(limit = 60): Promise<GitHubRepoItem[]> {
  if (!isTauriRuntime()) return [];
  return invoke<GitHubRepoItem[]>("list_github_repos", { limit });
}

export interface ProviderIdentity {
  signedIn: boolean;
  email: string | null;
  plan: string | null;
  detail: string | null;
  supported: boolean;
}

/** Who a provider CLI is signed in as (default login, or an isolated ZetaCode profile). */
export async function getProviderIdentityNative(
  providerId: string,
  profileDir?: string,
): Promise<ProviderIdentity | null> {
  if (!isTauriRuntime()) return null;
  return invoke<ProviderIdentity>("get_provider_identity", {
    providerId,
    profileDir: profileDir ?? null,
  });
}

/** Opens the provider's official sign-in flow (browser OAuth) scoped to a profile. */
export async function launchProviderLoginNative(
  providerId: string,
  profileDir?: string,
): Promise<void> {
  if (!isTauriRuntime()) throw new Error("Signing in requires the ZetaCode desktop app.");
  await invoke("launch_provider_login", { providerId, profileDir: profileDir ?? null });
}

/** Deletes an isolated ZetaCode profile directory (and the login stored inside it). */
export async function removeProviderProfileNative(profileDir: string): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("remove_provider_profile", { profileDir });
}

export interface GitHubAccount {
  host: string;
  username: string;
  active: boolean;
}

export interface GitIdentity {
  name: string | null;
  email: string | null;
}

export async function listGitHubAccountsNative(): Promise<GitHubAccount[]> {
  if (!isTauriRuntime()) return [];
  return invoke<GitHubAccount[]>("list_github_accounts");
}

export async function switchGitHubAccountNative(username: string): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("switch_github_account", { username });
}

export async function logoutGitHubAccountNative(username: string): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("logout_github_account", { username });
}

export async function getGitIdentityNative(): Promise<GitIdentity> {
  if (!isTauriRuntime()) return { name: null, email: null };
  return invoke<GitIdentity>("get_git_identity");
}

export async function setGitIdentityNative(name: string, email: string): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("set_git_identity", { name, email });
}

export async function launchGitHubAuthNative(): Promise<"terminal" | "install_gh" | null> {
  if (!isTauriRuntime()) return null;
  const res = await invoke<string>("launch_github_auth");
  return res === "install_gh" ? "install_gh" : "terminal";
}

// ── Chat attachments ──

/** Saves pasted bytes under ~/.zetacode/attachments and returns the absolute path. */
export async function saveChatAttachmentNative(dataBase64: string, extension: string): Promise<string> {
  if (!isTauriRuntime()) throw new Error("Attachments require the ZetaCode desktop app");
  return invoke<string>("save_chat_attachment", { dataBase64, extension });
}

/** `data:` URL thumbnail for a local image path (null outside the desktop app or on error). */
export async function readImageDataUrlNative(path: string): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  try {
    return await invoke<string>("read_image_data_url", { path });
  } catch {
    return null;
  }
}

/** Opens a local file or folder with the OS default app. */
export async function openPathDefaultNative(path: string): Promise<void> {
  if (!isTauriRuntime()) throw new Error("Opening files requires the ZetaCode desktop app");
  await invoke<void>("open_path_default", { path });
}

// ── In-app sign-in sessions (no external terminal windows) ──

export interface LoginSessionOutputPayload {
  id: string;
  text: string;
}

export interface LoginSessionExitPayload {
  id: string;
  code: number | null;
}

export async function startLoginSessionNative(
  kind: "github" | "provider",
  providerId?: string,
  profileDir?: string,
): Promise<string> {
  if (!isTauriRuntime()) {
    throw new Error("In-app sign-in requires the ZetaCode desktop app");
  }
  return invoke<string>("start_login_session", {
    kind,
    providerId: providerId ?? null,
    profileDir: profileDir ?? null,
  });
}

export async function loginSessionInputNative(id: string, text: string): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke<void>("login_session_input", { id, text });
}

export async function loginSessionCancelNative(id: string): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke<void>("login_session_cancel", { id });
}

export async function onLoginSessionOutput(
  handler: (payload: LoginSessionOutputPayload) => void,
): Promise<UnlistenFn | null> {
  if (!isTauriRuntime()) return null;
  return listen<LoginSessionOutputPayload>("login-session-output", (event) => {
    handler(event.payload);
  });
}

export async function onLoginSessionExit(
  handler: (payload: LoginSessionExitPayload) => void,
): Promise<UnlistenFn | null> {
  if (!isTauriRuntime()) return null;
  return listen<LoginSessionExitPayload>("login-session-exit", (event) => {
    handler(event.payload);
  });
}
