import { redirect } from "next/navigation";
import { getSessionUserId } from "@/lib/session";
import { listFriendships } from "@/lib/friends/service";
import { trackSilently } from "@/lib/track";
import { FriendsPanel } from "./friends-panel";

export default async function FriendsPage() {
  const userId = await getSessionUserId();
  if (!userId) {
    redirect("/sign-in");
  }

  await trackSilently(userId, "friends");

  return <FriendsPanel initial={await listFriendships(userId)} />;
}
