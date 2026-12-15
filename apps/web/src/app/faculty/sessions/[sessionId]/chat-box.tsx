"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Send, MessageSquare } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/ui/blocks";
import { cn, fmtTime } from "@/lib/utils";
import { createClient } from "@/lib/supabase/client";
import { postSessionChat } from "../actions";

type Msg = { id: string; message: string; created_at: string; user_id: string; name: string; staff: boolean };

/** In-portal live chat for a session: realtime inserts via Supabase channel, with a refresh fallback. */
export function ChatBox({ sessionId, me, live, initial }: { sessionId: string; me: string; live: boolean; initial: Msg[] }) {
  const router = useRouter();
  const [msgs, setMsgs] = React.useState<Msg[]>(initial);
  const [text, setText] = React.useState("");
  const [pending, start] = React.useTransition();
  const endRef = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => setMsgs(initial), [initial]);
  React.useEffect(() => { endRef.current?.scrollIntoView({ block: "end" }); }, [msgs.length]);
  React.useEffect(() => {
    const supabase = createClient();
    const ch = supabase.channel(`session-chat-${sessionId}`).on("postgres_changes", { event: "INSERT", schema: "public", table: "session_chat", filter: `session_id=eq.${sessionId}` }, (payload) => {
      const r = payload.new as { id: string; message: string; created_at: string; user_id: string };
      setMsgs((m) => m.some((x) => x.id === r.id) ? m : [...m, { ...r, name: r.user_id === me ? "You" : "Student", staff: r.user_id === me }]);
    }).subscribe();
    const t = live ? setInterval(() => router.refresh(), 15000) : undefined;
    return () => { supabase.removeChannel(ch); if (t) clearInterval(t); };
  }, [sessionId, me, live, router]);
  const send = () => { const m = text.trim(); if (!m) return; start(async () => { const r = await postSessionChat({ session_id: sessionId, message: m }); if (r.ok) setText(""); else toast.error(r.error); }); };
  return (
    <div className="ssu-card flex h-[480px] flex-col">
      <div className="flex items-center gap-2 border-b px-4 py-3"><MessageSquare className="h-4 w-4 text-primary" /><span className="font-semibold">Live chat</span><span className="text-xs text-muted-foreground">{live ? "session is live" : "session not live — messages still visible to students"}</span></div>
      <div className="flex-1 space-y-2 overflow-y-auto p-4">
        {msgs.length === 0 ? <EmptyState icon={MessageSquare} title="No messages yet" className="py-8" /> : msgs.map((m) => (
          <div key={m.id} className={cn("flex", m.user_id === me ? "justify-end" : "justify-start")}>
            <div className={cn("max-w-[75%] rounded-2xl px-3 py-2 text-sm", m.user_id === me ? "bg-primary text-white" : m.staff ? "bg-gold/25" : "bg-muted")}>
              <div className={cn("mb-0.5 text-[10px] font-semibold", m.user_id === me ? "text-white/80" : "text-muted-foreground")}>{m.name} · {fmtTime(m.created_at)}</div>
              <div className="whitespace-pre-wrap">{m.message}</div>
            </div>
          </div>
        ))}
        <div ref={endRef} />
      </div>
      <form className="flex gap-2 border-t p-3" onSubmit={(e) => { e.preventDefault(); send(); }}>
        <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="Message students…" aria-label="Message" />
        <Button type="submit" loading={pending} aria-label="Send"><Send /></Button>
      </form>
    </div>
  );
}
