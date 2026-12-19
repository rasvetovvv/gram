import type { Metadata } from "next";
import { GroupInviteView } from "@/components/chats/group-invite-view";

export const metadata: Metadata = { title: "Channel" };

export default async function ChatChannelPage({ params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;
  return <GroupInviteView code={handle.toLowerCase()} byPublicHandle />;
}
