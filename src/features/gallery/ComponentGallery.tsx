import { ArrowLeft, Menu, Moon, Search, Sun } from "lucide-react";
import { Badge, Button, Card, Input, Kbd } from "../../components/ui";
import { useSettingsStore } from "../../core/store/useSettingsStore";
import { useZetaStore } from "../../core/store/useZetaStore";
import { HandoffPill } from "../chat/HandoffPill";

/**
 * Internal UI Workbench (/gallery) required by AGENTS.md:
 * Inspects primitives and semantic tokens in Dark & Light modes side-by-side.
 */
export function ComponentGallery() {
  const setActiveView = useZetaStore((s) => s.setActiveView);
  const setMobileSidebarOpen = useZetaStore((s) => s.setMobileSidebarOpen);
  const theme = useSettingsStore((s) => s.theme);
  const setTheme = useSettingsStore((s) => s.setTheme);

  return (
    <section className="flex flex-col flex-1 min-w-0 h-full bg-bg">
      <header className="flex items-center justify-between gap-2 h-13 px-3 sm:px-5 border-b border-edge bg-shell/80 shrink-0">
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="icon"
            className="lg:hidden"
            onClick={() => setMobileSidebarOpen(true)}
          >
            <Menu className="h-4 w-4" />
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setActiveView("chat")}>
            <ArrowLeft className="h-4 w-4" />
            <span>Back</span>
          </Button>
          <span className="text-sm font-semibold text-ink">UI Workbench</span>
        </div>

        <Button
          variant="secondary"
          size="sm"
          onClick={() => setTheme(theme === "light" ? "dark" : "light")}
        >
          {theme === "light" ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
          <span>Toggle {theme === "light" ? "Dark" : "Light"}</span>
        </Button>
      </header>

      <div className="flex-1 overflow-y-auto p-4 sm:p-6">
        <div className="mx-auto max-w-4xl space-y-6">
          <Card className="p-4 space-y-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">
              Buttons
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="primary">Primary</Button>
              <Button variant="secondary">Secondary</Button>
              <Button variant="outline">Outline</Button>
              <Button variant="ghost">Ghost</Button>
              <Button variant="danger">Danger</Button>
              <Button variant="primary" disabled>
                Disabled
              </Button>
            </div>
          </Card>

          <Card className="p-4 space-y-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">
              Badges &amp; Keyboard Hints
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="default">Default</Badge>
              <Badge variant="accent">Accent</Badge>
              <Badge variant="success">Created +64</Badge>
              <Badge variant="warning">Awaiting input</Badge>
              <Badge variant="danger">Deleted -12</Badge>
              <Badge variant="muted">Muted</Badge>
              <Kbd>Ctrl+K</Kbd>
            </div>
          </Card>

          <Card className="p-4 space-y-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">
              Inputs &amp; Handoff Pill
            </h2>
            <div className="max-w-sm">
              <Input
                placeholder="Search semantic tokens..."
                leadingIcon={<Search className="h-3.5 w-3.5" />}
                trailing={<Kbd>⌘K</Kbd>}
              />
            </div>
            <HandoffPill
              fromProvider="claude-code"
              toProvider="codex"
              mode="compact"
              tokensSent={1840}
            />
          </Card>

          <Card className="p-4 space-y-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">
              Semantic Surface Swatches
            </h2>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              {[
                ["bg-bg", "bg"],
                ["bg-shell", "shell"],
                ["bg-card", "card"],
                ["bg-raised", "raised"],
                ["bg-terminal", "terminal"],
                ["bg-accent-soft", "accent-soft"],
                ["bg-success-soft", "success-soft"],
                ["bg-warning-soft", "warning-soft"],
              ].map(([cls, label]) => (
                <div
                  key={label}
                  className={`p-3 rounded-xl border border-edge ${cls} font-mono text-[11px]`}
                >
                  {label}
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>
    </section>
  );
}
