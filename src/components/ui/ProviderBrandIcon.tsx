import { cn } from "../../lib/cn";

interface ProviderBrandIconProps {
  providerId: string;
  active?: boolean;
  size?: number;
  className?: string;
}

/**
 * Authentic vector brand marks rendered inside crisp Zeron-style rounded icon tiles.
 */
export function ProviderBrandIcon({
  providerId,
  active = true,
  size = 32,
  className,
}: ProviderBrandIconProps) {
  const tileCls = cn(
    "flex items-center justify-center rounded-[9px] shrink-0 transition-opacity duration-150 overflow-hidden",
    active ? "opacity-100" : "opacity-45",
    className,
  );
  const style = { width: `${size}px`, height: `${size}px` };

  // Claude Code — official Anthropic/Claude terracotta starburst on soft light tile
  if (providerId.includes("claude")) {
    return (
      <div style={style} className={cn(tileCls, "bg-[#f4efe9]")}>
        <svg width={size * 0.68} height={size * 0.68} viewBox="0 0 24 24" fill="none">
          <path
            d="M12 2.2v6.1m0 7.4v6.1M2.2 12h6.1m7.4 0h6.1M5.07 5.07l4.32 4.32m5.22 5.22 4.32 4.32M18.93 5.07l-4.32 4.32m-5.22 5.22-4.32 4.32M7.6 3.5l2.5 5.4m3.8 6.2 2.5 5.4M20.5 7.6l-5.4 2.5m-6.2 3.8-5.4 2.5"
            stroke="#D97757"
            strokeWidth="2.05"
            strokeLinecap="round"
          />
        </svg>
      </div>
    );
  }

  // Codex / OpenAI — official OpenAI blossom knot on crisp light tile
  if (providerId.includes("codex") || providerId.includes("openai")) {
    return (
      <div style={style} className={cn(tileCls, "bg-[#f4f4f5]")}>
        <svg width={size * 0.66} height={size * 0.66} viewBox="0 0 24 24" fill="#111113">
          <path d="M22.282 9.821a5.985 5.985 0 0 0-.516-4.91 6.046 6.046 0 0 0-6.51-2.9A6.065 6.065 0 0 0 4.981 4.18a5.985 5.985 0 0 0-3.998 2.9 6.046 6.046 0 0 0 .743 7.097 5.98 5.98 0 0 0 .51 4.911 6.051 6.051 0 0 0 6.515 2.9A5.985 5.985 0 0 0 13.26 24a6.056 6.056 0 0 0 5.772-4.206 5.99 5.99 0 0 0 3.997-2.9 6.056 6.056 0 0 0-.747-7.073zM13.26 22.43a4.476 4.476 0 0 1-2.876-1.04l.141-.081 4.779-2.758a.795.795 0 0 0 .392-.681v-6.737l2.02 1.168a.071.071 0 0 1 .038.052v5.583a4.504 4.504 0 0 1-4.494 4.494zM3.6 18.304a4.47 4.47 0 0 1-.535-3.014l.142.085 4.783 2.759a.771.771 0 0 0 .78 0l5.843-3.369v2.332a.08.08 0 0 1-.033.062L9.74 19.95a4.5 4.5 0 0 1-6.14-1.646zM2.34 7.896a4.485 4.485 0 0 1 2.366-1.973V11.6a.766.766 0 0 0 .388.676l5.815 3.355-2.02 1.168a.076.076 0 0 1-.071 0l-4.83-2.786A4.504 4.504 0 0 1 2.34 7.872zm16.597 3.855l-5.833-3.387L15.119 7.2a.076.076 0 0 1 .071 0l4.83 2.791a4.494 4.494 0 0 1-.676 8.105v-5.678a.79.79 0 0 0-.407-.667zm2.01-3.023l-.141-.085-4.774-2.782a.776.776 0 0 0-.785 0L9.409 9.23V6.897a.066.066 0 0 1 .028-.061l4.83-2.787a4.5 4.5 0 0 1 6.68 4.66zm-12.64 4.135l-2.02-1.164a.08.08 0 0 1-.038-.057V6.075a4.5 4.5 0 0 1 7.375-3.453l-.142.08L8.704 5.46a.795.795 0 0 0-.393.681zm1.097-2.365l2.602-1.5 2.607 1.5v2.999l-2.597 1.5-2.607-1.5z" />
        </svg>
      </div>
    );
  }

  // OpenCode — official nested dark-on-light square mark
  if (providerId.includes("opencode") || providerId.includes("subq")) {
    return (
      <div style={style} className={cn(tileCls, "bg-[#e5e5e7]")}>
        <svg width={size * 0.62} height={size * 0.62} viewBox="0 0 24 24" fill="none">
          <rect x="3" y="3" width="18" height="18" rx="3" stroke="#18181b" strokeWidth="3.2" />
          <rect x="8.5" y="8.5" width="7" height="7" rx="1" fill="#52525b" />
        </svg>
      </div>
    );
  }

  // Antigravity — Google DeepMind orbital A mark on clean slate tile
  if (providerId.includes("antigravity") || providerId.includes("agy")) {
    return (
      <div style={style} className={cn(tileCls, "bg-[#eef2ff]")}>
        <svg width={size * 0.66} height={size * 0.66} viewBox="0 0 24 24" fill="none">
          <defs>
            <linearGradient id="agyGrad" x1="4" y1="3" x2="20" y2="21" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#4285F4" />
              <stop offset="55%" stopColor="#8B5CF6" />
              <stop offset="100%" stopColor="#06B6D4" />
            </linearGradient>
          </defs>
          <path
            d="M12 3.2L19.4 19.6H15.6L12 11.4L8.4 19.6H4.6L12 3.2Z"
            fill="url(#agyGrad)"
          />
        </svg>
      </div>
    );
  }

  // Gemini — official 4-point Google Gemini gradient star
  if (providerId.includes("gemini")) {
    return (
      <div style={style} className={cn(tileCls, "bg-[#eff6ff]")}>
        <svg width={size * 0.66} height={size * 0.66} viewBox="0 0 24 24" fill="none">
          <defs>
            <linearGradient id="gemGrad" x1="2" y1="2" x2="22" y2="22" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#4285F4" />
              <stop offset="50%" stopColor="#9B72CB" />
              <stop offset="100%" stopColor="#D96570" />
            </linearGradient>
          </defs>
          <path
            d="M12 2C12.7 8.1 15.9 11.3 22 12C15.9 12.7 12.7 15.9 12 22C11.3 15.9 8.1 12.7 2 12C8.1 11.3 11.3 8.1 12 2Z"
            fill="url(#gemGrad)"
          />
        </svg>
      </div>
    );
  }

  // Cursor — official isometric dark cube on light tile
  if (providerId.includes("cursor")) {
    return (
      <div style={style} className={cn(tileCls, "bg-[#f4f4f5]")}>
        <svg width={size * 0.64} height={size * 0.64} viewBox="0 0 24 24" fill="none">
          <path d="M12 2.5L20.5 7.4V16.6L12 21.5L3.5 16.6V7.4L12 2.5Z" fill="#18181b" />
          <path d="M12 2.5L20.5 7.4L12 12.3L3.5 7.4L12 2.5Z" fill="#52525b" />
          <path d="M12 12.3L20.5 7.4V16.6L12 21.5V12.3Z" fill="#27272a" />
        </svg>
      </div>
    );
  }

  // Devin — Cognition 3-node cluster on clean light tile
  if (providerId.includes("devin")) {
    return (
      <div style={style} className={cn(tileCls, "bg-[#f4f4f5]")}>
        <svg width={size * 0.62} height={size * 0.62} viewBox="0 0 24 24" fill="#111113">
          <circle cx="8" cy="7.5" r="3.2" />
          <circle cx="16.5" cy="12" r="3.2" />
          <circle cx="8" cy="16.5" r="3.2" />
        </svg>
      </div>
    );
  }

  // Grok — xAI diagonal slash on crisp light tile
  if (providerId.includes("grok")) {
    return (
      <div style={style} className={cn(tileCls, "bg-[#f4f4f5]")}>
        <svg width={size * 0.62} height={size * 0.62} viewBox="0 0 24 24" fill="none">
          <circle cx="12" cy="12" r="7.5" stroke="#111113" strokeWidth="2.3" />
          <path d="M6.5 17.5L17.5 6.5" stroke="#111113" strokeWidth="2.6" strokeLinecap="round" />
        </svg>
      </div>
    );
  }

  // Custom CLI / ACP fallback
  return (
    <div style={style} className={cn(tileCls, "bg-raised border border-edge")}>
      <svg width={size * 0.56} height={size * 0.56} viewBox="0 0 24 24" fill="none" className="text-ink">
        <path
          d="M5 7L10 12L5 17M12 17H19"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}
