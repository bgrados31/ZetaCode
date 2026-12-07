import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Copy,
  CornerDownLeft,
  Plus,
  Sparkles,
  Square,
  Terminal as TerminalIcon,
  Trash2,
  X,
} from "lucide-react";
import { AsciiMatrixSurface } from "../../components/ui/AsciiSignal";
import { Kbd } from "../../components/ui/Kbd";
import { cn } from "../../lib/cn";
import {
  isTauriRuntime,
  onTerminalExit,
  onTerminalOutput,
  terminalExecNative,
  terminalKillNative,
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

const AUTOCOMPLETE_CANDIDATES = [
  "bun run dev",
  "bun run build",
  "bun test",
  "bun install",
  "git status",
  "git status -sb",
  "git diff",
  "git log --oneline -n 10",
  "git branch -a",
  "cargo check --manifest-path src-tauri/Cargo.toml",
  "gh pr list",
  "gh issue list",
  "gh auth status",
  "clear",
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
          ? `ZetaCode Native Shell ready in ${shortDir} • Ctrl+C stop • Ctrl+L clear • ↑↓ history • Tab autocomplete`
          : `Browser preview shell (${shortDir}) • Run inside Tauri desktop for native PowerShell/sh execution.`,
      },
    ],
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
  const [sessions, setSessions] = useState<TerminalSession[]>(() => [
    createSession(1, projectPath),
  ]);
  const [activeId, setActiveId] = useState<string>(() => sessions[0]?.id ?? "");
  const [input, setInput] = useState("");
  const [historyIndex, setHistoryIndex] = useState<number>(-1);
  const [matrixAmbient, setMatrixAmbient] = useState(true);
  const [copied, setCopied] = useState(false);

  const outputEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const tabCounterRef = useRef(1);
  const lineCounterRef = useRef(1);

  const activeSession = useMemo(
    () => sessions.find((s) => s.id === activeId) ?? sessions[0],
    [sessions, activeId],
  );

  // Sync first session cwd if projectPath changes and no commands have run yet
  useEffect(() => {
    if (!projectPath) return;
    setSessions((prev) =>
      prev.map((s) =>
        s.history.length === 0 && !s.running ? { ...s, cwd: projectPath } : s,
      ),
    );
  }, [projectPath]);

  // Focus input when triggered by shortcut (Ctrl+`)
  useEffect(() => {
    if (autoFocusTrigger && autoFocusTrigger > 0) {
      inputRef.current?.focus();
    }
  }, [autoFocusTrigger]);

  // Auto-scroll to latest line
  useEffect(() => {
    outputEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [activeSession?.lines.length, activeSession?.running]);

  // Subscribe to native Tauri terminal streaming events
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

  const executeCommand = useCallback(
    async (rawCmd: string) => {
      const session = activeSession;
      if (!session) return;
      const cmd = rawCmd.trim();
      if (!cmd) return;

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
        // Lightweight browser preview fallback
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
    [activeSession],
  );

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

    if (e.key === "Enter") {
      e.preventDefault();
      if (!activeSession.running) {
        void executeCommand(input);
      }
      return;
    }

    if (e.ctrlKey && e.key.toLowerCase() === "l") {
      e.preventDefault();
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
      if (activeSession.running) {
        void handleStop();
      } else {
        setInput("");
      }
      return;
    }

    if (e.key === "ArrowUp") {
      e.preventDefault();
      if (activeSession.history.length === 0) return;
      const nextIdx = Math.min(historyIndex + 1, activeSession.history.length - 1);
      setHistoryIndex(nextIdx);
      setInput(activeSession.history[nextIdx] ?? "");
      return;
    }

    if (e.key === "ArrowDown") {
      e.preventDefault();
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

    if (e.key === "Tab") {
      e.preventDefault();
      const q = input.trim().toLowerCase();
      if (!q) return;
      const match = [
        ...activeSession.history,
        ...AUTOCOMPLETE_CANDIDATES,
      ].find((c) => c.toLowerCase().startsWith(q) && c.toLowerCase() !== q);
      if (match) {
        setInput(match);
      }
    }
  };

  if (!activeSession) return null;

  return (
    <div className="flex flex-col h-full min-h-0 bg-terminal rounded-xl border border-edge overflow-hidden">
      {/* Matrix Header & Multi-Tab Strip */}
      <div className="relative overflow-hidden border-b border-edge bg-shell/90 px-2 py-1.5 shrink-0">
        {matrixAmbient && (
          <AsciiMatrixSurface
            mode="continuous"
            opacity={0.14}
            className="pointer-events-none"
          />
        )}
        <div className="relative z-10 flex items-center justify-between gap-1.5">
          <div className="flex items-center gap-1 min-w-0 overflow-x-auto">
            {sessions.map((s) => {
              const isActive = s.id === activeSession.id;
              return (
                <div
                  key={s.id}
                  onClick={() => setActiveId(s.id)}
                  className={cn(
                    "group flex items-center gap-1.5 px-2 py-1 rounded-lg text-[11px] font-mono cursor-pointer transition-colors shrink-0",
                    isActive
                      ? "bg-accent/15 text-accent border border-accent/35"
                      : "text-muted hover:text-ink hover:bg-raised/60 border border-transparent",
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
                title="New terminal tab"
                className="p-1 rounded-lg text-muted hover:text-ink hover:bg-raised/60 transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setMatrixAmbient((v) => !v)}
              title="Toggle Matrix backdrop"
              className={cn(
                "px-1.5 py-0.5 rounded-md text-[10px] font-mono transition-colors cursor-pointer",
                matrixAmbient
                  ? "bg-accent/15 text-accent"
                  : "text-faint hover:text-ink",
              )}
            >
              MTX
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
      <div className="flex items-center gap-1 px-2 py-1.5 border-b border-edge/60 bg-shell/40 overflow-x-auto shrink-0">
        {QUICK_COMMANDS.map((item) => (
          <button
            key={item.label}
            type="button"
            disabled={activeSession.running}
            onClick={() => void executeCommand(item.cmd)}
            className="px-2 py-0.5 rounded-md text-[10px] font-mono bg-raised/70 text-muted hover:text-accent hover:bg-accent/10 border border-edge/60 transition-colors whitespace-nowrap disabled:opacity-40 cursor-pointer"
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Terminal Output Stream */}
      <div
        onClick={() => inputRef.current?.focus()}
        className="relative flex-1 min-h-0 overflow-y-auto px-3 py-2.5 font-mono text-[11.5px] leading-relaxed select-text"
      >
        <div className="space-y-0.5">
          {activeSession.lines.map((line) => (
            <div key={line.id} className="break-words whitespace-pre-wrap">
              {line.kind === "command" ? (
                <div className="flex items-baseline gap-1.5 pt-2 pb-0.5 text-ink font-medium">
                  <span className="text-accent select-none">❯</span>
                  <span className="text-[10px] text-faint shrink-0">
                    {shortenCwd(line.cwd ?? activeSession.cwd)}
                  </span>
                  <span>{line.text}</span>
                </div>
              ) : line.kind === "stderr" ? (
                <div className="text-danger/95">{line.text}</div>
              ) : line.kind === "system" ? (
                <div className="text-faint italic text-[11px]">{line.text}</div>
              ) : (
                <div className="text-ink/90">{line.text}</div>
              )}
            </div>
          ))}
        </div>

        {/* Exit Status & Auto "Ask Agent to Fix" CTA */}
        {!activeSession.running && activeSession.lastExitCode !== null && (
          <div className="mt-2 pt-1.5 border-t border-edge/40 flex items-center justify-between gap-2 text-[10.5px]">
            <div className="flex items-center gap-2 text-faint">
              <span
                className={cn(
                  "px-1.5 py-0.5 rounded font-semibold",
                  activeSession.lastExitCode === 0
                    ? "bg-success/15 text-success"
                    : "bg-danger/15 text-danger",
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
                className="flex items-center gap-1 px-2 py-0.5 rounded-md bg-accent/15 text-accent hover:bg-accent/25 border border-accent/30 transition-colors cursor-pointer"
              >
                <Sparkles className="w-3 h-3" />
                <span>Ask Agent to Fix</span>
              </button>
            )}
          </div>
        )}

        <div ref={outputEndRef} />
      </div>

      {/* Interactive Command Prompt Bar */}
      <div className="border-t border-edge bg-shell/80 px-2.5 py-2 shrink-0">
        <div className="flex items-center gap-1.5 text-[10px] font-mono text-faint mb-1 truncate">
          <TerminalIcon className="w-3 h-3 text-accent shrink-0" />
          <span className="truncate">{activeSession.cwd}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="font-mono text-xs text-accent font-bold select-none">❯</span>
          <input
            ref={inputRef}
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={activeSession.running}
            placeholder={
              activeSession.running
                ? "Running command… (Ctrl+C to stop)"
                : "Type a command… (Tab to complete)"
            }
            className="flex-1 min-w-0 bg-transparent text-xs font-mono text-ink placeholder:text-faint focus:outline-none disabled:opacity-50"
          />
          {activeSession.running ? (
            <button
              type="button"
              onClick={() => void handleStop()}
              className="flex items-center gap-1 px-2 py-1 rounded-lg bg-danger/15 text-danger hover:bg-danger/25 text-[11px] font-mono transition-colors cursor-pointer"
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
              className="flex items-center gap-1 px-2 py-1 rounded-lg bg-accent/15 text-accent hover:bg-accent/25 disabled:opacity-35 text-[11px] font-mono transition-colors cursor-pointer"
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
            <Kbd>Tab</Kbd> complete
            <span className="mx-1">·</span>
            <Kbd>Ctrl+L</Kbd> clear
          </span>
          <span className="font-mono">{isTauriRuntime() ? "native" : "preview"}</span>
        </div>
      </div>
    </div>
  );
}
