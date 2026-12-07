import { useState } from "react";
import {
  ChevronRight,
  Download,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import {
  AsciiMatrixSurface,
  AsciiSignalBar,
  Button,
  DecodeText,
  Input,
  Modal,
  ToggleSwitch,
} from "../../components/ui";
import type { ProviderId } from "../../core/contracts/types";
import {
  formatCliVersion,
  useProvidersStore,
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
        "text-[13px] font-medium text-ink transition-all duration-200 cursor-pointer select-none text-left truncate max-w-[220px]",
        revealed ? "blur-0" : "blur-[4.5px] hover:blur-[2.5px]",
      )}
    >
      {email}
    </button>
  );
}

const PROVIDER_META: Record<
  ProviderId,
  { monogram: string; subtitle: string; sessionPct: number; weekPct: number }
> = {
  "claude-code": { monogram: "C", subtitle: "Anthropic CLI", sessionPct: 4, weekPct: 28 },
  codex: { monogram: "X", subtitle: "OpenAI CLI", sessionPct: 1, weekPct: 12 },
  antigravity: { monogram: "A", subtitle: "Google AGY", sessionPct: 6, weekPct: 19 },
  opencode: { monogram: "O", subtitle: "OpenCode + SubQ", sessionPct: 2, weekPct: 8 },
  gemini: { monogram: "G", subtitle: "Gemini CLI", sessionPct: 0, weekPct: 0 },
};

const PROVIDER_ORDER: ProviderId[] = [
  "claude-code",
  "codex",
  "antigravity",
  "opencode",
  "gemini",
];

/**
 * Calm, Zeron-inspired Providers & Multi-Account screen with subtle Matrix telemetry.
 * Technical paths and per-agent flags live cleanly inside the `Agent settings` modal.
 */
export function ProvidersPanel() {
  const [addingFor, setAddingFor] = useState<ProviderId | null>(null);
  const [settingsFor, setSettingsFor] = useState<ProviderId | null>(null);
  const [newLabel, setNewLabel] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [scanPulse, setScanPulse] = useState(0);

  const runtimes = useProvidersStore((s) => s.runtimes);
  const accountsByProvider = useProvidersStore((s) => s.accountsByProvider);
  const scanning = useProvidersStore((s) => s.scanning);
  const lastScannedAt = useProvidersStore((s) => s.lastScannedAt);

  const scanLocalProviders = useProvidersStore((s) => s.scanLocalProviders);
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

  const readyCount = PROVIDER_ORDER.filter((id) => runtimes[id]?.installed).length;
  const activeSettingsRuntime = settingsFor ? runtimes[settingsFor] : null;

  const handleScan = async () => {
    setScanPulse((p) => p + 1);
    const count = await scanLocalProviders();
    showToast(`Detected ${count} installed provider CLIs`);
  };

  const handleCreateAccount = async (providerId: ProviderId) => {
    if (!newLabel.trim() || !newEmail.trim()) return;
    const acc = await addAccount(providerId, newLabel, newEmail);
    setAddingFor(null);
    setNewLabel("");
    setNewEmail("");
    showToast(`Added isolated account "${acc.label}"`);
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-ink">Providers</h1>
        <p className="text-xs text-muted mt-1">
          The coding agents on this PC, and the isolated accounts they sign in with.
        </p>
      </div>

      {/* Fixed-height, non-wrapping Matrix Scanner Bar */}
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
                  : `RUNTIME MATRIX · ${readyCount}/${PROVIDER_ORDER.length} READY`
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

      {/* Calm Zeron-style Stacked Provider Cards */}
      <div className="space-y-3.5">
        {PROVIDER_ORDER.map((id) => {
          const rt = runtimes[id];
          if (!rt) return null;
          const meta = PROVIDER_META[id] ?? {
            monogram: rt.displayName[0] ?? "A",
            subtitle: rt.cliCommand,
            sessionPct: 0,
            weekPct: 0,
          };
          const accounts = accountsByProvider[id] ?? [];
          const cleanVersion = formatCliVersion(rt.version);
          const isAddingHere = addingFor === id;
          const isBusy = Boolean(rt.busyAction);

          return (
            <div
              key={id}
              className="relative overflow-hidden rounded-2xl border border-edge bg-card/75 divide-y divide-edge/65 transition-colors hover:border-edge-strong"
            >
              {isBusy && <AsciiMatrixSurface mode="continuous" opacity={0.14} />}

              {/* Row 1: Provider Emblem + Name + Clean Version | Sliders + Toggle */}
              <div className="relative z-10 flex items-center justify-between gap-3 px-4 py-3.5">
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={cn(
                      "flex items-center justify-center h-8 w-8 rounded-lg border font-mono text-xs font-semibold shrink-0 transition-colors",
                      rt.installed && rt.enabled
                        ? "bg-raised-hover border-edge-strong text-ink"
                        : "bg-shell border-edge text-faint",
                    )}
                  >
                    {meta.monogram}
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
                        onClick={() => setSettingsFor(id)}
                        title={`${rt.displayName} settings`}
                        className="flex items-center justify-center h-7 w-7 rounded-lg text-faint hover:text-ink hover:bg-raised transition-colors cursor-pointer"
                      >
                        <SlidersHorizontal className="h-3.5 w-3.5" />
                      </button>
                      <ToggleSwitch
                        checked={rt.enabled}
                        onChange={() => toggleProviderEnabled(id)}
                        ariaLabel={`Toggle ${rt.displayName}`}
                      />
                    </>
                  ) : (
                    <Button
                      variant="secondary"
                      size="xs"
                      disabled={isBusy}
                      onClick={() => {
                        void installManagedProvider(id)
                          .then(() =>
                            showToast(`Installed ${rt.displayName} in ~/.zetacode/runtimes/${id}`),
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

              {/* Row 2+: Accounts with pure blurred email + subtle Session/Week bars */}
              {rt.installed &&
                accounts.map((acc, idx) => (
                  <div
                    key={acc.id}
                    className="relative z-10 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 px-4 py-3 hover:bg-raised/25 transition-colors"
                  >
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
                        <div className="flex items-center gap-2">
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

                    <div className="flex items-center gap-3 shrink-0 ml-auto">
                      {/* Calm usage bars matching Zeron's rhythm */}
                      <div className="hidden sm:flex flex-col gap-1 w-32 font-mono text-[10px] text-faint">
                        <div className="flex items-center gap-2">
                          <span className="w-11">Session</span>
                          <div className="flex-1 h-1 rounded-full bg-raised overflow-hidden">
                            <div
                              className="h-full rounded-full bg-accent/80"
                              style={{ width: `${idx === 0 ? meta.sessionPct : 0}%` }}
                            />
                          </div>
                          <span className="w-6 text-right tabular-nums">
                            {idx === 0 ? meta.sessionPct : 0}%
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="w-11">Week</span>
                          <div className="flex-1 h-1 rounded-full bg-raised overflow-hidden">
                            <div
                              className="h-full rounded-full bg-accent/65"
                              style={{ width: `${idx === 0 ? meta.weekPct : 2}%` }}
                            />
                          </div>
                          <span className="w-6 text-right tabular-nums">
                            {idx === 0 ? meta.weekPct : 2}%
                          </span>
                        </div>
                      </div>

                      {!acc.isDefault && (
                        <button
                          type="button"
                          onClick={() => setDefaultAccount(id, acc.id)}
                          className="px-2 py-1 rounded-md text-[11px] text-faint hover:text-ink hover:bg-raised transition-colors cursor-pointer"
                        >
                          Use
                        </button>
                      )}
                      {accounts.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeAccount(id, acc.id)}
                          title="Remove account"
                          className="flex items-center justify-center h-6 w-6 rounded-md text-faint hover:text-danger hover:bg-raised transition-colors cursor-pointer"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}

              {/* Bottom Action Row: + Add account (quiet Zeron-style full-width row) */}
              {rt.installed && (
                <div className="relative z-10">
                  {!isAddingHere ? (
                    <button
                      type="button"
                      onClick={() => {
                        setAddingFor(id);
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
                          if (e.key === "Enter") void handleCreateAccount(id);
                          if (e.key === "Escape") setAddingFor(null);
                        }}
                        placeholder="Email (auto-blurred)"
                        className="h-8 text-xs"
                      />
                      <Button
                        variant="ghost"
                        size="xs"
                        onClick={() => setAddingFor(null)}
                        className="shrink-0"
                      >
                        Cancel
                      </Button>
                      <Button
                        variant="primary"
                        size="xs"
                        disabled={!newLabel.trim() || !newEmail.trim()}
                        onClick={() => void handleCreateAccount(id)}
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

      {/* Clean Zeron-style Agent Settings Modal */}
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

              {/* Technical details tucked neatly inside modal */}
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
                    <span className="text-ink/85 truncate max-w-[260px]" title={activeSettingsRuntime.executablePath}>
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
