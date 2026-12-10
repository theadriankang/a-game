import { notFound, redirect } from "next/navigation";
import { getSessionUserId } from "@/lib/session";
import { getAcceptedFriend } from "@/lib/friends/service";
import { trackSilently } from "@/lib/track";
import { FriendDetail } from "./friend-detail";

type RouteParams = { params: Promise<{ id: string }> };

export default async function FriendPage({ params }: RouteParams) {
  const userId = await getSessionUserId();
  if (!userId) {
    redirect("/sign-in");
  }

  const { id } = await params;
  const friend = await getAcceptedFriend(id, userId);
  if (!friend) {
    notFound();
  }

  await trackSilently(userId, "friends");

  return <FriendDetail friendshipId={friend.friendshipId} name={friend.name} />;
}
