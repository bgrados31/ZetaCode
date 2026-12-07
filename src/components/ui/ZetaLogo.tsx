import { cn } from "../../lib/cn";

interface ZetaLogoProps {
  size?: number;
  className?: string;
}

/**
 * Geometric Zeta (ζ) monogram for ZetaCode.
 * Clean at 14px (titlebar pill) and iconic at 32px+ (empty state).
 */
export function ZetaLogo({ size = 16, className }: ZetaLogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={cn("shrink-0", className)}
      aria-hidden="true"
    >
      <path
        d="M5.5 5.5H18.5L7.5 16.5H15.5C17.433 16.5 19 18.067 19 20"
        stroke="currentColor"
        strokeWidth="2.35"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="18.5" cy="5.5" r="1.5" fill="currentColor" />
    </svg>
  );
}
