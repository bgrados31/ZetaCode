import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  GitBranch,
  GitPullRequest,
  MessageSquare,
  RefreshCw,
  Search,
  Sparkles,
  Terminal,
} from "lucide-react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { cn } from "../../lib/cn";
import {
  checkoutGitHubPrNative,
  isTauriRuntime,
  listGitHubIssuesNative,
  listGitHubPrsNative,
  type GitHubErrorKind,
  type GitHubIssue,
  type GitHubPullRequest,
} from "../../lib/tauri";
import { tx } from "../../lib/i18n";

type SubView = "prs" | "issues";
type StateFilter = "open" | "all";

interface GitHubPanelProps {
  projectPath: string;
  forcedView?: SubView;
  onSendToChat?: (prompt: string) => void;
  onOpenTerminal?: () => void;
}

function formatRelativeTime(iso: string): string {
  if (!iso) return "";
  const ms = Date.now() - new Date(iso).getTime();
  if (Number.isNaN(ms) || ms < 0) return "";
  const mins = Math.floor(ms / 60_000);
  if (mins < 60) return `${Math.max(1, mins)}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

async function openExternalLink(url: string) {
  if (!url) return;
  try {
    if (isTauriRuntime()) {
      await openUrl(url);
      return;
    }
  } catch {
    // fallback to browser window.open
  }
  window.open(url, "_blank", "noopener,noreferrer");
}

export function GitHubPanel({
  projectPath,
  forcedView,
  onSendToChat,
  onOpenTerminal,
}: GitHubPanelProps) {
  const [internalView, setInternalView] = useState<SubView>(forcedView ?? "prs");
  const subView = forcedView ?? internalView;
  const [stateFilter, setStateFilter] = useState<StateFilter>("open");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorKind, setErrorKind] = useState<GitHubErrorKind | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [prs, setPrs] = useState<GitHubPullRequest[]>([]);
  const [issues, setIssues] = useState<GitHubIssue[]>([]);
  const [checkingOut, setCheckingOut] = useState<number | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!projectPath) return;
    if (!isTauriRuntime()) {
      setErrorKind("gh_error");
      setErrorMessage(
        "GitHub PRs & Issues run via the local `gh` CLI inside the ZetaCode desktop app.",
      );
      return;
    }

    setLoading(true);
    setErrorKind(null);
    setErrorMessage(null);
    try {
      if (subView === "prs") {
        const res = await listGitHubPrsNative(projectPath, stateFilter);
        if (!res) return;
        if (!res.ok) {
          setErrorKind(res.errorKind);
          setErrorMessage(res.message);
          setPrs([]);
        } else {
          setPrs(res.items);
        }
      } else {
        const res = await listGitHubIssuesNative(projectPath, stateFilter);
        if (!res) return;
        if (!res.ok) {
          setErrorKind(res.errorKind);
          setErrorMessage(res.message);
          setIssues([]);
        } else {
          setIssues(res.items);
        }
      }
    } catch (err) {
      setErrorKind("gh_error");
      setErrorMessage(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [projectPath, subView, stateFilter]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const filteredPrs = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return prs;
    return prs.filter(
      (pr) =>
        pr.title.toLowerCase().includes(q) ||
        String(pr.number).includes(q) ||
        pr.author.toLowerCase().includes(q) ||
        pr.headRefName.toLowerCase().includes(q),
    );
  }, [prs, query]);

  const filteredIssues = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return issues;
    return issues.filter(
      (issue) =>
        issue.title.toLowerCase().includes(q) ||
        String(issue.number).includes(q) ||
        issue.author.toLowerCase().includes(q),
    );
  }, [issues, query]);

  const handleCheckout = async (prNumber: number) => {
    setCheckingOut(prNumber);
    setToast(null);
    try {
      const msg = await checkoutGitHubPrNative(projectPath, prNumber);
      setToast(msg ?? `Checked out PR #${prNumber}`);
      setTimeout(() => setToast(null), 3500);
    } catch (err) {
      setToast(err instanceof Error ? err.message : String(err));
    } finally {
      setCheckingOut(null);
    }
  };

  return (
    <div className="flex flex-col h-full min-h-0 gap-2.5">
      {/* Sub-tabs & Filter Controls */}
      <div className="flex items-center justify-between gap-2 shrink-0">
        {!forcedView ? (
          <div className="flex items-center gap-1 p-0.5 rounded-lg bg-raised/70 border border-edge">
            <button
              type="button"
              onClick={() => setInternalView("prs")}
              className={cn(
                "flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer",
                subView === "prs"
                  ? "bg-accent/15 text-accent"
                  : "text-muted hover:text-ink",
              )}
            >
              <GitPullRequest className="w-3.5 h-3.5" />
              <span>{tx("PRs")}</span>
              {prs.length > 0 && (
                <span className="text-[10px] opacity-80">{prs.length}</span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setInternalView("issues")}
              className={cn(
                "flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer",
                subView === "issues"
                  ? "bg-accent/15 text-accent"
                  : "text-muted hover:text-ink",
              )}
            >
              <AlertCircle className="w-3.5 h-3.5" />
              <span>{tx("Issues")}</span>
              {issues.length > 0 && (
                <span className="text-[10px] opacity-80">{issues.length}</span>
              )}
            </button>
          </div>
        ) : (
          <span className="text-[11px] font-mono text-muted">
            {subView === "prs" ? `${prs.length} pull requests` : `${issues.length} issues`}
          </span>
        )}

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() =>
              setStateFilter((s) => (s === "open" ? "all" : "open"))
            }
            className="px-2 py-1 rounded-lg text-[10.5px] font-mono bg-raised/70 text-muted hover:text-ink border border-edge transition-colors cursor-pointer"
          >
            {stateFilter === "open" ? "Open" : "All"}
          </button>
          <button
            type="button"
            onClick={() => void loadData()}
            disabled={loading}
            title={tx("Refresh from GitHub")}
            className="p-1.5 rounded-lg text-muted hover:text-ink hover:bg-raised/70 border border-edge transition-colors cursor-pointer disabled:opacity-40"
          >
            <RefreshCw className={cn("w-3.5 h-3.5", loading && "animate-spin")} />
          </button>
        </div>
      </div>

      {/* Search */}
      <div className="relative shrink-0">
        <Search className="w-3.5 h-3.5 text-faint absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={`Filter ${subView === "prs" ? "pull requests" : "issues"}…`}
          className="w-full pl-8 pr-2.5 py-1.5 rounded-lg bg-card border border-edge text-xs text-ink placeholder:text-faint focus:outline-none focus:border-accent/60"
        />
      </div>

      {toast && (
        <div className="px-2.5 py-1.5 rounded-lg bg-accent/10 border border-accent/30 text-[11px] text-accent flex items-center gap-1.5 shrink-0">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">{toast}</span>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-h-0 overflow-y-auto space-y-2 pr-0.5">
        {errorKind ? (
          <div className="rounded-xl border border-edge bg-card p-3.5 space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-medium text-ink">
              <AlertCircle className="w-4 h-4 text-warning shrink-0" />
              <span>
                {errorKind === "gh_missing"
                  ? "GitHub CLI (gh) not found"
                  : errorKind === "not_authenticated"
                    ? "GitHub CLI not signed in"
                    : errorKind === "no_remote"
                      ? "No GitHub remote detected"
                      : "Could not load GitHub data"}
              </span>
            </div>
            <p className="text-[11.5px] text-muted leading-relaxed">
              {errorMessage}
            </p>
            {onOpenTerminal && (
              <Button
                size="sm"
                variant="secondary"
                onClick={onOpenTerminal}
                className="w-full justify-center text-xs"
              >
                <Terminal className="w-3.5 h-3.5" />
                {tx("Open Integrated Terminal")}
              </Button>
            )}
          </div>
        ) : loading && prs.length === 0 && issues.length === 0 ? (
          <div className="py-10 text-center text-xs text-faint font-mono">
            {tx("Fetching from GitHub…")}
          </div>
        ) : subView === "prs" ? (
          filteredPrs.length === 0 ? (
            <div className="py-10 text-center text-xs text-faint">
              No {stateFilter} pull requests found.
            </div>
          ) : (
            filteredPrs.map((pr) => (
              <div
                key={pr.number}
                className="rounded-xl border border-edge bg-card/80 hover:border-accent/40 p-3 space-y-2 transition-colors"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-[11px] font-mono text-accent">
                        #{pr.number}
                      </span>
                      {pr.isDraft && <Badge variant="muted">{tx("Draft")}</Badge>}
                      {pr.reviewDecision === "APPROVED" && (
                        <Badge variant="success">{tx("Approved")}</Badge>
                      )}
                      {pr.reviewDecision === "CHANGES_REQUESTED" && (
                        <Badge variant="warning">{tx("Changes")}</Badge>
                      )}
                      {pr.state === "MERGED" && (
                        <Badge variant="accent">{tx("Merged")}</Badge>
                      )}
                    </div>
                    <h4 className="text-xs font-medium text-ink mt-1 leading-snug break-words">
                      {pr.title}
                    </h4>
                  </div>
                  <button
                    type="button"
                    onClick={() => void openExternalLink(pr.url)}
                    title={tx("Open on GitHub")}
                    className="p-1 rounded-md text-faint hover:text-ink hover:bg-raised transition-colors shrink-0 cursor-pointer"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="flex items-center justify-between gap-2 text-[10.5px] font-mono text-faint">
                  <span className="truncate">
                    {pr.headRefName} → {pr.baseRefName}
                  </span>
                  <span className="shrink-0">
                    <span className="text-success">+{pr.additions}</span>{" "}
                    <span className="text-danger">-{pr.deletions}</span>
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 text-[10.5px] text-faint">
                  <span>@{pr.author}</span>
                  <span>{formatRelativeTime(pr.updatedAt)}</span>
                </div>

                <div className="flex items-center gap-1.5 pt-1 border-t border-edge/60">
                  {onSendToChat && (
                    <button
                      type="button"
                      onClick={() =>
                        onSendToChat(
                          `Review Pull Request #${pr.number} ("${pr.title}", branch \`${pr.headRefName}\` → \`${pr.baseRefName}\`). Summarize key changes, potential bugs, and suggested improvements.`,
                        )
                      }
                      className="flex-1 flex items-center justify-center gap-1 px-2 py-1 rounded-lg bg-accent/15 text-accent hover:bg-accent/25 text-[11px] font-medium transition-colors cursor-pointer"
                    >
                      <Sparkles className="w-3 h-3" />
                      <span>{tx("Review in Chat")}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={checkingOut === pr.number}
                    onClick={() => void handleCheckout(pr.number)}
                    className="flex items-center justify-center gap-1 px-2.5 py-1 rounded-lg bg-raised text-muted hover:text-ink border border-edge text-[11px] transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <GitBranch className="w-3 h-3" />
                    <span>
                      {checkingOut === pr.number ? "Switching…" : "Checkout"}
                    </span>
                  </button>
                </div>
              </div>
            ))
          )
        ) : filteredIssues.length === 0 ? (
          <div className="py-10 text-center text-xs text-faint">
            No {stateFilter} issues found.
          </div>
        ) : (
          filteredIssues.map((issue) => (
            <div
              key={issue.number}
              className="rounded-xl border border-edge bg-card/80 hover:border-accent/40 p-3 space-y-2 transition-colors"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[11px] font-mono text-accent">
                      #{issue.number}
                    </span>
                    {issue.labels.slice(0, 3).map((label) => (
                      <Badge key={label} variant="default">
                        {label}
                      </Badge>
                    ))}
                  </div>
                  <h4 className="text-xs font-medium text-ink mt-1 leading-snug break-words">
                    {issue.title}
                  </h4>
                </div>
                <button
                  type="button"
                  onClick={() => void openExternalLink(issue.url)}
                  title={tx("Open on GitHub")}
                  className="p-1 rounded-md text-faint hover:text-ink hover:bg-raised transition-colors shrink-0 cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="flex items-center justify-between gap-2 text-[10.5px] text-faint">
                <span>@{issue.author}</span>
                <span className="flex items-center gap-2">
                  {issue.commentsCount > 0 && (
                    <span className="flex items-center gap-0.5">
                      <MessageSquare className="w-3 h-3" />
                      {issue.commentsCount}
                    </span>
                  )}
                  <span>{formatRelativeTime(issue.updatedAt)}</span>
                </span>
              </div>

              {onSendToChat && (
                <div className="pt-1 border-t border-edge/60">
                  <button
                    type="button"
                    onClick={() =>
                      onSendToChat(
                        `Analyze and implement a fix for GitHub Issue #${issue.number}: "${issue.title}". Inspect the relevant code in this repository and propose/apply the fix.`,
                      )
                    }
                    className="w-full flex items-center justify-center gap-1 px-2 py-1 rounded-lg bg-accent/15 text-accent hover:bg-accent/25 text-[11px] font-medium transition-colors cursor-pointer"
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>{tx("Solve Issue in Chat")}</span>
                  </button>
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
