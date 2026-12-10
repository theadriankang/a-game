import { NextRequest, NextResponse } from "next/server";
import { getSessionUserId } from "@/lib/session";
import { NUSMODS_ACAD_YEAR } from "@/lib/nusmods";
import { parseNusmodsShareLink } from "@/lib/nusmods-timetable";
import { resolveParsedTimetable } from "@/lib/timetable-resolve";

export async function POST(request: NextRequest) {
  const userId = await getSessionUserId();
  if (!userId) {
    return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  }

  const body = (await request.json().catch(() => null)) as { url?: string } | null;
  if (!body?.url) {
    return NextResponse.json({ error: "Missing a timetable link to parse." }, { status: 400 });
  }

  let parsed;
  try {
    parsed = parseNusmodsShareLink(body.url);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Couldn't parse that link." },
      { status: 400 }
    );
  }

  return NextResponse.json(await resolveParsedTimetable(parsed, NUSMODS_ACAD_YEAR));
}
