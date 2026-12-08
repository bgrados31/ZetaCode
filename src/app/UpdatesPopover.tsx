import { useCallback, useEffect, useRef, useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { Check, Download, ExternalLink, RefreshCw } from "lucide-react";
import { ProviderBrandIcon, ZetaLogo } from "../components/ui";
import { useZetaStore } from "../core/store/useZetaStore";
import { cn } from "../lib/cn";
import { tx, useT } from "../lib/i18n";
import {
  checkAppUpdateNative,
  checkProviderUpdatesNative,
  isTauriRuntime,
  updateProviderCliNative,
  type AppUpdateInfo,
  type ProviderUpdateInfo,
} from "../lib/tauri";

export function UpdatesPopover() {
  const t = useT();
  const showToast = useZetaStore((s) => s.showToast);
  const [open, setOpen] = useState(false);
  const [checking, setChecking] = useState(false);
  const [appUpdate, setAppUpdate] = useState<AppUpdateInfo | null>(null);
  const [providerUpdates, setProviderUpdates] = useState<ProviderUpdateInfo[]>([]);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const runCheck = useCallback(async () => {
    setChecking(true);
    try {
      const [appRes, provRes] = await Promise.all([
        checkAppUpdateNative().catch(() => null),
        checkProviderUpdatesNative().catch(() => []),
      ]);
      if (appRes) setAppUpdate(appRes);
      setProviderUpdates(provRes);
    } finally {
      setChecking(false);
    }
  }, []);

  // Background check 4s after startup (keeps startup instant), then every 6 hours.
  useEffect(() => {
    if (!isTauriRuntime()) return;
    const timer = window.setTimeout(() => {
      void runCheck();
    }, 4000);
    const interval = window.setInterval(() => void runCheck(), 6 * 60 * 60 * 1000);
    return () => {
      window.clearTimeout(timer);
      window.clearInterval(interval);
    };
  }, [runCheck]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener("mousedown", onDown);
    return () => window.removeEventListener("mousedown", onDown);
  }, [open]);

  const outdatedProviders = providerUpdates.filter((p) => p.updateAvailable);
  const totalUpdates =
    (appUpdate?.updateAvailable ? 1 : 0) + outdatedProviders.length;

  const handleOpenRelease = async (url: string) => {
    try {
      if (isTauriRuntime()) {
        await openUrl(url);
        return;
      }
    } catch {
      // fallback
    }
    window.open(url, "_blank", "noopener,noreferrer");
  };

  const handleUpdateProvider = async (prov: ProviderUpdateInfo) => {
    if (updatingId) return;
    setUpdatingId(prov.id);
    try {
      const msg = await updateProviderCliNative(prov.id);
      showToast(msg ?? `Updated ${prov.displayName} to v${prov.latestVersion}`);
      await runCheck();
    } catch (err) {
      showToast(
        `Update failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    } finally {
      setUpdatingId(null);
    }
  };

  // The titlebar only shows this when ZetaCode or a provider CLI has an update; manual checks
  // live in Settings → About.
  if (totalUpdates === 0) return null;

  return (
    <div ref={containerRef} className="relative flex items-center">
      <button
        type="button"
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next && !appUpdate && !checking) {
            void runCheck();
          }
        }}
        title={
          totalUpdates > 0
            ? `${totalUpdates} update${totalUpdates === 1 ? "" : "s"} available`
            : "Check app & provider updates"
        }
        className={cn(
          "flex items-center gap-1.5 h-7 rounded-full border transition-all cursor-pointer",
          totalUpdates > 0
            ? "pl-1.5 pr-2 bg-accent/14 border-accent/40 text-accent hover:bg-accent/20"
            : "w-7 justify-center border-transparent text-muted hover:text-ink hover:bg-raised",
        )}
      >
        {totalUpdates > 0 && (
          <span className="flex items-center justify-center h-4.5 min-w-4.5 px-1 rounded-full bg-accent text-accent-ink font-mono text-[10px] font-bold leading-none">
            {totalUpdates}
          </span>
        )}
        <Download className="h-3.5 w-3.5 shrink-0" />
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-2 z-50 w-[320px] max-w-[92vw] rounded-2xl border border-edge-strong bg-overlay/95 backdrop-blur-2xl shadow-2xl overflow-hidden animate-[deckReveal_160ms_cubic-bezier(0.22,1,0.36,1)_both]">
          {/* Header */}
          <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-edge/70">
            <span className="text-xs font-semibold text-ink">
              {t("updates.title")} {totalUpdates > 0 ? `(${totalUpdates})` : ""}
            </span>
            <button
              type="button"
              disabled={checking}
              onClick={() => void runCheck()}
              title={tx("Re-check app & CLI providers")}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] text-muted hover:text-ink hover:bg-raised transition-colors cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={cn("h-3 w-3", checking && "animate-spin")} />
              <span>{checking ? t("updates.checking") : t("updates.check")}</span>
            </button>
          </div>

          <div className="p-2.5 space-y-2 max-h-[360px] overflow-y-auto">
            {/* ZetaCode App Row */}
            <div className="flex items-center justify-between gap-2.5 p-2.5 rounded-xl border border-edge bg-card/75">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="flex items-center justify-center h-8 w-8 rounded-xl bg-accent-soft border border-accent/35 text-accent shrink-0">
                  <ZetaLogo size={16} />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-ink">{tx("ZetaCode")}</div>
                  <div className="text-[11px] text-faint truncate">
                    {appUpdate?.updateAvailable
                      ? `v${appUpdate.latestVersion} ${t("updates.isReady")}`
                      : `v${appUpdate?.currentVersion ?? __APP_VERSION__} · ${t("updates.upToDate")}`}
                  </div>
                </div>
              </div>

              {appUpdate?.updateAvailable ? (
                <button
                  type="button"
                  onClick={() => void handleOpenRelease(appUpdate.releaseUrl)}
                  className="inline-flex items-center gap-1 h-7 px-3 rounded-full bg-ink text-bg text-xs font-medium hover:opacity-90 transition-opacity cursor-pointer shrink-0"
                >
                  <span>{t("updates.update")}</span>
                  <ExternalLink className="h-3 w-3" />
                </button>
              ) : (
                <span className="inline-flex items-center gap-1 text-[11px] text-success shrink-0 pr-1">
                  <Check className="h-3.5 w-3.5" />
                </span>
              )}
            </div>

            {/* Installed Provider CLIs */}
            {providerUpdates.length > 0 && (
              <div className="space-y-1.5 pt-1">
                <div className="px-1 text-[10px] font-mono uppercase tracking-wider text-faint">
                  {t("updates.installedProviders")}
                </div>
                {providerUpdates.map((prov) => {
                  const busy = updatingId === prov.id;
                  return (
                    <div
                      key={prov.id}
                      className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl border border-edge/70 bg-shell/60"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <ProviderBrandIcon
                          providerId={prov.id}
                          size={16}
                          className="shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-ink truncate">
                            {prov.displayName}
                          </div>
                          <div className="font-mono text-[10.5px] text-faint truncate">
                            {prov.updateAvailable
                              ? `${prov.currentVersion} → ${prov.latestVersion}`
                              : `v${prov.currentVersion} · latest`}
                          </div>
                        </div>
                      </div>

                      {prov.updateAvailable ? (
                        <button
                          type="button"
                          disabled={Boolean(updatingId)}
                          onClick={() => void handleUpdateProvider(prov)}
                          className="h-6 px-2.5 rounded-full bg-accent text-accent-ink text-[11px] font-medium hover:opacity-90 disabled:opacity-45 transition-opacity cursor-pointer shrink-0"
                        >
                          {busy ? t("updates.updating") : t("updates.update")}
                        </button>
                      ) : (
                        <Check className="h-3.5 w-3.5 text-success/80 shrink-0" />
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {!checking && providerUpdates.length === 0 && isTauriRuntime() && (
              <div className="px-2 py-1 text-[11px] text-faint text-center">
                {tx("Click Check to scan installed provider CLIs.")}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
