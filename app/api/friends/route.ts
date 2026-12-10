import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { getSessionUserId } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { dbErrorResponse } from "@/lib/api-error";
import { canonicalPair } from "@/lib/friends/pair";
import { listFriendships, MAX_PENDING_OUTGOING } from "@/lib/friends/service";

// Friends are added by exact email, the one thing that's unique and already known between people who know each other.
// There's deliberately no search by name: nobody can browse the user list.

const requestSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email"),
});

export async function GET() {
  const userId = await getSessionUserId();
  if (!userId) {
    return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  }

  try {
    return NextResponse.json(await listFriendships(userId));
  } catch (error) {
    return dbErrorResponse(error);
  }
}

// Send a friend request. If they've already asked you, that's the same as accepting theirs.
export async function POST(request: Request) {
  const userId = await getSessionUserId();
  if (!userId) {
    return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  }

  const parsed = requestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
  }

  try {
    const target = await prisma.user.findUnique({ where: { email: parsed.data.email }, select: { id: true } });
    if (!target) {
      return NextResponse.json({ error: "No A-Game account uses that email." }, { status: 404 });
    }
    if (target.id === userId) {
      return NextResponse.json({ error: "That's your own email." }, { status: 400 });
    }

    const pair = canonicalPair(userId, target.id);
    const existing = await prisma.friendship.findUnique({ where: { userAId_userBId: pair } });
    if (existing) {
      if (existing.status === "ACCEPTED") {
        return NextResponse.json({ error: "You're already friends." }, { status: 409 });
      }
      if (existing.requestedById === userId) {
        return NextResponse.json({ error: "You've already sent them a request." }, { status: 409 });
      }
      // They asked first: asking back means yes.
      await prisma.friendship.update({ where: { id: existing.id }, data: { status: "ACCEPTED" } });
      return NextResponse.json({ status: "ACCEPTED" });
    }

    const waiting = await prisma.friendship.count({ where: { requestedById: userId, status: "PENDING" } });
    if (waiting >= MAX_PENDING_OUTGOING) {
      return NextResponse.json(
        { error: `You have ${MAX_PENDING_OUTGOING} requests waiting already. Cancel some, or wait for answers, before sending more.` },
        { status: 429 }
      );
    }

    try {
      await prisma.friendship.create({ data: { ...pair, requestedById: userId } });
    } catch (error) {
      // Both of you sent a request at the same moment: the unique pair means one of the two lost the race.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        return NextResponse.json({ error: "A request between the two of you already exists." }, { status: 409 });
      }
      throw error;
    }
    return NextResponse.json({ status: "PENDING" }, { status: 201 });
  } catch (error) {
    return dbErrorResponse(error);
  }
}
