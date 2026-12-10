import { getModuleInfo, type Lesson, type ModuleInfo } from "@/lib/nusmods";
import { parseNusmodsShareLink, type ParsedTimetableLink } from "@/lib/nusmods-timetable";

// Turns a parsed NUSMods share link (module -> lesson type -> class number) into the actual scheduled lessons, by
// looking each one up in the NUSMods API. Shared by the Timetable page's parse route and by the friends features,
// which need the same lessons to work out free time.

export type ResolvedLesson = Lesson & {
  moduleCode: string;
  moduleTitle: string;
};

export type ResolvedTimetable = {
  semester: number;
  lessons: ResolvedLesson[];
  /** Modules or classes that couldn't be looked up. Their lessons are missing from `lessons`, so anything computed
   *  from it (free time, say) can be too optimistic when this isn't empty. */
  problems: string[];
};

type InfoFetcher = (acadYear: string, moduleCode: string) => Promise<ModuleInfo>;

/**
 * `acadYear` is NUSMods' spelling ("2026-2027"): lesson times change between years, so this should be the year the
 * timetable is actually for. `getInfo` is a seam for checking this without the network.
 */
export async function resolveParsedTimetable(
  parsed: ParsedTimetableLink,
  acadYear: string,
  getInfo: InfoFetcher = getModuleInfo
): Promise<ResolvedTimetable> {
  const lessons: ResolvedLesson[] = [];
  const problems: string[] = [];

  await Promise.all(
    Object.entries(parsed.selections).map(async ([moduleCode, lessonTypeToClassNo]) => {
      let info;
      try {
        info = await getInfo(acadYear, moduleCode);
      } catch {
        problems.push(`${moduleCode}: couldn't load this module from NUSMods.`);
        return;
      }

      const semData = info.semesterData?.find((s) => s.semester === parsed.semester);
      if (!semData?.timetable) {
        problems.push(`${moduleCode}: no timetable data for Semester ${parsed.semester}.`);
        return;
      }

      for (const [lessonType, classNo] of Object.entries(lessonTypeToClassNo)) {
        const matches = semData.timetable.filter((l) => l.lessonType === lessonType && l.classNo === classNo);
        if (matches.length === 0) {
          problems.push(`${moduleCode}: couldn't find ${lessonType} ${classNo}.`);
          continue;
        }
        for (const lesson of matches) {
          lessons.push({ ...lesson, moduleCode, moduleTitle: info.title });
        }
      }
    })
  );

  return { semester: parsed.semester, lessons, problems };
}

/** Parse a share link and resolve it. Throws the parser's (user-readable) error for a link that isn't a timetable. */
export async function resolveTimetable(shareUrl: string, acadYear: string, getInfo?: InfoFetcher): Promise<ResolvedTimetable> {
  return resolveParsedTimetable(parseNusmodsShareLink(shareUrl), acadYear, getInfo);
}
