import { useEffect, useMemo, useRef, useState, type DragEvent, type KeyboardEvent } from "react";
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
  Minimize2,
  Paperclip,
  Plus,
  Settings,
  Sparkles,
  Square,
  Terminal,
  X,
} from "lucide-react";
import { AsciiMatrixSurface, HoverGlideList, ProviderBrandIcon } from "../../components/ui";
import type { AccessMode, SlashCommandDef, SlashCommandSource } from "../../core/contracts/types";
import { useProvidersStore } from "../../core/store/useProvidersStore";
import { useSettingsStore } from "../../core/store/useSettingsStore";
import { useZetaStore } from "../../core/store/useZetaStore";
import { cn } from "../../lib/cn";
import { useT } from "../../lib/i18n";
import { isTauriRuntime, listProjectFilesNative } from "../../lib/tauri";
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
const EMPTY_COMMANDS: SlashCommandDef[] = [];

const SOURCE_BADGE_LABELS: Record<SlashCommandSource, string> = {
  zeta: "Zeta",
  session: "Live",
  project: "Project",
  user: "User",
  skill: "Skill",
  builtin: "CLI",
};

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
  const t = useT();
  const [draft, setDraft] = useState("");
  const [attachments, setAttachments] = useState<string[]>([]);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [modelPopoverOpen, setModelPopoverOpen] = useState(false);
  const [accessPopoverOpen, setAccessPopoverOpen] = useState(false);
  const [workInPopoverOpen, setWorkInPopoverOpen] = useState(false);
  const [hoveredMetric, setHoveredMetric] = useState<"usage" | "context" | null>(null);
  const [slashIndex, setSlashIndex] = useState(0);
  const [mentionIndex, setMentionIndex] = useState(0);
  const [menuDismissed, setMenuDismissed] = useState(false);
  const [projectFiles, setProjectFiles] = useState<string[]>([]);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const activeThreadId = useZetaStore((s) => s.activeThreadId);
  const thread = useZetaStore((s) =>
    s.activeThreadId ? s.threads[s.activeThreadId] : undefined,
  );
  const projects = useZetaStore((s) => s.projects);
  const harnesses = useZetaStore((s) => s.harnesses);
  const providerCommands = useZetaStore((s) => s.providerCommands);
  const accountsByProvider = useProvidersStore((s) => s.accountsByProvider);
  const subqAnalyzeEnabled = useSettingsStore((s) => s.subqAnalyzeEnabled);

  const sendMessage = useZetaStore((s) => s.sendMessage);
  const compactThreadContext = useZetaStore((s) => s.compactThreadContext);
  const fetchProviderCommands = useZetaStore((s) => s.fetchProviderCommands);
  const composerSnippets = useZetaStore((s) => s.composerSnippets);
  const removeComposerSnippet = useZetaStore((s) => s.removeComposerSnippet);
  const clearComposerSnippets = useZetaStore((s) => s.clearComposerSnippets);
  const pendingDraftAppend = useZetaStore((s) => s.pendingDraftAppend);
  const clearPendingDraftAppend = useZetaStore((s) => s.clearPendingDraftAppend);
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

  const currentProjectPath = useMemo(() => {
    if (!thread) return undefined;
    return projects.find((p) => p.id === thread.projectId)?.path;
  }, [projects, thread]);

  // Auto-discover slash commands whenever the active provider or project changes
  useEffect(() => {
    if (!thread?.activeProvider) return;
    void fetchProviderCommands(thread.activeProvider, currentProjectPath);
  }, [thread?.activeProvider, currentProjectPath, fetchProviderCommands]);

  // Load real workspace files for `@` mentions when running in Tauri desktop
  useEffect(() => {
    if (!currentProjectPath || !isTauriRuntime()) {
      setProjectFiles([]);
      return;
    }
    let cancelled = false;
    void listProjectFilesNative(currentProjectPath)
      .then(async (rootEntries) => {
        if (cancelled) return;
        const collected: string[] = [];
        const subDirs: string[] = [];
        for (const e of rootEntries) {
          if (e.name.startsWith(".") || e.name === "node_modules" || e.name === "target" || e.name === "dist") {
            continue;
          }
          if (e.isDir) {
            if (subDirs.length < 6) subDirs.push(e.relativePath);
          } else {
            collected.push(e.relativePath);
          }
        }
        const nestedLists = await Promise.all(
          subDirs.map((dir) => listProjectFilesNative(currentProjectPath, dir).catch(() => [])),
        );
        if (cancelled) return;
        for (const list of nestedLists) {
          for (const e of list) {
            if (!e.isDir) collected.push(e.relativePath);
          }
        }
        setProjectFiles(collected);
      })
      .catch(() => {
        if (!cancelled) setProjectFiles([]);
      });
    return () => {
      cancelled = true;
    };
  }, [currentProjectPath]);

  // Reset autocomplete selection whenever draft changes
  useEffect(() => {
    setSlashIndex(0);
    setMentionIndex(0);
    setMenuDismissed(false);
  }, [draft]);

  // Apply text mentions / quotes pushed from global SelectionActionBar
  useEffect(() => {
    if (!pendingDraftAppend) return;
    setDraft((prev) =>
      prev && !prev.endsWith(" ") && !prev.endsWith("\n")
        ? `${prev} ${pendingDraftAppend.text}`
        : `${prev}${pendingDraftAppend.text}`,
    );
    clearPendingDraftAppend();
    requestAnimationFrame(() => textareaRef.current?.focus());
  }, [pendingDraftAppend, clearPendingDraftAppend]);

  if (!thread || !activeThreadId) return null;

  const activeHarness =
    harnesses.find((h) => h.id === thread.activeProvider) ?? harnesses[0];
  const activeModelObj = activeHarness?.models.find((m) => m.id === thread.activeModel);
  const activeProject = projects.find((p) => p.id === thread.projectId);
  const isWorking = thread.status === "working";
  const isMultiline =
    draft.includes("\n") ||
    draft.length > 72 ||
    attachments.length > 0 ||
    composerSnippets.length > 0;

  // Detect `@query` at the end of the draft for instant file autocomplete
  const mentionPool =
    projectFiles.length > 0
      ? projectFiles
      : thread.changedFiles.length > 0
        ? thread.changedFiles.map((f) => f.path)
        : WORKSPACE_FILES;
  const mentionMatch = !menuDismissed ? draft.match(/(?:^|\s)@([\w./-]*)$/) : null;
  const mentionQuery = mentionMatch ? mentionMatch[1].toLowerCase() : null;
  const mentionSuggestions =
    mentionQuery !== null
      ? Array.from(new Set(mentionPool))
          .filter((f) => f.toLowerCase().includes(mentionQuery))
          .slice(0, 8)
      : [];

  // Detect leading `/command` (including namespaces like `/git:commit` or `/team/review`)
  const slashMatch = !menuDismissed ? draft.match(/^\/([^\s]*)$/) : null;
  const slashQuery = slashMatch ? slashMatch[1].toLowerCase() : null;

  interface ComposerSlashOption {
    id: string;
    cmd: string;
    name: string;
    desc: string;
    argumentHint?: string;
    source: SlashCommandSource;
    icon: typeof Terminal;
    kind: "zeta" | "provider";
    run?: () => void;
  }

  const activeProviderCmds =
    providerCommands[thread.activeProvider] ?? EMPTY_COMMANDS;

  const slashCommands: ComposerSlashOption[] = (() => {
    if (slashQuery === null) return [];

    const zetaNative: ComposerSlashOption[] = [
      {
        id: "zeta:new",
        cmd: "/new",
        name: "new",
        desc: "Start a new chat thread",
        source: "zeta",
        icon: Plus,
        kind: "zeta",
        run: () => void createThread(thread.projectId),
      },
      ...(subqAnalyzeEnabled
        ? [
            {
              id: "zeta:analyze",
              cmd: "/analyze",
              name: "analyze",
              desc: "Audit & index repository with SubQ Savant (read-only)",
              source: "zeta" as const,
              icon: Sparkles,
              kind: "zeta" as const,
              run: () =>
                void sendMessage(
                  "Analyze this repository in read-only mode (delegating to SubQ Savant if available) and return a compact architecture map, key entry points, and pending tasks.",
                ),
            },
          ]
        : []),
      {
        id: "zeta:compact",
        cmd: "/compact",
        name: "compact",
        desc: "Compact context locally (0 extra LLM tokens)",
        source: "zeta",
        icon: Minimize2,
        kind: "zeta",
        run: () => void compactThreadContext(activeThreadId),
      },
      {
        id: "zeta:plan",
        cmd: "/plan",
        name: "plan",
        desc: thread.planMode ? "Disable Plan Mode" : "Enable Plan Mode before editing",
        source: "zeta",
        icon: Sparkles,
        kind: "zeta",
        run: () => toggleThreadPlanMode(activeThreadId),
      },
      {
        id: "zeta:fork",
        cmd: "/fork",
        name: "fork",
        desc: "Fork current thread into a new branch",
        source: "zeta",
        icon: GitFork,
        kind: "zeta",
        run: () => void forkThread(activeThreadId),
      },
      {
        id: "zeta:diff",
        cmd: "/diff",
        name: "diff",
        desc: "Open Diff & Changes inspector",
        source: "zeta",
        icon: FileCode2,
        kind: "zeta",
        run: () => {
          setInspectorOpen(true);
          setInspectorTab("diff");
        },
      },
      {
        id: "zeta:context",
        cmd: "/context",
        name: "context",
        desc: "Inspect Compact Context & Handoff state",
        source: "zeta",
        icon: Layers,
        kind: "zeta",
        run: () => {
          setInspectorOpen(true);
          setInspectorTab("context");
        },
      },
      {
        id: "zeta:archive",
        cmd: "/archive",
        name: "archive",
        desc: "Archive this thread",
        source: "zeta",
        icon: Archive,
        kind: "zeta",
        run: () => toggleArchiveThread(activeThreadId),
      },
      {
        id: "zeta:settings",
        cmd: "/settings",
        name: "settings",
        desc: "Open ZetaCode Settings & Themes",
        source: "zeta",
        icon: Settings,
        kind: "zeta",
        run: () => setActiveView("settings"),
      },
    ];

    const providerItems: ComposerSlashOption[] = activeProviderCmds.map((c) => ({
      id: c.id,
      cmd: `/${c.name}`,
      name: c.name,
      desc: c.description,
      argumentHint: c.argumentHint,
      source: c.source,
      icon: Terminal,
      kind: "provider",
    }));

    // Merge provider commands first (preserving provider-native overrides like Claude's /compact),
    // then ZetaCode-native commands that don't collide.
    const seen = new Set<string>();
    const merged: ComposerSlashOption[] = [];
    for (const item of [...providerItems, ...zetaNative]) {
      const key = item.name.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(item);
    }

    return merged
      .filter(
        (c) =>
          c.name.toLowerCase().includes(slashQuery) ||
          c.desc.toLowerCase().includes(slashQuery),
      )
      .slice(0, 12);
  })();

  const runSlashCommand = (item: ComposerSlashOption, mode: "tab" | "enter") => {
    if (item.kind === "zeta" && item.run) {
      setDraft("");
      item.run();
      textareaRef.current?.focus();
      return;
    }

    // Provider CLI command: Tab or commands with arguments fill `/name ` so the user can add args
    if (mode === "tab" || item.argumentHint) {
      setDraft(`/${item.name} `);
      textareaRef.current?.focus();
      return;
    }

    setDraft("");
    if (isWorking) {
      enqueuePrompt(activeThreadId, `/${item.name}`);
    } else {
      void sendMessage(`/${item.name}`);
    }
    textareaRef.current?.focus();
  };

  const insertMention = (filePath: string) => {
    setDraft((prev) => prev.replace(/@[\w./-]*$/, `@${filePath} `));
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
    if (!draft.trim() && attachments.length === 0 && composerSnippets.length === 0) return;
    const filePrefix =
      attachments.length > 0 ? `${attachments.join(" ")}\n` : "";
    const snippetPrefix =
      composerSnippets.length > 0
        ? `${composerSnippets
            .map(
              (sn) =>
                `[Attached ${sn.label}]\n\`\`\`\n${sn.content}\n\`\`\``,
            )
            .join("\n\n")}\n\n`
        : "";
    const text = `${filePrefix}${snippetPrefix}${draft.trim()}`.trim();
    setDraft("");
    setAttachments([]);
    if (composerSnippets.length > 0) clearComposerSnippets();
    if (textareaRef.current) textareaRef.current.style.height = "auto";
    if (isWorking) {
      enqueuePrompt(activeThreadId, text);
      return;
    }
    void sendMessage(text);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (slashCommands.length > 0) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setSlashIndex((i) => (i + 1) % slashCommands.length);
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setSlashIndex((i) => (i - 1 + slashCommands.length) % slashCommands.length);
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        setMenuDismissed(true);
        return;
      }
      if (e.key === "Tab" || (e.key === "Enter" && !e.shiftKey)) {
        e.preventDefault();
        const picked = slashCommands[Math.min(slashIndex, slashCommands.length - 1)];
        if (picked) runSlashCommand(picked, e.key === "Tab" ? "tab" : "enter");
        return;
      }
    }
    if (mentionSuggestions.length > 0) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setMentionIndex((i) => (i + 1) % mentionSuggestions.length);
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setMentionIndex((i) => (i - 1 + mentionSuggestions.length) % mentionSuggestions.length);
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        setMenuDismissed(true);
        return;
      }
      if (e.key === "Tab" || (e.key === "Enter" && !e.shiftKey)) {
        e.preventDefault();
        const picked = mentionSuggestions[Math.min(mentionIndex, mentionSuggestions.length - 1)];
        if (picked) insertMention(picked);
        return;
      }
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
          <div className="absolute bottom-full left-0 mb-2 w-full max-w-md rounded-xl border border-edge-strong bg-overlay backdrop-blur-2xl shadow-2xl p-1.5 z-30 max-h-72 overflow-y-auto">
            <div className="flex items-center justify-between px-2 py-1 text-[10px] font-mono uppercase tracking-wider text-faint">
              <span className="inline-flex items-center gap-1.5">
                <Terminal className="h-3 w-3 text-accent" />
                {activeHarness?.displayName ?? thread.activeProvider} commands
              </span>
              <span>↑↓ · Tab · Enter</span>
            </div>
            <HoverGlideList>
              {slashCommands.map((item, idx) => {
                const Icon = item.icon;
                const active = idx === Math.min(slashIndex, slashCommands.length - 1);
                return (
                  <button
                    key={item.id}
                    type="button"
                    data-glide-item
                    onMouseEnter={() => setSlashIndex(idx)}
                    onClick={() => runSlashCommand(item, "enter")}
                    className={cn(
                      "w-full flex items-center justify-between gap-2 px-2 h-8 rounded-lg text-left text-xs text-ink cursor-pointer transition-colors",
                      active && "bg-raised-hover",
                    )}
                  >
                    <span className="inline-flex items-center gap-2 min-w-0 flex-1">
                      <Icon className="h-3.5 w-3.5 text-accent shrink-0" />
                      <span className="font-mono font-medium text-ink shrink-0">
                        {item.cmd}
                      </span>
                      {item.argumentHint && (
                        <span className="font-mono text-[10.5px] text-accent/80 shrink-0 hidden sm:inline">
                          {item.argumentHint}
                        </span>
                      )}
                      <span className="text-[11px] text-faint truncate">{item.desc}</span>
                    </span>
                    <span
                      className={cn(
                        "px-1.5 py-0.5 rounded text-[9.5px] font-mono shrink-0",
                        item.source === "zeta"
                          ? "bg-raised text-muted"
                          : "bg-accent/15 text-accent",
                      )}
                    >
                      {SOURCE_BADGE_LABELS[item.source]}
                    </span>
                  </button>
                );
              })}
            </HoverGlideList>
          </div>
        )}

        {/* `@` File Mention Autocomplete Popover */}
        {mentionSuggestions.length > 0 && (
          <div className="absolute left-0 bottom-full mb-2 z-40 w-full max-w-[380px] rounded-xl border border-edge-strong bg-overlay backdrop-blur-2xl shadow-2xl p-1.5 max-h-64 overflow-y-auto">
            <div className="flex items-center justify-between px-2 py-1 font-mono text-[10px] uppercase tracking-wider text-faint">
              <span>Mention file</span>
              <span>↑↓ · Tab · Enter</span>
            </div>
            <HoverGlideList>
              <div className="space-y-0.5">
                {mentionSuggestions.map((filePath, idx) => {
                  const active =
                    idx === Math.min(mentionIndex, mentionSuggestions.length - 1);
                  return (
                    <button
                      key={filePath}
                      type="button"
                      data-glide-item
                      onMouseEnter={() => setMentionIndex(idx)}
                      onClick={() => insertMention(filePath)}
                      className={cn(
                        "w-full flex items-center gap-2 px-2 h-7 rounded-lg text-xs text-ink/90 hover:text-ink transition-colors cursor-pointer",
                        active && "bg-raised-hover text-ink",
                      )}
                    >
                      <FileCode2 className="h-3.5 w-3.5 text-accent shrink-0" />
                      <span className="font-mono truncate">{filePath}</span>
                    </button>
                  );
                })}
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
            "relative overflow-hidden rounded-[26px] border bg-card/95 transition-colors focus-within:border-edge-strong",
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
          {/* Dropped files & selection-attached context snippet chips */}
          {(attachments.length > 0 || composerSnippets.length > 0) && (
            <div className="flex flex-wrap items-center gap-1.5 px-1">
              {composerSnippets.map((sn) => (
                <span
                  key={sn.id}
                  title={sn.content.slice(0, 240)}
                  className="inline-flex items-center gap-1.5 h-6 pl-2 pr-1 rounded-md border border-accent/35 bg-accent/12 text-[11.5px] font-mono text-ink"
                >
                  {sn.sourceKind === "terminal" ? (
                    <Terminal className="h-3 w-3 text-accent shrink-0" />
                  ) : sn.sourceKind === "file" || sn.sourceKind === "diff" ? (
                    <FileCode2 className="h-3 w-3 text-accent shrink-0" />
                  ) : (
                    <Paperclip className="h-3 w-3 text-accent shrink-0" />
                  )}
                  <span className="truncate max-w-[200px]">{sn.label}</span>
                  <button
                    type="button"
                    onClick={() => removeComposerSnippet(sn.id)}
                    aria-label={`Remove ${sn.label}`}
                    className="flex items-center justify-center h-4 w-4 rounded hover:bg-raised text-faint hover:text-ink cursor-pointer"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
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
                    ? t("composer.placeholderWorking")
                    : t("composer.placeholder")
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
              onMouseDown={(e) => e.stopPropagation()}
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
                onMouseDown={(e) => e.stopPropagation()}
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
              onMouseDown={(e) => e.stopPropagation()}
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
