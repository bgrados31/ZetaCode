import { useEffect, useRef, useState } from "react";
import {
  ArrowRightLeft,
  Check,
  ChevronRight,
  Search,
  Settings,
} from "lucide-react";
import {
  AsciiMatrixSurface,
  HoverGlideList,
} from "../../components/ui";
import type {
  HarnessCapabilities,
  ModelTier,
  ProviderId,
  Thread,
} from "../../core/contracts/types";
import { useProvidersStore } from "../../core/store/useProvidersStore";
import { useZetaStore } from "../../core/store/useZetaStore";
import { cn } from "../../lib/cn";
import { AsciiEffortSlider } from "./AsciiEffortSlider";

const TIER_RANK: Record<ModelTier, number> = {
  flagship: 0,
  reasoning: 1,
  balanced: 2,
  fast: 3,
  free: 4,
};

const TIER_LABEL: Record<ModelTier, string> = {
  flagship: "Flagship",
  reasoning: "Reasoning",
  balanced: "Balanced",
  fast: "Fast",
  free: "Free",
};

function formatCtx(tokens: number): string {
  if (tokens >= 1_000_000) return `${(tokens / 1_000_000).toFixed(0)}M`;
  return `${Math.round(tokens / 1000)}k`;
}

function PopoverBlurredEmail({ email }: { email: string }) {
  const [revealed, setRevealed] = useState(false);
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        setRevealed((v) => !v);
      }}
      title={revealed ? "Click to blur email" : "Click to reveal email"}
      className={cn(
        "font-mono text-[10px] text-faint hover:text-ink transition-all duration-200 cursor-pointer select-none truncate max-w-[140px]",
        revealed ? "blur-0 text-muted" : "blur-[3.5px] hover:blur-[2px]",
      )}
    >
      {email}
    </button>
  );
}

interface ModelReasoningPopoverProps {
  open: boolean;
  onClose: () => void;
  thread: Thread;
  harnesses: HarnessCapabilities[];
}

export function ModelReasoningPopover({
  open,
  onClose,
  thread,
  harnesses,
}: ModelReasoningPopoverProps) {
  const [selectedProviderId, setSelectedProviderId] = useState<ProviderId>(
    thread.activeProvider,
  );
  const [search, setSearch] = useState("");
  const panelRef = useRef<HTMLDivElement>(null);

  const switchThreadProvider = useZetaStore((s) => s.switchThreadProvider);
  const setThreadAccount = useZetaStore((s) => s.setThreadAccount);
  const setThreadModel = useZetaStore((s) => s.setThreadModel);
  const setThreadReasoning = useZetaStore((s) => s.setThreadReasoning);
  const setInspectorTab = useZetaStore((s) => s.setInspectorTab);
  const setInspectorOpen = useZetaStore((s) => s.setInspectorOpen);
  const setActiveView = useZetaStore((s) => s.setActiveView);
  const showToast = useZetaStore((s) => s.showToast);

  const runtimes = useProvidersStore((s) => s.runtimes);
  const accountsByProvider = useProvidersStore((s) => s.accountsByProvider);

  useEffect(() => {
    if (!open) {
      setSearch("");
      return;
    }
    setSelectedProviderId(thread.activeProvider);
    const onPointerDown = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onClose, thread.activeProvider]);

  if (!open) return null;

  // Show installed/connected providers first
  const visibleHarnesses = harnesses.filter((h) => {
    const rt = runtimes[h.id];
    return rt ? rt.installed : h.connected;
  });
  const providerList = visibleHarnesses.length > 0 ? visibleHarnesses : harnesses;

  const viewedHarness =
    providerList.find((h) => h.id === selectedProviderId) ?? providerList[0];
  const activeHarness =
    harnesses.find((h) => h.id === thread.activeProvider) ?? harnesses[0];

  const accounts = viewedHarness ? (accountsByProvider[viewedHarness.id] ?? []) : [];
  const activeAccount =
    accounts.find((a) => a.id === thread.activeAccountId) ??
    accounts.find((a) => a.isDefault) ??
    accounts[0];

  const q = search.trim().toLowerCase();

  // Models ordered from Flagship (best) -> Reasoning -> Balanced -> Fast -> Free
  const rankedModels = [...(viewedHarness?.models ?? [])]
    .sort((a, b) => (TIER_RANK[a.tier ?? "balanced"] ?? 2) - (TIER_RANK[b.tier ?? "balanced"] ?? 2))
    .filter(
      (m) =>
        !q ||
        m.label.toLowerCase().includes(q) ||
        m.id.toLowerCase().includes(q) ||
        (m.note?.toLowerCase().includes(q) ?? false) ||
        (m.tier?.toLowerCase().includes(q) ?? false),
    );

  const contextPct = Math.min(
    100,
    Math.round((thread.contextUsage.usedTokens / thread.contextUsage.maxTokens) * 100),
  );
  const willHandoff = viewedHarness && viewedHarness.id !== thread.activeProvider;

  const handleSelectModel = (providerId: ProviderId, modelId: string) => {
    if (thread.activeProvider !== providerId) {
      void switchThreadProvider(thread.id, providerId);
      const defaultAcc =
        (accountsByProvider[providerId] ?? []).find((a) => a.isDefault) ??
        (accountsByProvider[providerId] ?? [])[0];
      if (defaultAcc) setThreadAccount(thread.id, defaultAcc.id);
    }
    setThreadModel(thread.id, modelId);
    onClose();
  };

  return (
    <div
      ref={panelRef}
      className="absolute right-0 bottom-full mb-2 z-40 w-[332px] sm:w-[368px] rounded-2xl border border-edge-strong bg-overlay backdrop-blur-2xl shadow-2xl overflow-hidden animate-[deckReveal_180ms_cubic-bezier(0.22,1,0.36,1)_both]"
    >
      {/* Living Matrix Top Header */}
      <div className="relative overflow-hidden flex items-center justify-between gap-2 h-8 px-3 bg-terminal border-b border-edge">
        <AsciiMatrixSurface mode="continuous" opacity={0.18} />
        <span className="relative z-10 font-mono text-[10px] uppercase tracking-[0.14em] text-ink/90">
          AGENT // MODEL &amp; ACCOUNT
        </span>
        <button
          type="button"
          onClick={() => {
            setActiveView("settings");
            onClose();
          }}
          title="Manage providers & accounts in Settings"
          className="relative z-10 inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono text-faint hover:text-ink hover:bg-raised transition-colors cursor-pointer"
        >
          <Settings className="h-2.5 w-2.5" />
          <span>Manage</span>
        </button>
      </div>

      {/* Connected Providers Horizontal Strip */}
      <div className="flex items-center gap-1 p-2 border-b border-edge overflow-x-auto no-scrollbar">
        {providerList.map((h) => {
          const isViewed = viewedHarness?.id === h.id;
          const isCurrent = thread.activeProvider === h.id;
          const accCount = (accountsByProvider[h.id] ?? []).length;
          return (
            <button
              key={h.id}
              type="button"
              onClick={() => setSelectedProviderId(h.id)}
              className={cn(
                "inline-flex items-center gap-1.5 h-7 px-2.5 rounded-lg text-[11.5px] font-medium transition-colors cursor-pointer shrink-0 border",
                isViewed
                  ? "bg-raised-hover border-edge-strong text-ink"
                  : "bg-transparent border-transparent text-muted hover:text-ink hover:bg-raised",
              )}
            >
              <span
                className={cn(
                  "h-1.5 w-1.5 rounded-full shrink-0",
                  isCurrent ? "bg-accent" : "bg-success/80",
                )}
              />
              <span>{h.shortName}</span>
              {accCount > 1 && (
                <span className="font-mono text-[9.5px] text-faint">
                  ×{accCount}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Multi-Account Selector (shown whenever the provider has accounts) */}
      {accounts.length > 0 && (
        <div className="px-3 py-2 border-b border-edge bg-shell/40 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[9.5px] uppercase tracking-wider text-faint">
              Account Profile
            </span>
            {activeAccount && (
              <PopoverBlurredEmail email={activeAccount.email} />
            )}
          </div>
          {accounts.length > 1 && (
            <div className="flex flex-wrap gap-1">
              {accounts.map((acc) => {
                const selected = activeAccount?.id === acc.id;
                return (
                  <button
                    key={acc.id}
                    type="button"
                    onClick={() => {
                      if (viewedHarness && thread.activeProvider !== viewedHarness.id) {
                        void switchThreadProvider(thread.id, viewedHarness.id);
                      }
                      setThreadAccount(thread.id, acc.id);
                      showToast(`Thread using ${viewedHarness?.shortName} · ${acc.label}`);
                    }}
                    className={cn(
                      "inline-flex items-center gap-1 h-6 px-2 rounded-md text-[11px] transition-colors cursor-pointer border",
                      selected
                        ? "bg-accent-soft border-accent/35 text-accent font-medium"
                        : "bg-card/60 border-edge text-muted hover:text-ink hover:bg-raised",
                    )}
                  >
                    <span>{acc.label}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Quick Model Search */}
      <div className="flex items-center gap-2 px-3 h-8 border-b border-edge/70 bg-bg/40">
        <Search className="h-3 w-3 text-faint shrink-0" />
        <input
          spellCheck={false}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={`Filter ${viewedHarness?.shortName ?? ""} models (best → fastest)…`}
          className="flex-1 bg-transparent text-[11.5px] text-ink placeholder:text-faint focus:outline-none"
        />
      </div>

      {/* Ranked Models List (Best -> Fastest) */}
      <div className="max-h-52 overflow-y-auto p-1.5 border-b border-edge">
        <HoverGlideList>
          <div className="space-y-0.5">
            {rankedModels.map((m) => {
              const selected =
                thread.activeProvider === viewedHarness?.id &&
                thread.activeModel === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  data-glide-item
                  onClick={() =>
                    viewedHarness && handleSelectModel(viewedHarness.id, m.id)
                  }
                  className={cn(
                    "w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-left transition-colors cursor-pointer",
                    selected ? "bg-raised-hover text-ink" : "text-muted hover:text-ink",
                  )}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={cn(
                          "text-[12.5px] truncate",
                          selected ? "font-semibold text-ink" : "font-medium text-ink/90",
                        )}
                      >
                        {m.label}
                      </span>
                      {m.tier && (
                        <span
                          className={cn(
                            "px-1.5 py-[1px] rounded font-mono text-[9px] uppercase tracking-wider shrink-0",
                            m.tier === "flagship"
                              ? "bg-accent-soft text-accent"
                              : "bg-raised text-faint",
                          )}
                        >
                          {TIER_LABEL[m.tier]}
                        </span>
                      )}
                    </div>
                    {m.note && (
                      <div className="text-[10.5px] text-faint truncate mt-0.5">
                        {m.note}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-mono text-[10px] text-faint tabular-nums">
                      {formatCtx(m.contextWindow)}
                    </span>
                    {selected && <Check className="h-3.5 w-3.5 text-accent" />}
                  </div>
                </button>
              );
            })}
          </div>
        </HoverGlideList>

        {willHandoff && (
          <div className="flex items-center gap-1.5 px-2.5 pt-1.5 pb-0.5 font-mono text-[10px] text-accent/90">
            <ArrowRightLeft className="h-3 w-3 shrink-0" />
            <span>Selecting transfers compact delta state (~1.8k tok)</span>
          </div>
        )}
      </div>

      {/* Session Context + 60 FPS ASCII Effort Slider */}
      <button
        type="button"
        onClick={() => {
          setInspectorTab("context");
          setInspectorOpen(true);
          onClose();
        }}
        className="w-full flex items-center justify-between gap-2 px-3.5 py-2 hover:bg-raised/60 transition-colors cursor-pointer text-[12.5px]"
      >
        <span className="text-ink">Context window</span>
        <span className="flex items-center gap-1.5 text-xs text-muted font-mono">
          <span>{contextPct}%</span>
          <ChevronRight className="h-3.5 w-3.5 text-faint" />
        </span>
      </button>

      <div className="px-3.5 pt-0.5 pb-3">
        <AsciiEffortSlider
          levels={activeHarness?.reasoningLevels ?? ["low", "medium", "high", "max"]}
          value={thread.reasoningLevel}
          onChange={(lvl) => setThreadReasoning(thread.id, lvl)}
        />
      </div>
    </div>
  );
}
