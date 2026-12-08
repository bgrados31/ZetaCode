import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowRight,
  Bug,
  FolderOpen,
  History,
  Minimize2,
  ListChecks,
  ScanSearch,
  Sparkles,
  X,
} from "lucide-react";
import {
  AmbientMatrixBackdrop,
  AsciiMatrixSurface,
  BACKDROP_VARIANTS,
  DecodeText,
  HoverGlideList,
  ZetaLogo,
  type BackdropVariant,
} from "../../components/ui";
import { isUiInteracting } from "../../lib/perfMode";
import { useSettingsStore } from "../../core/store/useSettingsStore";
import { useZetaStore } from "../../core/store/useZetaStore";
import { tx, useT } from "../../lib/i18n";
import { Composer } from "./Composer";
import { MessageItem } from "./MessageItem";

const EMPTY_MESSAGES: never[] = [];
const INITIAL_VISIBLE_MESSAGES = 40;
const LOAD_MORE_STEP = 40;

export function ChatWorkspace() {
  const t = useT();
  const [showJumpPill, setShowJumpPill] = useState(false);
  const [handoffWaveKey, setHandoffWaveKey] = useState(0);
  const [visibleCount, setVisibleCount] = useState(INITIAL_VISIBLE_MESSAGES);
  const [dismissedCompactThreadId, setDismissedCompactThreadId] = useState<string | null>(null);
  const [compacting, setCompacting] = useState(false);
  const pointerRef = useRef({ x: 0, y: 0, active: false });
  const backdropPreference = useSettingsStore((s) => s.backdropPreference);
  const matrixEffects = useSettingsStore((s) => s.matrixEffects);
  const subqAnalyzeEnabled = useSettingsStore((s) => s.subqAnalyzeEnabled);
  const subqTipDismissed = useSettingsStore((s) => s.subqTipDismissed);
  const setSubqTipDismissed = useSettingsStore((s) => s.setSubqTipDismissed);

  const activeThreadId = useZetaStore((s) => s.activeThreadId);
  const activeProvider = useZetaStore((s) =>
    s.activeThreadId ? s.threads[s.activeThreadId]?.activeProvider : undefined,
  );
  const contextUsage = useZetaStore((s) =>
    s.activeThreadId ? s.threads[s.activeThreadId]?.contextUsage : undefined,
  );
  const messages = useZetaStore((s) =>
    s.activeThreadId ? (s.messagesByThread[s.activeThreadId] ?? EMPTY_MESSAGES) : EMPTY_MESSAGES,
  );
  const sendMessage = useZetaStore((s) => s.sendMessage);
  const compactThreadContext = useZetaStore((s) => s.compactThreadContext);
  const setAddProjectModalOpen = useZetaStore((s) => s.setAddProjectModalOpen);

  useEffect(() => {
    setVisibleCount(INITIAL_VISIBLE_MESSAGES);
  }, [activeThreadId]);

  const hasContextMetrics = Boolean(contextUsage && contextUsage.maxTokens > 0);
  const contextRatio = hasContextMetrics
    ? contextUsage!.usedTokens / contextUsage!.maxTokens
    : 0;
  const cachedRatio =
    hasContextMetrics && contextUsage!.usedTokens > 0
      ? Math.min(1, contextUsage!.cachedTokens / contextUsage!.usedTokens)
      : 0;
  // Cache-friendly trigger: only suggest compacting when real context is >= 80%,
  // or fall back to >= 80 messages only when the provider doesn't report contextUsage.
  const shouldSuggestCompact =
    Boolean(activeThreadId) &&
    dismissedCompactThreadId !== activeThreadId &&
    (hasContextMetrics ? contextRatio >= 0.8 : messages.length >= 80);

  const windowedTranscript = useMemo(() => {
    const startIdx = Math.max(0, messages.length - visibleCount);
    let checkpointCounter = 0;
    for (let i = 0; i < startIdx; i++) {
      if (messages[i].role === "user") checkpointCounter += 1;
    }
    const items = messages.slice(startIdx).map((msg, offset) => {
      const checkpointNumber =
        msg.role === "user" ? ++checkpointCounter : undefined;
      return {
        msg,
        isLatest: startIdx + offset === messages.length - 1,
        checkpointNumber,
      };
    });
    return { hiddenCount: startIdx, items };
  }, [messages, visibleCount]);

  // Resolve "auto" mode deterministically per thread; fall back any legacy "world" to "globe" (Earth 3D)
  const resolvedBackdrop: BackdropVariant | null =
    backdropPreference === "off"
      ? null
      : backdropPreference === "auto"
        ? BACKDROP_VARIANTS[
            Math.abs(
              (activeThreadId ?? "default")
                .split("")
                .reduce((acc, ch) => acc + ch.charCodeAt(0), 0),
            ) % BACKDROP_VARIANTS.length
          ].id
        : BACKDROP_VARIANTS.some((v) => v.id === backdropPreference)
          ? (backdropPreference as BackdropVariant)
          : "globe";

  const prevProviderRef = useRef<{ threadId: string | null; provider: string | undefined }>({
    threadId: activeThreadId,
    provider: activeProvider,
  });

  // Trigger a one-shot 60fps Matrix background wave when switching agent/provider in the same thread
  useEffect(() => {
    const prev = prevProviderRef.current;
    if (
      activeThreadId &&
      prev.threadId === activeThreadId &&
      prev.provider &&
      activeProvider &&
      prev.provider !== activeProvider
    ) {
      setHandoffWaveKey((k) => k + 1);
    }
    prevProviderRef.current = { threadId: activeThreadId, provider: activeProvider };
  }, [activeThreadId, activeProvider]);

  const scrollRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const activeTurnRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const pinnedToBottomRef = useRef(true);
  const lastScrollTopRef = useRef(0);
  const rafScrollRef = useRef<number | null>(null);
  const prevThreadForScrollRef = useRef<string | null>(activeThreadId);
  const prevLastUserIdRef = useRef<string | null>(null);

  const isThreadWorking = useZetaStore((s) =>
    s.activeThreadId ? s.threads[s.activeThreadId]?.status === "working" : false,
  );

  // Split transcript into earlier history + the active latest turn (starting at the last user prompt
  // and any provider-handoff badge directly above it), so sending a new prompt pins it cleanly at the top.
  const { earlierItems, activeTurnItems, lastUserMessageId } = useMemo(() => {
    const items = windowedTranscript.items;
    let splitIdx = -1;
    let lastUserId: string | null = null;
    for (let i = items.length - 1; i >= 0; i--) {
      if (items[i].msg.role === "user") {
        splitIdx = i;
        lastUserId = items[i].msg.id;
        // Include an immediately preceding system handoff pill inside the pinned turn
        if (i > 0 && items[i - 1].msg.role === "system") {
          splitIdx = i - 1;
        }
        break;
      }
    }
    if (splitIdx < 0) {
      return { earlierItems: items, activeTurnItems: [], lastUserMessageId: null };
    }
    return {
      earlierItems: items.slice(0, splitIdx),
      activeTurnItems: items.slice(splitIdx),
      lastUserMessageId: lastUserId,
    };
  }, [windowedTranscript.items]);

  const lastMessageBlockCount =
    messages.length > 0 ? messages[messages.length - 1].blocks.length : 0;

  const scrollToActiveTurnTop = (smooth = true) => {
    const scroller = scrollRef.current;
    const turnEl = activeTurnRef.current;
    if (!scroller || !turnEl) return;
    pinnedToBottomRef.current = true;
    setShowJumpPill(false);
    const targetTop = Math.max(0, turnEl.offsetTop - 20);
    scroller.scrollTo({
      top: targetTop,
      behavior: smooth ? "smooth" : "auto",
    });
  };

  const scrollToLatest = (smooth = true) => {
    const el = scrollRef.current;
    if (!el) return;
    pinnedToBottomRef.current = true;
    setShowJumpPill(false);
    el.scrollTo({
      top: el.scrollHeight,
      behavior: smooth ? "smooth" : "auto",
    });
  };

  // Pin new user prompts cleanly at the top of the viewport (preserving history above);
  // on thread switches, snap to the latest turn/bottom immediately.
  useEffect(() => {
    const switchedThread = prevThreadForScrollRef.current !== activeThreadId;
    prevThreadForScrollRef.current = activeThreadId;

    if (switchedThread) {
      prevLastUserIdRef.current = lastUserMessageId;
      pinnedToBottomRef.current = true;
      requestAnimationFrame(() => {
        if (activeTurnRef.current) {
          scrollToActiveTurnTop(false);
        } else {
          scrollToLatest(false);
        }
      });
      return;
    }

    if (lastUserMessageId && lastUserMessageId !== prevLastUserIdRef.current) {
      prevLastUserIdRef.current = lastUserMessageId;
      requestAnimationFrame(() => {
        scrollToActiveTurnTop(true);
      });
    }
  }, [activeThreadId, lastUserMessageId]);

  // Follow growing assistant replies ONLY once the active turn actually overflows the viewport
  useEffect(() => {
    if (!pinnedToBottomRef.current) return;
    const id = window.requestAnimationFrame(() => {
      const el = scrollRef.current;
      const turnEl = activeTurnRef.current;
      if (!el || !pinnedToBottomRef.current) return;
      if (turnEl) {
        const turnOverflow = turnEl.offsetTop + turnEl.scrollHeight - (el.scrollTop + el.clientHeight);
        if (turnOverflow > 40) {
          el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
        }
      } else {
        el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
      }
    });
    return () => window.cancelAnimationFrame(id);
  }, [lastMessageBlockCount]);

  // Smoothly follow growing transcript height while streaming tokens (without pulling a short turn's prompt off-screen)
  useEffect(() => {
    const contentEl = contentRef.current;
    if (!contentEl) return;

    const observer = new ResizeObserver(() => {
      if (isUiInteracting() || !pinnedToBottomRef.current) return;
      if (rafScrollRef.current !== null) return;
      rafScrollRef.current = window.requestAnimationFrame(() => {
        rafScrollRef.current = null;
        const scroller = scrollRef.current;
        const turnEl = activeTurnRef.current;
        if (!scroller || isUiInteracting() || !pinnedToBottomRef.current) return;
        if (turnEl) {
          const turnBottom = turnEl.offsetTop + turnEl.scrollHeight;
          const viewBottom = scroller.scrollTop + scroller.clientHeight;
          if (turnBottom > viewBottom + 16) {
            scroller.scrollTo({ top: scroller.scrollHeight, behavior: "auto" });
          }
          return;
        }
        scroller.scrollTo({
          top: scroller.scrollHeight,
          behavior: "auto",
        });
      });
    });

    observer.observe(contentEl);
    return () => {
      observer.disconnect();
      if (rafScrollRef.current !== null) {
        window.cancelAnimationFrame(rafScrollRef.current);
        rafScrollRef.current = null;
      }
    };
  }, [activeThreadId]);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const currentTop = el.scrollTop;
    const distanceFromBottom = el.scrollHeight - currentTop - el.clientHeight;

    // Only unpin if the user actually scrolled UP (never because a tall card grew scrollHeight)
    if (currentTop < lastScrollTopRef.current - 4 && distanceFromBottom > 40) {
      pinnedToBottomRef.current = false;
    } else if (distanceFromBottom < 60) {
      pinnedToBottomRef.current = true;
    }

    lastScrollTopRef.current = currentTop;
    setShowJumpPill(!pinnedToBottomRef.current && distanceFromBottom > 160);
  };

  // Every starter is read-only or asks before changing code, so a first click is always safe.
  const quickActions = [
    {
      num: "01",
      title: tx("Open local or GitHub project"),
      subtitle: tx("Browse a folder on this PC or clone any repository"),
      icon: FolderOpen,
      run: () => setAddProjectModalOpen(true),
    },
    {
      num: "02",
      title: tx("Explain this project"),
      subtitle: tx("Purpose, structure, entry points and how to run it"),
      icon: ScanSearch,
      run: () =>
        void sendMessage(
          tx("Give me a concise overview of this project: its purpose, folder structure, key entry points, and how to build and run it. Read only — don't modify any files."),
        ),
    },
    {
      num: "03",
      title: tx("Find bugs & risks"),
      subtitle: tx("A read-only review ranked by severity"),
      icon: Bug,
      run: () =>
        void sendMessage(
          tx("Review this project for likely bugs, security risks and missing tests. Read only — don't modify files. List findings ranked by severity with file references."),
        ),
    },
    {
      num: "04",
      title: tx("Plan a feature"),
      subtitle: tx("Agree on a step-by-step plan before any code changes"),
      icon: ListChecks,
      run: () =>
        void sendMessage(
          tx("Help me plan a new feature. First ask me what I want to build, then propose a step-by-step implementation plan. Don't change any code until I approve the plan."),
        ),
    },
  ];
  return (
    <section
      onPointerMove={(e) => {
        if (messages.length > 0 || isUiInteracting()) return;
        const rect = e.currentTarget.getBoundingClientRect();
        pointerRef.current = {
          x: e.clientX - rect.left,
          y: e.clientY - rect.top,
          active: true,
        };
      }}
      onPointerLeave={() => {
        pointerRef.current.active = false;
      }}
      className="zc-pane relative flex flex-col flex-1 min-w-0 h-full bg-transparent overflow-hidden"
    >
      {/* Architectural 60fps dot-matrix ambient backdrop + radial shockwave on New Chat */}
      {messages.length === 0 && (
        <>
          {matrixEffects && resolvedBackdrop && (
            <AmbientMatrixBackdrop
              variant={resolvedBackdrop}
              pointerRef={pointerRef}
            />
          )}
          {matrixEffects && (
            <AsciiMatrixSurface
              key={`${activeThreadId ?? "empty"}-${resolvedBackdrop ?? "off"}`}
              mode="radial-reveal"
              revealDurationMs={1250}
              opacity={0.32}
            />
          )}
        </>
      )}

      {/* Full-workspace 60fps Matrix background wave when switching agent/provider */}
      {messages.length > 0 && handoffWaveKey > 0 && (
        <AsciiMatrixSurface
          key={`handoff-${handoffWaveKey}`}
          mode="radial-reveal"
          revealDurationMs={1150}
          opacity={0.28}
        />
      )}

      {/* Scrollable centered transcript — golden 680px reading measure */}
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        onWheel={(e) => {
          if (e.deltaY < 0) pinnedToBottomRef.current = false;
        }}
        className="relative z-10 flex-1 overflow-y-auto px-4 sm:px-8 pt-6 pb-40 scroll-smooth"
      >
        <div
          ref={contentRef}
          data-selection-source="chat"
          className="mx-auto w-full max-w-[680px] space-y-8"
        >
          {messages.length === 0 ? (
            <div
              key={activeThreadId ?? "deck"}
              className="flex flex-col items-center justify-center py-12 sm:py-16 space-y-8"
            >
              {/* Calm Matrix / Signal Brand Header */}
              <div className="flex flex-col items-center text-center space-y-3 animate-[deckReveal_420ms_cubic-bezier(0.22,1,0.36,1)_both]">
                <div className="flex items-center justify-center h-12 w-12 rounded-2xl bg-accent-soft text-accent border border-accent/25 shadow-lg">
                  <ZetaLogo size={26} />
                </div>
                <div className="space-y-1 max-w-md pt-1">
                  <h2 className="text-xl font-semibold tracking-tight text-ink">
                    <DecodeText text="ZetaCode" durationMs={440} />
                  </h2>
                  <p className="text-[13px] text-muted leading-relaxed">
                    {t("chat.subtitle")}
                  </p>
                </div>
              </div>

              {/* Clean numbered 2x2 Signal Deck cards with staggered reveal & gliding hover */}
              <HoverGlideList
                className="w-full max-w-[540px]"
                pillClassName="rounded-xl"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {quickActions.map((act, idx) => {
                    const Icon = act.icon;
                    return (
                      <button
                        key={act.num}
                        type="button"
                        data-glide-item
                        onClick={act.run}
                        style={{ animationDelay: `${80 + idx * 55}ms` }}
                        className="group flex flex-col justify-between gap-2 p-3.5 rounded-xl border border-edge-strong/80 bg-overlay/95 hover:border-accent/40 text-left transition-colors duration-150 cursor-pointer shadow-md animate-[deckReveal_420ms_cubic-bezier(0.22,1,0.36,1)_both]"
                      >
                        <div className="flex items-center justify-between w-full">
                          <span className="flex items-center gap-2">
                            <Icon className="h-4 w-4 text-muted group-hover:text-ink transition-colors" />
                            <span className="font-mono text-[10px] text-faint">
                              {act.num}
                            </span>
                          </span>
                          <ArrowRight className="h-3.5 w-3.5 text-faint opacity-0 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all" />
                        </div>
                        <div>
                          <div className="text-[13px] font-medium text-ink">
                            {act.title}
                          </div>
                          <div className="text-[11.5px] text-faint mt-0.5 leading-snug">
                            {act.subtitle}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </HoverGlideList>

              {/* Optional First-Time Tip for /analyze (SubQ Savant repo indexing) */}
              {subqAnalyzeEnabled && !subqTipDismissed && (
                <div className="w-full max-w-[540px] flex items-center justify-between gap-2.5 px-3.5 py-2 rounded-xl border border-accent/25 bg-overlay/85 text-xs">
                  <div className="flex items-center gap-2 min-w-0 text-muted">
                    <Sparkles className="h-3.5 w-3.5 text-accent shrink-0" />
                    <span className="truncate">{t("chat.subqTip")}</span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setSubqTipDismissed(true);
                        void sendMessage(
                          "Analyze this repository in read-only mode (delegating to SubQ Savant if available) and return a compact architecture map, key entry points, and pending tasks.",
                        );
                      }}
                      className="px-2 py-1 rounded-md bg-accent/15 text-accent hover:bg-accent/25 font-mono text-[11px] font-medium transition-colors cursor-pointer"
                    >
                      {t("chat.runAnalyze")}
                    </button>
                    <button
                      type="button"
                      onClick={() => setSubqTipDismissed(true)}
                      aria-label={tx("Dismiss /analyze tip")}
                      className="p-1 rounded-md text-faint hover:text-ink hover:bg-raised transition-colors cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <>
              {windowedTranscript.hiddenCount > 0 && (
                <div className="flex items-center justify-center gap-2 py-1">
                  <button
                    type="button"
                    onClick={() =>
                      setVisibleCount((c) => c + LOAD_MORE_STEP)
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-edge bg-card/80 hover:bg-raised text-[11.5px] font-medium text-muted hover:text-ink transition-colors cursor-pointer"
                  >
                    <History className="h-3.5 w-3.5 text-accent" />
                    <span>
                      Load {Math.min(LOAD_MORE_STEP, windowedTranscript.hiddenCount)} earlier messages
                    </span>
                    <span className="font-mono text-[10.5px] text-faint">
                      ({windowedTranscript.hiddenCount} hidden)
                    </span>
                  </button>
                  {windowedTranscript.hiddenCount > LOAD_MORE_STEP && (
                    <button
                      type="button"
                      onClick={() => setVisibleCount(messages.length)}
                      className="px-2.5 py-1.5 rounded-full border border-edge/60 text-[11px] text-faint hover:text-ink hover:bg-raised/60 transition-colors cursor-pointer"
                    >
                      {tx("Show all")}
                    </button>
                  )}
                </div>
              )}

              {earlierItems.map(({ msg, isLatest, checkpointNumber }) => (
                <div
                  key={msg.id}
                  style={{
                    contentVisibility: "auto",
                    containIntrinsicSize: "auto 160px",
                  }}
                >
                  <MessageItem
                    message={msg}
                    isLatest={isLatest}
                    checkpointNumber={checkpointNumber}
                  />
                </div>
              ))}

              {/* Active latest turn anchored at top of viewport with breathing room below */}
              {activeTurnItems.length > 0 && (
                <div
                  ref={activeTurnRef}
                  className="space-y-8 min-h-[calc(100dvh-230px)]"
                >
                  {activeTurnItems.map(({ msg, isLatest, checkpointNumber }) => (
                    <div key={msg.id}>
                      <MessageItem
                        message={msg}
                        isLatest={isLatest}
                        checkpointNumber={checkpointNumber}
                      />
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
          <div ref={bottomRef} />
        </div>
      </div>

      {/* Proactive Cache-Friendly Compact Context Pill (only when context >= 80%) */}
      {shouldSuggestCompact && activeThreadId && (
        <div className="relative z-20 mx-auto w-full max-w-[680px] px-4 sm:px-0 pb-1.5">
          <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl border border-warning/35 bg-overlay/95 text-xs shadow-md">
            <div className="flex items-center gap-2 min-w-0 text-muted">
              <Minimize2 className="w-3.5 h-3.5 text-warning shrink-0" />
              <span className="truncate">
                {hasContextMetrics
                  ? `Context ${Math.round(contextRatio * 100)}% full${cachedRatio >= 0.15 ? ` (${Math.round(cachedRatio * 100)}% cached)` : ""} — local summary frees context without spending extra tokens.`
                  : `Long thread (${messages.length} messages) — local summary frees context without spending extra tokens.`}
              </span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                disabled={compacting}
                title={tx("Builds a local ~2k-token handoff summary (0 LLM tokens) and resets the heavy provider session.")}
                onClick={async () => {
                  setCompacting(true);
                  try {
                    await compactThreadContext(activeThreadId);
                    setDismissedCompactThreadId(activeThreadId);
                  } finally {
                    setCompacting(false);
                  }
                }}
                className="px-2.5 py-1 rounded-lg bg-accent text-accent-ink text-[11px] font-medium hover:opacity-90 disabled:opacity-50 transition-opacity cursor-pointer whitespace-nowrap"
              >
                {compacting ? t("chat.compacting") : t("chat.compactBtn")}
              </button>
              <button
                type="button"
                onClick={() => setDismissedCompactThreadId(activeThreadId)}
                aria-label={tx("Dismiss compact suggestion")}
                className="p-1 rounded-md text-faint hover:text-ink hover:bg-raised transition-colors cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Floating "New reply" / "Jump to latest" pill when scrolled up */}
      {showJumpPill && (
        <div className="pointer-events-none absolute inset-x-0 bottom-[104px] z-30 flex justify-center">
          <button
            type="button"
            onClick={() => scrollToLatest(true)}
            className="pointer-events-auto inline-flex items-center gap-1.5 h-8 px-3 rounded-full border border-edge-strong bg-overlay text-xs font-medium text-ink shadow-lg hover:bg-raised-hover transition-colors cursor-pointer"
          >
            {isThreadWorking && (
              <span className="h-1.5 w-1.5 rounded-full bg-accent animate-pulse" />
            )}
            <span>{isThreadWorking ? tx("New reply") : t("chat.jumpLatest")}</span>
            <ArrowDown className="h-3.5 w-3.5 text-muted" />
          </button>
        </div>
      )}

      <Composer />
    </section>
  );
}
