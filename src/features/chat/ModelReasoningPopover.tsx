import { useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  ChevronUp,
  LogIn,
  Search,
  Settings,
  Star,
} from "lucide-react";
import {
  HoverGlideList,
  ProviderBrandIcon,
} from "../../components/ui";
import type {
  HarnessCapabilities,
  ModelTier,
  ProviderId,
  Thread,
} from "../../core/contracts/types";
import { useLoginModalStore } from "../../core/store/useLoginModalStore";
import { CLI_LOGIN_PROVIDERS, useProvidersStore } from "../../core/store/useProvidersStore";
import { useZetaStore } from "../../core/store/useZetaStore";
import { cn } from "../../lib/cn";
import { tx } from "../../lib/i18n";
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
    if (!raw) return [];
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

interface ModelReasoningPopoverProps {
  open: boolean;
  onClose: () => void;
  thread: Thread;
  harnesses: HarnessCapabilities[];
}

/**
 * Zeron-inspired progressive Model, Provider & Multi-Account Popover:
 * 1. Compact default view: Active Model row + Account row (opens side flyout) + 60fps ASCII Reasoning slider.
 * 2. Expanded Model Picker: ★ Favorites + ONLY real installed/enabled providers & configured ACP agents.
 * 3. Side Flyout Account Switcher: shows real connected accounts with avatar, status & 1-click in-app Sign In.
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
  const panelRef = useRef<HTMLDivElement>(null);

  const switchThreadProvider = useZetaStore((s) => s.switchThreadProvider);
  const setThreadAccount = useZetaStore((s) => s.setThreadAccount);
  const setThreadModel = useZetaStore((s) => s.setThreadModel);
  const setThreadReasoning = useZetaStore((s) => s.setThreadReasoning);
  const openSettings = useZetaStore((s) => s.openSettings);
  const showToast = useZetaStore((s) => s.showToast);

  const runtimes = useProvidersStore((s) => s.runtimes);
  const accountsByProvider = useProvidersStore((s) => s.accountsByProvider);
  const refreshIdentities = useProvidersStore((s) => s.refreshIdentities);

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

  // Only show providers that are genuinely installed & enabled (plus configured ACP agents)
  const providerList = harnesses.filter((h) => {
    if (h.id.startsWith("acp:")) return true;
    const rt = runtimes[h.id];
    return Boolean(rt?.installed && rt.enabled);
  });

  const activeHarness =
    providerList.find((h) => h.id === thread.activeProvider) ??
    harnesses.find((h) => h.id === thread.activeProvider) ??
    providerList[0] ??
    harnesses[0];
  const activeModelObj = activeHarness?.models.find((m) => m.id === thread.activeModel);

  const viewedProviderId: ProviderId =
    activeTab === "favorites"
      ? thread.activeProvider
      : providerList.some((h) => h.id === activeTab)
        ? activeTab
        : (providerList[0]?.id ?? thread.activeProvider);
  const viewedHarness =
    providerList.find((h) => h.id === viewedProviderId) ?? activeHarness;

  const accounts = accountsByProvider[viewedProviderId] ?? [];
  const connectedAccounts = accounts.filter((a) => a.status !== "signed-out");
  const activeAccount =
    connectedAccounts.find((a) => a.id === thread.activeAccountId) ??
    connectedAccounts.find((a) => a.isDefault) ??
    connectedAccounts[0] ??
    accounts[0];

  const canCliLogin = CLI_LOGIN_PROVIDERS.has(viewedProviderId);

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

  const handleSignInProvider = () => {
    const rt = runtimes[viewedProviderId];
    onClose();
    useLoginModalStore.getState().openProviderLogin(
      viewedProviderId,
      rt?.displayName ?? viewedHarness?.displayName ?? viewedProviderId,
      activeAccount?.profileDir,
      () => {
        void refreshIdentities();
      },
    );
  };

  const accountSummaryText =
    activeAccount?.email ||
    (activeAccount?.status === "signed-in" ? activeAccount.label : null);

  return (
    <div
      ref={panelRef}
      className="absolute right-0 bottom-full mb-2 z-40 w-[288px] sm:w-[308px] animate-[deckReveal_160ms_cubic-bezier(0.22,1,0.36,1)_both]"
    >
      <div className="rounded-2xl border border-edge-strong bg-overlay backdrop-blur-2xl shadow-2xl overflow-hidden">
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
            {/* Provider Icon Tab Bar (★ Favorites + Connected Provider Brand Icons) */}
            <div className="flex items-center justify-between px-2 pt-1.5 border-b border-edge/80">
              <div className="flex items-center gap-0.5 overflow-x-auto no-scrollbar">
                <button
                  type="button"
                  title={tx("Favorite models")}
                  aria-label={tx("Favorite models")}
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
                title={tx("Collapse model list")}
                className="flex items-center justify-center h-7 w-7 rounded-lg text-faint hover:text-ink hover:bg-raised transition-colors cursor-pointer shrink-0"
              >
                <ChevronUp className="h-3.5 w-3.5" />
              </button>
            </div>

            {providerList.length === 0 ? (
              <div className="p-5 text-center space-y-2.5">
                <p className="text-xs text-muted">
                  {tx("No providers connected yet. Install or enable one in Settings.")}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    openSettings("providers");
                    onClose();
                  }}
                  className="inline-flex items-center gap-1.5 px-3 h-7 rounded-lg bg-accent text-accent-ink text-xs font-medium hover:opacity-90 transition-opacity cursor-pointer"
                >
                  <Settings className="h-3 w-3" />
                  <span>{tx("Configure providers")}</span>
                </button>
              </div>
            ) : (
              <>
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

                {/* Fixed-Height Model List */}
                <div className="flex flex-col h-[232px]">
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
                </div>
              </>
            )}
          </div>
        )}

        {/* MIDDLE SECTION: Account Row (opens clean side flyout like Zeron) */}
        <div className="border-b border-edge/70">
          <button
            type="button"
            onClick={() => setAccountsExpanded((v) => !v)}
            className={cn(
              "w-full flex items-center justify-between gap-2.5 px-3.5 py-2.5 hover:bg-raised/45 transition-colors cursor-pointer text-[13px]",
              accountsExpanded && "bg-raised/45",
            )}
          >
            <span className="flex items-center gap-1.5 text-ink shrink-0">
              <span>{tx("Account")}</span>
              {accounts.length > 1 && (
                <span className="font-mono text-[10px] text-faint">· {accounts.length}</span>
              )}
            </span>

            <span className="flex items-center gap-2 min-w-0">
              {accountSummaryText ? (
                <span className="text-[12px] text-muted truncate max-w-[130px]">
                  {accountSummaryText}
                </span>
              ) : (
                <span className="text-[12px] text-warning">{tx("Sign in")}</span>
              )}
              <ChevronRight
                className={cn(
                  "h-3.5 w-3.5 text-faint shrink-0 transition-transform",
                  accountsExpanded && "text-ink translate-x-0.5",
                )}
              />
            </span>
          </button>

          {/* Mobile inline fallback (< md) */}
          {accountsExpanded && (
            <div className="md:hidden px-2 pb-2 pt-1 space-y-1 bg-shell/40 border-t border-edge/60">
              <AccountFlyoutList
                accounts={accounts}
                activeAccountId={activeAccount?.id}
                canCliLogin={canCliLogin}
                providerName={viewedHarness?.shortName ?? viewedProviderId}
                onSelect={(acc) => {
                  if (viewedHarness && thread.activeProvider !== viewedHarness.id) {
                    void switchThreadProvider(thread.id, viewedHarness.id);
                  }
                  setThreadAccount(thread.id, acc.id);
                  setAccountsExpanded(false);
                  showToast(`Account switched to ${acc.email || acc.label}`);
                }}
                onSignIn={handleSignInProvider}
                onManage={() => {
                  openSettings("providers");
                  onClose();
                }}
              />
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

      {/* DESKTOP SIDE FLYOUT for Multi-Account Switcher (like Zeron) */}
      {accountsExpanded && (
        <div className="hidden md:block absolute left-full bottom-0 ml-2 w-[264px] rounded-2xl border border-edge-strong bg-overlay backdrop-blur-2xl shadow-2xl p-1.5 animate-[deckReveal_140ms_cubic-bezier(0.22,1,0.36,1)_both]">
          <AccountFlyoutList
            accounts={accounts}
            activeAccountId={activeAccount?.id}
            canCliLogin={canCliLogin}
            providerName={viewedHarness?.shortName ?? viewedProviderId}
            onSelect={(acc) => {
              if (viewedHarness && thread.activeProvider !== viewedHarness.id) {
                void switchThreadProvider(thread.id, viewedHarness.id);
              }
              setThreadAccount(thread.id, acc.id);
              setAccountsExpanded(false);
              showToast(`Account switched to ${acc.email || acc.label}`);
            }}
            onSignIn={handleSignInProvider}
            onManage={() => {
              openSettings("providers");
              onClose();
            }}
          />
        </div>
      )}
    </div>
  );
}

interface AccountFlyoutListProps {
  accounts: {
    id: string;
    label: string;
    email: string;
    plan?: string;
    status?: string;
    isSystem?: boolean;
  }[];
  activeAccountId?: string;
  canCliLogin: boolean;
  providerName: string;
  onSelect: (acc: { id: string; label: string; email: string }) => void;
  onSignIn: () => void;
  onManage: () => void;
}

const AVATAR_TONES = [
  "bg-accent/25 text-accent border-accent/40",
  "bg-warning/25 text-warning border-warning/40",
  "bg-success/25 text-success border-success/40",
];

function AccountFlyoutList({
  accounts,
  activeAccountId,
  canCliLogin,
  providerName,
  onSelect,
  onSignIn,
  onManage,
}: AccountFlyoutListProps) {
  return (
    <div className="space-y-1">
      {accounts.length === 0 ? (
        <div className="px-2.5 py-2.5 space-y-2">
          <div className="text-xs text-muted">
            {tx("No account signed in for")} {providerName}.
          </div>
          {canCliLogin && (
            <button
              type="button"
              onClick={onSignIn}
              className="w-full inline-flex items-center justify-center gap-1.5 h-8 rounded-lg bg-accent text-accent-ink text-xs font-medium hover:opacity-90 transition-opacity cursor-pointer"
            >
              <LogIn className="h-3.5 w-3.5" />
              <span>Sign in to {providerName}</span>
            </button>
          )}
        </div>
      ) : (
        accounts.map((acc, idx) => {
          const isSelected = activeAccountId === acc.id;
          const isSignedOut = acc.status === "signed-out";
          const displayTitle = acc.email || acc.label;
          const initial = (displayTitle[0] ?? "A").toUpperCase();
          const subtext = acc.plan
            ? `${acc.plan}${isSignedOut ? " · Signed out" : ""}`
            : isSignedOut
              ? "Signed out — click to sign in"
              : acc.isSystem
                ? `${providerName} · Connected`
                : acc.label;

          return (
            <button
              key={acc.id}
              type="button"
              onClick={() => {
                if (isSignedOut && canCliLogin) {
                  onSignIn();
                } else {
                  onSelect(acc);
                }
              }}
              className={cn(
                "w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-left transition-colors cursor-pointer",
                isSelected
                  ? "bg-raised-hover text-ink"
                  : "hover:bg-raised text-muted hover:text-ink",
              )}
            >
              <span
                className={cn(
                  "flex items-center justify-center h-6 w-6 rounded-full border text-[11px] font-semibold shrink-0",
                  AVATAR_TONES[idx % AVATAR_TONES.length],
                )}
              >
                {initial}
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-[12.5px] font-medium text-ink truncate">
                  {displayTitle}
                </div>
                <div className="text-[11px] text-faint truncate">{subtext}</div>
              </div>
              <span
                className={cn(
                  "h-3.5 w-3.5 rounded-full border-2 shrink-0",
                  isSignedOut
                    ? "border-danger"
                    : isSelected
                      ? "border-accent"
                      : "border-edge-strong",
                )}
              />
            </button>
          );
        })
      )}

      <div className="pt-1 mt-1 border-t border-edge/60 flex items-center gap-1">
        {canCliLogin && accounts.length > 0 && (
          <button
            type="button"
            onClick={onSignIn}
            className="flex-1 flex items-center justify-center gap-1.5 h-7 rounded-lg text-[11.5px] text-muted hover:text-ink hover:bg-raised transition-colors cursor-pointer"
          >
            <LogIn className="h-3 w-3" />
            <span>{tx("Sign in")}</span>
          </button>
        )}
        <button
          type="button"
          onClick={onManage}
          className="flex-1 flex items-center justify-center gap-1.5 h-7 rounded-lg text-[11.5px] text-faint hover:text-ink hover:bg-raised transition-colors cursor-pointer"
        >
          <Settings className="h-3 w-3" />
          <span>{tx("Manage")}</span>
        </button>
      </div>
    </div>
  );
}
