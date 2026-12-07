import { useRef, type PointerEvent } from "react";
import { Drawer } from "../../components/ui";
import { useZetaStore } from "../../core/store/useZetaStore";
import { SidebarContent } from "./SidebarContent";

export function Sidebar() {
  const mobileSidebarOpen = useZetaStore((s) => s.mobileSidebarOpen);
  const desktopSidebarCollapsed = useZetaStore((s) => s.desktopSidebarCollapsed);
  const sidebarWidth = useZetaStore((s) => s.sidebarWidth);
  const setMobileSidebarOpen = useZetaStore((s) => s.setMobileSidebarOpen);
  const setSidebarWidth = useZetaStore((s) => s.setSidebarWidth);

  const draggingRef = useRef(false);

  const onResizePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    draggingRef.current = true;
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
      {/* Desktop persistent resizable inset card (lg+) */}
      {!desktopSidebarCollapsed && (
        <aside
          style={{ width: `${sidebarWidth}px` }}
          className="hidden lg:flex relative shrink-0 h-full rounded-xl overflow-hidden"
        >
          <SidebarContent />
          {/* Draggable resize handle */}
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize sidebar"
            onPointerDown={onResizePointerDown}
            className="absolute top-0 right-0 -mr-1 w-2 h-full cursor-col-resize z-20 group flex justify-center"
          >
            <span className="w-0.5 h-full bg-transparent group-hover:bg-accent/70 transition-colors" />
          </div>
        </aside>
      )}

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
