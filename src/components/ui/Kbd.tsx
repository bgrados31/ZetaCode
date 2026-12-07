import type { ReactNode } from "react";
import { cn } from "../../lib/cn";

export interface KbdProps {
  children: ReactNode;
  className?: string;
}

export function Kbd({ children, className }: KbdProps) {
  return (
    <kbd
      className={cn(
        "inline-flex items-center justify-center min-w-5 h-5 px-1.5 rounded",
        "border border-edge bg-raised text-muted font-mono text-[10px] leading-none",
        className,
      )}
    >
      {children}
    </kbd>
  );
}
