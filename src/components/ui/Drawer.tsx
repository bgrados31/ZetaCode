import { useEffect, type ReactNode } from "react";
import { cn } from "../../lib/cn";

export interface DrawerProps {
  open: boolean;
  onClose: () => void;
  side?: "left" | "right";
  children: ReactNode;
  className?: string;
  ariaLabel?: string;
}

export function Drawer({
  open,
  onClose,
  side = "left",
  children,
  className,
  ariaLabel = "Panel",
}: DrawerProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex"
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabel}
    >
      <div
        className="fixed inset-0 bg-bg/70 backdrop-blur-[2px] transition-opacity"
        onClick={onClose}
      />
      <div
        className={cn(
          "relative z-10 flex flex-col h-full bg-shell border-edge shadow-2xl",
          "w-[86vw] max-w-[320px] sm:max-w-[380px]",
          side === "left" ? "mr-auto border-r" : "ml-auto border-l w-full sm:max-w-[460px]",
          className,
        )}
      >
        {children}
      </div>
    </div>
  );
}
