import { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  KeyRound,
  Loader2,
  Send,
  X,
  AlertCircle,
} from "lucide-react";
import { Button, GitHubIcon, Modal, ProviderBrandIcon } from "../../components/ui";
import type { ProviderId } from "../../core/contracts/types";
import { useLoginModalStore } from "../../core/store/useLoginModalStore";
import { useZetaStore } from "../../core/store/useZetaStore";
import {
  loginSessionCancelNative,
  loginSessionInputNative,
  onLoginSessionExit,
  onLoginSessionOutput,
  openPathDefaultNative,
  startLoginSessionNative,
} from "../../lib/tauri";

// eslint-disable-next-line no-control-regex
const ANSI_RE = /\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b\][^\x07]*\x07|\r/g;
const URL_RE = /https?:\/\/[^\s"'<>)\]]+/g;
// Matches one-time device codes like "XXXX-XXXX" (e.g. GitHub OAuth device flow)
const DEVICE_CODE_RE = /\b([A-Z0-9]{4}-[A-Z0-9]{4})\b/;

function stripAnsi(raw: string): string {
  return raw.replace(ANSI_RE, "");
}

export function LoginSessionModal() {
  const request = useLoginModalStore((s) => s.request);
  const closeModal = useLoginModalStore((s) => s.close);
  const showToast = useZetaStore((s) => s.showToast);

  const [sessionId, setSessionId] = useState<string | null>(null);
  const [output, setOutput] = useState("");
  const [inputVal, setInputVal] = useState("");
  const [status, setStatus] = useState<"starting" | "running" | "success" | "error" | "install_gh">(
    "starting",
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  const sessionIdRef = useRef<string | null>(null);
  const logEndRef = useRef<HTMLDivElement>(null);
  const onSuccessRef = useRef(request?.onSuccess);
  onSuccessRef.current = request?.onSuccess;

  useEffect(() => {
    if (!request) return;

    let disposed = false;
    let unlistenOut: (() => void) | null = null;
    let unlistenExit: (() => void) | null = null;

    setSessionId(null);
    sessionIdRef.current = null;
    setOutput("");
    setInputVal("");
    setStatus("starting");
    setErrorMsg(null);
    setCopiedCode(false);

    const boot = async () => {
      try {
        unlistenOut = await onLoginSessionOutput((payload) => {
          if (disposed) return;
          if (sessionIdRef.current && payload.id !== sessionIdRef.current) return;
          setOutput((prev) => prev + stripAnsi(payload.text));
        });

        unlistenExit = await onLoginSessionExit((payload) => {
          if (disposed) return;
          if (sessionIdRef.current && payload.id !== sessionIdRef.current) return;
          if (payload.code === 0) {
            setStatus("success");
            onSuccessRef.current?.();
          } else {
            setStatus("error");
            setErrorMsg(`Sign-in exited with code ${payload.code ?? "unknown"}`);
          }
        });

        const id = await startLoginSessionNative(
          request.kind,
          request.providerId,
          request.profileDir,
        );
        if (disposed) {
          void loginSessionCancelNative(id);
          return;
        }
        sessionIdRef.current = id;
        setSessionId(id);
        setStatus("running");
      } catch (err) {
        if (disposed) return;
        const msg = String(err);
        if (msg.includes("INSTALL_GH")) {
          setStatus("install_gh");
          setErrorMsg("GitHub CLI (`gh`) is not installed on this machine.");
        } else {
          setStatus("error");
          setErrorMsg(msg);
        }
      }
    };

    void boot();

    return () => {
      disposed = true;
      if (unlistenOut) unlistenOut();
      if (unlistenExit) unlistenExit();
      if (sessionIdRef.current) {
        void loginSessionCancelNative(sessionIdRef.current);
        sessionIdRef.current = null;
      }
    };
  }, [request]);

  useEffect(() => {
    logEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [output]);

  const detectedCode = useMemo(() => {
    const m = output.match(DEVICE_CODE_RE);
    return m ? m[1] : null;
  }, [output]);

  const detectedUrls = useMemo(() => {
    const matches = output.match(URL_RE) ?? [];
    const unique = Array.from(new Set(matches.map((u) => u.replace(/[.,;]+$/, ""))));
    return unique.slice(-2);
  }, [output]);

  const asksForEnter = /press\s+enter/i.test(output);

  const handleClose = () => {
    if (sessionIdRef.current) {
      void loginSessionCancelNative(sessionIdRef.current);
      sessionIdRef.current = null;
    }
    closeModal();
  };

  const handleSend = async (override?: string) => {
    const id = sessionIdRef.current;
    if (!id) return;
    const text = override !== undefined ? override : inputVal;
    try {
      await loginSessionInputNative(id, text);
      if (override === undefined) {
        setInputVal("");
      }
    } catch (err) {
      showToast(String(err));
    }
  };

  const handleCopyCode = async () => {
    if (!detectedCode) return;
    try {
      await navigator.clipboard.writeText(detectedCode);
      setCopiedCode(true);
      showToast(`Copied code ${detectedCode}`);
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      showToast("Could not copy to clipboard");
    }
  };

  const handleOpenUrl = async (url: string) => {
    try {
      await openPathDefaultNative(url);
    } catch {
      window.open(url, "_blank", "noopener,noreferrer");
    }
  };

  return (
    <Modal open={Boolean(request)} onClose={handleClose} ariaLabel="Sign in">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-edge">
        <div className="flex items-center gap-2 min-w-0">
          {request?.kind === "github" ? (
            <GitHubIcon size={16} />
          ) : request?.providerId ? (
            <ProviderBrandIcon providerId={request.providerId as ProviderId} size={18} bare active />
          ) : (
            <KeyRound className="h-4 w-4 text-accent" />
          )}
          <h2 className="text-sm font-semibold text-ink truncate">
            Sign in to {request?.title ?? "Account"}
          </h2>
        </div>
        <Button variant="ghost" size="icon" onClick={handleClose}>
          <X className="h-4 w-4" />
        </Button>
      </div>

      {/* Body */}
      <div className="p-4 space-y-3">
        {status === "install_gh" ? (
          <div className="rounded-xl border border-warning/30 bg-warning-soft/40 p-3.5 space-y-2.5">
            <div className="flex items-start gap-2 text-xs text-ink">
              <AlertCircle className="h-4 w-4 text-warning shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-medium">GitHub CLI (`gh`) is required to connect GitHub</p>
                <p className="text-muted">
                  Install the official GitHub CLI, then return here and try again.
                </p>
              </div>
            </div>
            <Button
              variant="primary"
              size="sm"
              onClick={() => void handleOpenUrl("https://cli.github.com/")}
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>Download GitHub CLI</span>
            </Button>
          </div>
        ) : (
          <>
            {/* Prominent one-time code card (e.g. GitHub OAuth device code) */}
            {detectedCode && (
              <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border border-accent/40 bg-accent-soft/40">
                <div className="min-w-0">
                  <div className="text-[10.5px] uppercase tracking-wider text-muted font-medium">
                    One-time code
                  </div>
                  <div className="font-mono text-lg font-bold tracking-widest text-ink">
                    {detectedCode}
                  </div>
                </div>
                <Button variant="primary" size="sm" onClick={() => void handleCopyCode()}>
                  {copiedCode ? (
                    <>
                      <Check className="h-3.5 w-3.5" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>Copy code</span>
                    </>
                  )}
                </Button>
              </div>
            )}

            {/* Quick action buttons for detected auth URLs & "Press Enter" prompts */}
            {(detectedUrls.length > 0 || (asksForEnter && status === "running")) && (
              <div className="flex flex-wrap items-center gap-2">
                {detectedUrls.map((url) => (
                  <Button
                    key={url}
                    variant="secondary"
                    size="sm"
                    onClick={() => void handleOpenUrl(url)}
                  >
                    <ExternalLink className="h-3.5 w-3.5 text-accent" />
                    <span className="max-w-[260px] truncate">{url.replace(/^https?:\/\//, "")}</span>
                  </Button>
                ))}
                {asksForEnter && status === "running" && (
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => void handleSend("")}
                  >
                    <span>Continue (Enter)</span>
                  </Button>
                )}
              </div>
            )}

            {/* Live output box */}
            <div className="rounded-xl border border-edge bg-terminal p-3 max-h-48 overflow-y-auto font-mono text-[11.5px] leading-relaxed text-muted whitespace-pre-wrap break-words">
              {status === "starting" && !output ? (
                <span className="inline-flex items-center gap-2 text-faint">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" />
                  <span>Starting official sign-in…</span>
                </span>
              ) : (
                output || (
                  <span className="text-faint">Waiting for sign-in prompt…</span>
                )
              )}
              <div ref={logEndRef} />
            </div>

            {/* Interactive stdin input (for pasting tokens, codes, or confirming prompts) */}
            {status === "running" && sessionId && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleSend();
                }}
                className="flex items-center gap-2"
              >
                <input
                  value={inputVal}
                  onChange={(e) => setInputVal(e.target.value)}
                  placeholder="Paste verification code / token or press Enter…"
                  className="flex-1 min-w-0 h-9 px-3 rounded-lg bg-card border border-edge text-xs text-ink placeholder:text-faint focus:outline-none focus:border-accent/60"
                />
                <Button type="submit" variant="secondary" size="sm">
                  <Send className="h-3.5 w-3.5" />
                  <span>Send</span>
                </Button>
              </form>
            )}

            {/* Success / Error footer */}
            {status === "success" && (
              <div className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border border-success/35 bg-success-soft/40 text-xs text-success">
                <span className="inline-flex items-center gap-2 font-medium">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>Signed in successfully!</span>
                </span>
                <Button variant="primary" size="xs" onClick={handleClose}>
                  Done
                </Button>
              </div>
            )}

            {status === "error" && errorMsg && (
              <div className="flex items-start gap-2 px-3 py-2.5 rounded-xl border border-danger/35 bg-danger-soft text-xs text-danger">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span className="break-words">{errorMsg}</span>
              </div>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
