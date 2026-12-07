import { useCallback, useEffect, useState } from "react";
import {
  BranchingPathsUpIcon as GitBranch,
  CheckCircleIcon as CheckCircle2,
  RefreshIcon as RefreshCw,
  UploadMinimalisticIcon as Upload,
} from "@solar-icons/react/Linear";
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  FileDiff,
  GitCommitHorizontal,
  GitPullRequest,
  Send,
} from "lucide-react";
import { Badge } from "../../components/ui/Badge";
import type { FileChange } from "../../core/contracts/types";
import { cn } from "../../lib/cn";
import {
  getGitStatusSummaryNative,
  gitCommitAllNative,
  isTauriRuntime,
  type GitStatusSummary,
} from "../../lib/tauri";
import { GitHubPanel } from "./GitHubPanel";

type GitSection = "changes" | "prs" | "issues";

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
  const [section, setSection] = useState<GitSection>("changes");
  const [summary, setSummary] = useState<GitStatusSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [commitMsg, setCommitMsg] = useState("");
  const [committing, setCommitting] = useState(false);
  const [feedback, setFeedback] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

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
      <div className="flex items-center gap-1 p-0.5 rounded-xl bg-raised/60 border border-edge shrink-0">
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
                "flex-1 flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg text-[11.5px] font-medium transition-colors cursor-pointer",
                active
                  ? "bg-card text-ink border border-edge-strong shadow-xs"
                  : "text-muted hover:text-ink border border-transparent",
              )}
            >
              <Icon className={cn("w-3.5 h-3.5", active && "text-accent")} />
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
              title="Refresh Git status"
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
            placeholder="Commit message (e.g. feat: improve terminal)"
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
              <span>Commit</span>
            </button>
            <button
              type="button"
              disabled={!commitMsg.trim() || committing || !isTauriRuntime()}
              onClick={() => void handleCommit(true)}
              className="flex-1 flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-accent/15 hover:bg-accent/25 text-accent border border-accent/30 text-[11px] font-medium transition-colors disabled:opacity-40 cursor-pointer"
            >
              <Upload className="w-3 h-3" />
              <span>Commit & Push</span>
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
            Working tree clean.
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
          Recent Commits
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
