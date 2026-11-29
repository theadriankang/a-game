import { NextResponse } from "next/server";
import { getSessionUserId } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { dbErrorResponse } from "@/lib/api-error";
import { getProgrammes } from "@/lib/programmes/store";
import { searchRequirementModules } from "@/lib/modules/requirement-search";

// Backs the search in the + on a Pathways card, for a requirement that is a pattern ("any AN module at level 3000")
// rather than a list of modules.
//   GET ?programme=<programme id>&group=<requirement id>&q=<what was typed>
// Answers with the modules that count toward that requirement, matching `q`, leaving out the ones already in the student's
// plan: { modules: [{ code, title }], total }, where `total` can be more than the modules sent (see
// REQUIREMENT_SEARCH_LIMIT). The programme and requirement are looked up here rather than taken from the client, so the
// route only ever searches what a requirement really accepts.
export async function GET(request: Request) {
  const userId = await getSessionUserId();
  if (!userId) {
    return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  }

  const params = new URL(request.url).searchParams;
  const programmeId = params.get("programme") ?? "";
  const groupId = params.get("group") ?? "";
  // A search box has no use for more than a few words.
  const q = (params.get("q") ?? "").slice(0, 100);

  try {
    const programmes = await getProgrammes();
    const programme = [...programmes.minors, ...programmes.secondMajors, ...programmes.specialisations].find(
      (p) => p.id === programmeId
    );
    const group = programme?.groups.find((g) => g.id === groupId);
    if (!group) {
      return NextResponse.json({ error: "No such requirement." }, { status: 404 });
    }

    const held = await prisma.plannerEntry.findMany({
      where: { userId, moduleCode: { not: null } },
      select: { moduleCode: true },
    });
    const result = await searchRequirementModules(group, q, new Set(held.map((e) => e.moduleCode!.toUpperCase())));
    return NextResponse.json(result);
  } catch (error) {
    return dbErrorResponse(error);
  }
}
