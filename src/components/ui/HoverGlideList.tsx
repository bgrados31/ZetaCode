import { useRef, useState, type MouseEvent, type ReactNode } from "react";
import { cn } from "../../lib/cn";

interface HoverGlideListProps {
  children: ReactNode;
  className?: string;
  pillClassName?: string;
}

/**
 * Renders a single GPU-accelerated background wash pill that smoothly glides
 * between child elements marked with `data-glide-item` on hover (Linear / Zeron feel).
 */
export function HoverGlideList({
  children,
  className,
  pillClassName,
}: HoverGlideListProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [rect, setRect] = useState<{
    x: number;
    y: number;
    w: number;
    h: number;
    visible: boolean;
  }>({ x: 0, y: 0, w: 0, h: 0, visible: false });

  const handleMouseOver = (e: MouseEvent<HTMLDivElement>) => {
    const container = containerRef.current;
    if (!container) return;
    const item = (e.target as HTMLElement).closest<HTMLElement>("[data-glide-item]");
    if (!item || !container.contains(item)) return;

    const cRect = container.getBoundingClientRect();
    const iRect = item.getBoundingClientRect();
    setRect({
      x: iRect.left - cRect.left + container.scrollLeft,
      y: iRect.top - cRect.top + container.scrollTop,
      w: iRect.width,
      h: iRect.height,
      visible: true,
    });
  };

  const handleMouseLeave = () => {
    setRect((prev) => (prev.visible ? { ...prev, visible: false } : prev));
  };

  return (
    <div
      ref={containerRef}
      onMouseOver={handleMouseOver}
      onMouseLeave={handleMouseLeave}
      className={cn("relative", className)}
    >
      <div
        aria-hidden="true"
        style={{
          transform: `translate3d(${rect.x}px, ${rect.y}px, 0)`,
          width: `${rect.w}px`,
          height: `${rect.h}px`,
          opacity: rect.visible ? 1 : 0,
        }}
        className={cn(
          "pointer-events-none absolute top-0 left-0 rounded-lg bg-raised",
          "transition-[transform,width,height,opacity] duration-180 ease-[cubic-bezier(0.22,1,0.36,1)]",
          pillClassName,
        )}
      />
      <div className="relative z-10">{children}</div>
    </div>
  );
}
