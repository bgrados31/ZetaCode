import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AddIcon as Plus,
  BookmarkIcon as Bookmark,
  CopyIcon as Copy,
  FolderIcon as Folder,
  ProgrammingIcon as TerminalIcon,
  TrashBinMinimalisticIcon as Trash2,
  Tuning2Icon as SlidersHorizontal,
} from "@solar-icons/react/linear";
import {
  Check,
  ClipboardPaste,
  CornerDownLeft,
  FileCode2,
  Play,
  Sparkles,
  Square,
  X,
} from "lucide-react";
import {
  AsciiMatrixSurface,
  AsciiSignalBar,
} from "../../components/ui/AsciiSignal";
import { Kbd } from "../../components/ui/Kbd";
import { useSettingsStore } from "../../core/store/useSettingsStore";
import { useZetaStore } from "../../core/store/useZetaStore";
import { cn } from "../../lib/cn";
import {
  isTauriRuntime,
  onTerminalExit,
  onTerminalOutput,
  terminalCompleteNative,
  terminalExecNative,
  terminalKillNative,
  type TerminalCompletion,
} from "../../lib/tauri";
import { tx } from "../../lib/i18n";

interface TerminalLine {
  id: string;
  kind: "command" | "stdout" | "stderr" | "system";
  text: string;
  cwd?: string;
}

interface TerminalSession {
  id: string;
  title: string;
  cwd: string;
  lines: TerminalLine[];
  running: boolean;
  lastCommand: string | null;
  lastExitCode: number | null;
  lastDurationMs: number | null;
  history: string[];
}

function createSession(index: number, initialCwd: string): TerminalSession {
  return {
    id: `term-${Date.now()}-${index}`,
    title: `shell ${index}`,
    cwd: initialCwd,
    running: false,
    lastCommand: null,
    lastExitCode: null,
    lastDurationMs: null,
    history: [],
    lines: [],
  };
}

function shortenCwd(cwd: string): string {
  const parts = cwd.split(/[\\/]/).filter(Boolean);
  if (parts.length <= 2) return cwd || "~";
  return `…/${parts.slice(-2).join("/")}`;
}

interface IntegratedTerminalProps {
  projectPath: string;
  onSendToChat?: (prompt: string) => void;
  autoFocusTrigger?: number;
}

export function IntegratedTerminal({
  projectPath,
  onSendToChat,
  autoFocusTrigger,
}: IntegratedTerminalProps) {
  const terminalMatrixBackdrop = useSettingsStore((s) => s.terminalMatrixBackdrop);
  const terminalMatrixPulse = useSettingsStore((s) => s.terminalMatrixPulse);
  const terminalFontSize = useSettingsStore((s) => s.terminalFontSize);
  const terminalFavorites = useSettingsStore((s) => s.terminalFavorites);
  const addTerminalFavorite = useSettingsStore((s) => s.addTerminalFavorite);
  const removeTerminalFavorite = useSettingsStore((s) => s.removeTerminalFavorite);
  const openSettings = useZetaStore((s) => s.openSettings);

  const [sessions, setSessions] = useState<TerminalSession[]>(() => [
    createSession(1, projectPath),
  ]);
  const [activeId, setActiveId] = useState<string>(() => sessions[0]?.id ?? "");
  const [input, setInput] = useState("");
  const [historyIndex, setHistoryIndex] = useState<number>(-1);
  const [copied, setCopied] = useState(false);
  const [typingGlow, setTypingGlow] = useState(false);
  const [responsePulseKey, setResponsePulseKey] = useState(0);

  // Favorites & Clipboard Modal
  const [snippetsOpen, setSnippetsOpen] = useState(false);
  const [snippetsTab, setSnippetsTab] = useState<"favorites" | "recent">("favorites");
  const [newFavLabel, setNewFavLabel] = useState("");
  const [newFavCmd, setNewFavCmd] = useState("");

  // Real shell Tab-completion state
  const [completions, setCompletions] = useState<TerminalCompletion[]>([]);
  const [completionIdx, setCompletionIdx] = useState(0);
  const [completionReplaceFrom, setCompletionReplaceFrom] = useState(0);
  const [completionBaseInput, setCompletionBaseInput] = useState("");

  const outputEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const typingTimerRef = useRef<number | null>(null);
  const tabCounterRef = useRef(1);
  const lineCounterRef = useRef(1);

  const activeSession = useMemo(
    () => sessions.find((s) => s.id === activeId) ?? sessions[0],
    [sessions, activeId],
  );

  useEffect(() => {
    if (!projectPath) return;
    setSessions((prev) =>
      prev.map((s) =>
        s.history.length === 0 && !s.running ? { ...s, cwd: projectPath } : s,
      ),
    );
  }, [projectPath]);

  useEffect(() => {
    if (autoFocusTrigger && autoFocusTrigger > 0) {
      inputRef.current?.focus();
    }
  }, [autoFocusTrigger]);

  useEffect(() => {
    outputEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [activeSession?.lines.length, activeSession?.running]);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    let active = true;
    let unlistenOut: (() => void) | null = null;
    let unlistenExit: (() => void) | null = null;

    void onTerminalOutput((payload) => {
      if (!active) return;
      const lineId = `out-${++lineCounterRef.current}`;
      setSessions((prev) =>
        prev.map((s) =>
          s.id === payload.sessionId
            ? {
                ...s,
                lines: [
                  ...s.lines.slice(-600),
                  {
                    id: lineId,
                    kind: payload.stream,
                    text: payload.text,
                  },
                ],
              }
            : s,
        ),
      );
    }).then((fn) => {
      if (!active) fn?.();
      else unlistenOut = fn;
    });

    void onTerminalExit((payload) => {
      if (!active) return;
      setResponsePulseKey((k) => k + 1);
      setSessions((prev) =>
        prev.map((s) =>
          s.id === payload.sessionId
            ? {
                ...s,
                running: false,
                cwd: payload.cwd || s.cwd,
                lastExitCode: payload.exitCode,
                lastDurationMs: payload.durationMs,
              }
            : s,
        ),
      );
    }).then((fn) => {
      if (!active) fn?.();
      else unlistenExit = fn;
    });

    return () => {
      active = false;
      unlistenOut?.();
      unlistenExit?.();
    };
  }, []);

  const clearCompletions = useCallback(() => {
    setCompletions([]);
    setCompletionIdx(0);
    setCompletionReplaceFrom(0);
    setCompletionBaseInput("");
  }, []);

  const applyCompletion = useCallback(
    (base: string, replaceFrom: number, item: TerminalCompletion) => {
      const next = `${base.slice(0, replaceFrom)}${item.value}`;
      setInput(next);
      inputRef.current?.focus();
    },
    [],
  );

  const triggerTypingPulse = () => {
    if (!terminalMatrixPulse) return;
    setTypingGlow(true);
    if (typingTimerRef.current !== null) {
      window.clearTimeout(typingTimerRef.current);
    }
    typingTimerRef.current = window.setTimeout(() => {
      setTypingGlow(false);
    }, 500);
  };

  const executeCommand = useCallback(
    async (rawCmd: string) => {
      const session = activeSession;
      if (!session) return;
      const cmd = rawCmd.trim();
      if (!cmd) return;

      clearCompletions();
      setSnippetsOpen(false);

      if (cmd === "clear" || cmd === "cls") {
        setSessions((prev) =>
          prev.map((s) =>
            s.id === session.id
              ? { ...s, lines: [], lastExitCode: null, lastCommand: null }
              : s,
          ),
        );
        setInput("");
        setHistoryIndex(-1);
        return;
      }

      const cmdLineId = `cmd-${++lineCounterRef.current}`;
      setSessions((prev) =>
        prev.map((s) =>
          s.id === session.id
            ? {
                ...s,
                running: true,
                lastCommand: cmd,
                lastExitCode: null,
                lastDurationMs: null,
                history:
                  s.history[0] === cmd ? s.history : [cmd, ...s.history.slice(0, 49)],
                lines: [
                  ...s.lines.slice(-600),
                  {
                    id: cmdLineId,
                    kind: "command",
                    text: cmd,
                    cwd: s.cwd,
                  },
                ],
              }
            : s,
        ),
      );
      setInput("");
      setHistoryIndex(-1);

      if (!isTauriRuntime()) {
        setResponsePulseKey((k) => k + 1);
        const fallbackText =
          cmd === "pwd"
            ? session.cwd
            : `Preview mode: "${cmd}" requires the ZetaCode desktop shell.`;
        setSessions((prev) =>
          prev.map((s) =>
            s.id === session.id
              ? {
                  ...s,
                  running: false,
                  lastExitCode: 0,
                  lastDurationMs: 12,
                  lines: [
                    ...s.lines,
                    {
                      id: `prev-${++lineCounterRef.current}`,
                      kind: "stdout",
                      text: fallbackText,
                    },
                  ],
                }
              : s,
          ),
        );
        return;
      }

      try {
        await terminalExecNative(session.id, cmd, session.cwd);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setSessions((prev) =>
          prev.map((s) =>
            s.id === session.id
              ? {
                  ...s,
                  running: false,
                  lastExitCode: 1,
                  lines: [
                    ...s.lines,
                    {
                      id: `err-${++lineCounterRef.current}`,
                      kind: "stderr",
                      text: msg,
                    },
                  ],
                }
              : s,
          ),
        );
      }
    },
    [activeSession, clearCompletions],
  );

  const handleTabComplete = useCallback(async () => {
    if (!activeSession) return;

    // Cycle through already-fetched completions on repeated Tab
    if (completions.length > 1) {
      const nextIdx = (completionIdx + 1) % completions.length;
      setCompletionIdx(nextIdx);
      const next = completions[nextIdx];
      if (next) {
        applyCompletion(completionBaseInput, completionReplaceFrom, next);
      }
      return;
    }

    try {
      const res = await terminalCompleteNative(activeSession.cwd, input);
      if (!res || res.items.length === 0) return;

      if (res.items.length === 1 && res.items[0]) {
        const suffix = res.items[0].kind === "command" ? " " : "";
        setInput(`${input.slice(0, res.replaceFrom)}${res.items[0].value}${suffix}`);
        clearCompletions();
      } else if (res.items[0]) {
        setCompletionBaseInput(input);
        setCompletionReplaceFrom(res.replaceFrom);
        setCompletions(res.items);
        setCompletionIdx(0);
        applyCompletion(input, res.replaceFrom, res.items[0]);
      }
    } catch {
      // ignore completion errors
    }
  }, [
    activeSession,
    applyCompletion,
    clearCompletions,
    completionBaseInput,
    completionIdx,
    completionReplaceFrom,
    completions,
    input,
  ]);

  const handleStop = useCallback(async () => {
    if (!activeSession?.running) return;
    await terminalKillNative(activeSession.id);
    setSessions((prev) =>
      prev.map((s) =>
        s.id === activeSession.id
          ? {
              ...s,
              running: false,
              lines: [
                ...s.lines,
                {
                  id: `kill-${++lineCounterRef.current}`,
                  kind: "system",
                  text: "^C",
                },
              ],
            }
          : s,
      ),
    );
  }, [activeSession]);

  const handleNewTab = () => {
    if (sessions.length >= 5) return;
    const nextIdx = ++tabCounterRef.current;
    const next = createSession(nextIdx, projectPath);
    setSessions((prev) => [...prev, next]);
    setActiveId(next.id);
    clearCompletions();
    setTimeout(() => inputRef.current?.focus(), 20);
  };

  const handleCloseTab = (id: string) => {
    if (sessions.length <= 1) return;
    void terminalKillNative(id);
    setSessions((prev) => {
      const remaining = prev.filter((s) => s.id !== id);
      if (activeId === id && remaining[0]) {
        setActiveId(remaining[0].id);
      }
      return remaining;
    });
  };

  const handleCopyOutput = async () => {
    if (!activeSession) return;
    const text = activeSession.lines
      .slice(-80)
      .map((l) => (l.kind === "command" ? `$ ${l.text}` : l.text))
      .join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // ignore clipboard errors
    }
  };

  const handlePasteFromClipboard = async () => {
    try {
      const clip = (await navigator.clipboard.readText()).trim();
      if (clip) {
        setInput(clip);
        setSnippetsOpen(false);
        inputRef.current?.focus();
      }
    } catch {
      // ignore clipboard read errors
    }
  };

  const handleAskAgentToFix = () => {
    if (!activeSession || !onSendToChat) return;
    const recentOutput = activeSession.lines
      .slice(-25)
      .map((l) => l.text)
      .join("\n");
    const prompt = [
      `The command \`${activeSession.lastCommand ?? "command"}\` failed in \`${activeSession.cwd}\` with exit code ${activeSession.lastExitCode}.`,
      "Please diagnose the root cause and fix it:",
      "```",
      recentOutput,
      "```",
    ].join("\n");
    onSendToChat(prompt);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!activeSession) return;

    if (e.key === "Tab") {
      e.preventDefault();
      void handleTabComplete();
      return;
    }

    if (e.key === "Escape") {
      clearCompletions();
      setSnippetsOpen(false);
      return;
    }

    if (e.key === "Enter") {
      e.preventDefault();
      clearCompletions();
      if (!activeSession.running) {
        void executeCommand(input);
      }
      return;
    }

    if (e.ctrlKey && e.key.toLowerCase() === "l") {
      e.preventDefault();
      clearCompletions();
      setSessions((prev) =>
        prev.map((s) =>
          s.id === activeSession.id
            ? { ...s, lines: [], lastExitCode: null, lastCommand: null }
            : s,
        ),
      );
      return;
    }

    if (e.ctrlKey && e.key.toLowerCase() === "c") {
      e.preventDefault();
      clearCompletions();
      if (activeSession.running) {
        void handleStop();
      } else {
        setInput("");
      }
      return;
    }

    if (e.key === "ArrowUp") {
      e.preventDefault();
      clearCompletions();
      if (activeSession.history.length === 0) return;
      const nextIdx = Math.min(historyIndex + 1, activeSession.history.length - 1);
      setHistoryIndex(nextIdx);
      setInput(activeSession.history[nextIdx] ?? "");
      return;
    }

    if (e.key === "ArrowDown") {
      e.preventDefault();
      clearCompletions();
      if (historyIndex <= 0) {
        setHistoryIndex(-1);
        setInput("");
      } else {
        const nextIdx = historyIndex - 1;
        setHistoryIndex(nextIdx);
        setInput(activeSession.history[nextIdx] ?? "");
      }
      return;
    }
  };

  if (!activeSession) return null;

  return (
    <div className="relative flex flex-col h-full min-h-0 bg-terminal rounded-xl border border-edge overflow-hidden">
      {/* Calm Matrix Ambient Backdrop (controlled via Settings -> Terminal / Shell) */}
      {terminalMatrixBackdrop && (
        <AsciiMatrixSurface
          mode="continuous"
          opacity={0.07}
          className="pointer-events-none z-0"
        />
      )}

      {/* Clean Shell Tab Header */}
      <div className="relative z-10 overflow-hidden border-b border-edge bg-shell/90 px-2.5 py-1.5 shrink-0">
        {terminalMatrixBackdrop && (
          <AsciiMatrixSurface
            mode="continuous"
            opacity={0.12}
            className="pointer-events-none"
          />
        )}
        <div className="relative z-10 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1 min-w-0 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {sessions.map((s) => {
              const isActive = s.id === activeSession.id;
              return (
                <div
                  key={s.id}
                  onClick={() => {
                    setActiveId(s.id);
                    clearCompletions();
                  }}
                  className={cn(
                    "group flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-mono cursor-pointer transition-colors shrink-0 border",
                    isActive
                      ? "bg-raised-hover text-ink border-edge-strong"
                      : "text-muted hover:text-ink hover:bg-raised/60 border-transparent",
                  )}
                >
                  <span
                    className={cn(
                      "w-1.5 h-1.5 rounded-full shrink-0",
                      s.running
                        ? "bg-accent animate-pulse"
                        : s.lastExitCode && s.lastExitCode !== 0
                          ? "bg-danger"
                          : "bg-success/80",
                    )}
                  />
                  <span className="truncate max-w-20">{s.title}</span>
                  {sessions.length > 1 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleCloseTab(s.id);
                      }}
                      className="opacity-60 hover:opacity-100 text-muted hover:text-ink cursor-pointer"
                      aria-label={`Close ${s.title}`}
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
              );
            })}
            {sessions.length < 5 && (
              <button
                type="button"
                onClick={handleNewTab}
                title={tx("New terminal shell")}
                className="p-1 rounded-lg text-muted hover:text-ink hover:bg-raised/60 transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setSnippetsOpen((o) => !o)}
              title={tx("Favorite commands & clipboard")}
              className={cn(
                "flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer",
                snippetsOpen
                  ? "bg-accent/15 text-accent border-accent/35"
                  : "text-muted hover:text-ink hover:bg-raised/60 border-transparent",
              )}
            >
              <Bookmark className="w-3 h-3" />
              <span>{tx("Commands")}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleCopyOutput()}
              title={tx("Copy terminal output")}
              className="p-1 rounded-md text-muted hover:text-ink hover:bg-raised/60 transition-colors cursor-pointer"
            >
              {copied ? (
                <Check className="w-3.5 h-3.5 text-success" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
            </button>
            <button
              type="button"
              onClick={() =>
                setSessions((prev) =>
                  prev.map((s) =>
                    s.id === activeSession.id
                      ? { ...s, lines: [], lastExitCode: null, lastCommand: null }
                      : s,
                  ),
                )
              }
              title={tx("Clear terminal (Ctrl+L)")}
              className="p-1 rounded-md text-muted hover:text-ink hover:bg-raised/60 transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => openSettings("terminal")}
              title={tx("Terminal / Shell settings")}
              className="p-1 rounded-md text-muted hover:text-ink hover:bg-raised/60 transition-colors cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Crisp Monochrome Terminal Output Stream */}
      <div
        data-selection-source="terminal"
        onClick={() => {
          if (!window.getSelection()?.toString()) {
            inputRef.current?.focus();
          }
        }}
        style={{ fontSize: `${terminalFontSize}px` }}
        className="relative z-10 flex-1 min-h-0 overflow-y-auto px-3.5 py-3 font-mono leading-[1.6] select-text"
      >
        <div className="space-y-0.5">
          {activeSession.lines.map((line) => (
            <div key={line.id} className="break-words whitespace-pre-wrap">
              {line.kind === "command" ? (
                <div className="flex items-center gap-2 pt-2.5 pb-1">
                  <span className="text-accent font-bold select-none">❯</span>
                  <span className="text-[10.5px] text-faint shrink-0">
                    {shortenCwd(line.cwd ?? activeSession.cwd)}
                  </span>
                  <span className="text-ink font-medium">{line.text}</span>
                </div>
              ) : line.kind === "stderr" ? (
                <div className="text-danger/95">{line.text}</div>
              ) : line.kind === "system" ? (
                <div className="text-faint">{line.text}</div>
              ) : (
                <div className="text-ink/90">{line.text}</div>
              )}
            </div>
          ))}
        </div>

        {/* Running Matrix Signal */}
        {activeSession.running && (
          <div className="mt-2 flex items-center gap-2 text-[11px] text-muted">
            <AsciiSignalBar width={28} height={8} tone="accent" />
            <span>running…</span>
          </div>
        )}

        {/* Exit Status & Auto "Ask Agent to Fix" CTA on non-zero exit */}
        {!activeSession.running && activeSession.lastExitCode !== null && (
          <div className="mt-2 pt-1.5 border-t border-edge/40 flex items-center justify-between gap-2 text-[10.5px]">
            <div className="flex items-center gap-2 text-faint">
              <span
                className={cn(
                  "px-1.5 py-0.5 rounded font-medium",
                  activeSession.lastExitCode === 0
                    ? "bg-raised text-muted"
                    : "bg-danger-soft text-danger",
                )}
              >
                exit {activeSession.lastExitCode}
              </span>
              {activeSession.lastDurationMs !== null && (
                <span>{activeSession.lastDurationMs}ms</span>
              )}
            </div>
            {activeSession.lastExitCode !== 0 && onSendToChat && (
              <button
                type="button"
                onClick={handleAskAgentToFix}
                className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-accent/15 text-accent hover:bg-accent/25 border border-accent/35 transition-colors cursor-pointer"
              >
                <Sparkles className="w-3 h-3" />
                <span>{tx("Ask Agent to Fix")}</span>
              </button>
            )}
          </div>
        )}

        <div ref={outputEndRef} />
      </div>

      {/* Centered Favorite Commands & Clipboard Modal inside Sidepanel */}
      {snippetsOpen && (
        <div
          onClick={() => setSnippetsOpen(false)}
          className="absolute inset-0 z-30 bg-bg/65 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-xl border border-edge-strong bg-overlay shadow-2xl overflow-hidden flex flex-col max-h-[82%]"
          >
            <div className="flex items-center justify-between gap-2 px-3 py-2.5 border-b border-edge">
              <div className="flex items-center gap-1 p-0.5 rounded-lg bg-raised border border-edge">
                <button
                  type="button"
                  onClick={() => setSnippetsTab("favorites")}
                  className={cn(
                    "px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer",
                    snippetsTab === "favorites"
                      ? "bg-card text-ink"
                      : "text-muted hover:text-ink",
                  )}
                >
                  {tx("Favorites")}
                </button>
                <button
                  type="button"
                  onClick={() => setSnippetsTab("recent")}
                  className={cn(
                    "px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer",
                    snippetsTab === "recent"
                      ? "bg-card text-ink"
                      : "text-muted hover:text-ink",
                  )}
                >
                  {tx("Recent & Clipboard")}
                </button>
              </div>
              <button
                type="button"
                onClick={() => setSnippetsOpen(false)}
                className="p-1 rounded-md text-muted hover:text-ink hover:bg-raised cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-2.5 space-y-1.5">
              {snippetsTab === "favorites" ? (
                <>
                  {terminalFavorites.map((fav) => (
                    <div
                      key={fav.id}
                      className="group flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-card/70 hover:bg-raised border border-edge/60 transition-colors"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setInput(fav.command);
                          setSnippetsOpen(false);
                          inputRef.current?.focus();
                        }}
                        className="min-w-0 flex-1 text-left cursor-pointer"
                        title={tx("Insert into prompt")}
                      >
                        <div className="text-xs font-medium text-ink truncate">
                          {fav.label}
                        </div>
                        <div className="text-[11px] font-mono text-faint truncate">
                          {fav.command}
                        </div>
                      </button>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => void executeCommand(fav.command)}
                          title={tx("Run now")}
                          className="p-1.5 rounded-md bg-accent/15 text-accent hover:bg-accent/25 transition-colors cursor-pointer"
                        >
                          <Play className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeTerminalFavorite(fav.id)}
                          title={tx("Remove favorite")}
                          className="p-1.5 rounded-md text-faint hover:text-danger hover:bg-danger-soft transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  ))}

                  {/* Add Favorite Form */}
                  <div className="pt-2 mt-2 border-t border-edge space-y-1.5">
                    <div className="text-[10.5px] font-medium text-faint uppercase tracking-wider px-0.5">
                      {tx("Add Favorite")}
                    </div>
                    <input
                      type="text"
                      value={newFavLabel}
                      onChange={(e) => setNewFavLabel(e.target.value)}
                      placeholder={tx("Label (e.g. Tauri Dev)")}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-bg border border-edge text-xs text-ink placeholder:text-faint focus:outline-none focus:border-accent/50"
                    />
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={newFavCmd}
                        onChange={(e) => setNewFavCmd(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && newFavCmd.trim()) {
                            addTerminalFavorite(newFavLabel, newFavCmd);
                            setNewFavLabel("");
                            setNewFavCmd("");
                          }
                        }}
                        placeholder={tx("Command (e.g. bun run tauri dev)")}
                        className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-bg border border-edge text-xs font-mono text-ink placeholder:text-faint focus:outline-none focus:border-accent/50"
                      />
                      <button
                        type="button"
                        disabled={!newFavCmd.trim()}
                        onClick={() => {
                          if (!newFavCmd.trim()) return;
                          addTerminalFavorite(newFavLabel, newFavCmd);
                          setNewFavLabel("");
                          setNewFavCmd("");
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-accent/15 text-accent hover:bg-accent/25 disabled:opacity-40 text-xs font-medium cursor-pointer"
                      >
                        {tx("Add")}
                      </button>
                    </div>
                  </div>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => void handlePasteFromClipboard()}
                    className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-raised hover:bg-raised-hover border border-edge text-xs text-ink font-medium transition-colors cursor-pointer"
                  >
                    <ClipboardPaste className="w-3.5 h-3.5 text-accent" />
                    <span>{tx("Paste Command from Clipboard")}</span>
                  </button>

                  {activeSession.history.length === 0 ? (
                    <div className="py-6 text-center text-xs text-faint">
                      {tx("No recent commands in this shell yet.")}
                    </div>
                  ) : (
                    activeSession.history.slice(0, 15).map((cmd, idx) => (
                      <div
                        key={`${cmd}-${idx}`}
                        className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-card/60 hover:bg-raised border border-edge/50"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setInput(cmd);
                            setSnippetsOpen(false);
                            inputRef.current?.focus();
                          }}
                          className="min-w-0 flex-1 text-left font-mono text-xs text-ink truncate cursor-pointer"
                        >
                          {cmd}
                        </button>
                        <button
                          type="button"
                          onClick={() => void executeCommand(cmd)}
                          className="p-1 rounded-md text-accent hover:bg-accent/15 cursor-pointer"
                          title={tx("Run again")}
                        >
                          <Play className="w-3 h-3" />
                        </button>
                      </div>
                    ))
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Interactive Real-Shell Tab-Completion Strip */}
      {completions.length > 0 && (
        <div className="relative z-10 border-t border-edge-strong bg-overlay/95 px-2.5 py-1.5 flex items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden shrink-0">
          <span className="text-[10px] font-mono text-faint shrink-0">{tx("Tab:")}</span>
          {completions.map((item, idx) => (
            <button
              key={`${item.kind}-${item.value}`}
              type="button"
              onClick={() => {
                applyCompletion(completionBaseInput, completionReplaceFrom, item);
                clearCompletions();
              }}
              className={cn(
                "flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-mono border transition-colors whitespace-nowrap cursor-pointer",
                idx === completionIdx
                  ? "bg-accent/18 text-accent border-accent/40"
                  : "bg-raised/60 text-muted hover:text-ink border-edge/60",
              )}
            >
              {item.kind === "dir" ? (
                <Folder className="w-3 h-3 text-accent shrink-0" />
              ) : item.kind === "file" ? (
                <FileCode2 className="w-3 h-3 text-faint shrink-0" />
              ) : (
                <TerminalIcon className="w-3 h-3 text-muted shrink-0" />
              )}
              <span>{item.label}</span>
            </button>
          ))}
        </div>
      )}

      {/* Reactive Matrix Prompt Bar */}
      <div className="relative z-10 overflow-hidden border-t border-edge bg-shell/90 px-3 py-2.5 shrink-0">
        {/* Subtle one-shot Matrix sweep when a command finishes responding */}
        {terminalMatrixPulse && responsePulseKey > 0 && (
          <AsciiMatrixSurface
            key={`resp-pulse-${responsePulseKey}`}
            mode="reveal"
            revealDurationMs={650}
            opacity={0.18}
            className="pointer-events-none"
          />
        )}

        <div className="relative z-10 flex items-center gap-1.5 text-[10.5px] font-mono text-muted mb-1.5 truncate">
          <TerminalIcon className="w-3 h-3 text-faint shrink-0" />
          <span className="truncate">{activeSession.cwd}</span>
        </div>

        <div
          className={cn(
            "relative z-10 flex items-center gap-2 rounded-lg bg-bg/75 border px-2.5 py-1.5 transition-all duration-200",
            terminalMatrixPulse && (typingGlow || activeSession.running)
              ? "border-accent/55 shadow-[0_0_16px_-6px_var(--zc-accent)]"
              : "border-edge focus-within:border-accent/40",
          )}
        >
          <span className="font-mono text-xs text-accent font-bold select-none">❯</span>
          <input
            ref={inputRef}
            type="text"
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              clearCompletions();
              triggerTypingPulse();
            }}
            onKeyDown={handleKeyDown}
            disabled={activeSession.running}
            placeholder={
              activeSession.running ? "Running… (Ctrl+C to stop)" : "Type a command…"
            }
            className="flex-1 min-w-0 bg-transparent text-xs font-mono text-ink placeholder:text-faint focus:outline-none disabled:opacity-50"
          />
          {activeSession.running ? (
            <button
              type="button"
              onClick={() => void handleStop()}
              className="flex items-center gap-1 px-2 py-1 rounded-md bg-danger-soft text-danger hover:bg-danger/25 text-[11px] font-mono transition-colors cursor-pointer"
              title={tx("Stop process (Ctrl+C)")}
            >
              <Square className="w-3 h-3 fill-current" />
              <span>{tx("Stop")}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void executeCommand(input)}
              disabled={!input.trim()}
              className="flex items-center gap-1 px-2 py-1 rounded-md bg-raised hover:bg-raised-hover text-ink disabled:opacity-35 text-[11px] font-mono transition-colors cursor-pointer"
              title={tx("Run command (Enter)")}
            >
              <CornerDownLeft className="w-3 h-3" />
            </button>
          )}
        </div>

        <div className="relative z-10 mt-1.5 flex items-center gap-1 text-[10px] text-faint">
          <Kbd>↑↓</Kbd> history
          <span className="mx-1">·</span>
          <Kbd>{tx("Tab")}</Kbd> complete
          <span className="mx-1">·</span>
          <Kbd>{tx("Ctrl+L")}</Kbd> clear
        </div>
      </div>
    </div>
  );
}
