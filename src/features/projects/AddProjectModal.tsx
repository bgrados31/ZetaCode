import { useCallback, useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  FolderOpen,
  FolderPlus,
  GitBranch,
  Globe,
  Loader2,
  Lock,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import { Button, GitHubIcon, Input, Modal } from "../../components/ui";
import { useSettingsStore } from "../../core/store/useSettingsStore";
import { useZetaStore } from "../../core/store/useZetaStore";
import { cn } from "../../lib/cn";
import {
  getGitHubAuthStatusNative,
  launchGitHubAuthNative,
  listGitHubReposNative,
  type GitHubAuthStatus,
  type GitHubRepoItem,
} from "../../lib/tauri";
import { tx } from "../../lib/i18n";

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
  // Remembered clone destination (Settings → Projects shows and edits the same value).
  const cloneParent = useSettingsStore((s) => s.cloneParentDir);
  const setCloneParent = useSettingsStore((s) => s.setCloneParentDir);
  const [busy, setBusy] = useState(false);
  const [cloningRepo, setCloningRepo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // GitHub connected repos state
  const [ghStatus, setGhStatus] = useState<GitHubAuthStatus | null>(null);
  const [ghRepos, setGhRepos] = useState<GitHubRepoItem[]>([]);
  const [ghLoading, setGhLoading] = useState(false);
  const [ghQuery, setGhQuery] = useState("");

  const open = useZetaStore((s) => s.addProjectModalOpen);
  const setOpen = useZetaStore((s) => s.setAddProjectModalOpen);
  const projects = useZetaStore((s) => s.projects);
  const addProject = useZetaStore((s) => s.addProject);
  const createThread = useZetaStore((s) => s.createThread);
  const showToast = useZetaStore((s) => s.showToast);

  const loadGitHubRepos = useCallback(async () => {
    if (!isTauriRuntime()) return;
    setGhLoading(true);
    try {
      const status = await getGitHubAuthStatusNative();
      setGhStatus(status);
      if (status.authenticated) {
        const list = await listGitHubReposNative(60);
        setGhRepos(list);
      } else {
        setGhRepos([]);
      }
    } catch {
      setGhRepos([]);
    } finally {
      setGhLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open && tab === "github") {
      void loadGitHubRepos();
    }
  }, [open, tab, loadGitHubRepos]);

  const filteredRepos = useMemo(() => {
    const q = ghQuery.trim().toLowerCase();
    if (!q) return ghRepos;
    return ghRepos.filter(
      (r) =>
        r.nameWithOwner.toLowerCase().includes(q) ||
        (r.description?.toLowerCase().includes(q) ?? false) ||
        (r.primaryLanguage?.toLowerCase().includes(q) ?? false),
    );
  }, [ghRepos, ghQuery]);

  const close = () => {
    setError(null);
    setBusy(false);
    setCloningRepo(null);
    setOpen(false);
  };

  const handleBrowseNative = async () => {
    setError(null);
    if (!isTauriRuntime()) {
      setError(
        "Native folder picker requires Tauri desktop (`bun run tauri dev`). Enter a path below instead.",
      );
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

  const handlePickPathInto = async (target: "local" | "cloneParent") => {
    setError(null);
    if (!isTauriRuntime()) {
      setError("Native folder picker is only available in the ZetaCode desktop app.");
      return;
    }
    try {
      const info = await invoke<LocalProjectInfo | null>("pick_local_folder");
      if (info?.path) {
        if (target === "local") {
          setLocalPath(info.path);
        } else {
          setCloneParent(info.path);
        }
      }
    } catch (err) {
      setError(String(err));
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

  const handleCloneGithub = async (overrideRepo?: string) => {
    const trimmed = (overrideRepo ?? repoUrl).trim();
    if (!trimmed) return;
    setError(null);
    setBusy(true);
    setCloningRepo(trimmed);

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
      setCloningRepo(null);
    }
  };

  const handleConnectGitHub = async () => {
    setError(null);
    try {
      const mode = await launchGitHubAuthNative();
      if (mode === "install_gh") {
        showToast(tx("Opened GitHub CLI download page — install `gh` and click Refresh"));
      } else {
        showToast(tx("Complete GitHub sign-in in the terminal/browser, then click Refresh"));
      }
    } catch (err) {
      setError(String(err));
    }
  };

  return (
    <Modal open={open} onClose={close} ariaLabel={tx("Open or import project")}>
      {/* Header */}
      <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-edge">
        <div className="flex items-center gap-2">
          <FolderPlus className="h-4 w-4 text-accent" />
          <h2 className="text-sm font-semibold text-ink">{tx("Open or Import Project")}</h2>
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
            <span>{tx("Local Folder")}</span>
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
            <GitHubIcon size={14} />
            <span>{tx("Import from GitHub")}</span>
          </button>
        </div>
      </div>

      {/* Content */}
      <div className="p-4 space-y-4 max-h-[75vh] overflow-y-auto">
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
              <span>{tx("Browse local folder…")}</span>
            </Button>

            <div className="flex items-center gap-2">
              <div className="h-px flex-1 bg-edge" />
              <span className="text-[10px] uppercase tracking-wider text-faint">
                or enter path
              </span>
              <div className="h-px flex-1 bg-edge" />
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1 min-w-0">
                <Input
                  value={localPath}
                  onChange={(e) => setLocalPath(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void handleAddLocalPath();
                  }}
                  placeholder={tx("C:/Projects/my-app")}
                  className="w-full pr-9"
                />
                <button
                  type="button"
                  onClick={() => void handlePickPathInto("local")}
                  title={tx("Choose folder")}
                  aria-label={tx("Choose local folder")}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center justify-center h-7 w-7 rounded-md text-muted hover:text-accent hover:bg-raised transition-colors cursor-pointer"
                >
                  <FolderOpen className="h-4 w-4" />
                </button>
              </div>
              <Button
                variant="primary"
                size="md"
                disabled={busy || !localPath.trim()}
                onClick={() => void handleAddLocalPath()}
              >
                {tx("Open")}
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {/* Connected GitHub Repositories */}
            {isTauriRuntime() && (
              <div className="rounded-xl border border-edge bg-shell/60 p-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <GitHubIcon size={13} />
                    <span className="text-xs font-medium text-ink truncate">
                      {ghStatus?.authenticated
                        ? `GitHub (@${ghStatus.username ?? "connected"})`
                        : "Your GitHub Repositories"}
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    {!ghStatus?.authenticated && (
                      <Button
                        variant="secondary"
                        size="xs"
                        onClick={() => void handleConnectGitHub()}
                      >
                        {tx("Connect GitHub")}
                      </Button>
                    )}
                    <button
                      type="button"
                      onClick={() => void loadGitHubRepos()}
                      disabled={ghLoading}
                      title={tx("Refresh repositories")}
                      className="flex items-center justify-center h-6 w-6 rounded-md text-muted hover:text-ink hover:bg-raised transition-colors cursor-pointer"
                    >
                      <RefreshCw className={cn("h-3 w-3", ghLoading && "animate-spin")} />
                    </button>
                  </div>
                </div>

                {ghStatus?.authenticated ? (
                  <>
                    <div className="relative">
                      <Search className="h-3.5 w-3.5 text-faint absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        value={ghQuery}
                        onChange={(e) => setGhQuery(e.target.value)}
                        placeholder={tx("Filter your repositories...")}
                        className="w-full h-8 pl-8 pr-2.5 rounded-lg bg-card border border-edge text-xs text-ink placeholder:text-faint focus:outline-none focus:border-accent/60"
                      />
                    </div>
                    <div className="max-h-40 overflow-y-auto space-y-1">
                      {ghLoading && ghRepos.length === 0 ? (
                        <div className="flex items-center justify-center gap-2 py-4 text-xs text-muted">
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          <span>{tx("Loading repositories…")}</span>
                        </div>
                      ) : filteredRepos.length === 0 ? (
                        <div className="py-3 text-center text-[11px] text-faint">
                          {tx("No matching repositories found.")}
                        </div>
                      ) : (
                        filteredRepos.map((repo) => {
                          const isCloningThis = cloningRepo === repo.nameWithOwner;
                          return (
                            <div
                              key={repo.nameWithOwner}
                              className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border border-edge/70 bg-card/60 hover:border-edge-strong transition-colors"
                            >
                              <button
                                type="button"
                                onClick={() => setRepoUrl(repo.nameWithOwner)}
                                className="min-w-0 flex-1 text-left cursor-pointer"
                              >
                                <div className="flex items-center gap-1.5">
                                  {repo.isPrivate ? (
                                    <Lock className="h-3 w-3 text-warning shrink-0" />
                                  ) : (
                                    <Globe className="h-3 w-3 text-faint shrink-0" />
                                  )}
                                  <span className="text-xs font-medium text-ink truncate">
                                    {repo.nameWithOwner}
                                  </span>
                                  {repo.primaryLanguage && (
                                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-raised text-faint shrink-0">
                                      {repo.primaryLanguage}
                                    </span>
                                  )}
                                </div>
                                {repo.description && (
                                  <div className="text-[10px] text-faint truncate mt-0.5">
                                    {repo.description}
                                  </div>
                                )}
                              </button>
                              <Button
                                variant="secondary"
                                size="xs"
                                disabled={busy}
                                onClick={() => void handleCloneGithub(repo.nameWithOwner)}
                              >
                                {isCloningThis ? (
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                ) : (
                                  "Clone"
                                )}
                              </Button>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </>
                ) : (
                  <p className="text-[11px] text-faint">
                    {tx("Sign in with GitHub CLI to browse your private & public repos, or paste any")}
                    public repository URL below.
                  </p>
                )}
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted">
                {tx("GitHub repository (owner/repo or public URL)")}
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
                {tx("Clone into folder (optional)")}
              </label>
              <div className="relative">
                <Input
                  value={cloneParent}
                  onChange={(e) => setCloneParent(e.target.value)}
                  placeholder={tx("Default: ~/Projects")}
                  className="w-full pr-9"
                />
                <button
                  type="button"
                  onClick={() => void handlePickPathInto("cloneParent")}
                  title={tx("Choose destination folder")}
                  aria-label={tx("Choose clone destination folder")}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center justify-center h-7 w-7 rounded-md text-muted hover:text-accent hover:bg-raised transition-colors cursor-pointer"
                >
                  <FolderOpen className="h-4 w-4" />
                </button>
              </div>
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
                  <span>{tx("Cloning repository…")}</span>
                </>
              ) : (
                <>
                  <GitHubIcon size={15} />
                  <span>{tx("Clone & Open Project")}</span>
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
                    {tx("New chat")}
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
