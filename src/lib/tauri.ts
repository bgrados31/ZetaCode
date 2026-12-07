import { invoke } from "@tauri-apps/api/core";
import type { FileChange } from "../core/contracts/types";
import type { ExternalEditor } from "../core/store/useSettingsStore";

export interface GitWorktreeInfo {
  path: string;
  branch: string;
  isMain: boolean;
}

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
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
