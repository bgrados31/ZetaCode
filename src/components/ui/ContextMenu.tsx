import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cn } from "../../lib/cn";
import { HoverGlideList } from "./HoverGlideList";

export interface ContextMenuItem {
  id: string;
  label: string;
  icon?: ReactNode;
  shortcut?: string;
  danger?: boolean;
  dividerBefore?: boolean;
  onSelect: () => void;
}

interface ContextMenuProps {
  x: number;
  y: number;
  items: ContextMenuItem[];
  onClose: () => void;
}

/**
 * Viewport-clamped floating context menu styled with ZetaCode's opaque frosted overlay.
 */
export function ContextMenu({ x, y, items, onClose }: ContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: x, top: y });

  useLayoutEffect(() => {
    const el = menuRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pad = 8;
    const left = Math.min(x, window.innerWidth - rect.width - pad);
    const top = Math.min(y, window.innerHeight - rect.height - pad);
    setPos({ left: Math.max(pad, left), top: Math.max(pad, top) });
  }, [x, y]);

  useEffect(() => {
    const onMouseDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    const onScroll = () => onClose();

    document.addEventListener("mousedown", onMouseDown);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      document.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [onClose]);

  // Portalled to <body>: panes use `contain: paint`, which would clip a fixed menu to the pane.
  return createPortal(
    <div
      ref={menuRef}
      role="menu"
      style={{ left: `${pos.left}px`, top: `${pos.top}px` }}
      className="fixed z-50 min-w-[196px] rounded-xl border border-edge-strong bg-overlay backdrop-blur-2xl shadow-2xl p-1 select-none"
    >
      <HoverGlideList>
        {items.map((item) => (
          <div key={item.id}>
            {item.dividerBefore && <div className="my-1 h-px bg-edge" />}
            <button
              type="button"
              role="menuitem"
              data-glide-item
              onClick={() => {
                item.onSelect();
                onClose();
              }}
              className={cn(
                "w-full flex items-center justify-between gap-2.5 px-2.5 h-7 rounded-lg text-xs transition-colors duration-150 cursor-pointer",
                item.danger
                  ? "text-danger hover:bg-danger-soft"
                  : "text-ink/90 hover:text-ink",
              )}
            >
              <span className="flex items-center gap-2 min-w-0">
                {item.icon && <span className="shrink-0 opacity-80">{item.icon}</span>}
                <span className="truncate">{item.label}</span>
              </span>
              {item.shortcut && (
                <span className="text-[10px] font-mono text-faint shrink-0">
                  {item.shortcut}
                </span>
              )}
            </button>
          </div>
        ))}
      </HoverGlideList>
    </div>,
    document.body,
  );
}
