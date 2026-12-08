import { useRef, useState, type MouseEvent } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Check, Minus, Square, X } from "lucide-react";
import {
  AmbientMatrixBackdrop,
  AsciiMatrixSurface,
  Button,
  DecodeText,
  ZetaLogo,
} from "../../components/ui";
import { useSettingsStore } from "../../core/store/useSettingsStore";
import { cn } from "../../lib/cn";
import { useT, type TranslationKey } from "../../lib/i18n";
import { isTauriRuntime } from "../../lib/tauri";
import { EnvironmentStep } from "./EnvironmentStep";
import { GitHubImportStep } from "./GitHubImportStep";
import { ProvidersStep } from "./ProvidersStep";
import { ReadyStep, WelcomeStep } from "./WelcomeReadySteps";

const STEPS: readonly { key: string; title: TranslationKey }[] = [
  { key: "welcome", title: "setup.welcome.title" },
  { key: "env", title: "setup.env.title" },
  { key: "providers", title: "setup.providers.title" },
  { key: "github", title: "setup.github.title" },
  { key: "ready", title: "setup.ready.title" },
];

function WindowControls() {
  if (!isTauriRuntime()) return null;
  const win = getCurrentWindow();
  const base =
    "flex items-center justify-center h-7 w-8 rounded-md text-muted transition-colors cursor-pointer";
  return (
    <div className="flex items-center gap-0.5">
      <button type="button" aria-label="Minimize" onClick={() => void win.minimize()} className={cn(base, "hover:text-ink hover:bg-raised")}>
        <Minus className="h-3.5 w-3.5" />
      </button>
      <button type="button" aria-label="Maximize" onClick={() => void win.toggleMaximize()} className={cn(base, "hover:text-ink hover:bg-raised")}>
        <Square className="h-3 w-3" />
      </button>
      <button type="button" aria-label="Close" onClick={() => void win.close()} className={cn(base, "hover:text-accent-fg hover:bg-danger")}>
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

/**
 * Full-window first-run onboarding, rendered *instead of* the workspace until finished or
 * skipped, so a fresh install never shows an empty app behind a dialog.
 */
export function FirstRunScreen() {
  const t = useT();
  const setSetupCompleted = useSettingsStore((s) => s.setSetupCompleted);
  const [step, setStep] = useState(0);
  const pointerRef = useRef({ x: 0, y: 0, active: false });

  const finish = () => setSetupCompleted(true);
  const isLast = step === STEPS.length - 1;

  const onDragMouseDown = (e: MouseEvent<HTMLElement>) => {
    if (!isTauriRuntime() || e.button !== 0) return;
    if ((e.target as HTMLElement).closest("button")) return;
    void getCurrentWindow().startDragging();
  };

  return (
    <div
      className="relative flex flex-col h-full w-full overflow-hidden bg-bg text-ink"
      onPointerMove={(e) => {
        pointerRef.current = { x: e.clientX, y: e.clientY, active: true };
      }}
    >
      <AmbientMatrixBackdrop variant="globe" pointerRef={pointerRef} className="opacity-70" />
      <AsciiMatrixSurface mode="continuous" opacity={0.08} />

      <header
        onMouseDown={onDragMouseDown}
        className="relative z-10 flex items-center justify-between h-10 px-3 shrink-0"
      >
        <div className="flex items-center gap-2 text-xs text-muted">
          <ZetaLogo size={14} className="text-accent" />
          <span>ZetaCode</span>
        </div>
        <WindowControls />
      </header>

      <main className="relative z-10 flex flex-1 min-h-0 items-center justify-center p-4 sm:p-8">
        <div className="flex w-full max-w-4xl max-h-full min-h-0 rounded-2xl border border-edge-strong bg-overlay/85 backdrop-blur-2xl shadow-2xl overflow-hidden animate-[deckReveal_420ms_cubic-bezier(0.22,1,0.36,1)_both]">
          {/* Step rail (desktop) */}
          <nav className="hidden md:flex flex-col gap-1 w-56 shrink-0 p-4 border-r border-edge bg-shell/50">
            {STEPS.map((s, i) => (
              <div
                key={s.key}
                className={cn(
                  "flex items-center gap-2.5 min-h-9 px-2.5 rounded-lg text-xs",
                  i === step ? "bg-raised text-ink font-medium" : i < step ? "text-muted" : "text-faint",
                )}
              >
                <span
                  className={cn(
                    "flex items-center justify-center h-5 w-5 rounded-full border text-[10px] shrink-0",
                    i < step
                      ? "border-accent bg-accent/25 text-accent"
                      : i === step
                        ? "border-accent text-accent"
                        : "border-edge-strong",
                  )}
                >
                  {i < step ? <Check className="h-3 w-3" /> : i + 1}
                </span>
                <span className="truncate">{t(s.title)}</span>
              </div>
            ))}
          </nav>

          <section className="flex flex-col flex-1 min-w-0 min-h-0">
            <div className="px-6 pt-5 pb-3">
              <p className="text-[11px] text-faint">
                {t("setup.step")} {step + 1} {t("setup.of")} {STEPS.length}
              </p>
              <h1 className="text-lg font-semibold text-ink">
                <DecodeText key={step} text={t(STEPS[step].title)} durationMs={420} />
              </h1>
              <div className="flex md:hidden gap-1 mt-2" aria-hidden>
                {STEPS.map((s, i) => (
                  <span key={s.key} className={cn("h-1 flex-1 rounded-full", i <= step ? "bg-accent" : "bg-edge-strong")} />
                ))}
              </div>
            </div>

            <div key={step} className="flex-1 min-h-[280px] overflow-y-auto px-6 pb-4 animate-[fadeRoll_220ms_ease-out]">
              {step === 0 && <WelcomeStep />}
              {step === 1 && <EnvironmentStep />}
              {step === 2 && <ProvidersStep />}
              {step === 3 && <GitHubImportStep onImported={() => setStep(4)} />}
              {step === 4 && <ReadyStep />}
            </div>

            <footer className="flex items-center justify-between gap-2 px-6 py-3 border-t border-edge">
              <Button variant="ghost" size="sm" onClick={finish}>
                {t("setup.skip")}
              </Button>
              <div className="flex items-center gap-1.5">
                {step > 0 && (
                  <Button variant="secondary" size="sm" onClick={() => setStep((s) => s - 1)}>
                    {t("setup.back")}
                  </Button>
                )}
                <Button variant="primary" size="sm" onClick={() => (isLast ? finish() : setStep((s) => s + 1))}>
                  {isLast ? t("setup.ready.open") : t("setup.next")}
                </Button>
              </div>
            </footer>
          </section>
        </div>
      </main>
    </div>
  );
}
