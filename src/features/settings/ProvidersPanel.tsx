import { useState, type MouseEvent } from "react";
import {
  Check,
  ChevronRight,
  Copy,
  Download,
  MoreHorizontal,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Terminal,
  Trash2,
} from "lucide-react";
import {
  AsciiMatrixSurface,
  AsciiSignalBar,
  Button,
  ContextMenu,
  DecodeText,
  Input,
  Modal,
  ProviderBrandIcon,
  ToggleSwitch,
  type ContextMenuItem,
} from "../../components/ui";
import type { ProviderAccount, ProviderId } from "../../core/contracts/types";
import {
  formatCliVersion,
  useProvidersStore,
  type ProviderRuntimeRecord,
} from "../../core/store/useProvidersStore";
import { useSettingsStore } from "../../core/store/useSettingsStore";
import { useZetaStore } from "../../core/store/useZetaStore";
import { cn } from "../../lib/cn";

/**
 * Zeron-style stream-safe email: blurred text only (zero eye icon).
 * Click directly on the email to reveal or re-blur it.
 */
function BlurredEmail({ email }: { email: string }) {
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
        "text-[13px] font-medium text-ink transition-all duration-200 cursor-pointer select-none text-left truncate max-w-[210px]",
        revealed ? "blur-0" : "blur-[4.5px] hover:blur-[2.5px]",
      )}
    >
      {email}
    </button>
  );
}

interface CatalogEntry {
  id: ProviderId;
  displayName: string;
  tagline: string;
  cliCommand: string;
  envIsolationVar: string;
  protocol: "Native" | "ACP";
}

const PROVIDER_CATALOG: CatalogEntry[] = [
  {
    id: "claude-code",
    displayName: "Claude Code",
    tagline: "Anthropic's official agentic coding CLI",
    cliCommand: "claude",
    envIsolationVar: "CLAUDE_CONFIG_DIR",
    protocol: "Native",
  },
  {
    id: "codex",
    displayName: "Codex",
    tagline: "OpenAI autonomous coding & reasoning CLI",
    cliCommand: "codex",
    envIsolationVar: "CODEX_HOME",
    protocol: "Native",
  },
  {
    id: "antigravity",
    displayName: "Antigravity",
    tagline: "Google AGY multi-agent coding harness",
    cliCommand: "agy",
    envIsolationVar: "ANTIGRAVITY_HOME",
    protocol: "ACP",
  },
  {
    id: "opencode",
    displayName: "OpenCode",
    tagline: "Open-source multi-model & SubQ Savant CLI",
    cliCommand: "opencode",
    envIsolationVar: "OPENCODE_CONFIG_DIR",
    protocol: "Native",
  },
  {
    id: "gemini",
    displayName: "Gemini CLI",
    tagline: "Google 1M-context terminal coding agent",
    cliCommand: "gemini",
    envIsolationVar: "GEMINI_CLI_HOME",
    protocol: "Native",
  },
  {
    id: "cursor",
    displayName: "Cursor Agent",
    tagline: "Cursor headless CLI agent runner",
    cliCommand: "cursor-agent",
    envIsolationVar: "CURSOR_CONFIG_DIR",
    protocol: "ACP",
  },
  {
    id: "devin",
    displayName: "Devin",
    tagline: "Cognition autonomous software engineer (ACP)",
    cliCommand: "devin",
    envIsolationVar: "DEVIN_HOME",
    protocol: "ACP",
  },
  {
    id: "grok",
    displayName: "Grok CLI",
    tagline: "xAI coding agent via ACP bridge",
    cliCommand: "grok",
    envIsolationVar: "GROK_CONFIG_DIR",
    protocol: "ACP",
  },
  {
    id: "ollama",
    displayName: "Ollama Local",
    tagline: "100% offline local open-weights models",
    cliCommand: "ollama",
    envIsolationVar: "OLLAMA_HOME",
    protocol: "ACP",
  },
  {
    id: "aider",
    displayName: "Aider",
    tagline: "Git-native pair programming terminal agent",
    cliCommand: "aider",
    envIsolationVar: "AIDER_CONFIG_DIR",
    protocol: "ACP",
  },
];

const USAGE_SAMPLE: Record<string, { session: number; week: number }> = {
  "claude-code": { session: 4, week: 28 },
  codex: { session: 1, week: 12 },
  antigravity: { session: 6, week: 19 },
  opencode: { session: 2, week: 8 },
};

type AccountMenuState = {
  providerId: ProviderId;
  account: ProviderAccount;
  x: number;
  y: number;
} | null;

/**
 * Studio-grade, Zeron-inspired Providers & Multi-Account screen:
 * - Pixel-aligned columns for usage bars & `⋯` account menus
 * - Crisp geometric SVG brand emblems
 * - Top `+ Add Provider` modal with full catalog + Custom ACP/CLI builder
 * - Clean `Agent settings` modal for MCP isolation and runtime details
 */
export function ProvidersPanel() {
  const [addingAccountFor, setAddingAccountFor] = useState<ProviderId | null>(null);
  const [settingsFor, setSettingsFor] = useState<ProviderId | null>(null);
  const [addProviderOpen, setAddProviderOpen] = useState(false);
  const [catalogTab, setCatalogTab] = useState<"catalog" | "custom">("catalog");
  const [catalogSearch, setCatalogSearch] = useState("");
  const [customName, setCustomName] = useState("");
  const [customCli, setCustomCli] = useState("");
  const [customEnv, setCustomEnv] = useState("");

  const [newLabel, setNewLabel] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [scanPulse, setScanPulse] = useState(0);
  const [accountMenu, setAccountMenu] = useState<AccountMenuState>(null);

  const runtimes = useProvidersStore((s) => s.runtimes);
  const accountsByProvider = useProvidersStore((s) => s.accountsByProvider);
  const scanning = useProvidersStore((s) => s.scanning);
  const lastScannedAt = useProvidersStore((s) => s.lastScannedAt);

  const scanLocalProviders = useProvidersStore((s) => s.scanLocalProviders);
  const addProviderToList = useProvidersStore((s) => s.addProviderToList);
  const toggleProviderEnabled = useProvidersStore((s) => s.toggleProviderEnabled);
  const updateProviderSetting = useProvidersStore((s) => s.updateProviderSetting);
  const installManagedProvider = useProvidersStore((s) => s.installManagedProvider);
  const uninstallManagedProvider = useProvidersStore((s) => s.uninstallManagedProvider);
  const addAccount = useProvidersStore((s) => s.addAccount);
  const removeAccount = useProvidersStore((s) => s.removeAccount);
  const setDefaultAccount = useProvidersStore((s) => s.setDefaultAccount);

  const handoffTokenBudget = useSettingsStore((s) => s.handoffTokenBudget);
  const setHandoffTokenBudget = useSettingsStore((s) => s.setHandoffTokenBudget);
  const showToast = useZetaStore((s) => s.showToast);

  const runtimeList = Object.values(runtimes);
  const readyCount = runtimeList.filter((r) => r.installed).length;
  const activeSettingsRuntime = settingsFor ? runtimes[settingsFor] : null;

  const handleScan = async () => {
    setScanPulse((p) => p + 1);
    const count = await scanLocalProviders();
    showToast(`Detected ${count} installed provider CLIs`);
  };

  const handleCreateAccount = async (providerId: ProviderId) => {
    if (!newLabel.trim() || !newEmail.trim()) return;
    const acc = await addAccount(providerId, newLabel, newEmail);
    setAddingAccountFor(null);
    setNewLabel("");
    setNewEmail("");
    showToast(`Added isolated account "${acc.label}"`);
  };

  const handleAddFromCatalog = (entry: CatalogEntry) => {
    if (runtimes[entry.id]) {
      setSettingsFor(entry.id);
      setAddProviderOpen(false);
      return;
    }
    const rec: ProviderRuntimeRecord = {
      id: entry.id,
      displayName: entry.displayName,
      cliCommand: entry.cliCommand,
      envIsolationVar: entry.envIsolationVar,
      enabled: false,
      onlyZetaMcp: true,
      nativeSubagents: true,
      installed: false,
      source: "none",
      version: null,
      executablePath: null,
    };
    addProviderToList(rec);
    showToast(`Added ${entry.displayName} to your providers`);
    setAddProviderOpen(false);
  };

  const handleAddCustomProvider = () => {
    if (!customName.trim() || !customCli.trim()) return;
    const id = customName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    if (!id) return;
    addProviderToList({
      id,
      displayName: customName.trim(),
      cliCommand: customCli.trim(),
      envIsolationVar: customEnv.trim() || `${id.toUpperCase().replace(/-/g, "_")}_HOME`,
      enabled: true,
      onlyZetaMcp: true,
      nativeSubagents: false,
      installed: true,
      source: "system",
      version: "Custom CLI",
      executablePath: customCli.trim(),
    });
    showToast(`Added custom provider "${customName.trim()}"`);
    setCustomName("");
    setCustomCli("");
    setCustomEnv("");
    setAddProviderOpen(false);
  };

  const openAccountMenu = (
    e: MouseEvent<HTMLButtonElement>,
    providerId: ProviderId,
    account: ProviderAccount,
  ) => {
    const rect = e.currentTarget.getBoundingClientRect();
    setAccountMenu({ providerId, account, x: rect.right - 180, y: rect.bottom + 6 });
  };

  const buildAccountMenuItems = (): ContextMenuItem[] => {
    if (!accountMenu) return [];
    const { providerId, account } = accountMenu;
    const list = accountsByProvider[providerId] ?? [];
    return [
      ...(!account.isDefault
        ? [
            {
              id: "set-default",
              label: "Set as active account",
              icon: <Check className="h-3.5 w-3.5 text-accent" />,
              onSelect: () => {
                setDefaultAccount(providerId, account.id);
                showToast(`Active account: ${account.label}`);
              },
            },
          ]
        : []),
      {
        id: "copy-profile",
        label: "Copy profile directory",
        icon: <Copy className="h-3.5 w-3.5" />,
        onSelect: () => {
          const dir = account.profileDir ?? "System default session";
          void navigator.clipboard?.writeText(dir);
          showToast(`Copied: ${dir}`);
        },
      },
      ...(list.length > 1
        ? [
            {
              id: "remove-account",
              label: "Remove account",
              icon: <Trash2 className="h-3.5 w-3.5" />,
              danger: true,
              dividerBefore: true,
              onSelect: () => {
                removeAccount(providerId, account.id);
                showToast(`Removed account "${account.label}"`);
              },
            },
          ]
        : []),
    ];
  };

  const filteredCatalog = PROVIDER_CATALOG.filter(
    (c) =>
      !catalogSearch.trim() ||
      c.displayName.toLowerCase().includes(catalogSearch.toLowerCase()) ||
      c.tagline.toLowerCase().includes(catalogSearch.toLowerCase()) ||
      c.cliCommand.toLowerCase().includes(catalogSearch.toLowerCase()),
  );

  return (
    <div className="space-y-5">
      {/* Top Header with + Add Provider button */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-ink">Providers</h1>
          <p className="text-xs text-muted mt-1">
            The coding agents on this PC, and the isolated accounts they sign in with.
          </p>
        </div>

        <Button
          variant="primary"
          size="sm"
          onClick={() => {
            setCatalogTab("catalog");
            setCatalogSearch("");
            setAddProviderOpen(true);
          }}
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Add Provider</span>
        </Button>
      </div>

      {/* Fixed-height, non-wrapping Matrix Scanner Strip */}
      <div className="relative overflow-hidden rounded-xl border border-edge-strong bg-terminal h-11 px-3.5 flex items-center justify-between gap-3">
        <AsciiMatrixSurface mode="continuous" opacity={0.18} />
        {scanPulse > 0 && (
          <AsciiMatrixSurface
            key={`scan-${scanPulse}`}
            mode="reveal"
            revealDurationMs={900}
            opacity={0.3}
          />
        )}
        <div className="relative z-10 flex items-center gap-2.5 min-w-0 flex-1">
          {scanning ? (
            <AsciiSignalBar width={22} height={8} tone="accent" />
          ) : (
            <span className="h-1.5 w-1.5 rounded-full bg-accent shrink-0" />
          )}
          <span className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-ink/90 truncate">
            <DecodeText
              text={
                scanning
                  ? "SCANNING SYSTEM PATH..."
                  : `RUNTIME MATRIX · ${readyCount}/${runtimeList.length} READY`
              }
              durationMs={280}
            />
          </span>
          {lastScannedAt && !scanning && (
            <span className="hidden sm:inline font-mono text-[10px] text-faint shrink-0">
              {lastScannedAt}
            </span>
          )}
        </div>

        <Button
          variant="secondary"
          size="xs"
          disabled={scanning}
          onClick={() => void handleScan()}
          className="relative z-10 shrink-0"
        >
          <RefreshCw className={cn("h-3 w-3", scanning && "animate-spin text-accent")} />
          <span>{scanning ? "Scanning…" : "Scan PC"}</span>
        </Button>
      </div>

      {/* Calm Stacked Provider Cards */}
      <div className="space-y-3.5">
        {runtimeList.map((rt) => {
          const accounts = accountsByProvider[rt.id] ?? [];
          const cleanVersion = formatCliVersion(rt.version);
          const isAddingHere = addingAccountFor === rt.id;
          const isBusy = Boolean(rt.busyAction);
          const usage = USAGE_SAMPLE[rt.id] ?? { session: 0, week: 0 };

          return (
            <div
              key={rt.id}
              className="relative overflow-hidden rounded-2xl border border-edge bg-card/75 divide-y divide-edge/65 transition-colors hover:border-edge-strong"
            >
              {isBusy && <AsciiMatrixSurface mode="continuous" opacity={0.14} />}

              {/* Row 1: Brand SVG + Name + Clean Version | Sliders + Toggle */}
              <div className="relative z-10 flex items-center justify-between gap-3 px-4 py-3.5">
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={cn(
                      "flex items-center justify-center h-9 w-9 rounded-xl border shrink-0 transition-colors",
                      rt.installed && rt.enabled
                        ? "bg-raised-hover border-edge-strong shadow-xs"
                        : "bg-shell border-edge",
                    )}
                  >
                    <ProviderBrandIcon
                      providerId={rt.id}
                      active={rt.installed && rt.enabled}
                      size={17}
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-[13.5px] font-semibold text-ink truncate">
                        {rt.displayName}
                      </span>
                      {rt.installed && (
                        <span className="font-mono text-[10px] px-1.5 py-[1px] rounded bg-raised text-faint">
                          {rt.source === "managed" ? "Managed" : "System"}
                        </span>
                      )}
                    </div>
                    <div className="font-mono text-[11px] text-faint mt-0.5">
                      {rt.installed ? (cleanVersion ?? "Installed") : "Not installed"}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  {rt.installed ? (
                    <>
                      <button
                        type="button"
                        onClick={() => setSettingsFor(rt.id)}
                        title={`${rt.displayName} settings`}
                        className="flex items-center justify-center h-7 w-7 rounded-lg text-faint hover:text-ink hover:bg-raised transition-colors cursor-pointer"
                      >
                        <SlidersHorizontal className="h-3.5 w-3.5" />
                      </button>
                      <ToggleSwitch
                        checked={rt.enabled}
                        onChange={() => toggleProviderEnabled(rt.id)}
                        ariaLabel={`Toggle ${rt.displayName}`}
                      />
                    </>
                  ) : (
                    <Button
                      variant="secondary"
                      size="xs"
                      disabled={isBusy}
                      onClick={() => {
                        void installManagedProvider(rt.id)
                          .then(() =>
                            showToast(`Installed ${rt.displayName} in ~/.zetacode/runtimes/${rt.id}`),
                          )
                          .catch((err) => showToast(String(err)));
                      }}
                    >
                      <Download className="h-3 w-3 text-accent" />
                      <span>
                        {rt.busyAction === "installing" ? "Installing…" : "Install"}
                      </span>
                    </Button>
                  )}
                </div>
              </div>

              {/* Row 2+: Pixel-aligned Account Rows (Fixed 3-column grid: Info | Usage | ⋯) */}
              {rt.installed &&
                accounts.map((acc, idx) => (
                  <div
                    key={acc.id}
                    className="relative z-10 grid grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[minmax(0,1fr)_148px_28px] items-center gap-3 px-4 py-3 hover:bg-raised/25 transition-colors"
                  >
                    {/* Column 1: Avatar + Blurred Email + In use + Label */}
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={cn(
                          "flex items-center justify-center h-7 w-7 rounded-full border text-[11px] font-medium shrink-0",
                          acc.isDefault
                            ? "bg-accent-soft border-accent/35 text-accent"
                            : "bg-raised border-edge text-muted",
                        )}
                      >
                        {acc.label.slice(0, 1).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 min-w-0">
                          <BlurredEmail email={acc.email} />
                          {acc.isDefault && (
                            <span className="px-1.5 py-[1px] rounded bg-accent-soft text-accent font-mono text-[9.5px] shrink-0">
                              In use
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-faint mt-0.5 truncate">
                          {acc.label}
                        </div>
                      </div>
                    </div>

                    {/* Column 2: Fixed-width aligned Session / Week bars */}
                    <div className="hidden sm:flex flex-col gap-1 w-[148px] font-mono text-[10px] text-faint">
                      <div className="flex items-center gap-2">
                        <span className="w-11">Session</span>
                        <div className="flex-1 h-1 rounded-full bg-raised overflow-hidden">
                          <div
                            className="h-full rounded-full bg-accent/85"
                            style={{ width: `${idx === 0 ? usage.session : 0}%` }}
                          />
                        </div>
                        <span className="w-7 text-right tabular-nums">
                          {idx === 0 ? usage.session : 0}%
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="w-11">Week</span>
                        <div className="flex-1 h-1 rounded-full bg-raised overflow-hidden">
                          <div
                            className="h-full rounded-full bg-accent/65"
                            style={{ width: `${idx === 0 ? usage.week : 2}%` }}
                          />
                        </div>
                        <span className="w-7 text-right tabular-nums">
                          {idx === 0 ? usage.week : 2}%
                        </span>
                      </div>
                    </div>

                    {/* Column 3: Fixed 28px `⋯` menu button (never shifts alignment!) */}
                    <div className="flex items-center justify-end">
                      <button
                        type="button"
                        onClick={(e) => openAccountMenu(e, rt.id, acc)}
                        title="Account actions"
                        className="flex items-center justify-center h-7 w-7 rounded-lg text-faint hover:text-ink hover:bg-raised transition-colors cursor-pointer"
                      >
                        <MoreHorizontal className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}

              {/* Bottom Action Row: + Add account */}
              {rt.installed && (
                <div className="relative z-10">
                  {!isAddingHere ? (
                    <button
                      type="button"
                      onClick={() => {
                        setAddingAccountFor(rt.id);
                        setNewLabel("");
                        setNewEmail("");
                      }}
                      className="w-full flex items-center justify-between gap-2 px-4 h-10 text-[12.5px] text-muted hover:text-ink hover:bg-raised/40 transition-colors cursor-pointer"
                    >
                      <span className="inline-flex items-center gap-2.5">
                        <span className="flex items-center justify-center h-5 w-5 rounded-md bg-raised text-faint">
                          <Plus className="h-3 w-3" />
                        </span>
                        <span>Add {rt.displayName} account</span>
                      </span>
                      <ChevronRight className="h-3.5 w-3.5 text-faint" />
                    </button>
                  ) : (
                    <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 px-4 py-2.5 bg-shell/40">
                      <Input
                        autoFocus
                        value={newLabel}
                        onChange={(e) => setNewLabel(e.target.value)}
                        placeholder="Label (e.g. Work, Alt #2)"
                        className="h-8 text-xs"
                      />
                      <Input
                        value={newEmail}
                        onChange={(e) => setNewEmail(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") void handleCreateAccount(rt.id);
                          if (e.key === "Escape") setAddingAccountFor(null);
                        }}
                        placeholder="Email (auto-blurred)"
                        className="h-8 text-xs"
                      />
                      <Button
                        variant="ghost"
                        size="xs"
                        onClick={() => setAddingAccountFor(null)}
                        className="shrink-0"
                      >
                        Cancel
                      </Button>
                      <Button
                        variant="primary"
                        size="xs"
                        disabled={!newLabel.trim() || !newEmail.trim()}
                        onClick={() => void handleCreateAccount(rt.id)}
                        className="shrink-0"
                      >
                        Add
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Quiet Compact Handoff Budget Card */}
      <div className="rounded-2xl border border-edge bg-card/60 px-4 py-3.5 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-ink">
            Compact Handoff Token Budget
          </span>
          <span className="font-mono text-xs text-accent tabular-nums">
            {handoffTokenBudget.toLocaleString()} tokens
          </span>
        </div>
        <input
          type="range"
          min={1200}
          max={4000}
          step={200}
          value={handoffTokenBudget}
          onChange={(e) => setHandoffTokenBudget(Number(e.target.value))}
          className="w-full accent-[var(--zc-accent)] cursor-pointer"
        />
      </div>

      {/* Account Context Menu (`⋯`) */}
      {accountMenu && (
        <ContextMenu
          x={accountMenu.x}
          y={accountMenu.y}
          items={buildAccountMenuItems()}
          onClose={() => setAccountMenu(null)}
        />
      )}

      {/* + Add / Configure Provider Modal (Full Catalog + Custom CLI/ACP) */}
      <Modal
        open={addProviderOpen}
        onClose={() => setAddProviderOpen(false)}
        ariaLabel="Add Provider"
      >
        <div>
          <div className="relative overflow-hidden flex items-center justify-between px-5 h-12 bg-terminal border-b border-edge">
            <AsciiMatrixSurface mode="continuous" opacity={0.18} />
            <div className="relative z-10 flex items-center gap-2">
              <span className="h-1.5 w-1.5 rounded-full bg-accent" />
              <span className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-ink/90">
                <DecodeText text="PROVIDERS // ADD OR CONFIGURE" durationMs={260} />
              </span>
            </div>
            <div className="relative z-10 flex items-center gap-1 p-0.5 rounded-lg bg-shell/80 border border-edge">
              {(["catalog", "custom"] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setCatalogTab(tab)}
                  className={cn(
                    "h-6 px-2.5 rounded-md text-[11px] font-medium capitalize transition-colors cursor-pointer",
                    catalogTab === tab
                      ? "bg-raised-hover text-ink"
                      : "text-faint hover:text-ink",
                  )}
                >
                  {tab === "catalog" ? "Catalog" : "Custom CLI"}
                </button>
              ))}
            </div>
          </div>

          {catalogTab === "catalog" ? (
            <div className="p-4 space-y-3">
              <div className="flex items-center gap-2 px-3 h-9 rounded-xl border border-edge bg-terminal">
                <Search className="h-3.5 w-3.5 text-faint shrink-0" />
                <input
                  autoFocus
                  spellCheck={false}
                  value={catalogSearch}
                  onChange={(e) => setCatalogSearch(e.target.value)}
                  placeholder="Search Claude, Codex, Antigravity, Cursor, Devin, Ollama…"
                  className="flex-1 bg-transparent text-xs text-ink placeholder:text-faint focus:outline-none"
                />
              </div>

              <div className="max-h-[50vh] overflow-y-auto divide-y divide-edge/60 rounded-xl border border-edge bg-card/60">
                {filteredCatalog.map((entry) => {
                  const alreadyAdded = Boolean(runtimes[entry.id]);
                  return (
                    <div
                      key={entry.id}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5 hover:bg-raised/35 transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="flex items-center justify-center h-8 w-8 rounded-lg border border-edge bg-raised shrink-0">
                          <ProviderBrandIcon providerId={entry.id} size={15} />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold text-ink truncate">
                              {entry.displayName}
                            </span>
                            <span className="font-mono text-[9.5px] px-1.5 py-[1px] rounded bg-raised text-faint">
                              {entry.protocol}
                            </span>
                          </div>
                          <div className="text-[11px] text-faint truncate">
                            {entry.tagline}
                          </div>
                        </div>
                      </div>

                      <Button
                        variant={alreadyAdded ? "ghost" : "secondary"}
                        size="xs"
                        onClick={() => handleAddFromCatalog(entry)}
                        className="shrink-0"
                      >
                        {alreadyAdded ? "Configure" : "Add"}
                      </Button>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="p-5 space-y-3.5">
              <p className="text-xs text-muted">
                Register any local CLI or ACP-compatible coding agent with automatic multi-account profile isolation.
              </p>
              <div className="space-y-2.5">
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-muted">Display Name</label>
                  <Input
                    autoFocus
                    value={customName}
                    onChange={(e) => setCustomName(e.target.value)}
                    placeholder="e.g. Hermes Agent"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-muted">CLI Command</label>
                  <Input
                    value={customCli}
                    onChange={(e) => setCustomCli(e.target.value)}
                    placeholder="e.g. hermes or npx my-agent-acp"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-muted">
                    Profile Isolation Env Variable (optional)
                  </label>
                  <Input
                    value={customEnv}
                    onChange={(e) => setCustomEnv(e.target.value)}
                    placeholder="e.g. HERMES_CONFIG_DIR"
                  />
                </div>
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <Button variant="ghost" size="sm" onClick={() => setAddProviderOpen(false)}>
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  disabled={!customName.trim() || !customCli.trim()}
                  onClick={handleAddCustomProvider}
                >
                  <Terminal className="h-3.5 w-3.5" />
                  <span>Add Custom Provider</span>
                </Button>
              </div>
            </div>
          )}
        </div>
      </Modal>

      {/* Clean Agent Settings Modal */}
      <Modal
        open={Boolean(activeSettingsRuntime)}
        onClose={() => setSettingsFor(null)}
        ariaLabel="Agent settings"
      >
        {activeSettingsRuntime && (
          <div>
            <div className="relative overflow-hidden flex items-center justify-between px-5 h-12 bg-terminal border-b border-edge">
              <AsciiMatrixSurface mode="continuous" opacity={0.18} />
              <div className="relative z-10 flex items-center gap-2">
                <span className="h-1.5 w-1.5 rounded-full bg-accent" />
                <span className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-ink/90">
                  <DecodeText
                    text={`AGENT SETTINGS // ${activeSettingsRuntime.displayName}`}
                    durationMs={260}
                  />
                </span>
              </div>
              <span className="relative z-10 font-mono text-[11px] text-faint">
                {formatCliVersion(activeSettingsRuntime.version) ?? "Installed"}
              </span>
            </div>

            <div className="p-5 space-y-4">
              <div className="rounded-xl border border-edge bg-card/60 divide-y divide-edge/70">
                <div className="flex items-center justify-between gap-4 px-4 py-3">
                  <div>
                    <div className="text-xs font-medium text-ink">
                      Only ZetaCode&apos;s MCP servers
                    </div>
                    <div className="text-[11px] text-faint mt-0.5">
                      Use Settings → MCP (including local apps like Blender) without duplicate CLI configs.
                    </div>
                  </div>
                  <ToggleSwitch
                    checked={activeSettingsRuntime.onlyZetaMcp}
                    onChange={(v) =>
                      updateProviderSetting(activeSettingsRuntime.id, { onlyZetaMcp: v })
                    }
                  />
                </div>

                <div className="flex items-center justify-between gap-4 px-4 py-3">
                  <div>
                    <div className="text-xs font-medium text-ink">
                      Native subagents
                    </div>
                    <div className="text-[11px] text-faint mt-0.5">
                      Off delegates sub-tasks through ZetaCode side threads.
                    </div>
                  </div>
                  <ToggleSwitch
                    checked={activeSettingsRuntime.nativeSubagents}
                    onChange={(v) =>
                      updateProviderSetting(activeSettingsRuntime.id, {
                        nativeSubagents: v,
                      })
                    }
                  />
                </div>
              </div>

              <div className="rounded-xl border border-edge bg-shell/50 px-3.5 py-2.5 space-y-1 font-mono text-[11px] text-faint">
                <div className="flex items-center justify-between gap-2">
                  <span>CLI command</span>
                  <span className="text-ink/85">{activeSettingsRuntime.cliCommand}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span>Profile isolation</span>
                  <span className="text-ink/85">{activeSettingsRuntime.envIsolationVar}</span>
                </div>
                {activeSettingsRuntime.executablePath && (
                  <div className="flex items-center justify-between gap-2">
                    <span>Binary path</span>
                    <span
                      className="text-ink/85 truncate max-w-[260px]"
                      title={activeSettingsRuntime.executablePath}
                    >
                      {activeSettingsRuntime.executablePath}
                    </span>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between gap-2 pt-1">
                {activeSettingsRuntime.source === "managed" ? (
                  <Button
                    variant="ghost"
                    size="xs"
                    onClick={() => {
                      const id = activeSettingsRuntime.id;
                      const name = activeSettingsRuntime.displayName;
                      setSettingsFor(null);
                      void uninstallManagedProvider(id).then(() =>
                        showToast(`Removed managed ${name} runtime`),
                      );
                    }}
                  >
                    <Trash2 className="h-3 w-3 text-danger" />
                    <span className="text-danger">Uninstall managed</span>
                  </Button>
                ) : (
                  <span className="text-[11px] text-faint">Detected from System PATH</span>
                )}

                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => setSettingsFor(null)}
                >
                  Done
                </Button>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
