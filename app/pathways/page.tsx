import { redirect } from "next/navigation";
import { getSessionUserId } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { getProgrammes } from "@/lib/programmes/store";
import { buildOverview } from "@/lib/minors/overview";
import { addableByGroup } from "@/lib/minors/mandatory";
import { getCurrentModuleFacts } from "@/lib/modules/credits";
import { currentTerm, withDerivedStatus } from "@/lib/plan-status";
import { PathwaysPanel } from "./pathways-panel";
import { trackSilently } from "@/lib/track";

export default async function PathwaysPage() {
  const userId = await getSessionUserId();
  if (!userId) {
    redirect("/sign-in");
  }

  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) {
    redirect("/sign-in");
  }

  await trackSilently(userId, "minors");

  // Every entry counts here, including the exemption-slot placeholders -
  // an exemption/APC still represents credit the student actually holds,
  // which can count toward a minor just like any other completed module.
  const entries = withDerivedStatus(
    await prisma.plannerEntry.findMany({ where: { userId } }),
    currentTerm(user.matriculationYear)
  );

  const simpleEntries = entries.map((e) => ({ moduleCode: e.moduleCode, mc: e.mc, status: e.status }));
  const programmes = await getProgrammes();
  // Only what this student can actually do is listed (nearest first, so what the planner nudges about leads here
  // too); the rest is gathered at the bottom with the reason, so nothing looks missing.
  const overview = buildOverview(
    simpleEntries,
    [...programmes.minors, ...programmes.secondMajors, ...programmes.specialisations],
    user.programme,
    user.matriculationYear
  );

  // What each card can add to the planner, per requirement: the modules it lists that are offered this year, and whether
  // every one is needed or they are a choice (one query for every module: see getCurrentModuleFacts). A requirement that
  // is only a pattern ("any CS3xxx") lists nothing, so it has nothing to add.
  const open = [...overview.secondMajors, ...overview.minors, ...overview.specialisations].map((fit) => fit.minor);
  const facts = await getCurrentModuleFacts(open.flatMap((programme) => programme.groups.flatMap((g) => g.moduleCodes ?? [])));
  const addableByProgramme = Object.fromEntries(open.map((programme) => [programme.id, addableByGroup(programme, facts)]));
  // Titles for the requirements with more than one module to offer, which a card lists when asking which to add.
  const titleByCode: Record<string, string> = {};
  for (const byGroup of Object.values(addableByProgramme)) {
    for (const { codes } of Object.values(byGroup)) {
      if (codes.length > 1) for (const code of codes) titleByCode[code] = facts[code].title;
    }
  }

  return (
    <PathwaysPanel
      overview={overview}
      addableByProgramme={addableByProgramme}
      titleByCode={titleByCode}
      // Every module the plan holds, so a card only offers the ones that aren't in it yet.
      inPlanCodes={entries.flatMap((e) => (e.moduleCode ? [e.moduleCode.toUpperCase()] : []))}
    />
  );
}
