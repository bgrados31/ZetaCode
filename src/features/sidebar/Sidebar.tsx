import { useRef, useState, type PointerEvent } from "react";
import { Drawer } from "../../components/ui";
import { useZetaStore } from "../../core/store/useZetaStore";
import { cn } from "../../lib/cn";
import { SidebarContent } from "./SidebarContent";

export function Sidebar() {
  const mobileSidebarOpen = useZetaStore((s) => s.mobileSidebarOpen);
  const desktopSidebarCollapsed = useZetaStore((s) => s.desktopSidebarCollapsed);
  const sidebarWidth = useZetaStore((s) => s.sidebarWidth);
  const setMobileSidebarOpen = useZetaStore((s) => s.setMobileSidebarOpen);
  const setSidebarWidth = useZetaStore((s) => s.setSidebarWidth);

  const draggingRef = useRef(false);
  const [isDragging, setIsDragging] = useState(false);

  const onResizePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    draggingRef.current = true;
    setIsDragging(true);
    const startX = e.clientX;
    const startW = sidebarWidth;
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";

    const onMove = (ev: globalThis.PointerEvent) => {
      if (!draggingRef.current) return;
      setSidebarWidth(startW + (ev.clientX - startX));
    };

    const onUp = () => {
      draggingRef.current = false;
      setIsDragging(false);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  return (
    <>
      {/* Desktop persistent resizable inset card (lg+) with silky open/close glide & zero drag lag */}
      <aside
        aria-hidden={desktopSidebarCollapsed}
        style={{ width: desktopSidebarCollapsed ? "0px" : `${sidebarWidth}px` }}
        className={cn(
          "hidden lg:flex relative shrink-0 h-full rounded-xl overflow-hidden",
          !isDragging &&
            "transition-[width,opacity,margin] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)]",
          desktopSidebarCollapsed
            ? "opacity-0 pointer-events-none mr-0"
            : "opacity-100 mr-1",
        )}
      >
        <div
          style={{ width: `${sidebarWidth}px` }}
          className="h-full shrink-0 flex"
        >
          <SidebarContent />
        </div>
        {/* Draggable resize handle */}
        {!desktopSidebarCollapsed && (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize sidebar"
            onPointerDown={onResizePointerDown}
            className="absolute top-0 right-0 -mr-1 w-2 h-full cursor-col-resize z-20 group flex justify-center"
          >
            <span className="w-0.5 h-full bg-transparent group-hover:bg-accent/70 transition-colors" />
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
