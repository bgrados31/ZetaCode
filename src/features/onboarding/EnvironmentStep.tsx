import type { ReactNode } from "react";
import {
  useSettingsStore,
  type AppLanguage,
  type ExternalEditor,
  type ThemeMode,
} from "../../core/store/useSettingsStore";
import { cn } from "../../lib/cn";
import { useT } from "../../lib/i18n";

const LANGUAGES: readonly { id: AppLanguage; label: string }[] = [
  { id: "en", label: "English" },
  { id: "es", label: "Español" },
];
const THEMES: readonly { id: ThemeMode; label: string }[] = [
  { id: "dark", label: "Dark" },
  { id: "light", label: "Light" },
  { id: "system", label: "System" },
];
const EDITORS: readonly { id: ExternalEditor; label: string }[] = [
  { id: "vscode", label: "VS Code" },
  { id: "cursor", label: "Cursor" },
  { id: "zed", label: "Zed" },
  { id: "antigravity", label: "Antigravity" },
];

function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: readonly { id: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1 p-1 rounded-xl border border-edge bg-card/70">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          onClick={() => onChange(o.id)}
          className={cn(
            "flex-1 min-w-[84px] min-h-10 sm:min-h-8 px-3 rounded-lg text-xs transition-colors cursor-pointer",
            value === o.id ? "bg-raised text-ink font-medium" : "text-muted hover:text-ink",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <span className="block text-[11px] font-medium uppercase tracking-wide text-faint">
        {label}
      </span>
      {children}
    </div>
  );
}

export function EnvironmentStep() {
  const t = useT();
  const language = useSettingsStore((s) => s.language);
  const setLanguage = useSettingsStore((s) => s.setLanguage);
  const theme = useSettingsStore((s) => s.theme);
  const setTheme = useSettingsStore((s) => s.setTheme);
  const editor = useSettingsStore((s) => s.defaultEditor);
  const setEditor = useSettingsStore((s) => s.setDefaultEditor);

  return (
    <div className="space-y-4">
      <p className="text-xs text-muted">{t("setup.env.desc")}</p>
      <Field label={t("settings.language.label")}>
        <Segmented options={LANGUAGES} value={language} onChange={setLanguage} />
      </Field>
      <Field label={t("setup.env.theme")}>
        <Segmented options={THEMES} value={theme} onChange={setTheme} />
      </Field>
      <Field label={t("setup.env.editor")}>
        <Segmented options={EDITORS} value={editor} onChange={setEditor} />
      </Field>
    </div>
  );
}
