import { invoke } from "@tauri-apps/api/core";
import { FolderOpen } from "lucide-react";
import { GitHubIcon } from "../../components/ui";
import { useSettingsStore } from "../../core/store/useSettingsStore";
import { tx } from "../../lib/i18n";
import { isTauriRuntime } from "../../lib/tauri";

/** Where GitHub clones land; shared by the wizard, the Add project dialog and this panel. */
export function CloneFolderRow() {
  const dir = useSettingsStore((s) => s.cloneParentDir);
  const setDir = useSettingsStore((s) => s.setCloneParentDir);

  const pick = async () => {
    if (!isTauriRuntime()) return;
    const info = await invoke<{ path: string } | null>("pick_local_folder").catch(() => null);
    if (info?.path) setDir(info.path);
  };

  return (
    <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4 px-4 py-3 rounded-xl border border-edge bg-card/55">
      <div className="flex items-center gap-2 min-w-0 sm:w-56 shrink-0">
        <GitHubIcon size={14} />
        <div className="min-w-0">
          <div className="text-[13px] font-medium text-ink">{tx("Clone GitHub repos into")}</div>
          <div className="text-[11.5px] text-faint">{tx("Empty uses ~/Projects")}</div>
        </div>
      </div>
      <div className="relative flex-1 min-w-0">
        <input
          value={dir}
          onChange={(e) => setDir(e.target.value)}
          placeholder="~/Projects"
          className="w-full h-9 pl-3 pr-10 rounded-lg bg-shell/70 border border-edge font-mono text-xs text-ink placeholder:text-faint focus:outline-none focus:border-accent/60"
        />
        <button
          type="button"
          onClick={() => void pick()}
          aria-label={tx("Choose folder")}
          className="absolute right-1 top-1/2 -translate-y-1/2 flex items-center justify-center h-7 w-7 rounded-md text-muted hover:text-accent hover:bg-raised transition-colors cursor-pointer"
        >
          <FolderOpen className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
