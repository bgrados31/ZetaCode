import type { ReactNode } from "react";
import { FileCode2, Film, Folder, Globe, Image as ImageIcon } from "lucide-react";
import { useZetaStore } from "../../core/store/useZetaStore";
import { openExternalUrl, openLocalPath } from "./AttachmentChips";
import { AttachmentChipList } from "./AttachmentList";
import { parseUserMessage } from "./composerAttachments";

const CODE_EXT_RE = /\.(tsx?|jsx?|mjs|cjs|css|scss|json|sql|rs|md|mdx|luau|lua|toml|ya?ml|html|py|go|java|kt|swift|c|cc|cpp|h|hpp|cs|rb|php|sh|ps1|txt|lock|env)$/i;
const VIDEO_EXT_RE = /\.(mp4|webm|mov|mkv)$/i;
const IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif|svg|bmp)$/i;

/**
 * Matches, in order: markdown links, bare URLs, quoted/unquoted absolute Windows paths,
 * POSIX absolute/home paths with an extension, and project-relative paths with an extension.
 */
const REF_RE =
  /(\[[^\]\n]+\]\(https?:\/\/[^\s)]+\)|https?:\/\/[^\s<>"'`)\]]+[^\s<>"'`)\].,;:!?]|"[A-Za-z]:[\\/][^"\n\r]+"|[A-Za-z]:[\\/][^\s"'<>`|*?]+|(?:~|\/(?:Users|home|tmp|var|opt|etc))\/[^\s"'<>`]+\.[A-Za-z0-9]{1,8}|\b(?:\.{1,2}\/)?(?:[\w.-]+\/)+[\w.-]+\.[A-Za-z0-9]{1,8}\b)/g;
const MD_LINK_RE = /^\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)$/;
const URL_ONLY_RE = /^https?:\/\//;

function isAbsolutePath(p: string): boolean {
  return /^[A-Za-z]:[\\/]/.test(p) || p.startsWith("/") || p.startsWith("~/");
}

export function PathChip({ rawPath }: { rawPath: string }) {
  const openFileInInspector = useZetaStore((s) => s.openFileInInspector);
  const clean = rawPath.replace(/^"|"$/g, "").replace(/[\\/]+$/, "");
  const normalized = clean.replace(/\\/g, "/");
  const name = normalized.split("/").pop() || clean;
  const Icon = VIDEO_EXT_RE.test(name) ? Film : IMAGE_EXT_RE.test(name) ? ImageIcon : CODE_EXT_RE.test(name) ? FileCode2 : Folder;

  return (
    <button
      type="button"
      title={clean}
      onClick={() => (isAbsolutePath(clean) ? void openLocalPath(clean) : openFileInInspector(normalized.replace(/^\.\//, "")))}
      className="inline-flex items-center gap-1 mx-0.5 px-1.5 py-[1px] rounded-[5px] bg-accent-soft/80 hover:bg-accent/25 text-accent font-mono text-[13px] transition-colors duration-150 cursor-pointer align-baseline max-w-full"
    >
      <Icon className="h-3 w-3 shrink-0 opacity-85" />
      <span className="truncate max-w-[260px]">{name}</span>
    </button>
  );
}

export function UrlChip({ url, label }: { url: string; label?: string }) {
  let text = label;
  if (!text) {
    try {
      const u = new URL(url);
      text = `${u.hostname}${u.pathname.length > 1 ? u.pathname : ""}`;
    } catch {
      text = url;
    }
  }
  return (
    <button
      type="button"
      title={url}
      onClick={() => void openExternalUrl(url)}
      className="inline-flex items-center gap-1 mx-0.5 px-1.5 py-[1px] rounded-[5px] bg-raised hover:bg-raised-hover text-ink/90 hover:text-ink text-[13px] underline-offset-2 hover:underline transition-colors duration-150 cursor-pointer align-baseline max-w-full"
    >
      <Globe className="h-3 w-3 shrink-0 text-accent" />
      <span className="truncate max-w-[280px]">{text}</span>
    </button>
  );
}

/** Turns URLs, markdown links and file paths inside plain text into clickable chips. */
export function linkifyRefs(text: string, keyPrefix: string): ReactNode[] {
  const parts = text.split(REF_RE);
  return parts.map((part, i) => {
    if (!part) return null;
    const key = `${keyPrefix}-${i}`;
    if (i % 2 === 1) {
      const md = part.match(MD_LINK_RE);
      if (md) return <UrlChip key={key} url={md[2]} label={md[1]} />;
      if (URL_ONLY_RE.test(part)) return <UrlChip key={key} url={part} />;
      return <PathChip key={key} rawPath={part} />;
    }
    return <span key={key}>{part}</span>;
  });
}

/** Whether a `code` span is really a path worth turning into a chip. */
export function looksLikePath(inner: string): boolean {
  if (/\s/.test(inner) && !/^[A-Za-z]:[\\/]/.test(inner)) return false;
  return isAbsolutePath(inner) || (/[\\/]/.test(inner) && /\.[A-Za-z0-9]{1,8}$/.test(inner)) || CODE_EXT_RE.test(inner);
}

/** A sent user message: attachments as chips on top, then the text with inline chips. */
export function UserMessageBody({ text }: { text: string }) {
  const { body, attachments } = parseUserMessage(text);
  return (
    <div className="space-y-2">
      <AttachmentChipList attachments={attachments} />
      {body && (
        <p className="text-[15px] leading-[1.65] tracking-[-0.006em] whitespace-pre-wrap break-words">
          {linkifyRefs(body, "u")}
        </p>
      )}
    </div>
  );
}
