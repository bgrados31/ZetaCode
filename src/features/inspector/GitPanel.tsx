import { useCallback, useEffect, useState } from "react";
import {
  BranchingPathsUpIcon as GitBranch,
  CheckCircleIcon as CheckCircle2,
  RefreshIcon as RefreshCw,
  UploadMinimalisticIcon as Upload,
} from "@solar-icons/react/linear";
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  ExternalLink,
  FileDiff,
  FolderGit2,
  GitCommitHorizontal,
  GitPullRequest,
  Plus,
  Send,
  Trash2,
} from "lucide-react";
import { Badge } from "../../components/ui/Badge";
import type { FileChange } from "../../core/contracts/types";
import { useSettingsStore } from "../../core/store/useSettingsStore";
import { cn } from "../../lib/cn";
import {
  createLocalGitWorktree,
  getGitStatusSummaryNative,
  gitCommitAllNative,
  isTauriRuntime,
  listLocalGitWorktrees,
  openInExternalEditor,
  removeLocalGitWorktree,
  type GitStatusSummary,
  type GitWorktreeInfo,
} from "../../lib/tauri";
import { GitHubPanel } from "./GitHubPanel";
import { tx } from "../../lib/i18n";

type GitSection = "changes" | "prs" | "issues" | "worktrees";

interface GitPanelProps {
  projectPath: string;
  changes: FileChange[];
  onRefreshDiffs?: () => void;
  onSelectChange?: (change: FileChange) => void;
  onSendToChat?: (prompt: string) => void;
  onOpenTerminal?: () => void;
}

export function GitPanel({
  projectPath,
  changes,
  onRefreshDiffs,
  onSelectChange,
  onSendToChat,
  onOpenTerminal,
}: GitPanelProps) {
  const defaultEditor = useSettingsStore((s) => s.defaultEditor);
  const [section, setSection] = useState<GitSection>("changes");
  const [summary, setSummary] = useState<GitStatusSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [commitMsg, setCommitMsg] = useState("");
  const [committing, setCommitting] = useState(false);
  const [feedback, setFeedback] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);
  const [worktrees, setWorktrees] = useState<GitWorktreeInfo[]>([]);
  const [loadingWorktrees, setLoadingWorktrees] = useState(false);
  const [newBranchName, setNewBranchName] = useState("");
  const [creatingWorktree, setCreatingWorktree] = useState(false);
  const [removingPath, setRemovingPath] = useState<string | null>(null);
  const [wtFeedback, setWtFeedback] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  const loadWorktrees = useCallback(async () => {
    if (!projectPath || !isTauriRuntime()) return;
    setLoadingWorktrees(true);
    try {
      const list = await listLocalGitWorktrees(projectPath);
      setWorktrees(list);
    } catch (err) {
      setWtFeedback({
        ok: false,
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setLoadingWorktrees(false);
    }
  }, [projectPath]);

  useEffect(() => {
    if (section === "worktrees") {
      void loadWorktrees();
    }
  }, [section, loadWorktrees]);

  const handleCreateWorktree = async () => {
    const branch = newBranchName.trim();
    if (!branch || !projectPath || creatingWorktree) return;
    setCreatingWorktree(true);
    setWtFeedback(null);
    try {
      const created = await createLocalGitWorktree(projectPath, branch);
      setNewBranchName("");
      setWtFeedback({
        ok: true,
        text: created
          ? `Created worktree for ${created.branch}`
          : "Created worktree",
      });
      await loadWorktrees();
    } catch (err) {
      setWtFeedback({
        ok: false,
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setCreatingWorktree(false);
    }
  };

  const handleRemoveWorktree = async (wt: GitWorktreeInfo) => {
    if (wt.isMain || removingPath) return;
    setRemovingPath(wt.path);
    setWtFeedback(null);
    try {
      await removeLocalGitWorktree(projectPath, wt.path);
      setWtFeedback({ ok: true, text: `Removed worktree ${wt.branch}` });
      await loadWorktrees();
    } catch (err) {
      setWtFeedback({
        ok: false,
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setRemovingPath(null);
    }
  };

  const loadSummary = useCallback(async () => {
    if (!projectPath || !isTauriRuntime()) return;
    setLoading(true);
    try {
      const data = await getGitStatusSummaryNative(projectPath);
      setSummary(data);
    } catch {
      setSummary(null);
    } finally {
      setLoading(false);
    }
  }, [projectPath]);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  const handleCommit = async (push: boolean) => {
    if (!commitMsg.trim() || !projectPath) return;
    setCommitting(true);
    setFeedback(null);
    try {
      const res = await gitCommitAllNative(projectPath, commitMsg.trim(), push);
      setCommitMsg("");
      setFeedback({ ok: true, text: res ?? "Committed successfully" });
      await loadSummary();
      onRefreshDiffs?.();
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setCommitting(false);
    }
  };

  return (
    <div className="flex flex-col h-full min-h-0 gap-3 overflow-hidden">
      {/* Unified Git + GitHub Segmented Switcher */}
      <div className="flex items-center gap-1 p-0.5 rounded-xl bg-raised/60 border border-edge shrink-0 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {(
          [
            {
              id: "changes",
              label: "Changes",
              icon: GitBranch,
              count: changes.length > 0 ? changes.length : undefined,
            },
            { id: "prs", label: "PRs", icon: GitPullRequest },
            { id: "issues", label: "Issues", icon: AlertCircle },
            {
              id: "worktrees",
              label: "Worktrees",
              icon: FolderGit2,
              count: worktrees.length > 1 ? worktrees.length : undefined,
            },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = section === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSection(item.id)}
              className={cn(
                "flex-1 min-w-fit flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg text-[11.5px] font-medium transition-colors cursor-pointer whitespace-nowrap",
                active
                  ? "bg-card text-ink border border-edge-strong shadow-xs"
                  : "text-muted hover:text-ink border border-transparent",
              )}
            >
              <Icon className={cn("w-3.5 h-3.5 shrink-0", active && "text-accent")} />
              <span>{item.label}</span>
              {"count" in item && item.count !== undefined && (
                <span className="px-1 rounded bg-accent/15 text-accent font-mono text-[10px]">
                  {item.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {section === "prs" || section === "issues" ? (
        <div className="flex-1 min-h-0 flex flex-col">
          <GitHubPanel
            projectPath={projectPath}
            forcedView={section}
            onSendToChat={onSendToChat}
            onOpenTerminal={onOpenTerminal}
          />
        </div>
      ) : section === "worktrees" ? (
        <div className="flex-1 min-h-0 flex flex-col gap-3 overflow-y-auto pr-0.5">
          {!isTauriRuntime() ? (
            <div className="rounded-xl border border-edge bg-card/50 p-5 text-center text-xs text-muted">
              {tx("Git Worktrees management requires the ZetaCode desktop app.")}
            </div>
          ) : (
            <>
              <div className="rounded-xl border border-edge bg-card p-3 space-y-2 shrink-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-ink">
                    {tx("New isolated worktree")}
                  </span>
                  <button
                    type="button"
                    onClick={() => void loadWorktrees()}
                    title={tx("Refresh worktrees")}
                    className="p-1 rounded-md text-muted hover:text-ink hover:bg-raised transition-colors cursor-pointer"
                  >
                    <RefreshCw
                      className={cn("w-3.5 h-3.5", loadingWorktrees && "animate-spin")}
                    />
                  </button>
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleCreateWorktree();
                  }}
                  className="flex items-center gap-1.5"
                >
                  <input
                    type="text"
                    value={newBranchName}
                    onChange={(e) => setNewBranchName(e.target.value)}
                    placeholder={tx("Branch name (e.g. feat/auth-flow)")}
                    className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-bg border border-edge text-xs font-mono text-ink placeholder:text-faint focus:outline-none focus:border-accent/60"
                  />
                  <button
                    type="submit"
                    disabled={!newBranchName.trim() || creatingWorktree}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-accent text-accent-ink text-xs font-medium hover:opacity-90 disabled:opacity-40 transition-opacity cursor-pointer shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{creatingWorktree ? "Creating…" : "Create"}</span>
                  </button>
                </form>
                {wtFeedback && (
                  <div
                    className={cn(
                      "px-2.5 py-1.5 rounded-lg text-[11px]",
                      wtFeedback.ok
                        ? "bg-success-soft text-success"
                        : "bg-danger-soft text-danger",
                    )}
                  >
                    {wtFeedback.text}
                  </div>
                )}
              </div>

              <div className="space-y-2">
                {loadingWorktrees && worktrees.length === 0 ? (
                  <div className="py-8 text-center text-xs text-faint font-mono">
                    {tx("Loading worktrees…")}
                  </div>
                ) : worktrees.length === 0 ? (
                  <div className="py-8 text-center text-xs text-faint">
                    {tx("No Git worktrees found for this repository.")}
                  </div>
                ) : (
                  worktrees.map((wt) => (
                    <div
                      key={wt.path}
                      className="rounded-xl border border-edge bg-card/70 p-3 flex items-start justify-between gap-2"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <GitBranch className="w-3.5 h-3.5 text-accent shrink-0" />
                          <span className="font-mono text-xs font-semibold text-ink truncate">
                            {wt.branch || "detached"}
                          </span>
                          {wt.isMain && (
                            <Badge variant="accent" className="text-[10px] shrink-0">
                              {tx("Main")}
                            </Badge>
                          )}
                        </div>
                        <p
                          title={wt.path}
                          className="font-mono text-[11px] text-faint truncate"
                        >
                          {wt.path}
                        </p>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            void openInExternalEditor(wt.path, defaultEditor)
                          }
                          title={`Open in ${defaultEditor}`}
                          className="p-1.5 rounded-lg text-muted hover:text-ink hover:bg-raised transition-colors cursor-pointer"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </button>
                        {!wt.isMain && (
                          <button
                            type="button"
                            disabled={removingPath === wt.path}
                            onClick={() => void handleRemoveWorktree(wt)}
                            title={tx("Remove worktree")}
                            className="p-1.5 rounded-lg text-muted hover:text-danger hover:bg-danger-soft disabled:opacity-40 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </>
          )}
        </div>
      ) : (
        <div className="flex-1 min-h-0 flex flex-col gap-3 overflow-y-auto pr-0.5">
      {/* Branch & Sync Header */}
      <div className="rounded-xl border border-edge bg-card p-3 space-y-2 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <GitBranch className="w-3.5 h-3.5 text-accent shrink-0" />
            <span className="text-xs font-mono font-semibold text-ink truncate">
              {summary?.branch ?? "main"}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {summary && summary.ahead > 0 && (
              <Badge variant="accent">
                <ArrowUp className="w-2.5 h-2.5 mr-0.5" />
                {summary.ahead}
              </Badge>
            )}
            {summary && summary.behind > 0 && (
              <Badge variant="warning">
                <ArrowDown className="w-2.5 h-2.5 mr-0.5" />
                {summary.behind}
              </Badge>
            )}
            <button
              type="button"
              onClick={() => {
                void loadSummary();
                onRefreshDiffs?.();
              }}
              title={tx("Refresh Git status")}
              className="p-1 rounded-md text-muted hover:text-ink hover:bg-raised transition-colors cursor-pointer"
            >
              <RefreshCw className={cn("w-3.5 h-3.5", loading && "animate-spin")} />
            </button>
          </div>
        </div>

        {/* Quick Commit Form */}
        <div className="space-y-2 pt-1">
          <input
            type="text"
            value={commitMsg}
            onChange={(e) => setCommitMsg(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                e.preventDefault();
                void handleCommit(false);
              }
            }}
            placeholder={tx("Commit message (e.g. feat: improve terminal)")}
            className="w-full px-2.5 py-1.5 rounded-lg bg-bg border border-edge text-xs text-ink placeholder:text-faint focus:outline-none focus:border-accent/60"
          />
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={!commitMsg.trim() || committing || !isTauriRuntime()}
              onClick={() => void handleCommit(false)}
              className="flex-1 flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-raised hover:bg-raised/80 text-ink border border-edge text-[11px] font-medium transition-colors disabled:opacity-40 cursor-pointer"
            >
              <Send className="w-3 h-3" />
              <span>{tx("Commit")}</span>
            </button>
            <button
              type="button"
              disabled={!commitMsg.trim() || committing || !isTauriRuntime()}
              onClick={() => void handleCommit(true)}
              className="flex-1 flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-accent/15 hover:bg-accent/25 text-accent border border-accent/30 text-[11px] font-medium transition-colors disabled:opacity-40 cursor-pointer"
            >
              <Upload className="w-3 h-3" />
              <span>{tx("Commit & Push")}</span>
            </button>
          </div>
        </div>

        {feedback && (
          <div
            className={cn(
              "px-2.5 py-1.5 rounded-lg text-[11px] flex items-center gap-1.5 border",
              feedback.ok
                ? "bg-success/10 border-success/30 text-success"
                : "bg-danger/10 border-danger/30 text-danger",
            )}
          >
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span className="break-words">{feedback.text}</span>
          </div>
        )}
      </div>

      {/* Working Tree Changes */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between px-1">
          <span className="text-[11px] font-medium uppercase tracking-wider text-faint">
            Working Tree ({changes.length})
          </span>
        </div>
        {changes.length === 0 ? (
          <div className="rounded-xl border border-edge/60 bg-card/40 px-3 py-4 text-center text-xs text-faint">
            {tx("Working tree clean.")}
          </div>
        ) : (
          <div className="space-y-1">
            {changes.map((c) => (
              <button
                key={c.path}
                type="button"
                onClick={() => onSelectChange?.(c)}
                className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-card/70 hover:bg-raised border border-edge/60 text-left transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <FileDiff className="w-3.5 h-3.5 text-muted shrink-0" />
                  <span className="text-xs font-mono text-ink truncate">
                    {c.path}
                  </span>
                </div>
                <span className="text-[10.5px] font-mono shrink-0">
                  <span className="text-success">+{c.additions}</span>{" "}
                  <span className="text-danger">-{c.deletions}</span>
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Recent Commits */}
      <div className="space-y-1.5">
        <span className="text-[11px] font-medium uppercase tracking-wider text-faint px-1">
          {tx("Recent Commits")}
        </span>
        {summary?.recentCommits.length ? (
          <div className="space-y-1">
            {summary.recentCommits.map((commit) => (
              <div
                key={commit.hash}
                className="rounded-lg border border-edge/50 bg-card/50 px-2.5 py-2 space-y-0.5"
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <GitCommitHorizontal className="w-3.5 h-3.5 text-accent shrink-0" />
                  <span className="text-[11px] font-mono text-accent shrink-0">
                    {commit.hash}
                  </span>
                  <span className="text-xs text-ink truncate">
                    {commit.message}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[10px] text-faint pl-5">
                  <span className="truncate">{commit.author}</span>
                  <span className="shrink-0">{commit.relativeDate}</span>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="rounded-xl border border-edge/60 bg-card/40 px-3 py-4 text-center text-xs text-faint">
            {isTauriRuntime()
              ? "No commits found."
              : "Git history is available in the desktop app."}
          </div>
        )}
      </div>
        </div>
      )}
    </div>
  );
}
