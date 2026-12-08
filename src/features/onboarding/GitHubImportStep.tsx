import { useCallback, useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Check, FolderOpen, Globe, Loader2, Lock, RefreshCw } from "lucide-react";
import { Button, GitHubIcon } from "../../components/ui";
import { useSettingsStore } from "../../core/store/useSettingsStore";
import { useZetaStore } from "../../core/store/useZetaStore";
import { cn } from "../../lib/cn";
import { tx, useT } from "../../lib/i18n";
import {
  getGitHubAuthStatusNative,
  isTauriRuntime,
  launchGitHubAuthNative,
  listGitHubReposNative,
  type GitHubAuthStatus,
  type GitHubRepoItem,
} from "../../lib/tauri";

interface LocalProjectInfo {
  name: string;
  path: string;
  gitBranch: string;
  isGitRepo: boolean;
}

export function GitHubImportStep({ onImported }: { onImported: () => void }) {
  const t = useT();
  const addProject = useZetaStore((s) => s.addProject);
  const showToast = useZetaStore((s) => s.showToast);
  const [status, setStatus] = useState<GitHubAuthStatus | null>(null);
  const [repos, setRepos] = useState<GitHubRepoItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const parentDir = useSettingsStore((s) => s.cloneParentDir);
  const setParentDir = useSettingsStore((s) => s.setCloneParentDir);
  // A gh login already on this PC is only a suggestion until the user picks it.
  const linked = useSettingsStore((s) => s.githubLinked);
  const setLinked = useSettingsStore((s) => s.setGithubLinked);
  const [importing, setImporting] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!isTauriRuntime()) return;
    setLoading(true);
    try {
      const auth = await getGitHubAuthStatusNative();
      setStatus(auth);
      const useIt = auth.authenticated && useSettingsStore.getState().githubLinked;
      setRepos(useIt ? await listGitHubReposNative(100) : []);
    } catch {
      setRepos([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? repos.filter((r) => r.nameWithOwner.toLowerCase().includes(q)) : repos;
  }, [repos, query]);

  const toggle = (name: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });

  const pickParent = async () => {
    const info = await invoke<LocalProjectInfo | null>("pick_local_folder").catch(() => null);
    if (info?.path) setParentDir(info.path);
  };

  const connect = async () => {
    setLinked(true);
    const mode = await launchGitHubAuthNative().catch(() => null);
    showToast(
      mode === "install_gh"
        ? "Install GitHub CLI (gh), then click Refresh"
        : "Complete GitHub sign-in, then click Refresh",
    );
  };

  // Clone sequentially so `git` doesn't fight for credentials/disk and errors stay attributable
  const importSelected = async () => {
    let ok = 0;
    for (const repo of selected) {
      setImporting(repo);
      try {
        const info = await invoke<LocalProjectInfo>("clone_github_repo", {
          repoUrl: repo,
          parentDir: parentDir.trim() || null,
        });
        await addProject({
          name: info.name,
          path: info.path,
          gitBranch: info.gitBranch,
          hasWorktrees: info.isGitRepo,
        }, false);
        ok += 1;
      } catch (err) {
        showToast(`${repo}: ${String(err)}`);
      }
    }
    setImporting(null);
    if (ok > 0) {
      showToast(`Imported ${ok} repositor${ok === 1 ? "y" : "ies"}`);
      onImported();
    }
  };

  if (!isTauriRuntime()) {
    return <p className="text-xs text-faint">{t("setup.providers.desktopOnly")}</p>;
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0 text-xs text-ink">
          <GitHubIcon size={13} />
          <span className="truncate">
            {status?.authenticated && linked ? `@${status.username ?? "github"}` : t("setup.github.desc")}
          </span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {status && !status.authenticated && (
            <Button variant="primary" size="xs" onClick={() => void connect()}>
              {t("setup.github.connect")}
            </Button>
          )}
          <Button variant="ghost" size="xs" onClick={() => void load()} disabled={loading}>
            <RefreshCw className={cn("h-3 w-3", loading && "animate-spin")} />
            <span>{t("setup.github.refresh")}</span>
          </Button>
        </div>
      </div>

      {status && !status.authenticated && (
        <p className="text-xs text-faint">{t("setup.github.notConnected")}</p>
      )}

      {status?.authenticated && !linked && (
        <div className="rounded-xl border border-edge bg-card/60 p-3 space-y-2.5">
          <p className="text-xs text-muted">
            {tx("A GitHub account is already signed in on this PC")}:{" "}
            <span className="font-medium text-ink">@{status.username ?? "github"}</span>
          </p>
          <div className="flex flex-wrap gap-1.5">
            <Button
              variant="primary"
              size="xs"
              onClick={() => {
                setLinked(true);
                void load();
              }}
            >
              {tx("Use this account")}
            </Button>
            <Button variant="secondary" size="xs" onClick={() => void connect()}>
              {tx("Sign in with another account")}
            </Button>
          </div>
        </div>
      )}

      {status?.authenticated && linked && (
        <>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("setup.github.search")}
            className="w-full h-9 px-3 rounded-lg bg-card border border-edge text-xs text-ink placeholder:text-faint focus:outline-none focus:border-accent/60"
          />
          <ul className="max-h-56 overflow-y-auto rounded-xl border border-edge bg-card/60 p-1 space-y-0.5">
            {filtered.map((repo) => {
              const isSel = selected.has(repo.nameWithOwner);
              return (
                <li key={repo.nameWithOwner}>
                  <button
                    type="button"
                    onClick={() => toggle(repo.nameWithOwner)}
                    className={cn(
                      "w-full flex items-center gap-2 min-w-0 min-h-10 sm:min-h-8 px-2 rounded-lg text-left text-xs transition-colors cursor-pointer",
                      isSel ? "bg-accent-soft text-ink" : "text-muted hover:bg-raised hover:text-ink",
                    )}
                  >
                    <span
                      className={cn(
                        "flex items-center justify-center h-4 w-4 rounded border shrink-0",
                        isSel ? "border-accent bg-accent/30" : "border-edge-strong",
                      )}
                    >
                      {importing === repo.nameWithOwner ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        isSel && <Check className="h-3 w-3" />
                      )}
                    </span>
                    {repo.isPrivate ? (
                      <Lock className="h-3 w-3 text-warning shrink-0" />
                    ) : (
                      <Globe className="h-3 w-3 text-faint shrink-0" />
                    )}
                    <span className="truncate">{repo.nameWithOwner}</span>
                    {repo.primaryLanguage && (
                      <span className="ml-auto text-[10.5px] text-faint shrink-0">
                        {repo.primaryLanguage}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>

          <div className="space-y-1.5">
            <span className="block text-[11px] font-medium uppercase tracking-wide text-faint">
              {t("setup.github.cloneInto")}
            </span>
            <div className="relative">
              <input
                value={parentDir}
                onChange={(e) => setParentDir(e.target.value)}
                placeholder="~/Projects"
                className="w-full h-9 pl-3 pr-10 rounded-lg bg-card border border-edge text-xs text-ink placeholder:text-faint focus:outline-none focus:border-accent/60"
              />
              <button
                type="button"
                onClick={() => void pickParent()}
                aria-label={t("setup.github.cloneInto")}
                className="absolute right-1 top-1/2 -translate-y-1/2 flex items-center justify-center h-7 w-7 rounded-md text-muted hover:text-accent hover:bg-raised transition-colors cursor-pointer"
              >
                <FolderOpen className="h-4 w-4" />
              </button>
            </div>
          </div>

          <Button
            variant="primary"
            size="sm"
            className="w-full justify-center"
            disabled={selected.size === 0 || importing !== null}
            onClick={() => void importSelected()}
          >
            {importing ? t("setup.github.importing") : `${t("setup.github.import")} (${selected.size})`}
          </Button>
        </>
      )}
    </div>
  );
}
