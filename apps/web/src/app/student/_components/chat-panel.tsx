"use client";
import * as React from "react";
import type { DirectoryRow } from "@/lib/directory";
import { Send, MessageSquare, GraduationCap } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Avatar } from "@/components/ui/primitives";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn, fmtTime } from "@/lib/utils";

type Msg = { id: string; room: string; sender_id: string; body: string; created_at: string };
type Person = { id: string; full_name: string; photo_url: string | null; roles: string[] };

/**
 * Chat room backed by `chat_messages` with Supabase realtime + polling fallback.
 * Rooms: content:<id> (faculty chat beside video), group:<id>, dm:<a>:<b>.
 */
export function ChatPanel({ room, me, title = "Chat", facultyIds = [], readOnly, className, placeholder = "Type a message…", height = "h-[420px]", sendAction, emptyText = "No messages yet. Say hello!", note }: { room: string; me: { id: string; name: string; photo?: string | null }; title?: string; facultyIds?: string[]; readOnly?: boolean; className?: string; placeholder?: string; height?: string; /** Server-side send (validates, then notifies the other side). Without it the browser inserts directly. */ sendAction?: (body: string) => Promise<{ ok: true; message: Msg } | { ok: false; error: string }>; emptyText?: string; note?: string }) {
  const supabase = React.useMemo(() => createClient(), []);
  const [msgs, setMsgs] = React.useState<Msg[]>([]);
  const [people, setPeople] = React.useState<Record<string, Person>>({});
  const [text, setText] = React.useState("");
  const [sending, setSending] = React.useState(false);
  const [live, setLive] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const listRef = React.useRef<HTMLDivElement>(null);
  const peopleRef = React.useRef(people);
  peopleRef.current = people;

  const loadPeople = React.useCallback(async (ids: string[]) => {
    const missing = Array.from(new Set(ids)).filter((id) => !peopleRef.current[id]);
    if (!missing.length) return;
    const { data } = await supabase.from("directory").select("id, full_name, photo_url, roles").in("id", missing).overrideTypes<DirectoryRow[], { merge: false }>();
    const next: Record<string, Person> = {};
    for (const id of missing) next[id] = { id, full_name: "Student", photo_url: null, roles: [] };
    for (const p of data ?? []) next[p.id] = { id: p.id, full_name: p.full_name || "Student", photo_url: p.photo_url, roles: p.roles as string[] };
    setPeople((prev) => ({ ...prev, ...next }));
  }, [supabase]);

  const load = React.useCallback(async () => {
    const { data } = await supabase.from("chat_messages").select("id, room, sender_id, body, created_at").eq("room", room).order("created_at", { ascending: true }).limit(200);
    if (data) {
      setMsgs(data);
      void loadPeople(data.map((m) => m.sender_id));
    }
  }, [supabase, room, loadPeople]);

  React.useEffect(() => {
    void load();
    const channel = supabase
      .channel(`chat-${room}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "chat_messages", filter: `room=eq.${room}` }, (payload) => {
        const m = payload.new as Msg;
        setMsgs((prev) => (prev.some((x) => x.id === m.id) ? prev : [...prev, m]));
        void loadPeople([m.sender_id]);
      })
      .subscribe((status) => setLive(status === "SUBSCRIBED"));
    const poll = setInterval(() => void load(), live ? 30_000 : 8_000);
    return () => {
      clearInterval(poll);
      void supabase.removeChannel(channel);
    };
  }, [supabase, room, load, loadPeople, live]);

  React.useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [msgs.length]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    setError(null);
    const optimistic: Msg = { id: `tmp-${Date.now()}`, room, sender_id: me.id, body, created_at: new Date().toISOString() };
    setMsgs((prev) => [...prev, optimistic]);
    setText("");
    let data: Msg | null = null;
    let failed = false;
    if (sendAction) {
      const r = await sendAction(body).catch(() => ({ ok: false as const, error: "Could not send" }));
      if (r.ok) data = r.message; else { failed = true; setError(r.error); }
    } else {
      const res = await supabase.from("chat_messages").insert({ room, sender_id: me.id, body }).select("id, room, sender_id, body, created_at").single();
      data = res.data; failed = !!res.error;
    }
    setMsgs((prev) => prev.map((m) => (m.id === optimistic.id ? (data ?? m) : m)));
    if (failed) { setMsgs((prev) => prev.filter((m) => m.id !== optimistic.id)); setText(body); }
    setSending(false);
  }

  const isFaculty = (id: string) => facultyIds.includes(id) || (people[id]?.roles ?? []).some((r) => ["faculty", "admin", "super_admin", "mentor"].includes(r));

  return (
    <div className={cn("flex flex-col overflow-hidden rounded-2xl border bg-card shadow-sm", height, className)}>
      <div className="flex items-center gap-2 border-b bg-sand/60 px-3 py-2">
        <MessageSquare className="h-4 w-4 text-primary" />
        <span className="text-sm font-semibold">{title}</span>
        <span className={cn("ml-auto h-2 w-2 rounded-full", live ? "bg-green" : "bg-gold")} title={live ? "Live" : "Polling"} aria-label={live ? "Live" : "Polling"} />
      </div>
      <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto p-3">
        {note ? <p className="rounded-lg bg-muted/60 px-2 py-1.5 text-[11px] text-muted-foreground">{note}</p> : null}
        {msgs.length === 0 ? <p className="py-8 text-center text-xs text-muted-foreground">{emptyText}</p> : null}
        {msgs.map((m) => {
          const mine = m.sender_id === me.id;
          const p = people[m.sender_id];
          const fac = isFaculty(m.sender_id);
          return (
            <div key={m.id} className={cn("flex items-end gap-2", mine && "flex-row-reverse")}>
              <Avatar size="sm" src={mine ? me.photo : p?.photo_url} name={mine ? me.name : p?.full_name} />
              <div className={cn("max-w-[78%] rounded-2xl px-3 py-2 text-sm shadow-sm", mine ? "rounded-br-sm bg-primary text-white" : fac ? "rounded-bl-sm border border-gold/50 bg-gold/10" : "rounded-bl-sm bg-muted")}>
                <div className={cn("mb-0.5 flex items-center gap-1 text-[10px] font-semibold", mine ? "text-white/80" : "text-muted-foreground")}>
                  {mine ? "You" : p?.full_name ?? "…"}
                  {fac && !mine ? <span className="inline-flex items-center gap-0.5 rounded-full bg-gold px-1.5 text-[9px] text-ink"><GraduationCap className="h-2.5 w-2.5" /> Faculty</span> : null}
                  <span className="font-normal opacity-70">· {fmtTime(m.created_at)}</span>
                </div>
                <div className="whitespace-pre-wrap break-words">{m.body}</div>
              </div>
            </div>
          );
        })}
      </div>
      {readOnly ? (
        <div className="border-t px-3 py-2 text-center text-xs text-muted-foreground">Chat is read-only for your account.</div>
      ) : (
        <>{error ? <p role="alert" className="border-t px-3 pt-2 text-xs text-destructive">{error}</p> : null}
        <form onSubmit={send} className="flex items-center gap-2 border-t p-2">
          <Input value={text} onChange={(e) => setText(e.target.value)} placeholder={placeholder} aria-label="Message" maxLength={2000} />
          <Button type="submit" size="icon" aria-label="Send" loading={sending} disabled={!text.trim()}><Send /></Button>
        </form></>
      )}
    </div>
  );
}
