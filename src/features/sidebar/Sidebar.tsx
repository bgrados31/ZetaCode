import { useEffect, useRef, useState, type PointerEvent } from "react";
import { Drawer } from "../../components/ui";
import { useZetaStore } from "../../core/store/useZetaStore";
import { cn } from "../../lib/cn";
import {
  beginUiInteraction,
  endUiInteraction,
  pulseUiInteraction,
} from "../../lib/perfMode";
import { SidebarContent } from "./SidebarContent";
import { tx } from "../../lib/i18n";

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
  const draggingRef = useRef(false);
  const liveWidthRef = useRef(sidebarWidth);
  const prevCollapsedRef = useRef(desktopSidebarCollapsed);
  const [isDragging, setIsDragging] = useState(false);

  // Pause decorative canvases during sidebar open/close glide
  useEffect(() => {
    if (desktopSidebarCollapsed !== prevCollapsedRef.current) {
      prevCollapsedRef.current = desktopSidebarCollapsed;
      pulseUiInteraction(240);
    }
  }, [desktopSidebarCollapsed]);

  const onResizePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);

    draggingRef.current = true;
    setIsDragging(true);
    beginUiInteraction();

    const startX = e.clientX;
    const startW = sidebarWidth;
    liveWidthRef.current = startW;
    let latestX = startX;
    let rafId: number | null = null;

    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";

    const flushWidth = () => {
      rafId = null;
      if (!draggingRef.current) return;
      const clamped = Math.max(
        MIN_SIDEBAR_W,
        Math.min(MAX_SIDEBAR_W, Math.round(startW + (latestX - startX))),
      );
      if (clamped === liveWidthRef.current) return;
      liveWidthRef.current = clamped;
      if (asideRef.current) {
        asideRef.current.style.width = `${clamped}px`;
      }
    };

    const onMove = (ev: globalThis.PointerEvent) => {
      if (!draggingRef.current) return;
      latestX = ev.clientX;
      if (rafId === null) {
        rafId = window.requestAnimationFrame(flushWidth);
      }
    };

    const onUp = () => {
      draggingRef.current = false;
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      setIsDragging(false);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      setSidebarWidth(liveWidthRef.current);
      endUiInteraction(80);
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
      {/* Desktop persistent resizable inset card (lg+) — rAF-coalesced, CSS-contained */}
      <aside
        ref={asideRef}
        aria-hidden={desktopSidebarCollapsed}
        style={{ width: desktopSidebarCollapsed ? "0px" : `${sidebarWidth}px` }}
        className={cn(
          "zc-pane hidden lg:flex relative shrink-0 h-full rounded-xl overflow-hidden",
          !isDragging &&
            "transition-[width,opacity,margin] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]",
          desktopSidebarCollapsed
            ? "opacity-0 pointer-events-none mr-0"
            : "opacity-100 mr-1",
        )}
      >
        <div className="w-full min-w-[220px] h-full flex">
          <SidebarContent />
        </div>
        {/* Wide 16px invisible seam handle with crisp 1px hover/drag rail + double-click reset */}
        {!desktopSidebarCollapsed && (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label={tx("Resize sidebar (double-click to reset)")}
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
          ariaLabel={tx("Navigation sidebar")}
        >
          <SidebarContent onCloseMobile={() => setMobileSidebarOpen(false)} />
        </Drawer>
      </div>
    </>
  );
}
