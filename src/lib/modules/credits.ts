import { prisma } from "@/lib/prisma";
import { getModuleInfo, NUSMODS_ACAD_YEAR } from "@/lib/nusmods";

// How many modules we'll ask NUSMods about one by one when our own catalog can't answer. Enough for one programme's page,
// far too few for the Pathways page, which covers hundreds of programmes (there the answer is "none" instead).
const MAX_DIRECT_LOOKUPS = 40;

export type ModuleFacts = { title: string; mc: number };

// A module's title and MC this academic year, for the codes offered this year (a code that isn't is simply left out of
// the result). Reads our own module catalog (docs/module-catalog.md): one query however many codes. Only when that
// table hasn't been filled yet does it ask NUSMods module by module, and only for a short list. Never throws.
export async function getCurrentModuleFacts(codes: Iterable<string>): Promise<Record<string, ModuleFacts>> {
  const wanted = [...new Set(codes)];
  if (wanted.length === 0) return {};

  try {
    const rows = await prisma.catalogModule.findMany({
      where: { code: { in: wanted }, academicYears: { has: NUSMODS_ACAD_YEAR }, mc: { not: null } },
      select: { code: true, title: true, mc: true },
    });
    // The catalog is the authority once it has been filled: a code it doesn't list this year isn't offered.
    if (rows.length > 0 || (await prisma.catalogModule.count()) > 0) {
      return Object.fromEntries(rows.map((row) => [row.code, { title: row.title, mc: row.mc! }]));
    }
  } catch {
    // Fall through to NUSMods.
  }

  if (wanted.length > MAX_DIRECT_LOOKUPS) return {};
  const lookups = await Promise.all(
    wanted.map(async (code) => {
      try {
        const info = await getModuleInfo(NUSMODS_ACAD_YEAR, code);
        const mc = Number(info.moduleCredit);
        return Number.isFinite(mc) ? ([code, { title: info.title, mc }] as const) : null;
      } catch {
        return null;
      }
    })
  );
  return Object.fromEntries(lookups.filter((entry) => entry !== null));
}

// Just the MC, for callers that don't need the title.
export async function getCurrentModuleCredits(codes: Iterable<string>): Promise<Record<string, number>> {
  const facts = await getCurrentModuleFacts(codes);
  return Object.fromEntries(Object.entries(facts).map(([code, { mc }]) => [code, mc]));
}
