import { memo, useEffect, useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { Check, Copy, ExternalLink, FileText, Globe, Image as ImageIcon, X } from "lucide-react";
import { Modal } from "../../components/ui";
import { useZetaStore } from "../../core/store/useZetaStore";
import { cn } from "../../lib/cn";
import { tx } from "../../lib/i18n";
import { isTauriRuntime, openPathDefaultNative, readImageDataUrlNative } from "../../lib/tauri";
import type { ComposerAttachment } from "./composerAttachments";

/** Opens a local path: project files in the inspector, anything else with the OS default app. */
export async function openLocalPath(path: string): Promise<void> {
  const state = useZetaStore.getState();
  const thread = state.activeThreadId ? state.threads[state.activeThreadId] : undefined;
  const project = state.projects.find((p) => p.id === thread?.projectId);
  const norm = (p: string) => p.replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();
  if (project?.path && norm(path).startsWith(`${norm(project.path)}/`)) {
    state.openFileInInspector(path.replace(/\\/g, "/").slice(project.path.replace(/\\/g, "/").replace(/\/+$/, "").length + 1));
    return;
  }
  try {
    await openPathDefaultNative(path);
  } catch (err) {
    void navigator.clipboard?.writeText(path);
    state.showToast(`${tx("Could not open, path copied")}: ${String(err)}`);
  }
}

export async function openExternalUrl(url: string): Promise<void> {
  if (isTauriRuntime()) await openUrl(url);
  else window.open(url, "_blank", "noopener,noreferrer");
}

/** Lazily loads a thumbnail for an image path (desktop only). */
function useImagePreview(att: ComposerAttachment): string | null {
  const initial = att.kind === "image" ? (att.previewUrl ?? null) : null;
  const [url, setUrl] = useState<string | null>(initial);
  const path = att.kind === "image" ? att.path : null;
  useEffect(() => {
    if (!path || initial) return;
    let alive = true;
    void readImageDataUrlNative(path).then((u) => alive && setUrl(u));
    return () => {
      alive = false;
    };
  }, [path, initial]);
  return url;
}

function PreviewModal({ att, imageUrl, onClose }: { att: ComposerAttachment; imageUrl: string | null; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const copyText = att.kind === "paste" ? att.content : att.kind === "link" ? att.url : att.path;
  return (
    <Modal open onClose={onClose} ariaLabel={att.name} className="max-w-3xl">
      <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-edge">
        <div className="min-w-0">
          <div className="text-sm font-medium text-ink truncate">{att.name}</div>
          <div className="font-mono text-[11px] text-faint truncate">
            {att.kind === "paste" ? `${att.lines} ${tx("lines")} · ${att.content.length.toLocaleString()} ${tx("characters")}` : copyText}
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard?.writeText(copyText);
              setCopied(true);
              window.setTimeout(() => setCopied(false), 1500);
            }}
            className="inline-flex items-center gap-1 h-8 px-2 rounded-lg text-xs text-muted hover:text-ink hover:bg-raised transition-colors cursor-pointer"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-success" /> : <Copy className="h-3.5 w-3.5" />}
            <span>{tx("Copy")}</span>
          </button>
          {att.kind !== "paste" && (
            <button
              type="button"
              onClick={() => void (att.kind === "link" ? openExternalUrl(att.url) : openLocalPath(att.path))}
              className="inline-flex items-center gap-1 h-8 px-2 rounded-lg text-xs text-muted hover:text-ink hover:bg-raised transition-colors cursor-pointer"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>{tx("Open")}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label={tx("Close")}
            className="flex items-center justify-center h-8 w-8 rounded-lg text-faint hover:text-ink hover:bg-raised transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
      <div className="max-h-[65vh] overflow-auto p-4">
        {att.kind === "image" ? (
          imageUrl ? (
            <img src={imageUrl} alt={att.name} className="mx-auto max-w-full rounded-lg border border-edge" />
          ) : (
            <div className="text-xs text-faint">{tx("Preview not available")}</div>
          )
        ) : (
          <pre className="font-mono text-[12px] leading-relaxed text-ink/90 whitespace-pre-wrap break-words">{copyText}</pre>
        )}
      </div>
    </Modal>
  );
}

interface AttachmentChipProps {
  att: ComposerAttachment;
  /** Shown in the composer: lets the user drop the attachment before sending. */
  onRemove?: () => void;
}

/** One attachment as a compact, clickable chip; clicking previews (images/text) or opens it. */
export const AttachmentChip = memo(function AttachmentChip({ att, onRemove }: AttachmentChipProps) {
  const [open, setOpen] = useState(false);
  const imageUrl = useImagePreview(att);
  const Icon = att.kind === "image" ? ImageIcon : att.kind === "link" ? Globe : FileText;
  const detail =
    att.kind === "paste" ? `${att.lines} ${tx("lines")}` : att.kind === "link" ? tx("link") : null;

  const onClick = () => {
    if (att.kind === "file") void openLocalPath(att.path);
    else setOpen(true);
  };

  return (
    <>
      <span
        className={cn(
          "group/chip inline-flex items-center gap-1.5 max-w-full h-8 pl-1 pr-1 rounded-lg border border-edge bg-terminal/90 text-[12px] text-ink/90",
          "hover:border-edge-strong transition-colors duration-150",
        )}
      >
        <button
          type="button"
          onClick={onClick}
          title={att.kind === "paste" ? att.name : att.kind === "link" ? att.url : att.path}
          className="inline-flex items-center gap-1.5 min-w-0 h-full pl-0.5 pr-1 cursor-pointer"
        >
          {att.kind === "image" && imageUrl ? (
            <img src={imageUrl} alt="" className="h-6 w-6 rounded-md object-cover border border-edge shrink-0" />
          ) : (
            <span className="flex items-center justify-center h-6 w-6 rounded-md bg-raised shrink-0">
              <Icon className="h-3.5 w-3.5 text-accent" />
            </span>
          )}
          <span className="truncate max-w-[200px] font-mono">{att.name}</span>
          {detail && <span className="text-[10.5px] text-faint shrink-0">{detail}</span>}
        </button>
        {onRemove && (
          <button
            type="button"
            onClick={onRemove}
            aria-label={`${tx("Remove")} ${att.name}`}
            className="flex items-center justify-center h-6 w-6 rounded-md text-faint hover:text-ink hover:bg-raised transition-colors cursor-pointer shrink-0"
          >
            <X className="h-3 w-3" />
          </button>
        )}
      </span>
      {open && <PreviewModal att={att} imageUrl={imageUrl} onClose={() => setOpen(false)} />}
    </>
  );
});

export function AttachmentChipList({
  attachments,
  onRemove,
  className,
}: {
  attachments: ComposerAttachment[];
  onRemove?: (id: string) => void;
  className?: string;
}) {
  if (attachments.length === 0) return null;
  return (
    <div className={cn("flex flex-wrap items-center gap-1.5 min-w-0", className)}>
      {attachments.map((a) => (
        <AttachmentChip key={a.id} att={a} onRemove={onRemove ? () => onRemove(a.id) : undefined} />
      ))}
    </div>
  );
}
