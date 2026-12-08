import { useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { Download, Loader2 } from "lucide-react";
import { useZetaStore } from "../core/store/useZetaStore";
import { cn } from "../lib/cn";
import { tx } from "../lib/i18n";
import { installAppUpdateNative, type AppUpdateProgress } from "../lib/tauri";

function label(p: AppUpdateProgress | null, version: string): string {
  if (!p) return `${tx("Update")} v${version}`;
  if (p.phase === "verifying") return tx("Verifying…");
  if (p.phase === "installing") return tx("Restarting…");
  const pct = p.total > 0 ? Math.min(99, Math.floor((p.downloaded / p.total) * 100)) : 0;
  return `${tx("Downloading")} ${pct}%`;
}

/**
 * Updates ZetaCode in place (download → sha256 check → installer → relaunch), the way Zeron and
 * T3 Code do. Falls back to the release page only where this install can't replace itself.
 */
export function AppUpdateButton({
  version,
  releaseUrl,
  className,
}: {
  version: string;
  releaseUrl: string;
  className?: string;
}) {
  const showToast = useZetaStore((s) => s.showToast);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<AppUpdateProgress | null>(null);

  const run = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await installAppUpdateNative(setProgress);
      // The app exits on its own and the installer relaunches it.
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setProgress(null);
      setBusy(false);
      if (msg.startsWith("UNSUPPORTED:")) {
        showToast(tx("This install can't update itself — opening the download page."));
        void openUrl(msg.slice("UNSUPPORTED:".length) || releaseUrl).catch(() => undefined);
        return;
      }
      showToast(`${tx("Update failed")}: ${msg}`);
    }
  };

  const pct =
    progress?.phase === "downloading" && progress.total > 0
      ? (progress.downloaded / progress.total) * 100
      : progress
        ? 100
        : 0;

  return (
    <button
      type="button"
      disabled={busy}
      onClick={() => void run()}
      className={cn(
        "relative inline-flex items-center gap-1.5 h-7 px-3 overflow-hidden rounded-full bg-ink text-bg text-xs font-medium tabular-nums transition-opacity hover:opacity-90 disabled:cursor-default cursor-pointer shrink-0",
        className,
      )}
    >
      {busy && (
        <span
          aria-hidden
          className="absolute inset-y-0 left-0 bg-accent/35 transition-[width] duration-300"
          style={{ width: `${pct}%` }}
        />
      )}
      {busy ? (
        <Loader2 className="relative h-3 w-3 animate-spin" />
      ) : (
        <Download className="relative h-3 w-3" />
      )}
      <span className="relative">{label(progress, version)}</span>
    </button>
  );
}
