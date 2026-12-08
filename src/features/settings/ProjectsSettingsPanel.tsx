import { useEffect, useMemo, useRef, useState } from "react";
import {
  AddFolderIcon as FolderPlus,
  BranchingPathsUpIcon as GitBranch,
} from "@solar-icons/react/linear";
import {
  Check,
  ExternalLink,
  FolderOpen,
  MoreHorizontal,
  Palette,
  Pencil,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { Badge, Button, Input } from "../../components/ui";
import type { Project } from "../../core/contracts/types";
import { useDeviceStore } from "../../core/store/useDeviceStore";
import { useSettingsStore } from "../../core/store/useSettingsStore";
import { useZetaStore } from "../../core/store/useZetaStore";
import { cn } from "../../lib/cn";
import { tx, useT } from "../../lib/i18n";
import { openInExternalEditor, showInExplorerNative } from "../../lib/tauri";
import { CloneFolderRow } from "./CloneFolderRow";

const AVATAR_COLOR_MAP: Record<string, string> = {
  teal: "bg-accent/20 text-accent border-accent/35",
  sky: "bg-info-soft text-info border-info/35",
  emerald: "bg-success-soft text-success border-success/35",
  amber: "bg-warning-soft text-warning border-warning/35",
  rose: "bg-danger-soft text-danger border-danger/35",
  muted: "bg-raised text-ink border-edge-strong",
};

const AVATAR_COLORS = Object.keys(AVATAR_COLOR_MAP);

const QUICK_ICONS = ["", "⚡", "🚀", "🧩", "🛠️", "📦", "🌐", "🤖", "🎮", "📱"];

function pickAutoColor(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return AVATAR_COLORS[hash % AVATAR_COLORS.length] ?? "teal";
}

function ProjectAvatar({ project }: { project: Project }) {
  const colorKey = project.color && AVATAR_COLOR_MAP[project.color]
    ? project.color
    : pickAutoColor(project.name);
  const glyph = project.icon?.trim() || project.name.trim().charAt(0).toUpperCase() || "P";

  return (
    <div
      className={cn(
        "flex items-center justify-center h-9 w-9 rounded-lg border font-semibold text-sm shrink-0 select-none",
        AVATAR_COLOR_MAP[colorKey],
      )}
    >
      {glyph}
    </div>
  );
}

export function ProjectsSettingsPanel() {
  const t = useT();
  const hostName = useDeviceStore((s) => s.hostName);
  const projects = useZetaStore((s) => s.projects);
  const threads = useZetaStore((s) => s.threads);
  const createThread = useZetaStore((s) => s.createThread);
  const setAddProjectModalOpen = useZetaStore((s) => s.setAddProjectModalOpen);
  const renameProject = useZetaStore((s) => s.renameProject);
  const updateProjectAppearance = useZetaStore((s) => s.updateProjectAppearance);
  const removeProject = useZetaStore((s) => s.removeProject);
  const showToast = useZetaStore((s) => s.showToast);
  const defaultEditor = useSettingsStore((s) => s.defaultEditor);

  const [query, setQuery] = useState("");
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [iconPickerId, setIconPickerId] = useState<string | null>(null);
  const menuContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!openMenuId) return;
    const onPointerDown = (e: MouseEvent) => {
      if (
        menuContainerRef.current &&
        !menuContainerRef.current.contains(e.target as Node)
      ) {
        setOpenMenuId(null);
      }
    };
    window.addEventListener("mousedown", onPointerDown);
    return () => window.removeEventListener("mousedown", onPointerDown);
  }, [openMenuId]);

  const sessionCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const t of Object.values(threads)) {
      map[t.projectId] = (map[t.projectId] ?? 0) + 1;
    }
    return map;
  }, [threads]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return projects;
    return projects.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.path.toLowerCase().includes(q) ||
        p.gitBranch.toLowerCase().includes(q),
    );
  }, [projects, query]);

  const commitRename = (projectId: string) => {
    const trimmed = renameDraft.trim();
    if (trimmed) {
      renameProject(projectId, trimmed);
      showToast(`Renamed project to "${trimmed}"`);
    }
    setRenamingId(null);
  };

  return (
    <div className="space-y-5">
      {/* Header matching clean Zeron Projects layout */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold text-ink">{t("settings.projects.title")}</h1>
          <p className="text-xs text-muted mt-1">
            {t("settings.projects.subtitle")}
          </p>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <div className="flex-1 sm:w-52">
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("settings.projects.find")}
              leadingIcon={<Search className="h-3.5 w-3.5" />}
              className="h-8 bg-shell/70"
            />
          </div>
          <Button
            variant="primary"
            size="sm"
            onClick={() => setAddProjectModalOpen(true)}
            className="shrink-0"
          >
            <FolderPlus className="h-3.5 w-3.5" />
            <span>{t("settings.projects.add")}</span>
          </Button>
        </div>
      </div>

      <CloneFolderRow />

      {/* Device Group Header */}
      <div className="space-y-2">
        <div className="flex items-center gap-2 px-1">
          <span className="font-mono text-[11px] font-medium uppercase tracking-wider text-muted">
            {hostName}
          </span>
          <Badge variant="muted" className="text-[10px]">
            {t("settings.projects.thisDevice")}
          </Badge>
        </div>

        <div className="divide-y divide-edge/70 rounded-xl border border-edge bg-card/55">
          {filtered.length === 0 ? (
            <div className="px-4 py-10 text-center text-xs text-faint">
              {projects.length === 0
                ? "No projects yet. Click Add project to open a local folder or clone from GitHub."
                : `No projects matching "${query.trim()}".`}
            </div>
          ) : (
            filtered.map((proj) => {
              const count = sessionCounts[proj.id] ?? 0;
              const sessionLabel =
                count === 0
                  ? "No sessions"
                  : count === 1
                    ? "1 session"
                    : `${count} sessions`;
              const isRenaming = renamingId === proj.id;
              const isMenuOpen = openMenuId === proj.id;
              const isIconOpen = iconPickerId === proj.id;

              return (
                <div
                  key={proj.id}
                  className="group relative px-4 py-3 hover:bg-raised/35 transition-colors"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <ProjectAvatar project={proj} />
                      <div className="min-w-0 flex-1">
                        {isRenaming ? (
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              commitRename(proj.id);
                            }}
                            className="flex items-center gap-1.5"
                          >
                            <input
                              type="text"
                              autoFocus
                              value={renameDraft}
                              onChange={(e) => setRenameDraft(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === "Escape") setRenamingId(null);
                              }}
                              className="h-7 px-2 rounded-md bg-bg border border-accent/60 text-xs text-ink focus:outline-none w-48 max-w-full"
                            />
                            <button
                              type="submit"
                              title={tx("Save name")}
                              className="p-1 rounded-md bg-accent/15 text-accent hover:bg-accent/25 cursor-pointer"
                            >
                              <Check className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setRenamingId(null)}
                              title={tx("Cancel")}
                              className="p-1 rounded-md text-faint hover:text-ink hover:bg-raised cursor-pointer"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </form>
                        ) : (
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-[13.5px] font-medium text-ink truncate">
                              {proj.name}
                            </span>
                            <Badge variant="muted" className="text-[10px] shrink-0 hidden sm:inline-flex">
                              <GitBranch className="h-2.5 w-2.5" />
                              {proj.gitBranch}
                            </Badge>
                          </div>
                        )}
                        <div className="flex items-center gap-1.5 text-[11.5px] text-faint mt-0.5 min-w-0">
                          <span className="shrink-0">{sessionLabel}</span>
                          <span className="opacity-45 shrink-0">·</span>
                          <span
                            title={proj.path}
                            className="font-mono text-[11px] truncate"
                          >
                            {proj.path}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <Button
                        variant="secondary"
                        size="xs"
                        onClick={() => void createThread(proj.id)}
                        className="opacity-90 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 transition-opacity"
                      >
                        {t("settings.projects.newChat")}
                      </Button>

                      <div className="relative" ref={isMenuOpen ? menuContainerRef : undefined}>
                        <button
                          type="button"
                          onClick={() =>
                            setOpenMenuId((cur) => (cur === proj.id ? null : proj.id))
                          }
                          aria-label={`Project actions for ${proj.name}`}
                          className={cn(
                            "flex items-center justify-center h-7 w-7 rounded-lg text-muted hover:text-ink hover:bg-raised transition-colors cursor-pointer",
                            isMenuOpen && "bg-raised text-ink",
                          )}
                        >
                          <MoreHorizontal className="h-4 w-4" />
                        </button>

                        {isMenuOpen && (
                          <div className="absolute right-0 top-full mt-1 z-40 w-48 rounded-xl border border-edge-strong bg-overlay backdrop-blur-2xl shadow-2xl p-1 text-xs">
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenuId(null);
                                setRenameDraft(proj.name);
                                setRenamingId(proj.id);
                              }}
                              className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-ink hover:bg-raised transition-colors cursor-pointer"
                            >
                              <Pencil className="h-3.5 w-3.5 text-muted" />
                              <span>{t("settings.projects.rename")}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenuId(null);
                                setIconPickerId((cur) => (cur === proj.id ? null : proj.id));
                              }}
                              className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-ink hover:bg-raised transition-colors cursor-pointer"
                            >
                              <Palette className="h-3.5 w-3.5 text-muted" />
                              <span>{t("settings.projects.changeIcon")}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenuId(null);
                                void showInExplorerNative(proj.path)
                                  .then((ok) => {
                                    if (!ok) {
                                      showToast(tx("Show in Explorer requires the desktop app"));
                                    }
                                  })
                                  .catch((err) =>
                                    showToast(`Explorer error: ${String(err)}`),
                                  );
                              }}
                              className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-ink hover:bg-raised transition-colors cursor-pointer"
                            >
                              <FolderOpen className="h-3.5 w-3.5 text-muted" />
                              <span>{t("settings.projects.showExplorer")}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenuId(null);
                                void openInExternalEditor(proj.path, defaultEditor).catch((err) =>
                                  showToast(`Editor error: ${String(err)}`),
                                );
                              }}
                              className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-ink hover:bg-raised transition-colors cursor-pointer"
                            >
                              <ExternalLink className="h-3.5 w-3.5 text-muted" />
                              <span className="capitalize">Open in {defaultEditor}</span>
                            </button>

                            <div className="my-1 h-px bg-edge/70" />

                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenuId(null);
                                removeProject(proj.id);
                                showToast(`Removed "${proj.name}" from ZetaCode`);
                              }}
                              className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-danger hover:bg-danger-soft transition-colors cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>{t("settings.projects.remove")}</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Inline Icon & Color Picker */}
                  {isIconOpen && (
                    <div className="mt-3 pt-3 border-t border-edge/60 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] text-faint mr-1">{tx("Color:")}</span>
                        {AVATAR_COLORS.map((colorKey) => (
                          <button
                            key={colorKey}
                            type="button"
                            onClick={() =>
                              updateProjectAppearance(proj.id, proj.icon, colorKey)
                            }
                            className={cn(
                              "h-6 w-6 rounded-md border text-[10px] font-semibold uppercase cursor-pointer transition-transform",
                              AVATAR_COLOR_MAP[colorKey],
                              proj.color === colorKey && "ring-2 ring-accent scale-105",
                            )}
                          >
                            {colorKey[0]}
                          </button>
                        ))}
                      </div>

                      <div className="flex flex-wrap items-center gap-1">
                        <span className="text-[11px] text-faint mr-1">{tx("Icon:")}</span>
                        {QUICK_ICONS.map((glyph) => (
                          <button
                            key={glyph || "letter"}
                            type="button"
                            onClick={() =>
                              updateProjectAppearance(proj.id, glyph || undefined, proj.color)
                            }
                            title={glyph ? `Use ${glyph}` : "Use first letter"}
                            className={cn(
                              "h-6 min-w-6 px-1.5 rounded-md border text-xs cursor-pointer transition-colors",
                              (proj.icon ?? "") === glyph
                                ? "border-accent bg-accent/15 text-ink"
                                : "border-edge bg-shell text-muted hover:text-ink",
                            )}
                          >
                            {glyph || proj.name.charAt(0).toUpperCase()}
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() => setIconPickerId(null)}
                          className="ml-1 px-2 py-0.5 rounded-md text-[11px] text-faint hover:text-ink hover:bg-raised cursor-pointer"
                        >
                          {tx("Done")}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
