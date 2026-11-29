"use client";

import type { ReactNode } from "react";
import { MATH_BACKGROUNDS } from "@/lib/qualifications";
import { ALL_COLLEGES } from "@/lib/residential-colleges/registry";
import { ADMISSION_TYPE_LABELS } from "@/lib/residential-colleges/types";
import { SuBudgetCard } from "../su-budget-card";
import { intakeLabel, type OnboardingState, type StepId } from "../use-onboarding-state";

type Row = { label: string; value: ReactNode; step: StepId; action: string };

const MAX_CODES = 6;

export function ReviewStep({ s, onEdit }: { s: OnboardingState; onEdit: (step: StepId) => void }) {
  const college = s.inRc ? ALL_COLLEGES.find((c) => c.id === s.collegeId) : undefined;
  const maths = MATH_BACKGROUNDS.find((b) => b.value === s.mathBackground)?.label;
  const routes = [
    s.hasDiploma && `Polytechnic diploma (${s.diploma}, ${s.polytechnic})`,
    s.isOlympiad && "Olympiad medallist",
    s.tookH3 && "H3 subject in JC",
  ].filter((r): r is string => !!r);
  const codes = s.confirmed.map((c) => c.code);

  const rows: Row[] = [
    {
      label: "Degree",
      step: "degree",
      action: "Edit",
      value: (
        <>
          {s.programme}
          <span className="block text-[12px] text-text3">
            {s.faculty}
            {s.matriculationYear !== null && ` · ${intakeLabel(s.matriculationYear)} intake`}
          </span>
        </>
      ),
    },
    {
      label: "Background",
      step: "background",
      action: "Edit",
      value: (
        <>
          {routes.length > 0 ? (
            routes.map((r) => (
              <span key={r} className="block">
                {r}
              </span>
            ))
          ) : (
            <span className="block">No polytechnic, olympiad or H3 credit</span>
          )}
          <span className="block text-[12px] text-text3">{maths ? `Maths: ${maths}` : "Maths background not given"}</span>
        </>
      ),
    },
    {
      label: "Exemptions",
      step: "credits",
      action: codes.length > 0 ? "Edit" : "Add",
      value:
        codes.length > 0 ? (
          <>
            {codes.length} {codes.length === 1 ? "module" : "modules"}
            <span className="block text-[12px] text-text3">
              {codes.slice(0, MAX_CODES).join(", ")}
              {codes.length > MAX_CODES ? ` and ${codes.length - MAX_CODES} more` : ""}
            </span>
          </>
        ) : (
          "None added"
        ),
    },
    {
      label: "College",
      step: "residence",
      action: "Edit",
      value: college ? (
        <>
          {college.label}
          <span className="block text-[12px] text-text3">{ADMISSION_TYPE_LABELS[s.admissionType]}</span>
        </>
      ) : (
        "Not in a Residential College"
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <dl className="divide-y divide-border rounded-lg border border-border bg-surface">
        {rows.map((row) => (
          <div key={row.label} className="flex items-start gap-3 px-3 py-2.5">
            <dt className="w-24 shrink-0 pt-px text-[12px] text-text3">{row.label}</dt>
            <dd className="min-w-0 flex-1 text-[13px] leading-snug text-text0">{row.value}</dd>
            <button
              type="button"
              onClick={() => onEdit(row.step)}
              aria-label={`${row.action} ${row.label.toLowerCase()}`}
              className="shrink-0 text-[12px] font-medium text-accent underline"
            >
              {row.action}
            </button>
          </div>
        ))}
      </dl>

      <SuBudgetCard
        budget={s.suBudget}
        apcUnits={s.apcUnits}
        override={s.suOverride}
        onOverride={s.setSuOverride}
        priorUniversity={s.priorUniversity}
        onPriorUniversity={s.setPriorUniversity}
        takesApcOption={s.takesApcOption}
        onTakesApcOption={s.setTakesApcOption}
        polytechnic={s.hasDiploma}
      />
    </div>
  );
}
