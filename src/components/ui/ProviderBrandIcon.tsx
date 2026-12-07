import { cn } from "../../lib/cn";

interface ProviderBrandIconProps {
  providerId: string;
  active?: boolean;
  size?: number;
  /** When true, renders only the crisp brand glyph without a square background tile (for Sidebar rows & inline pills). */
  bare?: boolean;
  className?: string;
}

/**
 * Official GitHub Octocat vector icon (Simple Icons).
 */
export function GitHubIcon({
  size = 15,
  className,
}: {
  size?: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      className={cn("shrink-0", className)}
      aria-hidden="true"
    >
      <path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
    </svg>
  );
}

/**
 * Authentic vector brand marks rendered inside crisp Zeron-style rounded icon tiles
 * or as bare compact glyphs for Sidebar thread rows.
 */
export function ProviderBrandIcon({
  providerId,
  active = true,
  size = 32,
  bare = false,
  className,
}: ProviderBrandIconProps) {
  const tileCls = cn(
    "flex items-center justify-center rounded-[9px] shrink-0 transition-opacity duration-150 overflow-hidden",
    active ? "opacity-100" : "opacity-45",
    className,
  );
  const style = { width: `${size}px`, height: `${size}px` };
  const glyphSize = bare ? size : size * 0.68;

  // Claude Code — 100% official Claude brand SVG path (Simple Icons #D97757)
  if (providerId.includes("claude")) {
    const svg = (
      <svg width={glyphSize} height={glyphSize} viewBox="0 0 24 24" fill="#D97757" className={cn("shrink-0", bare && (active ? "opacity-100" : "opacity-75"), bare && className)}>
        <path d="m4.7144 15.9555 4.7174-2.6471.079-.2307-.079-.1275h-.2307l-.7893-.0486-2.6956-.0729-2.3375-.0971-2.2646-.1214-.5707-.1215-.5343-.7042.0546-.3522.4797-.3218.686.0608 1.5179.1032 2.2767.1578 1.6514.0972 2.4468.255h.3886l.0546-.1579-.1336-.0971-.1032-.0972L6.973 9.8356l-2.55-1.6879-1.3356-.9714-.7225-.4918-.3643-.4614-.1578-1.0078.6557-.7225.8803.0607.2246.0607.8925.686 1.9064 1.4754 2.4893 1.8336.3643.3035.1457-.1032.0182-.0728-.164-.2733-1.3539-2.4467-1.445-2.4893-.6435-1.032-.17-.6194c-.0607-.255-.1032-.4674-.1032-.7285L6.287.1335 6.6997 0l.9957.1336.419.3642.6192 1.4147 1.0018 2.2282 1.5543 3.0296.4553.8985.2429.8318.091.255h.1579v-.1457l.1275-1.706.2368-2.0947.2307-2.6957.0789-.7589.3764-.9107.7468-.4918.5828.2793.4797.686-.0668.4433-.2853 1.8517-.5586 2.9021-.3643 1.9429h.2125l.2429-.2429.9835-1.3053 1.6514-2.0643.7286-.8196.85-.9046.5464-.4311h1.0321l.759 1.1293-.34 1.1657-1.0625 1.3478-.8804 1.1414-1.2628 1.7-.7893 1.36.0729.1093.1882-.0183 2.8535-.607 1.5421-.2794 1.8396-.3157.8318.3886.091.3946-.3278.8075-1.967.4857-2.3072.4614-3.4364.8136-.0425.0304.0486.0607 1.5482.1457.6618.0364h1.621l3.0175.2247.7892.522.4736.6376-.079.4857-1.2142.6193-1.6393-.3886-3.825-.9107-1.3113-.3279h-.1822v.1093l1.0929 1.0686 2.0035 1.8092 2.5075 2.3314.1275.5768-.3218.4554-.34-.0486-2.2039-1.6575-.85-.7468-1.9246-1.621h-.1275v.17l.4432.6496 2.3436 3.5214.1214 1.0807-.17.3521-.6071.2125-.6679-.1214-1.3721-1.9246L14.38 17.959l-1.1414-1.9428-.1397.079-.674 7.2552-.3156.3703-.7286.2793-.6071-.4614-.3218-.7468.3218-1.4753.3886-1.9246.3157-1.53.2853-1.9004.17-.6314-.0121-.0425-.1397.0182-1.4328 1.9672-2.1796 2.9446-1.7243 1.8456-.4128.164-.7164-.3704.0667-.6618.4008-.5889 2.386-3.0357 1.4389-1.882.929-1.0868-.0062-.1579h-.0546l-6.3385 4.1164-1.1293.1457-.4857-.4554.0608-.7467.2307-.2429 1.9064-1.3114Z" />
      </svg>
    );
    return bare ? svg : <div style={style} className={cn(tileCls, "bg-[#f4efe9]")}>{svg}</div>;
  }

  // Codex / OpenAI — official OpenAI blossom knot
  if (providerId.includes("codex") || providerId.includes("openai")) {
    const svg = (
      <svg width={bare ? size : size * 0.66} height={bare ? size : size * 0.66} viewBox="0 0 24 24" fill={bare ? "currentColor" : "#111113"} className={cn("shrink-0", bare && (active ? "text-ink" : "text-muted"), bare && className)}>
        <path d="M22.282 9.821a5.985 5.985 0 0 0-.516-4.91 6.046 6.046 0 0 0-6.51-2.9A6.065 6.065 0 0 0 4.981 4.18a5.985 5.985 0 0 0-3.998 2.9 6.046 6.046 0 0 0 .743 7.097 5.98 5.98 0 0 0 .51 4.911 6.051 6.051 0 0 0 6.515 2.9A5.985 5.985 0 0 0 13.26 24a6.056 6.056 0 0 0 5.772-4.206 5.99 5.99 0 0 0 3.997-2.9 6.056 6.056 0 0 0-.747-7.073zM13.26 22.43a4.476 4.476 0 0 1-2.876-1.04l.141-.081 4.779-2.758a.795.795 0 0 0 .392-.681v-6.737l2.02 1.168a.071.071 0 0 1 .038.052v5.583a4.504 4.504 0 0 1-4.494 4.494zM3.6 18.304a4.47 4.47 0 0 1-.535-3.014l.142.085 4.783 2.759a.771.771 0 0 0 .78 0l5.843-3.369v2.332a.08.08 0 0 1-.033.062L9.74 19.95a4.5 4.5 0 0 1-6.14-1.646zM2.34 7.896a4.485 4.485 0 0 1 2.366-1.973V11.6a.766.766 0 0 0 .388.676l5.815 3.355-2.02 1.168a.076.076 0 0 1-.071 0l-4.83-2.786A4.504 4.504 0 0 1 2.34 7.872zm16.597 3.855l-5.833-3.387L15.119 7.2a.076.076 0 0 1 .071 0l4.83 2.791a4.494 4.494 0 0 1-.676 8.105v-5.678a.79.79 0 0 0-.407-.667zm2.01-3.023l-.141-.085-4.774-2.782a.776.776 0 0 0-.785 0L9.409 9.23V6.897a.066.066 0 0 1 .028-.061l4.83-2.787a4.5 4.5 0 0 1 6.68 4.66zm-12.64 4.135l-2.02-1.164a.08.08 0 0 1-.038-.057V6.075a4.5 4.5 0 0 1 7.375-3.453l-.142.08L8.704 5.46a.795.795 0 0 0-.393.681zm1.097-2.365l2.602-1.5 2.607 1.5v2.999l-2.597 1.5-2.607-1.5z" />
      </svg>
    );
    return bare ? svg : <div style={style} className={cn(tileCls, "bg-[#f4f4f5]")}>{svg}</div>;
  }

  // OpenCode — official nested square mark
  if (providerId.includes("opencode") || providerId.includes("subq")) {
    const svg = (
      <svg width={bare ? size : size * 0.62} height={bare ? size : size * 0.62} viewBox="0 0 24 24" fill="none" className={cn("shrink-0", bare && (active ? "text-ink" : "text-muted"), bare && className)}>
        <rect x="3" y="3" width="18" height="18" rx="3" stroke={bare ? "currentColor" : "#18181b"} strokeWidth="3.2" />
        <rect x="8.5" y="8.5" width="7" height="7" rx="1" fill={bare ? "currentColor" : "#52525b"} opacity={bare ? 0.55 : 1} />
      </svg>
    );
    return bare ? svg : <div style={style} className={cn(tileCls, "bg-[#e5e5e7]")}>{svg}</div>;
  }

  // Antigravity — Google DeepMind orbital A mark
  if (providerId.includes("antigravity") || providerId.includes("agy")) {
    const svg = (
      <svg width={bare ? size : size * 0.66} height={bare ? size : size * 0.66} viewBox="0 0 24 24" fill="none" className={cn("shrink-0", bare && className)}>
        <defs>
          <linearGradient id="agyGrad" x1="4" y1="3" x2="20" y2="21" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#4285F4" />
            <stop offset="55%" stopColor="#8B5CF6" />
            <stop offset="100%" stopColor="#06B6D4" />
          </linearGradient>
        </defs>
        <path d="M12 3.2L19.4 19.6H15.6L12 11.4L8.4 19.6H4.6L12 3.2Z" fill="url(#agyGrad)" />
      </svg>
    );
    return bare ? svg : <div style={style} className={cn(tileCls, "bg-[#eef2ff]")}>{svg}</div>;
  }

  // Gemini — 100% official Google Gemini SVG path (Simple Icons)
  if (providerId.includes("gemini")) {
    const svg = (
      <svg width={bare ? size : size * 0.66} height={bare ? size : size * 0.66} viewBox="0 0 24 24" fill="none" className={cn("shrink-0", bare && className)}>
        <defs>
          <linearGradient id="gemGrad" x1="2" y1="2" x2="22" y2="22" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#4285F4" />
            <stop offset="50%" stopColor="#9B72CB" />
            <stop offset="100%" stopColor="#D96570" />
          </linearGradient>
        </defs>
        <path
          d="M11.04 19.32Q12 21.51 12 24q0-2.49.93-4.68.96-2.19 2.58-3.81t3.81-2.55Q21.51 12 24 12q-2.49 0-4.68-.93a12.3 12.3 0 0 1-3.81-2.55 12.3 12.3 0 0 1-2.58-3.81Q12 2.49 12 0q0 2.49-.96 4.68-.96 2.19-2.58 3.81t-3.81 2.55Q2.49 12 0 12q2.49 0 4.68.93a12.3 12.3 0 0 1 3.81 2.55 12.3 12.3 0 0 1 2.55 3.84z"
          fill="url(#gemGrad)"
        />
      </svg>
    );
    return bare ? svg : <div style={style} className={cn(tileCls, "bg-[#eff6ff]")}>{svg}</div>;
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
