import type { InputHTMLAttributes, ReactNode } from "react";
import { cn } from "../../lib/cn";

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  leadingIcon?: ReactNode;
  trailing?: ReactNode;
}

export function Input({ leadingIcon, trailing, className, ...props }: InputProps) {
  return (
    <div
      className={cn(
        "flex items-center gap-2 h-10 sm:h-9 px-2.5 rounded-lg",
        "border border-edge bg-card text-ink",
        "focus-within:border-accent/70 focus-within:ring-2 focus-within:ring-accent/20",
        "transition-colors duration-150",
        className,
      )}
    >
      {leadingIcon && <span className="text-faint shrink-0 flex items-center">{leadingIcon}</span>}
      <input
        className="w-full min-w-0 bg-transparent text-sm text-ink placeholder:text-faint focus:outline-none"
        {...props}
      />
      {trailing && <span className="shrink-0 flex items-center">{trailing}</span>}
    </div>
  );
}
