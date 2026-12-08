import { useEffect } from "react";
import { useSettingsStore } from "../core/store/useSettingsStore";
import { BUILT_IN_THEMES } from "../core/themes/presets";

const PALETTE_VARS = [
  "--zc-bg",
  "--zc-shell",
  "--zc-card",
  "--zc-raised",
  "--zc-raised-hover",
  "--zc-terminal",
  "--zc-edge",
  "--zc-edge-strong",
  "--zc-ink",
  "--zc-muted",
  "--zc-faint",
  "--zc-accent",
] as const;

/**
 * Applies active theme preset, dark/light/system mode, accent, density, and font-size
 * onto <html> CSS variables.
 */
export function ThemeSync() {
  const theme = useSettingsStore((s) => s.theme);
  const themePresetId = useSettingsStore((s) => s.themePresetId);
  const accent = useSettingsStore((s) => s.accent);
  const density = useSettingsStore((s) => s.density);
  const fontSize = useSettingsStore((s) => s.fontSize);
  const language = useSettingsStore((s) => s.language);

  useEffect(() => {
    const root = document.documentElement;

    const applyPalette = () => {
      const resolved =
        theme === "system"
          ? window.matchMedia("(prefers-color-scheme: dark)").matches
            ? "dark"
            : "light"
          : theme;

      const preset = BUILT_IN_THEMES.find((p) => p.id === themePresetId);
      const effectiveMode = resolved === "light" && preset?.light ? "light" : "dark";
      root.setAttribute("data-theme", effectiveMode);

      if (!preset || preset.id === "zetacode") {
        // Use tokens.css defaults + data-accent presets
        PALETTE_VARS.forEach((v) => root.style.removeProperty(v));
        root.setAttribute("data-accent", accent);
        return;
      }

      const pal = effectiveMode === "light" && preset.light ? preset.light : preset.dark;
      root.removeAttribute("data-accent");
      root.style.setProperty("--zc-bg", pal.bg);
      root.style.setProperty("--zc-shell", pal.shell);
      root.style.setProperty("--zc-card", pal.card);
      root.style.setProperty("--zc-raised", pal.raised);
      root.style.setProperty("--zc-raised-hover", pal.raisedHover);
      root.style.setProperty("--zc-terminal", pal.terminal);
      root.style.setProperty("--zc-edge", pal.edge);
      root.style.setProperty("--zc-edge-strong", pal.edgeStrong);
      root.style.setProperty("--zc-ink", pal.ink);
      root.style.setProperty("--zc-muted", pal.muted);
      root.style.setProperty("--zc-faint", pal.faint);
      root.style.setProperty("--zc-accent", pal.accent);
    };

    applyPalette();

    if (theme === "system") {
      const media = window.matchMedia("(prefers-color-scheme: dark)");
      media.addEventListener("change", applyPalette);
      return () => media.removeEventListener("change", applyPalette);
    }
  }, [theme, themePresetId, accent]);

  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute("data-density", density);
    root.setAttribute("data-font-size", fontSize);
    root.setAttribute("lang", language);
  }, [density, fontSize, language]);

  return null;
}
