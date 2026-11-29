import type { MinorRequirementGroup, MinorStructure } from "./types";

// Some requirements are "take all of these" (CM2112, CM2122, CM2133 and CM2143: 16 MC from four 4-MC modules) and some
// are "take enough of these" (CM3191 or CM3192: 4 MC from two). Only the first kind can be added to the planner in
// one go without guessing. A requirement is "take all" exactly when its listed modules add up to no more than the MC it
// asks for, which needs each module's MC, so the page looks those up (see getCurrentModuleCredits).
//
// A long list is a menu of electives, not a set of must-haves, so it isn't worth a lookup per module just to confirm.
export const MAX_MANDATORY_LIST = 8;

/** The codes whose MC is needed to tell whether this requirement is "take all of these"; empty when it can't be. */
export function mandatoryCandidates(group: MinorRequirementGroup): string[] {
  const listed = group.moduleCodes ?? [];
  // A code pattern ("any CS3xxx") means the student picks from more than the list.
  if ((group.codePrefixes?.length ?? 0) > 0 || listed.length === 0 || listed.length > MAX_MANDATORY_LIST) return [];
  return listed;
}

/**
 * The modules this requirement can only be met by taking, or null when there's a choice or we can't tell. A listed
 * module NUSMods has no record of this year makes it "can't tell" (it might be one half of an "or"), so such a
 * requirement is left to adding modules one by one.
 */
export function mandatoryCodes(group: MinorRequirementGroup, creditByCode: Record<string, number>): string[] | null {
  const candidates = mandatoryCandidates(group);
  if (candidates.length === 0 || candidates.some((code) => !(code in creditByCode))) return null;
  const listedMc = candidates.reduce((sum, code) => sum + creditByCode[code], 0);
  return listedMc <= group.requiredMc ? candidates : null;
}

/** The "take all of these" requirements of a programme, as group id -> the modules it needs. */
export function mandatoryByGroup(programme: MinorStructure, creditByCode: Record<string, number>): Record<string, string[]> {
  const byGroup: Record<string, string[]> = {};
  for (const group of programme.groups) {
    const codes = mandatoryCodes(group, creditByCode);
    if (codes) byGroup[group.id] = codes;
  }
  return byGroup;
}

/**
 * What a Pathways card can offer to add for one requirement: the modules it lists that are offered this year, and whether
 * every one of them is needed (`all`) or they are a choice to pick from.
 */
export type Addable = { codes: string[]; all: boolean };

/**
 * The requirements of a programme a card can add modules for from a list, as group id -> what it offers. One that accepts
 * a pattern ("any CS3xxx"), with or without modules listed beside it, is left out: its modules are searched for instead
 * (see searchRequirementModules). `facts` covers the modules offered this year, so one that isn't never turns up as an
 * option.
 */
export function addableByGroup(programme: MinorStructure, facts: Record<string, { mc: number }>): Record<string, Addable> {
  const credits = Object.fromEntries(Object.entries(facts).map(([code, { mc }]) => [code, mc]));
  const mandatory = mandatoryByGroup(programme, credits);
  const byGroup: Record<string, Addable> = {};
  for (const group of programme.groups) {
    if (mandatory[group.id]) {
      byGroup[group.id] = { codes: mandatory[group.id], all: true };
      continue;
    }
    if ((group.codePrefixes?.length ?? 0) > 0) continue;
    const offered = (group.moduleCodes ?? []).filter((code) => code in facts);
    if (offered.length > 0) byGroup[group.id] = { codes: offered, all: false };
  }
  return byGroup;
}
