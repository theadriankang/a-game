import { getModuleList, NUSMODS_ACAD_YEAR } from "@/lib/nusmods";
import type { MinorRequirementGroup } from "@/lib/minors/types";

// How many matches one search returns. A requirement like "any AN module" matches hundreds, which is more than anyone
// scrolls through in a small list; they narrow it by typing.
export const REQUIREMENT_SEARCH_LIMIT = 30;

export type RequirementSearchResult = { modules: { code: string; title: string }[]; total: number };

// The modules offered this year that count toward `group` (a code it lists or one starting with a prefix it accepts, and
// not one it excludes: the same rule the progress figures use, see matchesGroup in src/lib/minors/fit.ts) and match what
// was typed (every word in the code or the title), in code order. `skip` holds codes to leave out, typically what the
// student already has in their plan. Reads the same cached NUSMods list as the planner's "Add module" search.
export async function searchRequirementModules(
  group: MinorRequirementGroup,
  query: string,
  skip: ReadonlySet<string>
): Promise<RequirementSearchResult> {
  const listed = new Set(group.moduleCodes ?? []);
  const prefixes = group.codePrefixes ?? [];
  const excluded = new Set(group.excludeCodes ?? []);
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);

  const matches = (await getModuleList(NUSMODS_ACAD_YEAR))
    .filter((m) => {
      const code = m.moduleCode.toUpperCase();
      if (skip.has(code) || excluded.has(code)) return false;
      if (!listed.has(code) && !prefixes.some((prefix) => code.startsWith(prefix))) return false;
      const text = `${code} ${m.title}`.toLowerCase();
      return terms.every((term) => text.includes(term));
    })
    .sort((a, b) => a.moduleCode.localeCompare(b.moduleCode));

  return {
    modules: matches.slice(0, REQUIREMENT_SEARCH_LIMIT).map((m) => ({ code: m.moduleCode, title: m.title })),
    total: matches.length,
  };
}
