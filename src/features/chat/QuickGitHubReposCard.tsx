import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Globe, Loader2, Lock, RefreshCw } from "lucide-react";
import { Button, GitHubIcon } from "../../components/ui";
import { useZetaStore } from "../../core/store/useZetaStore";
import { cn } from "../../lib/cn";
import {
  getGitHubAuthStatusNative,
  isTauriRuntime,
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

export function QuickGitHubReposCard() {
  const [status, setStatus] = useState<GitHubAuthStatus | null>(null);
  const [repos, setRepos] = useState<GitHubRepoItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [repoInput, setRepoInput] = useState("");
  const [cloning, setCloning] = useState<string | null>(null);

  const addProject = useZetaStore((s) => s.addProject);
  const showToast = useZetaStore((s) => s.showToast);

  const load = useCallback(async () => {
    if (!isTauriRuntime()) return;
    setLoading(true);
    try {
      const auth = await getGitHubAuthStatusNative();
      setStatus(auth);
      if (auth.authenticated) {
        const list = await listGitHubReposNative(12);
        setRepos(list);
      } else {
        setRepos([]);
      }
    } catch {
      setRepos([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleClone = async (target: string) => {
    const trimmed = target.trim();
    if (!trimmed || cloning) return;
    setCloning(trimmed);
    try {
      if (isTauriRuntime()) {
        const info = await invoke<LocalProjectInfo>("clone_github_repo", {
          repoUrl: trimmed,
          parentDir: null,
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
        showToast(`Imported ${name}`);
      }
      setRepoInput("");
    } catch (err) {
      showToast(String(err));
    } finally {
      setCloning(null);
    }
  };

  const handleConnect = async () => {
    try {
      const res = await launchGitHubAuthNative();
      if (res === "install_gh") {
        showToast(tx("Opened GitHub CLI installer — install `gh` and click Refresh"));
      } else {
        showToast(tx("Complete GitHub sign-in, then click Refresh"));
      }
    } catch (err) {
      showToast(String(err));
    }
  };

  return (
    <div className="w-full max-w-[540px] rounded-xl border border-edge-strong/80 bg-overlay/90 p-3 space-y-2.5 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <GitHubIcon size={13} />
          <span className="text-xs font-medium text-ink truncate">
            {status?.authenticated
              ? `GitHub · @${status.username ?? "connected"}`
              : "Quick clone from GitHub"}
          </span>
        </div>
        {isTauriRuntime() && (
          <div className="flex items-center gap-1 shrink-0">
            {!status?.authenticated && (
              <Button variant="secondary" size="xs" onClick={() => void handleConnect()}>
                {tx("Connect GitHub")}
              </Button>
            )}
            <button
              type="button"
              onClick={() => void load()}
              disabled={loading}
              title={tx("Refresh GitHub repositories")}
              className="flex items-center justify-center h-6 w-6 rounded-md text-muted hover:text-ink hover:bg-raised transition-colors cursor-pointer"
            >
              <RefreshCw className={cn("h-3 w-3", loading && "animate-spin")} />
            </button>
          </div>
        )}
      </div>

      {/* Connected repos chips */}
      {status?.authenticated && repos.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {repos.slice(0, 6).map((repo) => {
            const isCloningThis = cloning === repo.nameWithOwner;
            return (
              <button
                key={repo.nameWithOwner}
                type="button"
                disabled={Boolean(cloning)}
                onClick={() => void handleClone(repo.nameWithOwner)}
                title={repo.description ?? repo.nameWithOwner}
                className="inline-flex items-center gap-1.5 max-w-full px-2.5 h-7 rounded-lg border border-edge bg-card/80 hover:border-accent/50 hover:bg-raised text-[11.5px] text-ink transition-colors cursor-pointer"
              >
                {isCloningThis ? (
                  <Loader2 className="h-3 w-3 animate-spin text-accent shrink-0" />
                ) : repo.isPrivate ? (
                  <Lock className="h-3 w-3 text-warning shrink-0" />
                ) : (
                  <Globe className="h-3 w-3 text-faint shrink-0" />
                )}
                <span className="truncate">{repo.name}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Public repo URL / owner/repo quick input */}
      <div className="flex items-center gap-1.5">
        <input
          value={repoInput}
          onChange={(e) => setRepoInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && repoInput.trim()) {
              void handleClone(repoInput);
            }
          }}
          placeholder={tx("Paste public repo URL or owner/repo...")}
          className="flex-1 min-w-0 h-8 px-2.5 rounded-lg bg-card border border-edge text-xs text-ink placeholder:text-faint focus:outline-none focus:border-accent/60"
        />
        <Button
          variant="secondary"
          size="sm"
          disabled={Boolean(cloning) || !repoInput.trim()}
          onClick={() => void handleClone(repoInput)}
        >
          {cloning && cloning === repoInput.trim() ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            "Clone"
          )}
        </Button>
      </div>
    </div>
  );
}
