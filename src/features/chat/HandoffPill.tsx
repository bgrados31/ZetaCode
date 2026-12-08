import { ArrowRight } from "lucide-react";
import { ProviderBrandIcon } from "../../components/ui";
import type { ProviderId } from "../../core/contracts/types";
import { useZetaStore } from "../../core/store/useZetaStore";
import { tx } from "../../lib/i18n";

interface HandoffPillProps {
  fromProvider: string;
  toProvider: string;
  mode: "compact" | "delta";
  tokensSent: number;
}

/**
 * Clean right-aligned provider transition indicator (e.g. `Claude Code → Antigravity`)
 * placed directly above the user prompt that triggered the handoff.
 */
export function HandoffPill({
  fromProvider,
  toProvider,
  mode,
  tokensSent,
}: HandoffPillProps) {
  const harnesses = useZetaStore((s) => s.harnesses);
  const setInspectorOpen = useZetaStore((s) => s.setInspectorOpen);
  const setInspectorTab = useZetaStore((s) => s.setInspectorTab);

  const fromName =
    harnesses.find((h) => h.id === fromProvider)?.displayName ?? fromProvider;
  const toName =
    harnesses.find((h) => h.id === toProvider)?.displayName ?? toProvider;

  const formattedTokens =
    tokensSent >= 1000 ? `${(tokensSent / 1000).toFixed(1)}k` : `${tokensSent}`;
  const modeLabel = mode === "delta" ? "Delta resume" : "Compact state";

  return (
    <div className="flex justify-end -mb-4 animate-[deckReveal_220ms_cubic-bezier(0.22,1,0.36,1)_both]">
      <button
        type="button"
        onClick={() => {
          setInspectorOpen(true);
          setInspectorTab("context");
        }}
        title={`${modeLabel} (${formattedTokens} tok) — ${tx("Click to inspect Compact Context State in side panel")}`}
        className="group inline-flex items-center gap-1.5 px-2 py-1 rounded-lg text-[12px] text-muted hover:text-ink hover:bg-raised/70 transition-colors cursor-pointer"
      >
        <ProviderBrandIcon providerId={fromProvider as ProviderId} bare size={14} active />
        <span className="font-medium text-ink/85">{fromName}</span>
        <ArrowRight className="h-3 w-3 text-faint group-hover:text-accent transition-colors shrink-0" />
        <ProviderBrandIcon providerId={toProvider as ProviderId} bare size={14} active />
        <span className="font-medium text-ink">{toName}</span>
      </button>
    </div>
  );
}
