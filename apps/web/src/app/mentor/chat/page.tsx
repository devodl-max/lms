import type { Metadata } from "next";
import { MessageSquare } from "lucide-react";
import { PageHeader } from "@/components/ui/blocks";
import { requireRole } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { getLearners, chatRoom } from "@/lib/mentor";
import { ChatRoom } from "./chat-room";

export const metadata: Metadata = { title: "Group chat" };
export const dynamic = "force-dynamic";

export default async function MentorChatPage() {
  const user = await requireRole("mentor");
  const room = chatRoom(user.id);
  const [learners, { data: messages }] = await Promise.all([
    getLearners(user.id),
    createAdminClient().from("chat_messages").select("id, sender_id, body, created_at").eq("room", room).order("created_at", { ascending: true }).limit(200),
  ]);
  const members = [{ id: user.id, name: `${user.full_name} (mentor)`, photo: user.photo_url }, ...learners.map((l) => ({ id: l.id, name: l.full_name, photo: l.photo_url }))];
  return (
    <>
      <PageHeader title="Mentor group chat" subtitle={`Room for all ${learners.length} of your learners. Messages are visible to the whole group.`} icon={MessageSquare} />
      <ChatRoom room={room} me={user.id} members={members} initial={messages ?? []} />
    </>
  );
}
