import { ExternalLink, FileCode2, FileMinus2, FilePlus2 } from "lucide-react";
import { Badge, Button } from "../../components/ui";
import type { FileChange } from "../../core/contracts/types";
import { useSettingsStore } from "../../core/store/useSettingsStore";
import { useZetaStore } from "../../core/store/useZetaStore";

interface FileChangeCardProps {
  file: FileChange;
}

export function FileChangeCard({ file }: FileChangeCardProps) {
  const openFileInInspector = useZetaStore((s) => s.openFileInInspector);
  const showToast = useZetaStore((s) => s.showToast);
  const defaultEditor = useSettingsStore((s) => s.defaultEditor);

  const Icon =
    file.kind === "created"
      ? FilePlus2
      : file.kind === "deleted"
        ? FileMinus2
        : FileCode2;

  const badgeVariant =
    file.kind === "created"
      ? "success"
      : file.kind === "deleted"
        ? "danger"
        : "warning";

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => openFileInInspector(file.path)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          openFileInInspector(file.path);
        }
      }}
      className="group flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 px-3 py-2 rounded-xl border border-edge bg-shell hover:bg-raised hover:border-edge-strong transition-all duration-150 cursor-pointer"
    >
      <div className="flex items-center gap-2.5 min-w-0 flex-1">
        <span className="flex items-center justify-center h-7 w-7 rounded-lg bg-raised group-hover:bg-accent-soft text-muted group-hover:text-accent transition-colors duration-150 shrink-0">
          <Icon className="h-3.5 w-3.5" />
        </span>
        <div className="min-w-0 flex-1 flex items-center gap-2">
          <span className="font-mono text-[12.5px] font-medium text-ink group-hover:text-accent transition-colors duration-150 truncate">
            {file.path}
          </span>
          <Badge variant={badgeVariant} className="capitalize shrink-0">
            {file.kind}
          </Badge>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0 ml-auto">
        <div className="flex items-center gap-1 font-mono text-[11.5px]">
          {file.additions > 0 && (
            <span className="px-1.5 py-0.5 rounded bg-success-soft text-success">
              +{file.additions}
            </span>
          )}
          {file.deletions > 0 && (
            <span className="px-1.5 py-0.5 rounded bg-danger-soft text-danger">
              -{file.deletions}
            </span>
          )}
        </div>

        <Button
          variant="ghost"
          size="xs"
          title={`Open in ${defaultEditor}`}
          className="opacity-70 group-hover:opacity-100"
          onClick={(e) => {
            e.stopPropagation();
            showToast(`Opening ${file.path} in ${defaultEditor} (Phase 2 Tauri command)`);
          }}
        >
          <ExternalLink className="h-3.5 w-3.5" />
        </Button>
      </div>
    </div>
  );
}
