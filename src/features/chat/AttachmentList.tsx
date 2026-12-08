import { memo, useState } from "react";
import { Image as ImageIcon, X } from "lucide-react";
import { cn } from "../../lib/cn";
import { tx } from "../../lib/i18n";
import { AttachmentChip, PreviewModal, useImagePreview } from "./AttachmentChips";
import type { ComposerAttachment } from "./composerAttachments";

type ImageAttachment = Extract<ComposerAttachment, { kind: "image" }>;

/** An image shows as its thumbnail only; the file name lives in the tooltip and the preview. */
const ImageTile = memo(function ImageTile({ att, onRemove }: { att: ImageAttachment; onRemove?: () => void }) {
  const [open, setOpen] = useState(false);
  const url = useImagePreview(att);
  return (
    <>
      <span className="group/tile relative inline-flex shrink-0">
        <button
          type="button"
          onClick={() => setOpen(true)}
          title={att.path}
          aria-label={att.name}
          className="flex items-center justify-center h-14 w-14 rounded-lg border border-edge bg-terminal/90 overflow-hidden hover:border-edge-strong transition-colors cursor-pointer"
        >
          {url ? (
            <img src={url} alt="" className="h-full w-full object-cover" />
          ) : (
            <ImageIcon className="h-4 w-4 text-faint" />
          )}
        </button>
        {onRemove && (
          <button
            type="button"
            onClick={onRemove}
            aria-label={`${tx("Remove")} ${att.name}`}
            className="absolute -top-1.5 -right-1.5 flex items-center justify-center h-5 w-5 rounded-full border border-edge-strong bg-overlay text-muted hover:text-ink opacity-0 group-hover/tile:opacity-100 focus-visible:opacity-100 transition-opacity cursor-pointer"
          >
            <X className="h-3 w-3" />
          </button>
        )}
      </span>
      {open && <PreviewModal att={att} imageUrl={url} onClose={() => setOpen(false)} />}
    </>
  );
});

/** Attachments with images on their own row of thumbnails, then text, file and link chips. */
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
  const images = attachments.filter((a): a is ImageAttachment => a.kind === "image");
  const others = attachments.filter((a) => a.kind !== "image");
  return (
    <div className={cn("flex flex-col gap-2 min-w-0", className)}>
      {images.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 pt-1.5 min-w-0">
          {images.map((a) => (
            <ImageTile key={a.id} att={a} onRemove={onRemove ? () => onRemove(a.id) : undefined} />
          ))}
        </div>
      )}
      {others.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          {others.map((a) => (
            <AttachmentChip key={a.id} att={a} onRemove={onRemove ? () => onRemove(a.id) : undefined} />
          ))}
        </div>
      )}
    </div>
  );
}
