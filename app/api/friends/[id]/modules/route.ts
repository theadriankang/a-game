import { NextResponse } from "next/server";
import { getSessionUserId } from "@/lib/session";
import { dbErrorResponse } from "@/lib/api-error";
import { getAcceptedFriend, loadSharedModules } from "@/lib/friends/service";

type RouteContext = { params: Promise<{ id: string }> };

// What you and this friend could take together: modules you both have planned, ones either of you could join the other
// on (and which degree requirement that would fill), and compulsory modules you both still need.
export async function GET(_request: Request, { params }: RouteContext) {
  const userId = await getSessionUserId();
  if (!userId) {
    return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  }
  const { id } = await params;

  try {
    const friend = await getAcceptedFriend(id, userId);
    if (!friend) {
      return NextResponse.json({ error: "Friend not found." }, { status: 404 });
    }
    return NextResponse.json(await loadSharedModules(userId, friend.friendId));
  } catch (error) {
    return dbErrorResponse(error);
  }
}
