import { FolderGit2, Lock, MessagesSquare, Users } from "lucide-react";
import { ZetaLogo } from "../../components/ui";
import { useProvidersStore } from "../../core/store/useProvidersStore";
import { useZetaStore } from "../../core/store/useZetaStore";
import { useT, type TranslationKey } from "../../lib/i18n";

const HIGHLIGHTS: readonly { icon: typeof Lock; title: TranslationKey; desc: TranslationKey }[] = [
  { icon: Lock, title: "setup.welcome.local", desc: "setup.welcome.localDesc" },
  { icon: Users, title: "setup.welcome.multi", desc: "setup.welcome.multiDesc" },
  { icon: FolderGit2, title: "setup.welcome.git", desc: "setup.welcome.gitDesc" },
];

export function WelcomeStep() {
  const t = useT();
  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <div className="flex items-center justify-center h-12 w-12 rounded-2xl border border-accent/40 bg-accent-soft shrink-0">
          <ZetaLogo size={26} className="text-accent" />
        </div>
        <p className="text-sm text-muted">{t("setup.welcome.desc")}</p>
      </div>
      <ul className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        {HIGHLIGHTS.map(({ icon: Icon, title, desc }) => (
          <li key={title} className="p-3 rounded-xl border border-edge bg-card/70 space-y-1.5">
            <Icon className="h-4 w-4 text-accent" />
            <div className="text-xs font-medium text-ink">{t(title)}</div>
            <div className="text-[11px] text-faint">{t(desc)}</div>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ReadyStep() {
  const t = useT();
  const installed = useProvidersStore(
    (s) => Object.values(s.runtimes).filter((r) => r.installed).length,
  );
  const projectCount = useZetaStore((s) => s.projects.length);

  const rows: readonly { icon: typeof Lock; label: string }[] = [
    { icon: Users, label: `${installed} ${t("setup.ready.providers")}` },
    { icon: FolderGit2, label: `${projectCount} ${t("setup.ready.projects")}` },
    { icon: MessagesSquare, label: t("setup.ready.quickChat") },
  ];

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">{t("setup.ready.desc")}</p>
      <ul className="space-y-1.5">
        {rows.map(({ icon: Icon, label }) => (
          <li key={label} className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl border border-edge bg-card/70 text-xs text-ink">
            <Icon className="h-4 w-4 text-accent shrink-0" />
            <span className="min-w-0 truncate">{label}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
