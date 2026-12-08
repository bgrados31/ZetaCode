import { useEffect, useRef, useState } from "react";
import { ChatRoundLineIcon } from "@solar-icons/react/linear";
import {
  ArrowUpRight,
  CornerDownLeft,
  Paperclip,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { useZetaStore } from "../../core/store/useZetaStore";
import { cn } from "../../lib/cn";
import { tx } from "../../lib/i18n";

export interface SideChatAttachment {
  label: string;
  content: string;
  kind: "file" | "diff";
}

export interface SideChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: string;
  attachedLabel?: string;
}

export interface SideChatSession {
  id: string;
  parentThreadId: string;
  backendThreadId?: string;
  title: string;
  updatedAt: string;
  streaming?: boolean;
  messages: SideChatMessage[];
}

interface SideChatPanelProps {
  parentThreadId: string;
  activeSideChatId: string | null;
  sideChats: SideChatSession[];
  activeContextFile?: SideChatAttachment | null;
  onSelectSideChat: (id: string) => void;
  onCreateSideChat: () => void;
  onDeleteSideChat: (id: string) => void;
  onSendSideMessage: (
    sideChatId: string,
    text: string,
    attachment?: SideChatAttachment | null,
  ) => void;
  onSendToMainChat?: (text: string) => void;
}

export function SideChatPanel({
  activeSideChatId,
  sideChats,
  activeContextFile,
  onSelectSideChat,
  onCreateSideChat,
  onDeleteSideChat,
  onSendSideMessage,
  onSendToMainChat,
}: SideChatPanelProps) {
  const [draft, setDraft] = useState("");
  const [attachActive, setAttachActive] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const showToast = useZetaStore((s) => s.showToast);

  const active =
    sideChats.find((c) => c.id === activeSideChatId) ?? sideChats[0] ?? null;

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [active?.messages.length, active?.messages[active.messages.length - 1]?.content]);

  useEffect(() => {
    if (!activeContextFile) setAttachActive(false);
  }, [activeContextFile]);

  const handleSubmit = () => {
    if (!active || !draft.trim() || active.streaming) return;
    onSendSideMessage(
      active.id,
      draft.trim(),
      attachActive && activeContextFile ? activeContextFile : null,
    );
    setDraft("");
    setAttachActive(false);
  };

  return (
    <div className="flex flex-col h-full min-h-0 rounded-xl border border-edge bg-terminal/60 overflow-hidden">
      {/* Side Chat Session Bar */}
      <div className="flex items-center justify-between gap-2 px-2.5 h-9 border-b border-edge bg-shell/90 shrink-0">
        <div className="flex items-center gap-1 min-w-0 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {sideChats.map((sc) => {
            const isActive = sc.id === active?.id;
            return (
              <div
                key={sc.id}
                onClick={() => onSelectSideChat(sc.id)}
                className={cn(
                  "group flex items-center gap-1.5 px-2 py-1 rounded-md text-[11px] cursor-pointer transition-colors shrink-0 border",
                  isActive
                    ? "bg-raised-hover text-ink border-edge-strong font-medium"
                    : "text-muted hover:text-ink hover:bg-raised/60 border-transparent",
                )}
              >
                <ChatRoundLineIcon className="w-3 h-3 text-accent shrink-0" />
                <span className="truncate max-w-[130px]">{sc.title}</span>
                {sideChats.length > 1 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteSideChat(sc.id);
                    }}
                    className="opacity-0 group-hover:opacity-80 hover:!opacity-100 text-faint hover:text-danger cursor-pointer"
                    title={tx("Delete side chat")}
                  >
                    <Trash2 className="w-2.5 h-2.5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        <button
          type="button"
          onClick={onCreateSideChat}
          title={tx("New side chat")}
          className="flex items-center gap-1 px-2 py-1 rounded-md text-[11px] text-muted hover:text-ink hover:bg-raised transition-colors shrink-0 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{tx("New")}</span>
        </button>
      </div>

      {/* Messages Area */}
      <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-3">
        {!active || active.messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-4 space-y-2 select-none">
            <div className="flex items-center justify-center w-9 h-9 rounded-xl bg-raised border border-edge text-accent">
              <ChatRoundLineIcon className="w-4.5 h-4.5" />
            </div>
            <div className="text-xs font-medium text-ink">{tx("Side Chat")}</div>
            <p className="text-[11.5px] text-faint max-w-[260px] leading-relaxed">
              {tx("Ask quick questions, draft ideas, or explore code in parallel")}
              without cluttering your main thread.
            </p>
          </div>
        ) : (
          active.messages.map((msg) => (
            <div
              key={msg.id}
              className={cn(
                "flex flex-col gap-1",
                msg.role === "user" ? "items-end" : "items-start",
              )}
            >
              <div
                className={cn(
                  "max-w-[90%] rounded-xl px-3 py-2 text-xs leading-relaxed whitespace-pre-wrap break-words border",
                  msg.role === "user"
                    ? "bg-raised-hover text-ink border-edge-strong"
                    : "bg-card/85 text-ink/95 border-edge",
                )}
              >
                {msg.attachedLabel && (
                  <div className="mb-1.5 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-accent/15 text-accent font-mono text-[10px]">
                    <Paperclip className="w-2.5 h-2.5 shrink-0" />
                    <span className="truncate max-w-[200px]">{msg.attachedLabel}</span>
                  </div>
                )}
                <div>
                  {msg.content ||
                    (active.streaming && msg.role === "assistant" ? (
                      <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-accent">
                        <span className="w-1.5 h-1.5 rounded-full bg-accent animate-pulse" />
                        {tx("Thinking…")}
                      </span>
                    ) : null)}
                </div>
              </div>
              {msg.role === "assistant" && msg.content && onSendToMainChat && (
                <button
                  type="button"
                  onClick={() => {
                    onSendToMainChat(msg.content);
                    showToast(tx("Sent side chat insight to main thread"));
                  }}
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] text-faint hover:text-accent transition-colors cursor-pointer"
                >
                  <ArrowUpRight className="w-3 h-3" />
                  <span>{tx("Send to main chat")}</span>
                </button>
              )}
            </div>
          ))
        )}
        <div ref={endRef} />
      </div>

      {/* Side Chat Composer */}
      <div className="border-t border-edge bg-shell/90 p-2.5 space-y-1.5 shrink-0">
        {attachActive && activeContextFile && (
          <div className="flex items-center justify-between gap-2 px-2 py-1 rounded-md bg-accent/12 border border-accent/30 text-[11px] text-accent">
            <span className="flex items-center gap-1.5 min-w-0 font-mono">
              <Paperclip className="w-3 h-3 shrink-0" />
              <span className="truncate">
                Attached {activeContextFile.kind}: {activeContextFile.label}
              </span>
            </span>
            <button
              type="button"
              onClick={() => setAttachActive(false)}
              aria-label={tx("Remove attached file")}
              className="text-accent/80 hover:text-accent cursor-pointer shrink-0"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        )}
        <div className="flex items-center gap-1.5 rounded-lg bg-bg/75 border border-edge focus-within:border-accent/45 px-2 py-1.5 transition-colors">
          {activeContextFile && (
            <button
              type="button"
              onClick={() => setAttachActive((v) => !v)}
              title={`Attach active ${activeContextFile.kind}: ${activeContextFile.label}`}
              className={cn(
                "flex items-center justify-center h-6 w-6 rounded-md transition-colors cursor-pointer shrink-0",
                attachActive
                  ? "bg-accent/20 text-accent"
                  : "text-muted hover:text-ink hover:bg-raised",
              )}
            >
              <Paperclip className="w-3.5 h-3.5" />
            </button>
          )}
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                handleSubmit();
              }
            }}
            placeholder={
              active?.streaming
                ? "Waiting for model response…"
                : "Ask in side chat…"
            }
            className="flex-1 min-w-0 bg-transparent text-xs text-ink placeholder:text-faint focus:outline-none"
          />
          <button
            type="button"
            disabled={!draft.trim() || !active || Boolean(active.streaming)}
            onClick={handleSubmit}
            className="flex items-center justify-center h-6 w-6 rounded-md bg-raised hover:bg-raised-hover text-ink disabled:opacity-35 transition-colors cursor-pointer shrink-0"
          >
            <CornerDownLeft className="w-3 h-3" />
          </button>
        </div>
      </div>
    </div>
  );
}
