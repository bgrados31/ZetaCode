import { useEffect, useRef } from "react";
import { Hand, Lock, Send, Sparkles } from "lucide-react";
import { HoverGlideList } from "../../components/ui";
import type { AccessMode, HarnessCapabilities, Thread } from "../../core/contracts/types";
import { useZetaStore } from "../../core/store/useZetaStore";
import { cn } from "../../lib/cn";
import { tx } from "../../lib/i18n";

interface AccessModePopoverProps {
  open: boolean;
  onClose: () => void;
  thread: Thread;
  harness?: HarnessCapabilities;
}

const ACCESS_OPTIONS: {
  id: AccessMode;
  title: string;
  description: string;
  icon: typeof Lock;
}[] = [
  {
    id: "supervised",
    title: "Supervised",
    description: "Ask before commands and file changes.",
    icon: Hand,
  },
  {
    id: "auto-accept-edits",
    title: "Auto-accept edits",
    description: "Apply edits, ask before other actions.",
    icon: Sparkles,
  },
  {
    id: "full-access",
    title: "Full access",
    description: "Run commands and edits without asking.",
    icon: Lock,
  },
];

/**
 * Zeron-style floating Permissions + Plan mode popover above the composer footer.
 */
export function AccessModePopover({
  open,
  onClose,
  thread,
  harness,
}: AccessModePopoverProps) {
  const ref = useRef<HTMLDivElement>(null);
  const setThreadAccessMode = useZetaStore((s) => s.setThreadAccessMode);
  const toggleThreadPlanMode = useZetaStore((s) => s.toggleThreadPlanMode);

  useEffect(() => {
    if (!open) return;
    const onMouseDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("mousedown", onMouseDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  const supported = harness?.accessModes ?? ["supervised", "auto-accept-edits", "full-access"];

  return (
    <div
      ref={ref}
      className="absolute left-0 bottom-full mb-2.5 z-40 w-[300px] sm:w-[320px] rounded-2xl border border-edge-strong bg-overlay backdrop-blur-2xl shadow-2xl overflow-hidden p-1.5"
    >
      <HoverGlideList pillClassName="rounded-xl">
        <div className="space-y-0.5">
          {ACCESS_OPTIONS.map((opt) => {
            const Icon = opt.icon;
            const active = thread.accessMode === opt.id;
            const allowed = supported.includes(opt.id);
            return (
              <button
                key={opt.id}
                type="button"
                data-glide-item
                disabled={!allowed}
                onClick={() => {
                  setThreadAccessMode(thread.id, opt.id);
                  onClose();
                }}
                className={cn(
                  "w-full flex items-start gap-3 px-3 py-2.5 rounded-xl text-left transition-colors cursor-pointer",
                  active
                    ? "bg-raised text-ink"
                    : "text-muted hover:text-ink",
                  !allowed && "opacity-40 pointer-events-none",
                )}
              >
                <Icon className="h-4 w-4 mt-0.5 shrink-0 text-muted" />
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-ink">{opt.title}</div>
                  <div className="text-[11px] text-faint mt-0.5 leading-snug">
                    {opt.description}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </HoverGlideList>

      {/* Plan mode switch row (capability-driven) */}
      {harness?.supportsPlan && (
        <div className="mt-1.5 pt-1.5 border-t border-edge">
          <button
            type="button"
            onClick={() => toggleThreadPlanMode(thread.id)}
            className="w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-left hover:bg-raised/50 transition-colors cursor-pointer"
          >
            <div className="flex items-start gap-3 min-w-0">
              <Send className="h-4 w-4 mt-0.5 shrink-0 text-muted" />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-ink">{tx("Plan mode")}</div>
                <div className="text-[11px] text-faint mt-0.5 leading-snug">
                  {tx("Explore and propose a plan before changing anything.")}
                </div>
              </div>
            </div>

            {/* Pill switch */}
            <span
              className={cn(
                "relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors",
                thread.planMode ? "bg-accent" : "bg-raised-hover border border-edge-strong",
              )}
            >
              <span
                className={cn(
                  "inline-block h-3.5 w-3.5 rounded-full bg-ink transition-transform",
                  thread.planMode ? "translate-x-4.5" : "translate-x-0.5",
                )}
              />
            </span>
          </button>
        </div>
      )}
    </div>
  );
}
