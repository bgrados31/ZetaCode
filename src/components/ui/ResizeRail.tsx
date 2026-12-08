import type { PointerEvent } from "react";
import { cn } from "../../lib/cn";

interface ResizeRailProps {
  /** Which panel edge the rail belongs to; positions it in the gap beside that panel. */
  edge: "after-left-panel" | "before-right-panel";
  dragging: boolean;
  ariaLabel: string;
  onPointerDown: (e: PointerEvent<HTMLDivElement>) => void;
  onDoubleClick: () => void;
}

/**
 * Zero-width flex item that sits in the 4px gap between two panes, so the hover rail is never
 * clipped by the panels' `overflow-hidden` rounded cards. A 12px invisible hit area shows a
 * 2px accent rail that grows in after a short hover delay (no flicker when just passing by),
 * and stays solid while dragging.
 */
export function ResizeRail({ edge, dragging, ariaLabel, onPointerDown, onDoubleClick }: ResizeRailProps) {
  return (
    <div
      className={cn(
        "hidden lg:block relative w-0 shrink-0 z-20",
        edge === "after-left-panel" ? "-ml-0.5 mr-0.5" : "ml-0.5 -mr-0.5",
      )}
    >
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={ariaLabel}
        title={ariaLabel}
        onPointerDown={onPointerDown}
        onDoubleClick={onDoubleClick}
        className="group absolute inset-y-0 -left-1.5 w-3 flex justify-center cursor-col-resize touch-none"
      >
        <span
          aria-hidden="true"
          className={cn(
            "my-3 w-[2px] rounded-full origin-center",
            "transition-[opacity,transform,background-color,box-shadow] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]",
            dragging
              ? "bg-accent opacity-100 scale-y-100 shadow-[0_0_10px_var(--color-accent)]"
              : "bg-accent/70 opacity-0 scale-y-75 group-hover:opacity-100 group-hover:scale-y-100 group-hover:delay-150 group-hover:shadow-[0_0_8px_var(--color-accent)]",
          )}
        />
      </div>
    </div>
  );
}
