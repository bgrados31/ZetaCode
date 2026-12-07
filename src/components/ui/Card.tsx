import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "../../lib/cn";

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
  interactive?: boolean;
}

export function Card({ children, interactive = false, className, ...props }: CardProps) {
  return (
    <div
      className={cn(
        "rounded-xl border border-edge bg-card text-ink",
        interactive && "transition-colors duration-150 hover:border-edge-strong hover:bg-raised/60 cursor-pointer",
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}
