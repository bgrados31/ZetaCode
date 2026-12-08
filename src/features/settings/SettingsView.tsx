import { useState } from "react";
import {
  ArrowLeftIcon as ArrowLeft,
  CodeSquareIcon as FolderCode,
  CpuIcon as Cpu,
  FolderIcon as FolderOpen,
  FolderWithFilesIcon as FolderGit2,
  InfoCircleIcon as Info,
  KeyboardIcon as Keyboard,
  LinkRoundIcon as LinkRound,
  MonitorIcon as Monitor,
  PaletteIcon as Palette,
  ProgrammingIcon as Terminal,
  SmartphoneIcon as Smartphone,
  UploadMinimalisticIcon as Upload,
  WidgetIcon as Blocks,
} from "@solar-icons/react/linear";
import {
  Archive,
  Bell,
  ExternalLink,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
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
  ToggleSwitch,
  ZetaLogo,
} from "../../components/ui";
import { probeT3Server, type T3ProbeResult } from "../../core/adapters/t3";
import { useDeviceStore } from "../../core/store/useDeviceStore";
import {
  useSettingsStore,
  type AccentPreset,
  type AppLanguage,
  type BackdropPreference,
  type DensityMode,
  type ExternalEditor,
  type FontSizeMode,
  type ThemeMode,
} from "../../core/store/useSettingsStore";
import { useZetaStore, type SettingsSectionId } from "../../core/store/useZetaStore";
import { BUILT_IN_THEMES, type BuiltInThemePreset } from "../../core/themes/presets";
import { cn } from "../../lib/cn";
import { tx, useT, type TranslationKey } from "../../lib/i18n";
import {
  checkAppUpdateNative,
  ensureLocalDaemon,
  isTauriRuntime,
  openZetaDataFolder,
  sendOsNotificationNative,
  setKeepAwakeNative,
  type AppUpdateInfo,
} from "../../lib/tauri";
import { ConnectionsPanel } from "./ConnectionsPanel";
import { CopyDiagnosticsRow } from "./CopyDiagnosticsRow";
import { McpServersPanel } from "./McpServersPanel";
import { ProjectsSettingsPanel } from "./ProjectsSettingsPanel";
import { ProvidersPanel } from "./ProvidersPanel";

type SettingsSection = SettingsSectionId;

const ACCENTS: { id: AccentPreset; label: string; dot: string }[] = [
  { id: "teal", label: "Phosphor", dot: "#2dd4bf" },
  { id: "emerald", label: "Emerald", dot: "#34d399" },
  { id: "violet", label: "Violet", dot: "#9e86c8" },
  { id: "sky", label: "Sky", dot: "#38bdf8" },
  { id: "amber", label: "Amber", dot: "#fbbf24" },
  { id: "rose", label: "Rose", dot: "#fb7185" },
];

interface NavGroup {
  labelKey?: TranslationKey;
  items: { id: SettingsSection; labelKey: TranslationKey; icon: typeof Palette }[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    items: [
      { id: "general", labelKey: "nav.general", icon: Monitor },
      { id: "appearance", labelKey: "nav.appearance", icon: Palette },
      { id: "notifications", labelKey: "nav.notifications", icon: Bell },
      { id: "shortcuts", labelKey: "nav.shortcuts", icon: Keyboard },
    ],
  },
  {
    labelKey: "nav.workspace",
    items: [
      { id: "projects", labelKey: "nav.projects", icon: FolderGit2 },
      { id: "workspace", labelKey: "nav.editorGit", icon: FolderCode },
      { id: "terminal", labelKey: "nav.terminal", icon: Terminal },
      { id: "archived", labelKey: "nav.archived", icon: Archive },
    ],
  },
  {
    labelKey: "nav.agents",
    items: [
      { id: "providers", labelKey: "nav.providers", icon: Cpu },
      { id: "connections", labelKey: "nav.connections", icon: LinkRound },
      { id: "mcp", labelKey: "nav.mcp", icon: Blocks },
      { id: "remote", labelKey: "nav.remote", icon: Smartphone },
    ],
  },
  {
    labelKey: "nav.system",
    items: [{ id: "about", labelKey: "nav.about", icon: Info }],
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
  const t = useT();
  const userName = useDeviceStore((s) => s.userName);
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
  const projects = useZetaStore((s) => s.projects);
  const threads = useZetaStore((s) => s.threads);
  const toggleArchiveThread = useZetaStore((s) => s.toggleArchiveThread);
  const deleteThread = useZetaStore((s) => s.deleteThread);
  const selectThread = useZetaStore((s) => s.selectThread);
  const showToast = useZetaStore((s) => s.showToast);

  const language = useSettingsStore((s) => s.language);
  const setLanguage = useSettingsStore((s) => s.setLanguage);
  const theme = useSettingsStore((s) => s.theme);
  const themePresetId = useSettingsStore((s) => s.themePresetId);
  const terminalMatrixBackdrop = useSettingsStore((s) => s.terminalMatrixBackdrop);
  const setTerminalMatrixBackdrop = useSettingsStore((s) => s.setTerminalMatrixBackdrop);
  const terminalMatrixPulse = useSettingsStore((s) => s.terminalMatrixPulse);
  const setTerminalMatrixPulse = useSettingsStore((s) => s.setTerminalMatrixPulse);
  const terminalFontSize = useSettingsStore((s) => s.terminalFontSize);
  const setTerminalFontSize = useSettingsStore((s) => s.setTerminalFontSize);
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
  const osNotifications = useSettingsStore((s) => s.osNotifications);
  const subqAnalyzeEnabled = useSettingsStore((s) => s.subqAnalyzeEnabled);
  const closeToTray = useSettingsStore((s) => s.closeToTray);
  const keepAwakeScreenOff = useSettingsStore((s) => s.keepAwakeScreenOff);
  const backdropPreference = useSettingsStore((s) => s.backdropPreference);

  const setTheme = useSettingsStore((s) => s.setTheme);
  const setBackendMode = useSettingsStore((s) => s.setBackendMode);
  const setT3AuthToken = useSettingsStore((s) => s.setT3AuthToken);
  const setSoundEffects = useSettingsStore((s) => s.setSoundEffects);
  const setOsNotifications = useSettingsStore((s) => s.setOsNotifications);
  const setSubqAnalyzeEnabled = useSettingsStore((s) => s.setSubqAnalyzeEnabled);
  const setSetupCompleted = useSettingsStore((s) => s.setSetupCompleted);
  const setCloseToTray = useSettingsStore((s) => s.setCloseToTray);
  const setKeepAwakeScreenOff = useSettingsStore((s) => s.setKeepAwakeScreenOff);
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
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<AppUpdateInfo | null>(null);

  const handleCheckUpdate = async () => {
    setCheckingUpdate(true);
    try {
      const info = await checkAppUpdateNative();
      setUpdateInfo(info);
      showToast(info.message);
    } catch (err) {
      showToast(
        `Update check failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    } finally {
      setCheckingUpdate(false);
    }
  };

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
            <span>{t("nav.backToChats")}</span>
          </button>

          <Input
            value={navSearch}
            onChange={(e) => setNavSearch(e.target.value)}
            placeholder={t("nav.searchSettings")}
            leadingIcon={<Search className="h-3.5 w-3.5" />}
            trailing={<Kbd>{tx("Ctrl F")}</Kbd>}
            className="h-8 bg-bg/60"
          />
        </div>

        <nav className="flex-1 overflow-y-auto p-2">
          <HoverGlideList className="space-y-4">
            {NAV_GROUPS.map((group, gi) => {
              const visibleItems = group.items.filter(
                (item) => !navQuery || t(item.labelKey).toLowerCase().includes(navQuery),
              );
              if (visibleItems.length === 0) return null;
              return (
                <div key={gi} className="space-y-0.5 mb-4 last:mb-0">
                  {group.labelKey && (
                    <div className="px-2.5 py-1 text-[11px] font-medium text-faint">
                      {t(group.labelKey)}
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
                        <span className="truncate">{t(item.labelKey)}</span>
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
              {userName.slice(0, 1).toUpperCase()}
            </span>
            <span className="text-xs font-medium text-ink truncate">{userName}</span>
          </div>
          <Badge variant="muted" className="text-[10px]">
            {tx("Local")}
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
              {t(item.labelKey)}
            </Button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto px-4 sm:px-8 py-6">
          <div className="mx-auto max-w-3xl space-y-6">
            {/* PROJECTS (Local + GitHub) */}
            {section === "projects" && <ProjectsSettingsPanel />}

            {/* NOTIFICATIONS */}
            {section === "notifications" && (
              <div className="space-y-5">
                <div>
                  <h1 className="text-xl font-semibold text-ink">{t("settings.notifications.title")}</h1>
                  <p className="text-xs text-muted mt-1">
                    {t("settings.notifications.subtitle")}
                  </p>
                </div>

                <Card className="p-4 divide-y divide-edge/60 space-y-0">
                  <div className="flex items-center justify-between gap-3 pb-3.5">
                    <div>
                      <div className="text-xs font-medium text-ink">
                        {tx("Native OS notifications (when window is unfocused)")}
                      </div>
                      <div className="text-[11px] text-faint mt-0.5">
                        {tx("Sends a Windows/macOS/Linux toast when an agent finishes a turn or pauses for approval.")}
                      </div>
                    </div>
                    <ToggleSwitch
                      checked={osNotifications}
                      onChange={setOsNotifications}
                      ariaLabel={tx("Native OS notifications")}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-3 py-3.5">
                    <div>
                      <div className="text-xs font-medium text-ink">
                        {tx("Audio signal cues")}
                      </div>
                      <div className="text-[11px] text-faint mt-0.5">
                        {tx("Subtle synthesized chimes on completion, approval gates, and provider handoff.")}
                      </div>
                    </div>
                    <ToggleSwitch
                      checked={soundEffects}
                      onChange={setSoundEffects}
                      ariaLabel={tx("Audio signal cues")}
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-3.5">
                    <div>
                      <div className="text-xs font-medium text-ink">
                        {tx("Test desktop notification")}
                      </div>
                      <div className="text-[11px] text-faint mt-0.5">
                        {tx("Verify OS toast delivery right now.")}
                      </div>
                    </div>
                    <Button
                      variant="secondary"
                      size="xs"
                      onClick={() => {
                        void sendOsNotificationNative(
                          "ZetaCode",
                          "Desktop notifications are working.",
                        )
                          .then(() => showToast(tx("Sent test OS notification")))
                          .catch((err) => showToast(`Notification error: ${String(err)}`));
                      }}
                    >
                      <Bell className="h-3.5 w-3.5 text-accent" />
                      <span>{tx("Send test")}</span>
                    </Button>
                  </div>
                </Card>
              </div>
            )}

            {/* ARCHIVED THREADS */}
            {section === "archived" && (
              <div className="space-y-5">
                <div>
                  <h1 className="text-xl font-semibold text-ink">{tx("Archived Chats")}</h1>
                  <p className="text-xs text-muted mt-1">
                    {tx("Restore archived sessions back to your sidebar or delete them permanently.")}
                  </p>
                </div>

                {(() => {
                  const archivedList = Object.values(threads).filter((t) => t.archived);
                  return (
                    <div className="divide-y divide-edge rounded-xl border border-edge bg-card/50 overflow-hidden">
                      {archivedList.length === 0 ? (
                        <div className="px-4 py-10 text-center text-xs text-faint">
                          No archived threads. Use <span className="font-mono">/archive</span> in any chat to archive it.
                        </div>
                      ) : (
                        archivedList.map((t) => {
                          const projName =
                            projects.find((p) => p.id === t.projectId)?.name ?? "Project";
                          return (
                            <div
                              key={t.id}
                              className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 px-4 py-3"
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className="text-sm font-medium text-ink truncate">
                                    {t.title}
                                  </span>
                                  <Badge variant="muted" className="text-[10px] shrink-0">
                                    {projName}
                                  </Badge>
                                </div>
                                <div className="font-mono text-[11px] text-faint mt-0.5 truncate">
                                  {t.activeProvider} · {t.branch} · {t.updatedAt}
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <Button
                                  variant="secondary"
                                  size="xs"
                                  onClick={() => {
                                    toggleArchiveThread(t.id);
                                    void selectThread(t.id);
                                    showToast(`Restored "${t.title}"`);
                                  }}
                                >
                                  <RotateCcw className="h-3 w-3 text-accent" />
                                  <span>{tx("Restore")}</span>
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="xs"
                                  onClick={() => {
                                    deleteThread(t.id);
                                    showToast(`Deleted "${t.title}"`);
                                  }}
                                  className="text-danger hover:bg-danger-soft"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  );
                })()}
              </div>
            )}

            {/* APPEARANCE & THEMES (Unified calm monochrome controls + theme gallery) */}
            {section === "appearance" && (
              <div className="space-y-6">
                <div>
                  <h1 className="text-xl font-semibold text-ink">{tx("Appearance")}</h1>
                  <p className="text-xs text-muted mt-1">
                    {tx("Colour palette, accent, New Chat backdrop, spacing density, and typography.")}
                  </p>
                </div>

                <Card className="p-4 divide-y divide-edge/60 space-y-0">
                  {/* Color Scheme */}
                  <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 pb-3.5">
                    <div>
                      <div className="text-xs font-medium text-ink">{tx("Color scheme")}</div>
                      <div className="text-[11px] text-faint mt-0.5">
                        {!BUILT_IN_THEMES.find((t) => t.id === themePresetId)?.light
                          ? "Active theme is Dark only"
                          : "Match your OS or lock Dark / Light"}
                      </div>
                    </div>
                    <div className="inline-flex items-center p-0.5 rounded-lg border border-edge bg-shell">
                      {(["dark", "light", "system"] as ThemeMode[]).map((m) => {
                        const activePreset = BUILT_IN_THEMES.find(
                          (t) => t.id === themePresetId,
                        );
                        const lightUnsupported = m === "light" && !activePreset?.light;
                        const active = theme === m;
                        return (
                          <button
                            key={m}
                            type="button"
                            disabled={lightUnsupported}
                            onClick={() => setTheme(m)}
                            className={cn(
                              "relative overflow-hidden h-7 px-3 rounded-md text-xs capitalize transition-colors cursor-pointer disabled:opacity-35 disabled:pointer-events-none",
                              active
                                ? "bg-accent-soft border border-accent/45 text-ink font-medium"
                                : "border border-transparent text-faint hover:text-ink",
                            )}
                          >
                            {active && <AsciiMatrixSurface mode="continuous" opacity={0.32} />}
                            <span className="relative z-10">{m}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Accent — only shown when ZetaCode's default theme is active */}
                  {themePresetId === "zetacode" && (
                    <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 py-3.5">
                      <div>
                        <div className="text-xs font-medium text-ink">{tx("Accent colour")}</div>
                        <div className="text-[11px] text-faint mt-0.5">
                          {tx("Single phosphor accent for ZetaCode's default theme")}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {ACCENTS.map((a) => {
                          const selected = accent === a.id;
                          return (
                            <button
                              key={a.id}
                              type="button"
                              onClick={() => setAccent(a.id)}
                              className={cn(
                                "relative overflow-hidden inline-flex items-center gap-1.5 h-7 px-2.5 rounded-lg text-[11.5px] border transition-colors cursor-pointer",
                                selected
                                  ? "bg-accent-soft border-accent/45 text-ink font-medium"
                                  : "bg-shell/60 border-edge text-muted hover:text-ink hover:bg-raised",
                              )}
                            >
                              {selected && <AsciiMatrixSurface mode="continuous" opacity={0.32} />}
                              <span
                                className="relative z-10 h-2 w-2 rounded-full shrink-0"
                                style={{ backgroundColor: a.dot }}
                              />
                              <span className="relative z-10">{a.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* New Chat Ambient Backdrop — calm segmented control */}
                  <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 py-3.5">
                    <div>
                      <div className="text-xs font-medium text-ink">{tx("New Chat backdrop")}</div>
                      <div className="text-[11px] text-faint mt-0.5">
                        {tx("Interactive 60 FPS dot-matrix figure behind empty threads")}
                      </div>
                    </div>
                    <div className="inline-flex flex-wrap items-center p-0.5 rounded-lg border border-edge bg-shell">
                      {(
                        [
                          ...BACKDROP_VARIANTS,
                          { id: "auto", label: "Auto" },
                          { id: "off", label: "Off" },
                        ] as { id: BackdropPreference; label: string }[]
                      ).map((opt) => {
                        const active = backdropPreference === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setBackdropPreference(opt.id)}
                            className={cn(
                              "relative overflow-hidden h-7 px-2.5 rounded-md text-[11.5px] transition-colors cursor-pointer",
                              active
                                ? "bg-accent-soft border border-accent/45 text-ink font-medium"
                                : "border border-transparent text-faint hover:text-ink",
                            )}
                          >
                            {active && <AsciiMatrixSurface mode="continuous" opacity={0.32} />}
                            <span className="relative z-10">{opt.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Density & Font Size */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-ink">{tx("Density")}</span>
                      <div className="inline-flex items-center p-0.5 rounded-lg border border-edge bg-shell">
                        {(["comfortable", "compact"] as DensityMode[]).map((d) => (
                          <button
                            key={d}
                            type="button"
                            onClick={() => setDensity(d)}
                            className={cn(
                              "relative overflow-hidden h-7 px-2.5 rounded-md text-[11.5px] capitalize transition-colors cursor-pointer",
                              density === d
                                ? "bg-accent-soft border border-accent/45 text-ink font-medium"
                                : "border border-transparent text-faint hover:text-ink",
                            )}
                          >
                            {density === d && <AsciiMatrixSurface mode="continuous" opacity={0.32} />}
                            <span className="relative z-10">{d}</span>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-ink">{tx("Font size")}</span>
                      <div className="inline-flex items-center p-0.5 rounded-lg border border-edge bg-shell">
                        {(["sm", "md", "lg"] as FontSizeMode[]).map((f) => (
                          <button
                            key={f}
                            type="button"
                            onClick={() => setFontSize(f)}
                            className={cn(
                              "relative overflow-hidden h-7 px-2.5 rounded-md text-[11.5px] uppercase transition-colors cursor-pointer",
                              fontSize === f
                                ? "bg-accent-soft border border-accent/45 text-ink font-medium"
                                : "border border-transparent text-faint hover:text-ink",
                            )}
                          >
                            {fontSize === f && <AsciiMatrixSurface mode="continuous" opacity={0.32} />}
                            <span className="relative z-10">{f}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </Card>

                {/* Integrated Themes Gallery */}
                <div className="space-y-3.5 pt-1">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-edge pb-2">
                    <div className="flex items-center gap-4 text-xs">
                      {(
                        [
                          ["all", `Themes (${BUILT_IN_THEMES.length})`],
                          ["built-in", `Built in`],
                          ["yours", "Yours (0)"],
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
                        showToast(
                          "Drop a VS Code .json theme file to import with WCAG contrast check",
                        )
                      }
                      className="inline-flex items-center gap-1.5 text-xs text-muted hover:text-ink transition-colors cursor-pointer"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      <span>{tx("Import VS Code theme")}</span>
                    </button>
                  </div>

                  <Input
                    value={themeSearch}
                    onChange={(e) => setThemeSearch(e.target.value)}
                    placeholder={tx("Search themes…")}
                    leadingIcon={<Search className="h-3.5 w-3.5" />}
                    className="bg-shell/70"
                  />

                  <div className="divide-y divide-edge/60 rounded-2xl border border-edge/80 bg-card/60 overflow-hidden">
                    {filteredThemes.length === 0 ? (
                      <div className="p-8 text-center text-xs text-faint">
                        {tx("No custom themes imported yet. Click “Import VS Code theme” to add one.")}
                      </div>
                    ) : (
                      filteredThemes.map((preset) => {
                        const isActive = themePresetId === preset.id;
                        return (
                          <div
                            key={preset.id}
                            className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-raised/35 transition-colors"
                          >
                            <div className="flex items-center gap-3.5 min-w-0">
                              <ThemePreviewSwatch preset={preset} />
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <span className="text-[13.5px] font-medium text-ink truncate">
                                    {preset.name}
                                  </span>
                                  {isActive && (
                                    <span className="px-1.5 py-[1px] rounded bg-accent-soft text-accent font-mono text-[9.5px]">
                                      {tx("In use")}
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] text-faint mt-0.5">
                                  {preset.subtitle}
                                </div>
                              </div>
                            </div>

                            {!isActive && (
                              <Button
                                variant="secondary"
                                size="xs"
                                onClick={() => {
                                  setThemePresetId(preset.id);
                                  showToast(`Theme switched to ${preset.name}`);
                                }}
                              >
                                {tx("Use")}
                              </Button>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* GENERAL */}
            {section === "general" && (
              <div className="space-y-5">
                <div>
                  <h1 className="text-xl font-semibold text-ink">{t("settings.general.title")}</h1>
                  <p className="text-xs text-muted mt-1">
                    {t("settings.general.subtitle")}
                  </p>
                </div>

                <Card className="p-4 divide-y divide-edge/60 space-y-0">
                  <div className="flex flex-wrap items-center justify-between gap-3 pb-3.5">
                    <div>
                      <div className="text-xs font-medium text-ink">
                        {t("settings.language.label")}
                      </div>
                      <div className="text-[11px] text-faint mt-0.5">
                        {t("settings.language.desc")}
                      </div>
                    </div>
                    <div className="inline-flex items-center p-0.5 rounded-lg border border-edge bg-shell">
                      {(
                        [
                          { id: "en", label: "English" },
                          { id: "es", label: "Español" },
                        ] as { id: AppLanguage; label: string }[]
                      ).map((opt) => {
                        const active = language === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setLanguage(opt.id)}
                            className={cn(
                              "relative overflow-hidden h-7 px-3 rounded-md text-xs transition-colors cursor-pointer",
                              active
                                ? "bg-accent-soft border border-accent/45 text-ink font-medium"
                                : "border border-transparent text-faint hover:text-ink",
                            )}
                          >
                            {active && <AsciiMatrixSurface mode="continuous" opacity={0.32} />}
                            <span className="relative z-10">{opt.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 py-3.5">
                    <div>
                      <div className="text-xs font-medium text-ink">
                        {tx("Detached Local ZetaDaemon (:3774)")}
                      </div>
                      <div className="text-[11px] text-faint mt-0.5">
                        {tx("Keeps agent sessions & SQLite event journal alive even when the window is closed.")}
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
                      <span>{tx("Ensure running")}</span>
                    </Button>
                  </div>

                  <div className="flex items-center justify-between gap-3 py-3.5">
                    <div>
                      <div className="text-xs font-medium text-ink">
                        {tx("Keep PC awake while screen is off")}
                      </div>
                      <div className="text-[11px] text-faint mt-0.5">
                        {tx("Lets your laptop display turn off while keeping CPU, Wi-Fi, remote access, and running agents alive.")}
                      </div>
                    </div>
                    <ToggleSwitch
                      checked={keepAwakeScreenOff}
                      onChange={(next) => {
                        setKeepAwakeScreenOff(next);
                        void setKeepAwakeNative(next);
                        showToast(
                          next
                            ? "PC will stay awake even when the screen turns off"
                            : "Normal OS sleep behavior restored",
                        );
                      }}
                      ariaLabel={tx("Keep PC awake while screen is off")}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-3 py-3.5">
                    <div>
                      <div className="text-xs font-medium text-ink">
                        Hide to Windows System Tray on Close (✕)
                      </div>
                      <div className="text-[11px] text-faint mt-0.5">
                        {tx("Keeps ZetaCode tucked in the taskbar tray so running agents never stop.")}
                      </div>
                    </div>
                    <ToggleSwitch
                      checked={closeToTray}
                      onChange={setCloseToTray}
                      ariaLabel={tx("Hide to Windows System Tray on Close")}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-3 py-3.5">
                    <div>
                      <div className="text-xs font-medium text-ink">
                        {tx("Tactile Signal Sounds")}
                      </div>
                      <div className="text-[11px] text-faint mt-0.5">
                        {tx("Subtle harmonic audio cue on turn completion, approval requests, and provider handoff.")}
                      </div>
                    </div>
                    <ToggleSwitch
                      checked={soundEffects}
                      onChange={setSoundEffects}
                      ariaLabel={tx("Tactile Signal Sounds")}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-3.5">
                    <div>
                      <div className="text-xs font-medium text-ink">
                        Enable <span className="font-mono text-accent">/analyze</span> (SubQ Savant repo indexing)
                      </div>
                      <div className="text-[11px] text-faint mt-0.5">
                        {tx("Optional 1-click repository audit command to index large codebases without bloating your main chat context.")}
                      </div>
                    </div>
                    <ToggleSwitch
                      checked={subqAnalyzeEnabled}
                      onChange={setSubqAnalyzeEnabled}
                      ariaLabel={tx("Enable /analyze SubQ repo indexing")}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-3.5">
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-ink">{t("setup.rerun")}</div>
                      <div className="text-[11px] text-faint mt-0.5">{t("setup.rerunDesc")}</div>
                    </div>
                    <Button
                      variant="secondary"
                      size="xs"
                      onClick={() => {
                        setActiveView("chat");
                        setSetupCompleted(false);
                      }}
                    >
                      {t("setup.open")}
                    </Button>
                  </div>
                </Card>
              </div>
            )}

            {/* PROVIDERS & MULTI-ACCOUNT */}
            {section === "providers" && <ProvidersPanel />}

            {/* CONNECTIONS (GitHub accounts, git identity) */}
            {section === "connections" && <ConnectionsPanel />}

            {/* MCP SERVERS */}
            {section === "mcp" && <McpServersPanel />}

            {/* WORKSPACE & EDITOR */}
            {section === "workspace" && (
              <div className="space-y-5">
                <div>
                  <h1 className="text-xl font-semibold text-ink">{tx("Editor & Git")}</h1>
                  <p className="text-xs text-muted mt-1">
                    {tx("Default external editor and Git worktree isolation per thread.")}
                  </p>
                </div>

                <Card className="p-4 space-y-4">
                  <div className="space-y-2">
                    <label className="text-xs font-medium text-muted">{tx("External Editor")}</label>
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

                  <div className="flex items-center justify-between gap-3 pt-2 border-t border-edge">
                    <div>
                      <div className="text-xs font-medium text-ink">
                        {tx("Auto-open Diff Inspector on file click")}
                      </div>
                      <div className="text-[11px] text-faint">
                        {tx("Opens the right inspector split view when clicking a File Change Card.")}
                      </div>
                    </div>
                    <ToggleSwitch
                      checked={autoOpenDiffs}
                      onChange={setAutoOpenDiffs}
                      ariaLabel={tx("Auto-open Diff Inspector on file click")}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-2 border-t border-edge">
                    <div>
                      <div className="text-xs font-medium text-ink">
                        {tx("Create isolated Git worktree per new thread")}
                      </div>
                      <div className="text-[11px] text-faint">
                        {tx("Prevents parallel agents from colliding on the same working tree.")}
                      </div>
                    </div>
                    <ToggleSwitch
                      checked={defaultWorktrees}
                      onChange={setDefaultWorktrees}
                      ariaLabel={tx("Create isolated Git worktree per new thread")}
                    />
                  </div>
                </Card>
              </div>
            )}

            {/* REMOTE / iOS */}
            {section === "remote" && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h1 className="text-xl font-semibold text-ink">{tx("Remote / Mobile")}</h1>
                    <p className="text-xs text-muted mt-1">
                      {tx("Live T3 Protocol v2 server connection & native T3 iOS companion pairing over Tailscale.")}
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
                      {tx("Active Backend Adapter")}
                    </label>
                    <div
                      className={cn(
                        "grid grid-cols-1 gap-2",
                        isTauriRuntime() ? "sm:grid-cols-2" : "sm:grid-cols-3",
                      )}
                    >
                      {/* Demo data is only for the browser preview, never in the installed app */}
                      {!isTauriRuntime() && (
                        <Button
                          variant={backendMode === "mock" ? "primary" : "secondary"}
                          size="sm"
                          onClick={async () => {
                            setBackendMode("mock");
                            await switchBackend("mock");
                          }}
                        >
                          {tx("Mock (Demo)")}
                        </Button>
                      )}
                      <Button
                        variant={backendMode === "daemon" ? "primary" : "secondary"}
                        size="sm"
                        onClick={async () => {
                          const ok = await switchBackend("daemon", "http://127.0.0.1:3774");
                          if (ok) setBackendMode("daemon");
                        }}
                      >
                        {tx("ZetaDaemon (Local)")}
                      </Button>
                      <Button
                        variant={backendMode === "t3" ? "primary" : "secondary"}
                        size="sm"
                        onClick={async () => {
                          const ok = await switchBackend("t3", tailscaleAddress, t3AuthToken);
                          if (ok) setBackendMode("t3");
                        }}
                      >
                        {tx("T3 Server (iOS)")}
                      </Button>
                    </div>
                  </div>

                  <div className="space-y-1.5 pt-2 border-t border-edge">
                    <label className="text-xs font-medium text-muted">
                      {tx("T3 Server / Tailscale URL")}
                    </label>
                    <Input
                      value={tailscaleAddress}
                      onChange={(e) => setTailscaleAddress(e.target.value)}
                      placeholder="http://127.0.0.1:3773 or http://100.x.y.z:3773"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-muted">
                      {tx("Auth / Pairing Bearer Token (optional for loopback)")}
                    </label>
                    <Input
                      type="password"
                      value={t3AuthToken}
                      onChange={(e) => setT3AuthToken(e.target.value)}
                      placeholder={tx("Paste Bearer token or pairing secret")}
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

                  <div className="flex items-center justify-between gap-3 pt-2 border-t border-edge">
                    <div>
                      <div className="text-xs font-medium text-ink">
                        {tx("T3 Protocol v2 iOS Compatibility Bridge")}
                      </div>
                      <div className="text-[11px] text-faint">
                        Preserves Effect RPC v2 frames &amp; pairing while isolating ZetaCode under /api/zeta/*.
                      </div>
                    </div>
                    <ToggleSwitch
                      checked={t3IosPairingEnabled}
                      onChange={setT3IosPairingEnabled}
                      ariaLabel={tx("T3 Protocol v2 iOS Compatibility Bridge")}
                    />
                  </div>
                </Card>
              </div>
            )}

            {/* TERMINAL / SHELL */}
            {section === "terminal" && (
              <div className="space-y-5">
                <div>
                  <h1 className="text-xl font-semibold text-ink">{tx("Terminal / Shell")}</h1>
                  <p className="text-xs text-muted mt-1">
                    {tx("Configure integrated terminal visuals, reactive Matrix effects, and typography.")}
                  </p>
                </div>

                <Card className="p-4 space-y-4">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div className="text-xs font-medium text-ink">
                        {tx("Matrix Animated Backdrop")}
                      </div>
                      <div className="text-[11px] text-faint">
                        {tx("Subtle 60fps ASCII Matrix grid rendered behind the terminal viewport.")}
                      </div>
                    </div>
                    <ToggleSwitch
                      checked={terminalMatrixBackdrop}
                      onChange={setTerminalMatrixBackdrop}
                      ariaLabel={tx("Matrix Animated Backdrop")}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-3 border-t border-edge">
                    <div>
                      <div className="text-xs font-medium text-ink">
                        {tx("Reactive Matrix Input & Response Glow")}
                      </div>
                      <div className="text-[11px] text-faint">
                        {tx("Highlights the terminal prompt border while typing and pulses subtly on command completion.")}
                      </div>
                    </div>
                    <ToggleSwitch
                      checked={terminalMatrixPulse}
                      onChange={setTerminalMatrixPulse}
                      ariaLabel={tx("Reactive Matrix Input & Response Glow")}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-3 border-t border-edge">
                    <div>
                      <div className="text-xs font-medium text-ink">
                        {tx("Terminal Font Size")}
                      </div>
                      <div className="text-[11px] text-faint">
                        {tx("Monospace font size inside the integrated shell.")}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 p-0.5 rounded-lg bg-raised border border-edge">
                      {[11, 12, 13, 14].map((sz) => (
                        <button
                          key={sz}
                          type="button"
                          onClick={() => setTerminalFontSize(sz)}
                          className={cn(
                            "px-2.5 py-1 rounded-md text-xs font-mono transition-colors cursor-pointer",
                            terminalFontSize === sz
                              ? "bg-accent/15 text-accent font-semibold"
                              : "text-muted hover:text-ink",
                          )}
                        >
                          {sz}px
                        </button>
                      ))}
                    </div>
                  </div>
                </Card>
              </div>
            )}

            {/* SHORTCUTS */}
            {section === "shortcuts" && (
              <div className="space-y-5">
                <div>
                  <h1 className="text-xl font-semibold text-ink">{tx("Shortcuts")}</h1>
                  <p className="text-xs text-muted mt-1">
                    {tx("Keyboard-first navigation across ZetaCode.")}
                  </p>
                </div>

                <Card className="p-4">
                  <div className="divide-y divide-edge text-xs">
                    {[
                      ["Open Matrix Command Palette", "Ctrl + K"],
                      ["Navigate Command Palette", "↑ / ↓ + Enter"],
                      ["Toggle Sidebar", "Ctrl + B"],
                      ["Toggle Diff / Context Inspector", "Ctrl + J"],
                      ["Global Project Search", "Ctrl + Shift + F"],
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
                  <h1 className="text-xl font-semibold text-ink">{tx("About & Local Data")}</h1>
                  <p className="text-xs text-muted mt-1">
                    {tx("Local-first storage paths, build metadata, and configuration reset.")}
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
                          <Badge variant="accent">
                            v{updateInfo?.currentVersion ?? __APP_VERSION__}
                          </Badge>
                        </div>
                        <div className="font-mono text-[11px] text-faint mt-0.5">
                          Tauri v2 (Rust) · React 19 · Tailwind v4 · SQLite WAL
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        variant="secondary"
                        size="xs"
                        disabled={checkingUpdate}
                        onClick={() => void handleCheckUpdate()}
                      >
                        <RefreshCw
                          className={cn("h-3.5 w-3.5 text-accent", checkingUpdate && "animate-spin")}
                        />
                        <span>{checkingUpdate ? "Checking…" : "Check for Updates"}</span>
                      </Button>
                      {updateInfo?.updateAvailable && (
                        <a
                          href={updateInfo.releaseUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-accent text-accent-ink text-xs font-medium hover:opacity-90 transition-opacity"
                        >
                          <span>Download v{updateInfo.latestVersion}</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                  </div>
                  {updateInfo && (
                    <div
                      className={cn(
                        "relative z-10 mt-3 px-3 py-2 rounded-xl border text-xs",
                        updateInfo.updateAvailable
                          ? "bg-accent/12 border-accent/35 text-ink"
                          : "bg-raised/60 border-edge text-muted",
                      )}
                    >
                      {updateInfo.message}
                    </div>
                  )}
                </div>

                <Card className="p-4 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-ink">{tx("Local Data Directory")}</div>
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
                      <span>{tx("Open Data Folder")}</span>
                    </Button>
                  </div>

                  <CopyDiagnosticsRow />

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-edge">
                    <div>
                      <div className="text-xs font-medium text-ink">{tx("Reset Settings")}</div>
                      <div className="text-[11px] text-faint">
                        {tx("Restores theme, editor, backdrop, and MCP defaults without deleting your chats.")}
                      </div>
                    </div>
                    <Button
                      variant="secondary"
                      size="xs"
                      onClick={() => {
                        resetSettings();
                        showToast(tx("Settings restored to defaults"));
                      }}
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>{tx("Reset to Defaults")}</span>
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
