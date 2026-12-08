import { create } from "zustand";
import { persist } from "zustand/middleware";

export type ThemeMode = "dark" | "light" | "system";
export type AccentPreset = "teal" | "violet" | "sky" | "emerald" | "amber" | "rose";
export type DensityMode = "comfortable" | "compact";
export type FontSizeMode = "sm" | "md" | "lg";
export type ExternalEditor = "vscode" | "cursor" | "antigravity" | "zed";
export type BackdropPreference = "globe" | "neural" | "topo" | "auto" | "off";
export type BackendMode = "mock" | "daemon" | "t3";
export type AppLanguage = "en" | "es";

export interface TerminalFavoriteCommand {
  id: string;
  label: string;
  command: string;
}

const DEFAULT_TERMINAL_FAVORITES: TerminalFavoriteCommand[] = [
  { id: "fav-git-status", label: "Git status", command: "git status -sb" },
  { id: "fav-bun-dev", label: "Dev server", command: "bun run dev" },
  { id: "fav-bun-build", label: "Production build", command: "bun run build" },
  { id: "fav-bun-test", label: "Run tests", command: "bun test" },
  {
    id: "fav-cargo-check",
    label: "Rust check",
    command: "cargo check --manifest-path src-tauri/Cargo.toml",
  },
];

export interface McpServerConfig {
  id: string;
  name: string;
  transport: "stdio" | "http";
  target: string; // command (e.g. "uvx blender-mcp") or https URL
  enabled: boolean;
  sharedAcrossProviders: boolean;
  /** Optional local app bridge port to health-ping (e.g. 9876 for Blender MCP). */
  localPort?: number;
  /** Short setup hint shown when testing or configuring local app bridges. */
  guideNote?: string;
}

/** MCP servers that early builds enabled by default without the user asking. */
const PREVIOUSLY_AUTO_ENABLED_MCP = new Set(["mcp-filesystem", "mcp-github"]);

/**
 * v0 â†’ v1: third-party MCP servers and the SubQ /analyze tip become opt-in. Early builds turned
 * them on for everyone, so agents spawned MCP processes the user never configured.
 */
export function migrateSettings(persisted: unknown, version: number): unknown {
  if (!persisted || typeof persisted !== "object") return persisted;
  const state = { ...(persisted as Record<string, unknown>) };
  if (version < 1) {
    if (Array.isArray(state.mcpServers)) {
      state.mcpServers = (state.mcpServers as McpServerConfig[]).map((m) =>
        PREVIOUSLY_AUTO_ENABLED_MCP.has(m.id) ? { ...m, enabled: false } : m,
      );
    }
    state.subqAnalyzeEnabled = false;
  }
  return state;
}

const DEFAULT_MCP_SERVERS: McpServerConfig[] = [
  {
    id: "mcp-filesystem",
    name: "Filesystem",
    transport: "stdio",
    target: "npx -y @modelcontextprotocol/server-filesystem",
    enabled: false,
    sharedAcrossProviders: true,
  },
  {
    id: "mcp-github",
    name: "GitHub",
    transport: "http",
    target: "https://api.githubcopilot.com/mcp/",
    enabled: false,
    sharedAcrossProviders: true,
  },
  {
    id: "mcp-linear",
    name: "Linear",
    transport: "http",
    target: "https://mcp.linear.app/sse",
    enabled: false,
    sharedAcrossProviders: true,
  },
];

interface SettingsState {
  language: AppLanguage;
  theme: ThemeMode;
  themePresetId: string;
  accent: AccentPreset;
  density: DensityMode;
  fontSize: FontSizeMode;
  defaultEditor: ExternalEditor;
  autoOpenDiffs: boolean;
  defaultWorktrees: boolean;
  handoffTokenBudget: number;
  t3IosPairingEnabled: boolean;
  tailscaleAddress: string;
  backendMode: BackendMode;
  t3AuthToken: string;
  customThemeName: string | null;
  backdropPreference: BackdropPreference;
  soundEffects: boolean;
  osNotifications: boolean;
  subqAnalyzeEnabled: boolean;
  subqTipDismissed: boolean;
  /** The user confirmed the GitHub account to use; a gh login found on the PC is only a suggestion. */
  githubLinked: boolean;
  /** Seconds between background provider re-detection; 0 disables it. */
  providerHealthIntervalSec: number;
  /** Folder new GitHub clones go into (empty = ~/Projects). */
  cloneParentDir: string;
  /** First-run Setup Wizard finished or skipped; set back to false to re-run it from Settings. */
  setupCompleted: boolean;
  closeToTray: boolean;
  keepAwakeScreenOff: boolean;
  matrixEffects: boolean;
  terminalMatrixBackdrop: boolean;
  terminalMatrixPulse: boolean;
  terminalFontSize: number;
  terminalFavorites: TerminalFavoriteCommand[];
  mcpServers: McpServerConfig[];

  setLanguage: (lang: AppLanguage) => void;
  setTheme: (theme: ThemeMode) => void;
  setThemePresetId: (presetId: string) => void;
  setAccent: (accent: AccentPreset) => void;
  setDensity: (density: DensityMode) => void;
  setFontSize: (fontSize: FontSizeMode) => void;
  setDefaultEditor: (editor: ExternalEditor) => void;
  setAutoOpenDiffs: (enabled: boolean) => void;
  setDefaultWorktrees: (enabled: boolean) => void;
  setHandoffTokenBudget: (budget: number) => void;
  setT3IosPairingEnabled: (enabled: boolean) => void;
  setTailscaleAddress: (addr: string) => void;
  setBackendMode: (mode: BackendMode) => void;
  setT3AuthToken: (token: string) => void;
  setCustomThemeName: (name: string | null) => void;
  setBackdropPreference: (pref: BackdropPreference) => void;
  setSoundEffects: (enabled: boolean) => void;
  setOsNotifications: (enabled: boolean) => void;
  setSubqAnalyzeEnabled: (enabled: boolean) => void;
  setSubqTipDismissed: (dismissed: boolean) => void;
  setGithubLinked: (linked: boolean) => void;
  setProviderHealthIntervalSec: (seconds: number) => void;
  setCloneParentDir: (dir: string) => void;
  setSetupCompleted: (completed: boolean) => void;
  setCloseToTray: (enabled: boolean) => void;
  setKeepAwakeScreenOff: (enabled: boolean) => void;
  setMatrixEffects: (enabled: boolean) => void;
  setTerminalMatrixBackdrop: (enabled: boolean) => void;
  setTerminalMatrixPulse: (enabled: boolean) => void;
  setTerminalFontSize: (size: number) => void;
  addTerminalFavorite: (label: string, command: string) => void;
  removeTerminalFavorite: (id: string) => void;
  addMcpServer: (input: Omit<McpServerConfig, "id">) => void;
  toggleMcpServer: (id: string) => void;
  removeMcpServer: (id: string) => void;
  resetSettings: () => void;
}

function detectDefaultLanguage(): AppLanguage {
  if (typeof navigator !== "undefined" && navigator.language?.toLowerCase().startsWith("es")) {
    return "es";
  }
  return "en";
}

const DEFAULTS = {
  language: detectDefaultLanguage(),
  theme: "dark" as ThemeMode,
  themePresetId: "zetacode",
  accent: "teal" as AccentPreset,
  density: "comfortable" as DensityMode,
  fontSize: "md" as FontSizeMode,
  defaultEditor: "vscode" as ExternalEditor,
  autoOpenDiffs: true,
  defaultWorktrees: true,
  handoffTokenBudget: 2400,
  t3IosPairingEnabled: true,
  tailscaleAddress: "http://127.0.0.1:3773",
  backendMode: "mock" as BackendMode,
  t3AuthToken: "",
  customThemeName: null as string | null,
  backdropPreference: "globe" as BackdropPreference,
  soundEffects: true,
  osNotifications: true,
  subqAnalyzeEnabled: false,
  githubLinked: false,
  providerHealthIntervalSec: 300,
  cloneParentDir: "",
  subqTipDismissed: false,
  setupCompleted: false,
  closeToTray: true,
  keepAwakeScreenOff: true,
  matrixEffects: true,
  terminalMatrixBackdrop: true,
  terminalMatrixPulse: true,
  terminalFontSize: 12,
  terminalFavorites: DEFAULT_TERMINAL_FAVORITES,
  mcpServers: DEFAULT_MCP_SERVERS,
};

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      ...DEFAULTS,

      setLanguage: (language) => set({ language }),
      setTheme: (theme) => set({ theme }),
      setThemePresetId: (themePresetId) => set({ themePresetId }),
      setAccent: (accent) => set({ accent }),
      setDensity: (density) => set({ density }),
      setFontSize: (fontSize) => set({ fontSize }),
      setDefaultEditor: (defaultEditor) => set({ defaultEditor }),
      setAutoOpenDiffs: (autoOpenDiffs) => set({ autoOpenDiffs }),
      setDefaultWorktrees: (defaultWorktrees) => set({ defaultWorktrees }),
      setHandoffTokenBudget: (handoffTokenBudget) => set({ handoffTokenBudget }),
      setT3IosPairingEnabled: (t3IosPairingEnabled) => set({ t3IosPairingEnabled }),
      setTailscaleAddress: (tailscaleAddress) => set({ tailscaleAddress }),
      setBackendMode: (backendMode) => set({ backendMode }),
      setT3AuthToken: (t3AuthToken) => set({ t3AuthToken }),
      setCustomThemeName: (customThemeName) => set({ customThemeName }),
      setBackdropPreference: (backdropPreference) => set({ backdropPreference }),
      setSoundEffects: (soundEffects) => set({ soundEffects }),
      setOsNotifications: (osNotifications) => set({ osNotifications }),
      setSubqAnalyzeEnabled: (subqAnalyzeEnabled) => set({ subqAnalyzeEnabled }),
      setGithubLinked: (githubLinked) => set({ githubLinked }),
      setProviderHealthIntervalSec: (seconds) =>
        set({ providerHealthIntervalSec: Math.max(0, Math.min(3600, Math.round(seconds))) }),
      setCloneParentDir: (cloneParentDir) => set({ cloneParentDir }),
      setSubqTipDismissed: (subqTipDismissed) => set({ subqTipDismissed }),
      setSetupCompleted: (setupCompleted) => set({ setupCompleted }),
      setCloseToTray: (closeToTray) => set({ closeToTray }),
      setKeepAwakeScreenOff: (keepAwakeScreenOff) => set({ keepAwakeScreenOff }),
      setMatrixEffects: (matrixEffects) => set({ matrixEffects }),
      setTerminalMatrixBackdrop: (terminalMatrixBackdrop) =>
        set({ terminalMatrixBackdrop }),
      setTerminalMatrixPulse: (terminalMatrixPulse) => set({ terminalMatrixPulse }),
      setTerminalFontSize: (terminalFontSize) => set({ terminalFontSize }),

      addTerminalFavorite: (label, command) =>
        set((s) => ({
          terminalFavorites: [
            ...s.terminalFavorites,
            {
              id: `fav-${Date.now()}`,
              label: label.trim() || command.trim(),
              command: command.trim(),
            },
          ],
        })),

      removeTerminalFavorite: (id) =>
        set((s) => ({
          terminalFavorites: s.terminalFavorites.filter((f) => f.id !== id),
        })),

      addMcpServer: (input) =>
        set((s) => ({
          mcpServers: [
            ...s.mcpServers,
            { ...input, id: `mcp-${Date.now()}` },
          ],
        })),

      toggleMcpServer: (id) =>
        set((s) => ({
          mcpServers: s.mcpServers.map((m) =>
            m.id === id ? { ...m, enabled: !m.enabled } : m,
          ),
        })),

      removeMcpServer: (id) =>
        set((s) => ({
          mcpServers: s.mcpServers.filter((m) => m.id !== id),
        })),

      // Keep setupCompleted on reset so resetting preferences doesn't re-trigger onboarding
      resetSettings: () => set((s) => ({ ...DEFAULTS, setupCompleted: s.setupCompleted })),
    }),
    {
      name: "zetacode-settings-v1",
      version: 1,
      migrate: migrateSettings,
    },
  ),
);
