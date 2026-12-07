import { useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowRight,
  FileCode2,
  FolderOpen,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import {
  AmbientMatrixBackdrop,
  AsciiMatrixSurface,
  AsciiSignalBar,
  BACKDROP_VARIANTS,
  DecodeText,
  HoverGlideList,
  ZetaLogo,
  type BackdropVariant,
} from "../../components/ui";
import { cn } from "../../lib/cn";
import { isUiInteracting } from "../../lib/perfMode";
import { useSettingsStore } from "../../core/store/useSettingsStore";
import { useZetaStore } from "../../core/store/useZetaStore";
import { Composer } from "./Composer";
import { MessageItem } from "./MessageItem";

const EMPTY_MESSAGES: never[] = [];

export function ChatWorkspace() {
  const [showJumpPill, setShowJumpPill] = useState(false);
  const [handoffWaveKey, setHandoffWaveKey] = useState(0);
  const pointerRef = useRef({ x: 0, y: 0, active: false });
  const backdropPreference = useSettingsStore((s) => s.backdropPreference);
  const setBackdropPreference = useSettingsStore((s) => s.setBackdropPreference);
  const matrixEffects = useSettingsStore((s) => s.matrixEffects);

  const activeThreadId = useZetaStore((s) => s.activeThreadId);
  const activeProvider = useZetaStore((s) =>
    s.activeThreadId ? s.threads[s.activeThreadId]?.activeProvider : undefined,
  );
  const messages = useZetaStore((s) =>
    s.activeThreadId ? (s.messagesByThread[s.activeThreadId] ?? EMPTY_MESSAGES) : EMPTY_MESSAGES,
  );
  const sendMessage = useZetaStore((s) => s.sendMessage);
  const setAddProjectModalOpen = useZetaStore((s) => s.setAddProjectModalOpen);

  // Resolve "auto" mode deterministically per thread so each New Chat gets a fresh figure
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
        : backdropPreference;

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
  const bottomRef = useRef<HTMLDivElement>(null);
  const pinnedToBottomRef = useRef(true);
  const lastScrollTopRef = useRef(0);
  const rafScrollRef = useRef<number | null>(null);

  const lastMessageBlockCount =
    messages.length > 0 ? messages[messages.length - 1].blocks.length : 0;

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

  // Re-pin & scroll smoothly on thread switch or new message arrival
  useEffect(() => {
    pinnedToBottomRef.current = true;
    scrollToLatest(messages.length > 0);
  }, [activeThreadId, messages.length]);

  // Also follow whenever a new block (RateLimitCard, ApprovalCard, Tool, Text) mounts inside the latest message
  useEffect(() => {
    if (!pinnedToBottomRef.current) return;
    const id = window.requestAnimationFrame(() => {
      const el = scrollRef.current;
      if (!el || !pinnedToBottomRef.current) return;
      el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
    });
    return () => window.cancelAnimationFrame(id);
  }, [lastMessageBlockCount]);

  // Smoothly follow growing transcript height while streaming tokens or expanding tall cards
  useEffect(() => {
    const contentEl = contentRef.current;
    if (!contentEl) return;

    const observer = new ResizeObserver(() => {
      if (isUiInteracting() || !pinnedToBottomRef.current) return;
      if (rafScrollRef.current !== null) return;
      rafScrollRef.current = window.requestAnimationFrame(() => {
        rafScrollRef.current = null;
        const scroller = scrollRef.current;
        if (!scroller || isUiInteracting() || !pinnedToBottomRef.current) return;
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

  const quickActions = [
    {
      num: "01",
      title: "Open local or GitHub project",
      subtitle: "Browse a folder on this PC or clone any repository",
      icon: FolderOpen,
      run: () => setAddProjectModalOpen(true),
    },
    {
      num: "02",
      title: "Interactive AI Decision Card",
      subtitle: "Ask for 3 architectural ideas and pick your favorite inline",
      icon: Sparkles,
      run: () =>
        void sendMessage("Give me 3 architecture ideas and let me choose the best option"),
    },
    {
      num: "03",
      title: "Simulate file edit & diff",
      subtitle: "Stream edits into the timeline rail and inspect in side panel",
      icon: FileCode2,
      run: () =>
        void sendMessage("Refactor the sidebar layout and check mobile overflow"),
    },
    {
      num: "04",
      title: "Test Execution Approval Gate",
      subtitle: "Preview supervised command confirmation in the chat",
      icon: ShieldAlert,
      run: () =>
        void sendMessage("Run database migrate script on local SQLite"),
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
          {/* Discreet top-right variant switcher (World / Neural / Earth 3D / Topology / Auto / Off) */}
          <div className="absolute top-3 right-3 sm:right-5 z-20 flex items-center gap-0.5 p-0.5 rounded-lg border border-edge bg-overlay/95">
            {[
              ...BACKDROP_VARIANTS,
              { id: "auto" as const, label: "Auto" },
              { id: "off" as const, label: "Off" },
            ].map((v) => {
              const active = backdropPreference === v.id;
              return (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => setBackdropPreference(v.id)}
                  className={cn(
                    "h-5 px-2 rounded-md font-mono text-[10px] transition-colors cursor-pointer",
                    active
                      ? "bg-raised-hover text-ink"
                      : "text-faint hover:text-ink",
                  )}
                >
                  {v.label}
                </button>
              );
            })}
          </div>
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
        <div ref={contentRef} className="mx-auto w-full max-w-[680px] space-y-8">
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
                <AsciiSignalBar width={72} height={9} tone="accent" />
                <div className="space-y-1 max-w-md pt-1">
                  <h2 className="text-xl font-semibold tracking-tight text-ink">
                    <DecodeText text="ZetaCode" durationMs={440} />
                  </h2>
                  <p className="text-[13px] text-muted leading-relaxed">
                    Local-first multi-agent workspace with compact delta handoff.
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
            </div>
          ) : (
            (() => {
              let checkpointCounter = 0;
              return messages.map((msg, idx) => {
                const checkpointNum =
                  msg.role === "user" ? ++checkpointCounter : undefined;
                return (
                  <MessageItem
                    key={msg.id}
                    message={msg}
                    isLatest={idx === messages.length - 1}
                    checkpointNumber={checkpointNum}
                  />
                );
              });
            })()
          )}
          <div ref={bottomRef} />
        </div>
      </div>

      {/* Floating "Jump to latest" pill when scrolled up */}
      {showJumpPill && (
        <div className="pointer-events-none absolute inset-x-0 bottom-[104px] z-30 flex justify-center">
          <button
            type="button"
            onClick={() => scrollToLatest(true)}
            className="pointer-events-auto inline-flex items-center gap-1.5 h-8 px-3 rounded-full border border-edge-strong bg-overlay text-xs font-medium text-ink shadow-lg hover:bg-raised-hover transition-colors cursor-pointer"
          >
            <span>Jump to latest</span>
            <ArrowDown className="h-3.5 w-3.5 text-muted" />
          </button>
        </div>
      )}

      <Composer />
    </section>
  );
}
