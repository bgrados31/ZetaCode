import { useState } from "react";
import {
  ArrowLeft,
  Blocks,
  Cpu,
  FolderCode,
  FolderGit2,
  FolderOpen,
  FolderPlus,
  GitBranch,
  Info,
  Keyboard,
  Monitor,
  MoreHorizontal,
  Palette,
  Play,
  RotateCcw,
  Search,
  Sliders,
  Smartphone,
  Upload,
} from "lucide-react";
import {
  AsciiMatrixSurface,
  BACKDROP_VARIANTS,
  Badge,
  Button,
  Card,
  DecodeText,
  HoverGlideList,
  Input,
  Kbd,
  ZetaLogo,
} from "../../components/ui";
import { probeT3Server, type T3ProbeResult } from "../../core/adapters/t3";
import {
  useSettingsStore,
  type AccentPreset,
  type BackdropPreference,
  type DensityMode,
  type ExternalEditor,
  type FontSizeMode,
  type ThemeMode,
} from "../../core/store/useSettingsStore";
import { useZetaStore, type SettingsSectionId } from "../../core/store/useZetaStore";
import { BUILT_IN_THEMES, type BuiltInThemePreset } from "../../core/themes/presets";
import { cn } from "../../lib/cn";
import { ensureLocalDaemon, openZetaDataFolder } from "../../lib/tauri";
import { McpServersPanel } from "./McpServersPanel";
import { ProvidersPanel } from "./ProvidersPanel";

type SettingsSection = SettingsSectionId;

const ACCENTS: { id: AccentPreset; label: string }[] = [
  { id: "teal", label: "Phosphor Teal" },
  { id: "emerald", label: "Matrix Emerald" },
  { id: "violet", label: "Violet" },
  { id: "sky", label: "Sky" },
  { id: "amber", label: "Amber" },
  { id: "rose", label: "Rose" },
];

interface NavGroup {
  label?: string;
  items: { id: SettingsSection; label: string; icon: typeof Palette }[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    items: [
      { id: "general", label: "General & Desktop", icon: Monitor },
      { id: "appearance", label: "Appearance", icon: Sliders },
      { id: "shortcuts", label: "Shortcuts", icon: Keyboard },
    ],
  },
  {
    label: "Workspace",
    items: [
      { id: "projects", label: "Projects", icon: FolderGit2 },
      { id: "workspace", label: "Editor & Git", icon: FolderCode },
    ],
  },
  {
    label: "Engine & Agents",
    items: [
      { id: "providers", label: "Providers & Handoff", icon: Cpu },
      { id: "mcp", label: "MCP Servers", icon: Blocks },
      { id: "remote", label: "Remote / iOS", icon: Smartphone },
    ],
  },
  {
    label: "Customize",
    items: [
      { id: "themes", label: "Themes", icon: Palette },
      { id: "about", label: "About & Data", icon: Info },
    ],
  },
];

function ThemePreviewSwatch({ preset }: { preset: BuiltInThemePreset }) {
  const hasLight = Boolean(preset.light);
  return (
    <div className="flex h-9 w-14 rounded-lg border border-edge overflow-hidden shrink-0">
      {hasLight && preset.light ? (
        <>
          <div
            className="w-1/2 h-full p-1 flex flex-col justify-between"
            style={{ backgroundColor: preset.light.bg }}
          >
            <div className="space-y-0.5">
              <div
                className="h-1 w-4 rounded-full"
                style={{ backgroundColor: preset.light.ink }}
              />
              <div
                className="h-1 w-3 rounded-full opacity-50"
                style={{ backgroundColor: preset.light.muted }}
              />
            </div>
            <div className="flex gap-0.5">
              {preset.previewDots.slice(0, 3).map((c, i) => (
                <span
                  key={i}
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          </div>
          <div
            className="w-1/2 h-full p-1 flex flex-col justify-between"
            style={{ backgroundColor: preset.dark.bg }}
          >
            <div className="space-y-0.5">
              <div
                className="h-1 w-4 rounded-full"
                style={{ backgroundColor: preset.dark.ink }}
              />
              <div
                className="h-1 w-3 rounded-full opacity-50"
                style={{ backgroundColor: preset.dark.muted }}
              />
            </div>
            <div className="flex gap-0.5">
              {preset.previewDots.slice(0, 3).map((c, i) => (
                <span
                  key={i}
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          </div>
        </>
      ) : (
        <div
          className="w-full h-full p-1.5 flex flex-col justify-between"
          style={{ backgroundColor: preset.dark.bg }}
        >
          <div className="space-y-1">
            <div
              className="h-1 w-7 rounded-full"
              style={{ backgroundColor: preset.dark.ink }}
            />
            <div
              className="h-1 w-5 rounded-full opacity-50"
              style={{ backgroundColor: preset.dark.muted }}
            />
          </div>
          <div className="flex gap-1">
            {preset.previewDots.map((c, i) => (
              <span
                key={i}
                className="h-1.5 w-1.5 rounded-full"
                style={{ backgroundColor: c }}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function SettingsView() {
  const section = useZetaStore((s) => s.settingsSection);
  const openSettings = useZetaStore((s) => s.openSettings);
  const setSection = (next: SettingsSection) => openSettings(next);
  const [navSearch, setNavSearch] = useState("");
  const [themeSearch, setThemeSearch] = useState("");
  const [themeTab, setThemeTab] = useState<"all" | "built-in" | "yours">("all");
  const [probeResult, setProbeResult] = useState<T3ProbeResult | null>(null);
  const [probing, setProbing] = useState(false);

  const setActiveView = useZetaStore((s) => s.setActiveView);
  const switchBackend = useZetaStore((s) => s.switchBackend);
  const adapterId = useZetaStore((s) => s.adapter.id);
  const setAddProjectModalOpen = useZetaStore((s) => s.setAddProjectModalOpen);
  const createThread = useZetaStore((s) => s.createThread);
  const projects = useZetaStore((s) => s.projects);
  const showToast = useZetaStore((s) => s.showToast);

  const theme = useSettingsStore((s) => s.theme);
  const themePresetId = useSettingsStore((s) => s.themePresetId);
  const accent = useSettingsStore((s) => s.accent);
  const density = useSettingsStore((s) => s.density);
  const fontSize = useSettingsStore((s) => s.fontSize);
  const defaultEditor = useSettingsStore((s) => s.defaultEditor);
  const autoOpenDiffs = useSettingsStore((s) => s.autoOpenDiffs);
  const defaultWorktrees = useSettingsStore((s) => s.defaultWorktrees);
  const t3IosPairingEnabled = useSettingsStore((s) => s.t3IosPairingEnabled);
  const tailscaleAddress = useSettingsStore((s) => s.tailscaleAddress);
  const backendMode = useSettingsStore((s) => s.backendMode);
  const t3AuthToken = useSettingsStore((s) => s.t3AuthToken);
  const soundEffects = useSettingsStore((s) => s.soundEffects);
  const closeToTray = useSettingsStore((s) => s.closeToTray);
  const matrixEffects = useSettingsStore((s) => s.matrixEffects);
  const backdropPreference = useSettingsStore((s) => s.backdropPreference);

  const setTheme = useSettingsStore((s) => s.setTheme);
  const setBackendMode = useSettingsStore((s) => s.setBackendMode);
  const setT3AuthToken = useSettingsStore((s) => s.setT3AuthToken);
  const setSoundEffects = useSettingsStore((s) => s.setSoundEffects);
  const setCloseToTray = useSettingsStore((s) => s.setCloseToTray);
  const setMatrixEffects = useSettingsStore((s) => s.setMatrixEffects);
  const setBackdropPreference = useSettingsStore((s) => s.setBackdropPreference);
  const resetSettings = useSettingsStore((s) => s.resetSettings);
  const setThemePresetId = useSettingsStore((s) => s.setThemePresetId);
  const setAccent = useSettingsStore((s) => s.setAccent);
  const setDensity = useSettingsStore((s) => s.setDensity);
  const setFontSize = useSettingsStore((s) => s.setFontSize);
  const setDefaultEditor = useSettingsStore((s) => s.setDefaultEditor);
  const setAutoOpenDiffs = useSettingsStore((s) => s.setAutoOpenDiffs);
  const setDefaultWorktrees = useSettingsStore((s) => s.setDefaultWorktrees);
  const setT3IosPairingEnabled = useSettingsStore((s) => s.setT3IosPairingEnabled);
  const setTailscaleAddress = useSettingsStore((s) => s.setTailscaleAddress);

  const navQuery = navSearch.trim().toLowerCase();
  const filteredThemes = BUILT_IN_THEMES.filter((t) => {
    if (themeTab === "yours") return t.source === "custom";
    const q = themeSearch.trim().toLowerCase();
    return !q || t.name.toLowerCase().includes(q) || t.subtitle.toLowerCase().includes(q);
  });

  return (
    <section className="flex flex-1 min-w-0 h-full bg-bg overflow-hidden">
      {/* Zeron-style Left Settings Sidebar */}
      <aside className="hidden md:flex flex-col w-[240px] shrink-0 border-r border-edge bg-shell h-full select-none">
        <div className="p-2.5 space-y-2 border-b border-edge/70">
          <button
            type="button"
            onClick={() => setActiveView("chat")}
            className="w-full flex items-center gap-2 px-2 h-8 rounded-lg text-xs font-medium text-muted hover:text-ink hover:bg-raised transition-colors cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to chats</span>
          </button>

          <Input
            value={navSearch}
            onChange={(e) => setNavSearch(e.target.value)}
            placeholder="Search settings"
            leadingIcon={<Search className="h-3.5 w-3.5" />}
            trailing={<Kbd>Ctrl F</Kbd>}
            className="h-8 bg-bg/60"
          />
        </div>

        <nav className="flex-1 overflow-y-auto p-2">
          <HoverGlideList className="space-y-4">
            {NAV_GROUPS.map((group, gi) => {
              const visibleItems = group.items.filter(
                (item) => !navQuery || item.label.toLowerCase().includes(navQuery),
              );
              if (visibleItems.length === 0) return null;
              return (
                <div key={gi} className="space-y-0.5 mb-4 last:mb-0">
                  {group.label && (
                    <div className="px-2.5 py-1 text-[11px] font-medium text-faint">
                      {group.label}
                    </div>
                  )}
                  {visibleItems.map((item) => {
                    const Icon = item.icon;
                    const active = section === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        data-glide-item
                        onClick={() => setSection(item.id)}
                        className={cn(
                          "w-full flex items-center gap-2.5 px-2.5 h-8 rounded-lg text-xs font-medium transition-colors cursor-pointer",
                          active
                            ? "bg-raised-hover text-ink"
                            : "text-muted hover:text-ink",
                        )}
                      >
                        <Icon className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </HoverGlideList>
        </nav>

        <div className="flex items-center justify-between px-3 py-2.5 border-t border-edge">
          <div className="flex items-center gap-2 min-w-0">
            <span className="flex items-center justify-center h-6 w-6 rounded-full bg-accent-soft text-accent text-[11px] font-semibold">
              B
            </span>
            <span className="text-xs font-medium text-ink truncate">Bryan</span>
          </div>
          <Badge variant="muted" className="text-[10px]">
            Local
          </Badge>
        </div>
      </aside>

      {/* Right Settings Content */}
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        {/* Mobile section switcher (< md) */}
        <div className="flex md:hidden items-center gap-1.5 px-3 py-2 border-b border-edge bg-shell overflow-x-auto shrink-0">
          <Button variant="ghost" size="xs" onClick={() => setActiveView("chat")}>
            <ArrowLeft className="h-3.5 w-3.5" />
          </Button>
          {NAV_GROUPS.flatMap((g) => g.items).map((item) => (
            <Button
              key={item.id}
              variant={section === item.id ? "secondary" : "ghost"}
              size="xs"
              onClick={() => setSection(item.id)}
            >
              {item.label}
            </Button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto px-4 sm:px-8 py-6">
          <div className="mx-auto max-w-3xl space-y-6">
            {/* THEMES (Zeron-style list with live preview & Use button) */}
            {section === "themes" && (
              <div className="space-y-5">
                <div>
                  <h1 className="text-xl font-semibold text-ink">Themes</h1>
                  <p className="text-xs text-muted mt-1">
                    Colours for ZetaCode. Switch palettes live or import any VS Code JSON theme.
                  </p>
                </div>

                {/* Filter tabs + Import button */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-edge pb-2">
                  <div className="flex items-center gap-4 text-xs">
                    {(
                      [
                        ["all", `All ${BUILT_IN_THEMES.length}`],
                        ["built-in", `Built in ${BUILT_IN_THEMES.length}`],
                        ["yours", "Yours 0"],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setThemeTab(id)}
                        className={cn(
                          "pb-2 -mb-2.5 border-b-2 transition-colors cursor-pointer",
                          themeTab === id
                            ? "border-ink text-ink font-medium"
                            : "border-transparent text-muted hover:text-ink",
                        )}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      showToast("Drop a VS Code .json theme file to import with WCAG contrast check")
                    }
                    className="inline-flex items-center gap-1.5 text-xs text-muted hover:text-ink transition-colors cursor-pointer"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span>Import theme</span>
                  </button>
                </div>

                <Input
                  value={themeSearch}
                  onChange={(e) => setThemeSearch(e.target.value)}
                  placeholder="Search themes"
                  leadingIcon={<Search className="h-3.5 w-3.5" />}
                  className="bg-shell/70"
                />

                {/* Theme rows */}
                <div className="divide-y divide-edge rounded-xl border border-edge bg-card/50 overflow-hidden">
                  {filteredThemes.length === 0 ? (
                    <div className="p-8 text-center text-xs text-faint">
                      No custom themes imported yet. Click &ldquo;Import theme&rdquo; to add one.
                    </div>
                  ) : (
                    filteredThemes.map((preset) => {
                      const isActive = themePresetId === preset.id;
                      return (
                        <div
                          key={preset.id}
                          className="flex items-center justify-between gap-3 px-4 py-3.5 hover:bg-raised/40 transition-colors"
                        >
                          <div className="flex items-center gap-3.5 min-w-0">
                            <ThemePreviewSwatch preset={preset} />
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="text-sm font-medium text-ink truncate">
                                  {preset.name}
                                </span>
                                {isActive && <Badge variant="accent">In use</Badge>}
                              </div>
                              <div className="text-[11px] text-faint mt-0.5">
                                Built in · {preset.subtitle}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            {!isActive && (
                              <Button
                                variant="secondary"
                                size="xs"
                                onClick={() => {
                                  setThemePresetId(preset.id);
                                  showToast(`Theme switched to ${preset.name}`);
                                }}
                              >
                                Use
                              </Button>
                            )}
                            <button
                              type="button"
                              onClick={() => setThemePresetId(preset.id)}
                              className="p-1 text-faint hover:text-ink transition-colors cursor-pointer"
                              title="Apply theme"
                            >
                              <MoreHorizontal className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {/* PROJECTS (Local + GitHub) */}
            {section === "projects" && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h1 className="text-xl font-semibold text-ink">Projects</h1>
                    <p className="text-xs text-muted mt-1">
                      Open local folders on this PC or clone repositories directly from GitHub.
                    </p>
                  </div>
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => setAddProjectModalOpen(true)}
                  >
                    <FolderPlus className="h-3.5 w-3.5" />
                    <span>Open / Import Project</span>
                  </Button>
                </div>

                <div className="divide-y divide-edge rounded-xl border border-edge bg-card/50 overflow-hidden">
                  {projects.map((proj) => (
                    <div
                      key={proj.id}
                      className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 px-4 py-3.5"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <FolderGit2 className="h-4 w-4 text-accent shrink-0" />
                          <span className="text-sm font-medium text-ink truncate">
                            {proj.name}
                          </span>
                          <Badge variant="muted">
                            <GitBranch className="h-3 w-3" />
                            {proj.gitBranch}
                          </Badge>
                        </div>
                        <div className="font-mono text-[11px] text-faint mt-1 truncate">
                          {proj.path}
                        </div>
                      </div>
                      <Button
                        variant="secondary"
                        size="xs"
                        onClick={() => void createThread(proj.id)}
                      >
                        New chat
                      </Button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* APPEARANCE */}
            {section === "appearance" && (
              <div className="space-y-5">
                <div>
                  <h1 className="text-xl font-semibold text-ink">Appearance</h1>
                  <p className="text-xs text-muted mt-1">
                    Color scheme, accent override, spacing density, and typography scale.
                  </p>
                </div>

                <Card className="p-4 space-y-4">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-medium text-muted">Color Scheme</label>
                      {!BUILT_IN_THEMES.find((t) => t.id === themePresetId)?.light && (
                        <Badge variant="muted">Active theme is Dark only</Badge>
                      )}
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {(["dark", "light", "system"] as ThemeMode[]).map((m) => {
                        const activePreset = BUILT_IN_THEMES.find(
                          (t) => t.id === themePresetId,
                        );
                        const lightUnsupported = m === "light" && !activePreset?.light;
                        return (
                          <Button
                            key={m}
                            variant={theme === m ? "primary" : "secondary"}
                            size="sm"
                            disabled={lightUnsupported}
                            onClick={() => setTheme(m)}
                            className="capitalize"
                          >
                            {m}
                          </Button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label className="text-xs font-medium text-muted">
                      Accent (ZetaCode default theme)
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {ACCENTS.map((a) => (
                        <Button
                          key={a.id}
                          variant={accent === a.id ? "primary" : "secondary"}
                          size="xs"
                          onClick={() => {
                            setThemePresetId("zetacode");
                            setAccent(a.id);
                          }}
                        >
                          {a.label}
                        </Button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                    <div className="space-y-2">
                      <label className="text-xs font-medium text-muted">Density</label>
                      <div className="flex gap-2">
                        {(["comfortable", "compact"] as DensityMode[]).map((d) => (
                          <Button
                            key={d}
                            variant={density === d ? "primary" : "secondary"}
                            size="xs"
                            onClick={() => setDensity(d)}
                            className="capitalize flex-1"
                          >
                            {d}
                          </Button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-2">
                      <label className="text-xs font-medium text-muted">Chat Font Size</label>
                      <div className="flex gap-2">
                        {(["sm", "md", "lg"] as FontSizeMode[]).map((f) => (
                          <Button
                            key={f}
                            variant={fontSize === f ? "primary" : "secondary"}
                            size="xs"
                            onClick={() => setFontSize(f)}
                            className="uppercase flex-1"
                          >
                            {f}
                          </Button>
                        ))}
                      </div>
                    </div>
                  </div>
                </Card>
              </div>
            )}

            {/* GENERAL & DESKTOP */}
            {section === "general" && (
              <div className="space-y-5">
                <div>
                  <h1 className="text-xl font-semibold text-ink">General &amp; Desktop</h1>
                  <p className="text-xs text-muted mt-1">
                    System tray behavior, detached daemon control, ambient Matrix backdrops, and audio cues.
                  </p>
                </div>

                <Card className="p-4 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="text-xs font-medium text-ink">
                        Detached Local ZetaDaemon (:3774)
                      </div>
                      <div className="text-[11px] text-faint">
                        Keeps agent sessions &amp; SQLite event journal alive even when the window is closed.
                      </div>
                    </div>
                    <Button
                      variant="secondary"
                      size="xs"
                      onClick={() => {
                        void ensureLocalDaemon(3774)
                          .then((started) =>
                            showToast(
                              started
                                ? "Started detached ZetaDaemon on :3774"
                                : "ZetaDaemon is already running on :3774",
                            ),
                          )
                          .catch((err) => showToast(`Daemon launch: ${String(err)}`));
                      }}
                    >
                      <Play className="h-3 w-3 text-accent" />
                      <span>Ensure Daemon Running</span>
                    </Button>
                  </div>

                  <label className="flex items-center justify-between gap-3 pt-3 border-t border-edge cursor-pointer">
                    <div>
                      <div className="text-xs font-medium text-ink">
                        Hide to Windows System Tray on Close (✕)
                      </div>
                      <div className="text-[11px] text-faint">
                        Keeps ZetaCode tucked in the taskbar tray so running agents never stop. Use Quit from tray or ⋯ menu to exit.
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={closeToTray}
                      onChange={(e) => setCloseToTray(e.target.checked)}
                      className="h-4 w-4 accent-[var(--zc-accent)]"
                    />
                  </label>

                  <label className="flex items-center justify-between gap-3 pt-3 border-t border-edge cursor-pointer">
                    <div>
                      <div className="text-xs font-medium text-ink">
                        Tactile Signal Sounds
                      </div>
                      <div className="text-[11px] text-faint">
                        Subtle harmonic audio cue on turn completion, approval requests, and provider handoff.
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={soundEffects}
                      onChange={(e) => setSoundEffects(e.target.checked)}
                      className="h-4 w-4 accent-[var(--zc-accent)]"
                    />
                  </label>

                  <label className="flex items-center justify-between gap-3 pt-3 border-t border-edge cursor-pointer">
                    <div>
                      <div className="text-xs font-medium text-ink">
                        60 FPS Matrix Signal Effects
                      </div>
                      <div className="text-[11px] text-faint">
                        Disable for ultra-low battery mode on laptops.
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={matrixEffects}
                      onChange={(e) => setMatrixEffects(e.target.checked)}
                      className="h-4 w-4 accent-[var(--zc-accent)]"
                    />
                  </label>

                  <div className="space-y-2 pt-3 border-t border-edge">
                    <label className="text-xs font-medium text-muted">
                      New Chat Ambient Backdrop
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          ...BACKDROP_VARIANTS,
                          { id: "auto", label: "Auto" },
                          { id: "off", label: "Off" },
                        ] as { id: BackdropPreference; label: string }[]
                      ).map((opt) => (
                        <Button
                          key={opt.id}
                          variant={backdropPreference === opt.id ? "primary" : "secondary"}
                          size="xs"
                          onClick={() => setBackdropPreference(opt.id)}
                        >
                          {opt.label}
                        </Button>
                      ))}
                    </div>
                  </div>
                </Card>
              </div>
            )}

            {/* PROVIDERS & MULTI-ACCOUNT */}
            {section === "providers" && <ProvidersPanel />}

            {/* MCP SERVERS */}
            {section === "mcp" && <McpServersPanel />}

            {/* WORKSPACE & EDITOR */}
            {section === "workspace" && (
              <div className="space-y-5">
                <div>
                  <h1 className="text-xl font-semibold text-ink">Editor &amp; Git</h1>
                  <p className="text-xs text-muted mt-1">
                    Default external editor and Git worktree isolation per thread.
                  </p>
                </div>

                <Card className="p-4 space-y-4">
                  <div className="space-y-2">
                    <label className="text-xs font-medium text-muted">External Editor</label>
                    <div className="flex flex-wrap gap-2">
                      {(["vscode", "cursor", "antigravity", "zed"] as ExternalEditor[]).map(
                        (ed) => (
                          <Button
                            key={ed}
                            variant={defaultEditor === ed ? "primary" : "secondary"}
                            size="xs"
                            onClick={() => setDefaultEditor(ed)}
                            className="capitalize"
                          >
                            {ed}
                          </Button>
                        ),
                      )}
                    </div>
                  </div>

                  <label className="flex items-center justify-between gap-3 pt-2 border-t border-edge cursor-pointer">
                    <div>
                      <div className="text-xs font-medium text-ink">
                        Auto-open Diff Inspector on file click
                      </div>
                      <div className="text-[11px] text-faint">
                        Opens the right inspector split view when clicking a File Change Card.
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={autoOpenDiffs}
                      onChange={(e) => setAutoOpenDiffs(e.target.checked)}
                      className="h-4 w-4 accent-[var(--zc-accent)]"
                    />
                  </label>

                  <label className="flex items-center justify-between gap-3 pt-2 border-t border-edge cursor-pointer">
                    <div>
                      <div className="text-xs font-medium text-ink">
                        Create isolated Git worktree per new thread
                      </div>
                      <div className="text-[11px] text-faint">
                        Prevents parallel agents from colliding on the same working tree.
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={defaultWorktrees}
                      onChange={(e) => setDefaultWorktrees(e.target.checked)}
                      className="h-4 w-4 accent-[var(--zc-accent)]"
                    />
                  </label>
                </Card>
              </div>
            )}

            {/* REMOTE / iOS */}
            {section === "remote" && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h1 className="text-xl font-semibold text-ink">Remote / Mobile</h1>
                    <p className="text-xs text-muted mt-1">
                      Live T3 Protocol v2 server connection &amp; native T3 iOS companion pairing over Tailscale.
                    </p>
                  </div>
                  <Badge
                    variant={
                      adapterId === "t3-live" || adapterId === "zeta-daemon"
                        ? "success"
                        : "muted"
                    }
                  >
                    {adapterId === "t3-live"
                      ? "T3 Live Connected"
                      : adapterId === "zeta-daemon"
                        ? "ZetaDaemon Active"
                        : "Mock Mode"}
                  </Badge>
                </div>

                <Card className="p-4 space-y-4">
                  <div className="space-y-2">
                    <label className="text-xs font-medium text-muted">
                      Active Backend Adapter
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <Button
                        variant={backendMode === "mock" ? "primary" : "secondary"}
                        size="sm"
                        onClick={async () => {
                          setBackendMode("mock");
                          await switchBackend("mock");
                        }}
                      >
                        Mock (Demo)
                      </Button>
                      <Button
                        variant={backendMode === "daemon" ? "primary" : "secondary"}
                        size="sm"
                        onClick={async () => {
                          const ok = await switchBackend("daemon", "http://127.0.0.1:3774");
                          if (ok) setBackendMode("daemon");
                        }}
                      >
                        ZetaDaemon (Local)
                      </Button>
                      <Button
                        variant={backendMode === "t3" ? "primary" : "secondary"}
                        size="sm"
                        onClick={async () => {
                          const ok = await switchBackend("t3", tailscaleAddress, t3AuthToken);
                          if (ok) setBackendMode("t3");
                        }}
                      >
                        T3 Server (iOS)
                      </Button>
                    </div>
                  </div>

                  <div className="space-y-1.5 pt-2 border-t border-edge">
                    <label className="text-xs font-medium text-muted">
                      T3 Server / Tailscale URL
                    </label>
                    <Input
                      value={tailscaleAddress}
                      onChange={(e) => setTailscaleAddress(e.target.value)}
                      placeholder="http://127.0.0.1:3773 or http://100.x.y.z:3773"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-muted">
                      Auth / Pairing Bearer Token (optional for loopback)
                    </label>
                    <Input
                      type="password"
                      value={t3AuthToken}
                      onChange={(e) => setT3AuthToken(e.target.value)}
                      placeholder="Paste Bearer token or pairing secret"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <Button
                      variant="secondary"
                      size="xs"
                      disabled={probing}
                      onClick={async () => {
                        setProbing(true);
                        const res = await probeT3Server({
                          baseUrl: tailscaleAddress,
                          authToken: t3AuthToken,
                        });
                        setProbeResult(res);
                        setProbing(false);
                      }}
                    >
                      {probing ? "Probing…" : "Test Server Connection"}
                    </Button>

                    {probeResult && (
                      <span
                        className={cn(
                          "font-mono text-[11px]",
                          probeResult.reachable ? "text-success" : "text-danger",
                        )}
                      >
                        {probeResult.reachable
                          ? `Reachable · Protocol v${probeResult.protocolVersion ?? 2}`
                          : `Unreachable: ${probeResult.error ?? "no response"}`}
                      </span>
                    )}
                  </div>

                  <label className="flex items-center justify-between gap-3 pt-2 border-t border-edge cursor-pointer">
                    <div>
                      <div className="text-xs font-medium text-ink">
                        T3 Protocol v2 iOS Compatibility Bridge
                      </div>
                      <div className="text-[11px] text-faint">
                        Preserves Effect RPC v2 frames &amp; pairing while isolating ZetaCode under /api/zeta/*.
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={t3IosPairingEnabled}
                      onChange={(e) => setT3IosPairingEnabled(e.target.checked)}
                      className="h-4 w-4 accent-[var(--zc-accent)]"
                    />
                  </label>

                  <label className="flex items-center justify-between gap-3 pt-2 border-t border-edge cursor-pointer">
                    <div>
                      <div className="text-xs font-medium text-ink">
                        Tactile Signal Sounds
                      </div>
                      <div className="text-[11px] text-faint">
                        Subtle harmonic audio cue on turn completion, approval requests, and provider handoff.
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={soundEffects}
                      onChange={(e) => setSoundEffects(e.target.checked)}
                      className="h-4 w-4 accent-[var(--zc-accent)]"
                    />
                  </label>
                </Card>
              </div>
            )}

            {/* SHORTCUTS */}
            {section === "shortcuts" && (
              <div className="space-y-5">
                <div>
                  <h1 className="text-xl font-semibold text-ink">Shortcuts</h1>
                  <p className="text-xs text-muted mt-1">
                    Keyboard-first navigation across ZetaCode.
                  </p>
                </div>

                <Card className="p-4">
                  <div className="divide-y divide-edge text-xs">
                    {[
                      ["Open Matrix Command Palette", "Ctrl + K"],
                      ["Navigate Command Palette", "↑ / ↓ + Enter"],
                      ["Toggle Sidebar", "Ctrl + B"],
                      ["Toggle Diff / Context Inspector", "Ctrl + J"],
                      ["New Thread", "Ctrl + N"],
                      ["Slash Commands in Composer", "/"],
                      ["Mention Workspace File", "@"],
                      ["Close Thread or File Tab", "Middle Click"],
                      ["Send or Queue Message (while streaming)", "Enter"],
                      ["Insert Newline", "Shift + Enter"],
                      ["Close Modal / Cancel Edit", "Esc"],
                    ].map(([label, keys]) => (
                      <div key={label} className="flex items-center justify-between py-2.5">
                        <span className="text-muted">{label}</span>
                        <Kbd>{keys}</Kbd>
                      </div>
                    ))}
                  </div>
                </Card>
              </div>
            )}

            {/* ABOUT & DATA */}
            {section === "about" && (
              <div className="space-y-5">
                <div>
                  <h1 className="text-xl font-semibold text-ink">About &amp; Local Data</h1>
                  <p className="text-xs text-muted mt-1">
                    Local-first storage paths, build metadata, and configuration reset.
                  </p>
                </div>

                <div className="relative overflow-hidden rounded-2xl border border-edge-strong bg-terminal p-5">
                  <AsciiMatrixSurface mode="continuous" opacity={0.18} />
                  <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-center gap-3.5">
                      <div className="flex items-center justify-center h-11 w-11 rounded-2xl bg-accent-soft border border-accent/35 text-accent">
                        <ZetaLogo size={24} />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-base font-semibold text-ink">
                            <DecodeText text="ZetaCode" durationMs={320} />
                          </span>
                          <Badge variant="accent">v0.1.0</Badge>
                        </div>
                        <div className="font-mono text-[11px] text-faint mt-0.5">
                          Tauri v2 (Rust) · React 19 · Tailwind v4 · SQLite WAL
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <Card className="p-4 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-ink">Local Data Directory</div>
                      <div className="font-mono text-[11px] text-faint truncate mt-0.5">
                        ~/.zetacode/ (zetacode.sqlite, runtimes/, profiles/)
                      </div>
                    </div>
                    <Button
                      variant="secondary"
                      size="xs"
                      onClick={() => {
                        void openZetaDataFolder()
                          .then((dir) =>
                            showToast(
                              dir
                                ? `Opened ${dir}`
                                : "Run in Tauri desktop to open ~/.zetacode",
                            ),
                          )
                          .catch((err) => showToast(`Failed: ${String(err)}`));
                      }}
                    >
                      <FolderOpen className="h-3.5 w-3.5 text-accent" />
                      <span>Open Data Folder</span>
                    </Button>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-edge">
                    <div>
                      <div className="text-xs font-medium text-ink">Reset Settings</div>
                      <div className="text-[11px] text-faint">
                        Restores theme, editor, backdrop, and MCP defaults without deleting your chats.
                      </div>
                    </div>
                    <Button
                      variant="secondary"
                      size="xs"
                      onClick={() => {
                        resetSettings();
                        showToast("Settings restored to defaults");
                      }}
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>Reset to Defaults</span>
                    </Button>
                  </div>
                </Card>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
