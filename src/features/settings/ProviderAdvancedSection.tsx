import { Minus, Plus } from "lucide-react";
import { useSettingsStore } from "../../core/store/useSettingsStore";
import { tx } from "../../lib/i18n";

const STEP = 60;

/** Advanced provider settings: how often ZetaCode re-checks installed agents in the background. */
export function ProviderAdvancedSection() {
  const seconds = useSettingsStore((s) => s.providerHealthIntervalSec);
  const setSeconds = useSettingsStore((s) => s.setProviderHealthIntervalSec);

  return (
    <div className="space-y-2">
      <div className="px-1 text-[11px] font-medium text-faint">{tx("Advanced")}</div>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-edge/80 bg-card/65 px-4 py-3.5">
        <div className="min-w-0">
          <div className="text-xs font-medium text-ink">{tx("Health check interval")}</div>
          <div className="text-[11px] text-faint mt-0.5">
            {tx("Refresh provider status, versions and ACP agents in the background. Set to 0 to disable.")}
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <div className="flex items-center h-8 rounded-lg border border-edge bg-shell/70">
            <button
              type="button"
              onClick={() => setSeconds(seconds - STEP)}
              aria-label={tx("Decrease")}
              className="flex items-center justify-center h-full w-8 text-muted hover:text-ink cursor-pointer"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <input
              inputMode="numeric"
              value={seconds}
              onChange={(e) => setSeconds(Number(e.target.value.replace(/\D/g, "")) || 0)}
              className="w-14 h-full bg-transparent text-center font-mono text-xs text-ink tabular-nums focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setSeconds(seconds + STEP)}
              aria-label={tx("Increase")}
              className="flex items-center justify-center h-full w-8 text-muted hover:text-ink cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>
          <span className="text-[11px] text-faint">{tx("seconds")}</span>
        </div>
      </div>
    </div>
  );
}
