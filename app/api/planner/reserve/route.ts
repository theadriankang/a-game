import { NextResponse, after } from "next/server";
import { z } from "zod";
import { getSessionUserId } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { dbErrorResponse } from "@/lib/api-error";
import { getModuleInfo, NUSMODS_ACAD_YEAR } from "@/lib/nusmods";
import { processAnalysisRequest, queueAnalysisForAddedModules } from "@/lib/module-analysis";

// Same budget as adding a single module (app/api/planner/route.ts): the community-signal research queued below runs
// after the response, and needs real time.
export const maxDuration = 60;

// More than any programme asks for in one click.
const MAX_MODULES = 40;

const reserveSchema = z.object({
  moduleCodes: z.array(z.string().trim().toUpperCase().min(1).max(20)).min(1).max(MAX_MODULES),
});

// Where modules in the Reserved bin are stored (the same slot exemptions use; the status tells them apart).
const RESERVED_YEAR = 0;
const RESERVED_SEMESTER = 0;

// Puts modules in the Reserved bin: the "not sure where yet" place on the planner, from which a student drags each one
// into a semester. This is how the Pathways page adds a programme's modules, singly or several at a time. The title and
// MC come from NUSMods rather than from the client, so a request can only add real modules under their real names.
//
// Modules already in the plan are left alone, and so are ones NUSMods has no record of this year; the response says
// which were which, so the page can tell the student why something wasn't added.
export async function POST(request: Request) {
  const userId = await getSessionUserId();
  if (!userId) {
    return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const parsed = reserveSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
  }
  const requested = [...new Set(parsed.data.moduleCodes)];

  try {
    // Every module the plan holds, exempted and reserved ones included: a module can only be in it once.
    const held = await prisma.plannerEntry.findMany({
      where: { userId, moduleCode: { not: null } },
      select: { moduleCode: true },
    });
    const heldCodes = new Set(held.map((e) => e.moduleCode!.toUpperCase()));
    const alreadyInPlan = requested.filter((code) => heldCodes.has(code));

    const found = await Promise.all(
      requested
        .filter((code) => !heldCodes.has(code))
        .map(async (moduleCode) => {
          try {
            const info = await getModuleInfo(NUSMODS_ACAD_YEAR, moduleCode);
            const mc = Number(info.moduleCredit);
            // Same fallback as the module lookup the "Add module" form uses.
            return { moduleCode, label: info.title, mc: Number.isFinite(mc) ? Math.round(mc) : 4 };
          } catch {
            return null;
          }
        })
    );
    const modules = found.filter((m) => m !== null);
    const notFound = requested.filter((code) => !heldCodes.has(code) && !modules.some((m) => m.moduleCode === code));

    if (modules.length > 0) {
      await prisma.plannerEntry.createMany({
        data: modules.map((m) => ({
          userId,
          moduleCode: m.moduleCode,
          label: m.label,
          mc: m.mc,
          academicYear: RESERVED_YEAR,
          semester: RESERVED_SEMESTER,
          status: "RESERVED" as const,
        })),
      });

      // Queue the community-signal report for each, as adding a module any other way does, then research them one
      // after another once the response is out. Whatever doesn't finish inside this function's budget is left queued
      // for the cron route, which exists for exactly that.
      const queued = await queueAnalysisForAddedModules(
        userId,
        modules.map((m) => m.moduleCode)
      );
      if (queued.length > 0) {
        after(async () => {
          for (const q of queued) await processAnalysisRequest(q.id, q.moduleCode, q.userId);
        });
      }
    }

    return NextResponse.json(
      { added: modules.map((m) => m.moduleCode), alreadyInPlan, notFound },
      { status: modules.length > 0 ? 201 : 200 }
    );
  } catch (error) {
    return dbErrorResponse(error);
  }
}
