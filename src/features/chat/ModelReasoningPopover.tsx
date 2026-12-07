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
  ProviderBrandIcon,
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
  const openSettings = useZetaStore((s) => s.openSettings);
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
      className="absolute right-0 bottom-full mb-2 z-40 w-[316px] sm:w-[348px] rounded-2xl border border-edge-strong bg-overlay backdrop-blur-2xl shadow-2xl overflow-hidden animate-[deckReveal_180ms_cubic-bezier(0.22,1,0.36,1)_both]"
    >
      {/* Calm Provider Icon Rail + Active Name + Settings */}
      <div className="flex items-center justify-between gap-2 px-2.5 py-2 border-b border-edge">
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
          {providerList.map((h) => {
            const isViewed = viewedHarness?.id === h.id;
            const isCurrent = thread.activeProvider === h.id;
            const accCount = (accountsByProvider[h.id] ?? []).length;
            return (
              <button
                key={h.id}
                type="button"
                title={h.shortName}
                aria-label={h.shortName}
                onClick={() => setSelectedProviderId(h.id)}
                className={cn(
                  "relative overflow-hidden flex items-center justify-center h-8 w-8 rounded-lg transition-colors cursor-pointer shrink-0 border",
                  isViewed
                    ? "bg-accent-soft border-accent/45 text-ink"
                    : "bg-transparent border-transparent text-muted hover:text-ink hover:bg-raised",
                )}
              >
                {isViewed && <AsciiMatrixSurface mode="continuous" opacity={0.3} />}
                <span className="relative z-10 flex items-center justify-center">
                  <ProviderBrandIcon
                    providerId={h.id}
                    bare
                    size={16}
                    active={isViewed || isCurrent}
                  />
                </span>
                {accCount > 1 && (
                  <span className="absolute top-0.5 right-1 z-10 font-mono text-[8.5px] leading-none text-faint">
                    {accCount}
                  </span>
                )}
                {isCurrent && (
                  <span className="absolute bottom-0.5 left-1/2 -translate-x-1/2 z-10 h-1 w-1 rounded-full bg-accent" />
                )}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {viewedHarness && (
            <span className="text-[11.5px] font-medium text-muted truncate max-w-[84px]">
              {viewedHarness.shortName}
            </span>
          )}
          <button
            type="button"
            onClick={() => {
              openSettings("providers");
              onClose();
            }}
            title="Manage providers & accounts"
            className="flex items-center justify-center h-7 w-7 rounded-lg text-faint hover:text-ink hover:bg-raised transition-colors cursor-pointer"
          >
            <Settings className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Compact Account Bar (only prominent when multiple accounts exist; quiet email otherwise) */}
      {accounts.length > 0 && (
        <div className="px-3 py-1.5 border-b border-edge/70 bg-shell/35 flex flex-wrap items-center justify-between gap-1.5">
          {accounts.length > 1 ? (
            <div className="flex flex-wrap items-center gap-1">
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
                      "relative overflow-hidden inline-flex items-center h-6 px-2 rounded-md text-[11px] transition-colors cursor-pointer border",
                      selected
                        ? "bg-accent-soft border-accent/45 text-ink font-medium"
                        : "bg-transparent border-transparent text-muted hover:text-ink hover:bg-raised",
                    )}
                  >
                    {selected && <AsciiMatrixSurface mode="continuous" opacity={0.28} />}
                    <span className="relative z-10">{acc.label}</span>
                  </button>
                );
              })}
            </div>
          ) : (
            <span className="text-[11px] text-faint">Account</span>
          )}
          {activeAccount && <PopoverBlurredEmail email={activeAccount.email} />}
        </div>
      )}

      {/* Sleek Model Filter */}
      <div className="flex items-center gap-2 px-3 h-8 border-b border-edge/60">
        <Search className="h-3 w-3 text-faint shrink-0" />
        <input
          spellCheck={false}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={`Search ${viewedHarness?.shortName ?? ""} models…`}
          className="flex-1 bg-transparent text-[11.5px] text-ink placeholder:text-faint focus:outline-none"
        />
      </div>

      {/* Calm Ranked Models List */}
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
                    "relative overflow-hidden w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-left transition-colors cursor-pointer border",
                    selected
                      ? "bg-accent-soft/80 border-accent/40 text-ink"
                      : "border-transparent text-muted hover:text-ink",
                  )}
                >
                  {selected && <AsciiMatrixSurface mode="continuous" opacity={0.24} />}
                  <div className="relative z-10 min-w-0 flex-1">
                    <div
                      className={cn(
                        "text-[12.5px] truncate",
                        selected ? "font-semibold text-ink" : "font-medium text-ink/90",
                      )}
                    >
                      {m.label}
                    </div>
                    {m.note && (
                      <div className="text-[11px] text-faint truncate mt-0.5">
                        {m.note}
                      </div>
                    )}
                  </div>

                  <div className="relative z-10 flex items-center gap-2 shrink-0">
                    <span className="font-mono text-[10.5px] text-faint tabular-nums">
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
          <div className="flex items-center gap-1.5 px-2.5 pt-1.5 pb-0.5 text-[10.5px] text-faint">
            <ArrowRightLeft className="h-3 w-3 text-accent shrink-0" />
            <span>Compact delta handoff (~1.8k tokens)</span>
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
        className="w-full flex items-center justify-between gap-2 px-3 py-2 hover:bg-raised/60 transition-colors cursor-pointer text-[12px]"
      >
        <span className="text-muted">Context window</span>
        <span className="flex items-center gap-1 text-[11.5px] text-muted font-mono tabular-nums">
          <span>{contextPct}%</span>
          <ChevronRight className="h-3.5 w-3.5 text-faint" />
        </span>
      </button>

      <div className="px-3 pt-0.5 pb-3">
        <AsciiEffortSlider
          levels={activeHarness?.reasoningLevels ?? ["low", "medium", "high", "max"]}
          value={thread.reasoningLevel}
          onChange={(lvl) => setThreadReasoning(thread.id, lvl)}
        />
      </div>
    </div>
  );
}
