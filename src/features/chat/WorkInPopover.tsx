import { useEffect, useRef } from "react";
import { Folder, FolderPlus, GitFork, Monitor, Sparkles } from "lucide-react";
import type { Project, Thread } from "../../core/contracts/types";
import { useDeviceStore } from "../../core/store/useDeviceStore";
import { useZetaStore } from "../../core/store/useZetaStore";
import { tx } from "../../lib/i18n";

interface WorkInPopoverProps {
  open: boolean;
  onClose: () => void;
  thread: Thread;
  project?: Project;
}

/**
 * Zeron-style "Work in" popover showing device, active project, and checkout/worktree mode.
 */
export function WorkInPopover({
  open,
  onClose,
  thread,
  project,
}: WorkInPopoverProps) {
  const ref = useRef<HTMLDivElement>(null);
  const setAddProjectModalOpen = useZetaStore((s) => s.setAddProjectModalOpen);
  const hostName = useDeviceStore((s) => s.hostName);

  useEffect(() => {
    if (!open) return;
    const onMouseDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("mousedown", onMouseDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      ref={ref}
      className="absolute left-0 sm:left-24 bottom-full mb-2.5 z-40 w-[260px] rounded-2xl border border-edge-strong bg-overlay backdrop-blur-2xl shadow-2xl overflow-hidden p-2 space-y-1"
    >
      <div className="px-2.5 py-1 text-[11px] font-medium text-faint">{tx("Work in")}</div>

      <div className="flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs text-muted">
        <Monitor className="h-3.5 w-3.5 text-faint shrink-0" />
        <span className="truncate font-mono">{hostName}</span>
      </div>

      <div className="flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs text-ink bg-raised/60">
        <Sparkles className="h-3.5 w-3.5 text-accent shrink-0" />
        <span className="truncate font-medium">{project?.name ?? "ZetaCode"}</span>
      </div>

      <div className="flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs text-muted">
        {thread.worktreePath ? (
          <>
            <GitFork className="h-3.5 w-3.5 text-accent shrink-0" />
            <span className="truncate">Git worktree ({thread.branch})</span>
          </>
        ) : (
          <>
            <Folder className="h-3.5 w-3.5 text-faint shrink-0" />
            <span className="truncate">Local checkout ({thread.branch})</span>
          </>
        )}
      </div>

      <div className="pt-1 mt-1 border-t border-edge">
        <button
          type="button"
          onClick={() => {
            onClose();
            setAddProjectModalOpen(true);
          }}
          className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs text-muted hover:text-ink hover:bg-raised transition-colors cursor-pointer"
        >
          <FolderPlus className="h-3.5 w-3.5 text-accent shrink-0" />
          <span>{tx("Open or import project…")}</span>
        </button>
      </div>
    </div>
  );
}
