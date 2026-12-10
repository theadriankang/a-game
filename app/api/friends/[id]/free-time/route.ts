import { NextRequest, NextResponse } from "next/server";
import { getSessionUserId } from "@/lib/session";
import { dbErrorResponse } from "@/lib/api-error";
import { getAcceptedFriend, loadFreeTime } from "@/lib/friends/service";

type RouteContext = { params: Promise<{ id: string }> };

// When you and this friend are both free, for one real semester (?term=2026-1, meaning AY2026/27 Sem 1; defaults to the
// current or next one you've both saved a timetable for). Only the shared gaps come back, not either person's lessons.
export async function GET(request: NextRequest, { params }: RouteContext) {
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
    return NextResponse.json(await loadFreeTime(userId, friend.friendId, friend.name, request.nextUrl.searchParams.get("term")));
  } catch (error) {
    return dbErrorResponse(error);
  }
}
