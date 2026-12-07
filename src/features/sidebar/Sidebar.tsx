import { useRef, useState, type PointerEvent } from "react";
import { Drawer } from "../../components/ui";
import { useZetaStore } from "../../core/store/useZetaStore";
import { cn } from "../../lib/cn";
import { SidebarContent } from "./SidebarContent";

const MIN_SIDEBAR_W = 220;
const MAX_SIDEBAR_W = 420;
const DEFAULT_SIDEBAR_W = 264;

export function Sidebar() {
  const mobileSidebarOpen = useZetaStore((s) => s.mobileSidebarOpen);
  const desktopSidebarCollapsed = useZetaStore((s) => s.desktopSidebarCollapsed);
  const sidebarWidth = useZetaStore((s) => s.sidebarWidth);
  const setMobileSidebarOpen = useZetaStore((s) => s.setMobileSidebarOpen);
  const setSidebarWidth = useZetaStore((s) => s.setSidebarWidth);

  const asideRef = useRef<HTMLElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const draggingRef = useRef(false);
  const liveWidthRef = useRef(sidebarWidth);
  const [isDragging, setIsDragging] = useState(false);

  const onResizePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const target = e.currentTarget;
    target.setPointerCapture(e.pointerId);

    draggingRef.current = true;
    setIsDragging(true);
    const startX = e.clientX;
    const startW = sidebarWidth;
    liveWidthRef.current = startW;
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";

    const onMove = (ev: globalThis.PointerEvent) => {
      if (!draggingRef.current) return;
      const clamped = Math.max(
        MIN_SIDEBAR_W,
        Math.min(MAX_SIDEBAR_W, Math.round(startW + (ev.clientX - startX))),
      );
      liveWidthRef.current = clamped;
      if (asideRef.current) asideRef.current.style.width = `${clamped}px`;
      if (innerRef.current) innerRef.current.style.width = `${clamped}px`;
    };

    const onUp = () => {
      draggingRef.current = false;
      setIsDragging(false);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      setSidebarWidth(liveWidthRef.current);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  };

  return (
    <>
      {/* Desktop persistent resizable inset card (lg+) — zero-rerender Zeron drag-resize */}
      <aside
        ref={asideRef}
        aria-hidden={desktopSidebarCollapsed}
        style={{ width: desktopSidebarCollapsed ? "0px" : `${sidebarWidth}px` }}
        className={cn(
          "hidden lg:flex relative shrink-0 h-full rounded-xl overflow-hidden will-change-[width]",
          !isDragging &&
            "transition-[width,opacity,margin] duration-220 ease-[cubic-bezier(0.22,1,0.36,1)]",
          desktopSidebarCollapsed
            ? "opacity-0 pointer-events-none mr-0"
            : "opacity-100 mr-1",
        )}
      >
        <div
          ref={innerRef}
          style={{ width: `${sidebarWidth}px` }}
          className="h-full shrink-0 flex"
        >
          <SidebarContent />
        </div>
        {/* Wide 16px invisible seam handle with crisp 1px hover/drag rail + double-click reset */}
        {!desktopSidebarCollapsed && (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize sidebar (double-click to reset)"
            onPointerDown={onResizePointerDown}
            onDoubleClick={() => setSidebarWidth(DEFAULT_SIDEBAR_W)}
            className="absolute top-0 right-0 -mr-2 w-4 h-full cursor-col-resize z-20 group flex justify-center touch-none"
          >
            <span
              className={cn(
                "w-px h-full transition-opacity duration-150",
                isDragging
                  ? "bg-accent opacity-100"
                  : "bg-edge-strong opacity-0 group-hover:opacity-100",
              )}
            />
          </div>
        )}
      </aside>

      {/* Mobile / Tablet slide-over drawer (< lg) */}
      <div className="lg:hidden">
        <Drawer
          open={mobileSidebarOpen}
          onClose={() => setMobileSidebarOpen(false)}
          side="left"
          ariaLabel="Navigation sidebar"
        >
          <SidebarContent onCloseMobile={() => setMobileSidebarOpen(false)} />
        </Drawer>
      </div>
    </>
  );
}
