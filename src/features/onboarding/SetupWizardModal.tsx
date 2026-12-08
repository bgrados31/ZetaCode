import { useState } from "react";
import { Button, Modal, ZetaLogo } from "../../components/ui";
import { useSettingsStore } from "../../core/store/useSettingsStore";
import { useT, type TranslationKey } from "../../lib/i18n";
import { cn } from "../../lib/cn";
import { EnvironmentStep } from "./EnvironmentStep";
import { GitHubImportStep } from "./GitHubImportStep";
import { ProvidersStep } from "./ProvidersStep";

const STEPS: readonly { key: string; title: TranslationKey }[] = [
  { key: "env", title: "setup.env.title" },
  { key: "providers", title: "setup.providers.title" },
  { key: "github", title: "setup.github.title" },
];

/**
 * First-run onboarding. Shown once on a clean install (persisted `setupCompleted`),
 * always skippable, and re-openable from Settings → General.
 */
export function SetupWizardModal() {
  const setupCompleted = useSettingsStore((s) => s.setupCompleted);
  const setSetupCompleted = useSettingsStore((s) => s.setSetupCompleted);
  const t = useT();
  const [step, setStep] = useState(0);

  const finish = () => {
    setSetupCompleted(true);
    setStep(0);
  };

  const isLast = step === STEPS.length - 1;

  return (
    <Modal
      open={!setupCompleted}
      onClose={finish}
      ariaLabel={t("setup.title")}
      className="max-w-2xl"
    >
      <div className="flex flex-col max-h-[78vh]">
        <header className="flex items-center justify-between gap-3 px-5 pt-4 pb-3 border-b border-edge">
          <div className="flex items-center gap-2.5 min-w-0">
            <ZetaLogo size={24} className="shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-ink truncate">{t("setup.title")}</h2>
              <p className="text-[11px] text-faint truncate">
                {t("setup.step")} {step + 1} {t("setup.of")} {STEPS.length} ·{" "}
                {t(STEPS[step].title)}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0" aria-hidden>
            {STEPS.map((s, i) => (
              <span
                key={s.key}
                className={cn(
                  "h-1.5 rounded-full transition-all",
                  i === step ? "w-5 bg-accent" : "w-1.5 bg-edge-strong",
                )}
              />
            ))}
          </div>
        </header>

        <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4">
          {step === 0 && <EnvironmentStep />}
          {step === 1 && <ProvidersStep />}
          {step === 2 && <GitHubImportStep onImported={finish} />}
        </div>

        <footer className="flex items-center justify-between gap-2 px-5 py-3 border-t border-edge">
          <Button variant="ghost" size="sm" onClick={finish}>
            {t("setup.skip")}
          </Button>
          <div className="flex items-center gap-1.5">
            {step > 0 && (
              <Button variant="secondary" size="sm" onClick={() => setStep((s) => s - 1)}>
                {t("setup.back")}
              </Button>
            )}
            <Button
              variant="primary"
              size="sm"
              onClick={() => (isLast ? finish() : setStep((s) => s + 1))}
            >
              {isLast ? t("setup.finish") : t("setup.next")}
            </Button>
          </div>
        </footer>
      </div>
    </Modal>
  );
}
