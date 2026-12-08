import { useCallback, useEffect, useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  GlobalIcon,
  MonitorIcon,
  RefreshIcon,
} from "@solar-icons/react/linear";
import { ExternalLink, Smartphone, Tablet } from "lucide-react";
import { cn } from "../../lib/cn";
import {
  detectLocalPortsNative,
  isTauriRuntime,
  type LocalPort,
} from "../../lib/tauri";
import { tx } from "../../lib/i18n";

type ViewportMode = "desktop" | "tablet" | "mobile";

interface BrowserPanelProps {
  initialUrl?: string | null;
}

const QUICK_URLS = [
  { label: "localhost:1420", url: "http://localhost:1420" },
  { label: "localhost:3000", url: "http://localhost:3000" },
  { label: "localhost:5173", url: "http://localhost:5173" },
  { label: "localhost:8000", url: "http://localhost:8000" },
];

function normalizeUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";

  let candidate: string;
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) {
    candidate = trimmed;
  } else if (/^(localhost|127\.0\.0\.1|0\.0\.0\.0)(:\d+)?(\/.*)?$/i.test(trimmed)) {
    candidate = `http://${trimmed}`;
  } else if (/^[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}(\/.*)?$/.test(trimmed)) {
    candidate = `https://${trimmed}`;
  } else {
    return `https://duckduckgo.com/?q=${encodeURIComponent(trimmed)}`;
  }

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return "";
    }
    return parsed.toString();
  } catch {
    return `https://duckduckgo.com/?q=${encodeURIComponent(trimmed)}`;
  }
}

export function BrowserPanel({ initialUrl }: BrowserPanelProps) {
  const defaultStart = initialUrl || "http://localhost:1420";
  const [history, setHistory] = useState<string[]>([defaultStart]);
  const [historyIdx, setHistoryIdx] = useState(0);
  const [urlInput, setUrlInput] = useState(defaultStart);
  const [reloadKey, setReloadKey] = useState(0);
  const [viewport, setViewport] = useState<ViewportMode>("desktop");
  const [livePorts, setLivePorts] = useState<LocalPort[]>([]);
  const [scanningPorts, setScanningPorts] = useState(false);

  const currentUrl = history[historyIdx] ?? "";

  const scanPorts = useCallback(async () => {
    if (!isTauriRuntime()) return;
    setScanningPorts(true);
    try {
      const detected = await detectLocalPortsNative();
      setLivePorts(detected);
    } catch {
      // ignore probe errors
    } finally {
      setScanningPorts(false);
    }
  }, []);

  useEffect(() => {
    void scanPorts();
  }, [scanPorts]);

  const navigate = useCallback(
    (raw: string) => {
      const next = normalizeUrl(raw);
      if (!next) return;
      setHistory((prev) => {
        const sliced = prev.slice(0, historyIdx + 1);
        return [...sliced, next];
      });
      setHistoryIdx((idx) => idx + 1);
      setUrlInput(next);
    },
    [historyIdx],
  );

  useEffect(() => {
    if (initialUrl && initialUrl !== currentUrl) {
      navigate(initialUrl);
    }
  }, [initialUrl]);

  const goBack = () => {
    if (historyIdx <= 0) return;
    const nextIdx = historyIdx - 1;
    setHistoryIdx(nextIdx);
    setUrlInput(history[nextIdx] ?? "");
  };

  const goForward = () => {
    if (historyIdx >= history.length - 1) return;
    const nextIdx = historyIdx + 1;
    setHistoryIdx(nextIdx);
    setUrlInput(history[nextIdx] ?? "");
  };

  const handleOpenExternal = async () => {
    if (!currentUrl) return;
    try {
      if (isTauriRuntime()) {
        await openUrl(currentUrl);
        return;
      }
    } catch {
      // fallback
    }
    window.open(currentUrl, "_blank", "noopener,noreferrer");
  };

  return (
    <div className="flex flex-col h-full min-h-0 rounded-xl border border-edge bg-terminal overflow-hidden">
      {/* Clean Browser Toolbar */}
      <div className="flex items-center gap-1.5 px-2.5 h-10 border-b border-edge bg-shell/90 shrink-0">
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            disabled={historyIdx <= 0}
            onClick={goBack}
            title={tx("Back")}
            className="flex items-center justify-center h-6 w-6 rounded-md text-muted hover:text-ink hover:bg-raised disabled:opacity-30 transition-colors cursor-pointer"
          >
            <ArrowLeftIcon className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={historyIdx >= history.length - 1}
            onClick={goForward}
            title={tx("Forward")}
            className="flex items-center justify-center h-6 w-6 rounded-md text-muted hover:text-ink hover:bg-raised disabled:opacity-30 transition-colors cursor-pointer"
          >
            <ArrowRightIcon className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setReloadKey((k) => k + 1)}
            title={tx("Reload")}
            className="flex items-center justify-center h-6 w-6 rounded-md text-muted hover:text-ink hover:bg-raised transition-colors cursor-pointer"
          >
            <RefreshIcon className="w-3.5 h-3.5" />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            navigate(urlInput);
          }}
          className="relative flex-1 min-w-0"
        >
          <GlobalIcon className="w-3.5 h-3.5 text-faint absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder={tx("Enter localhost port or URL…")}
            className="w-full pl-8 pr-2.5 py-1 rounded-lg bg-bg/80 border border-edge text-xs font-mono text-ink placeholder:text-faint focus:outline-none focus:border-accent/50"
          />
        </form>

        {/* Responsive Viewport Switcher */}
        <div className="hidden sm:flex items-center gap-0.5 p-0.5 rounded-lg bg-raised/70 border border-edge shrink-0">
          {(
            [
              { id: "desktop", icon: MonitorIcon, label: "Desktop" },
              { id: "tablet", icon: Tablet, label: "Tablet (768px)" },
              { id: "mobile", icon: Smartphone, label: "Mobile (390px)" },
            ] as const
          ).map((vp) => {
            const Icon = vp.icon;
            return (
              <button
                key={vp.id}
                type="button"
                onClick={() => setViewport(vp.id)}
                title={vp.label}
                className={cn(
                  "flex items-center justify-center h-5 w-6 rounded-md transition-colors cursor-pointer",
                  viewport === vp.id
                    ? "bg-card text-accent"
                    : "text-faint hover:text-ink",
                )}
              >
                <Icon className="w-3 h-3" />
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => void handleOpenExternal()}
          title={tx("Open in system browser")}
          className="flex items-center justify-center h-6 w-6 rounded-md text-muted hover:text-ink hover:bg-raised transition-colors shrink-0 cursor-pointer"
        >
          <ExternalLink className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Quick Localhost Dev Server Bar (Live detected ports + quick presets) */}
      <div className="flex items-center gap-1.5 px-2.5 py-1 border-b border-edge/60 bg-shell/40 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden shrink-0">
        <span className="text-[10px] font-mono text-faint shrink-0">{tx("Local:")}</span>
        {isTauriRuntime() && (
          <button
            type="button"
            onClick={() => void scanPorts()}
            title={tx("Rescan local dev ports")}
            className="flex items-center justify-center h-5 w-5 rounded-md text-faint hover:text-ink hover:bg-raised transition-colors shrink-0 cursor-pointer"
          >
            <RefreshIcon
              className={cn("w-3 h-3", scanningPorts && "animate-spin")}
            />
          </button>
        )}
        {livePorts.map((lp) => {
          const active = currentUrl.replace(/\/$/, "") === lp.url;
          return (
            <button
              key={lp.port}
              type="button"
              onClick={() => navigate(lp.url)}
              title={`${lp.label} (${lp.url})`}
              className={cn(
                "inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[10.5px] font-mono border transition-colors whitespace-nowrap cursor-pointer shrink-0",
                active
                  ? "bg-accent/14 text-accent border-accent/35"
                  : "bg-raised/70 text-ink/90 hover:text-ink border-edge/70",
              )}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-success shrink-0" />
              <span>:{lp.port}</span>
              <span className="text-[9.5px] text-faint hidden sm:inline">
                {lp.label}
              </span>
            </button>
          );
        })}
        {QUICK_URLS.filter(
          (q) => !livePorts.some((lp) => lp.url === q.url),
        ).map((item) => (
          <button
            key={item.url}
            type="button"
            onClick={() => navigate(item.url)}
            className={cn(
              "px-2 py-0.5 rounded-md text-[10.5px] font-mono border transition-colors whitespace-nowrap cursor-pointer shrink-0",
              currentUrl.replace(/\/$/, "") === item.url
                ? "bg-accent/14 text-accent border-accent/35"
                : "bg-raised/50 text-muted hover:text-ink border-edge/60",
            )}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Live Preview Canvas */}
      <div className="flex-1 min-h-0 flex items-center justify-center bg-bg/50 overflow-auto p-2">
        <div
          className={cn(
            "h-full bg-white rounded-lg overflow-hidden border border-edge shadow-lg transition-[width] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)]",
            viewport === "desktop" && "w-full",
            viewport === "tablet" && "w-[768px] max-w-full",
            viewport === "mobile" && "w-[390px] max-w-full",
          )}
        >
          <iframe
            key={`${currentUrl}-${reloadKey}`}
            src={currentUrl}
            title={tx("ZetaCode Internal Browser")}
            className="w-full h-full border-0"
            sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-modals"
          />
        </div>
      </div>
    </div>
  );
}
