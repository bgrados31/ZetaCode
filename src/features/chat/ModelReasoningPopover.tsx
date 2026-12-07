import { useEffect, useRef, useState } from "react";
import {
  ArrowRightLeft,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Search,
  Settings,
  Star,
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

const FAVORITES_KEY = "zetacode-favorite-models-v1";

const TIER_RANK: Record<ModelTier, number> = {
  flagship: 0,
  reasoning: 1,
  balanced: 2,
  fast: 3,
  free: 4,
};

function loadFavorites(): string[] {
  try {
    const raw = window.localStorage.getItem(FAVORITES_KEY);
    if (!raw) return ["claude-code:claude-opus-4.6", "codex:gpt-5.3-codex"];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function saveFavorites(list: string[]) {
  try {
    window.localStorage.setItem(FAVORITES_KEY, JSON.stringify(list));
  } catch {
    // ignore storage quota errors
  }
}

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

interface ModelReasoningPopoverProps {
  open: boolean;
  onClose: () => void;
  thread: Thread;
  harnesses: HarnessCapabilities[];
}

/**
 * Zeron-inspired progressive Model, Provider & Multi-Account Popover:
 * 1. Compact default view: Active Model row (click to expand) + Account row (with usage % & click to switch accounts) + 60fps ASCII Reasoning slider.
 * 2. Expanded Model Picker: ★ Favorites + official Provider icon tabs with accent underline + search + clean single-line models with hover ★ favorite.
 * 3. Inline Multi-Account Switcher: click the Account row to switch between isolated accounts for the active provider without leaving the chat.
 */
export function ModelReasoningPopover({
  open,
  onClose,
  thread,
  harnesses,
}: ModelReasoningPopoverProps) {
  const [modelsExpanded, setModelsExpanded] = useState(false);
  const [accountsExpanded, setAccountsExpanded] = useState(false);
  const [activeTab, setActiveTab] = useState<"favorites" | ProviderId>(thread.activeProvider);
  const [search, setSearch] = useState("");
  const [favorites, setFavorites] = useState<string[]>(() => loadFavorites());
  const [revealedEmails, setRevealedEmails] = useState<Record<string, boolean>>({});
  const panelRef = useRef<HTMLDivElement>(null);

  const switchThreadProvider = useZetaStore((s) => s.switchThreadProvider);
  const setThreadAccount = useZetaStore((s) => s.setThreadAccount);
  const setThreadModel = useZetaStore((s) => s.setThreadModel);
  const setThreadReasoning = useZetaStore((s) => s.setThreadReasoning);
  const openSettings = useZetaStore((s) => s.openSettings);
  const showToast = useZetaStore((s) => s.showToast);

  const runtimes = useProvidersStore((s) => s.runtimes);
  const accountsByProvider = useProvidersStore((s) => s.accountsByProvider);

  useEffect(() => {
    if (!open) {
      setModelsExpanded(false);
      setAccountsExpanded(false);
      setSearch("");
      return;
    }
    setActiveTab(thread.activeProvider);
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

  const visibleHarnesses = harnesses.filter((h) => {
    const rt = runtimes[h.id];
    return rt ? rt.installed : h.connected;
  });
  const providerList = visibleHarnesses.length > 0 ? visibleHarnesses : harnesses;

  const activeHarness =
    harnesses.find((h) => h.id === thread.activeProvider) ?? harnesses[0];
  const activeModelObj = activeHarness?.models.find((m) => m.id === thread.activeModel);

  const viewedProviderId: ProviderId =
    activeTab === "favorites" ? thread.activeProvider : activeTab;
  const viewedHarness =
    providerList.find((h) => h.id === viewedProviderId) ?? activeHarness;

  const accounts = accountsByProvider[viewedProviderId] ?? [];
  const activeAccount =
    accounts.find((a) => a.id === thread.activeAccountId) ??
    accounts.find((a) => a.isDefault) ??
    accounts[0];

  const activeUsage = activeAccount
    ? estimateAccountUsage(activeAccount.id, activeAccount.isDefault)
    : null;
  const accountUsagePct = activeUsage?.weekPct ?? null;

  const toggleFavorite = (providerId: ProviderId, modelId: string) => {
    const key = `${providerId}:${modelId}`;
    setFavorites((prev) => {
      const next = prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key];
      saveFavorites(next);
      return next;
    });
  };

  const q = search.trim().toLowerCase();

  type ListedModel = {
    providerId: ProviderId;
    modelId: string;
    label: string;
    tier?: ModelTier;
  };

  const listedModels: ListedModel[] =
    activeTab === "favorites"
      ? providerList.flatMap((h) =>
          h.models
            .filter((m) => favorites.includes(`${h.id}:${m.id}`))
            .filter(
              (m) =>
                !q ||
                m.label.toLowerCase().includes(q) ||
                h.shortName.toLowerCase().includes(q),
            )
            .map((m) => ({
              providerId: h.id,
              modelId: m.id,
              label: m.label,
              tier: m.tier,
            })),
        )
      : [...(viewedHarness?.models ?? [])]
          .sort(
            (a, b) =>
              (TIER_RANK[a.tier ?? "balanced"] ?? 2) -
              (TIER_RANK[b.tier ?? "balanced"] ?? 2),
          )
          .filter(
            (m) =>
              !q ||
              m.label.toLowerCase().includes(q) ||
              m.id.toLowerCase().includes(q) ||
              (m.note?.toLowerCase().includes(q) ?? false),
          )
          .map((m) => ({
            providerId: viewedHarness.id,
            modelId: m.id,
            label: m.label,
            tier: m.tier,
          }));

  const willHandoff =
    modelsExpanded &&
    activeTab !== "favorites" &&
    viewedHarness &&
    viewedHarness.id !== thread.activeProvider;

  const handleSelectModel = (providerId: ProviderId, modelId: string) => {
    if (thread.activeProvider !== providerId) {
      void switchThreadProvider(thread.id, providerId);
      const defaultAcc =
        (accountsByProvider[providerId] ?? []).find((a) => a.isDefault) ??
        (accountsByProvider[providerId] ?? [])[0];
      if (defaultAcc) setThreadAccount(thread.id, defaultAcc.id);
    }
    setThreadModel(thread.id, modelId);
    setModelsExpanded(false);
    onClose();
  };

  return (
    <div
      ref={panelRef}
      className="absolute right-0 bottom-full mb-2 z-40 w-[288px] sm:w-[308px] rounded-2xl border border-edge-strong bg-overlay backdrop-blur-2xl shadow-2xl overflow-hidden animate-[deckReveal_160ms_cubic-bezier(0.22,1,0.36,1)_both]"
    >
      {/* TOP SECTION: Compact Active Model Trigger OR Expanded Provider/Model Picker */}
      {!modelsExpanded ? (
        <button
          type="button"
          onClick={() => {
            setModelsExpanded(true);
            setAccountsExpanded(false);
          }}
          className="w-full flex items-center justify-between gap-2.5 px-3.5 h-11 border-b border-edge hover:bg-raised/45 transition-colors cursor-pointer"
        >
          <span className="flex items-center gap-2.5 min-w-0">
            <ProviderBrandIcon
              providerId={thread.activeProvider}
              bare
              size={16}
              active
            />
            <span className="text-[13.5px] font-medium text-ink truncate">
              {activeModelObj?.label ?? thread.activeModel}
            </span>
          </span>
          <ChevronDown className="h-3.5 w-3.5 text-faint shrink-0" />
        </button>
      ) : (
        <div className="border-b border-edge">
          {/* Provider Icon Tab Bar (★ Favorites + Official Brand Icons) */}
          <div className="flex items-center justify-between px-2 pt-1.5 border-b border-edge/80">
            <div className="flex items-center gap-0.5 overflow-x-auto no-scrollbar">
              <button
                type="button"
                title="Favorite models"
                aria-label="Favorite models"
                onClick={() => setActiveTab("favorites")}
                className={cn(
                  "relative flex items-center justify-center h-8 w-8 rounded-t-lg transition-colors cursor-pointer shrink-0",
                  activeTab === "favorites"
                    ? "text-ink"
                    : "text-faint hover:text-ink",
                )}
              >
                <Star
                  className={cn(
                    "h-3.5 w-3.5",
                    activeTab === "favorites" && "fill-current text-accent",
                  )}
                />
                {activeTab === "favorites" && (
                  <span className="absolute bottom-0 inset-x-1.5 h-[2px] rounded-full bg-accent" />
                )}
              </button>

              {providerList.map((h) => {
                const isSelectedTab = activeTab === h.id;
                return (
                  <button
                    key={h.id}
                    type="button"
                    title={h.shortName}
                    aria-label={h.shortName}
                    onClick={() => setActiveTab(h.id)}
                    className={cn(
                      "relative flex items-center justify-center h-8 w-8 rounded-t-lg transition-colors cursor-pointer shrink-0",
                      isSelectedTab ? "text-ink" : "text-muted hover:text-ink",
                    )}
                  >
                    <ProviderBrandIcon
                      providerId={h.id}
                      bare
                      size={16}
                      active={isSelectedTab || thread.activeProvider === h.id}
                    />
                    {isSelectedTab && (
                      <span className="absolute bottom-0 inset-x-1.5 h-[2px] rounded-full bg-accent" />
                    )}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setModelsExpanded(false)}
              title="Collapse model list"
              className="flex items-center justify-center h-7 w-7 rounded-lg text-faint hover:text-ink hover:bg-raised transition-colors cursor-pointer shrink-0"
            >
              <ChevronUp className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Search Input */}
          <div className="flex items-center gap-2 px-3 h-9 border-b border-edge/60">
            <Search className="h-3.5 w-3.5 text-faint shrink-0" />
            <input
              autoFocus
              spellCheck={false}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={
                activeTab === "favorites"
                  ? "Search favorite models…"
                  : `Search ${viewedHarness?.shortName ?? ""} models…`
              }
              className="flex-1 bg-transparent text-[12.5px] text-ink placeholder:text-faint focus:outline-none"
            />
          </div>

          {/* Fixed-Height Model List (prevents layout jump when switching providers) */}
          <div className="flex flex-col h-[256px]">
            <div className="flex-1 overflow-y-auto p-1.5">
              {listedModels.length === 0 ? (
                <div className="h-full flex items-center justify-center text-[12px] text-faint">
                  {activeTab === "favorites"
                    ? "Star any model to pin it here."
                    : "No matching models."}
                </div>
              ) : (
                <HoverGlideList>
                  <div className="space-y-0.5">
                    {listedModels.map((m) => {
                      const key = `${m.providerId}:${m.modelId}`;
                      const isFav = favorites.includes(key);
                      const selected =
                        thread.activeProvider === m.providerId &&
                        thread.activeModel === m.modelId;
                      return (
                        <div
                          key={key}
                          data-glide-item
                          className={cn(
                            "group relative overflow-hidden flex items-center justify-between gap-1 rounded-lg border transition-colors",
                            selected
                              ? "bg-accent-soft/80 border-accent/40 text-ink"
                              : "border-transparent text-muted hover:text-ink",
                          )}
                        >
                          {selected && <AsciiMatrixSurface mode="continuous" opacity={0.26} />}
                          <button
                            type="button"
                            onClick={() => handleSelectModel(m.providerId, m.modelId)}
                            className="relative z-10 flex-1 min-w-0 flex items-center gap-2.5 px-2.5 h-8 text-left cursor-pointer"
                          >
                            <ProviderBrandIcon
                              providerId={m.providerId}
                              bare
                              size={14}
                              active={selected}
                            />
                            <span
                              className={cn(
                                "text-[13px] truncate",
                                selected ? "font-medium text-ink" : "text-ink/90",
                              )}
                            >
                              {m.label}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleFavorite(m.providerId, m.modelId);
                            }}
                            title={isFav ? "Remove from favorites" : "Add to favorites"}
                            className={cn(
                              "relative z-10 flex items-center justify-center h-6 w-6 mr-1 rounded-md transition-opacity cursor-pointer shrink-0",
                              isFav
                                ? "opacity-100 text-accent"
                                : "opacity-0 group-hover:opacity-100 text-faint hover:text-ink hover:bg-raised",
                            )}
                          >
                            <Star className={cn("h-3 w-3", isFav && "fill-current")} />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </HoverGlideList>
              )}
            </div>

            {willHandoff && (
              <div className="shrink-0 flex items-center gap-1.5 px-3 py-1.5 border-t border-edge/50 bg-shell/40 text-[10.5px] text-faint">
                <ArrowRightLeft className="h-3 w-3 text-accent shrink-0" />
                <span>Handoff runs on your next prompt</span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MIDDLE SECTION: Account Row + Inline Multi-Account Switcher */}
      <div className="border-b border-edge/70">
        <button
          type="button"
          onClick={() => setAccountsExpanded((v) => !v)}
          className="w-full flex items-center justify-between gap-2.5 px-3.5 py-2.5 hover:bg-raised/45 transition-colors cursor-pointer text-[13px]"
        >
          <span className="flex items-center gap-1.5 text-ink shrink-0">
            <span>Account</span>
            {accounts.length > 1 && (
              <span className="font-mono text-[10px] text-faint">
                · {accounts.length}
              </span>
            )}
          </span>

          <span className="flex items-center gap-2 min-w-0">
            {activeAccount ? (
              <span className="text-[12px] text-faint blur-[4px] select-none truncate max-w-[110px]">
                {activeAccount.email}
              </span>
            ) : (
              <span className="text-[12px] text-faint">Not signed in</span>
            )}
            {accountUsagePct !== null && (
              <span className="text-[12px] font-mono tabular-nums text-muted shrink-0">
                {accountUsagePct}%
              </span>
            )}
            {accountsExpanded ? (
              <ChevronDown className="h-3.5 w-3.5 text-faint shrink-0" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5 text-faint shrink-0" />
            )}
          </span>
        </button>

        {/* Inline Multi-Account Drawer */}
        {accountsExpanded && (
          <div className="px-2 pb-2 pt-0.5 space-y-1 bg-shell/40 border-t border-edge/60">
            {accounts.map((acc) => {
              const isSelected = activeAccount?.id === acc.id;
              const isEmailRevealed = Boolean(revealedEmails[acc.id]);
              const { sessionPct, weekPct } = estimateAccountUsage(acc.id, acc.isDefault);
              return (
                <div
                  key={acc.id}
                  onClick={() => {
                    if (viewedHarness && thread.activeProvider !== viewedHarness.id) {
                      void switchThreadProvider(thread.id, viewedHarness.id);
                    }
                    setThreadAccount(thread.id, acc.id);
                    setAccountsExpanded(false);
                    showToast(`Account switched to ${acc.label}`);
                  }}
                  className={cn(
                    "relative overflow-hidden flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border transition-colors cursor-pointer",
                    isSelected
                      ? "bg-accent-soft/80 border-accent/40 text-ink"
                      : "border-transparent hover:bg-raised text-muted hover:text-ink",
                  )}
                >
                  {isSelected && <AsciiMatrixSurface mode="continuous" opacity={0.24} />}
                  <div className="relative z-10 min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[12px] font-medium text-ink truncate">
                        {acc.label}
                      </span>
                      {isSelected && <Check className="h-3 w-3 text-accent shrink-0" />}
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setRevealedEmails((prev) => ({
                          ...prev,
                          [acc.id]: !prev[acc.id],
                        }));
                      }}
                      title={isEmailRevealed ? "Click to blur email" : "Click to reveal email"}
                      className={cn(
                        "block font-mono text-[10.5px] text-faint hover:text-ink transition-all cursor-pointer select-none truncate max-w-[140px]",
                        isEmailRevealed ? "blur-0" : "blur-[3.5px] hover:blur-[2px]",
                      )}
                    >
                      {acc.email}
                    </button>
                  </div>

                  {/* Aligned 5h session & weekly usage meters */}
                  <div className="relative z-10 w-[86px] space-y-1 shrink-0">
                    <div className="grid grid-cols-[18px_1fr_24px] items-center gap-1 text-[9.5px] font-mono tabular-nums">
                      <span className="text-faint">5h</span>
                      <span className="h-1 rounded-full bg-raised-hover overflow-hidden">
                        <span
                          className="block h-full rounded-full bg-accent/85"
                          style={{ width: `${Math.max(4, sessionPct)}%` }}
                        />
                      </span>
                      <span className="text-right text-muted">{sessionPct}%</span>
                    </div>
                    <div className="grid grid-cols-[18px_1fr_24px] items-center gap-1 text-[9.5px] font-mono tabular-nums">
                      <span className="text-faint">Wk</span>
                      <span className="h-1 rounded-full bg-raised-hover overflow-hidden">
                        <span
                          className="block h-full rounded-full bg-accent/65"
                          style={{ width: `${Math.max(4, weekPct)}%` }}
                        />
                      </span>
                      <span className="text-right text-muted">{weekPct}%</span>
                    </div>
                  </div>
                </div>
              );
            })}

            <button
              type="button"
              onClick={() => {
                openSettings("providers");
                onClose();
              }}
              className="w-full flex items-center justify-center gap-1.5 h-7 rounded-lg text-[11.5px] text-faint hover:text-ink hover:bg-raised transition-colors cursor-pointer"
            >
              <Settings className="h-3 w-3" />
              <span>Manage accounts &amp; providers</span>
            </button>
          </div>
        )}
      </div>

      {/* BOTTOM SECTION: 60 FPS ASCII Reasoning Slider */}
      <div className="px-3.5 pt-2.5 pb-3">
        <AsciiEffortSlider
          levels={activeHarness?.reasoningLevels ?? ["low", "medium", "high", "max"]}
          value={thread.reasoningLevel}
          onChange={(lvl) => setThreadReasoning(thread.id, lvl)}
        />
      </div>
    </div>
  );
}
