"use client";
import * as React from "react";
import { toast } from "sonner";
import { Send, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Avatar } from "@/components/ui/primitives";
import { createClient } from "@/lib/supabase/client";
import { cn, fmtTime, fmtDate } from "@/lib/utils";
import { sendChatMessage, fetchChatMessages, type ChatMessage } from "./actions";

type Member = { id: string; name: string; photo: string | null };

/** Mentor group chat: Supabase realtime on `chat_messages` when available, with a 5 s polling fallback. */
export function ChatRoom({ room, me, members, initial }: { room: string; me: string; members: Member[]; initial: ChatMessage[] }) {
  const [messages, setMessages] = React.useState<ChatMessage[]>(initial);
  const [text, setText] = React.useState("");
  const [pending, start] = React.useTransition();
  const listRef = React.useRef<HTMLDivElement>(null);
  const byId = React.useMemo(() => new Map(members.map((m) => [m.id, m])), [members]);
  const lastAt = messages.at(-1)?.created_at;

  const merge = React.useCallback((incoming: ChatMessage[]) => {
    if (!incoming.length) return;
    setMessages((cur) => { const seen = new Set(cur.map((m) => m.id)); const add = incoming.filter((m) => !seen.has(m.id)); return add.length ? [...cur, ...add].sort((a, b) => a.created_at.localeCompare(b.created_at)) : cur; });
  }, []);

  // realtime
  React.useEffect(() => {
    const supabase = createClient();
    const ch = supabase.channel(`chat-${room}`).on("postgres_changes", { event: "INSERT", schema: "public", table: "chat_messages", filter: `room=eq.${room}` }, (p) => merge([p.new as ChatMessage])).subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [room, merge]);
  // polling fallback
  React.useEffect(() => {
    const t = setInterval(async () => { try { merge(await fetchChatMessages(lastAt)); } catch { /* offline */ } }, 5000);
    return () => clearInterval(t);
  }, [lastAt, merge]);
  React.useEffect(() => { listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" }); }, [messages.length]);

  function send() {
    const body = text.trim();
    if (!body) return;
    start(async () => {
      const r = await sendChatMessage(body);
      if (!r.ok) { toast.error(r.error); return; }
      merge([r.message]);
      setText("");
    });
  }

  let lastDay = "";
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_240px]">
      <div className="flex h-[70vh] min-h-[420px] flex-col rounded-2xl border bg-card">
        <div ref={listRef} className="flex-1 space-y-2 overflow-y-auto p-4">
          {messages.length === 0 ? <div className="flex h-full flex-col items-center justify-center text-center text-sm text-muted-foreground"><Users className="mb-2 h-8 w-8 text-primary" />No messages yet. Say hello to your group!</div> : null}
          {messages.map((m) => {
            const day = fmtDate(m.created_at);
            const divider = day !== lastDay; lastDay = day;
            const mine = m.sender_id === me;
            const who = byId.get(m.sender_id);
            return (
              <React.Fragment key={m.id}>
                {divider ? <div className="my-2 text-center text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{day}</div> : null}
                <div className={cn("flex items-end gap-2", mine && "flex-row-reverse")}>
                  <Avatar src={who?.photo} name={who?.name ?? "?"} size="sm" />
                  <div className={cn("max-w-[75%] rounded-2xl px-3 py-2 text-sm shadow-sm", mine ? "rounded-br-sm bg-primary text-white" : "rounded-bl-sm bg-sand")}>
                    {!mine ? <div className="mb-0.5 text-[11px] font-semibold text-maroon">{who?.name ?? "Member"}</div> : null}
                    <div className="whitespace-pre-wrap break-words">{m.body}</div>
                    <div className={cn("mt-0.5 text-right text-[10px]", mine ? "text-white/70" : "text-muted-foreground")}>{fmtTime(m.created_at)}</div>
                  </div>
                </div>
              </React.Fragment>
            );
          })}
        </div>
        <form className="flex gap-2 border-t p-3" onSubmit={(e) => { e.preventDefault(); send(); }}>
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Message your group…" aria-label="Message" className="h-10 flex-1 rounded-lg border bg-card px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" maxLength={2000} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }} />
          <Button type="submit" loading={pending} aria-label="Send"><Send /> <span className="hidden sm:inline">Send</span></Button>
        </form>
      </div>
      <aside className="rounded-2xl border bg-card p-3">
        <div className="mb-2 flex items-center gap-2 text-sm font-semibold"><Users className="h-4 w-4 text-primary" /> Members <span className="ml-auto rounded-full bg-sand px-2 text-xs text-maroon">{members.length}</span></div>
        <ul className="max-h-[60vh] space-y-1 overflow-y-auto">
          {members.map((m) => <li key={m.id} className="flex items-center gap-2 rounded-lg px-2 py-1 text-sm"><Avatar src={m.photo} name={m.name} size="sm" /><span className="truncate">{m.name}{m.id === me ? " (you)" : ""}</span></li>)}
        </ul>
      </aside>
    </div>
  );
}
