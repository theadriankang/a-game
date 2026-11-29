"use client";

import { useMemo } from "react";
import { polytechnics } from "@/lib/education-data/polytechnic-diplomas";
import { ChoiceCard } from "../choice-card";
import { MathBackgroundField } from "../math-background-field";
import { selectClass } from "../styles";
import { Reveal } from "../transitions";
import type { OnboardingState } from "../use-onboarding-state";

export function BackgroundStep({ s }: { s: OnboardingState }) {
  const schools = useMemo(() => polytechnics.find((p) => p.name === s.polytechnic)?.schools ?? [], [s.polytechnic]);

  return (
    <div>
      <div role="group" aria-label="How you got into NUS" className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <ChoiceCard
          selected={s.hasDiploma}
          onSelect={() => s.toggleRoute("poly")}
          title="Polytechnic diploma"
          description="I'm a polytechnic graduate"
        />
        <ChoiceCard
          selected={s.isOlympiad}
          onSelect={() => s.toggleRoute("olympiad")}
          title="Olympiad medallist"
          description="I won a medal at an olympiad"
        />
        <ChoiceCard
          selected={s.tookH3}
          onSelect={() => s.toggleRoute("h3")}
          title="H3 subject in JC"
          description="I took a H3 subject"
        />
        <ChoiceCard
          selected={s.noRoute}
          onSelect={() => s.toggleRoute("none")}
          title="None of these"
          description="JC, IB or another route"
        />
      </div>

      <Reveal show={s.hasDiploma}>
        <div className="flex flex-col gap-3 rounded-lg border border-border bg-page p-3">
          <label className="flex flex-col gap-1.5">
            <span className="text-[13px] font-medium text-text1">Polytechnic</span>
            <select
              value={s.polytechnic}
              onChange={(e) => s.changePolytechnic(e.target.value)}
              className={`${selectClass} ${s.polytechnic ? "" : "!text-text3"}`}
            >
              <option value="" disabled>
                Select your polytechnic…
              </option>
              {polytechnics.map((p) => (
                <option key={p.name} value={p.name}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-[13px] font-medium text-text1">Diploma course</span>
            <select
              value={s.diploma}
              onChange={(e) => s.setDiploma(e.target.value)}
              disabled={!s.polytechnic}
              className={`${selectClass} disabled:opacity-60 ${s.diploma ? "" : "!text-text3"}`}
            >
              <option value="" disabled>
                {s.polytechnic ? "Select your diploma course…" : "Choose a polytechnic first"}
              </option>
              {schools.map((school) => (
                <optgroup key={school.school} label={school.school}>
                  {school.diplomas.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
        </div>
      </Reveal>

      <Reveal show={s.isOlympiad}>
        <div className="flex flex-col gap-3 rounded-lg border border-border bg-page p-3">
          {s.olympiadOptions.loading ? (
            <p className="text-[12px] text-text3">Looking up medal categories…</p>
          ) : s.categories.length === 0 ? (
            <p className="text-[12px] text-text3">
              We don&apos;t hold a published olympiad exemption list for your faculty and intake year yet. You can add
              anything you&apos;ve been credited with on the next step.
            </p>
          ) : (
            // Categories are published as full sentences (one names eight countries), which a native
            // <select> can't wrap or show in full, so they're a radio list whose labels wrap.
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1 text-[13px] font-medium text-text1">Medal category</legend>
              {s.categories.map((c) => (
                <label key={c} className="flex items-start gap-2">
                  <input
                    type="radio"
                    name="olympiad-category"
                    value={c}
                    checked={s.olympiadCategory === c}
                    onChange={() => s.setOlympiadCategory(c)}
                    className="mt-0.5 h-4 w-4 border-border"
                  />
                  <span className="text-[13px] leading-snug text-text1">{c}</span>
                </label>
              ))}
            </fieldset>
          )}
        </div>
      </Reveal>

      <div className="mt-5 border-t border-border pt-5">
        <MathBackgroundField
          value={s.mathBackground}
          onChange={s.setMathBackground}
          polytechnic={s.hasDiploma ? s.polytechnic : ""}
        />
      </div>
    </div>
  );
}
