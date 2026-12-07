import { useEffect, useRef, useState } from "react";
import { ChatRoundLineIcon } from "@solar-icons/react/Linear";
import { ArrowUpRight, CornerDownLeft, Plus, Trash2 } from "lucide-react";
import { useZetaStore } from "../../core/store/useZetaStore";
import { cn } from "../../lib/cn";

export interface SideChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: string;
}

export interface SideChatSession {
  id: string;
  parentThreadId: string;
  title: string;
  updatedAt: string;
  messages: SideChatMessage[];
}

interface SideChatPanelProps {
  parentThreadId: string;
  activeSideChatId: string | null;
  sideChats: SideChatSession[];
  onSelectSideChat: (id: string) => void;
  onCreateSideChat: () => void;
  onDeleteSideChat: (id: string) => void;
  onSendSideMessage: (sideChatId: string, text: string) => void;
  onSendToMainChat?: (text: string) => void;
}

export function SideChatPanel({
  activeSideChatId,
  sideChats,
  onSelectSideChat,
  onCreateSideChat,
  onDeleteSideChat,
  onSendSideMessage,
  onSendToMainChat,
}: SideChatPanelProps) {
  const [draft, setDraft] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  const showToast = useZetaStore((s) => s.showToast);

  const active =
    sideChats.find((c) => c.id === activeSideChatId) ?? sideChats[0] ?? null;

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [active?.messages.length]);

  const handleSubmit = () => {
    if (!active || !draft.trim()) return;
    onSendSideMessage(active.id, draft.trim());
    setDraft("");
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
                    title="Delete side chat"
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
          title="New side chat"
          className="flex items-center gap-1 px-2 py-1 rounded-md text-[11px] text-muted hover:text-ink hover:bg-raised transition-colors shrink-0 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>New</span>
        </button>
      </div>

      {/* Messages Area */}
      <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-3">
        {!active || active.messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-4 space-y-2 select-none">
            <div className="flex items-center justify-center w-9 h-9 rounded-xl bg-raised border border-edge text-accent">
              <ChatRoundLineIcon className="w-4.5 h-4.5" />
            </div>
            <div className="text-xs font-medium text-ink">Side Chat</div>
            <p className="text-[11.5px] text-faint max-w-[260px] leading-relaxed">
              Ask quick questions, draft ideas, or explore code in parallel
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
                {msg.content}
              </div>
              {msg.role === "assistant" && onSendToMainChat && (
                <button
                  type="button"
                  onClick={() => {
                    onSendToMainChat(msg.content);
                    showToast("Sent side chat insight to main thread");
                  }}
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] text-faint hover:text-accent transition-colors cursor-pointer"
                >
                  <ArrowUpRight className="w-3 h-3" />
                  <span>Send to main chat</span>
                </button>
              )}
            </div>
          ))
        )}
        <div ref={endRef} />
      </div>

      {/* Side Chat Composer */}
      <div className="border-t border-edge bg-shell/90 p-2.5 shrink-0">
        <div className="flex items-center gap-2 rounded-lg bg-bg/75 border border-edge focus-within:border-accent/45 px-2.5 py-1.5 transition-colors">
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
            placeholder="Ask in side chat…"
            className="flex-1 min-w-0 bg-transparent text-xs text-ink placeholder:text-faint focus:outline-none"
          />
          <button
            type="button"
            disabled={!draft.trim() || !active}
            onClick={handleSubmit}
            className="flex items-center justify-center h-6 w-6 rounded-md bg-raised hover:bg-raised-hover text-ink disabled:opacity-35 transition-colors cursor-pointer"
          >
            <CornerDownLeft className="w-3 h-3" />
          </button>
        </div>
      </div>
    </div>
  );
}
