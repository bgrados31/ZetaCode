import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cn } from "../../lib/cn";
import { AsciiMatrixSurface } from "./AsciiSignal";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "outline";
export type ButtonSize = "xs" | "sm" | "md" | "icon";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  children: ReactNode;
}

const variantClasses: Record<ButtonVariant, string> = {
  primary:
    "relative overflow-hidden bg-accent-soft hover:bg-accent/20 active:bg-accent/25 text-ink border border-accent/45 hover:border-accent/70 font-medium",
  secondary:
    "bg-raised text-ink hover:bg-raised-hover border border-edge font-medium",
  outline:
    "bg-transparent text-ink hover:bg-raised border border-edge-strong",
  ghost:
    "bg-transparent text-muted hover:text-ink hover:bg-raised border border-transparent",
  danger:
    "bg-danger-soft text-danger hover:bg-danger hover:text-accent-fg border border-danger/30 font-medium",
};

const sizeClasses: Record<ButtonSize, string> = {
  xs: "h-7 px-2 text-xs rounded-md gap-1.5",
  sm: "h-8 sm:h-8 min-h-9 sm:min-h-0 px-2.5 text-xs rounded-lg gap-1.5",
  md: "h-10 sm:h-9 px-3.5 text-sm rounded-lg gap-2",
  icon: "h-10 w-10 sm:h-8 sm:w-8 p-0 rounded-lg justify-center",
};

export function Button({
  variant = "secondary",
  size = "sm",
  className,
  type = "button",
  children,
  ...props
}: ButtonProps) {
  const isPrimary = variant === "primary";
  return (
    <button
      type={type}
      className={cn(
        "inline-flex items-center justify-center shrink-0 whitespace-nowrap select-none",
        "transition-colors duration-150 cursor-pointer",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60",
        "disabled:opacity-45 disabled:pointer-events-none",
        variantClasses[variant],
        sizeClasses[size],
        className,
      )}
      {...props}
    >
      {isPrimary && <AsciiMatrixSurface mode="continuous" opacity={0.34} />}
      {isPrimary ? (
        <span className="relative z-10 inline-flex items-center justify-center gap-[inherit] min-w-0">
          {children}
        </span>
      ) : (
        children
      )}
    </button>
  );
}
