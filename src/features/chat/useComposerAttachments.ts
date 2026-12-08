import { useCallback, useEffect, useRef, useState, type ClipboardEvent } from "react";
import { useZetaStore } from "../../core/store/useZetaStore";
import { tx } from "../../lib/i18n";
import { isTauriRuntime, saveChatAttachmentNative } from "../../lib/tauri";
import {
  attachmentId,
  classifyPastedText,
  linkAttachment,
  pasteAttachment,
  pathAttachment,
  type ComposerAttachment,
} from "./composerAttachments";

const IMAGE_MIME_EXT: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
  "image/bmp": "bmp",
};

async function fileToBase64(file: Blob): Promise<string> {
  const buf = new Uint8Array(await file.arrayBuffer());
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < buf.length; i += chunk) {
    binary += String.fromCharCode(...buf.subarray(i, i + chunk));
  }
  return btoa(binary);
}

/**
 * Composer attachment state: Ctrl+V images are saved to disk (agents open them by path), long
 * pastes become a chip that is still sent verbatim, a pasted path/URL becomes a chip, and files
 * dropped on the window (native Tauri drag-drop, which carries real paths) are attached too.
 */
export function useComposerAttachments() {
  const [attachments, setAttachments] = useState<ComposerAttachment[]>([]);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const pasteCount = useRef(0);
  const showToast = useZetaStore((s) => s.showToast);

  const add = useCallback((items: ComposerAttachment[]) => {
    setAttachments((prev) => {
      const seen = new Set(prev.map((a) => (a.kind === "paste" ? a.id : a.kind === "link" ? a.url : a.path)));
      return [...prev, ...items.filter((a) => a.kind === "paste" || !seen.has(a.kind === "link" ? a.url : a.path))];
    });
  }, []);

  const remove = useCallback((id: string) => {
    setAttachments((prev) => {
      const gone = prev.find((a) => a.id === id);
      if (gone?.kind === "image" && gone.previewUrl?.startsWith("blob:")) URL.revokeObjectURL(gone.previewUrl);
      return prev.filter((a) => a.id !== id);
    });
  }, []);

  const clear = useCallback(() => {
    setAttachments([]);
    pasteCount.current = 0;
  }, []);

  const onPaste = useCallback(
    (e: ClipboardEvent<HTMLTextAreaElement>) => {
      const images = Array.from(e.clipboardData.files).filter((f) => f.type in IMAGE_MIME_EXT);
      if (images.length > 0) {
        e.preventDefault();
        if (!isTauriRuntime()) {
          showToast(tx("Pasting images requires the ZetaCode desktop app"));
          return;
        }
        for (const file of images) {
          const previewUrl = URL.createObjectURL(file);
          void fileToBase64(file)
            .then((b64) => saveChatAttachmentNative(b64, IMAGE_MIME_EXT[file.type]))
            .then((path) =>
              add([{ id: attachmentId(), kind: "image", name: path.split(/[\\/]/).pop() ?? "image.png", path, previewUrl }]),
            )
            .catch((err) => {
              URL.revokeObjectURL(previewUrl);
              showToast(`${tx("Could not attach image")}: ${String(err)}`);
            });
        }
        return;
      }

      const text = e.clipboardData.getData("text/plain");
      const kind = classifyPastedText(text);
      if (kind === "plain") return;
      e.preventDefault();
      if (kind === "link") add([linkAttachment(text)]);
      else if (kind === "path") add([pathAttachment(text)]);
      else {
        pasteCount.current += 1;
        add([{ ...pasteAttachment(text, pasteCount.current), name: `${tx("Pasted text")} ${pasteCount.current}` }]);
      }
    },
    [add, showToast],
  );

  // Native drag & drop: in Tauri the webview gets real file paths (HTML5 drops only carry names)
  useEffect(() => {
    if (!isTauriRuntime()) return;
    let unlisten: (() => void) | undefined;
    let cancelled = false;
    void import("@tauri-apps/api/webview").then(({ getCurrentWebview }) =>
      getCurrentWebview()
        .onDragDropEvent((event) => {
          const p = event.payload;
          if (p.type === "enter" || p.type === "over") setIsDraggingFile(true);
          else if (p.type === "leave") setIsDraggingFile(false);
          else if (p.type === "drop") {
            setIsDraggingFile(false);
            if (p.paths.length) add(p.paths.map(pathAttachment));
          }
        })
        .then((fn) => {
          if (cancelled) fn();
          else unlisten = fn;
        }),
    );
    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, [add]);

  return { attachments, add, remove, clear, onPaste, isDraggingFile, setIsDraggingFile };
}
