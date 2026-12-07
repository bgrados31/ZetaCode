import { useState } from "react";
import {
  ArrowUpCircle,
  Check,
  Download,
  Plus,
  RefreshCw,
  Terminal,
  Trash2,
} from "lucide-react";
import {
  AsciiMatrixSurface,
  AsciiSignalBar,
  Badge,
  Button,
  DecodeText,
  Input,
} from "../../components/ui";
import type { ProviderId } from "../../core/contracts/types";
import { useProvidersStore } from "../../core/store/useProvidersStore";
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
        "font-mono text-[11px] text-muted hover:text-ink transition-all duration-200 cursor-pointer select-none px-1 rounded",
        revealed ? "blur-0 text-ink/90" : "blur-[4px] hover:blur-[2.5px]",
      )}
    >
      {email}
    </button>
  );
}

const PROVIDER_ORDER: ProviderId[] = [
  "claude-code",
  "codex",
  "antigravity",
  "opencode",
  "gemini",
];

/**
 * Providers, Runtime Detection & Multi-Account Isolation panel.
 * Prefers existing system CLIs, offers clean isolated `~/.zetacode/runtimes/` installs,
 * and isolates concurrent accounts per thread via env-scoped profile directories.
 */
export function ProvidersPanel() {
  const [addingFor, setAddingFor] = useState<ProviderId | null>(null);
  const [newLabel, setNewLabel] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [scanPulse, setScanPulse] = useState(0);

  const runtimes = useProvidersStore((s) => s.runtimes);
  const accountsByProvider = useProvidersStore((s) => s.accountsByProvider);
  const scanning = useProvidersStore((s) => s.scanning);
  const lastScannedAt = useProvidersStore((s) => s.lastScannedAt);

  const scanLocalProviders = useProvidersStore((s) => s.scanLocalProviders);
  const installManagedProvider = useProvidersStore((s) => s.installManagedProvider);
  const updateProvider = useProvidersStore((s) => s.updateProvider);
  const uninstallManagedProvider = useProvidersStore((s) => s.uninstallManagedProvider);
  const addAccount = useProvidersStore((s) => s.addAccount);
  const removeAccount = useProvidersStore((s) => s.removeAccount);
  const setDefaultAccount = useProvidersStore((s) => s.setDefaultAccount);

  const handoffTokenBudget = useSettingsStore((s) => s.handoffTokenBudget);
  const setHandoffTokenBudget = useSettingsStore((s) => s.setHandoffTokenBudget);
  const showToast = useZetaStore((s) => s.showToast);

  const installedCount = PROVIDER_ORDER.filter((id) => runtimes[id]?.installed).length;

  const handleScan = async () => {
    setScanPulse((p) => p + 1);
    const count = await scanLocalProviders();
    showToast(`Detected ${count} installed provider CLIs on this PC`);
  };

  const handleCreateAccount = async (providerId: ProviderId) => {
    if (!newLabel.trim() || !newEmail.trim()) return;
    const acc = await addAccount(providerId, newLabel, newEmail);
    setAddingFor(null);
    setNewLabel("");
    setNewEmail("");
    showToast(`Created isolated profile "${acc.label}"`);
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-ink">Providers &amp; Multi-Account</h1>
        <p className="text-xs text-muted mt-1">
          Auto-detects your existing System CLIs first, installs missing ones cleanly inside{" "}
          <span className="font-mono text-ink/85">~/.zetacode/runtimes/</span>, and isolates multiple accounts per thread.
        </p>
      </div>

      {/* Living Matrix Scanner Header */}
      <div className="relative overflow-hidden rounded-2xl border border-edge-strong bg-terminal p-4">
        <AsciiMatrixSurface mode="continuous" opacity={0.18} />
        {scanPulse > 0 && (
          <AsciiMatrixSurface
            key={`scan-${scanPulse}`}
            mode="reveal"
            revealDurationMs={950}
            opacity={0.32}
          />
        )}
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              {scanning ? (
                <AsciiSignalBar width={26} height={8} tone="accent" />
              ) : (
                <span className="h-1.5 w-1.5 rounded-full bg-accent" />
              )}
              <span className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-ink/90">
                <DecodeText
                  text={
                    scanning
                      ? "SCANNING SYSTEM PATH & RUNTIMES"
                      : `RUNTIME MATRIX // ${installedCount}/${PROVIDER_ORDER.length} READY`
                  }
                  durationMs={340}
                />
              </span>
            </div>
            <p className="text-[11.5px] text-faint">
              Click any blurred email below to reveal it. Multiple accounts run concurrently via isolated config dirs.
              {lastScannedAt && (
                <span className="font-mono ml-1.5 text-muted">· Scanned {lastScannedAt}</span>
              )}
            </p>
          </div>

          <Button
            variant="secondary"
            size="sm"
            disabled={scanning}
            onClick={() => void handleScan()}
          >
            <RefreshCw className={cn("h-3.5 w-3.5", scanning && "animate-spin text-accent")} />
            <span>{scanning ? "Scanning…" : "Scan PC"}</span>
          </Button>
        </div>
      </div>

      {/* Provider Cards */}
      <div className="space-y-3">
        {PROVIDER_ORDER.map((id) => {
          const rt = runtimes[id];
          if (!rt) return null;
          const accounts = accountsByProvider[id] ?? [];
          const hasUpdate =
            rt.installed &&
            rt.version &&
            rt.version !== "managed" &&
            rt.version !== rt.latestVersion;
          const isBusy = Boolean(rt.busyAction);
          const isAddingHere = addingFor === id;

          return (
            <div
              key={id}
              className="relative overflow-hidden rounded-2xl border border-edge bg-card/75 transition-colors hover:border-edge-strong"
            >
              {isBusy && <AsciiMatrixSurface mode="continuous" opacity={0.14} />}

              {/* Provider Header Row */}
              <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={cn(
                        "h-2 w-2 rounded-full shrink-0",
                        rt.installed ? "bg-success" : "bg-faint/40",
                      )}
                    />
                    <span className="text-sm font-semibold text-ink">
                      {rt.displayName}
                    </span>

                    {rt.source === "system" && (
                      <Badge variant="muted">System PATH</Badge>
                    )}
                    {rt.source === "managed" && (
                      <Badge variant="accent">Managed</Badge>
                    )}
                    {rt.source === "none" && (
                      <Badge variant="muted">Not installed</Badge>
                    )}

                    {rt.version && (
                      <span className="font-mono text-[11px] text-faint">
                        v{rt.version}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 font-mono text-[10.5px] text-faint">
                    <span className="inline-flex items-center gap-1">
                      <Terminal className="h-3 w-3 opacity-70" />
                      {rt.cliCommand}
                    </span>
                    <span className="opacity-40">·</span>
                    <span>{rt.envIsolationVar}</span>
                    {rt.executablePath && (
                      <>
                        <span className="opacity-40">·</span>
                        <span className="truncate max-w-[260px]" title={rt.executablePath}>
                          {rt.executablePath}
                        </span>
                      </>
                    )}
                  </div>
                </div>

                {/* Lifecycle Actions */}
                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  {!rt.installed ? (
                    <Button
                      variant="primary"
                      size="xs"
                      disabled={isBusy}
                      onClick={() => {
                        void installManagedProvider(id).then(() =>
                          showToast(`Installed ${rt.displayName} cleanly in ~/.zetacode/runtimes/${id}`),
                        );
                      }}
                    >
                      <Download className="h-3 w-3" />
                      <span>
                        {rt.busyAction === "installing" ? "Installing…" : "Install (Managed)"}
                      </span>
                    </Button>
                  ) : (
                    <>
                      {hasUpdate && (
                        <Button
                          variant="secondary"
                          size="xs"
                          disabled={isBusy}
                          onClick={() => {
                            void updateProvider(id).then(() =>
                              showToast(`Updated ${rt.displayName} to v${rt.latestVersion}`),
                            );
                          }}
                        >
                          <ArrowUpCircle className="h-3 w-3 text-accent" />
                          <span>
                            {rt.busyAction === "updating"
                              ? "Updating…"
                              : `Update v${rt.latestVersion}`}
                          </span>
                        </Button>
                      )}

                      <Button
                        variant="secondary"
                        size="xs"
                        onClick={() => {
                          setAddingFor(isAddingHere ? null : id);
                          setNewLabel("");
                          setNewEmail("");
                        }}
                      >
                        <Plus className="h-3 w-3" />
                        <span>Add Account</span>
                      </Button>

                      {rt.source === "managed" && (
                        <Button
                          variant="ghost"
                          size="xs"
                          disabled={isBusy}
                          title="Cleanly remove managed runtime folder"
                          onClick={() => {
                            void uninstallManagedProvider(id).then(() =>
                              showToast(`Removed managed ${rt.displayName} runtime`),
                            );
                          }}
                        >
                          <Trash2 className="h-3 w-3 text-faint hover:text-danger" />
                        </Button>
                      )}
                    </>
                  )}
                </div>
              </div>

              {/* Multi-Account Profiles List */}
              {rt.installed && (accounts.length > 0 || isAddingHere) && (
                <div className="relative z-10 border-t border-edge/80 bg-shell/40 px-4 py-2.5 space-y-1.5">
                  {accounts.map((acc) => (
                    <div
                      key={acc.id}
                      className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-card/65 border border-edge/70 text-xs"
                    >
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <span className="font-medium text-ink">{acc.label}</span>
                        <BlurredEmail email={acc.email} />
                        {acc.envHint && (
                          <span className="hidden sm:inline font-mono text-[10px] text-faint/80">
                            · {acc.envHint}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {acc.isDefault ? (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-accent-soft text-accent font-mono text-[10px]">
                            <Check className="h-2.5 w-2.5" />
                            Default
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setDefaultAccount(id, acc.id)}
                            className="px-1.5 py-0.5 rounded text-[10.5px] text-faint hover:text-ink hover:bg-raised transition-colors cursor-pointer"
                          >
                            Set default
                          </button>
                        )}
                        {accounts.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeAccount(id, acc.id)}
                            title="Remove account profile"
                            className="flex items-center justify-center h-5 w-5 rounded text-faint hover:text-danger hover:bg-raised transition-colors cursor-pointer"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}

                  {/* Inline Add Account Form */}
                  {isAddingHere && (
                    <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 pt-1.5">
                      <Input
                        autoFocus
                        value={newLabel}
                        onChange={(e) => setNewLabel(e.target.value)}
                        placeholder="Profile label (e.g. Work, Alt #2)"
                        className="h-8 text-xs"
                      />
                      <Input
                        value={newEmail}
                        onChange={(e) => setNewEmail(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") void handleCreateAccount(id);
                          if (e.key === "Escape") setAddingFor(null);
                        }}
                        placeholder="Account email (auto-blurred)"
                        className="h-8 text-xs"
                      />
                      <Button
                        variant="primary"
                        size="xs"
                        disabled={!newLabel.trim() || !newEmail.trim()}
                        onClick={() => void handleCreateAccount(id)}
                        className="shrink-0"
                      >
                        Create Profile
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Compact Handoff Token Budget */}
      <div className="rounded-2xl border border-edge bg-card/60 p-4 space-y-2.5">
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
        <p className="text-[11px] text-faint">
          When switching providers or accounts inside the same thread, ZetaCode transfers only this structured state + delta instead of re-sending full 100k+ logs.
        </p>
      </div>
    </div>
  );
}
