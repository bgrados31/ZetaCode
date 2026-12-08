import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, LogOut, Plus, RefreshCw } from "lucide-react";
import { Button, Card, GitHubIcon, Input } from "../../components/ui";
import { useZetaStore } from "../../core/store/useZetaStore";
import { cn } from "../../lib/cn";
import { useT } from "../../lib/i18n";
import {
  getGitIdentityNative,
  isTauriRuntime,
  launchGitHubAuthNative,
  listGitHubAccountsNative,
  logoutGitHubAccountNative,
  setGitIdentityNative,
  switchGitHubAccountNative,
  type GitHubAccount,
} from "../../lib/tauri";

/** Settings → Connections: external accounts ZetaCode uses through official CLIs. */
export function ConnectionsPanel() {
  const t = useT();
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-ink">{t("connections.title")}</h2>
        <p className="text-xs text-muted mt-1">{t("connections.subtitle")}</p>
      </div>
      {isTauriRuntime() ? (
        <>
          <GitHubAccountsCard />
          <GitIdentityCard />
        </>
      ) : (
        <p className="text-xs text-faint">{t("setup.providers.desktopOnly")}</p>
      )}
    </div>
  );
}

function GitHubAccountsCard() {
  const t = useT();
  const showToast = useZetaStore((s) => s.showToast);
  const [accounts, setAccounts] = useState<GitHubAccount[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setAccounts(await listGitHubAccountsNative());
    } catch (err) {
      setAccounts([]);
      setError(String(err));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const run = async (user: string, action: () => Promise<void>, done: string) => {
    setBusy(user);
    try {
      await action();
      showToast(done);
      await load();
    } catch (err) {
      showToast(String(err));
    } finally {
      setBusy(null);
    }
  };

  const addAccount = async () => {
    const mode = await launchGitHubAuthNative().catch(() => null);
    showToast(mode === "install_gh" ? t("connections.gh.installHint") : t("connections.gh.loginHint"));
  };

  return (
    <Card className="p-0 overflow-hidden">
      <div className="flex items-center justify-between gap-3 px-4 py-3.5 border-b border-edge">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex items-center justify-center h-8 w-8 rounded-lg bg-raised border border-edge shrink-0">
            <GitHubIcon size={16} />
          </div>
          <div className="min-w-0">
            <div className="text-[13.5px] font-semibold text-ink">GitHub</div>
            <div className="text-[11px] text-faint truncate">{t("connections.gh.desc")}</div>
          </div>
        </div>
        <Button variant="ghost" size="xs" onClick={() => void load()} aria-label={t("setup.github.refresh")}>
          <RefreshCw className="h-3 w-3" />
        </Button>
      </div>

      {error && <p className="px-4 py-3 text-xs text-faint">{t("connections.gh.notInstalled")}</p>}

      {accounts?.map((acc) => (
        <div key={`${acc.host}/${acc.username}`} className="flex items-center justify-between gap-3 px-4 py-3 border-b border-edge/60">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={cn(
                "flex items-center justify-center h-7 w-7 rounded-full border text-[11px] font-medium shrink-0",
                acc.active ? "bg-accent-soft border-accent/35 text-accent" : "bg-raised border-edge text-muted",
              )}
            >
              {acc.username.slice(0, 1).toUpperCase()}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-[13px] font-medium text-ink">
                <span className="truncate">@{acc.username}</span>
                {acc.active && (
                  <span className="inline-flex items-center gap-1 px-1.5 py-[1px] rounded bg-accent-soft text-accent font-mono text-[9.5px] shrink-0">
                    <CheckCircle2 className="h-2.5 w-2.5" />
                    {t("connections.gh.active")}
                  </span>
                )}
              </div>
              <div className="text-[11px] text-faint truncate">{acc.host}</div>
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {!acc.active && (
              <Button
                variant="secondary"
                size="xs"
                disabled={busy !== null}
                onClick={() =>
                  void run(acc.username, () => switchGitHubAccountNative(acc.username), `@${acc.username} ✓`)
                }
              >
                {t("connections.gh.use")}
              </Button>
            )}
            <Button
              variant="ghost"
              size="xs"
              disabled={busy !== null}
              aria-label={t("connections.gh.signOut")}
              title={t("connections.gh.signOut")}
              onClick={() =>
                void run(acc.username, () => logoutGitHubAccountNative(acc.username), t("connections.gh.signedOut"))
              }
            >
              <LogOut className="h-3 w-3" />
            </Button>
          </div>
        </div>
      ))}

      {accounts && accounts.length === 0 && !error && (
        <p className="px-4 py-3 text-xs text-faint">{t("connections.gh.none")}</p>
      )}

      <button
        type="button"
        onClick={() => void addAccount()}
        className="w-full flex items-center gap-2.5 min-h-11 px-4 text-[13px] text-muted hover:text-ink hover:bg-raised/40 transition-colors cursor-pointer"
      >
        <Plus className="h-3.5 w-3.5" />
        {t("connections.gh.add")}
      </button>
    </Card>
  );
}

function GitIdentityCard() {
  const t = useT();
  const showToast = useZetaStore((s) => s.showToast);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    void getGitIdentityNative()
      .then((id) => {
        setName(id.name ?? "");
        setEmail(id.email ?? "");
      })
      .catch(() => undefined);
  }, []);

  const save = async () => {
    setSaving(true);
    try {
      await setGitIdentityNative(name, email);
      showToast(t("connections.git.saved"));
    } catch (err) {
      showToast(String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="p-4 space-y-3">
      <div>
        <div className="text-[13.5px] font-semibold text-ink">{t("connections.git.title")}</div>
        <div className="text-[11px] text-faint mt-0.5">{t("connections.git.desc")}</div>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={t("connections.git.name")} />
        <Input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" type="email" />
      </div>
      <div className="flex justify-end">
        <Button variant="primary" size="sm" disabled={saving || !name.trim() || !email.trim()} onClick={() => void save()}>
          {t("connections.git.save")}
        </Button>
      </div>
    </Card>
  );
}
