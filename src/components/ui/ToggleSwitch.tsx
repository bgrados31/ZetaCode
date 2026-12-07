import { cn } from "../../lib/cn";
import { AsciiMatrixSurface } from "./AsciiSignal";

export interface ToggleSwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  ariaLabel?: string;
}

/**
 * Calm Zeron-inspired pill toggle switch with accent-tinted Matrix surface when active.
 */
export function ToggleSwitch({
  checked,
  onChange,
  disabled = false,
  ariaLabel,
}: ToggleSwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative overflow-hidden inline-flex items-center h-[22px] w-[38px] rounded-full border transition-colors duration-200 shrink-0 cursor-pointer disabled:opacity-40 disabled:pointer-events-none",
        checked
          ? "bg-accent-soft border-accent/55"
          : "bg-raised-hover border-edge-strong",
      )}
    >
      {checked && <AsciiMatrixSurface mode="continuous" opacity={0.48} />}
      <span
        className={cn(
          "relative z-10 inline-block h-3.5 w-3.5 rounded-full shadow-sm transition-transform duration-200",
          checked ? "translate-x-[19px] bg-accent" : "translate-x-[3px] bg-ink/80",
        )}
      />
    </button>
  );
}
