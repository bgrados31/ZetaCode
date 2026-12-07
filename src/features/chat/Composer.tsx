import { useRef, useState, type DragEvent, type KeyboardEvent } from "react";
import {
  Archive,
  ArrowUp,
  ChevronRight,
  Clock,
  CornerDownLeft,
  FileCode2,
  Folder,
  GitFork,
  Hand,
  Layers,
  Lock,
  Paperclip,
  Plus,
  Settings,
  Sparkles,
  Square,
  Terminal,
  X,
} from "lucide-react";
import { AsciiMatrixSurface, HoverGlideList, ProviderBrandIcon } from "../../components/ui";
import type { AccessMode } from "../../core/contracts/types";
import { useProvidersStore } from "../../core/store/useProvidersStore";
import { useZetaStore } from "../../core/store/useZetaStore";
import { cn } from "../../lib/cn";
import { AccessModePopover } from "./AccessModePopover";
import { ModelReasoningPopover } from "./ModelReasoningPopover";
import { WorkInPopover } from "./WorkInPopover";

const ACCESS_LABELS: Record<AccessMode, string> = {
  supervised: "Supervised",
  "auto-accept-edits": "Auto-accept edits",
  auto: "Auto",
  "full-access": "Full access",
};

const LEVEL_SHORT: Record<string, string> = {
  low: "Low",
  medium: "Medium",
  high: "High",
  max: "Extra high",
};

const WORKSPACE_FILES = [
  "src/styles/tokens.css",
  "src/core/contracts/types.ts",
  "src/core/adapters/mock.ts",
  "src/core/store/useZetaStore.ts",
  "src/features/chat/Composer.tsx",
  "src/features/chat/MessageItem.tsx",
  "src/features/inspector/RightInspector.tsx",
  "migrations/004_event_journal.sql",
];

const EMPTY_QUEUE: never[] = [];

function estimateAccountUsage(accountId: string, isDefault?: boolean): {
  sessionPct: number;
  weekPct: number;
} {
  let h = 0;
  for (let i = 0; i < accountId.length; i++) h = (h * 31 + accountId.charCodeAt(i)) % 97;
  return {
    sessionPct: isDefault ? 4 + (h % 28) : h % 12,
    weekPct: isDefault ? 18 + (h % 45) : 2 + (h % 19),
  };
}

export function Composer() {
  const [draft, setDraft] = useState("");
  const [attachments, setAttachments] = useState<string[]>([]);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [modelPopoverOpen, setModelPopoverOpen] = useState(false);
  const [accessPopoverOpen, setAccessPopoverOpen] = useState(false);
  const [workInPopoverOpen, setWorkInPopoverOpen] = useState(false);
  const [hoveredMetric, setHoveredMetric] = useState<"usage" | "context" | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const activeThreadId = useZetaStore((s) => s.activeThreadId);
  const thread = useZetaStore((s) =>
    s.activeThreadId ? s.threads[s.activeThreadId] : undefined,
  );
  const projects = useZetaStore((s) => s.projects);
  const harnesses = useZetaStore((s) => s.harnesses);
  const accountsByProvider = useProvidersStore((s) => s.accountsByProvider);

  const sendMessage = useZetaStore((s) => s.sendMessage);
  const enqueuePrompt = useZetaStore((s) => s.enqueuePrompt);
  const removeQueuedPrompt = useZetaStore((s) => s.removeQueuedPrompt);
  const sendQueuedPromptNow = useZetaStore((s) => s.sendQueuedPromptNow);
  const queuedPrompts = useZetaStore((s) =>
    s.activeThreadId ? (s.queuedPromptsByThread[s.activeThreadId] ?? EMPTY_QUEUE) : EMPTY_QUEUE,
  );
  const interruptActiveThread = useZetaStore((s) => s.interruptActiveThread);
  const createThread = useZetaStore((s) => s.createThread);
  const forkThread = useZetaStore((s) => s.forkThread);
  const toggleArchiveThread = useZetaStore((s) => s.toggleArchiveThread);
  const toggleThreadPlanMode = useZetaStore((s) => s.toggleThreadPlanMode);
  const setActiveView = useZetaStore((s) => s.setActiveView);
  const setAddProjectModalOpen = useZetaStore((s) => s.setAddProjectModalOpen);
  const setInspectorTab = useZetaStore((s) => s.setInspectorTab);
  const setInspectorOpen = useZetaStore((s) => s.setInspectorOpen);

  if (!thread || !activeThreadId) return null;

  const activeHarness =
    harnesses.find((h) => h.id === thread.activeProvider) ?? harnesses[0];
  const activeModelObj = activeHarness?.models.find((m) => m.id === thread.activeModel);
  const activeProject = projects.find((p) => p.id === thread.projectId);
  const isWorking = thread.status === "working";
  const isMultiline =
    draft.includes("\n") || draft.length > 72 || attachments.length > 0;

  // Detect `@query` at the end of the draft for instant file autocomplete
  const mentionMatch = draft.match(/(?:^|\s)@([\w./-]*)$/);
  const mentionQuery = mentionMatch ? mentionMatch[1].toLowerCase() : null;
  const mentionSuggestions =
    mentionQuery !== null
      ? WORKSPACE_FILES.filter((f) => f.toLowerCase().includes(mentionQuery)).slice(0, 6)
      : [];

  // Detect leading `/command` for instant slash commands
  const slashMatch = draft.match(/^\/([a-z-]*)$/i);
  const slashQuery = slashMatch ? slashMatch[1].toLowerCase() : null;
  const slashCommands =
    slashQuery !== null
      ? [
          {
            cmd: "/new",
            desc: "Start a new chat thread",
            icon: Plus,
            run: () => void createThread(thread.projectId),
          },
          {
            cmd: "/plan",
            desc: thread.planMode ? "Disable Plan Mode" : "Enable Plan Mode before editing",
            icon: Sparkles,
            run: () => toggleThreadPlanMode(activeThreadId),
          },
          {
            cmd: "/fork",
            desc: "Fork current thread into a new branch",
            icon: GitFork,
            run: () => void forkThread(activeThreadId),
          },
          {
            cmd: "/diff",
            desc: "Open Diff & Changes inspector",
            icon: FileCode2,
            run: () => {
              setInspectorOpen(true);
              setInspectorTab("diff");
            },
          },
          {
            cmd: "/context",
            desc: "Inspect Compact Context & Handoff state",
            icon: Layers,
            run: () => {
              setInspectorOpen(true);
              setInspectorTab("context");
            },
          },
          {
            cmd: "/archive",
            desc: "Archive this thread",
            icon: Archive,
            run: () => toggleArchiveThread(activeThreadId),
          },
          {
            cmd: "/settings",
            desc: "Open ZetaCode Settings & Themes",
            icon: Settings,
            run: () => setActiveView("settings"),
          },
        ].filter((c) => c.cmd.slice(1).includes(slashQuery))
      : [];

  const runSlashCommand = (cmd: (typeof slashCommands)[number]) => {
    setDraft("");
    cmd.run();
    textareaRef.current?.focus();
  };

  const insertMention = (filePath: string) => {
    setDraft((prev) => prev.replace(/@[\w./-]*$/, `${filePath} `));
    textareaRef.current?.focus();
  };

  const used = thread.contextUsage.usedTokens;
  const max = thread.contextUsage.maxTokens;
  const cached = thread.contextUsage.cachedTokens ?? 0;
  const pct = Math.min(100, Math.round((used / max) * 100));
  const ringCircumference = 2 * Math.PI * 5.5;
  const ringDashOffset = ringCircumference * (1 - pct / 100);

  const providerAccounts = accountsByProvider[thread.activeProvider] ?? [];
  const activeAccount =
    providerAccounts.find((a) => a.id === thread.activeAccountId) ??
    providerAccounts.find((a) => a.isDefault) ??
    providerAccounts[0];
  const accountUsage = activeAccount
    ? estimateAccountUsage(activeAccount.id, activeAccount.isDefault)
    : { sessionPct: 0, weekPct: 0 };
  const usageDashOffset = ringCircumference * (1 - accountUsage.weekPct / 100);

  const handleSend = () => {
    if (!draft.trim() && attachments.length === 0) return;
    const prefix =
      attachments.length > 0 ? `${attachments.join(" ")}\n` : "";
    const text = `${prefix}${draft.trim()}`.trim();
    setDraft("");
    setAttachments([]);
    if (textareaRef.current) textareaRef.current.style.height = "auto";
    if (isWorking) {
      enqueuePrompt(activeThreadId, text);
      return;
    }
    void sendMessage(text);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (slashCommands.length > 0 && (e.key === "Tab" || e.key === "Enter")) {
      e.preventDefault();
      runSlashCommand(slashCommands[0]);
      return;
    }
    if (mentionSuggestions.length > 0 && (e.key === "Tab" || e.key === "Enter")) {
      e.preventDefault();
      insertMention(mentionSuggestions[0]);
      return;
    }
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingFile(false);
    const dropped = Array.from(e.dataTransfer.files).map((f) => f.name);
    if (dropped.length > 0) {
      setAttachments((prev) => Array.from(new Set([...prev, ...dropped])));
    }
  };

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 px-3 sm:px-6 pt-6 pb-safe">
      <div className="pointer-events-auto relative mx-auto w-full max-w-[660px]">
        {/* `/` Slash Command Autocomplete Popover */}
        {slashCommands.length > 0 && (
          <div className="absolute bottom-full left-0 mb-2 w-full max-w-sm rounded-xl border border-edge-strong bg-overlay backdrop-blur-2xl shadow-2xl p-1.5 z-30">
            <div className="flex items-center justify-between px-2 py-1 text-[10px] font-mono uppercase tracking-wider text-faint">
              <span className="inline-flex items-center gap-1.5">
                <Terminal className="h-3 w-3 text-accent" />
                Slash commands
              </span>
              <span>Tab / Enter</span>
            </div>
            <HoverGlideList>
              {slashCommands.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.cmd}
                    type="button"
                    data-glide-item
                    onClick={() => runSlashCommand(item)}
                    className="w-full flex items-center justify-between gap-2 px-2 h-8 rounded-lg text-left text-xs text-ink cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2 min-w-0">
                      <Icon className="h-3.5 w-3.5 text-accent shrink-0" />
                      <span className="font-mono font-medium text-ink">{item.cmd}</span>
                      <span className="text-[11px] text-faint truncate">{item.desc}</span>
                    </span>
                  </button>
                );
              })}
            </HoverGlideList>
          </div>
        )}

        {/* `@` File Mention Autocomplete Popover */}
        {mentionSuggestions.length > 0 && (
          <div className="absolute left-0 bottom-full mb-2 z-40 w-full max-w-[360px] rounded-xl border border-edge-strong bg-overlay backdrop-blur-2xl shadow-2xl p-1.5">
            <div className="px-2 py-1 font-mono text-[10px] uppercase tracking-wider text-faint">
              Mention file · Tab / Enter
            </div>
            <HoverGlideList>
              <div className="space-y-0.5">
                {mentionSuggestions.map((filePath) => (
                  <button
                    key={filePath}
                    type="button"
                    data-glide-item
                    onClick={() => insertMention(filePath)}
                    className="w-full flex items-center gap-2 px-2 h-7 rounded-lg text-xs text-ink/90 hover:text-ink transition-colors cursor-pointer"
                  >
                    <FileCode2 className="h-3.5 w-3.5 text-accent shrink-0" />
                    <span className="font-mono truncate">{filePath}</span>
                  </button>
                ))}
              </div>
            </HoverGlideList>
          </div>
        )}

        {/* Queued follow-up prompts waiting for the current turn to finish */}
        {queuedPrompts.length > 0 && (
          <div className="mb-2 space-y-1">
            {queuedPrompts.map((q, idx) => (
              <div
                key={q.id}
                className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl border border-edge bg-overlay/95 backdrop-blur-xl text-xs shadow-sm animate-[fadeRoll_180ms_ease-out]"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Clock className="h-3 w-3 text-accent shrink-0" />
                  <span className="font-mono text-[10px] uppercase tracking-wider text-faint shrink-0">
                    Queue #{idx + 1}
                  </span>
                  <span className="text-ink/90 truncate">{q.text}</span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => void sendQueuedPromptNow(activeThreadId, q.id)}
                    title="Interrupt current turn and send now"
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10.5px] text-accent hover:bg-accent-soft transition-colors cursor-pointer"
                  >
                    <CornerDownLeft className="h-2.5 w-2.5" />
                    <span>Send now</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => removeQueuedPrompt(activeThreadId, q.id)}
                    title="Remove from queue"
                    className="flex items-center justify-center h-5 w-5 rounded hover:bg-raised text-faint hover:text-ink transition-colors cursor-pointer"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Zeron exact compact single-line pill -> auto-expands on multiline or attachments */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDraggingFile(true);
          }}
          onDragLeave={() => setIsDraggingFile(false)}
          onDrop={handleDrop}
          className={cn(
            "relative overflow-hidden rounded-[26px] border bg-raised backdrop-blur-[16px] transition-colors focus-within:border-edge-strong",
            isDraggingFile
              ? "border-accent bg-accent-soft/30"
              : isWorking
                ? "border-accent/35"
                : "border-edge",
            isMultiline
              ? "p-3 flex flex-col gap-2"
              : "px-2.5 h-[48px] flex items-center gap-2.5",
          )}
        >
          {/* Subtle 60fps Matrix signal beam along the top edge while the agent is responding */}
          {isWorking && (
            <div className="pointer-events-none absolute inset-x-0 top-0 h-[8px] overflow-hidden opacity-80">
              <AsciiMatrixSurface mode="continuous" opacity={0.42} />
            </div>
          )}
          {/* Dropped / attached file chips */}
          {attachments.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 px-1">
              {attachments.map((name) => (
                <span
                  key={name}
                  className="inline-flex items-center gap-1.5 h-6 pl-2 pr-1 rounded-md border border-edge bg-terminal text-[11.5px] font-mono text-ink/90"
                >
                  <Paperclip className="h-3 w-3 text-accent shrink-0" />
                  <span className="truncate max-w-[160px]">{name}</span>
                  <button
                    type="button"
                    onClick={() =>
                      setAttachments((prev) => prev.filter((a) => a !== name))
                    }
                    className="flex items-center justify-center h-4 w-4 rounded hover:bg-raised text-faint hover:text-ink cursor-pointer"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          )}

          {!isMultiline ? (
            <>
              <button
                type="button"
                onClick={() => setAddProjectModalOpen(true)}
                title="Add or open project"
                className="flex items-center justify-center h-7 w-7 rounded-full bg-raised hover:bg-raised-hover text-muted hover:text-ink transition-colors cursor-pointer shrink-0"
              >
                <Plus className="h-4 w-4" />
              </button>

              <textarea
                ref={textareaRef}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={onKeyDown}
                rows={1}
                placeholder={
                  isWorking
                    ? "Type a follow-up to queue while agent works…"
                    : 'Ask anything, @ to mention… (try "limit" or "ideas")'
                }
                className="flex-1 min-w-0 resize-none bg-transparent text-[14px] leading-[22px] text-ink placeholder:text-faint focus:outline-none py-1 overflow-hidden"
              />

              {isWorking ? (
                <div className="flex items-center gap-1.5 shrink-0">
                  {(draft.trim() || attachments.length > 0) && (
                    <button
                      type="button"
                      onClick={handleSend}
                      title="Queue follow-up prompt (Enter)"
                      className="inline-flex items-center gap-1 h-7 px-2.5 rounded-full bg-accent-soft border border-accent/35 text-accent text-[11px] font-medium hover:bg-accent/25 transition-colors cursor-pointer"
                    >
                      <Clock className="h-3 w-3" />
                      <span>Queue</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void interruptActiveThread()}
                    title="Pause / Stop generation"
                    className="flex items-center justify-center h-8 w-8 rounded-full bg-ink text-bg hover:opacity-90 transition-opacity cursor-pointer shrink-0"
                  >
                    <Square className="h-3 w-3 fill-current" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={!draft.trim() && attachments.length === 0}
                  onClick={handleSend}
                  title="Send message (Enter)"
                  className="flex items-center justify-center h-8 w-8 rounded-full bg-ink text-bg hover:opacity-90 disabled:opacity-35 disabled:pointer-events-none transition-opacity cursor-pointer shrink-0"
                >
                  <ArrowUp className="h-4 w-4 stroke-[2.25]" />
                </button>
              )}
            </>
          ) : (
            <>
              <textarea
                ref={textareaRef}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={onKeyDown}
                rows={3}
                placeholder='Ask anything, @ to mention… (try "limit" or "ideas")'
                className="w-full resize-none bg-transparent px-1 text-[14px] leading-[22px] text-ink placeholder:text-faint focus:outline-none max-h-52"
              />
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setAddProjectModalOpen(true)}
                  title="Add or open project"
                  className="flex items-center justify-center h-7 w-7 rounded-full bg-raised hover:bg-raised-hover text-muted hover:text-ink transition-colors cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                </button>
                {isWorking ? (
                  <button
                    type="button"
                    onClick={() => void interruptActiveThread()}
                    title="Pause / Stop generation"
                    className="flex items-center justify-center h-8 w-8 rounded-full bg-ink text-bg hover:opacity-90 transition-opacity cursor-pointer"
                  >
                    <Square className="h-3 w-3 fill-current" />
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={!draft.trim() && attachments.length === 0}
                    onClick={handleSend}
                    title="Send message (Enter)"
                    className="flex items-center justify-center h-8 w-8 rounded-full bg-ink text-bg hover:opacity-90 disabled:opacity-35 disabled:pointer-events-none transition-opacity cursor-pointer"
                  >
                    <ArrowUp className="h-4 w-4 stroke-[2.25]" />
                  </button>
                )}
              </div>
            </>
          )}
        </div>

        {/* Footer strip below pill */}
        <div className="relative flex flex-wrap items-center justify-between gap-2 mt-2 px-1.5 text-[12px] text-faint">
          <AccessModePopover
            open={accessPopoverOpen}
            onClose={() => setAccessPopoverOpen(false)}
            thread={thread}
            harness={activeHarness}
          />
          <WorkInPopover
            open={workInPopoverOpen}
            onClose={() => setWorkInPopoverOpen(false)}
            thread={thread}
            project={activeProject}
          />

          <div className="flex items-center gap-1 min-w-0">
            <button
              type="button"
              onClick={() => {
                setWorkInPopoverOpen(false);
                setModelPopoverOpen(false);
                setAccessPopoverOpen((v) => !v);
              }}
              className={cn(
                "inline-flex items-center gap-1.5 h-6 px-2 rounded-lg transition-colors cursor-pointer shrink-0",
                accessPopoverOpen
                  ? "bg-raised text-ink"
                  : "hover:text-ink hover:bg-raised",
              )}
            >
              {thread.accessMode === "full-access" ? (
                <Lock className="h-3 w-3" />
              ) : thread.accessMode === "supervised" ? (
                <Hand className="h-3 w-3" />
              ) : (
                <Sparkles className="h-3 w-3" />
              )}
              <span>{ACCESS_LABELS[thread.accessMode]}</span>
              {thread.planMode && (
                <span className="px-1 rounded bg-accent-soft text-accent text-[10px]">
                  Plan
                </span>
              )}
            </button>

            {activeProject && (
              <button
                type="button"
                onClick={() => {
                  setAccessPopoverOpen(false);
                  setModelPopoverOpen(false);
                  setWorkInPopoverOpen((v) => !v);
                }}
                className={cn(
                  "hidden sm:inline-flex items-center gap-1 h-6 px-2 rounded-lg transition-colors cursor-pointer min-w-0",
                  workInPopoverOpen
                    ? "bg-raised text-ink"
                    : "hover:text-ink hover:bg-raised",
                )}
              >
                <Folder className="h-3 w-3 shrink-0" />
                <span className="truncate max-w-[90px]">LOCAL-PC</span>
                <ChevronRight className="h-3 w-3 opacity-60 shrink-0" />
                <span className="truncate max-w-[110px]">{activeProject.name}</span>
                <ChevronRight className="h-3 w-3 opacity-60 shrink-0" />
                <span className="font-mono truncate max-w-[110px]">{thread.branch}</span>
              </button>
            )}
          </div>

          <div className="relative flex items-center gap-1.5 ml-auto">
            <ModelReasoningPopover
              open={modelPopoverOpen}
              onClose={() => setModelPopoverOpen(false)}
              thread={thread}
              harnesses={harnesses}
            />

            {/* Hover Telemetry Popup: Account 5h / Weekly Quota */}
            {hoveredMetric === "usage" && !modelPopoverOpen && (
              <div className="pointer-events-none absolute right-0 bottom-full mb-2 z-30 w-[228px] rounded-xl border border-edge-strong bg-overlay backdrop-blur-2xl shadow-2xl p-3 space-y-2.5 animate-[fadeRoll_140ms_ease-out]">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 min-w-0">
                    <ProviderBrandIcon
                      providerId={thread.activeProvider}
                      bare
                      size={13}
                      active
                    />
                    <span className="text-[12px] font-medium text-ink truncate">
                      {activeAccount?.label ?? activeHarness?.shortName ?? "Account"}
                    </span>
                  </span>
                  <span className="text-[10.5px] text-faint shrink-0">
                    {activeHarness?.shortName}
                  </span>
                </div>

                <div className="space-y-1.5">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-muted">5h limit</span>
                      <span className="font-mono tabular-nums text-ink">
                        {accountUsage.sessionPct}%
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-raised-hover overflow-hidden">
                      <div
                        className="h-full rounded-full bg-accent/90 transition-all"
                        style={{ width: `${Math.max(4, accountUsage.sessionPct)}%` }}
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-muted">Weekly usage</span>
                      <span className="font-mono tabular-nums text-ink">
                        {accountUsage.weekPct}%
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-raised-hover overflow-hidden">
                      <div
                        className="h-full rounded-full bg-accent/65 transition-all"
                        style={{ width: `${Math.max(4, accountUsage.weekPct)}%` }}
                      />
                    </div>
                  </div>
                </div>

                <div className="pt-1 border-t border-edge/60 text-[10.5px] text-faint">
                  Click to switch model or account
                </div>
              </div>
            )}

            {/* Hover Telemetry Popup: Context Window */}
            {hoveredMetric === "context" && !modelPopoverOpen && (
              <div className="pointer-events-none absolute right-0 bottom-full mb-2 z-30 w-[224px] rounded-xl border border-edge-strong bg-overlay backdrop-blur-2xl shadow-2xl p-3 space-y-2 animate-[fadeRoll_140ms_ease-out]">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-medium text-ink">Context window</span>
                  <span className="font-mono text-[11.5px] tabular-nums text-accent">
                    {pct}%
                  </span>
                </div>

                <div className="h-1.5 rounded-full bg-raised-hover overflow-hidden">
                  <div
                    className="h-full rounded-full bg-accent/85 transition-all"
                    style={{ width: `${Math.max(3, pct)}%` }}
                  />
                </div>

                <div className="flex items-center justify-between text-[10.5px] font-mono tabular-nums text-muted">
                  <span>
                    {used.toLocaleString()} / {max.toLocaleString()}
                  </span>
                  {cached > 0 && (
                    <span className="text-faint">{Math.round(cached / 1000)}k cached</span>
                  )}
                </div>

                <div className="pt-1 border-t border-edge/60 text-[10.5px] text-faint">
                  Click to inspect context state
                </div>
              </div>
            )}

            <button
              type="button"
              onMouseEnter={() => setHoveredMetric("usage")}
              onMouseLeave={() => setHoveredMetric((v) => (v === "usage" ? null : v))}
              onClick={() => {
                setHoveredMetric(null);
                setAccessPopoverOpen(false);
                setWorkInPopoverOpen(false);
                setModelPopoverOpen((v) => !v);
              }}
              className={cn(
                "inline-flex items-center gap-1.5 h-6 px-2 rounded-lg text-[12px] transition-colors cursor-pointer",
                modelPopoverOpen
                  ? "bg-raised text-ink"
                  : "text-muted hover:text-ink hover:bg-raised",
              )}
            >
              <ProviderBrandIcon
                providerId={thread.activeProvider}
                bare
                size={13}
                active
              />
              <span className="font-medium text-ink/90 truncate max-w-[130px]">
                {activeModelObj?.label ?? thread.activeModel}
              </span>
              <span className="text-faint">
                {LEVEL_SHORT[thread.reasoningLevel] ?? thread.reasoningLevel}
              </span>
              <svg className="h-3.5 w-3.5 -rotate-90 shrink-0" viewBox="0 0 14 14">
                <circle
                  cx="7"
                  cy="7"
                  r="5.5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  className="text-edge-strong"
                />
                <circle
                  cx="7"
                  cy="7"
                  r="5.5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={usageDashOffset}
                  strokeLinecap="round"
                  className="text-accent"
                />
              </svg>
            </button>

            <button
              type="button"
              onMouseEnter={() => setHoveredMetric("context")}
              onMouseLeave={() => setHoveredMetric((v) => (v === "context" ? null : v))}
              onClick={() => {
                setHoveredMetric(null);
                setInspectorTab("context");
                setInspectorOpen(true);
              }}
              aria-label={`Context window ${pct}%`}
              className="flex items-center justify-center h-6 w-6 rounded-lg hover:bg-raised transition-colors cursor-pointer"
            >
              <svg className="h-3.5 w-3.5 -rotate-90" viewBox="0 0 14 14">
                <circle
                  cx="7"
                  cy="7"
                  r="5.5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  className="text-edge-strong"
                />
                <circle
                  cx="7"
                  cy="7"
                  r="5.5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringDashOffset}
                  strokeLinecap="round"
                  className="text-muted"
                />
              </svg>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
