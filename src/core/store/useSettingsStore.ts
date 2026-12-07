import { create } from "zustand";
import { persist } from "zustand/middleware";

export type ThemeMode = "dark" | "light" | "system";
export type AccentPreset = "teal" | "violet" | "sky" | "emerald" | "amber" | "rose";
export type DensityMode = "comfortable" | "compact";
export type FontSizeMode = "sm" | "md" | "lg";
export type ExternalEditor = "vscode" | "cursor" | "antigravity" | "zed";
export type BackdropPreference = "world" | "neural" | "globe" | "topo" | "auto" | "off";
export type BackendMode = "mock" | "daemon" | "t3";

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

const DEFAULT_MCP_SERVERS: McpServerConfig[] = [
  {
    id: "mcp-filesystem",
    name: "Filesystem",
    transport: "stdio",
    target: "npx -y @modelcontextprotocol/server-filesystem",
    enabled: true,
    sharedAcrossProviders: true,
  },
  {
    id: "mcp-github",
    name: "GitHub",
    transport: "http",
    target: "https://api.githubcopilot.com/mcp/",
    enabled: true,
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
  closeToTray: boolean;
  keepAwakeScreenOff: boolean;
  matrixEffects: boolean;
  mcpServers: McpServerConfig[];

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
  setCloseToTray: (enabled: boolean) => void;
  setKeepAwakeScreenOff: (enabled: boolean) => void;
  setMatrixEffects: (enabled: boolean) => void;
  addMcpServer: (input: Omit<McpServerConfig, "id">) => void;
  toggleMcpServer: (id: string) => void;
  removeMcpServer: (id: string) => void;
  resetSettings: () => void;
}

const DEFAULTS = {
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
  backdropPreference: "world" as BackdropPreference,
  soundEffects: true,
  closeToTray: true,
  keepAwakeScreenOff: true,
  matrixEffects: true,
  mcpServers: DEFAULT_MCP_SERVERS,
};

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      ...DEFAULTS,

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
      setCloseToTray: (closeToTray) => set({ closeToTray }),
      setKeepAwakeScreenOff: (keepAwakeScreenOff) => set({ keepAwakeScreenOff }),
      setMatrixEffects: (matrixEffects) => set({ matrixEffects }),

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

      resetSettings: () => set({ ...DEFAULTS }),
    }),
    {
      name: "zetacode-settings-v1",
    },
  ),
);
