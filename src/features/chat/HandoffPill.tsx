import { ArrowRight, ArrowRightLeft, Layers } from "lucide-react";
import { AsciiMatrixSurface, DecodeText } from "../../components/ui";
import { useZetaStore } from "../../core/store/useZetaStore";
import { tx } from "../../lib/i18n";

interface HandoffPillProps {
  fromProvider: string;
  toProvider: string;
  mode: "compact" | "delta";
  tokensSent: number;
}

/**
 * Calm 60fps Matrix Context Bridge rendered whenever a thread switches providers.
 * Uses a continuous subtle Matrix background texture inside the capsule so the
 * provider transition reads cleanly with zero inline clutter.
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
    harnesses.find((h) => h.id === fromProvider)?.shortName ?? fromProvider;
  const toName =
    harnesses.find((h) => h.id === toProvider)?.shortName ?? toProvider;

  const formattedTokens =
    tokensSent >= 1000 ? `${(tokensSent / 1000).toFixed(1)}k` : `${tokensSent}`;
  const modeLabel = mode === "delta" ? "DELTA RESUME" : "COMPACT STATE";

  return (
    <div className="flex items-center gap-3 my-3 animate-[deckReveal_360ms_cubic-bezier(0.22,1,0.36,1)_both]">
      <span className="flex-1 h-px bg-gradient-to-r from-transparent via-edge to-edge-strong/80" />

      <button
        type="button"
        onClick={() => {
          setInspectorOpen(true);
          setInspectorTab("context");
        }}
        title={tx("Click to inspect Compact Context State in side panel")}
        className="group relative overflow-hidden inline-flex flex-wrap items-center justify-center gap-2.5 px-4 py-1.5 rounded-full border border-edge-strong hover:border-accent/45 bg-terminal transition-colors duration-200 text-xs text-muted cursor-pointer shadow-sm"
      >
        {/* Crisp 60fps continuous Matrix background matching ApprovalCard's header strip */}
        <AsciiMatrixSurface mode="continuous" opacity={0.24} />

        <span className="relative z-10 inline-flex items-center gap-1.5">
          <ArrowRightLeft className="h-3 w-3 text-accent shrink-0" />
          <span className="font-medium text-ink/90">{fromName}</span>
          <ArrowRight className="h-3 w-3 text-faint group-hover:text-accent group-hover:translate-x-0.5 transition-all shrink-0" />
          <span className="font-semibold text-ink">{toName}</span>
        </span>

        <span className="relative z-10 inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-edge bg-card/85 font-mono text-[10px] tracking-[0.08em] text-ink/90">
          <Layers className="h-2.5 w-2.5 text-accent" />
          <DecodeText text={modeLabel} durationMs={460} />
        </span>

        <span className="relative z-10 font-mono text-[11px] text-muted group-hover:text-ink transition-colors tabular-nums">
          <DecodeText text={`${formattedTokens} tok`} durationMs={520} />
        </span>
      </button>

      <span className="flex-1 h-px bg-gradient-to-l from-transparent via-edge to-edge-strong/80" />
    </div>
  );
}
