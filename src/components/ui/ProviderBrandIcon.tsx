import { cn } from "../../lib/cn";

interface ProviderBrandIconProps {
  providerId: string;
  active?: boolean;
  size?: number;
  className?: string;
}

/**
 * Crisp geometric SVG brand emblems for all supported AI coding harnesses.
 * Uses currentColor so every icon harmonizes cleanly with ZetaCode's monochrome + accent themes.
 */
export function ProviderBrandIcon({
  providerId,
  active = true,
  size = 16,
  className,
}: ProviderBrandIconProps) {
  const cls = cn(
    "shrink-0 transition-colors",
    active ? "text-ink" : "text-faint",
    className,
  );

  // Claude Code — 8-ray architectural starburst
  if (providerId.includes("claude")) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={cls}>
        <path
          d="M12 2.5V21.5M2.5 12H21.5M5.3 5.3L18.7 18.7M18.7 5.3L5.3 18.7"
          stroke="currentColor"
          strokeWidth="2.1"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  // Codex / OpenAI — hexagonal geometric weave
  if (providerId.includes("codex") || providerId.includes("openai")) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={cls}>
        <polygon
          points="12,2.5 20,7 20,17 12,21.5 4,17 4,7"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        <circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="1.8" />
      </svg>
    );
  }

  // Antigravity — orbital apex mark
  if (providerId.includes("antigravity") || providerId.includes("agy")) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={cls}>
        <path
          d="M12 3.5L19.5 19.5H15.8L12 11.2L8.2 19.5H4.5L12 3.5Z"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinejoin="round"
        />
        <ellipse
          cx="12"
          cy="14.5"
          rx="8.5"
          ry="2.8"
          transform="rotate(-14 12 14.5)"
          stroke="currentColor"
          strokeWidth="1.4"
          opacity="0.7"
        />
      </svg>
    );
  }

  // OpenCode + SubQ — architectural nested frame
  if (providerId.includes("opencode") || providerId.includes("subq")) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={cls}>
        <rect
          x="4"
          y="4"
          width="16"
          height="16"
          rx="3"
          stroke="currentColor"
          strokeWidth="1.9"
        />
        <rect
          x="8.5"
          y="8.5"
          width="7"
          height="7"
          rx="1.2"
          fill="currentColor"
          opacity="0.85"
        />
      </svg>
    );
  }

  // Gemini — 4-point diamond star
  if (providerId.includes("gemini")) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={cls}>
        <path
          d="M12 2.5C12.8 8.2 15.8 11.2 21.5 12C15.8 12.8 12.8 15.8 12 21.5C11.2 15.8 8.2 12.8 2.5 12C8.2 11.2 11.2 8.2 12 2.5Z"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  // Cursor — isometric cube
  if (providerId.includes("cursor")) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={cls}>
        <path
          d="M12 3L20 7.5V16.5L12 21L4 16.5V7.5L12 3Z"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        <path d="M12 12L20 7.5M12 12V21M12 12L4 7.5" stroke="currentColor" strokeWidth="1.6" />
      </svg>
    );
  }

  // Devin — tri-node cluster
  if (providerId.includes("devin")) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={cls}>
        <circle cx="8" cy="7.5" r="2.6" fill="currentColor" />
        <circle cx="16.5" cy="12" r="2.6" fill="currentColor" />
        <circle cx="8" cy="16.5" r="2.6" fill="currentColor" />
      </svg>
    );
  }

  // Grok — diagonal slash ring
  if (providerId.includes("grok")) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={cls}>
        <circle cx="12" cy="12" r="8" stroke="currentColor" strokeWidth="1.8" />
        <path d="M7.5 16.5L16.5 7.5" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" />
      </svg>
    );
  }

  // Generic ACP / Custom CLI terminal prompt
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={cls}>
      <path
        d="M5 7L10 12L5 17M12 17H19"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
