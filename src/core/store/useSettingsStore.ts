import { create } from "zustand";
import { persist } from "zustand/middleware";

export type ThemeMode = "dark" | "light" | "system";
export type AccentPreset = "teal" | "violet" | "sky" | "emerald" | "amber" | "rose";
export type DensityMode = "comfortable" | "compact";
export type FontSizeMode = "sm" | "md" | "lg";
export type ExternalEditor = "vscode" | "cursor" | "antigravity" | "zed";
export type BackdropPreference = "world" | "neural" | "globe" | "topo" | "auto";
export type BackendMode = "mock" | "daemon" | "t3";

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
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      theme: "dark",
      themePresetId: "zetacode",
      accent: "teal",
      density: "comfortable",
      fontSize: "md",
      defaultEditor: "vscode",
      autoOpenDiffs: true,
      defaultWorktrees: true,
      handoffTokenBudget: 2400,
      t3IosPairingEnabled: true,
      tailscaleAddress: "http://127.0.0.1:3773",
      backendMode: "mock",
      t3AuthToken: "",
      customThemeName: null,
      backdropPreference: "world",
      soundEffects: true,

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
    }),
    {
      name: "zetacode-settings-v1",
    },
  ),
);
