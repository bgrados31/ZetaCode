import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Copy,
  CornerDownLeft,
  Folder,
  FileCode2,
  Plus,
  Sparkles,
  Square,
  Terminal as TerminalIcon,
  Trash2,
  X,
} from "lucide-react";
import {
  AsciiMatrixSurface,
  AsciiSignalBar,
  DecodeText,
} from "../../components/ui/AsciiSignal";
import { Kbd } from "../../components/ui/Kbd";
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

const QUICK_COMMANDS: ReadonlyArray<{ label: string; cmd: string }> = [
  { label: "git status", cmd: "git status -sb" },
  { label: "bun build", cmd: "bun run build" },
  { label: "bun test", cmd: "bun test" },
  { label: "cargo check", cmd: "cargo check --manifest-path src-tauri/Cargo.toml" },
  { label: "gh pr list", cmd: "gh pr list" },
];

const BASE_COMMANDS = [
  "cd ",
  "ls",
  "dir",
  "pwd",
  "clear",
  "bun run dev",
  "bun run build",
  "bun test",
  "bun install",
  "git status -sb",
  "git diff",
  "git log --oneline -n 10",
  "git branch -a",
  "cargo check --manifest-path src-tauri/Cargo.toml",
  "gh pr list",
  "gh issue list",
  "gh auth status",
];

function createSession(index: number, initialCwd: string): TerminalSession {
  const shortDir = initialCwd.split(/[\\/]/).filter(Boolean).pop() ?? "workspace";
  return {
    id: `term-${Date.now()}-${index}`,
    title: `shell ${index}`,
    cwd: initialCwd,
    running: false,
    lastCommand: null,
    lastExitCode: null,
    lastDurationMs: null,
    history: [],
    lines: [
      {
        id: `sys-init-${index}`,
        kind: "system",
        text: isTauriRuntime()
          ? `ZETACODE MATRIX SHELL // ${shortDir.toUpperCase()} — Tab completes paths & commands • Ctrl+C stop • Ctrl+L clear`
          : `ZETACODE PREVIEW SHELL // ${shortDir.toUpperCase()} — Run in Tauri desktop for live native execution`,
      },
    ],
  };
}

function shortenCwd(cwd: string): string {
  const parts = cwd.split(/[\\/]/).filter(Boolean);
  if (parts.length <= 2) return cwd || "~";
  return `…/${parts.slice(-2).join("/")}`;
}

/**
 * Classifies and highlights terminal output lines with Matrix-aware semantic colors.
 */
function renderStyledTerminalLine(text: string, matrixFx: boolean) {
  const lower = text.toLowerCase();
  if (
    lower.includes("error:") ||
    lower.includes("error[") ||
    lower.includes("failed") ||
    lower.includes("fatal:") ||
    lower.startsWith("err ")
  ) {
    return <span className="text-danger">{text}</span>;
  }
  if (
    lower.includes("warning:") ||
    lower.includes("warn ") ||
    lower.includes("deprecated")
  ) {
    return <span className="text-warning">{text}</span>;
  }
  if (
    lower.includes("✓") ||
    lower.includes("(pass)") ||
    lower.includes("finished ") ||
    lower.includes("built in ") ||
    lower.includes("ready in ") ||
    lower.startsWith("ok")
  ) {
    return <span className="text-success">{text}</span>;
  }

  // Highlight URLs, flags (--flag), and file paths inline
  const parts = text.split(/(https?:\/\/\S+|--[a-zA-Z0-9-]+|\b[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_./-]+\b)/g);
  return (
    <span className={matrixFx ? "text-ink/95" : "text-ink/90"}>
      {parts.map((part, i) => {
        if (!part) return null;
        if (part.startsWith("http://") || part.startsWith("https://")) {
          return (
            <span key={i} className="text-accent underline decoration-accent/50">
              {part}
            </span>
          );
        }
        if (part.startsWith("--")) {
          return (
            <span key={i} className="text-syn-kw">
              {part}
            </span>
          );
        }
        if (part.includes("/") && !part.startsWith("http")) {
          return (
            <span key={i} className={matrixFx ? "text-accent/90" : "text-syn-fn"}>
              {part}
            </span>
          );
        }
        return <span key={i}>{part}</span>;
      })}
    </span>
  );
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
  const [sessions, setSessions] = useState<TerminalSession[]>(() => [
    createSession(1, projectPath),
  ]);
  const [activeId, setActiveId] = useState<string>(() => sessions[0]?.id ?? "");
  const [input, setInput] = useState("");
  const [historyIndex, setHistoryIndex] = useState<number>(-1);
  const [matrixFx, setMatrixFx] = useState(true);
  const [copied, setCopied] = useState(false);

  // Real Tab-completion state
  const [completions, setCompletions] = useState<TerminalCompletion[]>([]);
  const [completionIdx, setCompletionIdx] = useState(0);
  const [completionBaseCmd, setCompletionBaseCmd] = useState<string | null>(null);

  const outputEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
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
    setCompletionBaseCmd(null);
  }, []);

  const applyCompletion = useCallback(
    (baseCmd: string | null, item: TerminalCompletion) => {
      if (baseCmd === null) {
        setInput(item.value);
      } else {
        setInput(`${baseCmd}${item.value}`);
      }
      inputRef.current?.focus();
    },
    [],
  );

  const executeCommand = useCallback(
    async (rawCmd: string) => {
      const session = activeSession;
      if (!session) return;
      const cmd = rawCmd.trim();
      if (!cmd) return;

      clearCompletions();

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

    // If cycling through existing suggestions
    if (completions.length > 1) {
      const nextIdx = (completionIdx + 1) % completions.length;
      setCompletionIdx(nextIdx);
      const next = completions[nextIdx];
      if (next) applyCompletion(completionBaseCmd, next);
      return;
    }

    const raw = input;
    const trimmedStart = raw.trimStart();
    const spaceIdx = trimmedStart.indexOf(" ");

    // Case 1: Completing command name (no space yet)
    if (spaceIdx === -1) {
      const q = trimmedStart.toLowerCase();
      const pool = Array.from(new Set([...activeSession.history, ...BASE_COMMANDS]));
      const matches = pool
        .filter((c) => (q ? c.toLowerCase().startsWith(q) : true))
        .slice(0, 12)
        .map<TerminalCompletion>((c) => ({ value: c, label: c.trim(), isDir: false }));

      if (matches.length === 1 && matches[0]) {
        setInput(matches[0].value);
        clearCompletions();
      } else if (matches.length > 1 && matches[0]) {
        setCompletionBaseCmd(null);
        setCompletions(matches);
        setCompletionIdx(0);
        setInput(matches[0].value);
      }
      return;
    }

    // Case 2: Completing filesystem path argument (e.g. `cd src`, `cd `, `cat README`, `ls `)
    const cmdName = trimmedStart.slice(0, spaceIdx).toLowerCase();
    const lastSpaceIdx = raw.lastIndexOf(" ");
    const basePrefix = raw.slice(0, lastSpaceIdx + 1);
    const argPrefix = raw.slice(lastSpaceIdx + 1).replace(/^["']/, "");
    const dirsOnly = cmdName === "cd" || cmdName === "pushd" || cmdName === "rmdir";

    try {
      const matches = await terminalCompleteNative(
        activeSession.cwd,
        argPrefix,
        dirsOnly,
      );
      if (matches.length === 1 && matches[0]) {
        setInput(`${basePrefix}${matches[0].value}`);
        clearCompletions();
      } else if (matches.length > 1 && matches[0]) {
        setCompletionBaseCmd(basePrefix);
        setCompletions(matches);
        setCompletionIdx(0);
        setInput(`${basePrefix}${matches[0].value}`);
      }
    } catch {
      // ignore completion errors
    }
  }, [
    activeSession,
    applyCompletion,
    clearCompletions,
    completionBaseCmd,
    completionIdx,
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
                  text: "^C Process terminated",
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
      {/* Full-Terminal Matrix Ambient Layer */}
      {matrixFx && (
        <AsciiMatrixSurface
          mode="continuous"
          opacity={0.075}
          className="pointer-events-none z-0"
        />
      )}

      {/* Matrix Header & Shell Tabs */}
      <div className="relative z-10 overflow-hidden border-b border-edge bg-shell/90 px-2.5 py-1.5 shrink-0">
        {matrixFx && (
          <AsciiMatrixSurface
            mode="continuous"
            opacity={0.16}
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
                      ? "bg-accent/15 text-accent border-accent/35"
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
                          : "bg-success",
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
                title="New terminal shell"
                className="p-1 rounded-lg text-muted hover:text-ink hover:bg-raised/60 transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setMatrixFx((v) => !v)}
              title="Toggle Matrix animated background & phosphor styling"
              className={cn(
                "flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-mono border transition-colors cursor-pointer",
                matrixFx
                  ? "bg-accent/15 text-accent border-accent/35"
                  : "text-faint hover:text-ink border-transparent hover:bg-raised/60",
              )}
            >
              <Sparkles className="w-3 h-3" />
              <span>Matrix FX</span>
            </button>
            <button
              type="button"
              onClick={() => void handleCopyOutput()}
              title="Copy terminal output"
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
              title="Clear terminal (Ctrl+L)"
              className="p-1 rounded-md text-muted hover:text-ink hover:bg-raised/60 transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Quick Command Chips */}
      <div className="relative z-10 flex items-center gap-1.5 px-2.5 py-1.5 border-b border-edge/60 bg-shell/50 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden shrink-0">
        {QUICK_COMMANDS.map((item) => (
          <button
            key={item.label}
            type="button"
            disabled={activeSession.running}
            onClick={() => void executeCommand(item.cmd)}
            className="px-2 py-0.5 rounded-md text-[10.5px] font-mono bg-raised/70 text-muted hover:text-accent hover:bg-accent/12 hover:border-accent/30 border border-edge/70 transition-colors whitespace-nowrap disabled:opacity-40 cursor-pointer"
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Terminal Output Stream */}
      <div
        onClick={() => inputRef.current?.focus()}
        className="relative z-10 flex-1 min-h-0 overflow-y-auto px-3.5 py-3 font-mono text-[12px] leading-[1.6] select-text"
      >
        <div className="space-y-0.5">
          {activeSession.lines.map((line) => (
            <div key={line.id} className="break-words whitespace-pre-wrap">
              {line.kind === "command" ? (
                <div className="flex items-center gap-2 pt-2.5 pb-1">
                  <span className="text-accent font-bold select-none">❯</span>
                  <span className="px-1.5 py-0.5 rounded bg-accent/10 border border-accent/20 text-[10px] text-accent/90 shrink-0">
                    {shortenCwd(line.cwd ?? activeSession.cwd)}
                  </span>
                  <span className="text-ink font-medium">{line.text}</span>
                </div>
              ) : line.kind === "stderr" ? (
                <div className="text-danger">{line.text}</div>
              ) : line.kind === "system" ? (
                <div className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-accent/8 border border-accent/20 text-[11px] text-accent/90 mb-1">
                  <AsciiSignalBar width={22} height={8} tone="accent" />
                  <DecodeText text={line.text} durationMs={420} />
                </div>
              ) : (
                <div>{renderStyledTerminalLine(line.text, matrixFx)}</div>
              )}
            </div>
          ))}
        </div>

        {/* Running Indicator */}
        {activeSession.running && (
          <div className="mt-2 flex items-center gap-2 text-[11px] text-accent">
            <AsciiSignalBar width={28} height={8} tone="accent" />
            <span>executing…</span>
          </div>
        )}

        {/* Exit Status & Auto "Ask Agent to Fix" CTA */}
        {!activeSession.running && activeSession.lastExitCode !== null && (
          <div className="mt-2.5 pt-2 border-t border-edge/40 flex items-center justify-between gap-2 text-[10.5px]">
            <div className="flex items-center gap-2 text-faint">
              <span
                className={cn(
                  "px-1.5 py-0.5 rounded font-semibold",
                  activeSession.lastExitCode === 0
                    ? "bg-success-soft text-success"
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
                <span>Ask Agent to Fix</span>
              </button>
            )}
          </div>
        )}

        <div ref={outputEndRef} />
      </div>

      {/* Interactive Tab-Completion Suggestion Strip */}
      {completions.length > 0 && (
        <div className="relative z-10 border-t border-accent/25 bg-card/95 px-2.5 py-1.5 flex items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden shrink-0">
          <span className="text-[10px] font-mono text-faint shrink-0">Tab:</span>
          {completions.map((item, idx) => (
            <button
              key={item.value}
              type="button"
              onClick={() => {
                applyCompletion(completionBaseCmd, item);
                clearCompletions();
              }}
              className={cn(
                "flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-mono border transition-colors whitespace-nowrap cursor-pointer",
                idx === completionIdx
                  ? "bg-accent/18 text-accent border-accent/40"
                  : "bg-raised/60 text-muted hover:text-ink border-edge/60",
              )}
            >
              {item.isDir ? (
                <Folder className="w-3 h-3 text-accent shrink-0" />
              ) : (
                <FileCode2 className="w-3 h-3 text-faint shrink-0" />
              )}
              <span>{item.label}</span>
            </button>
          ))}
        </div>
      )}

      {/* Interactive Command Prompt Bar */}
      <div className="relative z-10 border-t border-edge bg-shell/90 px-3 py-2.5 shrink-0">
        <div className="flex items-center gap-1.5 text-[10.5px] font-mono text-accent/80 mb-1.5 truncate">
          <TerminalIcon className="w-3 h-3 text-accent shrink-0" />
          <span className="truncate">{activeSession.cwd}</span>
        </div>
        <div className="flex items-center gap-2 rounded-lg bg-bg/70 border border-edge focus-within:border-accent/50 px-2.5 py-1.5 transition-colors">
          <span className="font-mono text-xs text-accent font-bold select-none">❯</span>
          <input
            ref={inputRef}
            type="text"
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              clearCompletions();
            }}
            onKeyDown={handleKeyDown}
            disabled={activeSession.running}
            placeholder={
              activeSession.running
                ? "Running command… (Ctrl+C to stop)"
                : "Type a command… (Tab completes paths & commands)"
            }
            className="flex-1 min-w-0 bg-transparent text-xs font-mono text-ink placeholder:text-faint focus:outline-none disabled:opacity-50"
          />
          {activeSession.running ? (
            <button
              type="button"
              onClick={() => void handleStop()}
              className="flex items-center gap-1 px-2 py-1 rounded-md bg-danger-soft text-danger hover:bg-danger/25 text-[11px] font-mono transition-colors cursor-pointer"
              title="Stop process (Ctrl+C)"
            >
              <Square className="w-3 h-3 fill-current" />
              <span>Stop</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void executeCommand(input)}
              disabled={!input.trim()}
              className="flex items-center gap-1 px-2 py-1 rounded-md bg-accent/15 text-accent hover:bg-accent/25 disabled:opacity-35 text-[11px] font-mono transition-colors cursor-pointer"
              title="Run command (Enter)"
            >
              <CornerDownLeft className="w-3 h-3" />
            </button>
          )}
        </div>
        <div className="mt-1.5 flex items-center justify-between text-[10px] text-faint">
          <span className="flex items-center gap-1">
            <Kbd>↑↓</Kbd> history
            <span className="mx-1">·</span>
            <Kbd>Tab</Kbd> paths
            <span className="mx-1">·</span>
            <Kbd>Ctrl+L</Kbd> clear
          </span>
          <span className="font-mono text-accent/70">
            {isTauriRuntime() ? "native shell" : "preview"}
          </span>
        </div>
      </div>
    </div>
  );
}
