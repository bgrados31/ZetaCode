import { ArrowRight, CheckCircle2, Clock, Cpu, RefreshCw } from "lucide-react";
import { AsciiMatrixSurface, DecodeText, HoverGlideList } from "../../components/ui";
import { useZetaStore } from "../../core/store/useZetaStore";
import { tx } from "../../lib/i18n";

interface RateLimitHandoffCardProps {
  threadId: string;
  blockId: string;
  provider: string;
  model: string;
  resetLabel: string;
  resolved?: boolean;
  resumedWith?: string;
}

/**
 * Monochrome + single-accent Matrix card shown when a provider hits its usage limit.
 * Offers 1-click seamless continuation on another connected provider using Compact Context State.
 */
export function RateLimitHandoffCard({
  threadId,
  blockId,
  provider,
  model,
  resetLabel,
  resolved,
  resumedWith,
}: RateLimitHandoffCardProps) {
  const harnesses = useZetaStore((s) => s.harnesses);
  const thread = useZetaStore((s) => s.threads[threadId]);
  const resumeWithProviderAfterLimit = useZetaStore((s) => s.resumeWithProviderAfterLimit);

  const currentHarness = harnesses.find((h) => h.id === provider);
  const alternatives = harnesses.filter((h) => h.id !== provider && h.connected);
  const compactTokens = thread?.compactState.estimatedTokens ?? 1840;

  if (resolved) {
    const resumedName =
      harnesses.find((h) => h.id === resumedWith)?.displayName ?? resumedWith;
    return (
      <div className="flex items-center gap-2 px-3 py-2 rounded-xl border border-edge bg-shell/80 text-xs text-muted">
        <CheckCircle2 className="h-3.5 w-3.5 text-muted shrink-0" />
        <span className="truncate">
          {currentHarness?.displayName ?? provider} limit reached · resumed with{" "}
          <span className="text-ink font-medium">{resumedName}</span>
        </span>
      </div>
    );
  }

  return (
    <div className="relative rounded-2xl border border-edge-strong bg-card/95 overflow-hidden shadow-lg">
      <AsciiMatrixSurface mode="reveal" revealDurationMs={1100} opacity={0.22} />

      {/* Matrix Header */}
      <div className="relative flex items-center justify-between gap-2 h-8 px-3.5 bg-terminal border-b border-edge overflow-hidden">
        <AsciiMatrixSurface mode="continuous" opacity={0.2} />
        <div className="relative z-10 flex items-center gap-2 min-w-0">
          <span className="h-1.5 w-1.5 rounded-full bg-accent shrink-0" />
          <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink/85 truncate">
            <DecodeText text="SIGNAL // USAGE LIMIT REACHED" durationMs={380} />
          </span>
        </div>
        <span className="relative z-10 inline-flex items-center gap-1 font-mono text-[10px] text-faint shrink-0">
          <Clock className="h-3 w-3" />
          <span>{resetLabel}</span>
        </span>
      </div>

      {/* Body */}
      <div className="relative z-10 p-4 space-y-3.5">
        <div className="space-y-1">
          <h4 className="text-[14px] font-semibold text-ink">
            {currentHarness?.displayName ?? provider} ({model}) reached its usage limit
          </h4>
          <p className="text-xs text-muted leading-relaxed">
            {tx("Your work is safely checkpointed. Hand off the compact context state (")}
            <span className="font-mono text-ink/90">
              ~{(compactTokens / 1000).toFixed(1)}k tokens
            </span>
            ) to another provider and resume right where you left off.
          </p>
        </div>

        <HoverGlideList pillClassName="rounded-xl">
          <div className="space-y-1">
            {alternatives.map((alt) => (
              <button
                key={alt.id}
                type="button"
                data-glide-item
                onClick={() =>
                  void resumeWithProviderAfterLimit(threadId, blockId, alt.id)
                }
                className="group w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl border border-edge/80 hover:border-edge-strong text-left transition-colors duration-150 cursor-pointer"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Cpu className="h-4 w-4 text-muted group-hover:text-accent transition-colors shrink-0" />
                  <div className="min-w-0">
                    <div className="text-[13px] font-medium text-ink">
                      Resume with {alt.displayName}
                    </div>
                    <div className="font-mono text-[11px] text-faint truncate">
                      {alt.defaultModel} · compact handoff
                    </div>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 text-xs text-muted group-hover:text-ink shrink-0">
                  <RefreshCw className="h-3 w-3" />
                  <ArrowRight className="h-3.5 w-3.5 group-hover:translate-x-0.5 transition-transform" />
                </span>
              </button>
            ))}
          </div>
        </HoverGlideList>
      </div>
    </div>
  );
}
