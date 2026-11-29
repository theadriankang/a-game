"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { nusFaculties } from "@/lib/education-data/nus-programmes";
import { polytechnics } from "@/lib/education-data/polytechnic-diplomas";
import { MATH_BACKGROUNDS, type MathBackground } from "@/lib/qualifications";
import { ALL_COLLEGES } from "@/lib/residential-colleges/registry";
import { ADMISSION_TYPE_LABELS, type AdmissionType } from "@/lib/residential-colleges/types";
import { computeSuBudget, totalApcUnits, type PriorUniversity } from "@/lib/su-budget";
import { useSuggestions, type SuggestedModule, type SuggestParams } from "./exemption-suggestions";
import type { ChosenModule } from "./module-code-input";

export const STEP_IDS = ["degree", "background", "credits", "residence", "review"] as const;
export type StepId = (typeof STEP_IDS)[number];

/** The three ways in that unlock exemptions, plus "none of these". */
export type Route = "poly" | "olympiad" | "h3" | "none";

// Exemption lists are published per intake year, so we need the year they matriculated in. NUS's
// academic year starts in August; offer the current intake and the three before it (Y1-Y4).
function currentIntakeYear(now = new Date()): number {
  return now.getMonth() >= 7 ? now.getFullYear() : now.getFullYear() - 1;
}

export function intakeLabel(y: number): string {
  return `AY${y}/${String((y + 1) % 100).padStart(2, "0")}`;
}

function suggestedChip(m: SuggestedModule): ChosenModule {
  return {
    code: m.moduleCode,
    title: m.label.replace(m.moduleCode, "").trim() || null,
    verified: true,
    source: "suggested",
    mc: m.mc,
    kind: m.kind,
  };
}

// What survives a refresh. Kept per user and per tab (sessionStorage), and only until they save.
const DRAFT_VERSION = 1;
type Draft = {
  v: number;
  stepId: StepId;
  extraCreditsStep: boolean;
  faculty: string;
  programme: string;
  matriculationYear: number | null;
  hasDiploma: boolean;
  polytechnic: string;
  diploma: string;
  isOlympiad: boolean;
  olympiadCategory: string;
  tookH3: boolean;
  noRoute: boolean;
  mathBackground: MathBackground | "";
  inRc: boolean | null;
  collegeId: string | null;
  admissionType: AdmissionType;
  priorUniversity: PriorUniversity;
  takesApcOption: boolean;
  suOverride: number | null;
  confirmed: ChosenModule[];
  dismissed: string[];
};

function readDraft(key: string): Partial<Draft> | null {
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return null;
    const d = JSON.parse(raw) as Partial<Draft>;
    return d && d.v === DRAFT_VERSION ? d : null;
  } catch {
    return null;
  }
}

export function useOnboardingState(userId: string) {
  const router = useRouter();
  const draftKey = `agame:onboarding-draft:${userId}`;

  // False until a saved draft (if any) has been read, so the form never flashes the defaults first.
  const [ready, setReady] = useState(false);
  const submitted = useRef(false);

  const [stepId, setStepId] = useState<StepId>("degree");
  /** The Credits step normally only appears if they picked a route that earns credit; "Add exemptions" on the review forces it. */
  const [extraCreditsStep, setExtraCreditsStep] = useState(false);
  /** Set when they jumped back from the review to change something, so the footer can offer a way straight back. */
  const [reviewReturn, setReviewReturn] = useState(false);

  // The three degree answers start empty (placeholders in the selects) and are required to leave the first step.
  const [faculty, setFaculty] = useState("");
  const [programme, setProgramme] = useState("");
  const intakeYears = useMemo(() => {
    const y = currentIntakeYear();
    return [y, y - 1, y - 2, y - 3];
  }, []);
  const [matriculationYear, setMatriculationYear] = useState<number | null>(null);
  const degreeComplete = !!faculty && !!programme && matriculationYear !== null;

  const [hasDiploma, setHasDiploma] = useState(false);
  const [polytechnic, setPolytechnic] = useState("");
  const [diploma, setDiploma] = useState("");
  const [isOlympiad, setIsOlympiad] = useState(false);
  const [olympiadCategory, setOlympiadCategory] = useState("");
  const [tookH3, setTookH3] = useState(false);
  const [noRoute, setNoRoute] = useState(false);
  const [mathBackground, setMathBackground] = useState<MathBackground | "">("");

  /** null = not answered yet (treated as "no"). */
  const [inRc, setInRc] = useState<boolean | null>(null);
  const [collegeId, setCollegeId] = useState<string | null>(null);
  const [admissionType, setAdmissionType] = useState<AdmissionType>("FRESHMAN_SEM1");

  // S/U budget is worked out from the rest of the form; these cover what the form can't know, plus an override.
  const [priorUniversity, setPriorUniversity] = useState<PriorUniversity>("none");
  const [takesApcOption, setTakesApcOption] = useState(false);
  const [suOverride, setSuOverride] = useState<number | null>(null);

  // The one list of confirmed exemptions: suggestions the student has ticked plus anything they add by hand.
  const [confirmed, setConfirmed] = useState<ChosenModule[]>([]);
  // Suggested modules the student has taken out, so a refreshed suggestion doesn't put them back.
  const dismissed = useRef(new Set<string>());

  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // Suggestions are looked up as soon as a diploma or medal category is chosen (on the Background step), so they
  // are already there when the Credits step opens.
  const polyParams: SuggestParams | null =
    matriculationYear !== null && degreeComplete && hasDiploma && polytechnic && diploma
      ? { matriculationYear, faculty, programme, qualification: "POLYTECHNIC", institution: polytechnic, credential: diploma }
      : null;
  const polySuggestions = useSuggestions(polyParams);
  // Medal categories come from the same API; the first call (no category yet) just lists them.
  const olympiadOptions = useSuggestions(
    matriculationYear !== null && degreeComplete && isOlympiad
      ? { matriculationYear, faculty, programme, qualification: "OLYMPIAD" }
      : null
  );
  const olympiadParams: SuggestParams | null =
    matriculationYear !== null && degreeComplete && isOlympiad && olympiadCategory
      ? { matriculationYear, faculty, programme, qualification: "OLYMPIAD", credential: olympiadCategory }
      : null;
  const olympiadSuggestions = useSuggestions(olympiadParams);
  const categories = useMemo(() => olympiadOptions.data?.options ?? [], [olympiadOptions.data]);

  // Drop a chosen medal category that the current faculty/intake no longer lists. Only once the list has actually
  // loaded, or a category restored from a draft would be wiped while its list is still on the way.
  useEffect(() => {
    if (!isOlympiad || !olympiadOptions.data || olympiadOptions.loading) return;
    if (olympiadCategory && !categories.includes(olympiadCategory)) setOlympiadCategory("");
  }, [isOlympiad, olympiadOptions.data, olympiadOptions.loading, categories, olympiadCategory]);

  // When suggestions change: automatic ones join the confirmed list (unless the student removed them) and
  // suggested ones that no longer apply (e.g. a different diploma) leave it. Optional ones wait to be ticked,
  // and anything the student added by hand is never touched. Waits while a lookup is still on its way, so chips
  // restored from a draft aren't pruned before their list has loaded.
  const polyPending = polyParams !== null && !polySuggestions.data && !polySuggestions.error;
  const olympiadPending = olympiadParams !== null && !olympiadSuggestions.data && !olympiadSuggestions.error;
  useEffect(() => {
    if (!ready) return;
    if (polySuggestions.loading || olympiadSuggestions.loading || polyPending || olympiadPending) return;
    const current = [...(polySuggestions.data?.modules ?? []), ...(olympiadSuggestions.data?.modules ?? [])];
    const currentCodes = new Set(current.map((m) => m.moduleCode));
    setConfirmed((prev) => {
      const next = prev.filter((c) => c.source !== "suggested" || currentCodes.has(c.code));
      for (const m of current) {
        if (m.grant !== "AUTOMATIC" || dismissed.current.has(m.moduleCode)) continue;
        if (next.some((c) => c.code === m.moduleCode)) continue;
        next.push(suggestedChip(m));
      }
      return next;
    });
  }, [
    ready,
    polySuggestions.data,
    polySuggestions.loading,
    olympiadSuggestions.data,
    olympiadSuggestions.loading,
    polyPending,
    olympiadPending,
  ]);

  const picked = useMemo(() => Object.fromEntries(confirmed.map((c) => [c.code, true])), [confirmed]);

  // Total APCs drive the S/U scheme (20 or more changes it). A polytechnic diploma always carries the automatic 20
  // elective units, even where we hold no exemption list for their faculty.
  const { apcUnits, ueApcUnits } = totalApcUnits({
    polytechnicDiploma: hasDiploma,
    genericUeUnits: (polySuggestions.data?.generic ?? []).reduce((n, g) => n + g.mc, 0),
    modules: confirmed,
  });
  const suBudget = computeSuBudget({
    faculty,
    programme,
    matriculationYear: matriculationYear ?? currentIntakeYear(), // only until they've chosen one on step 1
    apcUnits,
    ueApcUnits,
    priorUniversity,
    takesApcOption,
  });
  const suBudgetTotalMc = suOverride ?? suBudget.total;

  // The steps they'll see. Credits only appears when there's something to confirm: a route that earns credit, modules
  // already on the list, or they asked to add some from the review.
  const hasCreditRoute = hasDiploma || isOlympiad || tookH3;
  const includeCredits = hasCreditRoute || confirmed.length > 0 || extraCreditsStep;
  const steps = useMemo<StepId[]>(
    () => STEP_IDS.filter((id) => id !== "credits" || includeCredits),
    [includeCredits]
  );

  /** Why the student can't leave this step yet, or null. */
  function blockerFor(id: StepId): string | null {
    if (id === "degree" && !degreeComplete) {
      return !faculty
        ? "Choose your faculty to continue."
        : !programme
          ? "Choose your programme to continue."
          : "Choose the year you started to continue.";
    }
    if (id === "background" && hasDiploma && !(polytechnic && diploma)) {
      return "Choose your polytechnic and diploma course to continue.";
    }
    if (id === "residence" && inRc === true && !collegeId) {
      return "Pick your college to continue, or choose No.";
    }
    return null;
  }

  /** Change the list, remembering which suggested modules the student took out. */
  function changeConfirmed(next: ChosenModule[]) {
    const kept = new Set(next.map((c) => c.code));
    for (const c of confirmed) if (c.source === "suggested" && !kept.has(c.code)) dismissed.current.add(c.code);
    setConfirmed(next);
  }

  function toggleSuggestion(m: SuggestedModule, on: boolean) {
    if (on) {
      dismissed.current.delete(m.moduleCode);
      if (!confirmed.some((c) => c.code === m.moduleCode)) setConfirmed([...confirmed, suggestedChip(m)]);
    } else {
      changeConfirmed(confirmed.filter((c) => c.code !== m.moduleCode));
    }
  }

  function changeFaculty(name: string) {
    setFaculty(name);
    setProgramme(""); // programmes differ by faculty, so the old choice no longer applies
  }

  function changePolytechnic(name: string) {
    setPolytechnic(name);
    setDiploma(""); // diplomas differ by polytechnic, so the old choice no longer applies
  }

  /** "None of these" clears the others; picking any of the others clears "None of these". */
  function toggleRoute(route: Route) {
    if (route === "none") {
      const next = !noRoute;
      setNoRoute(next);
      if (next) {
        setHasDiploma(false);
        setIsOlympiad(false);
        setTookH3(false);
      }
      return;
    }
    setNoRoute(false);
    if (route === "poly") setHasDiploma((v) => !v);
    else if (route === "olympiad") setIsOlympiad((v) => !v);
    else setTookH3((v) => !v);
  }

  function chooseResidentialCollege(answer: boolean) {
    setInRc(answer);
    if (!answer) setCollegeId(null);
  }

  // Read a saved draft once, on arrival. Every value is checked against what the form offers today, so a draft from
  // before a list changed (a renamed programme, say) is ignored instead of putting the form in a state it can't show.
  useEffect(() => {
    const d = readDraft(draftKey);
    if (d) {
      // Each degree answer is restored on its own, so a half-filled first step survives a refresh.
      const fac = nusFaculties.find((f) => f.name === d.faculty);
      const programmeOk = !!fac && !!d.programme && fac.programmes.includes(d.programme);
      const yearOk = typeof d.matriculationYear === "number" && intakeYears.includes(d.matriculationYear);
      setFaculty(fac?.name ?? "");
      setProgramme(fac && programmeOk ? (d.programme as string) : "");
      setMatriculationYear(yearOk ? (d.matriculationYear as number) : null);

      const poly = polytechnics.find((p) => p.name === d.polytechnic);
      const diplomaOk = !!poly && poly.schools.some((s) => s.diplomas.includes(d.diploma ?? ""));
      setHasDiploma(!!d.hasDiploma && diplomaOk);
      setPolytechnic(poly && diplomaOk ? poly.name : "");
      setDiploma(poly && diplomaOk ? (d.diploma as string) : "");
      setIsOlympiad(!!d.isOlympiad);
      setOlympiadCategory(typeof d.olympiadCategory === "string" ? d.olympiadCategory : "");
      setTookH3(!!d.tookH3);
      setNoRoute(!!d.noRoute);
      setMathBackground(MATH_BACKGROUNDS.find((b) => b.value === d.mathBackground)?.value ?? "");

      const college = ALL_COLLEGES.find((c) => c.id === d.collegeId);
      setInRc(d.inRc === true && college ? true : d.inRc === false ? false : null);
      setCollegeId(d.inRc === true && college ? college.id : null);
      if (d.admissionType && d.admissionType in ADMISSION_TYPE_LABELS) setAdmissionType(d.admissionType);

      if (d.priorUniversity === "none" || d.priorUniversity === "credits" || d.priorUniversity === "degree") {
        setPriorUniversity(d.priorUniversity);
      }
      setTakesApcOption(!!d.takesApcOption);
      setSuOverride(typeof d.suOverride === "number" ? d.suOverride : null);

      if (Array.isArray(d.confirmed)) {
        setConfirmed(
          d.confirmed
            .filter((c) => c && typeof c.code === "string")
            .map((c) => ({
              code: c.code,
              title: typeof c.title === "string" ? c.title : null,
              verified: !!c.verified,
              source: c.source === "suggested" ? "suggested" : "manual",
              mc: typeof c.mc === "number" ? c.mc : null,
              kind: c.kind === "PROGRAMME" || c.kind === "UNRESTRICTED_ELECTIVE" ? c.kind : null,
            }))
        );
      }
      if (Array.isArray(d.dismissed)) dismissed.current = new Set(d.dismissed.filter((c) => typeof c === "string"));
      setExtraCreditsStep(!!d.extraCreditsStep);
      // Never resume past the first step with the degree unanswered.
      if (fac && programmeOk && yearOk && d.stepId && (STEP_IDS as readonly string[]).includes(d.stepId)) {
        setStepId(d.stepId);
      }
    }
    setReady(true);
  }, [draftKey, intakeYears]);

  const draft = useMemo<Draft>(
    () => ({
      v: DRAFT_VERSION,
      stepId,
      extraCreditsStep,
      faculty,
      programme,
      matriculationYear,
      hasDiploma,
      polytechnic,
      diploma,
      isOlympiad,
      olympiadCategory,
      tookH3,
      noRoute,
      mathBackground,
      inRc,
      collegeId,
      admissionType,
      priorUniversity,
      takesApcOption,
      suOverride,
      confirmed,
      dismissed: Array.from(dismissed.current),
    }),
    [
      stepId,
      extraCreditsStep,
      faculty,
      programme,
      matriculationYear,
      hasDiploma,
      polytechnic,
      diploma,
      isOlympiad,
      olympiadCategory,
      tookH3,
      noRoute,
      mathBackground,
      inRc,
      collegeId,
      admissionType,
      priorUniversity,
      takesApcOption,
      suOverride,
      confirmed,
    ]
  );

  useEffect(() => {
    if (!ready || submitted.current) return;
    try {
      sessionStorage.setItem(draftKey, JSON.stringify(draft));
    } catch {
      // storage can be blocked or full; the form still works, it just won't survive a refresh
    }
  }, [ready, draft, draftKey]);

  async function save() {
    setError(null);
    setLoading(true);

    const exemptions = Array.from(new Set(confirmed.map((c) => c.code)));
    const college = inRc ? collegeId : null;

    try {
      const res = await fetch("/api/onboarding", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          programme: `${programme} (${faculty})`,
          priorDiploma: hasDiploma ? `${diploma}, ${polytechnic}` : "",
          suBudgetTotalMc,
          matriculationYear: matriculationYear ?? undefined,
          mathBackground: mathBackground || undefined,
          exemptions,
          residentialCollege: college,
          rcAdmissionType: college ? admissionType : undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        setError(data.error ?? "Something went wrong. Please try again.");
        return;
      }

      submitted.current = true;
      try {
        sessionStorage.removeItem(draftKey);
      } catch {
        // nothing to clean up if storage is unavailable
      }
      router.push("/planner");
      router.refresh();
    } catch {
      setError("Couldn't reach the server. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  return {
    ready,
    // steps
    stepId,
    setStepId,
    steps,
    blockerFor,
    setExtraCreditsStep,
    reviewReturn,
    setReviewReturn,
    // degree
    faculty,
    programme,
    setProgramme,
    changeFaculty,
    intakeYears,
    matriculationYear,
    setMatriculationYear,
    // background
    hasDiploma,
    polytechnic,
    diploma,
    setDiploma,
    changePolytechnic,
    isOlympiad,
    olympiadCategory,
    setOlympiadCategory,
    olympiadOptions,
    categories,
    tookH3,
    noRoute,
    toggleRoute,
    mathBackground,
    setMathBackground,
    // credits
    polySuggestions,
    olympiadSuggestions,
    confirmed,
    picked,
    changeConfirmed,
    toggleSuggestion,
    // residence
    inRc,
    chooseResidentialCollege,
    collegeId,
    setCollegeId,
    admissionType,
    setAdmissionType,
    // S/U budget
    suBudget,
    suBudgetTotalMc,
    apcUnits,
    suOverride,
    setSuOverride,
    priorUniversity,
    setPriorUniversity,
    takesApcOption,
    setTakesApcOption,
    // saving
    error,
    loading,
    save,
  };
}

export type OnboardingState = ReturnType<typeof useOnboardingState>;
