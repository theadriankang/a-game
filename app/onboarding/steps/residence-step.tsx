"use client";

import { ResidentialCollegeField } from "../residential-college-field";
import type { OnboardingState } from "../use-onboarding-state";

export function ResidenceStep({ s }: { s: OnboardingState }) {
  return (
    <ResidentialCollegeField
      inRc={s.inRc}
      onInRcChange={s.chooseResidentialCollege}
      collegeId={s.collegeId}
      onCollegeChange={s.setCollegeId}
      admissionType={s.admissionType}
      onAdmissionTypeChange={s.setAdmissionType}
      matriculationYear={s.matriculationYear ?? undefined}
      faculty={s.faculty}
    />
  );
}
