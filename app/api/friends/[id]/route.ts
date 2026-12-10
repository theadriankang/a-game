import { NextResponse } from "next/server";
import { getSessionUserId } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { dbErrorResponse } from "@/lib/api-error";
import { otherUserId } from "@/lib/friends/pair";

// Next.js 15 passes dynamic route params as a Promise, not a plain object.
type RouteContext = { params: Promise<{ id: string }> };

// Accept a friend request. Only the person it was sent to can: the one who sent it can only cancel (DELETE).
export async function PATCH(_request: Request, { params }: RouteContext) {
  const userId = await getSessionUserId();
  if (!userId) {
    return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  }
  const { id } = await params;

  try {
    const friendship = await prisma.friendship.findUnique({ where: { id } });
    if (!friendship || otherUserId(friendship, userId) === null) {
      return NextResponse.json({ error: "Request not found." }, { status: 404 });
    }
    if (friendship.status === "ACCEPTED") {
      return NextResponse.json({ status: "ACCEPTED" });
    }
    if (friendship.requestedById === userId) {
      return NextResponse.json({ error: "You can't accept your own request." }, { status: 403 });
    }

    await prisma.friendship.update({ where: { id }, data: { status: "ACCEPTED" } });
    return NextResponse.json({ status: "ACCEPTED" });
  } catch (error) {
    return dbErrorResponse(error);
  }
}

// Decline a request, cancel one you sent, or unfriend: either person can end it, and the row just goes away.
export async function DELETE(_request: Request, { params }: RouteContext) {
  const userId = await getSessionUserId();
  if (!userId) {
    return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  }
  const { id } = await params;

  try {
    const friendship = await prisma.friendship.findUnique({ where: { id } });
    if (!friendship || otherUserId(friendship, userId) === null) {
      return NextResponse.json({ error: "Friend not found." }, { status: 404 });
    }
    await prisma.friendship.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return dbErrorResponse(error);
  }
}
