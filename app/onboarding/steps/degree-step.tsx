"use client";

import { useMemo } from "react";
import { nusFaculties } from "@/lib/education-data/nus-programmes";
import { selectClass } from "../styles";
import { intakeLabel, type OnboardingState } from "../use-onboarding-state";

// A select showing its placeholder reads as muted text until something is chosen. `!` beats the colour in selectClass.
const mutedWhenEmpty = (value: string | number | null) => (value ? "" : "!text-text3");

export function DegreeStep({ s }: { s: OnboardingState }) {
  const programmes = useMemo(() => nusFaculties.find((f) => f.name === s.faculty)?.programmes ?? [], [s.faculty]);

  return (
    <div className="flex flex-col gap-4">
      <label className="flex flex-col gap-1.5">
        <span className="text-[13px] font-medium text-text1">Faculty</span>
        <select
          value={s.faculty}
          onChange={(e) => s.changeFaculty(e.target.value)}
          className={`${selectClass} ${mutedWhenEmpty(s.faculty)}`}
        >
          <option value="" disabled>
            Select your faculty…
          </option>
          {nusFaculties.map((f) => (
            <option key={f.name} value={f.name}>
              {f.name}
            </option>
          ))}
        </select>
      </label>

      {/* Programmes depend on the faculty, so the field stays locked until one is picked. */}
      <label className="flex flex-col gap-1.5">
        <span className="text-[13px] font-medium text-text1">Programme</span>
        <select
          value={s.programme}
          onChange={(e) => s.setProgramme(e.target.value)}
          disabled={!s.faculty}
          className={`${selectClass} transition-opacity duration-150 disabled:opacity-60 ${mutedWhenEmpty(s.programme)}`}
        >
          <option value="" disabled>
            {s.faculty ? "Select your programme…" : "Choose a faculty first"}
          </option>
          {programmes.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
      </label>

      <label className="flex flex-col gap-1.5">
        <span className="text-[13px] font-medium text-text1">Year you started at NUS</span>
        <select
          value={s.matriculationYear ?? ""}
          onChange={(e) => s.setMatriculationYear(Number(e.target.value))}
          className={`${selectClass} ${mutedWhenEmpty(s.matriculationYear)}`}
        >
          <option value="" disabled>
            Select your intake year…
          </option>
          {s.intakeYears.map((y) => (
            <option key={y} value={y}>
              {intakeLabel(y)}
            </option>
          ))}
        </select>
        <span className="text-[12px] text-text3">
          Faculties publish exemption lists per intake year, so we use this to find yours.
        </span>
      </label>
    </div>
  );
}
