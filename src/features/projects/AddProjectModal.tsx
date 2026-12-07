import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  FolderOpen,
  FolderPlus,
  GitBranch,
  Globe,
  Loader2,
  X,
} from "lucide-react";
import { Button, Input, Modal } from "../../components/ui";
import { useZetaStore } from "../../core/store/useZetaStore";
import { cn } from "../../lib/cn";

interface LocalProjectInfo {
  name: string;
  path: string;
  gitBranch: string;
  isGitRepo: boolean;
}

function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export function AddProjectModal() {
  const [tab, setTab] = useState<"local" | "github">("local");
  const [localPath, setLocalPath] = useState("");
  const [repoUrl, setRepoUrl] = useState("");
  const [cloneParent, setCloneParent] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const open = useZetaStore((s) => s.addProjectModalOpen);
  const setOpen = useZetaStore((s) => s.setAddProjectModalOpen);
  const projects = useZetaStore((s) => s.projects);
  const addProject = useZetaStore((s) => s.addProject);
  const createThread = useZetaStore((s) => s.createThread);
  const showToast = useZetaStore((s) => s.showToast);

  const close = () => {
    setError(null);
    setBusy(false);
    setOpen(false);
  };

  const handleBrowseNative = async () => {
    setError(null);
    if (!isTauriRuntime()) {
      setError("Native folder picker requires Tauri desktop (`bun run tauri dev`). Enter a path below instead.");
      return;
    }
    setBusy(true);
    try {
      const info = await invoke<LocalProjectInfo | null>("pick_local_folder");
      if (info) {
        await addProject({
          name: info.name,
          path: info.path,
          gitBranch: info.gitBranch,
          hasWorktrees: info.isGitRepo,
        });
        showToast(`Opened ${info.name} (${info.gitBranch})`);
        close();
      }
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleAddLocalPath = async () => {
    const trimmed = localPath.trim();
    if (!trimmed) return;
    setError(null);
    setBusy(true);

    try {
      if (isTauriRuntime()) {
        const info = await invoke<LocalProjectInfo>("inspect_local_folder", {
          path: trimmed,
        });
        await addProject({
          name: info.name,
          path: info.path,
          gitBranch: info.gitBranch,
          hasWorktrees: info.isGitRepo,
        });
        showToast(`Added ${info.name} (${info.gitBranch})`);
      } else {
        const normalized = trimmed.replace(/\\/g, "/").replace(/\/+$/, "");
        const name = normalized.split("/").pop() || "Project";
        await addProject({
          name,
          path: normalized,
          gitBranch: "main",
          hasWorktrees: true,
        });
        showToast(`Added ${name} (browser preview mode)`);
      }
      setLocalPath("");
      close();
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleCloneGithub = async () => {
    const trimmed = repoUrl.trim();
    if (!trimmed) return;
    setError(null);
    setBusy(true);

    try {
      if (isTauriRuntime()) {
        const info = await invoke<LocalProjectInfo>("clone_github_repo", {
          repoUrl: trimmed,
          parentDir: cloneParent.trim() || null,
        });
        await addProject({
          name: info.name,
          path: info.path,
          gitBranch: info.gitBranch,
          hasWorktrees: info.isGitRepo,
        });
        showToast(`Cloned ${info.name} (${info.gitBranch})`);
      } else {
        const name =
          trimmed
            .replace(/\/+$/, "")
            .split("/")
            .pop()
            ?.replace(/\.git$/, "") || "github-repo";
        await addProject({
          name,
          path: `~/Projects/${name}`,
          gitBranch: "main",
          hasWorktrees: true,
        });
        showToast(`Imported ${name} (simulated in browser preview)`);
      }
      setRepoUrl("");
      close();
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={close} ariaLabel="Open or import project">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-edge">
        <div className="flex items-center gap-2">
          <FolderPlus className="h-4 w-4 text-accent" />
          <h2 className="text-sm font-semibold text-ink">Open or Import Project</h2>
        </div>
        <Button variant="ghost" size="icon" onClick={close}>
          <X className="h-4 w-4" />
        </Button>
      </div>

      {/* Mode tabs */}
      <div className="px-4 pt-3">
        <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-shell border border-edge">
          <button
            type="button"
            onClick={() => {
              setTab("local");
              setError(null);
            }}
            className={cn(
              "flex items-center justify-center gap-2 h-8 rounded-lg text-xs font-medium transition-colors cursor-pointer",
              tab === "local" ? "bg-raised text-ink" : "text-muted hover:text-ink",
            )}
          >
            <FolderOpen className="h-3.5 w-3.5" />
            <span>Local Folder</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setTab("github");
              setError(null);
            }}
            className={cn(
              "flex items-center justify-center gap-2 h-8 rounded-lg text-xs font-medium transition-colors cursor-pointer",
              tab === "github" ? "bg-raised text-ink" : "text-muted hover:text-ink",
            )}
          >
            <Globe className="h-3.5 w-3.5" />
            <span>Import from GitHub</span>
          </button>
        </div>
      </div>

      {/* Content */}
      <div className="p-4 space-y-4">
        {tab === "local" ? (
          <div className="space-y-3">
            <Button
              variant="secondary"
              size="md"
              className="w-full justify-center"
              disabled={busy}
              onClick={() => void handleBrowseNative()}
            >
              {busy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <FolderOpen className="h-4 w-4 text-accent" />
              )}
              <span>Browse local folder…</span>
            </Button>

            <div className="flex items-center gap-2">
              <div className="h-px flex-1 bg-edge" />
              <span className="text-[10px] uppercase tracking-wider text-faint">
                or enter path
              </span>
              <div className="h-px flex-1 bg-edge" />
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <Input
                value={localPath}
                onChange={(e) => setLocalPath(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void handleAddLocalPath();
                }}
                placeholder="C:/Users/Bryan/Projects/my-app"
                className="flex-1"
              />
              <Button
                variant="primary"
                size="md"
                disabled={busy || !localPath.trim()}
                onClick={() => void handleAddLocalPath()}
              >
                Open
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted">
                GitHub repository (`owner/repo` or URL)
              </label>
              <Input
                value={repoUrl}
                onChange={(e) => setRepoUrl(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void handleCloneGithub();
                }}
                placeholder="pingdotgg/t3code or https://github.com/owner/repo"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted">
                Clone into folder (optional)
              </label>
              <Input
                value={cloneParent}
                onChange={(e) => setCloneParent(e.target.value)}
                placeholder="Default: ~/Projects"
              />
            </div>

            <Button
              variant="primary"
              size="md"
              className="w-full"
              disabled={busy || !repoUrl.trim()}
              onClick={() => void handleCloneGithub()}
            >
              {busy ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Cloning repository…</span>
                </>
              ) : (
                <>
                  <Globe className="h-4 w-4" />
                  <span>Clone &amp; Open Project</span>
                </>
              )}
            </Button>
          </div>
        )}

        {error && (
          <div className="px-3 py-2 rounded-lg bg-danger-soft border border-danger/30 text-xs text-danger">
            {error}
          </div>
        )}

        {/* Existing projects quick selector */}
        {projects.length > 0 && (
          <div className="pt-3 border-t border-edge space-y-2">
            <div className="text-[11px] font-medium text-faint">
              Your local projects ({projects.length})
            </div>
            <div className="max-h-36 overflow-y-auto space-y-1">
              {projects.map((proj) => (
                <div
                  key={proj.id}
                  className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border border-edge bg-shell/60"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-ink truncate">{proj.name}</div>
                    <div className="flex items-center gap-1.5 text-[10px] text-faint font-mono truncate">
                      <GitBranch className="h-2.5 w-2.5 shrink-0" />
                      <span>{proj.gitBranch}</span>
                      <span>·</span>
                      <span className="truncate">{proj.path}</span>
                    </div>
                  </div>
                  <Button
                    variant="secondary"
                    size="xs"
                    onClick={() => {
                      void createThread(proj.id);
                      close();
                    }}
                  >
                    New chat
                  </Button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
