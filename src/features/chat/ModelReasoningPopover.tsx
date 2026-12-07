import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, ChevronRight, Cpu, Sparkles } from "lucide-react";
import type { HarnessCapabilities, Thread } from "../../core/contracts/types";
import { useZetaStore } from "../../core/store/useZetaStore";
import { cn } from "../../lib/cn";
import { AsciiEffortSlider } from "./AsciiEffortSlider";

interface ModelReasoningPopoverProps {
  open: boolean;
  onClose: () => void;
  thread: Thread;
  harnesses: HarnessCapabilities[];
}

export function ModelReasoningPopover({
  open,
  onClose,
  thread,
  harnesses,
}: ModelReasoningPopoverProps) {
  const [modelPickerOpen, setModelPickerOpen] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);

  const switchThreadProvider = useZetaStore((s) => s.switchThreadProvider);
  const setThreadModel = useZetaStore((s) => s.setThreadModel);
  const setThreadReasoning = useZetaStore((s) => s.setThreadReasoning);
  const setInspectorTab = useZetaStore((s) => s.setInspectorTab);
  const setInspectorOpen = useZetaStore((s) => s.setInspectorOpen);

  useEffect(() => {
    if (!open) {
      setModelPickerOpen(false);
      return;
    }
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
  }, [open, onClose]);

  if (!open) return null;

  const activeHarness =
    harnesses.find((h) => h.id === thread.activeProvider) ?? harnesses[0];
  const activeModelObj = activeHarness?.models.find((m) => m.id === thread.activeModel);
  const contextPct = Math.min(
    100,
    Math.round((thread.contextUsage.usedTokens / thread.contextUsage.maxTokens) * 100),
  );

  return (
    <div
      ref={panelRef}
      className="absolute right-0 bottom-full mb-2 z-40 w-[288px] rounded-xl border border-edge-strong bg-overlay backdrop-blur-2xl shadow-2xl overflow-hidden"
    >
      {/* Compact Zeron-style model header */}
      <button
        type="button"
        onClick={() => setModelPickerOpen((v) => !v)}
        className="w-full flex items-center justify-between gap-2 px-3.5 h-10 border-b border-edge hover:bg-raised transition-colors cursor-pointer"
      >
        <span className="flex items-center gap-2 min-w-0">
          <Sparkles className="h-3.5 w-3.5 text-accent shrink-0" />
          <span className="text-[13px] font-medium text-ink truncate">
            {activeModelObj?.label ?? thread.activeModel}
          </span>
        </span>
        <ChevronDown
          className={cn(
            "h-3.5 w-3.5 text-faint transition-transform shrink-0",
            modelPickerOpen && "rotate-180",
          )}
        />
      </button>

      {/* Inline Provider & Model switcher */}
      {modelPickerOpen && (
        <div className="max-h-52 overflow-y-auto border-b border-edge bg-bg/50 p-1.5 space-y-1.5">
          {harnesses.map((h) => (
            <div key={h.id} className="space-y-0.5">
              <div className="flex items-center gap-1.5 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-faint">
                <Cpu className="h-3 w-3" />
                <span>{h.displayName}</span>
              </div>
              {h.models.map((m) => {
                const selected =
                  thread.activeProvider === h.id && thread.activeModel === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      if (thread.activeProvider !== h.id) {
                        void switchThreadProvider(thread.id, h.id);
                      }
                      setThreadModel(thread.id, m.id);
                      setModelPickerOpen(false);
                    }}
                    className={cn(
                      "w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-xs transition-colors cursor-pointer",
                      selected
                        ? "bg-raised text-ink font-medium"
                        : "text-muted hover:text-ink hover:bg-raised/60",
                    )}
                  >
                    <span className="truncate">{m.label}</span>
                    {selected && <Check className="h-3.5 w-3.5 text-accent shrink-0" />}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      )}

      {/* Session / Context row */}
      <button
        type="button"
        onClick={() => {
          setInspectorTab("context");
          setInspectorOpen(true);
          onClose();
        }}
        className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 hover:bg-raised/60 transition-colors cursor-pointer text-[13px]"
      >
        <span className="text-ink">Context</span>
        <span className="flex items-center gap-1.5 text-xs text-muted font-mono">
          <span>{contextPct}%</span>
          <ChevronRight className="h-3.5 w-3.5 text-faint" />
        </span>
      </button>

      {/* Reasoning ASCII Effort Slider */}
      <div className="px-3.5 pt-1 pb-3.5">
        <AsciiEffortSlider
          levels={activeHarness?.reasoningLevels ?? ["low", "medium", "high", "max"]}
          value={thread.reasoningLevel}
          onChange={(lvl) => setThreadReasoning(thread.id, lvl)}
        />
      </div>
    </div>
  );
}
