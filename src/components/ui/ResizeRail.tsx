import type { PointerEvent } from "react";
import { cn } from "../../lib/cn";

interface ResizeRailProps {
  /** Which side of the gutter the resizable panel sits on. */
  edge: "after-left-panel" | "before-right-panel";
  dragging: boolean;
  ariaLabel: string;
  onPointerDown: (e: PointerEvent<HTMLDivElement>) => void;
  onDoubleClick?: () => void;
}

/**
 * Invisible drag handle in the gutter between two panes. On hover/drag it lights up the
 * resizable panel's own edge, curving around its rounded corners (`rounded-xl`, matching
 * `.zc-pane`) instead of drawing a separate straight bar beside it.
 */
export function ResizeRail({ edge, dragging, ariaLabel, onPointerDown, onDoubleClick }: ResizeRailProps) {
  const left = edge === "after-left-panel";
  return (
    <div
      className={cn(
        "hidden lg:block relative w-0 shrink-0 z-20",
        left ? "-ml-0.5 mr-0.5" : "ml-0.5 -mr-0.5",
      )}
    >
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={ariaLabel}
        title={ariaLabel}
        onPointerDown={onPointerDown}
        onDoubleClick={onDoubleClick}
        className="peer absolute inset-y-0 -left-1.5 w-3 cursor-col-resize touch-none"
      />
      <span
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute inset-y-0 w-4 border-accent",
          left ? "right-[1px] rounded-r-xl border-r-2" : "left-[1px] rounded-l-xl border-l-2",
          "transition-opacity duration-200 ease-out",
          dragging
            ? "opacity-100 drop-shadow-[0_0_6px_var(--color-accent)]"
            : "opacity-0 peer-hover:opacity-80 peer-hover:delay-150",
        )}
      />
    </div>
  );
}
